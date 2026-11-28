# AegisWeb — Autonomous Multi-Agent Evidence & DeFi Intelligence Mesh

![AegisWeb concept cover](assets/aegisweb-concept-cover.png)

**Open Agentic Web Challenge · Devpost $10,000 · Sponsor: Cognizant**
**Submission closes 2027-01-12 01:00 JST**

> Two interoperating agent sites on the Open Agentic Web. **VeriPulse**
> verifies prediction-market and news claims against first-hand evidence;
> **AlphaRadar** values pre-token DeFi protocols. They discover each other
> through `links.json`, exchange **signed evidence packages**, and
> recalculate valuations live — with no key, no account, and no server
> required to run the demo.

| Check | Result |
|---|---|
| MVP Profile 0.3 §6 compliance (7 items × 2 sites) | **14/14 PASS** |
| Milestone 2 checks (real data, evidence round-trip, screenshots, deploy pack, live test) | **6/6 PASS** |
| Secrets scan (no key or credential anywhere in the tree) | **PASS** |
| Live BYOK inference (Gemini, one minimal call, key cleared) | **OK · 2,581 ms** |
| License | **MIT** |

## Live demo

| Site | Local | Public (after deploy — see `docs/DEPLOYMENT.md`) |
|---|---|---|
| VeriPulse — Evidence Hub | http://localhost:8080 | `https://leefanqing.github.io/aegisweb/veripulse/` |
| AlphaRadar — DeFi Mesh | http://localhost:8081 | `https://leefanqing.github.io/aegisweb/alpharadar/` |

No sign-up, no key: press **▶ Streaming demo (no key)** and watch the
five agents work. To run a live model, paste a key in the BYOK panel —
it stays in that browser's `localStorage` and is never sent to a peer,
never stored in this repository, and never leaves your machine except to
the router you choose.

## Architecture

```mermaid
flowchart LR
    subgraph A["VeriPulse :8080 — Evidence Hub"]
        AF[veripulse_front] --> AS[scout_agent]
        AF --> AV[verifier_agent]
        AF --> AQ[quant_agent]
        AF --> AG[specguard_agent]
    end
    subgraph B["AlphaRadar :8081 — DeFi Mesh"]
        BF[alpharadar_front] --> BS[scout_agent]
        BF --> BV[verifier_agent]
        BF --> BQ[quant_agent]
        BF --> BG[specguard_agent]
    end
    A -- "signed evidence package<br/>(SHA-256 seal, public_claim_text only)" --> B
    B -- "recalculated TGE probability<br/>+ implied FDV (before / after)" --> A
    A <--> |"discovery via links.json<br/>exact network names" | B
```

Each site publishes an `agent-manifest.json`, a resolved `.network.json`
(plus the `.hocon` source — JSON is valid HOCON), a `links.json`, and a
hand-written, zero-dependency browser runtime (`js/aegis-runtime.js`).
There is no build step, no bundler, no backend: the whole mesh is static
files plus an optional `python3 tools/serve.py` for local development.

### The five agents (per site)

| Agent | Role |
|---|---|
| `*_front` | Receives the request, delegates to the four specialists, and — only with the visitor's explicit approval — loads the exact peer network by name and sends the evidence package. |
| `scout_agent` | Finds first-hand sources (`website_search_sources`). |
| `verifier_agent` | Cross-checks the claim against those sources (`website_verify_claim`). |
| `quant_agent` | Scores confidence / recomputes valuation (`website_price_model`, `website_recalculate_valuation`). |
| `specguard_agent` | Runs the §6 7-item live inspector in the page (`website_check_compliance`). |

## Real data, not placeholders

### Site A — 12 real DoraHacks Delphi evidence cases

`veripulse/data/delphi-cases.json` — twelve genuine submissions from the
DoraHacks Delphi track (2 judged / duplicate, 10 queued at build time),
each with its submission ID, evidence note and first-hand source links.
Two examples: the Valencia Marathon winner-under-2:03:00 case
(`76171fba`, timeanddate.com forecast + 2025 champion Korir 2:02:24) and
the German Bundestag PNOG care-reform case (`db543d9a`, bundestag.de
Health Committee hearing, 2026-11-25). "Confirmed" in the demo always
means *the evidence note matches its sources* — never the market outcome.

### Site B — Top 20 pre-token DeFi protocols, eight-factor model

`alpharadar/data/top20.json` — the 20 highest-implied-FDV pre-token
protocols from a 758-protocol snapshot (as of 2026-11-14), valued by the
documented eight-factor model `radar-8f-v2-preview`:

