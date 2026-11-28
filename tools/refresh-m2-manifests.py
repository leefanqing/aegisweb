#!/usr/bin/env python3
"""AegisWeb M2 manifest/network refresh (own code, data edits only).

Site A: description + sample queries now name the 12 real Delphi cases;
agentTools gain send_evidence_package; front agent gains the peer evidence
package step in its instructions.
Site B: description + sample queries now name the Top 20 eight-factor board;
agentTools gain receive_evidence_package + recalculate_valuation.
.hocon files are regenerated from the .network.json content (JSON is valid HOCON).
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

A_DESC = ("Verify a prediction-market or news claim against first-hand evidence: "
          "12 real DoraHacks Delphi evidence cases (2 judged/duplicate, 10 queued), "
          "sealed as signed evidence packages for the AlphaRadar peer. No betting, no wagering.")
B_DESC = ("Value no-token DeFi protocols from public evidence: Top 20 pre-token protocols "
          "by implied FDV under the eight-factor model (snapshot 2026-11-14), each with a "
          "6-step playbook; receives signed evidence packages from VeriPulse and recalculates "
          "TGE probability and implied FDV. Not investment advice.")

# --- Site A manifest ---
p = ROOT / "veripulse" / "agent-manifest.json"
m = json.loads(p.read_text())
m["actions"]["agentTools"] = ["search_sources", "verify_claim", "price_model", "check_compliance", "send_evidence_package"]
m["networks"][0]["description"] = A_DESC
m["networks"][0]["sample_queries"] = [
    "Verify the Valencia Marathon evidence case against its first-hand sources.",
    "Which of the 12 Delphi cases were judged duplicate, and why?",
    "Seal the PNOG evidence as a signed package and send it to AlphaRadar, linked to Veda.",
]
p.write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n")

# --- Site B manifest ---
p = ROOT / "alpharadar" / "agent-manifest.json"
m = json.loads(p.read_text())
m["actions"]["agentTools"] = ["search_sources", "verify_claim", "price_model", "check_compliance",
                              "receive_evidence_package", "recalculate_valuation"]
m["networks"][0]["description"] = B_DESC
m["networks"][0]["sample_queries"] = [
    "Which pre-token protocol ranks #1 by implied FDV, and what are its eight factors?",
    "Show the 6-step playbook for Veda.",
    "A verified evidence package just arrived for Veda — recalculate its TGE probability and implied FDV.",
]
p.write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n")

# --- Site A network ---
p = ROOT / "veripulse" / "veripulse_evidence_hub.network.json"
n = json.loads(p.read_text())
n["metadata"]["description"] = A_DESC
n["metadata"]["sample_queries"] = [
    "Verify the Valencia Marathon evidence case against its first-hand sources.",
    "Seal the PNOG evidence as a signed package and send it to AlphaRadar, linked to Veda.",
]
front = n["tools"][0]
front["function"]["description"] = ("Front agent for VeriPulse: routes a verification request to Scout, Verifier, Quant and "
    "SpecGuard, seals a signed evidence package for the AlphaRadar peer, and delegates DeFi valuation to it when needed.")
front["instructions"] = front["instructions"].replace(
    "When DeFi valuation is needed, delegate once to the AlphaRadar peer after visitor consent.",
    "When DeFi valuation is needed, seal the verified evidence as a signed package (website_send_evidence_package) "
    "and delegate once to the AlphaRadar peer after visitor consent. The package carries only public evidence — "
    "case, claim, verdict, confidence, source links and the analyst-chosen related protocol — never a key or private context.")
front["tools"] = ["scout_agent", "verifier_agent", "quant_agent", "specguard_agent",
                  "website_send_evidence_package", "http://localhost:8081/alpharadar_defi_mesh"]
p.write_text(json.dumps(n, indent=2, ensure_ascii=False) + "\n")
(ROOT / "veripulse" / "veripulse_evidence_hub.hocon").write_text(
    "# veripulse_evidence_hub network (JSON is a valid HOCON serialisation; see MVP Profile 0.3 section 2)\n"
    + p.read_text())

# --- Site B network ---
p = ROOT / "alpharadar" / "alpharadar_defi_mesh.network.json"
n = json.loads(p.read_text())
n["metadata"]["description"] = B_DESC
n["metadata"]["sample_queries"] = [
    "Which pre-token protocol ranks #1 by implied FDV, and what are its eight factors?",
    "A verified evidence package just arrived for Veda — recalculate its TGE probability and implied FDV.",
]
front = n["tools"][0]
front["function"]["description"] = ("Front agent for AlphaRadar: routes a valuation request to Scout, Verifier, Quant and "
    "SpecGuard, receives signed evidence packages from VeriPulse, and recalculates TGE probability and implied FDV.")
front["instructions"] = front["instructions"].replace(
    "When evidence verification is needed, delegate once to the VeriPulse peer after visitor consent.",
    "When a signed evidence package arrives from VeriPulse, verify its seal (website_receive_evidence_package) "
    "and recalculate the linked protocol with the eight-factor model, showing before/after. When evidence "
    "verification is needed, delegate once to the VeriPulse peer after visitor consent.")
front["tools"] = ["scout_agent", "verifier_agent", "quant_agent", "specguard_agent",
                  "website_receive_evidence_package", "http://localhost:8080/veripulse_evidence_hub"]
quant = [t for t in n["tools"] if t["name"] == "quant_agent"][0]
quant["tools"] = ["website_price_model", "website_recalculate_valuation"]
quant["instructions"] = quant["instructions"].replace(
    "Call website_price_model.",
    "Call website_price_model (or website_recalculate_valuation after a verified evidence package).")
p.write_text(json.dumps(n, indent=2, ensure_ascii=False) + "\n")
(ROOT / "alpharadar" / "alpharadar_defi_mesh.hocon").write_text(
    "# alpharadar_defi_mesh network (JSON is a valid HOCON serialisation; see MVP Profile 0.3 section 2)\n"
    + p.read_text())

print("manifests + networks refreshed (M2)")
