"""El motor Python debe producir exactamente lo mismo que el TypeScript (shared/golden-demo.json)."""
import json
from pathlib import Path

import pytest

from app.engine import ENGINE_VERSION, is_active, min_cut, prioritize, scenario_index
from app.importadores.bloodhound import parse_bloodhound

SHARED = Path(__file__).resolve().parents[2] / "shared"
GRAFO = json.loads((SHARED / "golden-grafo.json").read_text(encoding="utf-8"))
BLOODHOUND = json.loads((SHARED / "golden-bloodhound.json").read_text(encoding="utf-8"))


def test_version(golden):
    assert golden["engineVersion"] == ENGINE_VERSION


def test_scores_y_explicaciones(golden):
    r = prioritize(golden["input"])
    got = [{k: s[k] for k in ("id", "score", "band", "hopsToCrown", "onAttackPath", "explanation")} for s in r["scored"]]
    assert got == golden["expected"]["scored"]


def test_rutas_estrangulamientos_y_resumen(golden):
    r = prioritize(golden["input"])
    assert len(r["graph"]["paths"]) == golden["expected"]["paths"]
    assert r["graph"]["chokePoints"] == golden["expected"]["chokePoints"]
    assert r["summary"] == golden["expected"]["summary"]


def test_perfiles_de_ponderacion(golden):
    """Cada perfil (industrial/OT, banca) produce lo mismo en los dos motores."""
    assert set(golden["expected"]["profiles"]) == {"ot", "banca"}
    for profile, exp in golden["expected"]["profiles"].items():
        r = prioritize({**golden["input"], "profile": profile})
        assert r["profile"] == profile
        got = [{k: s[k] for k in ("id", "score", "band", "explanation")} for s in r["scored"]]
        assert got == exp["scored"], profile
        assert r["summary"] == exp["summary"], profile


def test_politicas_de_plazos(golden):
    """Cada política de plazos (estándar y categorías ENS) da los mismos días por hallazgo en los dos motores."""
    assert set(golden["expected"]["slaPolicies"]) == {"estandar", "ens_basica", "ens_media", "ens_alta"}
    for policy, exp in golden["expected"]["slaPolicies"].items():
        r = prioritize({**golden["input"], "slaPolicy": policy})
        assert r["slaPolicy"] == policy
        assert [{"id": s["id"], "slaDays": s["slaDays"]} for s in r["scored"]] == exp, policy


def test_politica_desconocida_cae_en_estandar():
    r = prioritize({"assets": [], "findings": [], "edges": [], "slaPolicy": "inventada"})
    assert r["slaPolicy"] == "estandar"


@pytest.mark.parametrize("caso", sorted(GRAFO))
def test_calculo_exacto_del_grafo(caso):
    """Rutas, probabilidades, dominadores, red, escenarios y corte mínimo: lo mismo en los dos motores."""
    inp, exp = GRAFO[caso]["input"], GRAFO[caso]["expected"]
    r = prioritize(inp)
    g = r["graph"]
    assert [[e["id"], e["probability"]] for e in g["edges"]] == exp["edges"]
    assert len(g["paths"]) == exp["listed"]
    assert g["paths"][:25] == exp["paths"]
    for k in ("total", "countMode", "truncated", "targets", "onPath", "chokePoints", "nodePathCount", "edgePathCount", "blockedByNetwork"):
        assert g[k] == exp[k], k
    assert r["summary"] == exp["summary"]
    assert scenario_index(g, inp["findings"], r["scored"]) == exp["index"]
    corregibles = {f["id"] for f in inp["findings"] if is_active(f)}
    puntos = {s["id"]: s["score"] for s in r["scored"]}
    assert min_cut(g["edges"], [t["id"] for t in g["targets"]], corregibles, puntos) == exp["minCut"]


@pytest.mark.parametrize("caso", sorted(BLOODHOUND))
def test_importador_de_bloodhound(caso):
    """SharpHound, AzureHound y los dos juntos: los mismos activos, hallazgos y relaciones en los dos motores."""
    r = parse_bloodhound([(SHARED / "samples" / f).read_text(encoding="utf-8") for f in BLOODHOUND[caso]["files"]])
    exp = BLOODHOUND[caso]["expected"]
    for k in ("summary", "assets", "edges", "scenarios", "findings"):
        assert r[k] == exp[k], k
