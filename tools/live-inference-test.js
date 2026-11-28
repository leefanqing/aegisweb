#!/usr/bin/env node
/* AegisWeb M2 live-inference test (own code, run once).
 * Makes ONE minimal call through the project's own AegisRuntime.callRouter
 * (the exact function the browser "Ask with live model" button calls),
 * provider gemini-byok (Google AI Studio OpenAI-compatible endpoint),
 * model models/gemini-3.8-flash, falling back once to models/gemini-4-carbon
 * if the first model is unavailable for this account.
 * The key is read from ~/.gemini-api.env, used only in this process, and
 * never written to any file: the result JSON records only provider/model/
 * status/reply-preview, and the key is gone when the process exits.
 * Usage is appended to AEGISWEB_USAGE_LOG (default ~/gemini-api-usage.log)
 * (token counts are n/a: the chat-completions wrapper does not return usage).
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const R = require('../veripulse/js/aegis-runtime.js');

const envPath = path.join(os.homedir(), '.gemini-api.env');
const env = fs.readFileSync(envPath, 'utf8');
const m = env.match(/^GEMINI_API_KEY=(.+)$/m);
if (!m) { console.error('live test: no GEMINI_API_KEY in ~/.gemini-api.env'); process.exit(2); }
const key = m[1].trim();
const provider = R.providers.find(p => p.id === 'gemini-byok');

async function attempt(model) {
  const t0 = Date.now();
  const text = await R.callRouter({ base_url: provider.base_url }, model, key,
    [{ role: 'user', content: 'Reply with the single word OK.' }]);
  return { model, ms: Date.now() - t0, reply: text.trim().slice(0, 120) };
}

(async () => {
  let result = null, tried = [];
  for (const model of ['models/gemini-3.8-flash', 'models/gemini-4-carbon']) {
    tried.push(model);
    try {
      result = await attempt(model);
      break;
    } catch (e) {
      console.error(`live test: ${model} failed: ${e.message}`);
      if (tried.length >= 2) throw e;
    }
  }
  const now = new Date();
  const stamp = now.toLocaleString('en-GB', { timeZone: 'Asia/Tokyo', hour12: false })
    .replace(',', '') + ' JST';
  const out = {
    success: true, provider: 'gemini-byok', base_url: provider.base_url,
    model: result.model, triedModels: tried, replyPreview: result.reply,
    durationMs: result.ms, testedAt: stamp,
    keyCleared: true,
    note: 'One minimal live call via AegisRuntime.callRouter (the browser BYOK branch). Key was used only in this process and never written to any file.'
  };
  fs.writeFileSync(path.join(__dirname, 'live-inference-test.json'), JSON.stringify(out, null, 2) + '\n');
  const logLine = `${stamp} aegisweb-m2 live-inference-test ${result.model} prompt=n/a out=n/a total=n/a (one minimal call; reply "${result.reply}")\n`;
  const usageLog = process.env.AEGISWEB_USAGE_LOG || path.join(os.homedir(), 'gemini-api-usage.log');
  fs.appendFileSync(usageLog, logLine);
  console.log('live test OK:', result.model, '->', JSON.stringify(result.reply), `(${result.ms} ms)`);
  // Key lives only in this process's memory; the process exits here.
})().catch(e => {
  console.error('live test FAILED:', e.message);
  process.exit(1);
});
