# Deployment — public HTTPS + CORS

**Verdict: GitHub Pages is the primary route.** It is $0, zero-maintenance,
and every compatibility question was verified against the live service on
2026-11-26. The VPS + Caddy fallback configuration is in `deploy/`.

**Do not push anything to a public host until the project owner confirms
the repository name and the Pages URLs.** Everything below is prepared;
nothing here has been deployed.

## Evaluation

| Criterion | GitHub Pages (primary) | VPS + Caddy (fallback) |
|---|---|---|
| Cost | $0 (free tier, no card) | $0 (free tier, no card, no paid upgrade) |
| HTTPS | Automatic, built-in | Caddy automatic TLS (needs a domain + DNS) |
| CORS for cross-site fetch | **Verified live 2026-11-26:** `curl -sI https://pages.github.com/` returns `access-control-allow-origin: *`. Both sites also share one Pages host, so the peer manifest fetch is same-origin anyway | `deploy/Caddyfile` sets `Access-Control-Allow-Origin *` on manifest / network / links / data |
| Maintenance | Zero — static files, no process to keep alive | A VPS to keep up, Caddy to reload, certs to watch |
| Uptime risk | GitHub's Pages infra; judges can open the link any time | The operator maintains the VPS and verifies its availability |
| Setup effort | Create repo → push → enable Pages (~10 min) | DNS + `rsync` + Caddy reload (~30 min, needs the node up) |
| Repo shape | One repo, two folders (`veripulse/`, `alpharadar/`), project Pages URL `https://leefanqing.github.io/aegisweb/` | Same tree, served from two vhosts |

Why Pages works: both pages compute their own base from the current URL
(`location.origin + location.pathname`, so every same-site fetch is
relative to wherever the page is mounted — domain root locally, the
`/aegisweb/veripulse/` subpath on Pages), and the peer base is derived
from the peer URL by stripping its last path segment. The only values
that name an origin are the **peer URLs** and the **allowed-peers lists**
(see §1 below). The in-page inspector derives the peer base the same way
and fetches `agent-manifest.json` from that base, so a peer URL of the
form `https://leefanqing.github.io/aegisweb/alpharadar/alpharadar_defi_mesh`
resolves to
`https://leefanqing.github.io/aegisweb/alpharadar/agent-manifest.json`
exactly as the local `http://localhost:8081/…` URL does. This subpath
behaviour was verified locally before release
(`python3 tools/check-spec6.py --base-url http://127.0.0.1:8090/aegisweb`
against a one-port simulation: 14/14 §6, 6/6 M2, secrets PASS).

## 1. The one change a public deploy needs: peer origins + allowed peers

Two things must name the public origin — the **peer URLs** (5 files per
site: `index.html`, `links.json`, `agent-manifest.json`,
`<network>.network.json`, `<network>.hocon`) and the **`allowed_peers`
lists** in both manifests (the demo loop's allowlist check is
origin-level: without the public origin in the list, the peer step stops
with "Denied origin blocked"). Run this from the repo root after choosing
`leefanqing` (your GitHub username):

```bash
SITE=https://leefanqing.github.io/aegisweb
python3 - <<'EOF'
import json
from pathlib import Path
site = "https://leefanqing.github.io/aegisweb"  # <-- set your Pages prefix here
origin = "https://leefanqing.github.io"         # <-- its origin (for allowed_peers)
subs = [("http://localhost:8081/alpharadar_defi_mesh", f"{site}/alpharadar/alpharadar_defi_mesh"),
        ("http://localhost:8080/veripulse_evidence_hub", f"{site}/veripulse/veripulse_evidence_hub")]
for f in [Path("veripulse/index.html"), Path("veripulse/links.json"),
          Path("veripulse/agent-manifest.json"),
          Path("veripulse/veripulse_evidence_hub.network.json"),
          Path("veripulse/veripulse_evidence_hub.hocon"),
          Path("alpharadar/index.html"), Path("alpharadar/links.json"),
          Path("alpharadar/agent-manifest.json"),
          Path("alpharadar/alpharadar_defi_mesh.network.json"),
          Path("alpharadar/alpharadar_defi_mesh.hocon")]:
    t = f.read_text()
    for a, b in subs:
        t = t.replace(a, b)
    f.write_text(t)
for m in [Path("veripulse/agent-manifest.json"), Path("alpharadar/agent-manifest.json")]:
    d = json.loads(m.read_text())
    if origin not in d["allowed_peers"]:
        d["allowed_peers"].append(origin)
    m.write_text(json.dumps(d, indent=2))
print("peer origins + allowed_peers updated for", site)
EOF
grep -rn "localhost:808" veripulse/ alpharadar/  # expect: no peer URLs left
python3 tools/check-spec6.py --base-url "$SITE"  # needs the subpath server running (tools/serve-subpath.py .)
```

