/* AegisWeb minimal browser runtime (M1 skeleton, written for this project).
 * Implements MVP Profile 0.3 §3.1 (parse/validate, bounded loop, grounded
 * site actions, fail closed) and §4 (default Otari router + BYOK).
 * Pure validation helpers are also usable from Node for the §6 checker.
 * A visitor BYOK key, when set, lives only in this origin's localStorage and
 * is attached ONLY to model requests sent to the selected router. It is never
 * placed in a URL, manifest, network definition, prompt, action argument,
 * trace, or any peer-site request. A peer inherits the CALLER's router; a
 * peer manifest's router metadata is informational only and never applied.
 */
(function (global) {
  'use strict';

  var MAX_STEPS_DEFAULT = 12;
  var MAX_MS_DEFAULT = 120000;

  function isObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

  function validateNetwork(network, manifest) {
    var errors = [];
    if (!isObject(network)) return { ok: false, errors: ['network is not an object'] };
    if (!isObject(network.metadata) || typeof network.metadata.description !== 'string' || !network.metadata.description) {
      errors.push('metadata.description missing');
    }
    if (!isObject(network.llm_config) || typeof network.llm_config.model_name !== 'string' || !network.llm_config.model_name) {
      errors.push('llm_config.model_name missing');
    }
    if (typeof network.max_steps !== 'number' || network.max_steps < 1 || network.max_steps > 50) {
      errors.push('max_steps missing or out of range 1..50');
    }
    var tools = network.tools;
    if (!Array.isArray(tools) || tools.length < 2) {
      errors.push('tools must list at least 2 agents (MVP §6 minimum)');
    } else {
      var names = {};
      tools.forEach(function (t, i) {
        if (!t || typeof t.name !== 'string' || !t.name) { errors.push('tools[' + i + '].name missing'); return; }
        if (names[t.name]) errors.push('duplicate agent name: ' + t.name);
        names[t.name] = true;
        if (!t.function || typeof t.function.description !== 'string' || !t.function.description) {
          errors.push('agent ' + t.name + ': function.description missing');
        }
        if (typeof t.instructions !== 'string' || !t.instructions) {
          errors.push('agent ' + t.name + ': instructions missing');
        }
        if (!Array.isArray(t.tools)) errors.push('agent ' + t.name + ': tools list missing');
      });
      (tools[0] || {}).tools && [].concat(tools[0].tools).forEach(function (ref) {
        if (typeof ref === 'string' && !ref.startsWith('http') && !ref.startsWith('website_') && !names[ref]) {
          errors.push('front agent references unknown agent: ' + ref);
        }
      });
      if (manifest && manifest.networks && manifest.networks[0]) {
        var front = manifest.networks[0].front_man;
        if (!names[front]) errors.push('manifest front_man not in network tools: ' + front);
      }
      tools.forEach(function (t) {
        (t.tools || []).forEach(function (ref) {
          if (typeof ref === 'string' && ref.indexOf('://') !== -1) {
            // peer URL reference: must be http(s); origin check happens at load time
            if (!/^https?:\/\//.test(ref)) errors.push('agent ' + t.name + ': non-http peer ref ' + ref);
          }
        });
      });
    }
    if (network.metadata && network.metadata.private_context) {
      var pc = network.metadata.private_context;
      if (pc.deny_by_default !== true) errors.push('private_context.deny_by_default must be true');
      if (!Array.isArray(pc.allowed_fields)) errors.push('private_context.allowed_fields must be a list');
    }
    return { ok: errors.length === 0, errors: errors };
  }

  function validateManifest(manifest) {
    var errors = [];
    if (!isObject(manifest)) return { ok: false, errors: ['manifest is not an object'] };
    if (!Array.isArray(manifest.networks) || manifest.networks.length < 1) errors.push('networks missing');
    else {
      var n = manifest.networks[0];
      if (!n.name || !n.front_man || !n.hocon) errors.push('networks[0] must have name, front_man, hocon');
    }
    if (!manifest.llm_router || typeof manifest.llm_router.base_url !== 'string') errors.push('llm_router.base_url missing');
    if (manifest.llm_router && manifest.llm_router.mock === true) errors.push('llm_router.mock must be false for a real router');
    if (!manifest.peer_policy || manifest.peer_policy.mode !== 'closed') errors.push('peer_policy.mode must be closed');
    if (!Array.isArray(manifest.allowed_peers)) errors.push('allowed_peers must be a list');
    if (!manifest.actions || !Array.isArray(manifest.actions.agentTools) || manifest.actions.agentTools.length < 1) {
      errors.push('actions.agentTools must list at least one grounded site action');
    }
    return { ok: errors.length === 0, errors: errors };
  }

  function isAllowedPeer(manifest, origin) {
    if (!manifest || !Array.isArray(manifest.allowed_peers)) return false;
    if ((manifest.peer_policy && (manifest.peer_policy.deny_origins || []).indexOf(origin) !== -1)) return false;
    return manifest.allowed_peers.indexOf(origin) !== -1;
  }

  // Build the ONLY payload ever sent to a peer: the public claim text.
  // No key, no router, no model, no private context, no other fields.
  function buildPeerRequest(requestText, allowedFields) {
    var allowed = Array.isArray(allowedFields) ? allowedFields : [];
    var payload = { request: String(requestText || '').slice(0, 1000) };
    if (allowed.indexOf('public_claim_text') !== -1) payload.public_claim_text = payload.request;
    return payload;
  }

  function detectCycle(path) {
    var seen = {};
    for (var i = 0; i < path.length; i++) {
      if (seen[path[i]]) return { cycle: true, agent: path[i] };
      seen[path[i]] = true;
    }
    return { cycle: false, agent: null };
  }

  function checkBudget(state, maxSteps, maxMs) {
    if (state.steps >= (maxSteps || MAX_STEPS_DEFAULT)) {
      return { ok: false, error: 'Over-budget: step limit ' + (maxSteps || MAX_STEPS_DEFAULT) + ' reached; stopped without a model call.' };
    }
    if (Date.now() - state.startedAt > (maxMs || MAX_MS_DEFAULT)) {
      return { ok: false, error: 'Over-budget: elapsed time limit reached; stopped.' };
    }
    return { ok: true };
  }

  // Live model call (Otari default or BYOK). Only called when the visitor
  // has set a key (BYOK) or the site uses a publisher-funded router; M1
  // verification does NOT call this (no key provisioned, $0 spent).
  // key is attached ONLY to this router request, never to a peer request.
  async function callRouter(router, model, key, messages) {
    if (!router || !router.base_url) throw new Error('No router configured.');
    if (!key) throw new Error('Setup error: no key for the selected router. Add a BYOK key in AI model settings, or use the demo loop (no key needed).');
    var res = await fetch(router.base_url.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
      body: JSON.stringify({ model: model, messages: messages, stream: false })
    });
    if (!res.ok) throw new Error('Router refused the call (HTTP ' + res.status + '). The key and router are unchanged.');
    var data = await res.json();
    return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
  }

  var api = {
    MAX_STEPS_DEFAULT: MAX_STEPS_DEFAULT,
    validateNetwork: validateNetwork,
    validateManifest: validateManifest,
    isAllowedPeer: isAllowedPeer,
    buildPeerRequest: buildPeerRequest,
    detectCycle: detectCycle,
    checkBudget: checkBudget,
    callRouter: callRouter,
    // BYOK provider presets (no keys here; the visitor pastes their own).
    providers: [
      { id: 'otari', label: 'Mozilla Otari (default)', base_url: 'https://api.otari.ai/api/v1', model: 'alibaba/qwen3.8-flash', keyPrefix: 'otk_' },
      { id: 'otari-eu', label: 'Mozilla Otari (EU)', base_url: 'https://eu.api.otari.ai/api/v1', model: 'alibaba/qwen3.8-flash', keyPrefix: 'otk_v1_eu_' },
      { id: 'gemini-byok', label: 'Gemini BYOK (Google AI Studio)', base_url: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: 'models/gemini-3.8-flash', keyPrefix: '' }
    ]
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AegisRuntime = api;
})(typeof window !== 'undefined' ? window : globalThis);
