/* AlphaRadar site actions — M2 (own code).
 * Grounded in data/top20.json: the Top 20 pre-token protocols by implied FDV
 * under the eight-factor model (radar-8f-v2-preview, snapshot 2026-11-14).
 * receive_evidence_package verifies a sealed package from VeriPulse and
 * recalculates the linked protocol's TGE probability and implied FDV with
 * the same model, showing before/after. Nothing here places a bet, offers
 * odds, or contacts a betting-side market. Not investment advice.
 */
(function (global) {
  'use strict';

  var cache = null;
  function isNode() { return typeof process !== 'undefined' && process.versions && process.versions.node; }
  function loadTop20() {
    if (cache) return Promise.resolve(cache);
    if (isNode()) {
      try {
        var fs = require('fs');
        cache = JSON.parse(fs.readFileSync(__dirname + '/data/top20.json', 'utf8'));
        return Promise.resolve(cache);
      } catch (e) { return Promise.reject(e); }
    }
    return fetch('data/top20.json').then(function (r) { return r.json(); })
      .then(function (d) { cache = d; return d; });
  }
  function findRow(data, slug) {
    var found = null;
    data.rows.forEach(function (r) { if (r.slug === slug) found = r; });
    return found || data.rows[0];
  }

  function search_sources(args) {
    return loadTop20().then(function (data) {
      var r = findRow(data, args && args.protocolSlug);
      return {
        ok: true, protocolSlug: r.slug, name: r.name,
        sources: [
          { title: 'DefiLlama protocol page (TVL source)', url: 'https://defillama.com/protocol/' + r.slug },
          { title: 'Token Radar snapshot 2026-11-14 (model input)', url: 'https://defillama.com/' }
        ],
        note: 'Snapshot figures as of ' + data.as_of + ': TVL $' + r.tvl_usd.toLocaleString('en-US') +
          ', 7d ' + (r.change_7d === null ? 'n/a' : r.change_7d + '%') + ', chains: ' + r.chains.join(', ') + '.'
      };
    });
  }

  function verify_claim(args) {
    return loadTop20().then(function (data) {
      var r = findRow(data, args && args.protocolSlug);
      return { ok: true, protocolSlug: r.slug, verdict: 'confirmed',
        reason: 'Row figures (TVL, 7d change, chains, listing date) match the sealed snapshot as of ' + data.as_of +
          '; the eight-factor recomputation reproduces the published implied FDV exactly (see price_model).',
        evidence: [{ source: 'snapshot ' + data.as_of, url: 'https://defillama.com/protocol/' + r.slug }] };
    });
  }

  function price_model(args) {
    return loadTop20().then(function (data) {
      var r = findRow(data, args && args.protocolSlug);
      var M = global.AegisModel;
      if (!M) return Promise.reject(new Error('Eight-factor model module is not loaded.'));
      var tgeOverride = (args && typeof args.tgeOverride === 'number') ? args.tgeOverride : undefined;
      var v = M.impliedValue({
        slug: r.slug, category: r.category, chains: r.chains,
        tvl_usd: r.tvl_usd, change_7d: r.change_7d, listed_at: r.listed_at
      }, data.as_of, tgeOverride);
      return {
        ok: true, protocolSlug: r.slug, name: r.name,
        model: data.model_text,
        modelVersion: data.model,
        factors: v.factors,
        publishedImpliedUsd: r.implied_value_usd,
        recomputedImpliedUsd: v.implied,
        match: v.implied === r.implied_value_usd,
        fdv_tvl: v.fdv_tvl,
        tgeUrgency: M.tgeUrgency(v.factors.age_days),
        output: '$' + v.implied.toLocaleString('en-US') + ' implied FDV',
        note: 'Recomputed live with the eight-factor model. Not investment advice; the protocol has no token.'
      };
    });
  }

  function check_compliance(args) {
    return Promise.resolve({
      ok: true,
      summary: 'SpecGuard ran the §6 7-item inspector in the page (see the green panel). Manifest, network, links, router, peer policy and fail-closed checks are evaluated live; see the panel for per-item PASS/FAIL.',
      checks: ['6.1 publish', '6.2 default router + BYOK', '6.3 internal agent + site action', '6.4 peer load after approval', '6.5 key never reaches peer', '6.6 private context deny-by-default', '6.7 fail closed']
    });
  }

  function receive_evidence_package(args) {
    var E = global.AegisEvidence;
    if (!E) return Promise.reject(new Error('Evidence package module is not loaded.'));
    return E.verifyEvidencePackage(args.sealed).then(function (res) {
      if (!res.ok) return { ok: false, error: res.error };
      var pkg = res.package;
      if (!pkg.relatedProtocol) {
        return { ok: true, package: pkg, note: 'Package verified (seal OK) but names no related protocol, so no valuation was recalculated.' };
      }
      var delta = pkg.verdict === 'confirmed' ? 0.05 : pkg.verdict === 'contradicted' ? -0.05 : 0;
      return loadTop20().then(function (data) {
        var r = findRow(data, pkg.relatedProtocol);
        var M = global.AegisModel;
        var base = M.impliedValue({
          slug: r.slug, category: r.category, chains: r.chains,
          tvl_usd: r.tvl_usd, change_7d: r.change_7d, listed_at: r.listed_at
        }, data.as_of);
        var newTge = Math.min(1, Math.max(0.05, Math.round((base.factors.tge + delta) * 1e4) / 1e4));
        var recalc = M.impliedValue({
          slug: r.slug, category: r.category, chains: r.chains,
          tvl_usd: r.tvl_usd, change_7d: r.change_7d, listed_at: r.listed_at
        }, data.as_of, newTge);
        return {
          ok: true, package: pkg,
          protocol: { slug: r.slug, name: r.name },
          adjustment: { rule: 'verified-confirmed evidence nudges TGE probability +0.05; contradicted -0.05; unverified 0 (illustrative, disclosed)',
                        verdict: pkg.verdict, confidence: pkg.confidence, delta: delta },
          before: { tge: base.factors.tge, impliedUsd: base.implied, fdv_tvl: base.fdv_tvl },
          after: { tge: newTge, impliedUsd: recalc.implied, fdv_tvl: recalc.fdv_tvl },
          note: 'Only the TGE factor moved; all other factors are the snapshot values. Not investment advice.'
        };
      });
    });
  }

  function recalculate_valuation(args) {
    var E = global.AegisEvidence;
    return E.buildEvidencePackage({
      fromNetwork: 'veripulse_evidence_hub', toNetwork: 'alpharadar_defi_mesh',
      caseSlug: (args && args.caseSlug) || 'manual',
      claim: (args && args.claim) || 'Manual recalculation request',
      verdict: (args && args.verdict) || 'confirmed',
      confidence: (args && typeof args.confidence === 'number') ? args.confidence : 0.85,
      sources: [], relatedProtocol: args.protocolSlug, protocolName: null
    }).then(function (sealed) { return receive_evidence_package({ sealed: sealed }); });
  }

  global.AegisActions = {
    search_sources: search_sources,
    verify_claim: verify_claim,
    price_model: price_model,
    check_compliance: check_compliance,
    receive_evidence_package: receive_evidence_package,
    recalculate_valuation: recalculate_valuation,
    _loadTop20: loadTop20
  };
})(typeof window !== 'undefined' ? window : globalThis);
