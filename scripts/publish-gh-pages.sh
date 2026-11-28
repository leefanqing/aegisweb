#!/usr/bin/env bash
# AegisWeb — one-command GitHub Pages publish.
# Run from the release-repo root (the directory containing README.md).
# What it does:
#   1. Picks the repo name (aegisweb, or aegisweb-agentic-mesh if taken).
#   2. Applies the Pages peer-origin substitution (docs/DEPLOYMENT.md §1).
#   3. Runs the offline checker as a pre-push gate (14/14 §6 + 6/6 M2).
#   4. Creates the PUBLIC repo leefanqing/<name> and pushes this tree to
#      its gh-pages branch, then enables GitHub Pages on that branch.
#   5. Prints the live URLs + verification commands.
# Requirements: git, gh (GitHub CLI) logged in (`gh auth login` once),
# python3. Nothing is paid; the repo is public and free.
# To use another account or repo name: GH_USER=... REPO=... ./scripts/publish-gh-pages.sh
set -euo pipefail

GH_USER="${GH_USER:-leefanqing}"
REPO="${REPO:-aegisweb}"
SITE="https://$GH_USER.github.io/$REPO"
ORIGIN="https://$GH_USER.github.io"

command -v git >/dev/null || { echo "git is required." >&2; exit 1; }
command -v gh >/dev/null || { echo "gh (GitHub CLI) is required: https://cli.github.com/" >&2; exit 1; }
command -v python3 >/dev/null || { echo "python3 is required." >&2; exit 1; }
if ! gh auth status >/dev/null 2>&1; then
  echo "gh is not logged in. Run once: gh auth login" >&2
  exit 1
fi
[ -f README.md ] && [ -d veripulse ] && [ -d alpharadar ] || {
  echo "Run this from the aegisweb-release repo root." >&2; exit 1; }

# 1. Repo name: fall back if aegisweb is already taken under the account.
if gh api "repos/$GH_USER/$REPO" >/dev/null 2>&1; then
  echo "Repo $GH_USER/$REPO already exists."
  if [ "$REPO" = "aegisweb" ]; then
    REPO="aegisweb-agentic-mesh"
    SITE="https://$GH_USER.github.io/$REPO"
    echo "Falling back to $GH_USER/$REPO (SITE=$SITE)."
    if gh api "repos/$GH_USER/$REPO" >/dev/null 2>&1; then
      echo "That name exists too — set REPO=... explicitly." >&2; exit 1
    fi
  else
    echo "Pushing to the existing repo (it must be public; check on github.com)." >&2
  fi
fi

# 2. Peer-origin substitution (idempotent) + allowed_peers.
SITE="$SITE" ORIGIN="$ORIGIN" python3 - <<'EOF'
import json, os
from pathlib import Path
site = os.environ["SITE"]
origin = os.environ["ORIGIN"]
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
print("peer origins + allowed_peers set for", site)
EOF

# 3. Pre-push gate: full checker on the local two-port servers.
python3 tools/check-spec6.py

# 4. Commit + create repo + push to gh-pages.
if [ ! -d .git ]; then git init -b main; fi
git add -A
git commit -m "AegisWeb M4 release (MIT) — Pages subpath verified 14/14" || echo "(nothing new to commit)"
if ! git remote get-url origin >/dev/null 2>&1; then
  gh repo create "$GH_USER/$REPO" --public --source=. --remote=origin \
    --description "AegisWeb — Autonomous Multi-Agent Evidence & DeFi Intelligence Mesh on the Open Agentic Web" || true
fi
git push -u origin HEAD:gh-pages

# 5. Enable Pages on gh-pages (tolerate "already enabled").
gh api "repos/$GH_USER/$REPO/pages" -X POST -f "source[branch]=gh-pages" -f "source[path]=/" 2>/dev/null \
  || echo "(Pages may already be enabled — check Settings → Pages.)"

echo
echo "Live in ~1 minute:"
echo "  Landing:  $SITE/"
echo "  VeriPulse: $SITE/veripulse/"
echo "  AlphaRadar: $SITE/alpharadar/"
echo
echo "Verify:"
echo "  curl -s $SITE/veripulse/agent-manifest.json | head -c 200"
echo "  curl -sI $SITE/veripulse/ | grep -i access-control-allow-origin"
echo "  Open $SITE/veripulse/?stream=1&inspect=1&peer=1&case=valencia"
echo "  (in-page inspector must show 7/7 PASS and the peer step must load AlphaRadar)"