> Implied FDV = TVL × M_cat × F_momentum × F_maturity × F_chain ×
> F_scale × F_tge × F_b2b × F_infra

The in-browser model (`js/model-8f.js`) recomputes every published value
**20/20 exactly**. Each protocol ships a 6-step playbook (cost and time
per step included).

| # | Protocol | Implied FDV | # | Protocol | Implied FDV |
|---|---|---|---|---|---|
| 1 | Veda | $277,428,680 | 11 | Tydro | $72,107,142 |
| 2 | OnRe | $162,922,554 | 12 | Axis | $66,285,367 |
| 3 | Upshift | $131,432,744 | 13 | Valos | $65,793,298 |
| 4 | OpenTrade | $120,503,372 | 14 | Gauntlet | $65,726,851 |
| 5 | R25 | $117,483,976 | 15 | Ember | $54,876,152 |
| 6 | Symbiotic | $110,559,718 | 16 | Lagoon | $38,107,244 |
| 7 | Plume Vaults | $107,480,626 | 17 | Lofty | $36,418,318 |
| 8 | Curvance | $98,169,391 | 18 | USDD | $35,595,654 |
| 9 | Steakhouse Financial | $93,721,906 | 19 | Current | $34,394,535 |
| 10 | Tori Finance | $75,534,964 | 20 | B14g | $32,700,326 |

## The cross-site flow (try it live)

1. On **VeriPulse**, pick the Valencia case and press
   **▶ Streaming demo (no key)**. Scout finds 2 first-hand sources,
   Verifier confirms the note, Quant scores confidence 0.85, SpecGuard
   runs the §6 inspector — then, with your approval, the front seals a
   **signed evidence package** (SHA-256 tamper-evidence seal) and offers
   an *Open in AlphaRadar* link.
2. On **AlphaRadar**, the package arrives via `?evidence=…`: the seal is
   verified, and the linked protocol is recalculated live —
   **Veda: TGE 0.85 → 0.9 · implied FDV $277,428,680 → $293,748,015**
   (FDV/TVL 0.1775 → 0.1879), with the before/after shown next to the
   Veda dossier.
3. Tamper with one byte of the package and AlphaRadar **rejects** it —
   the seal no longer matches. The seal is a content hash (tamper
   evidence), honestly labelled as such; it is not an identity signature,
   because no private key exists in this milestone.

![Streaming demo trace](screenshots/1-veripulse-streaming-demo.png)
![Evidence received and recalculated](screenshots/4-alpharadar-evidence-received.png)

## §6 compliance — all 7 items, both sites

Verified two ways: the **in-page live inspector** (press *Run the 7
checks now* — 7/7 PASS in a real browser on each site) and the
**offline checker** `python3 tools/check-spec6.py` (**14/14 PASS**,
plus 6/6 Milestone-2 checks and a secrets scan; last run recorded in
`tools/check-spec6-last.json`).

| §6 item | What it means here | How it is verified |
|---|---|---|
| §6.1 Publish network + manifest | Each site serves a valid manifest + 5-agent HOCON network from an ordinary static host | `validateManifest` + `validateNetwork` on the served files |
| §6.2 Run with default router + BYOK path | Default router is Otari (`alibaba/qwen3.8-flash`, `mock:false`); BYOK panel offers Otari + Gemini keys; the demo loop runs with no key | Manifest router fields + BYOK panel presence; live Gemini BYOK branch tested once (see below) |
| §6.3 Internal agent + grounded site action | The front delegates to 4 specialists; every step calls a grounded site action over real data files | Node harness runs the demo loop: sources found, verdict produced, model present, 7 compliance checks listed |
| §6.4 Load exact peer network after approval | After the visitor ticks approval, the front loads the peer manifest and checks the *exact* network name | Inspector fetches the peer manifest and matches `alpharadar_defi_mesh` / `veripulse_evidence_hub` by name; `links.json` binds the peer URL |
| §6.5 Peer never gets the key; cannot change router | The peer payload contains only `request` + `public_claim_text` — no key, router or model; the peer router is read-only metadata | `buildPeerRequest()` is the only peer-payload builder; payload keys asserted in the checker |
| §6.6 Private context absent at peer unless allowed | `metadata.private_context: {deny_by_default: true, allowed_fields: ["public_claim_text"]}` | Asserted on both networks |
| §6.7 Fail closed | Invalid network rejected, composition cycle detected, over-budget request stopped, denied origin blocked, `peer_policy.mode: closed` | Negative tests in the runtime harness |

## Quickstart (local, 2 minutes)

