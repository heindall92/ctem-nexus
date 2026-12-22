"""Fase 4 · Validación: rutas de ataque, puntos de estrangulamiento y corte mínimo."""
from fastapi import APIRouter

from ..engine import analyze_graph, is_active, min_cut, prioritize, scenario_index
from ..models import EngineInput

router = APIRouter(prefix="/api/v1/validation", tags=["4 · Validación"])


@router.post("/attack-paths")
def attack_paths(payload: EngineInput) -> dict:
    g = analyze_graph(payload.to_engine())
    return {k: g[k] for k in ("paths", "chokePoints", "truncated", "edges", "total", "countMode", "targets", "blockedByNetwork")}


class CutInput(EngineInput):
    """Objetivos que se quieren aislar; sin lista, todos."""
    targets: list[str] | None = None


@router.post("/min-cut")
def minimum_cut(payload: CutInput) -> dict:
    """El menor conjunto de hallazgos cuya corrección deja sin ruta a los objetivos, y el índice del escenario."""
    inp = payload.to_engine()
    r = prioritize(inp)
    g = r["graph"]
    metas = [t["id"] for t in g["targets"] if payload.targets is None or t["id"] in payload.targets]
    corte = min_cut(g["edges"], metas, {f["id"] for f in inp["findings"] if is_active(f)}, {s["id"]: s["score"] for s in r["scored"]})
    return {**corte, "scenarioIndex": scenario_index(g, inp["findings"], r["scored"])}
