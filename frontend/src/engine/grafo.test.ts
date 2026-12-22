/* El cálculo exacto del grafo contra la definición: cada resultado se compara con el que sale por fuerza bruta. */
import { describe, expect, it } from 'vitest';
import { INTERNET_ID } from './constants';
import { analyzeGraph, buildGraph, prioritize, stepProbability } from './engine';
import { contarLista, contarRutas, indexar, minCut, pasosObligados, rutasMasProbables } from './grafo';
import { pathsBrokenBy, rutasRotasPor } from './impact';
import { bitsDeIp, segmentosDe } from './segmentos';
import { optimalPlan } from './simulate';
import type { Asset, EngineInput, Finding } from './types';

/** Aleatorio con semilla (mulberry32): la misma serie en cada ejecución. */
const azar = (semilla: number) => () => {
  semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const activo = (id: string, x: Partial<Asset> = {}): Asset => ({ id, name: id, type: 'servidor', ip: '', owner: '', criticality: 3, internetExposed: false, tags: [], ...x });
const hallazgo = (id: string, assetId: string, leadsTo: string[], x: Partial<Finding> = {}): Finding =>
  ({ id, title: id, kind: 'configuracion', cvss: 7, epss: null, kev: false, exploitPublic: true, assetId, status: 'abierto', remediation: '', leadsTo, ...x });

/** Proyecto aleatorio: hallazgos que abren varias aristas, aristas con varios hallazgos, relaciones manuales y aceptados. */
function proyecto(r: () => number, n: number, h: number): EngineInput {
  const assets = Array.from({ length: n }, (_, i) => activo(`a${i}`, { internetExposed: i === 0 || r() < 0.15, criticality: i === n - 1 || r() < 0.12 ? 5 : 3 }));
  const otro = () => `a${Math.floor(r() * n)}`;
  const findings = Array.from({ length: h }, (_, i) => hallazgo(`f${i}`, otro(), Array.from({ length: 1 + Math.floor(r() * 2.5) }, otro), {
    cvss: Math.round(r() * 100) / 10, epss: r(), exploitPublic: r() < 0.5, status: r() < 0.1 ? 'aceptado' : r() < 0.2 ? 'validado' : 'abierto',
  }));
  const edges = r() < 0.4 ? [{ id: 'm0', from: otro(), to: otro(), technique: 'Confianza' }] : [];
  return { assets, findings, edges };
}
/** Todas las rutas simples, por recorrido directo. */
function fuerzaBruta(input: EngineInput): string[][] {
  const { nodes, edges } = buildGraph(input);
  const crown = new Set(nodes.filter((x) => x.crown).map((x) => x.id));
  const out: string[][] = [];
  const baja = (c: string[]) => {
    for (const e of edges) if (e.from === c[c.length - 1] && !c.includes(e.to)) {
      const q = [...c, e.to];
      if (crown.has(e.to)) out.push(q);
      baja(q);
    }
  };
  baja([INTERNET_ID]);
  return out;
}
const hayRuta = (edges: { from: string; to: string }[], t: string): boolean => {
  const v = new Set([INTERNET_ID]);
  for (const x of v) for (const e of edges) if (e.from === x) v.add(e.to);
  return v.has(t);
};
const barajar = <T,>(xs: T[], r: () => number): T[] => {
  const o = [...xs];
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
};

describe('rutas: recuento y orden', () => {
  it('programación dinámica = fuerza bruta en 400 grafos con ciclos (total, por nodo, por arista y por objetivo)', () => {
    let conCiclos = 0, conRutas = 0;
    for (let s = 1; s <= 400; s++) {
      const r = azar(s);
      const input = proyecto(r, 4 + Math.floor(r() * 5), 5 + Math.floor(r() * 9));
      const { nodes, edges } = buildGraph(input);
      const g = indexar(nodes, edges);
      const todas = fuerzaBruta(input);
      const c = contarRutas(g);
      expect(c.modo).toBe('todas');
      expect(Number(c.total), `semilla ${s}`).toBe(todas.length);
      const lista = rutasMasProbables(g);
      expect(lista.completa).toBe(true);
      expect(lista.paths.map((p) => p.nodes.join('>')).sort()).toEqual(todas.map((p) => p.join('>')).sort());
      expect(contarLista(g, lista.paths)).toEqual(c);
      if (todas.length) conRutas++;
      if (todas.some((p) => todas.some((q) => p.some((x, i) => i > 0 && q.indexOf(x) > 0 && q.indexOf(p[i - 1]) > q.indexOf(x))))) conCiclos++;
    }
    expect(conRutas).toBeGreaterThan(250);
    expect(conCiclos).toBeGreaterThan(50);
  });

  it('sin presupuesto para los ciclos cuenta exactamente las rutas de longitud mínima, y lo dice', () => {
    for (let s = 1; s <= 150; s++) {
      const r = azar(1000 + s);
      const input = proyecto(r, 8, 14);
      const { nodes, edges } = buildGraph(input);
      const c = contarRutas(indexar(nodes, edges), 0);
      if (c.modo === 'todas') continue;   // sin ciclos: no hay nada que recortar
      const todas = fuerzaBruta(input);
      const minimo = new Map<string, number>();
      for (const p of todas) minimo.set(p[p.length - 1], Math.min(minimo.get(p[p.length - 1]) ?? 99, p.length));
      expect(Number(c.total), `semilla ${s}`).toBe(todas.filter((p) => p.length === minimo.get(p[p.length - 1])).length);
    }
  });

  it('las rutas salen de la más probable a la menos, y un tope deja las mejores', () => {
    for (let s = 1; s <= 80; s++) {
      const { nodes, edges } = buildGraph(proyecto(azar(3000 + s), 8, 16));
      const g = indexar(nodes, edges);
      const todas = rutasMasProbables(g).paths;
      for (let i = 1; i < todas.length; i++) expect(todas[i].probability).toBeLessThanOrEqual(todas[i - 1].probability);
      const cinco = rutasMasProbables(g, 5);
      expect(cinco.paths.map((p) => p.probability)).toEqual(todas.slice(0, 5).map((p) => p.probability));
      if (cinco.completa) expect(todas.length).toBeLessThanOrEqual(5);
      if (todas.length > 5) expect(cinco.completa).toBe(false);
    }
  });

  it('cuenta sin error más rutas de las que caben en una lista: 3^40 en una cadena de 40 rombos', () => {
    const assets = [activo('z', { criticality: 5 })];
    const findings: Finding[] = [];
    for (let i = 0; i < 40; i++) {
      assets.push(activo(`n${i}`, { internetExposed: i === 0 }));
      for (const x of 'abc') {
        assets.push(activo(`n${i}${x}`));
        findings.push(hallazgo(`e${i}${x}`, `n${i}`, [`n${i}${x}`]), hallazgo(`s${i}${x}`, `n${i}${x}`, [i === 39 ? 'z' : `n${i + 1}`]));
      }
    }
    const { nodes, edges } = buildGraph({ assets, findings, edges: [] });
    const c = contarRutas(indexar(nodes, edges));
    expect(c.total).toBe(3n ** 40n);
    const g = analyzeGraph({ assets, findings, edges: [] });
    expect(g.truncated).toBe(true);
    expect(g.countMode).toBe('todas');
    expect(g.total).toBe(Number.MAX_SAFE_INTEGER);   // tope del JSON
    // Cada rombo es paso obligado; cada lado lleva un tercio de las rutas.
    expect(g.targets[0].mustPass.filter((x) => !x.includes('->'))).toEqual(Array.from({ length: 40 }, (_, i) => `n${i}`));
  });
});

describe('paso obligado (dominadores)', () => {
  it('coincide con quitar cada nodo y cada arista y mirar si queda ruta', () => {
    for (let s = 1; s <= 300; s++) {
      const input = proyecto(azar(5000 + s), 8, 13);
      const { nodes, edges } = buildGraph(input);
      const g = indexar(nodes, edges);
      const pasos = pasosObligados(g);
      const n = g.ids.length;
      g.objetivo.forEach((o, t) => {
        if (!o) return;
        const got = new Set((pasos.get(t) ?? []).map((x) => (x < n ? g.ids[x] : g.aristas[x - n].id)));
        const meta = g.ids[t];
        for (const x of nodes) if (x.id !== INTERNET_ID && x.id !== meta) {
          expect(got.has(x.id), `semilla ${s}: ${x.id} hacia ${meta}`).toBe(!hayRuta(edges.filter((e) => e.from !== x.id && e.to !== x.id), meta));
        }
        for (const e of edges) expect(got.has(e.id), `semilla ${s}: ${e.id} hacia ${meta}`).toBe(!hayRuta(edges.filter((y) => y !== e), meta));
      });
    }
  });
});

describe('corte mínimo de hallazgos', () => {
  it('coincide con el óptimo por fuerza bruta (tamaño y, a igual tamaño, puntuación) en 300 grafos', () => {
    let noTrivial = 0;
    for (let s = 1; s <= 300; s++) {
      const r = azar(9000 + s);
      const input = proyecto(r, 7, 11);
      const res = prioritize(input);
      const fixable = new Set(input.findings.filter((f) => f.status !== 'aceptado').map((f) => f.id));
      const score = new Map(res.scored.map((x) => [x.id, x.score]));
      const { edges, nodes } = res.graph;
      const metas = nodes.filter((x) => x.crown).map((x) => x.id);
      const got = minCut(edges, metas, fixable, score);
      const quedan = (fix: Set<string>) => edges.filter((e) => e.manual || !e.findingIds.length || e.findingIds.some((f) => !fix.has(f)));
      expect(got.blocked).toEqual(metas.filter((t) => hayRuta(quedan(fixable), t)).sort());
      expect(got.isolated).toEqual(metas.filter((t) => hayRuta(edges, t) && !got.blocked.includes(t)).sort());
      const aisla = (fix: Set<string>) => { const q = quedan(fix); return got.isolated.every((t) => !hayRuta(q, t)); };
      expect(aisla(new Set(got.ids)), `semilla ${s}: el corte aísla`).toBe(true);
      const fs = [...fixable].filter((f) => edges.some((e) => e.findingIds.includes(f)));
      let mejor = Infinity, puntos = -1;
      for (let mask = 0; mask < 1 << fs.length; mask++) {
        const ids = fs.filter((_, i) => mask & (1 << i));
        if (ids.length > mejor || ids.length > got.ids.length || !aisla(new Set(ids))) continue;
        const p = ids.reduce((acc, id) => acc + score.get(id)!, 0);
        if (ids.length < mejor || p > puntos) { mejor = ids.length; puntos = p; }
      }
      expect(got.ids.length, `semilla ${s}`).toBe(mejor);
      expect(got.ids.reduce((acc, id) => acc + score.get(id)!, 0)).toBeCloseTo(puntos, 6);
      if (mejor > 1) noTrivial++;
    }
    expect(noTrivial).toBeGreaterThan(80);
  }, 60_000);

  it('un hallazgo que abre dos aristas cuenta una vez; una arista con dos hallazgos exige los dos', () => {
    const assets = [activo('w', { internetExposed: true }), activo('x'), activo('y'), activo('z', { criticality: 5 })];
    const sc = new Map<string, number>();
    const uno = buildGraph({ assets, edges: [{ id: 'm1', from: 'x', to: 'z', technique: 't' }, { id: 'm2', from: 'y', to: 'z', technique: 't' }], findings: [hallazgo('f1', 'w', ['x', 'y'])] });
    expect(minCut(uno.edges, ['z'], new Set(['f1']), sc).ids).toEqual(['f1']);
    const dos = buildGraph({ assets, edges: [], findings: [hallazgo('f1', 'w', ['z']), hallazgo('f2', 'w', ['z'])] });
    expect(minCut(dos.edges, ['z'], new Set(['f1', 'f2']), sc).ids).toEqual(['f1', 'f2']);
    expect(minCut(dos.edges, ['z'], new Set(['f1']), sc)).toEqual({ ids: [], isolated: [], blocked: ['z'] });
  });
});

describe('plan óptimo frente al voraz', () => {
  it('nunca pide más correcciones que el voraz, y en algunos grafos pide menos', () => {
    let menos = 0;
    for (let s = 1; s <= 200; s++) {
      const input = proyecto(azar(20_000 + s), 10, 18);
      const p = optimalPlan(prioritize(input), input.findings);
      expect(p.greedy, `semilla ${s}`).not.toBeNull();
      expect(p.ids.length, `semilla ${s}`).toBeLessThanOrEqual(p.greedy!);
      if (p.ids.length < p.greedy!) menos++;
    }
    expect(menos).toBeGreaterThan(5);
  });
});

describe('grafo grande', () => {
  const r = azar(42);
  const n = 2000;
  const assets = Array.from({ length: n }, (_, i) => activo(`a${i}`, { internetExposed: i < 12, criticality: i >= n - 8 ? 5 : 3 }));
  const pares = new Set<string>();
  while (pares.size < 10_000) { const a = Math.floor(r() * n), b = Math.floor(r() * n); if (a !== b) pares.add(`a${a} a${b}`); }
  const findings = [...pares].map((p, i) => { const [a, b] = p.split(' '); return hallazgo(`f${i}`, a, [b], { epss: Math.round(r() * 1000) / 1000, exploitPublic: r() < 0.3, kev: r() < 0.05 }); });
  const input: EngineInput = { assets, findings, edges: [] };

  it('2.000 nodos y 10.000 aristas: el resultado no depende del orden de entrada', () => {
    const t0 = performance.now();
    const base = prioritize(input);
    const ms = performance.now() - t0;
    expect(base.graph.countMode).toBe('mas_cortas');
    expect(base.graph.truncated).toBe(true);
    expect(ms, `${Math.round(ms)} ms`).toBeLessThan(5000);
    for (const s of [7, 8]) {
      const q = azar(s);
      expect(prioritize({ assets: barajar(assets, q), findings: barajar(findings, q), edges: [] })).toEqual(base);
    }
    const metas = base.graph.targets.map((t) => t.id);
    const fix = new Set(findings.map((f) => f.id));
    const sc = new Map(base.scored.map((x) => [x.id, x.score]));
    const corte = minCut(base.graph.edges, metas, fix, sc);
    expect(minCut(barajar(base.graph.edges, r), barajar(metas, r), fix, sc)).toEqual(corte);
    const p = optimalPlan(base, findings);
    expect(p.ids).toEqual(corte.ids);
    expect(p.greedy).toBeGreaterThanOrEqual(corte.ids.length);
    // Rutas que rompe un hallazgo cuando la lista no las trae todas: con una sola arista, las que pasan por ella.
    const uno = base.graph.edges.find((e) => e.findingIds.length === 1 && base.graph.edgePathCount[e.id] > 0)!;
    expect(rutasRotasPor(base.graph, uno.findingIds[0])).toBe(base.graph.edgePathCount[uno.id]);
    expect(pathsBrokenBy(base.graph, corte.ids)).toBe(base.graph.total);
    const sin = new Set(corte.ids);
    expect(prioritize({ ...input, findings: findings.filter((f) => !sin.has(f.id)) }).graph.total).toBe(0);
  }, 60_000);
});

describe('escenarios, objetivos y red', () => {
  const assets = [
    activo('web', { internetExposed: true, ip: '203.0.113.10' }), activo('pc', { ip: '10.0.50.0/24', type: 'estacion' }),
    activo('srv', { ip: '10.0.20.5' }), activo('dc', { ip: '10.0.10.5', criticality: 5 }), activo('erp', { ip: '10.0.30.5', criticality: 4 }),
  ];
  const findings = [hallazgo('f1', 'web', ['srv'], { kev: true }), hallazgo('f2', 'srv', ['dc']), hallazgo('f3', 'pc', ['srv'], { status: 'validado' }), hallazgo('f4', 'srv', ['erp'])];
  const input: EngineInput = { assets, findings, edges: [] };

  it('sin escenario parte de Internet; con brecha asumida, de lo que el atacante ya controla', () => {
    expect(analyzeGraph(input).paths.map((p) => p.nodes)).toEqual([['internet', 'web', 'srv', 'dc']]);
    const g = analyzeGraph({ ...input, scenario: { id: 's', name: 'Puesto comprometido', kind: 'puesto', assets: ['pc'] } });
    expect(g.nodes[0]).toMatchObject({ id: 'internet', label: 'Puesto comprometido', type: 'origen' });
    expect(g.paths.map((p) => p.nodes)).toEqual([['internet', 'pc', 'srv', 'dc']]);
    expect(g.paths[0].probability).toBe(0.6);   // 1 × 1 (validado) × 0,6
  });

  it('el objetivo elegido a mano manda sobre la criticidad', () => {
    const a = assets.map((x) => (x.id === 'erp' ? { ...x, crown: true } : x.id === 'dc' ? { ...x, crown: false } : x));
    expect(analyzeGraph({ ...input, assets: a }).targets.map((t) => t.id)).toEqual(['erp']);
  });

  it('un movimiento solo cuenta si la red lo permite, y lo descartado se dice', () => {
    const segments = [{ id: 'dmz', cidr: '203.0.113.0/24' }, { id: 'srv', cidr: '10.0.20.0/24' }, { id: 't0', cidr: '10.0.10.0/24' }, { id: 'todo', cidr: '10.0.0.0/8' }];
    expect(Object.fromEntries(segmentosDe(assets, { segments }))).toEqual({ web: 'dmz', pc: 'todo', srv: 'srv', dc: 't0', erp: 'todo' });
    const cerrada = analyzeGraph({ ...input, network: { enabled: true, segments, rules: [{ from: 'dmz', to: 'srv' }] } });
    expect(cerrada.total).toBe(0);
    expect(cerrada.blockedByNetwork).toEqual(['pc->srv', 'srv->dc', 'srv->erp']);
    const abierta = analyzeGraph({ ...input, network: { enabled: true, segments, rules: [{ from: 'dmz', to: 'srv' }, { from: 'srv', to: 't0' }] } });
    expect(abierta.total).toBe(1);
    expect(analyzeGraph({ ...input, network: { enabled: false, segments, rules: [] } })).toEqual(analyzeGraph(input));
  });

  it('IPv4 e IPv6 a bits', () => {
    expect(bitsDeIp('10.0.0.1')).toBe('00001010000000000000000000000001');
    expect(bitsDeIp('::1')).toHaveLength(128);
    expect(bitsDeIp('2001:db8::1')).toBe(bitsDeIp('2001:0db8:0:0:0:0:0:1'));
    for (const malo of ['', '10.0.0', '10.0.0.256', '1:2:3', '::1::', 'g::1', '1:2:3:4:5:6:7:8:9']) expect(bitsDeIp(malo), malo).toBeNull();
  });

  it('probabilidad de un paso: validado 1; KEV 0,9; exploit público 0,6; EPSS si es mayor; mínimo 0,1', () => {
    const f = (x: Partial<Finding>) => stepProbability(hallazgo('f', 'a', [], { exploitPublic: false, ...x }));
    expect([f({ status: 'validado' }), f({ kev: true }), f({ exploitPublic: true }), f({ exploitPublic: true, epss: 0.94 }), f({}), f({ epss: 0.02 })]).toEqual([1, 0.9, 0.6, 0.94, 0.1, 0.1]);
  });
});
