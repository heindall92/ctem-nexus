/* CTEM-Nexus · motor de priorización y rutas de ataque (sin DOM, sin dependencias).
 *
 * Es la referencia del cálculo. backend/app/engine/prioritization.py es una traducción línea a línea (el cálculo del grafo está en grafo.ts y grafo.py):
 * mismas constantes, mismo orden de operaciones, mismo redondeo y mismos textos. La paridad se comprueba
 * con shared/golden-demo.json en las pruebas de los dos lados. Fórmula documentada en docs/SCORING.md. */
import {
  BAND_LABEL, BAND_THRESHOLDS, CHOKE_MIN_PATHS, CHOKE_SHARE, DEFAULT_PROFILE, ENGINE_VERSION, EXPLOIT_PUBLIC_FLOOR,
  INTERNET_ID, NOT_EXPLOITABLE_FACTOR, PROB_EXPLOIT, PROB_KEV, PROB_MANUAL, PROB_MINIMA, PROB_VALIDADO, PROFILES, PROXIMITY_HOPS, SLA_DAYS, SLA_POLICIES, DEFAULT_SLA_POLICY,
  TIPOS_IDENTIDAD, VALIDATED_BONUS, WEIGHTS, type Weights,
} from './constants';
import { contable, contarLista, contarRutas, detalleObjetivos, indexar, proporcion, r4, rutasMasProbables } from './grafo';
import { segmentosDe } from './segmentos';
import type {
  Asset, Band, ChokePoint, EngineInput, EngineResult, Factor, Finding, GraphAnalysis,
  GraphEdge, GraphNode, ProfileId, ScoredFinding, SlaPolicy, Summary,
} from './types';

/** Redondeo a una décima, «mitad hacia arriba» (igual que math.floor(x * 10 + 0.5) / 10 en Python). */
export const r1 = (x: number): number => Math.floor(x * 10 + 0.5) / 10;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
/** Número con coma decimal y una cifra: 7.5 → «7,5». */
export const fmt = (x: number): string => r1(x).toFixed(1).replace('.', ',');

export const isActive = (f: Finding): boolean => f.status === 'abierto' || f.status === 'validado';
const enablesMovement = (f: Finding): boolean => f.status !== 'mitigado' && f.status !== 'no_explotable';

export function bandFor(score: number): Band {
  for (const [band, min] of BAND_THRESHOLDS) if (score >= min) return band;
  return 'baja';
}

/* ───────────────────────── Grafo ───────────────────────── */

/** ¿Es un objetivo del atacante? Lo elegido a mano manda; si no, la criticidad 5. */
export const isCrown = (a: Asset): boolean => a.crown ?? a.criticality === 5;

/** Probabilidad estimada de que un hallazgo dé el paso que promete (ver docs/SCORING.md). */
export function stepProbability(f: Finding): number {
  if (f.status === 'validado') return PROB_VALIDADO;
  return Math.max(PROB_MINIMA, f.kev ? PROB_KEV : 0, f.exploitPublic ? PROB_EXPLOIT : 0, clamp(f.epss ?? 0, 0, 1));
}

