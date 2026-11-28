#!/usr/bin/env python3
# NOTE (release copy): reproduces the shipped data files from the
# author's private submission archives (absolute paths below); it is NOT
# needed to run the sites — the generated data files ship in this repo.
"""AegisWeb M2 helper (own code): rank the token-radar snapshot with the
documented 7-multiplier model (Implied FDV = TVL x M_cat x F_momentum x
F_maturity x F_chain x F_scale x F_tge x F_b2b), exactly as documented in
the token-radar model header. Reads the sealed snapshot JSON (data only),
writes the Top 20 to stdout as JSON. Does NOT run, import or copy any
token-radar code.
Usage: python3 tools/compute-top20.py <snapshot.json> [top_n]
"""
import json
import math
import re
import sys
from datetime import date

M_CAT = {
    "Dexs": 0.55, "Derivatives": 0.55, "Perpetuals": 0.55,
    "Prediction Market": 0.5, "Leveraged Farming": 0.5,
    "Basis Trading": 0.45, "Liquidity Manager": 0.45,
    "Risk Curators": 0.42, "Onchain Capital Allocator": 0.42,
    "Chain": 0.4, "Interest Rate Derivatives": 0.4, "Options Vault": 0.4,
    "Lending": 0.38, "CDP": 0.38, "Collateral Markets": 0.38,
    "Stablecoins": 0.35, "Payments": 0.35, "RWA": 0.32,
    "Dual-Token Stablecoin": 0.32, "Yield Aggregator": 0.3, "Indexes": 0.3,
    "Uncollateralized Lending": 0.3, "CeDeFi": 0.3, "Crypto Card Issuer": 0.3,
    "Yield": 0.28, "Farm": 0.28, "Anchor BTC": 0.25, "Decentralized BTC": 0.25,
    "Stablecoin Wrapper": 0.22, "Staking Pool": 0.2, "Restaking": 0.18,
}
HOT = {"Solana", "Base", "Arbitrum", "Sui", "Hyperliquid L1", "Monad", "Berachain", "Ethereum"}
TGE_HIGH = {"Dexs", "Derivatives", "Perpetuals", "Lending", "CDP", "Yield",
            "Yield Aggregator", "Farm", "Restaking", "Prediction Market",
            "Leveraged Farming", "Options Vault", "Interest Rate Derivatives",
            "RWA", "Indexes", "Collateral Markets", "Basis Trading", "Liquidity Manager"}
TGE_MED = {"Onchain Capital Allocator", "Stablecoins",
           "Dual-Token Stablecoin", "CeDeFi", "Uncollateralized Lending", "Crypto Card Issuer"}
# v2: Risk Curators moved to the low base rate (0.60).
TGE_LOW = {"Risk Curators", "Payments", "Chain", "Staking Pool", "Stablecoin Wrapper", "Anchor BTC", "Decentralized BTC"}
INFRA_CATS = {"Restaking", "Collateral Markets", "RWA", "Lending", "Basis Trading"}
OVERRIDES = {"usdd": 0.12, "bittensor-dtao": 0.15, "lightning-network": 0.10}
# Audit blacklist (identity labels only, from the curated audit): sub-versions /
# wrapped / bridged / chain products that are not pre-token launches.
AUDIT_EXCLUDED = {
    "abstract", "adrastea-validator", "apex-omni", "bend", "bitlayer-ybtc-family",
    "boros", "bouncebit-prime", "btcfi-cdp", "bucket-cdp", "chain-fusion",
    "flux-finance", "gmx-solana", "katana-dex", "katana-pre-launch", "kava-mint",
    "manta-cedefi", "metalx-swap", "plasma-one", "plasma-saving-vaults", "qearn",
    "rif-on-chain", "set-protocol", "stellar-amm", "stellar-dex",
    "sygnum-fiusd-liquidity-fund", "valantis-sthype-restaking", "xion-finance", "xrpl-dex",
}
EXCLUDED_CATS = {"Bridge", "Canonical Bridge", "Liquid Staking", "Liquid Restaking", "Restaked BTC", "CEX"}
CEX_PREFIX = ("Binance", "Coinbase", "Bybit", "Kraken", "Bitget", "OKX", "Bitfinex", "Gemini")
VERSIONED = re.compile(r"\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$")


def age_days(as_of, listed_at):
    if not listed_at:
        return None
    a = date.fromisoformat(as_of)
    b = date.fromisoformat(listed_at)
    return max(0, (a - b).days)


def m_cat(cat):
    if cat in M_CAT:
        return M_CAT[cat]
    c = (cat or "").lower()
    if "dex" in c:
        return 0.55
    if "lend" in c or "cdp" in c:
        return 0.38
    if "yield" in c:
        return 0.28
    if "stable" in c:
        return 0.35
    if "bridge" in c:
        return 0.3
    if "stak" in c or "restak" in c:
        return 0.2
    if "rwa" in c:
        return 0.32
    return 0.35


def momentum(ch):
    return 1 + 0.45 * math.tanh((ch or 0) / 25)


