/* Grafos grandes, legibles (sin DOM): juntar nodos por segmento de red o dominio, y quedarse con el vecindario de uno. */
import type { GraphAnalysis, GraphEdge, GraphNode } from '../engine/types';

export interface Grupo { id: string; label: string; nodos: string[]; enRuta: number }
export interface GrafoAgrupado { graph: GraphAnalysis; grupos: Map<string, Grupo>; /** Nodo original → nodo dibujado. */ de: Map<string, string> }

const PRE = 'grupo:';
export const esGrupo = (id: string) => id.startsWith(PRE);

/**
 * Junta los nodos que comparten clave. Se quedan sueltos los que cuentan la historia: el origen, los objetivos, los
 * puntos de estrangulamiento, los `fijos` (la ruta elegida) y los grupos de un solo nodo o abiertos por el usuario.
 */
export function agruparGrafo(graph: GraphAnalysis, claveDe: (id: string) => string, abiertos: ReadonlySet<string>, fijos: ReadonlySet<string> | null = null): GrafoAgrupado {
  const estrecho = new Set(graph.chokePoints.filter((c) => c.kind === 'nodo').map((c) => c.id));
  const enRuta = new Set(graph.onPath);
  const miembros = new Map<string, GraphNode[]>();
  for (const n of graph.nodes) {
    if (n.type === 'internet' || n.type === 'origen' || n.crown || estrecho.has(n.id) || fijos?.has(n.id)) continue;
    const k = claveDe(n.id);
    const l = miembros.get(k);
    if (l) l.push(n); else miembros.set(k, [n]);
  }
  const grupos = new Map<string, Grupo>();
  const de = new Map(graph.nodes.map((n) => [n.id, n.id]));
  const nuevos = new Map<string, GraphNode>();
  for (const [k, ns] of miembros) {
    const id = PRE + k;
    if (ns.length < 2) continue;
    grupos.set(id, { id, label: k, nodos: ns.map((n) => n.id), enRuta: ns.filter((n) => enRuta.has(n.id)).length });
    if (abiertos.has(id)) continue;
    for (const n of ns) de.set(n.id, id);
    // Icono del tipo más frecuente; punto de entrada si alguno lo es.
    const veces = new Map<GraphNode['type'], number>();
    for (const n of ns) veces.set(n.type, (veces.get(n.type) ?? 0) + 1);
    const type = [...veces].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
    nuevos.set(id, { id, label: k, type, criticality: Math.max(...ns.map((n) => n.criticality)), entry: ns.some((n) => n.entry), crown: false });
  }
  if (!nuevos.size) return { graph, grupos, de };
  const nodes: GraphNode[] = [];
  const puestos = new Set<string>();
  for (const n of graph.nodes) {
    const id = de.get(n.id)!;
    if (id === n.id) nodes.push(n);
    else if (!puestos.has(id)) { puestos.add(id); nodes.push(nuevos.get(id)!); }
  }
  const edges = new Map<string, GraphEdge>();
  for (const e of graph.edges) {
    const from = de.get(e.from)!, to = de.get(e.to)!;
    if (from === to) continue;
    const id = `${from}->${to}`;
    const ya = edges.get(id);
    if (!ya) { edges.set(id, from === e.from && to === e.to ? e : { ...e, id, from, to, techniques: [...e.techniques], findingIds: [...e.findingIds] }); continue; }
    ya.manual &&= e.manual;
    ya.probability = Math.max(ya.probability, e.probability);
    for (const t of e.techniques) if (ya.techniques.length < 8 && !ya.techniques.includes(t)) ya.techniques.push(t);
    ya.findingIds.push(...e.findingIds);
  }
  return { graph: { ...graph, nodes, edges: [...edges.values()] }, grupos, de };
}

/** El resaltado (nodos y aristas) traducido a los nodos que se dibujan. */
export function resaltadoAgrupado(ids: ReadonlySet<string>, de: ReadonlyMap<string, string>): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    const k = id.indexOf('->');
    if (k < 0) out.add(de.get(id) ?? id);
    else { const a = de.get(id.slice(0, k)) ?? id.slice(0, k), b = de.get(id.slice(k + 2)) ?? id.slice(k + 2); if (a !== b) out.add(`${a}->${b}`); }
  }
  return out;
}

/** El nodo y lo que tiene a `saltos` o menos, hacia atrás y hacia delante. */
export function vecindario(graph: GraphAnalysis, id: string, saltos: number): GraphAnalysis {
  const dentro = new Set([id]);
  for (const [desde, hasta] of [['from', 'to'], ['to', 'from']] as const) {
    const vecinos = new Map<string, string[]>();
    for (const e of graph.edges) { const l = vecinos.get(e[desde]); if (l) l.push(e[hasta]); else vecinos.set(e[desde], [e[hasta]]); }
    let frente = [id];
    const vistos = new Set(frente);
    for (let s = 0; s < saltos; s++) {
      const otro: string[] = [];
      for (const x of frente) for (const y of vecinos.get(x) ?? []) if (!vistos.has(y)) { vistos.add(y); dentro.add(y); otro.push(y); }
      frente = otro;
    }
  }
  return { ...graph, nodes: graph.nodes.filter((n) => dentro.has(n.id)), edges: graph.edges.filter((e) => dentro.has(e.from) && dentro.has(e.to)) };
}
