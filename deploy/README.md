# Deploy pack — public HTTPS + CORS (AegisWeb M2)

The two sites are static files only (HTML + JS + JSON). No server code, no
database, no key on the server. Deploy each directory as its own site:

| Site | Directory | Local dev |
|------|-----------|-----------|
| VeriPulse Evidence Hub | `veripulse/` | http://localhost:8080 |
| AlphaRadar DeFi Mesh | `alpharadar/` | http://localhost:8081 |

## Option 1 — Caddy (recommended, TLS automatic)

```bash
# on the host, in the aegisweb/ directory:
sed -i 's/veripulse.example.com/<your-veripulse-domain>/; s/alpharadar.example.com/<your-alpharadar-domain>/' deploy/Caddyfile
caddy run --config deploy/Caddyfile --adapter caddyfile
```

Caddy obtains certificates automatically and serves both sites with the
CORS headers in the Caddyfile.

## Option 2 — nginx + certbot

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/aegisweb
# edit the two server_name lines and the cert paths, then:
sudo ln -s /etc/nginx/sites-available/aegisweb /etc/nginx/sites-enabled/
sudo certbot --nginx -d <your-veripulse-domain> -d <your-alpharadar-domain>
sudo nginx -t && sudo systemctl reload nginx
```

## Option 3 — static host (Cloudflare Pages / Netlify / GitHub Pages)

Publish each directory as a separate site/project. Add these response
headers (or a `_headers` / `netlify.toml` equivalent) on every host:

```
Access-Control-Allow-Origin: *     # on agent-manifest.json, *.network.json, links.json, data/*.json
```

## After deploy — update the peer URLs

`links.json`, the two `index.html` files (`peerUrl`), the two
`agent-manifest.json` files (`linking.imports`, `allowed_peers` — add the
deployed origin, the allowlist check is origin-level) and the two
`.network.json` files (`link_labels`, front agent tool URLs) currently
point at `http://localhost:8080` / `:8081`. Replace those origins with the
deployed `https://…` origins (and regenerate the `.hocon` files from the
`.network.json` files with `python3 tools/refresh-m2-manifests.py`), re-run
`python3 tools/check-spec6.py`, and re-take the screenshots.

## Verify (from any machine)

```bash
curl -sI https://<your-veripulse-domain>/agent-manifest.json | grep -i access-control
curl -s https://<your-veripulse-domain>/agent-manifest.json | head -c 200
curl -s https://<your-alpharadar-domain>/agent-manifest.json | head -c 200
```

Both manifests must load cross-origin with `Access-Control-Allow-Origin: *`,
and each site's page must show the §6 inspector at 7/7 PASS.