/** Atiende al escenario: el origen es Internet o, en brecha asumida, un punto de partida unido a lo que ya controla. */
export function buildGraph(input: EngineInput): { nodes: GraphNode[]; edges: GraphEdge[]; blockedByNetwork: string[] } {
  const ids = new Map(input.assets.map((a) => [a.id, a]));
  const esc = input.scenario ?? null;
  const entrada = new Set<string>(esc ? esc.assets : input.assets.filter((a) => a.internetExposed).map((a) => a.id));
  const nodes: GraphNode[] = [
    { id: INTERNET_ID, label: esc ? esc.name : 'Internet', type: esc ? 'origen' : 'internet', criticality: 0, entry: false, crown: false },
    ...[...input.assets]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((a) => ({ id: a.id, label: a.name, type: a.type, criticality: a.criticality, entry: entrada.has(a.id), crown: isCrown(a) })),
  ];
  const map = new Map<string, GraphEdge>();
  const add = (from: string, to: string, technique: string, findingId: string | null, manual: boolean) => {
    if (from === to) return;
    if (from !== INTERNET_ID && !ids.has(from)) return;
    if (!ids.has(to)) return;
    const id = `${from}->${to}`;
    let e = map.get(id);
    if (!e) { e = { id, from, to, techniques: [], findingIds: [], manual: false, probability: 1 }; map.set(id, e); }
    if (!e.techniques.includes(technique)) e.techniques.push(technique);
    if (findingId && !e.findingIds.includes(findingId)) e.findingIds.push(findingId);
    if (manual) e.manual = true;
  };
  // La red: un movimiento por un hallazgo solo cuenta si el segmento de origen llega al de destino.
  const red = input.network && input.network.enabled ? input.network : null;
  const segmento = red ? segmentosDe(input.assets, red) : new Map<string, string>();
  const reglas = new Set((red?.rules ?? []).map((r) => `${r.from}->${r.to}`));
  const llega = (from: string, to: string): boolean => {
    if (!red) return true;
    const a = ids.get(from), b = ids.get(to);
    if (!a || !b || TIPOS_IDENTIDAD.includes(a.type) || TIPOS_IDENTIDAD.includes(b.type)) return true;
    const sa = segmento.get(from), sb = segmento.get(to);
    return sa === undefined || sb === undefined || sa === sb || reglas.has(`${sa}->${sb}`);
  };
  const cortados = new Set<string>();
  for (const id of entrada) add(INTERNET_ID, id, esc ? 'Punto de partida' : 'Expuesto a Internet', null, false);
  const prob = new Map<string, number>();
  for (const f of input.findings) {
    if (!enablesMovement(f) || !f.leadsTo || f.leadsTo.length === 0) continue;
    const from = f.edgeFrom || f.assetId;
    prob.set(f.id, stepProbability(f));
    for (const to of f.leadsTo) {
      if (llega(from, to)) add(from, to, f.technique || f.title, f.id, false);
      else cortados.add(`${from}->${to}`);
    }
  }
  // Las aristas manuales son hechos que afirma el analista: la red no las filtra. Las de Internet, solo sin escenario.
  const seguras = new Set<string>();
  for (const m of input.edges) if (m.from !== INTERNET_ID || !esc) { add(m.from, m.to, m.technique, null, true); if (m.certain) seguras.add(`${m.from}->${m.to}`); }
  const edges = [...map.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const e of edges) {
    e.techniques.sort();
    e.findingIds.sort();
    // Basta con que funcione uno de los hallazgos (o la relación manual): 1 − producto de los fallos.
    if (e.from === INTERNET_ID && !e.manual && !e.findingIds.length) continue;
    let falla = !e.manual ? 1 : seguras.has(e.id) ? 0 : 1 - PROB_MANUAL;
    for (const f of e.findingIds) falla *= 1 - prob.get(f)!;
    e.probability = e.from === INTERNET_ID && entrada.has(e.to) ? 1 : r4(1 - falla);
  }
  return { nodes, edges, blockedByNetwork: [...cortados].filter((id) => !map.has(id)).sort() };
}

/** Saltos mínimos desde cada nodo hasta el activo crítico más cercano (BFS inverso multiorigen). */
export function hopsToCrown(nodes: GraphNode[], edges: GraphEdge[]): Map<string, number> {
  const rev = new Map<string, string[]>();
  for (const e of edges) {
    const list = rev.get(e.to) ?? [];
    list.push(e.from);
    rev.set(e.to, list);
  }
  const dist = new Map<string, number>();
  const queue: string[] = [];
  for (const n of nodes) if (n.crown) { dist.set(n.id, 0); queue.push(n.id); }
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    const d = dist.get(cur)!;
    for (const prev of (rev.get(cur) ?? []).slice().sort()) {
      if (prev === INTERNET_ID || dist.has(prev)) continue;
      dist.set(prev, d + 1);
      queue.push(prev);
    }
  }
  return dist;
}

