/* Cálculo exacto sobre el grafo de ataque (sin DOM, sin dependencias).
 *
 * backend/app/engine/grafo.py es su traducción línea a línea: mismas constantes, mismo orden y mismos resultados
 * (shared/golden-grafo.json). El método está explicado en docs/SCORING.md.
 *
 * Qué es exacto y qué no:
 * - Dominadores y corte mínimo son exactos siempre, con cualquier tamaño (algoritmos polinómicos).
 * - El número de rutas simples es exacto mientras los ciclos del grafo se puedan recorrer enteros (PRESUPUESTO_CICLOS).
 *   Contarlas todas en un grafo con ciclos grandes es #P-completo (Valiant, 1979): no existe un método rápido. En ese
 *   caso se cuentan, también de forma exacta, las rutas más cortas hasta cada objetivo, y `countMode` lo dice.
 * - La lista de rutas trae las MAX_PATHS más probables, ordenadas. */
import { COSTE_ESCALA, INTERNET_ID, MAX_CONTABLE, MAX_PASOS_RUTAS, MAX_PATHS, PRESUPUESTO_CICLOS } from './constants';
import type { AttackPath, CountMode, GraphEdge, GraphNode, GraphTarget } from './types';

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/* ───────────────────────── Montículo binario ───────────────────────── */

/** Montículo de mínimos sobre tuplas de enteros. El último elemento es único, así que el orden nunca es ambiguo. */
class Monticulo<T extends number[]> {
  private a: T[] = [];
  get size(): number { return this.a.length; }
  private menor(i: number, j: number): boolean {
    const x = this.a[i], y = this.a[j];
    for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] < y[k];
    return false;
  }
  private cambia(i: number, j: number): void { const t = this.a[i]; this.a[i] = this.a[j]; this.a[j] = t; }
  push(v: T): void {
    this.a.push(v);
    let i = this.a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.menor(i, p)) break;
      this.cambia(i, p);
      i = p;
    }
  }
  pop(): T {
    const top = this.a[0];
    const last = this.a.pop()!;
    if (this.a.length) {
      this.a[0] = last;
      let i = 0;
      for (;;) {
        let m = i;
        const l = 2 * i + 1, r = l + 1;
        if (l < this.a.length && this.menor(l, m)) m = l;
        if (r < this.a.length && this.menor(r, m)) m = r;
        if (m === i) break;
        this.cambia(i, m);
        i = m;
      }
    }
    return top;
  }
}

/* ───────────────────────── Grafo relevante ───────────────────────── */

/** Grafo con índices enteros: solo lo que está entre el origen y algún objetivo (lo demás no participa en ninguna ruta). */
export interface GrafoIndexado {
  ids: string[];
  origen: number;
  objetivo: boolean[];
  /** Por nodo, sus aristas de salida (posición en `aristas`), ordenadas por el id del destino. */
  sale: number[][];
  desde: number[];
  hasta: number[];
  aristas: GraphEdge[];
}

export function indexar(nodes: GraphNode[], edges: GraphEdge[]): GrafoIndexado {
  const pos = new Map(nodes.map((n, i) => [n.id, i]));
  const n = nodes.length;
  const sale: number[][] = Array.from({ length: n }, () => []);
  const entra: number[][] = Array.from({ length: n }, () => []);
  for (const e of edges) { sale[pos.get(e.from)!].push(pos.get(e.to)!); entra[pos.get(e.to)!].push(pos.get(e.from)!); }
  const alcanza = (raices: number[], vecinos: number[][]): boolean[] => {
    const visto = new Array<boolean>(n).fill(false);
    const cola = [...raices];
    for (const r of raices) visto[r] = true;
    for (let i = 0; i < cola.length; i++) for (const v of vecinos[cola[i]]) if (!visto[v]) { visto[v] = true; cola.push(v); }
    return visto;
  };
  const s = pos.get(INTERNET_ID)!;
  const adelante = alcanza([s], sale);
  const metas: number[] = [];
  nodes.forEach((x, i) => { if (x.crown && adelante[i]) metas.push(i); });
  const atras = alcanza(metas, entra);
  // Los nodos se numeran por orden de id (el origen, primero): el resultado no depende del orden de los datos.
  const orden = nodes.map((_, i) => i).filter((i) => i === s || (adelante[i] && atras[i]))
    .sort((a, b) => (a === s ? -1 : b === s ? 1 : cmp(nodes[a].id, nodes[b].id)));
  const nuevo = new Map(orden.map((viejo, i) => [viejo, i]));
  const aristas = edges.filter((e) => nuevo.has(pos.get(e.from)!) && nuevo.has(pos.get(e.to)!))
    .map((e) => ({ e, a: nuevo.get(pos.get(e.from)!)!, b: nuevo.get(pos.get(e.to)!)! }))
    .sort((x, y) => x.a - y.a || x.b - y.b);
  const g: GrafoIndexado = {
    ids: orden.map((i) => nodes[i].id), origen: 0, objetivo: orden.map((i) => nodes[i].crown),
    sale: orden.map(() => []), desde: aristas.map((x) => x.a), hasta: aristas.map((x) => x.b), aristas: aristas.map((x) => x.e),
  };
  aristas.forEach((x, k) => g.sale[x.a].push(k));
  return g;
}