```bash
git clone https://github.com/leefanqing/aegisweb.git
cd aegisweb
python3 tools/serve.py        # VeriPulse on :8080, AlphaRadar on :8081
# open http://localhost:8080/ and http://localhost:8081/
# press "▶ Streaming demo (no key)" — no key, no account, $0
python3 tools/check-spec6.py  # 14/14 §6 + 6/6 M2 + secrets scan (needs the servers up)
```

Deep links for verification and sharing:

```
http://localhost:8080/?stream=1&inspect=1&peer=1&case=valencia
http://localhost:8081/?dossier=veda
http://localhost:8081/?evidence=<sealed-package>   # from VeriPulse's "Open in AlphaRadar"
```

## Verify it online (after deploy)

```bash
curl -s https://leefanqing.github.io/aegisweb/veripulse/agent-manifest.json | head -c 300
curl -s https://leefanqing.github.io/aegisweb/alpharadar/agent-manifest.json | head -c 300
curl -sI https://leefanqing.github.io/aegisweb/veripulse/ | grep -i access-control-allow-origin
# expected: access-control-allow-origin: *
```

## Keys, routers, and Otari

- **No key is needed** to run the demo, the checker, or the whole
  cross-site flow. Live inference is opt-in and bring-your-own-key.
- The default router is **Otari** (`https://api.otari.ai/api/v1`,
  model `alibaba/qwen3.8-flash`); a Gemini BYOK provider
  (`models/gemini-3.8-flash`) is wired as the second option. The live
  Gemini branch was exercised exactly once during development
  (`tools/live-inference-test.json`: reply "OK", 2,581 ms) and the key
  was cleared immediately afterwards; no key appears anywhere in this
  repository.
- A key entered in the BYOK panel lives only in that browser origin's
  `localStorage`. It is attached only to router requests, never to peer
  requests, and never to any file.
- **A note on Otari, for Otari's team:** if you run AegisWeb against
  Otari's router, we would welcome your feedback — which model, latency
  and failure modes you see, and whether the default `qwen3.8-flash`
  routing holds up under the cross-site demo load. Issues and pull
  requests are the fastest route; the in-page inspector names the exact
  §6 item any routing change would affect.

## Project structure

```
aegisweb/
├── index.html                  # landing page linking both sites
├── veripulse/                  # Site A — Evidence Hub (static site)
│   ├── agent-manifest.json     # Otari default router + BYOK, peer policy closed
│   ├── veripulse_evidence_hub.network.json / .hocon
│   ├── links.json              # peer discovery (localhost by default)
│   ├── data/delphi-cases.json  # 12 real Delphi cases
│   ├── js/                     # aegis-runtime, model-8f, evidence-package,
│   │                           # spec-inspector, app
│   ├── site-actions.js         # grounded site actions
│   └── bridge/action-bridge.html
├── alpharadar/                 # Site B — DeFi Mesh (same shape)
│   └── data/top20.json         # Top 20 + 8-factor model + playbooks
├── tools/
│   ├── serve.py                # local dev servers (:8080 / :8081, CORS *)
│   ├── check-spec6.py          # 14/14 §6 + 6/6 M2 + secrets scan
│   ├── live-inference-test.js  # one-shot BYOK live-branch test (reads ~/.gemini-api.env)
│   ├── compute-top20.py        # Top-20 ranking from a snapshot (provenance)
│   └── assemble-m2-data.py     # Delphi cases assembly (provenance)
├── screenshots/                # 4 × 1440×900 headless-Chromium captures
├── assets/aegisweb-concept-cover.png   # Seedream 5.5 concept cover, 2816×1584
├── deploy/                     # Caddyfile + nginx.conf + README (VPS option)
└── docs/DEPLOYMENT.md          # GitHub Pages vs VPS evaluation + checklists
```

`tools/compute-top20.py` and `tools/assemble-m2-data.py` reproduce the
shipped data files from the author's private submission archives; they
are provenance documentation and are **not** needed to run the sites.

## Known limits

- Local development is loopback HTTP (allowed by MVP §3.3); production
  must use HTTPS with CORS — see `docs/DEPLOYMENT.md`.
- The evidence "seal" is a SHA-256 content hash (tamper evidence), not
  an identity signature; no private key exists in this milestone.
- The live inference branch was tested once via Node through the same
  `AegisRuntime.callRouter` function, not via a browser BYOK-panel
  click (the panel uses the identical code path).
- No Devpost submission has been made yet; the <2-minute demo video is
  a separate milestone (script: see the project workspace).
- No betting, no wagering, no betting-side market anywhere in this
  project. Nothing here is investment advice.

## License

MIT — see [LICENSE](LICENSE).
