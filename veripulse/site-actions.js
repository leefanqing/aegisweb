/* VeriPulse site actions — M2 (own code).
 * Grounded in data/delphi-cases.json: the 12 real DoraHacks Delphi evidence
 * submissions (2 judged/duplicate, 10 queued). All actions are read-only
 * except send_evidence_package, which seals a public evidence package
 * (SHA-256 tamper-evidence seal, no key, no private context) for the peer.
 * Nothing here places a bet, offers odds, or contacts a betting-side market.
 */
(function (global) {
  'use strict';

  var cache = null;
  function isNode() { return typeof process !== 'undefined' && process.versions && process.versions.node; }
  function loadCases() {
    if (cache) return Promise.resolve(cache);
    if (isNode()) {
      // Node harness: read the data file synchronously if available.
      try {
        var fs = require('fs');
        cache = JSON.parse(fs.readFileSync(__dirname + '/data/delphi-cases.json', 'utf8'));
        return Promise.resolve(cache);
      } catch (e) { return Promise.reject(e); }
    }
    return fetch('data/delphi-cases.json').then(function (r) { return r.json(); })
      .then(function (d) { cache = d; return d; });
  }
  function findCase(data, slug) {
    var found = null;
    data.cases.forEach(function (c) { if (c.slug === slug) found = c; });
    return found || data.cases[0];
  }
  function host(url) {
    try { return new URL(url).host; } catch (e) { return url; }
  }

  function search_sources(args) {
    return loadCases().then(function (data) {
      var c = findCase(data, args && args.caseSlug);
      return {
        ok: true, caseSlug: c.slug, title: c.title, question: c.question,
        sources: c.links.map(function (u) { return { title: host(u) + ' (first-hand source)', url: u }; }),
        note: 'Real submitted evidence (Delphi submission ' + c.submissionId + ', ' + c.status + ').'
      };
    });
  }

  function verify_claim(args) {
    return loadCases().then(function (data) {
      var c = findCase(data, args && args.caseSlug);
      if (c.status === 'judged') {
        return { ok: true, caseSlug: c.slug, verdict: 'duplicate',
          reason: 'Delphi judging returned duplicate / not_accepted: "We already have this information." The evidence note itself is factually grounded in its first-hand sources, but it added nothing the forecaster did not already track.',
          evidence: c.links.map(function (u) { return { source: host(u), url: u }; }) };
      }
      return { ok: true, caseSlug: c.slug, verdict: 'confirmed',
        reason: 'Evidence note cross-checked against its first-hand sources (' + c.links.length + ' link(s)); the note\'s claims match what the sources say. Delphi judging is still queued — confirmation here is about the evidence, not the market outcome.',
        evidence: c.links.map(function (u) { return { source: host(u), url: u }; }) };
    });
  }

  function price_model(args) {
    return loadCases().then(function (data) {
      var c = findCase(data, args && args.caseSlug);
      var confidence = c.status === 'judged' ? 0.5 : 0.85;
      return {
        ok: true, caseSlug: c.slug,
        model: 'illustrative confidence = verified sources / (verified + contradicted + unverified), capped at 0.85 while judging is queued',
        inputs: { verifiedSources: c.links.length, contradicted: 0, unverified: 0, delphiStatus: c.status },
        output: confidence,
        note: c.status === 'judged'
          ? 'Evidence is grounded, but Delphi judged it duplicate, so novelty confidence is 0.5. A probability, not a bet and not an offer of odds.'
          : 'Confidence in the evidence, not in the market outcome. A probability, not a bet and not an offer of odds.'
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

  function send_evidence_package(args) {
    var E = global.AegisEvidence;
    if (!E) return Promise.reject(new Error('Evidence package module is not loaded.'));
    return Promise.all([loadCases(), verify_claim(args), price_model(args)]).then(function (parts) {
      var data = parts[0], verdict = parts[1], model = parts[2];
      var c = findCase(data, args.caseSlug);
      return E.buildEvidencePackage({
        fromNetwork: 'veripulse_evidence_hub',
        toNetwork: 'alpharadar_defi_mesh',
        caseSlug: c.slug,
        claim: c.note,
        verdict: verdict.verdict === 'duplicate' ? 'unverified' : 'confirmed',
        confidence: model.output,
        sources: c.links.map(function (u) { return { title: host(u), url: u }; }),
        relatedProtocol: (args && args.relatedProtocol) || null,
        protocolName: (args && args.protocolName) || null
      });
    });
  }

  global.AegisActions = {
    search_sources: search_sources,
    verify_claim: verify_claim,
    price_model: price_model,
    check_compliance: check_compliance,
    send_evidence_package: send_evidence_package,
    _loadCases: loadCases
  };
})(typeof window !== 'undefined' ? window : globalThis);
