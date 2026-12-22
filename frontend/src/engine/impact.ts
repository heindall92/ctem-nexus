/* Impacto de corregir un hallazgo: cuántas rutas de ataque hacia los objetivos dejan de existir. Sin DOM. */
import { MAX_CONTABLE } from './constants';
import { contable, contarRutas, indexar, type GrafoIndexado } from './grafo';
import type { GraphAnalysis } from './types';

/** Aristas que desaparecen al corregir estos hallazgos: las que solo se apoyaban en ellos (y no son manuales). */
export function edgesCutBy(graph: GraphAnalysis, findingIds: Iterable<string>): Set<string> {
  const ids = new Set(findingIds);
  return new Set(graph.edges.filter((e) => !e.manual && e.findingIds.length > 0 && e.findingIds.every((f) => ids.has(f))).map((e) => e.id));
}

const indexados = new WeakMap<GraphAnalysis, { g: GrafoIndexado; pos: Map<string, number>; total: bigint }>();
/** Rutas que caen si desaparecen esas aristas, cuando la lista no las trae todas: se vuelven a contar sin ellas. */
function caen(graph: GraphAnalysis, cut: ReadonlySet<string>): number {
  let x = indexados.get(graph);
  if (!x) {
    const g = indexar(graph.nodes, graph.edges);
    x = { g, pos: new Map(g.aristas.map((e, k) => [e.id, k])), total: contarRutas(g).total };
    indexados.set(graph, x);
  }
  const quitar = new Set<number>();
  for (const id of cut) { const k = x.pos.get(id); if (k !== undefined) quitar.add(k); }
  return quitar.size ? contable(x.total - contarRutas(x.g, undefined, quitar).total) : 0;
}

/** Rutas que se rompen (alguna de sus aristas desaparece) al corregir los hallazgos dados. */
export function pathsBrokenBy(graph: GraphAnalysis, findingIds: Iterable<string>): number {
  const cut = edgesCutBy(graph, findingIds);
  if (!cut.size) return 0;
  if (graph.truncated) return caen(graph, cut);
  return graph.paths.filter((p) => p.nodes.some((n, i) => i > 0 && cut.has(`${p.nodes[i - 1]}->${n}`))).length;
}

const porSolo = new WeakMap<GraphAnalysis, Map<string, number>>();

/**
 * Para cada hallazgo, cuántas rutas se rompen si se corrige él solo, sobre el total (no sobre las listadas). Una ruta
 * simple sale una sola vez de cada nodo y las aristas de un hallazgo salen todas del mismo, así que basta con sumar las
 * rutas que pasan por las que solo se apoyan en él. Se calcula una vez por grafo: Inicio y «¿Y si…?» lo preguntan por fila.
 */
export function rutasRotasPorSolo(graph: GraphAnalysis): Map<string, number> {
  const hecho = porSolo.get(graph);
  if (hecho) return hecho;
  const out = new Map<string, number>();
  for (const e of graph.edges) {
    const rutas = graph.edgePathCount[e.id] ?? 0;
    if (!rutas || e.manual || !e.findingIds.length || !e.findingIds.every((f) => f === e.findingIds[0])) continue;
    out.set(e.findingIds[0], Math.min(MAX_CONTABLE, (out.get(e.findingIds[0]) ?? 0) + rutas));
  }
  porSolo.set(graph, out);
  return out;
}
export const rutasRotasPor = (graph: GraphAnalysis, findingId: string): number => rutasRotasPorSolo(graph).get(findingId) ?? 0;