def maturity(age):
    if age is None:
        return 1.0
    if age < 30:
        return 0.85 + 0.2 * (age / 30)
    if age < 90:
        return 1.05 + 0.1 * ((age - 30) / 60)
    if age < 365:
        return 1.15
    if age < 540:
        return 1.15 - 0.05 * ((age - 365) / 175)
    if age < 1000:
        return 1.1 - 0.2 * ((age - 540) / 460)
    return 0.85


def chain_mult(chains):
    n = len(chains)
    bonus = 0 if n <= 1 else 0.03 if n <= 3 else 0.06 if n <= 7 else 0.09
    hot = sum(1 for c in chains if c in HOT)
    return min(1.15, 1 + bonus + min(0.06, hot * 0.02))


def scale_mult(tvl):
    if tvl <= 50_000_000:
        return 1.0
    return max(0.55, (tvl / 50_000_000) ** -0.12)


def tge_base(cat):
    if cat in TGE_HIGH:
        return 1.0
    if cat in TGE_MED:
        return 0.85
    if cat in TGE_LOW:
        return 0.6
    c = (cat or "").lower()
    if "curator" in c:
        return 0.6
    if "allocator" in c or "stable" in c:
        return 0.85
    if "pay" in c or "chain" in c or "stak" in c:
        return 0.6
    return 0.9


def tge_mult(p, age):
    if p["slug"] in OVERRIDES:
        return OVERRIDES[p["slug"]]
    t = tge_base(p.get("category"))
    if age is None:
        t *= 0.95
    elif age > 1500:
        t *= 0.8
    return round(t, 4)


def b2b_mult(cat):
    # v2: pure B2B vault curators 0.18; allocators keep 0.72; others 1.0.
    if cat == "Risk Curators":
        return 0.18
    return 0.72 if cat == "Onchain Capital Allocator" else 1.0


def infra_mult(cat):
    return 1.8 if cat in INFRA_CATS else 1.0


def is_pre_token(p):
    return p.get("mcap_usd") is None and p.get("gecko_id") is None and p.get("symbol") is None


def is_rankable(p):
    if not is_pre_token(p):
        return False
    if p.get("category") in EXCLUDED_CATS:
        return False
    if VERSIONED.search(p["name"] or ""):
        return False
    spaced = f" {p['name'].lower()} "
    if " wrapped " in spaced or " staked " in spaced or " staking " in spaced:
        return False
    if any(p["name"].startswith(x) for x in CEX_PREFIX):
        return False
    if p["slug"] in AUDIT_EXCLUDED:
        return False
    return True


def main():
    snap = json.load(open(sys.argv[1]))
    top_n = int(sys.argv[2]) if len(sys.argv) > 2 else 20
    by_slug = {p["slug"]: p for p in snap["protocols"]}
    chosen = {}
    for slug in snap["watchlist"]:
        if slug in by_slug:
            chosen[slug] = by_slug[slug]
    early = [p for p in snap["protocols"]
             if p["slug"] not in chosen and is_rankable(p) and p["tvl_usd"] < snap["floor_usd"]]
    early.sort(key=lambda p: (-p["tvl_usd"], p["slug"]))
    for p in early:
        chosen[p["slug"]] = p
    rows = []
    for p in chosen.values():
        age = age_days(snap["as_of"], p.get("listed_at"))
        mc, mo, ma, ch, sc = m_cat(p.get("category")), momentum(p.get("change_7d")), maturity(age), chain_mult(p.get("chains") or []), scale_mult(p["tvl_usd"])
        tg, bb, inf = tge_mult(p, age), b2b_mult(p.get("category")), infra_mult(p.get("category"))
        implied = min(10**14, max(1, round(p["tvl_usd"] * mc * mo * ma * ch * sc * tg * bb * inf)))
        rows.append({
            "slug": p["slug"], "name": p["name"], "category": p.get("category"),
            "chains": p.get("chains") or [], "tvl_usd": p["tvl_usd"],
            "change_7d": p.get("change_7d"), "listed_at": p.get("listed_at"),
            "age_days": age, "implied_value_usd": implied,
            "fdv_tvl": round(implied / max(1, p["tvl_usd"]), 4),
            "factors": {"m_cat": mc, "momentum": round(mo, 4), "maturity": round(ma, 4),
                        "chain": round(ch, 4), "scale": round(sc, 4), "tge": tg, "b2b": bb,
                        "infra": inf},
            "tge_urgency": "UNKNOWN" if age is None else "EARLY" if age < 90 else "TGE WINDOW" if age <= 540 else "LATE",
        })
    rows.sort(key=lambda r: (-r["implied_value_usd"], r["slug"]))
    for i, r in enumerate(rows[:top_n], 1):
        r["rank"] = i
    out = {"as_of": snap["as_of"], "source": snap["source"], "model": "radar-8f-v2-preview",
           "model_text": "Implied FDV = TVL x M_cat x F_momentum x F_maturity x F_chain x F_scale x F_tge x F_b2b x F_infra",
           "board_size": len(rows), "rows": rows[:top_n]}
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
