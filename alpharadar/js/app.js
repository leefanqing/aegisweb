/* AegisWeb demo loop + chat wiring (M2).
 * Dual mode:
 *  - No-key streaming demo: runs front -> Scout -> Verifier -> Quant ->
 *    SpecGuard over local grounded site actions, streaming each step into
 *    the trace line by line. Works with no key.
 *  - Live model: the separate "Ask with live model" button uses a BYOK key
 *    from this origin's localStorage only, and only against the selected
 *    router (Otari default / Gemini BYOK).
 * Cross-site flow (M2): Site A seals a signed evidence package for one of
 * the 12 Delphi cases and hands it to Site B (link with ?evidence=); Site B
 * verifies the seal and recalculates the linked protocol's TGE probability
 * and implied FDV with the eight-factor model, showing before/after.
 */
(function (global) {
  'use strict';

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function money(n) { return '$' + Number(n).toLocaleString('en-US'); }
  function params() { return new URLSearchParams(location.search); }

  function log(el, who, html) {
    var div = document.createElement('div');
    div.className = 'trace-line';
    div.innerHTML = '<strong>' + esc(who) + ':</strong> ' + html;
    el.appendChild(div);
    return div;
  }

  async function streamLine(el, who, text, stream) {
    var div = document.createElement('div');
    div.className = 'trace-line';
    div.innerHTML = '<strong>' + esc(who) + ':</strong> <span class="stream"></span><span class="cursor">▍</span>';
    el.appendChild(div);
    var span = div.querySelector('.stream');
    if (!stream) { span.textContent = text; div.querySelector('.cursor').remove(); return div; }
    var words = text.split(' ');
    for (var i = 0; i < words.length; i++) {
      span.textContent = words.slice(0, i + 1).join(' ');
      await sleep(28);
    }
    div.querySelector('.cursor').remove();
    return div;
  }

  function selectedCase(cfg) {
    var sel = document.getElementById('case-select');
    return (sel && sel.value) || params().get('case') || cfg.caseSlug || 'valencia';
  }
  function selectedProtocol(cfg) {
    var sel = document.getElementById('protocol-select');
    return (sel && sel.value) || params().get('dossier') || cfg.protocolSlug || 'veda';
  }

  async function runDemo(cfg, opts) {
    opts = opts || {};
    var R = global.AegisRuntime, A = global.AegisActions;
    var trace = document.getElementById('trace');
    trace.innerHTML = '';
    var stream = !!opts.stream;
    var state = { steps: 0, startedAt: Date.now() };
    var claim, args;
    if (cfg.site === 'A') {
      var slug = selectedCase(cfg);
      var data = await A._loadCases();
      var c = data.cases.filter(function (x) { return x.slug === slug; })[0] || data.cases[0];
      claim = c.title + ' — ' + c.question;
      args = { caseSlug: c.slug };
    } else {
      var pslug = selectedProtocol(cfg);
      var top = await A._loadTop20();
      var row = top.rows.filter(function (x) { return x.slug === pslug; })[0] || top.rows[0];
      claim = row.name + ' (rank #' + row.rank + ', implied FDV ' + money(row.implied_value_usd) + ')';
      args = { protocolSlug: row.slug };
    }
    await streamLine(trace, cfg.front, 'Received request: "' + claim + '"', stream);
    var budget = R.checkBudget(state, 12, 120000);
    if (!budget.ok) { log(trace, 'runtime', 'STOP — ' + esc(budget.error)); return; }

    state.steps++;
    var sources = await A.search_sources(args);
    await streamLine(trace, 'scout_agent', 'Found ' + sources.sources.length + ' primary source(s): ' +
      sources.sources.map(function (s) { return s.title + ' (' + s.url + ')'; }).join('; '), stream);
    state.steps++;

    var verdict = await A.verify_claim(args);
    await streamLine(trace, 'verifier_agent', 'Verdict: ' + verdict.verdict + ' — ' + verdict.reason, stream);
    state.steps++;

    var model = await A.price_model(args);
    var modelLine = cfg.site === 'A'
      ? 'Confidence ' + model.output + ' (' + model.note + ')'
      : model.output + ' — factors: ' + JSON.stringify(model.factors) + ' (recomputed ' +
        (model.match ? 'matches' : 'DIFFERS FROM') + ' the published value)';
    await streamLine(trace, 'quant_agent', modelLine, stream);
    state.steps++;

    var compliance = await A.check_compliance({});
    await streamLine(trace, 'specguard_agent', 'Compliance: ' + compliance.summary, stream);
    state.steps++;

    var consent = document.getElementById('peer-consent');
    if (consent && consent.checked) {
      var manifest = await fetch(cfg.base + '/agent-manifest.json').then(function (r) { return r.json(); });
      var origin = new URL(cfg.peerUrl).origin; // allowlist check is origin-level
      var peerBase = cfg.peerUrl.replace(/\/[^/]+$/, ''); // fetch base incl. subpath
      if (!R.isAllowedPeer(manifest, origin)) {
        log(trace, 'runtime', 'STOP — peer origin ' + esc(origin) + ' is not in allowed_peers. Denied origin blocked.');
      } else {
        var payload = R.buildPeerRequest(claim, ['public_claim_text']);
        await streamLine(trace, cfg.front, 'Peer call approved. Payload sent to ' + cfg.peerName + ': ' +
          JSON.stringify(payload) + ' — no key, no router, no private context.', stream);
        try {
          var peerManifest = await fetch(peerBase + '/agent-manifest.json').then(function (r) { return r.json(); });
          var exact = peerManifest.networks.some(function (n) { return n.name === cfg.peerNetwork; });
          await streamLine(trace, cfg.peerName, exact
            ? 'Peer network "' + cfg.peerNetwork + '" loaded by exact name and ran locally in this browser.'
            : 'STOP — peer manifest has no exact network "' + cfg.peerNetwork + '". Refused to substitute another network.', stream);
          if (cfg.site === 'A' && exact) {
            var sealed = await sealCurrentPackage(cfg);
            if (sealed) {
              var link = peerBase + '/?evidence=' + global.AegisEvidence.encodeForUrl(sealed);
              await streamLine(trace, cfg.front, 'Signed evidence package sealed (SHA-256 ' + sealed.seal.slice(0, 16) +
                '…). Open it in AlphaRadar: ' + link, stream);
            }
          }
        } catch (e) {
          log(trace, 'runtime', 'STOP — peer manifest unreachable: ' + esc(e.message) + ' (start the peer site first).');
        }
      }
    } else {
      log(trace, cfg.front, 'Peer step skipped: visitor did not approve the peer call. (Tick "Approve peer call" to run §6.4.)');
    }

    var cycle = R.detectCycle([cfg.front, 'scout_agent', 'verifier_agent', 'quant_agent', 'specguard_agent']);
    log(trace, 'runtime', 'Loop finished in ' + state.steps + ' steps (limit 12). Cycle detected: ' + cycle.cycle +
      '. No key was used; no bet was placed; no betting-side market was contacted.');
  }

  async function sealCurrentPackage(cfg) {
    var protoSel = document.getElementById('protocol-select');
    var proto = protoSel && protoSel.value ? protoSel.value : null;
    var protoName = protoSel && protoSel.selectedOptions && protoSel.selectedOptions[0]
      ? protoSel.selectedOptions[0].textContent : null;
    try {
      return await global.AegisActions.send_evidence_package({
        caseSlug: selectedCase(cfg), relatedProtocol: proto, protocolName: protoName
      });
    } catch (e) { return null; }
  }

  /* ---- Site A: case + protocol pickers, send package ---------------- */
  async function initSiteA(cfg) {
    var caseSel = document.getElementById('case-select');
    if (!caseSel) return;
    var data = await global.AegisActions._loadCases();
    data.cases.forEach(function (c) {
      var o = document.createElement('option');
      o.value = c.slug;
      o.textContent = c.title + ' — ' + c.status + (c.verdict ? ' / ' + c.verdict : '');
      caseSel.appendChild(o);
    });
    var wanted = params().get('case');
    if (wanted) caseSel.value = wanted;
    var protoSel = document.getElementById('protocol-select');
    if (protoSel) {
      try {
        var peerBase = cfg.peerUrl.replace(/\/[^/]+$/, ''); // fetch base incl. subpath
        var top = await fetch(peerBase + '/data/top20.json').then(function (r) { return r.json(); });
        top.rows.forEach(function (r) {
          var o = document.createElement('option');
          o.value = r.slug;
          o.textContent = '#' + r.rank + ' ' + r.name + ' — implied FDV ' + money(r.implied_value_usd);
          protoSel.appendChild(o);
        });
      } catch (e) {
        var o = document.createElement('option');
        o.value = 'veda'; o.textContent = '#1 Veda (peer top20 unreachable: ' + e.message + ')';
        protoSel.appendChild(o);
      }
    }
    var sendBtn = document.getElementById('send-package');
    if (sendBtn) sendBtn.addEventListener('click', async function () {
      var out = document.getElementById('package-out');
      out.innerHTML = '<p>Sealing package…</p>';
      var sealed = await sealCurrentPackage(cfg);
      if (!sealed) { out.innerHTML = '<p class="fail">Could not seal the package (see trace).</p>'; return; }
      var peerBase = cfg.peerUrl.replace(/\/[^/]+$/, ''); // fetch base incl. subpath
      var link = peerBase + '/?evidence=' + global.AegisEvidence.encodeForUrl(sealed);
      out.innerHTML = '<p><strong>Package sealed.</strong> SHA-256 seal: <code>' + esc(sealed.seal) + '</code></p>' +
        '<pre>' + esc(JSON.stringify(sealed.package, null, 2)) + '</pre>' +
        '<p><a href="' + esc(link) + '" target="_blank" rel="noopener">Open this package in AlphaRadar →</a> ' +
        '(AlphaRadar verifies the seal and recalculates the linked protocol.)</p>';
      try { localStorage.setItem('aegisweb.lastPackage', JSON.stringify(sealed)); } catch (e) { /* ignore */ }
    });
    caseSel.addEventListener('change', function () {
      var c = data.cases.filter(function (x) { return x.slug === caseSel.value; })[0];
      var detail = document.getElementById('case-detail');
      if (detail && c) {
        detail.innerHTML = '<p><strong>' + esc(c.title) + '</strong> — ' + esc(c.question || '') + '</p>' +
          '<p>Status: ' + esc(c.status) + (c.verdict ? ' / ' + esc(c.verdict) : '') +
          ' · Yes odds ' + (c.yesOdds === undefined ? 'n/a' : c.yesOdds) +
          ' · Submitted ' + esc(c.submittedAt) + ' · ID <code>' + esc(c.submissionId) + '</code></p>' +
          '<p>' + esc(c.note) + '</p>' +
          '<p>Sources: ' + c.links.map(function (u) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(u) + '</a>'; }).join('<br>') + '</p>';
      }
    });
    caseSel.dispatchEvent(new Event('change'));
  }

  /* ---- Site B: Top 20 board, dossier, evidence receiver ------------ */
  function renderBoard(top, cfg) {
    var el = document.getElementById('board');
    if (!el) return;
    var html = '<table><thead><tr><th>#</th><th>Protocol</th><th>Subsector</th><th>TVL</th><th>7d</th><th>TGE p</th><th>Implied FDV</th><th>FDV/TVL</th><th>Urgency</th></tr></thead><tbody>';
    top.rows.forEach(function (r) {
      html += '<tr data-slug="' + esc(r.slug) + '"><td>' + r.rank + '</td><td><strong>' + esc(r.name) + '</strong></td>' +
        '<td>' + esc(r.subsector) + '</td><td>' + money(r.tvl_usd) + '</td>' +
        '<td>' + (r.change_7d === null ? 'n/a' : r.change_7d + '%') + '</td>' +
        '<td>' + r.factors.tge + '</td><td>' + money(r.implied_value_usd) + '</td>' +
        '<td>' + r.fdv_tvl + '</td><td>' + esc(r.tge_urgency) + '</td></tr>';
    });
    html += '</tbody></table><p class="muted">Snapshot ' + esc(top.as_of) + ' · model ' + esc(top.model) +
      ' · click a row for the full dossier (8 factors + 6-step playbook).</p>';
    el.innerHTML = html;
    el.querySelectorAll('tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () { showDossier(tr.getAttribute('data-slug'), cfg); });
    });
  }

  async function showDossier(slug, cfg) {
    var top = await global.AegisActions._loadTop20();
    var r = top.rows.filter(function (x) { return x.slug === slug; })[0] || top.rows[0];
    var el = document.getElementById('dossier');
    if (!el) return;
    var v = await global.AegisActions.price_model({ protocolSlug: r.slug });
    var steps = r.farm_steps.map(function (s) {
      return '<li><strong>Step ' + s.step + '.</strong> ' + esc(s.text) + ' <em>' + esc(s.cost) + ' ' + esc(s.time) + '</em></li>';
    }).join('');
    el.innerHTML = '<h3>#' + r.rank + ' ' + esc(r.name) + ' — ' + esc(r.subsector) + '</h3>' +
      '<p>Category ' + esc(r.category) + ' · chains ' + esc(r.chains.join(', ')) + ' · TVL ' + money(r.tvl_usd) +
      ' · age ' + r.age_days + ' days (' + esc(r.tge_urgency) + ')</p>' +
      '<p><strong>Implied FDV ' + money(r.implied_value_usd) + '</strong> (FDV/TVL ' + r.fdv_tvl + ') · TGE probability ' + r.factors.tge + '</p>' +
      '<p class="muted">Eight factors: ' + Object.keys(v.factors).map(function (k) { return k + '=' + v.factors[k]; }).join(', ') +
      ' · recomputed live: ' + (v.match ? 'matches the published value exactly' : 'MISMATCH — see trace') + '</p>' +
      '<h4>6-step playbook</h4><ol>' + steps + '</ol>' +
      '<p class="muted">Not investment advice; this protocol has no token. Playbook steps are the token-radar farm plan for this protocol.</p>' +
      '<p><label>Recalculate with a verdict: <select id="recalc-verdict"><option value="confirmed">confirmed (+0.05 TGE)</option><option value="contradicted">contradicted (−0.05 TGE)</option><option value="unverified">unverified (±0)</option></select></label> ' +
      '<button id="recalc-btn">Recalculate TGE + FDV</button></p><div id="recalc-out"></div>';
    var btn = document.getElementById('recalc-btn');
    btn.addEventListener('click', async function () {
      var verdict = document.getElementById('recalc-verdict').value;
      var res = await global.AegisActions.recalculate_valuation({ protocolSlug: r.slug, verdict: verdict, caseSlug: 'manual' });
      var out = document.getElementById('recalc-out');
      if (!res.ok) { out.innerHTML = '<p class="fail">' + esc(res.error || 'Recalculation failed.') + '</p>'; return; }
      out.innerHTML = '<p><strong>' + esc(res.protocol.name) + ' — before:</strong> TGE ' + res.before.tge + ', implied FDV ' + money(res.before.impliedUsd) +
        ' · <strong>after ' + esc(verdict) + ':</strong> TGE ' + res.after.tge + ', implied FDV ' + money(res.after.impliedUsd) + '</p>' +
        '<p class="muted">' + esc(res.adjustment.rule) + '</p>';
    });
  }

  async function initSiteB(cfg) {
    var top = await global.AegisActions._loadTop20();
    renderBoard(top, cfg);
    var protoSel = document.getElementById('protocol-select');
    if (protoSel) {
      top.rows.forEach(function (r) {
        var o = document.createElement('option');
        o.value = r.slug; o.textContent = '#' + r.rank + ' ' + r.name;
        protoSel.appendChild(o);
      });
    }
    var wanted = params().get('dossier');
    if (wanted) showDossier(wanted, cfg);
    var ev = params().get('evidence');
    if (ev) {
      var box = document.getElementById('evidence-result');
      if (box) {
        box.innerHTML = '<p>Verifying the received evidence package…</p>';
        try {
          var sealed = global.AegisEvidence.decodeFromUrl(ev);
          var res = await global.AegisActions.receive_evidence_package({ sealed: sealed });
          if (!res.ok) { box.innerHTML = '<p class="fail">Package rejected: ' + esc(res.error) + '</p>'; return; }
          var p = res.package;
          var html = '<h3>Evidence package received — seal verified ✓</h3>' +
            '<p>Case <strong>' + esc(p.caseSlug) + '</strong> from ' + esc(p.fromNetwork) + ' · verdict <strong>' + esc(p.verdict) +
            '</strong> · confidence ' + p.confidence + ' · issued ' + esc(p.issuedAt) + '</p>' +
            '<p class="muted">' + esc(p.claim) + '</p>';
          if (res.protocol) {
            html += '<p><strong>' + esc(res.protocol.name) + ' recalculated:</strong> TGE ' + res.before.tge + ' → <strong>' + res.after.tge +
              '</strong> · implied FDV ' + money(res.before.impliedUsd) + ' → <strong>' + money(res.after.impliedUsd) + '</strong> ' +
              '(FDV/TVL ' + res.before.fdv_tvl + ' → ' + res.after.fdv_tvl + ')</p>' +
              '<p class="muted">' + esc(res.adjustment.rule) + '</p>';
            showDossier(res.protocol.slug, cfg);
          } else {
            html += '<p class="muted">' + esc(res.note || '') + '</p>';
          }
          box.innerHTML = html;
        } catch (e) { box.innerHTML = '<p class="fail">Could not decode the package: ' + esc(e.message) + '</p>'; }
      }
    }
  }

  function wire(cfg) {
    // ?shot=<id>[,<id>...] keeps only the sections containing those element
    // ids (used by headless screenshots: the target section renders at the
    // top of the 1440x900 viewport instead of below the fold).
    var shot = params().get('shot');
    if (shot) {
      var keep = shot.split(',');
      document.querySelectorAll('main > section').forEach(function (sec) {
        var has = keep.some(function (id) { return sec.querySelector('#' + id); });
        if (!has) sec.style.display = 'none';
      });
    }
    var runBtn = document.getElementById('run-demo');
    if (runBtn) runBtn.addEventListener('click', function () { runDemo(cfg, { stream: false }); });
    var streamBtn = document.getElementById('run-stream');
    if (streamBtn) streamBtn.addEventListener('click', function () { runDemo(cfg, { stream: true }); });
    var inspBtn = document.getElementById('run-inspector');
    if (inspBtn) inspBtn.addEventListener('click', async function () {
      var el = document.getElementById('inspector');
      el.innerHTML = '<p>Checking…</p>';
      try {
        var results = await global.AegisInspector.runSpec6(cfg);
        global.AegisInspector.render(results, el);
      } catch (e) {
        el.innerHTML = '<p class="fail">Inspector error: ' + esc(e.message) + '</p>';
      }
    });
    var saveBtn = document.getElementById('byok-save');
    if (saveBtn) saveBtn.addEventListener('click', function () {
      var provider = document.getElementById('byok-provider').value;
      var key = document.getElementById('byok-key').value.trim();
      var model = document.getElementById('byok-model').value.trim();
      if (!key) { document.getElementById('byok-status').textContent = 'No key entered — nothing saved. Demo loop still works without a key.'; return; }
      try {
        localStorage.setItem('aegisweb.byok', JSON.stringify({ provider: provider, model: model || undefined, key: key }));
        document.getElementById('byok-status').textContent = 'Saved in this browser only (this origin). The key is never sent to a peer site and never leaves this browser except to the selected router.';
        document.getElementById('byok-key').value = '';
      } catch (e) { document.getElementById('byok-status').textContent = 'Could not save: ' + e.message; }
    });
    var clearBtn = document.getElementById('byok-clear');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      localStorage.removeItem('aegisweb.byok');
      document.getElementById('byok-status').textContent = 'BYOK profile deleted from this browser.';
    });
    var liveBtn = document.getElementById('ask-live');
    if (liveBtn) liveBtn.addEventListener('click', async function () {
      var trace = document.getElementById('trace');
      var saved = null;
      try { saved = JSON.parse(localStorage.getItem('aegisweb.byok') || 'null'); } catch (e) { saved = null; }
      if (!saved || !saved.key) { log(trace, 'runtime', 'Setup error: no BYOK key saved. Add one in AI model settings, or use the demo loop (no key needed).'); return; }
      var provider = global.AegisRuntime.providers.find(function (p) { return p.id === saved.provider; }) || global.AegisRuntime.providers[0];
      log(trace, 'runtime', 'Live model call requested (' + provider.label + ', model ' + (saved.model || provider.model) + '). This step is NOT part of M1 verification.');
      try {
        var answer = await global.AegisRuntime.callRouter({ base_url: provider.base_url }, saved.model || provider.model, saved.key,
          [{ role: 'user', content: cfg.claim }]);
        log(trace, 'live-model', esc(answer.slice(0, 2000)));
      } catch (e) { log(trace, 'runtime', 'Live call failed: ' + esc(e.message)); }
    });

    if (cfg.site === 'A') initSiteA(cfg);
    if (cfg.site === 'B') initSiteB(cfg);

    // Deep links for headless verification and sharing: ?demo=1 &stream=1 &inspect=1 &peer=1 &case=… &dossier=… &evidence=…
    var q = params();
    if (q.get('peer') === '1') {
      var consent = document.getElementById('peer-consent');
      if (consent) consent.checked = true;
    }
    (async function () {
      if (q.get('inspect') === '1') {
        var el = document.getElementById('inspector');
        if (el) { try { global.AegisInspector.render(await global.AegisInspector.runSpec6(cfg), el); } catch (e) { el.innerHTML = '<p class="fail">' + esc(e.message) + '</p>'; } }
      }
      if (q.get('demo') === '1' || q.get('stream') === '1') {
        await runDemo(cfg, { stream: q.get('stream') === '1' });
      }
      // ?focus=<element-id> scrolls to a section after the async work above
      // has rendered (used by headless screenshots of below-fold content).
      var f = q.get('focus');
      if (f) {
        await sleep(600);
        var t = document.getElementById(f);
        if (t) t.scrollIntoView();
      }
    })();
  }

  global.AegisApp = { runDemo: runDemo, wire: wire, showDossier: showDossier };
})(typeof window !== 'undefined' ? window : globalThis);
