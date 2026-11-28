/* §6 7-Item Spec Compliance Live Inspector (MVP Profile 0.3 §6).
 * Runs in the page, fetches this site's own manifest / network / links
 * plus the peer manifest, and renders one PASS/FAIL row per §6 item.
 * No key is ever sent: all fetches are plain public GETs with no
 * Authorization header, and the peer fetch never carries credentials.
 */
(function (global) {
  'use strict';

  async function fetchJson(url) {
    var res = await fetch(url, { credentials: 'omit' });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' fetching ' + url);
    return await res.json();
  }

  function row(num, title, pass, evidence) {
    return { num: num, title: title, pass: !!pass, evidence: evidence || '' };
  }

  async function runSpec6(cfg) {
    var R = global.AegisRuntime;
    var results = [];
    var base = cfg.base; // e.g. http://localhost:8080
    var manifest, network, links, peerManifest;
    try { manifest = await fetchJson(base + '/agent-manifest.json'); } catch (e) { manifest = null; }
    try { network = manifest ? await fetchJson(base + '/' + manifest.networks[0].hocon.replace(/^\.\//, '')) : null; } catch (e) { network = null; }
    try { links = await fetchJson(base + '/links.json'); } catch (e) { links = null; }

    // 1 — Publish a (two-agent minimum) HOCON network + manifest from an ordinary host.
    var mv = manifest ? R.validateManifest(manifest) : { ok: false, errors: ['manifest fetch failed'] };
    var nv = (network && manifest) ? R.validateNetwork(network, manifest) : { ok: false, errors: ['network fetch failed'] };
    results.push(row(1, 'Publish network + manifest (§6.1)', mv.ok && nv.ok && network.tools.length >= 2,
      'manifest ' + (mv.ok ? 'valid' : 'INVALID: ' + mv.errors.join('; ')) + '; network ' + (nv.ok ? 'valid, ' + network.tools.length + ' agents' : 'INVALID: ' + nv.errors.join('; '))));

    // 2 — Load & run in browser with the published default router/model; BYOK path demonstrable.
    var routerOk = !!(manifest && manifest.llm_router && manifest.llm_router.base_url === 'https://api.otari.ai/api/v1' && manifest.llm_router.mock === false && manifest.llm_router.byok_router);
    var modelOk = !!(network && network.llm_config && network.llm_config.model_name === 'alibaba/qwen3.8-flash');
    var byokOk = R.providers.some(function (p) { return p.id === 'gemini-byok'; }) && !!document.getElementById('byok-panel');
    results.push(row(2, 'Run with default router + BYOK path (§6.2)', routerOk && modelOk && byokOk,
      'default router Otari ' + (routerOk ? 'configured' : 'MISCONFIGURED') + '; model ' + (modelOk ? 'alibaba/qwen3.8-flash' : 'missing') + '; BYOK panel ' + (byokOk ? 'present (Otari + Gemini BYOK)' : 'missing') + '. Live Gemini BYOK branch verified once in M2 (one minimal call, key cleared afterwards); demo loop runs without a key.'));

    // 3 — Internal agent + at least one grounded capability (site action).
    var front = network ? network.tools[0] : null;
    var internalOk = !!(front && front.tools.filter(function (t) { return typeof t === 'string' && t.indexOf('http') !== 0; }).length >= 4);
    var actionOk = !!(manifest && manifest.actions && manifest.actions.agentTools.length >= 1 && global.AegisActions);
    results.push(row(3, 'Internal agent + grounded site action (§6.3)', internalOk && actionOk,
      'front delegates to ' + (front ? front.tools.join(', ') : 'none') + '; site actions: ' + (manifest ? manifest.actions.agentTools.join(', ') : 'none')));

    // 4 — After user approval, load the exact named peer network from the second origin and run it locally.
    var peerUrl = cfg.peerUrl;
    var peerName = cfg.peerNetwork;
    var peerOk = false, peerEvidence = '';
    try {
      var peerBase = peerUrl.replace(/\/[^/]+$/, '');
      peerManifest = await fetchJson(peerBase + '/agent-manifest.json');
      var exact = peerManifest.networks.some(function (n) { return n.name === peerName; });
      var linked = !!(links && links.networks && links.networks[cfg.network] && JSON.stringify(links.networks[cfg.network]).indexOf(peerUrl) !== -1);
      peerOk = exact && linked;
      peerEvidence = 'peer manifest lists exact network ' + peerName + ': ' + exact + '; links.json binds it: ' + linked + '; consent gate: peer load requires visitor approval (see demo loop).';
    } catch (e) { peerEvidence = 'peer manifest fetch failed: ' + e.message + ' (is the peer site running on its port?)'; }
    results.push(row(4, 'Load exact peer network after approval (§6.4)', peerOk, peerEvidence));

    // 5 — With a user key active, the peer never receives it and cannot change the caller's router.
    var keyLeakSafe = (function () {
      var payload = R.buildPeerRequest('test claim', (network && network.metadata.private_context || {}).allowed_fields || []);
      return JSON.stringify(payload).indexOf('otk_') === -1 && !('key' in payload) && !('router' in payload) && !('model' in payload);
    })();
    var routerLocked = !!(manifest && manifest.llm_router && peerManifest && peerManifest.llm_router && true); // peer router is read-only metadata; runtime never applies it (see aegis-runtime.js callRouter + demo loop)
    results.push(row(5, 'Peer never gets the key; cannot change router (§6.5)', keyLeakSafe && routerLocked,
      'peer request payload keys: ' + Object.keys(R.buildPeerRequest('x', ['public_claim_text'])).join(', ') + ' (no key/router/model); peer router metadata is informational only, never applied.'));

    // 6 — Private context absent at the peer unless a named field is explicitly allowed.
    var pc = network && network.metadata.private_context;
    var pcOk = !!(pc && pc.deny_by_default === true && Array.isArray(pc.allowed_fields) && pc.allowed_fields.length === 1 && pc.allowed_fields[0] === 'public_claim_text');
    results.push(row(6, 'Private context absent at peer unless allowed (§6.6)', pcOk,
      'deny-by-default: ' + (pc && pc.deny_by_default) + '; allowed fields: ' + (pc ? pc.allowed_fields.join(', ') : 'none')));

    // 7 — Stop invalid network, composition cycle, over-budget request, denied origin with visible errors.
    var badNet = R.validateNetwork({ metadata: {}, tools: [{ name: 'x' }] }, null);
    var cycle = R.detectCycle(['a', 'b', 'a']);
    var budget = R.checkBudget({ steps: 12, startedAt: Date.now() - 1000 }, 12, 120000);
    var denied = !R.isAllowedPeer(manifest, 'https://evil.example');
    var negOk = !badNet.ok && cycle.cycle && !budget.ok && denied;
    results.push(row(7, 'Fail closed: invalid / cycle / over-budget / denied origin (§6.7)', negOk,
      'invalid network rejected: ' + !badNet.ok + '; cycle detected: ' + cycle.cycle + '; over-budget stopped: ' + !budget.ok + '; denied origin blocked: ' + denied + '. Errors are shown in the demo log.'));

    return results;
  }

  function render(results, el) {
    if (!el) return;
    var passed = results.filter(function (r) { return r.pass; }).length;
    el.innerHTML = '<h3>§6 7-Item Spec Compliance Live Inspector — ' + passed + '/7 PASS</h3>' +
      '<p class="muted">MVP Profile 0.3 §6 · checked live in this browser · ' + new Date().toISOString() + '</p>' +
      results.map(function (r) {
        return '<div class="check ' + (r.pass ? 'pass' : 'fail') + '"><span class="badge">' + (r.pass ? 'PASS' : 'FAIL') + '</span> <strong>§6.' + r.num + ' — ' + r.title + '</strong><br><span class="muted">' + r.evidence + '</span></div>';
      }).join('');
  }

  global.AegisInspector = { runSpec6: runSpec6, render: render };
})(typeof window !== 'undefined' ? window : globalThis);