/* ───────────────────────── Rutas más probables ───────────────────────── */

/** Coste entero de una probabilidad: sumar costes es multiplicar probabilidades, sin errores de coma flotante. */
export const costeDe = (p: number): number => Math.floor(-Math.log(p) * COSTE_ESCALA + 0.5);

/** Coste mínimo desde cada nodo hasta un objetivo (Dijkstra hacia atrás desde todos los objetivos a la vez). */
function costeHastaObjetivo(g: GrafoIndexado, coste: number[]): number[] {
  const n = g.ids.length;
  const entra: number[][] = Array.from({ length: n }, () => []);
  g.hasta.forEach((b, k) => entra[b].push(k));
  const d = new Array<number>(n).fill(Infinity);
  const m = new Monticulo<[number, number]>();
  g.objetivo.forEach((o, i) => { if (o) { d[i] = 0; m.push([0, i]); } });
  while (m.size) {
    const [c, v] = m.pop();
    if (c > d[v]) continue;
    for (const k of entra[v]) {
      const u = g.desde[k];
      if (c + coste[k] < d[u]) { d[u] = c + coste[k]; m.push([d[u], u]); }
    }
  }
  return d;
}

/**
 * Rutas simples desde el origen hasta los objetivos, de la más probable a la menos (A* con cota exacta).
 * `completa` dice si son todas: si lo son, contar es contarlas.
 */