To roll back to local-only, reverse the substitution (`$SITE/…` →
`http://localhost:8081/…` / `http://localhost:8080/…`) and remove the
public origin from both `allowed_peers` lists.

## 2. GitHub Pages — one-click checklist

1. Create a **public** repository named `aegisweb` on GitHub. If that
   name is already taken under the account, use
   `aegisweb-agentic-mesh` instead — and replace every
   `leefanqing.github.io/aegisweb` in this document (and in the
   `scripts/publish-gh-pages.sh` `REPO` variable) with
   `leefanqing.github.io/aegisweb-agentic-mesh`.
2. From the repo root:
   ```bash
   git init && git add -A && git commit -m "AegisWeb M3 release (MIT)"
   git branch -M main
   git remote add origin https://github.com/leefanqing/aegisweb.git
   git push -u origin main
   ```
3. GitHub → repository **Settings → Pages → Build and deployment →
   Deploy from a branch → `main` / `/ (root)` → Save.
4. Wait for the Pages build (~1 min), then apply §1 (peer origins),
   commit and push again.
5. Verify in a browser and from the terminal:
   ```bash
   curl -s https://leefanqing.github.io/aegisweb/veripulse/agent-manifest.json | head -c 200
   curl -s https://leefanqing.github.io/aegisweb/alpharadar/agent-manifest.json | head -c 200
   curl -sI https://leefanqing.github.io/aegisweb/veripulse/ | grep -i access-control-allow-origin
   # open https://leefanqing.github.io/aegisweb/veripulse/?stream=1&inspect=1&peer=1&case=valencia
   # the in-page inspector must show 7/7 PASS and the peer step must load AlphaRadar
   ```
6. Paste the two public URLs into the Devpost submission (see
   `../aegisweb-devpost-draft.md` in the project workspace).

## 3. VPS + Caddy fallback checklist

1. Replace `deploy`, `vps.example.com` and port `22` with your own SSH
   settings. Check the connection with `ssh -p 22 deploy@vps.example.com 'echo OK'`.
2. Point two DNS A records at the node IP (e.g. `veripulse.example.com`,
   `alpharadar.example.com`), or use the node's hostname.
3. `rsync -av --delete -e 'ssh -p 22' ./ deploy@vps.example.com:/srv/aegisweb/` —
   then edit `deploy/Caddyfile` to the real domains and
   `sudo cp deploy/Caddyfile /etc/caddy/Caddyfile && sudo systemctl reload caddy`.
4. Apply the §1 substitution with the real `https://` origins instead of
   the Pages URLs, commit the change in the repo (keep the Pages URLs
   as the documented default), and verify with the same `curl` checks
   as §2 step 5 plus `curl -sI https://veripulse.example.com/ | grep -i access-control-allow-origin`.
5. Free-tier discipline: no card bound, no paid plan, no paid add-on —
   if any step asks for payment, stop and report it.

## 4. What is deliberately NOT done here

- No repository has been created, no code has been pushed, no DNS has
  been changed. The owner confirms the repo name and URLs first.
- No domain has been bought and no paid tier has been touched.
- The `localhost` peer URLs ship as the default, so a fresh clone runs
  locally with zero configuration.
