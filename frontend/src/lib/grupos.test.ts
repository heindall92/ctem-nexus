import { describe, expect, it } from 'vitest';
import { analyzeGraph } from '../engine/engine';
import type { Asset, EngineInput } from '../engine/types';
import { agruparGrafo, esGrupo, resaltadoAgrupado, vecindario } from './grupos';
import { NH, NW, trazar } from './trazado';

/** 600 nodos en capas: Internet → 12 expuestos → … → 3 objetivos. */
const n = 600;
const assets: Asset[] = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, name: `n${i}`, type: 'servidor', ip: `10.0.${i % 6}.${i % 250}`, owner: '', criticality: i >= n - 3 ? 5 : 3, internetExposed: i < 12, tags: [] }));
const input: EngineInput = { assets, findings: [], edges: Array.from({ length: 1500 }, (_, i) => ({ id: `e${i}`, from: `n${(i * 7) % (n - 30)}`, to: `n${Math.min(n - 1, ((i * 7) % (n - 30)) + 1 + ((i * 13) % 29))}`, technique: 't' })) };
const graph = analyzeGraph(input);
const clave = (id: string) => `segmento ${Number(id.slice(1)) % 6}`;

describe('agrupar el grafo', () => {
  const estrechos = new Set(graph.chokePoints.map((c) => c.id));
  const g = agruparGrafo(graph, clave, new Set());

  it('cientos de nodos quedan en unos pocos, sin perder ninguno ni esconder lo importante', () => {
    expect(g.graph.nodes.length).toBeLessThan(40);
    expect(new Set(g.de.keys()).size).toBe(graph.nodes.length);
    for (const x of graph.nodes) if (x.crown || x.type === 'internet' || estrechos.has(x.id)) expect(g.de.get(x.id)).toBe(x.id);
    expect([...g.grupos.values()].reduce((a, x) => a + x.nodos.length, 0) + g.graph.nodes.filter((x) => !esGrupo(x.id)).length).toBe(graph.nodes.length);
  });

  it('cada arista entre grupos viene de alguna real, y ninguna real entre grupos distintos se pierde', () => {
    const esperadas = new Set(graph.edges.map((e) => [g.de.get(e.from)!, g.de.get(e.to)!]).filter(([a, b]) => a !== b).map(([a, b]) => `${a}->${b}`));
    expect(new Set(g.graph.edges.map((e) => e.id))).toEqual(esperadas);
  });

  it('abrir un grupo saca sus nodos; la ruta elegida va siempre suelta', () => {
    const id = [...g.grupos.keys()][0];
    const abierto = agruparGrafo(graph, clave, new Set([id]));
    for (const x of g.grupos.get(id)!.nodos) expect(abierto.de.get(x)).toBe(x);
    const ruta = new Set(graph.paths[0].nodes);
    const conRuta = agruparGrafo(graph, clave, new Set(), ruta);
    for (const x of ruta) expect(conRuta.de.get(x)).toBe(x);
  });

  it('el resaltado se traduce a lo que se dibuja', () => {
    const e = graph.edges.find((x) => esGrupo(g.de.get(x.from)!) && g.de.get(x.from) !== g.de.get(x.to))!;
    expect([...resaltadoAgrupado(new Set([e.from, e.id]), g.de)]).toEqual([g.de.get(e.from), `${g.de.get(e.from)}->${g.de.get(e.to)}`]);
  });

  it('agrupar no cambia el grafo original', () => {
    expect(analyzeGraph(input)).toEqual(graph);
  });
});

describe('vecindario y trazado', () => {
  it('a un salto, el nodo y sus vecinos en los dos sentidos', () => {
    const id = graph.paths[0].nodes[2];
    const v = vecindario(graph, id, 1);
    const esperados = new Set([id, ...graph.edges.flatMap((e) => (e.from === id ? [e.to] : e.to === id ? [e.from] : []))]);
    expect(new Set(v.nodes.map((x) => x.id))).toEqual(esperados);
    expect(vecindario(graph, id, 2).nodes.length).toBeGreaterThan(v.nodes.length);
    // Sin el origen a la vista también se coloca entero.
    expect(trazar(v).pos.size).toBe(v.nodes.length);
  });

  it('todos los nodos tienen sitio, dentro del dibujo y sin solaparse', () => {
    const t = trazar(graph);
    expect(t.pos.size).toBe(graph.nodes.length);
    const vistos = new Set<string>();
    for (const p of t.pos.values()) {
      expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x + NW).toBeLessThanOrEqual(t.width);
      expect(p.y).toBeGreaterThanOrEqual(0); expect(p.y + NH).toBeLessThanOrEqual(t.height);
      vistos.add(`${p.x}|${p.y}`);
    }
    expect(vistos.size).toBe(graph.nodes.length);
    // Ni una tira ni una torre: se puede ver entero en una pantalla.
    expect(t.width / t.height).toBeGreaterThan(0.5);
    expect(t.width / t.height).toBeLessThan(8);
  });
});
