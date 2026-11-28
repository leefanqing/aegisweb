/* Signed evidence package (M2, own code).
 * A package is the verified evidence for one case, sealed with a SHA-256
 * content hash over canonical JSON. The hash is a tamper-evidence seal,
 * not a cryptographic identity signature (no private key exists in M2):
 * the receiver recomputes it and refuses a package whose hash mismatches.
 * The package carries ONLY public evidence: case slug, claim, verdict,
 * confidence, source links, and the analyst-chosen related protocol.
 * It never carries a key, a router, a model choice, or private context.
 */
(function (global) {
  'use strict';

  function canonical(obj) {
    if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
    if (Array.isArray(obj)) return '[' + obj.map(canonical).join(',') + ']';
    var keys = Object.keys(obj).sort();
    return '{' + keys.map(function (k) { return JSON.stringify(k) + ':' + canonical(obj[k]); }).join(',') + '}';
  }

  function sha256Hex(text) {
    var subtle = (global.crypto && global.crypto.subtle) || (typeof crypto !== 'undefined' && crypto.subtle);
    if (!subtle) return Promise.reject(new Error('WebCrypto SHA-256 is unavailable in this context.'));
    var data = new TextEncoder().encode(text);
    return subtle.digest('SHA-256', data).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    });
  }

  function buildEvidencePackage(fields) {
    var pkg = {
      version: 1,
      kind: 'aegisweb-evidence-package',
      fromNetwork: fields.fromNetwork,
      toNetwork: fields.toNetwork,
      caseSlug: fields.caseSlug,
      claim: fields.claim,
      verdict: fields.verdict,           // confirmed | contradicted | unverified
      confidence: fields.confidence,     // 0..1, model output from verified evidence
      sources: fields.sources || [],     // [{title, url}]
      relatedProtocol: fields.relatedProtocol || null,  // analyst-chosen link, human judgement
      protocolName: fields.protocolName || null,
      issuedAt: fields.issuedAt || new Date().toISOString()
    };
    return sha256Hex(canonical(pkg)).then(function (hash) {
      return { package: pkg, seal: hash, sealedAt: pkg.issuedAt };
    });
  }

  function verifyEvidencePackage(sealed) {
    if (!sealed || !sealed.package || typeof sealed.seal !== 'string') {
      return Promise.resolve({ ok: false, error: 'Package is missing its seal.' });
    }
    return sha256Hex(canonical(sealed.package)).then(function (hash) {
      if (hash !== sealed.seal) return { ok: false, error: 'Seal mismatch: package was altered after sealing.' };
      return { ok: true, package: sealed.package };
    });
  }

  function encodeForUrl(sealed) {
    var json = JSON.stringify(sealed);
    var b64 = (typeof btoa !== 'undefined')
      ? btoa(unescape(encodeURIComponent(json)))
      : Buffer.from(json, 'utf8').toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeFromUrl(str) {
    var b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var json = (typeof atob !== 'undefined')
      ? decodeURIComponent(escape(atob(b64)))
      : Buffer.from(b64, 'base64').toString('utf8');
    return JSON.parse(json);
  }

  var api = {
    canonical: canonical, sha256Hex: sha256Hex,
    buildEvidencePackage: buildEvidencePackage,
    verifyEvidencePackage: verifyEvidencePackage,
    encodeForUrl: encodeForUrl, decodeFromUrl: decodeFromUrl
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AegisEvidence = api;
})(typeof window !== 'undefined' ? window : globalThis);