export function analyzeGraph(input: EngineInput): GraphAnalysis {
  const { nodes, edges, blockedByNetwork } = buildGraph(input);
  const g = indexar(nodes, edges);
  const { paths, completa } = rutasMasProbables(g);
  // Si la lista está entera, contar es contarla; si no, programación dinámica sobre el grafo condensado.
  const c = completa ? contarLista(g, paths) : contarRutas(g);
  const nodePathCount: Record<string, number> = {};
  const edgePathCount: Record<string, number> = {};
  c.porNodo.forEach((x, i) => { if (x > 0n) nodePathCount[g.ids[i]] = contable(x); });
  c.porArista.forEach((x, k) => { if (x > 0n) edgePathCount[g.aristas[k].id] = contable(x); });
  const targets = detalleObjetivos(nodes, g, c);

  // Estrangulamiento: en ≥ 40 % de las rutas o paso obligado hacia ≥ 40 % de los objetivos alcanzables.
  const aisla = new Map<string, string[]>();
  const alcanzables = targets.filter((t) => t.hops !== null);
  for (const t of alcanzables) for (const x of t.mustPass) aisla.set(x, [...(aisla.get(x) ?? []), t.id]);
  const label = new Map(nodes.map((x) => [x.id, x.label]));
  const chokePoints: ChokePoint[] = [];
  const poner = (id: string, kind: ChokePoint['kind'], texto: string, cuenta: bigint) => {
    const isolates = (aisla.get(id) ?? []).sort();
    const share = proporcion(cuenta, c.total);
    if (cuenta < BigInt(CHOKE_MIN_PATHS) || (share < CHOKE_SHARE && isolates.length / alcanzables.length < CHOKE_SHARE)) return;
    chokePoints.push({ id, kind, label: texto, paths: contable(cuenta), share, isolates });
  };
  c.porNodo.forEach((x, i) => poner(g.ids[i], 'nodo', label.get(g.ids[i])!, x));
  c.porArista.forEach((x, k) => { const e = g.aristas[k]; poner(e.id, 'arista', `${label.get(e.from)} → ${label.get(e.to)}`, x); });
  chokePoints.sort((a, b) => b.paths - a.paths || (a.kind === b.kind ? 0 : a.kind === 'nodo' ? -1 : 1) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // Con el recuento completo, un nodo participa si alguna ruta lo toca; si no, si está entre el origen y un objetivo.
  const enRuta = g.ids.filter((_, i) => i !== g.origen && (c.modo === 'mas_cortas' || c.porNodo[i] > 0n || c.porObjetivo[i] > 0n));
  return {
    nodes, edges, paths, truncated: c.modo === 'mas_cortas' || c.total > BigInt(paths.length), total: contable(c.total), countMode: c.modo, targets, onPath: enRuta,
    chokePoints, nodePathCount, edgePathCount, blockedByNetwork,
  };
}

/* ───────────────────────── Puntuación ───────────────────────── */

function exploitDetail(f: Finding, epss: number): string {
  if (f.kev) return 'En el catálogo CISA KEV: explotación activa confirmada';
  if (f.exploitPublic && EXPLOIT_PUBLIC_FLOOR >= epss) {
    return epss > 0 ? `Exploit público disponible (EPSS ${fmt(epss * 100)} %)` : 'Exploit público disponible';
  }
  if (epss > 0) return `EPSS ${fmt(epss * 100)} % de probabilidad de explotación en 30 días`;
  return 'Sin indicios de explotación';
}

/** Perfil válido (cualquier otro valor cae en el de por defecto). */
export const slaPolicyOf = (p: unknown): SlaPolicy => (typeof p === 'string' && Object.prototype.hasOwnProperty.call(SLA_POLICIES, p) ? (p as SlaPolicy) : DEFAULT_SLA_POLICY);
export const profileOf = (p: unknown): ProfileId => (typeof p === 'string' && Object.prototype.hasOwnProperty.call(PROFILES, p) ? (p as ProfileId) : DEFAULT_PROFILE);

export function scoreFinding(f: Finding, asset: Asset | undefined, hops: number | null, onAttackPath: boolean, W: Weights = WEIGHTS, sla: Record<Band, number> = SLA_DAYS): ScoredFinding {
  const cvss = clamp(f.cvss, 0, 10);
  const epss = clamp(f.epss ?? 0, 0, 1);
  const e = Math.max(f.kev ? 1 : 0, f.exploitPublic ? EXPLOIT_PUBLIC_FLOOR : 0, epss);
  const crit = asset ? asset.criticality : 1;
  const exposed = asset ? asset.internetExposed : false;
  const p = hops === null ? 0 : Math.max(0, 1 - hops / PROXIMITY_HOPS);

  const sev = (cvss / 10) * W.severidad;
  const expl = e * W.explotabilidad;
  const crt = ((crit - 1) / 4) * W.criticidad;
  const exp = exposed ? W.exposicion : 0;
  const prox = p * W.proximidad;
  const base = sev + expl + crt + exp + prox;

  const factors: Factor[] = [
    { key: 'severidad', label: 'Severidad', points: r1(sev), max: W.severidad, detail: `CVSS ${fmt(cvss)}` },
    { key: 'explotabilidad', label: 'Explotabilidad', points: r1(expl), max: W.explotabilidad, detail: exploitDetail(f, epss) },
    { key: 'criticidad', label: 'Criticidad del activo', points: r1(crt), max: W.criticidad, detail: `Criticidad de negocio ${crit}/5${asset ? ` (${asset.name})` : ' (activo desconocido)'}` },
    { key: 'exposicion', label: 'Exposición', points: r1(exp), max: W.exposicion, detail: exposed ? 'Expuesto a Internet' : 'Solo accesible desde la red interna' },
    {
      key: 'proximidad', label: 'Proximidad', points: r1(prox), max: W.proximidad,
      detail: hops === null ? 'Sin ruta conocida hacia un activo crítico'
        : hops === 0 ? 'Afecta directamente a un activo crítico'
          : `A ${hops} ${hops === 1 ? 'salto' : 'saltos'} de un activo crítico`,
    },
  ];

  let raw = base;
  if (f.status === 'validado') {
    raw = base + VALIDATED_BONUS;
    factors.push({ key: 'validacion', label: 'Validación', points: VALIDATED_BONUS, max: VALIDATED_BONUS, detail: 'Validado como explotable' });
  } else if (f.status === 'no_explotable') {
    raw = base * NOT_EXPLOITABLE_FACTOR;
    factors.push({ key: 'validacion', label: 'Validación', points: r1(raw - base), max: 0, detail: `Validado como no explotable (×${String(NOT_EXPLOITABLE_FACTOR).replace('.', ',')})` });
  }
  const score = Math.min(100, r1(raw));
  const band = bandFor(score);

  const ranked = factors
    .slice(0, 5)
    .map((fa, i) => ({ fa, i }))
    .filter(({ fa }) => fa.points > 0)
    .sort((a, b) => b.fa.points - a.fa.points || a.i - b.i)
    .slice(0, 3)
    .map(({ fa }) => fa.detail);
  const tail = factors.length > 5 ? [factors[5].detail] : [];
  const reasons = [...ranked, ...tail];
  const prefix = f.status === 'mitigado' ? 'Mitigado; puntuación de referencia'
    : f.status === 'aceptado' ? 'Riesgo aceptado; puntuación de referencia'
      : `Prioridad ${BAND_LABEL[band]}`;
  const explanation = `${prefix} (${fmt(score)}/100). ${reasons.length ? reasons.join('; ') : 'Sin factores de riesgo relevantes'}.`;

  return { id: f.id, score, band, factors, explanation, hopsToCrown: hops, onAttackPath, slaDays: sla[band] };
}

/* ───────────────────────── Resumen ───────────────────────── */

const dayMs = 86_400_000;

/** Índice de exposición: 0,5 × la peor puntuación + 0,5 × la media de las cinco peores (hallazgos activos). */
export function exposureIndexOf(activeScores: number[]): number {
  if (!activeScores.length) return 0;
  const scores = [...activeScores].sort((a, b) => b - a);
  const top = scores.slice(0, 5);
  const mean = top.reduce((acc, x) => acc + x, 0) / top.length;
  return r1(0.5 * scores[0] + 0.5 * mean);
}
const dateOnly = (s: string): number => Date.parse(`${s.slice(0, 10)}T00:00:00Z`);

export function summarize(input: EngineInput, scored: ScoredFinding[], graph: GraphAnalysis): Summary {
  const byId = new Map(input.findings.map((f) => [f.id, f]));
  const open = scored.filter((s) => { const f = byId.get(s.id); return f ? isActive(f) : false; });
  const byBand: Record<Band, number> = { critica: 0, alta: 0, media: 0, baja: 0 };
  for (const s of open) byBand[s.band] += 1;
  const exposureIndex = exposureIndexOf(open.map((s) => s.score));
  const atRisk = new Set<string>();
  for (const s of open) if (s.band === 'critica' || s.band === 'alta') atRisk.add(byId.get(s.id)!.assetId);
  const resolved = input.findings.filter((f) => f.status === 'mitigado' && f.detectedAt && f.resolvedAt);
  let mttrDays: number | null = null;
  if (resolved.length) {
    const total = resolved.reduce((acc, f) => acc + (dateOnly(f.resolvedAt!) - dateOnly(f.detectedAt!)) / dayMs, 0);
    mttrDays = r1(total / resolved.length);
  }
  return {
    exposureIndex,
    openFindings: open.length,
    byBand,
    kevOpen: open.filter((s) => byId.get(s.id)!.kev).length,
    assetsAtRisk: atRisk.size,
    chokePoints: graph.chokePoints.filter((c) => c.kind === 'nodo').length,
    attackPaths: graph.total,
    mttrDays,
    accepted: input.findings.filter((f) => f.status === 'aceptado').length,
  };
}

/** Índice del escenario: la misma fórmula, solo con los hallazgos abiertos que están en sus rutas. */
export function scenarioIndex(graph: GraphAnalysis, findings: Finding[], scored: ScoredFinding[]): number {
  const nodos = new Set(graph.onPath);
  const aristas = new Set(graph.edges.filter((e) => (e.from === INTERNET_ID || nodos.has(e.from)) && nodos.has(e.to)).flatMap((e) => e.findingIds));
  const dentro = new Set(findings.filter((f) => isActive(f) && (nodos.has(f.assetId) || aristas.has(f.id))).map((f) => f.id));
  return exposureIndexOf(scored.filter((s) => dentro.has(s.id)).map((s) => s.score));
}

/* ───────────────────────── Entrada principal ───────────────────────── */

export function prioritize(input: EngineInput): EngineResult {
  const profile = profileOf(input.profile);
  const W = PROFILES[profile];
  const slaPolicy = slaPolicyOf(input.slaPolicy);
  const sla = SLA_POLICIES[slaPolicy];
  const graph = analyzeGraph(input);
  const hops = hopsToCrown(graph.nodes, graph.edges);
  const onPath = new Set(graph.onPath);
  const assets = new Map(input.assets.map((a) => [a.id, a]));
  // Saltos del hallazgo: los del activo afectado o, si habilita movimiento, 1 + los del destino al que da acceso.
  const findingHops = (f: Finding): number | null => {
    let best = hops.has(f.assetId) ? hops.get(f.assetId)! : null;
    if (enablesMovement(f)) {
      for (const t of f.leadsTo ?? []) {
        if (hops.has(t) && (best === null || hops.get(t)! + 1 < best)) best = hops.get(t)! + 1;
      }
    }
    return best;
  };
  const scored = input.findings
    .map((f) => scoreFinding(f, assets.get(f.assetId), findingHops(f), onPath.has(f.assetId), W, sla))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { engine: 'ts', version: ENGINE_VERSION, profile, slaPolicy, scored, graph, summary: summarize(input, scored, graph) };
}