export function rutasMasProbables(g: GrafoIndexado, max = MAX_PATHS, pasosMax = MAX_PASOS_RUTAS): { paths: AttackPath[]; completa: boolean } {
  const coste = g.aristas.map((e) => costeDe(e.probability));
  const hasta = costeHastaObjetivo(g, coste);
  // Coste mínimo de seguir desde v dando al menos un paso más (v puede ser él mismo un objetivo).
  const seguir = g.sale.map((ks) => ks.reduce((m, k) => Math.min(m, coste[k] + hasta[g.hasta[k]]), Infinity));
  // Rutas parciales como lista enlazada: nodo, padre, longitud y coste acumulado.
  const nodo: number[] = [g.origen], padre: number[] = [-1], largo: number[] = [0], llevo: number[] = [0];
  // Prioridad: coste total estimado; a igualdad, las completas primero y, entre parciales, la más avanzada.
  const m = new Monticulo<[number, number, number, number]>();
  if (seguir[g.origen] < Infinity) m.push([seguir[g.origen], 1, 0, 0]);
  const encontradas: { coste: number; nodos: number[] }[] = [];
  let pasos = 0;
  while (m.size && encontradas.length < max && pasos < pasosMax) {
    const [, tipo, , id] = m.pop();
    const p = id >> 1;
    const camino: number[] = [];
    for (let x = p; x >= 0; x = padre[x]) camino.push(nodo[x]);
    if (tipo === 0) { encontradas.push({ coste: llevo[p], nodos: camino.reverse() }); continue; }
    pasos++;
    for (const k of g.sale[nodo[p]]) {
      const v = g.hasta[k];
      if (camino.includes(v)) continue;
      const q = nodo.length;
      nodo.push(v); padre.push(p); largo.push(largo[p] + 1); llevo.push(llevo[p] + coste[k]);
      if (g.objetivo[v]) m.push([llevo[q], 0, -largo[q], q * 2]);
      if (seguir[v] < Infinity) m.push([llevo[q] + seguir[v], 1, -largo[q], q * 2 + 1]);
    }
  }
  const completa = m.size === 0;
  const claves = encontradas.map((r) => ({ ...r, ids: r.nodos.map((i) => g.ids[i]) }));
  claves.sort((a, b) => a.coste - b.coste || a.nodos.length - b.nodos.length || cmpLista(a.nodos, b.nodos));
  const prob = new Map(g.aristas.map((e) => [e.id, e.probability]));
  return {
    completa,
    paths: claves.map((r) => {
      let p = 1;
      for (let i = 1; i < r.ids.length; i++) p *= prob.get(`${r.ids[i - 1]}->${r.ids[i]}`)!;
      return { nodes: r.ids, target: r.ids[r.ids.length - 1], length: r.ids.length - 1, probability: r4(p) };
    }),
  };
}
/** Redondeo a cuatro decimales, mitad hacia arriba (igual en Python). */
export const r4 = (x: number): number => Math.floor(x * 10000 + 0.5) / 10000;
function cmpLista(a: number[], b: number[]): number {
  for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/* ───────────────────────── Número de rutas ───────────────────────── */

export interface Conteo { modo: CountMode; total: bigint; porNodo: bigint[]; porArista: bigint[]; porObjetivo: bigint[] }

/** Componentes fuertemente conexas (Tarjan sin recursión), en orden topológico: ninguna ruta vuelve a una anterior. */
export function componentes(n: number, sale: number[][], hasta: number[]): number[][] {
  const indice = new Array<number>(n).fill(-1), bajo = new Array<number>(n).fill(0), enPila = new Array<boolean>(n).fill(false);
  const pila: number[] = [], out: number[][] = [];
  let t = 0;
  for (let raiz = 0; raiz < n; raiz++) {
    if (indice[raiz] !== -1) continue;
    const trabajo: [number, number][] = [[raiz, 0]];
    while (trabajo.length) {
      const top = trabajo[trabajo.length - 1];
      const v = top[0];
      if (top[1] === 0) { indice[v] = bajo[v] = t++; pila.push(v); enPila[v] = true; }
      let baja = false;
      while (top[1] < sale[v].length) {
        const w = hasta[sale[v][top[1]++]];
        if (indice[w] === -1) { trabajo.push([w, 0]); baja = true; break; }
        if (enPila[w]) bajo[v] = Math.min(bajo[v], indice[w]);
      }
      if (baja) continue;
      trabajo.pop();
      if (trabajo.length) { const u = trabajo[trabajo.length - 1][0]; bajo[u] = Math.min(bajo[u], bajo[v]); }
      if (bajo[v] === indice[v]) {
        const c: number[] = [];
        for (;;) { const w = pila.pop()!; enPila[w] = false; c.push(w); if (w === v) break; }
        out.push(c.sort((a, b) => a - b));
      }
    }
  }
  return out.reverse();
}

/**
 * Cuenta todas las rutas simples del origen a los objetivos y cuántas pasan por cada nodo y cada arista.
 *
 * Una ruta simple cruza cada componente fuertemente conexa una sola vez, así que se cuenta por programación dinámica
 * sobre el grafo condensado (que no tiene ciclos); dentro de cada componente se recorren sus rutas simples.
 * Con `quitar` (posiciones de aristas) se cuentan las que siguen en pie sin ellas, con el mismo criterio que sin quitarlas.
 */
export function contarRutas(g: GrafoIndexado, presupuesto = PRESUPUESTO_CICLOS, quitar: ReadonlySet<number> = new Set()): Conteo {
  const n = g.ids.length;
  let comps = componentes(n, g.sale, g.hasta);
  let usa = g.aristas.map(() => true);
  let modo: CountMode = 'todas';
  if (!ciclosAbarcables(g, comps, presupuesto)) {
    // Demasiados ciclos: solo las aristas que están en alguna ruta de longitud mínima desde el origen (no forman ciclos).
    modo = 'mas_cortas';
    const d = new Array<number>(n).fill(-1);
    const cola = [g.origen];
    d[g.origen] = 0;
    for (let i = 0; i < cola.length; i++) for (const k of g.sale[cola[i]]) if (d[g.hasta[k]] === -1) { d[g.hasta[k]] = d[cola[i]] + 1; cola.push(g.hasta[k]); }
    usa = g.aristas.map((_, k) => d[g.hasta[k]] === d[g.desde[k]] + 1);
    comps = cola.map((v) => [v]);
  }
  if (quitar.size) usa = usa.map((x, k) => x && !quitar.has(k));
  const comp = new Array<number>(n).fill(0);
  comps.forEach((c, i) => { for (const v of c) comp[v] = i; });
  const dentro = g.aristas.map((_, k) => usa[k] && comp[g.desde[k]] === comp[g.hasta[k]]);
  const entra = new Array<bigint>(n).fill(0n), llega = new Array<bigint>(n).fill(0n);
  const resto = new Array<bigint>(n).fill(0n), sigue = new Array<bigint>(n).fill(0n);
  const porNodo = new Array<bigint>(n).fill(0n), porArista = new Array<bigint>(g.aristas.length).fill(0n);
  const en = new Array<boolean>(n).fill(false);
  entra[g.origen] = 1n;
  // Hacia delante: de cuántas formas se llega a cada nodo.
  for (const c of comps) {
    for (const u of c) {
      if (entra[u] === 0n) continue;
      const baja = (v: number): void => {
        llega[v] += entra[u];
        en[v] = true;
        for (const k of g.sale[v]) if (dentro[k] && !en[g.hasta[k]]) baja(g.hasta[k]);
        en[v] = false;
      };
      baja(u);
    }
    for (const v of c) for (const k of g.sale[v]) if (usa[k] && !dentro[k]) entra[g.hasta[k]] += llega[v];
  }
  // Hacia atrás: de cuántas formas se sigue hasta un objetivo, y cuántas rutas pasan por cada nodo y arista.
  for (let i = comps.length - 1; i >= 0; i--) {
    const c = comps[i];
    for (const v of c) {
      resto[v] = g.objetivo[v] ? 1n : 0n;
      for (const k of g.sale[v]) if (usa[k] && !dentro[k]) {
        const s = sigue[g.hasta[k]];
        resto[v] += s;
        porArista[k] = llega[v] * s;
      }
    }
    for (const u of c) {
      if (entra[u] === 0n) continue;
      const baja = (v: number): bigint => {
        let r = resto[v];
        en[v] = true;
        for (const k of g.sale[v]) if (dentro[k] && !en[g.hasta[k]]) {
          const x = baja(g.hasta[k]);
          porArista[k] += entra[u] * x;
          r += x;
        }
        en[v] = false;
        // Las rutas que terminan en v no pasan «por» v.
        porNodo[v] += entra[u] * (g.objetivo[v] ? r - 1n : r);
        return r;
      };
      sigue[u] = baja(u);
    }
  }
  porNodo[g.origen] = 0n;
  return { modo, total: sigue[g.origen], porNodo, porArista, porObjetivo: llega.map((x, v) => (g.objetivo[v] ? x : 0n)) };
}

/** ¿Se pueden recorrer enteras las rutas simples dentro de los ciclos? El número de pasos no depende del orden. */
function ciclosAbarcables(g: GrafoIndexado, comps: number[][], presupuesto: number): boolean {
  let pasos = 0;
  const comp = new Array<number>(g.ids.length).fill(0);
  comps.forEach((c, i) => { for (const v of c) comp[v] = i; });
  const en = new Array<boolean>(g.ids.length).fill(false);
  const baja = (v: number): boolean => {
    en[v] = true;
    for (const k of g.sale[v]) {
      const w = g.hasta[k];
      if (comp[w] !== comp[v] || en[w]) continue;
      if (++pasos > presupuesto || !baja(w)) { en[v] = false; return false; }
    }
    en[v] = false;
    return true;
  };
  for (const c of comps) {
    if (c.length < 2) continue;
    // Desde cada nodo se llega a todos los demás: menos pasos que estos no puede haber (y así la recursión es corta).
    if (c.length * (c.length - 1) > presupuesto) return false;
    for (const u of c) if (!baja(u)) return false;
  }
  return true;
}

/** Las mismas cuentas a partir de la lista de todas las rutas (cuando está completa). */
export function contarLista(g: GrafoIndexado, paths: AttackPath[]): Conteo {
  const pos = new Map(g.ids.map((id, i) => [id, i]));
  const arista = new Map(g.aristas.map((e, k) => [e.id, k]));
  const porNodo = g.ids.map(() => 0), porArista = g.aristas.map(() => 0), porObjetivo = g.ids.map(() => 0);
  for (const p of paths) {
    for (let i = 1; i < p.nodes.length; i++) {
      if (i < p.nodes.length - 1) porNodo[pos.get(p.nodes[i])!]++;
      porArista[arista.get(`${p.nodes[i - 1]}->${p.nodes[i]}`)!]++;
    }
    porObjetivo[pos.get(p.target)!]++;
  }
  return { modo: 'todas', total: BigInt(paths.length), porNodo: porNodo.map(BigInt), porArista: porArista.map(BigInt), porObjetivo: porObjetivo.map(BigInt) };
}

/** Número para el JSON: por encima de 2^53 − 1 se queda en ese tope (la interfaz dice «más de»). */
export const contable = (x: bigint): number => (x > BigInt(MAX_CONTABLE) ? MAX_CONTABLE : Number(x));
/** Proporción a/b con cuatro decimales, calculada con enteros. */
export const proporcion = (a: bigint, b: bigint): number => (b === 0n ? 0 : Number((a * 20000n + b) / (2n * b)) / 10000);

/* ───────────────────────── Dominadores ───────────────────────── */

/**
 * Paso obligado: nodos y aristas por los que pasan TODAS las rutas del origen a cada objetivo.
 * Dominadores (Cooper, Harvey y Kennedy) sobre el grafo con cada arista convertida en un nodo intermedio. Exacto.
 * Devuelve, por objetivo, los nodos (0…n−1) y aristas (n + posición) obligados, del origen al objetivo.
 */
export function pasosObligados(g: GrafoIndexado): Map<number, number[]> {
  const n = g.ids.length, N = n + g.aristas.length;
  const vecinos = (x: number): number[] => (x < n ? g.sale[x].map((k) => n + k) : [g.hasta[x - n]]);
  const previos: number[][] = Array.from({ length: N }, () => []);
  g.aristas.forEach((_, k) => { previos[n + k].push(g.desde[k]); previos[g.hasta[k]].push(n + k); });
  // Postorden sin recursión.
  const num = new Array<number>(N).fill(-1);
  const visto = new Array<boolean>(N).fill(false);
  const post: number[] = [];
  const pila: { x: number; v: number[]; i: number }[] = [{ x: g.origen, v: vecinos(g.origen), i: 0 }];
  visto[g.origen] = true;
  while (pila.length) {
    const top = pila[pila.length - 1];
    if (top.i < top.v.length) {
      const y = top.v[top.i++];
      if (!visto[y]) { visto[y] = true; pila.push({ x: y, v: vecinos(y), i: 0 }); }
    } else { num[top.x] = post.length; post.push(top.x); pila.pop(); }
  }
  const idom = new Array<number>(N).fill(-1);
  idom[g.origen] = g.origen;
  let cambia = true;
  while (cambia) {
    cambia = false;
    for (let i = post.length - 2; i >= 0; i--) {
      const x = post[i];
      let nuevo = -1;
      for (const p of previos[x]) {
        if (idom[p] === -1) continue;
        if (nuevo === -1) { nuevo = p; continue; }
        let a = p, b = nuevo;
        while (a !== b) { while (num[a] < num[b]) a = idom[a]; while (num[b] < num[a]) b = idom[b]; }
        nuevo = a;
      }
      if (idom[x] !== nuevo) { idom[x] = nuevo; cambia = true; }
    }
  }
  const out = new Map<number, number[]>();
  g.objetivo.forEach((o, t) => {
    if (!o || idom[t] === -1) return;
    const cadena: number[] = [];
    for (let x = idom[t]; x !== g.origen; x = idom[x]) cadena.push(x);
    out.set(t, cadena.reverse());
  });
  return out;
}

/* ───────────────────────── Corte mínimo ───────────────────────── */

export interface MinCut {
  /** Hallazgos que hay que corregir: el menor número posible y, a igual número, los de más puntuación. */
  ids: string[];
  /** Objetivos que quedan aislados del origen con esas correcciones. */
  isolated: string[];
  /** Objetivos que no se pueden aislar corrigiendo hallazgos: hay camino por relaciones conocidas o riesgos aceptados. */
  blocked: string[];
}

/**
 * El conjunto más pequeño de hallazgos cuya corrección deja sin ruta a los objetivos. Exacto.
 *
 * No es el corte mínimo de aristas de los libros: aquí se cortan hallazgos, y un hallazgo puede abrir varias aristas (o
 * una arista sostenerse en varios). En general eso es NP-difícil («corte mínimo de etiquetas»), pero en este modelo
 * todas las aristas de un hallazgo salen del mismo nodo. Por eso basta con poner cada hallazgo como un nodo entre su
 * origen y sus destinos, con capacidad 1: el flujo máximo da el óptimo (Ford y Fulkerson). `score` desempata.
 */
export function minCut(edges: GraphEdge[], targets: string[], fixable: ReadonlySet<string>, score: ReadonlyMap<string, number>): MinCut {
  const metas = [...new Set(targets)].sort(cmp);
  const orden = [...edges].sort((a, b) => cmp(a.from, b.from) || cmp(a.to, b.to));
  // Lo que se alcanza sin usar ningún hallazgo corregible no se puede aislar.
  const fijas = new Map<string, string[]>();
  const todas = new Map<string, string[]>();
  const fija = (e: GraphEdge) => e.manual || e.findingIds.length === 0 || e.findingIds.some((f) => !fixable.has(f));
  for (const e of orden) {
    todas.set(e.from, [...(todas.get(e.from) ?? []), e.to]);
    if (fija(e)) fijas.set(e.from, [...(fijas.get(e.from) ?? []), e.to]);
  }
  const alcanza = (adj: Map<string, string[]>): Set<string> => {
    const v = new Set([INTERNET_ID]);
    for (const x of v) for (const y of adj.get(x) ?? []) v.add(y);
    return v;
  };
  const porFijas = alcanza(fijas), alguna = alcanza(todas);
  const blocked = metas.filter((t) => porFijas.has(t));
  const isolated = metas.filter((t) => alguna.has(t) && !porFijas.has(t));
  if (!isolated.length) return { ids: [], isolated, blocked };

  // Red de flujo: nodos del grafo, un nodo por hallazgo y un sumidero.
  const nodo = new Map<string, number>();
  const de = (k: string): number => { let i = nodo.get(k); if (i === undefined) { i = nodo.size; nodo.set(k, i); } return i; };
  const a: number[] = [], b: number[] = [], cap: number[] = [];
  const arco = (u: number, v: number, c: number) => { a.push(u, v); b.push(v, u); cap.push(c, 0); };
  const pesos = new Map<string, number>();
  for (const e of orden) if (!fija(e)) for (const f of e.findingIds) pesos.set(f, Math.floor((score.get(f) ?? 0) * 10 + 0.5));
  let base = 1;
  for (const p of pesos.values()) base += p;
  const INF = 1e15;
  const s = de(`n:${INTERNET_ID}`), t = de('t:');
  const hechos = new Map<string, { id: string; desde: number; en: number }>();
  for (const e of orden) {
    const u = de(`n:${e.from}`), v = de(`n:${e.to}`);
    if (fija(e)) { arco(u, v, INF); continue; }
    for (const f of [...e.findingIds].sort(cmp)) {
      const k = `f:${f}:${e.from}`;
      let h = hechos.get(k);
      if (!h) { h = { id: f, desde: u, en: de(k) }; hechos.set(k, h); arco(u, h.en, base - pesos.get(f)!); }
      arco(h.en, v, INF);
    }
  }
  for (const x of isolated) arco(de(`n:${x}`), t, INF);
  const n = nodo.size;
  const sale: number[][] = Array.from({ length: n }, () => []);
  a.forEach((u, k) => sale[u].push(k));
  // Dinic: niveles por anchura y flujo bloqueante sin recursión.
  const nivel = new Array<number>(n).fill(-1);
  const niveles = (): boolean => {
    nivel.fill(-1);
    nivel[s] = 0;
    const cola = [s];
    for (let i = 0; i < cola.length; i++) for (const k of sale[cola[i]]) if (cap[k] > 0 && nivel[b[k]] === -1) { nivel[b[k]] = nivel[cola[i]] + 1; cola.push(b[k]); }
    return nivel[t] !== -1;
  };
  while (niveles()) {
    const it = new Array<number>(n).fill(0);
    const camino: number[] = [];
    let u = s;
    for (;;) {
      if (u === t) {
        let f = INF;
        for (const k of camino) f = Math.min(f, cap[k]);
        let corte = camino.length;
        camino.forEach((k, i) => { cap[k] -= f; cap[k ^ 1] += f; if (cap[k] === 0 && i < corte) corte = i; });
        u = a[camino[corte]];
        camino.length = corte;
        continue;
      }
      while (it[u] < sale[u].length && !(cap[sale[u][it[u]]] > 0 && nivel[b[sale[u][it[u]]]] === nivel[u] + 1)) it[u]++;
      if (it[u] < sale[u].length) { const k = sale[u][it[u]]; camino.push(k); u = b[k]; continue; }
      if (!camino.length) break;
      u = a[camino.pop()!];
      it[u]++;
    }
  }
  // Corte más cercano al origen: es único, así que el resultado no depende del orden de los datos.
  const ids = new Set<string>();
  for (const h of hechos.values()) if (nivel[h.desde] !== -1 && nivel[h.en] === -1) ids.add(h.id);
  return { ids: [...ids].sort((x, y) => (score.get(y) ?? 0) - (score.get(x) ?? 0) || cmp(x, y)), isolated, blocked };
}

/** Objetivos con el detalle que muestra la interfaz: rutas, saltos mínimos, probabilidad y pasos obligados. */
export function detalleObjetivos(nodes: GraphNode[], g: GrafoIndexado, c: Conteo): GraphTarget[] {
  const coste = g.aristas.map((e) => costeDe(e.probability));
  const n = g.ids.length;
  // Mejor probabilidad y saltos mínimos desde el origen.
  const d = new Array<number>(n).fill(Infinity), via = new Array<number>(n).fill(-1);
  const m = new Monticulo<[number, number]>();
  d[g.origen] = 0;
  m.push([0, g.origen]);
  while (m.size) {
    const [x, v] = m.pop();
    if (x > d[v]) continue;
    for (const k of g.sale[v]) if (x + coste[k] < d[g.hasta[k]]) { d[g.hasta[k]] = x + coste[k]; via[g.hasta[k]] = k; m.push([d[g.hasta[k]], g.hasta[k]]); }
  }
  const saltos = new Array<number>(n).fill(-1);
  const cola = [g.origen];
  saltos[g.origen] = 0;
  for (let i = 0; i < cola.length; i++) for (const k of g.sale[cola[i]]) if (saltos[g.hasta[k]] === -1) { saltos[g.hasta[k]] = saltos[cola[i]] + 1; cola.push(g.hasta[k]); }
  const pos = new Map(g.ids.map((id, i) => [id, i]));
  const pasos = pasosObligados(g);
  return nodes.filter((x) => x.crown).map((x) => {
    const t = pos.get(x.id);
    if (t === undefined) return { id: x.id, label: x.label, paths: 0, hops: null, probability: 0, mustPass: [] };
    const cadena: number[] = [];
    for (let k = via[t]; k !== -1; k = via[g.desde[k]]) cadena.push(k);
    let p = 1;
    for (const k of cadena.reverse()) p *= g.aristas[k].probability;
    return {
      id: x.id, label: x.label, paths: contable(c.porObjetivo[t]), hops: saltos[t], probability: r4(p),
      mustPass: (pasos.get(t) ?? []).map((y) => (y < n ? g.ids[y] : g.aristas[y - n].id)),
    };
  }).sort((a, b) => b.probability - a.probability || b.paths - a.paths || cmp(a.id, b.id));
}
