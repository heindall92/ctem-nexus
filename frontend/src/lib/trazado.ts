/* Dónde va cada nodo del grafo de ataque (sin DOM). Columnas por distancia desde el origen; una columna con demasiados
 * nodos se parte en varias, y dentro de cada una los nodos se ordenan cerca de los que llevan a ellos para que las
 * aristas se crucen menos. El mismo trazado sirve para SVG y para canvas. */
import type { GraphAnalysis, GraphNode } from '../engine/types';

export const NW = 204, NH = 64, COL = 262, ROW = 88, PAD = 24;
/** Nodos por columna antes de partirla. */
const ALTO_MIN = 14;

export interface Punto { x: number; y: number }
export interface Trazado { pos: Map<string, Punto>; width: number; height: number; /** x de la columna de lo que no alcanza el origen, o null. */ xSinRuta: number | null }

export function trazar(graph: Pick<GraphAnalysis, 'nodes' | 'edges'>): Trazado {
  const salen = new Map<string, string[]>(), entran = new Map<string, string[]>();
  const poner = (m: Map<string, string[]>, k: string, v: string) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const e of graph.edges) { poner(salen, e.from, e.to); poner(entran, e.to, e.from); }
  const origen = graph.nodes.find((n) => n.type === 'internet' || n.type === 'origen');
  // En un vecindario sin el origen a la vista, se empieza por los nodos a los que no llega nadie.
  const raices = origen ? [origen.id] : graph.nodes.filter((n) => !entran.has(n.id)).map((n) => n.id);
  if (!raices.length && graph.nodes.length) raices.push(graph.nodes[0].id);
  const nivel = new Map(raices.map((id) => [id, 0]));
  for (let i = 0; i < raices.length; i++) for (const to of salen.get(raices[i]) ?? []) if (!nivel.has(to)) { nivel.set(to, nivel.get(raices[i])! + 1); raices.push(to); }
  let maxNivel = 0;
  for (const l of nivel.values()) maxNivel = Math.max(maxNivel, l);
  const cols: GraphNode[][] = [];
  for (const n of graph.nodes) (cols[nivel.get(n.id) ?? maxNivel + 1] ??= []).push(n);

  const alto = Math.max(ALTO_MIN, Math.ceil(Math.sqrt(graph.nodes.length) * 1.1));
  const partes: Array<{ nodos: GraphNode[]; suelto: boolean }> = [];
  const orden = new Map<string, number>();
  cols.forEach((nodos, l) => {
    // Baricentro: la posición media de quienes llevan al nodo desde columnas ya colocadas.
    const peso = new Map(nodos.map((n) => {
      const ps = (entran.get(n.id) ?? []).map((x) => orden.get(x)).filter((x): x is number => x !== undefined);
      return [n.id, graph.nodes.length > 40 && ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0];
    }));
    nodos.sort((a, b) => peso.get(a.id)! - peso.get(b.id)! || Number(a.crown) - Number(b.crown) || b.criticality - a.criticality || a.label.localeCompare(b.label, 'es') || (a.id < b.id ? -1 : 1));
    nodos.forEach((n, i) => orden.set(n.id, i / nodos.length));
    for (let i = 0; i < nodos.length; i += alto) partes.push({ nodos: nodos.slice(i, i + alto), suelto: l > maxNivel });
  });
  let masAlta = 1;
  for (const p of partes) masAlta = Math.max(masAlta, p.nodos.length);
  const height = PAD * 2 + masAlta * ROW - (ROW - NH);
  const pos = new Map<string, Punto>();
  partes.forEach((p, k) => {
    const h = p.nodos.length * ROW - (ROW - NH);
    p.nodos.forEach((n, i) => pos.set(n.id, { x: PAD + k * COL, y: (height - h) / 2 + i * ROW }));
  });
  const suelta = partes.findIndex((p) => p.suelto);
  return { pos, width: PAD * 2 + Math.max(0, partes.length - 1) * COL + NW, height, xSinRuta: origen && suelta >= 0 ? PAD + suelta * COL : null };
}

/** Curva de una arista: inicio, dos puntos de control y final. */
export function curva(a: Punto, b: Punto): [number, number, number, number, number, number, number, number] {
  const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2;
  if (x2 > x1) { const c = Math.max(40, (x2 - x1) / 2); return [x1, y1, x1 + c, y1, x2 - c, y2, x2 - 2, y2]; }
  if (a.x === b.x) { const bulge = x1 + 30 + Math.abs(y2 - y1) * 0.15; return [x1, y1, bulge, y1, bulge, y2, x1 + 2, y2]; }   // misma columna: arco por la derecha
  const sx = a.x + NW / 2, sy = a.y + NH, tx = b.x + NW / 2, ty = b.y + NH, dip = Math.max(sy, ty) + 34;   // hacia atrás: arco por debajo
  return [sx, sy, sx, dip, tx, dip, tx, ty + 2];
}
