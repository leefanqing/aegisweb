/* AegisWeb eight-factor valuation model (M2, own code).
 * Implied FDV = TVL x M_cat x F_momentum x F_maturity x F_chain x F_scale
 *               x F_tge x F_b2b x F_infra
 * Model: radar-8f-v2-preview. Same formula as tools/compute-top20.py;
 * Top 16 values were verified identical to the v2 spotlight board.
 * Pure functions, usable in the browser and under Node.
 */
(function (global) {
  'use strict';

  var M_CAT = {
    Dexs: 0.55, Derivatives: 0.55, Perpetuals: 0.55,
    'Prediction Market': 0.5, 'Leveraged Farming': 0.5,
    'Basis Trading': 0.45, 'Liquidity Manager': 0.45,
    'Risk Curators': 0.42, 'Onchain Capital Allocator': 0.42,
    Chain: 0.4, 'Interest Rate Derivatives': 0.4, 'Options Vault': 0.4,
    Lending: 0.38, CDP: 0.38, 'Collateral Markets': 0.38,
    Stablecoins: 0.35, Payments: 0.35, RWA: 0.32,
    'Dual-Token Stablecoin': 0.32, 'Yield Aggregator': 0.3, Indexes: 0.3,
    'Uncollateralized Lending': 0.3, CeDeFi: 0.3, 'Crypto Card Issuer': 0.3,
    Yield: 0.28, Farm: 0.28, 'Anchor BTC': 0.25, 'Decentralized BTC': 0.25,
    'Stablecoin Wrapper': 0.22, 'Staking Pool': 0.2, Restaking: 0.18
  };
  var HOT = ['Solana', 'Base', 'Arbitrum', 'Sui', 'Hyperliquid L1', 'Monad', 'Berachain', 'Ethereum'];
  var TGE_HIGH = ['Dexs', 'Derivatives', 'Perpetuals', 'Lending', 'CDP', 'Yield',
    'Yield Aggregator', 'Farm', 'Restaking', 'Prediction Market',
    'Leveraged Farming', 'Options Vault', 'Interest Rate Derivatives',
    'RWA', 'Indexes', 'Collateral Markets', 'Basis Trading', 'Liquidity Manager'];
  var TGE_MED = ['Onchain Capital Allocator', 'Stablecoins', 'Dual-Token Stablecoin',
    'CeDeFi', 'Uncollateralized Lending', 'Crypto Card Issuer'];
  var TGE_LOW = ['Risk Curators', 'Payments', 'Chain', 'Staking Pool',
    'Stablecoin Wrapper', 'Anchor BTC', 'Decentralized BTC'];
  var INFRA_CATS = ['Restaking', 'Collateral Markets', 'RWA', 'Lending', 'Basis Trading'];
  var OVERRIDES = { usdd: 0.12, 'bittensor-dtao': 0.15, 'lightning-network': 0.10 };
  var MODEL_VERSION = 'radar-8f-v2-preview';
  var MODEL_TEXT = 'Implied FDV = TVL x M_cat x F_momentum x F_maturity x F_chain x F_scale x F_tge (TGE probability) x F_b2b (B2B curator discount) x F_infra (native-protocol capital multiplier)';

  function ageDays(asOf, listedAt) {
    if (!listedAt) return null;
    var a = Date.parse(asOf + 'T00:00:00Z'), b = Date.parse(listedAt + 'T00:00:00Z');
    if (!isFinite(a) || !isFinite(b)) return null;
    return Math.max(0, Math.floor((a - b) / 86400000));
  }
  function mCat(cat) {
    if (cat && M_CAT.hasOwnProperty(cat)) return M_CAT[cat];
    var c = (cat || '').toLowerCase();
    if (c.indexOf('dex') !== -1) return 0.55;
    if (c.indexOf('lend') !== -1 || c.indexOf('cdp') !== -1) return 0.38;
    if (c.indexOf('yield') !== -1) return 0.28;
    if (c.indexOf('stable') !== -1) return 0.35;
    if (c.indexOf('bridge') !== -1) return 0.3;
    if (c.indexOf('stak') !== -1 || c.indexOf('restak') !== -1) return 0.2;
    if (c.indexOf('rwa') !== -1) return 0.32;
    return 0.35;
  }
  function momentumMult(ch) { return 1 + 0.45 * Math.tanh((typeof ch === 'number' ? ch : 0) / 25); }
  function maturityMult(age) {
    if (age === null) return 1;
    if (age < 30) return 0.85 + 0.2 * (age / 30);
    if (age < 90) return 1.05 + 0.1 * ((age - 30) / 60);
    if (age < 365) return 1.15;
    if (age < 540) return 1.15 - 0.05 * ((age - 365) / 175);
    if (age < 1000) return 1.1 - 0.2 * ((age - 540) / 460);
    return 0.85;
  }
  function chainMult(chains) {
    var n = chains.length;
    var bonus = n <= 1 ? 0 : n <= 3 ? 0.03 : n <= 7 ? 0.06 : 0.09;
    var hot = 0;
    chains.forEach(function (c) { if (HOT.indexOf(c) !== -1) hot++; });
    return Math.min(1.15, 1 + bonus + Math.min(0.06, hot * 0.02));
  }
  function scaleMult(tvl) {
    if (tvl <= 50000000) return 1;
    return Math.max(0.55, Math.pow(tvl / 50000000, -0.12));
  }
  function tgeBase(cat) {
    if (TGE_HIGH.indexOf(cat) !== -1) return 1;
    if (TGE_MED.indexOf(cat) !== -1) return 0.85;
    if (TGE_LOW.indexOf(cat) !== -1) return 0.6;
    var c = (cat || '').toLowerCase();
    if (c.indexOf('curator') !== -1) return 0.6;
    if (c.indexOf('allocator') !== -1 || c.indexOf('stable') !== -1) return 0.85;
    if (c.indexOf('pay') !== -1 || c.indexOf('chain') !== -1 || c.indexOf('stak') !== -1) return 0.6;
    return 0.9;
  }
  function tgeMult(p, age) {
    if (OVERRIDES.hasOwnProperty(p.slug)) return OVERRIDES[p.slug];
    var t = tgeBase(p.category);
    if (age === null) t *= 0.95;
    else if (age > 1500) t *= 0.8;
    return Math.round(t * 1e4) / 1e4;
  }
  function b2bMult(cat) {
    if (cat === 'Risk Curators') return 0.18;
    return cat === 'Onchain Capital Allocator' ? 0.72 : 1;
  }
  function infraMult(cat) { return INFRA_CATS.indexOf(cat) !== -1 ? 1.8 : 1; }
  function round4(n) { return Math.round(n * 1e4) / 1e4; }

  function rawFactors(p, asOf) {
    var age = ageDays(asOf, p.listed_at);
    return {
      m_cat: mCat(p.category),
      momentum: momentumMult(p.change_7d),
      maturity: maturityMult(age),
      chain: chainMult(p.chains || []),
      scale: scaleMult(p.tvl_usd),
      tge: tgeMult(p, age),
      b2b: b2bMult(p.category),
      infra: infraMult(p.category),
      age_days: age
    };
  }
  function factorsFor(p, asOf) {
    // Display values are rounded to 4 decimals; the valuation itself uses
    // the unrounded factors (same as the reference model).
    var f = rawFactors(p, asOf);
    var out = {};
    Object.keys(f).forEach(function (k) {
      out[k] = (k === 'age_days') ? f[k] : round4(f[k]);
    });
    return out;
  }
  function impliedValue(p, asOf, tgeOverride) {
    var f = rawFactors(p, asOf);
    var tge = (typeof tgeOverride === 'number') ? tgeOverride : f.tge;
    var raw = p.tvl_usd * f.m_cat * f.momentum * f.maturity * f.chain * f.scale * tge * f.b2b * f.infra;
    var implied = Math.min(1e14, Math.max(1, Math.round(raw)));
    return { implied: implied, factors: factorsFor(p, asOf), tgeUsed: tge,
             fdv_tvl: Math.round((implied / Math.max(1, p.tvl_usd)) * 1e4) / 1e4 };
  }
  function tgeUrgency(age) {
    if (age === null) return 'UNKNOWN';
    if (age < 90) return 'EARLY';
    if (age <= 540) return 'TGE WINDOW';
    return 'LATE';
  }

  var api = {
    MODEL_VERSION: MODEL_VERSION, MODEL_TEXT: MODEL_TEXT,
    ageDays: ageDays, factorsFor: factorsFor, impliedValue: impliedValue,
    tgeUrgency: tgeUrgency
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AegisModel = api;
})(typeof window !== 'undefined' ? window : globalThis);
