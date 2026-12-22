/* Fichero dorado del cálculo exacto: shared/golden-grafo.json. Redes generadas con semilla que pasan por todos los casos
 * (ciclos, aristas con varios hallazgos, relaciones manuales, riesgos aceptados, brecha asumida, objetivos elegidos y
 * red segmentada), una cadena con 3^22 rutas y una red donde contar todas las rutas no es posible.
 * `npm run golden` lo regenera; backend/tests/test_parity.py comprueba que el motor Python da lo mismo. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { isActive, prioritize, scenarioIndex } from './engine';
import { minCut } from './grafo';
import type { Asset, AssetType, EngineInput, Finding } from './types';

const file = resolve(__dirname, '../../../shared/golden-grafo.json');

const azar = (semilla: number) => () => {
  semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const activo = (id: string, x: Partial<Asset> = {}): Asset => ({ id, name: id.toUpperCase(), type: 'servidor', ip: '', owner: '', criticality: 3, internetExposed: false, tags: [], ...x });
const hallazgo = (id: string, assetId: string, leadsTo: string[], x: Partial<Finding> = {}): Finding =>
  ({ id, title: `Hallazgo ${id}`, kind: 'configuracion', cvss: 7, epss: null, kev: false, exploitPublic: true, assetId, status: 'abierto', remediation: '', leadsTo, ...x });

function red(semilla: number, n: number, h: number): EngineInput {
  const r = azar(semilla);
  const tipos: AssetType[] = ['servidor', 'servidor', 'estacion', 'grupo', 'cuenta_servicio'];
  const assets = Array.from({ length: n }, (_, i) => activo(`a${i}`, {
    type: tipos[Math.floor(r() * tipos.length)], ip: r() < 0.15 ? '' : r() < 0.1 ? `2001:db8:${Math.floor(r() * 3)}::${i + 1}` : `10.0.${Math.floor(r() * 3)}.${i + 1}`,
    internetExposed: i === 0 || r() < 0.1, criticality: (i === n - 1 || r() < 0.1 ? 5 : 1 + Math.floor(r() * 4)) as Asset['criticality'],
    ...(r() < 0.1 ? { crown: r() < 0.5 } : {}),
  }));
  const otro = () => `a${Math.floor(r() * n)}`;
  const findings = Array.from({ length: h }, (_, i) => hallazgo(`f${i}`, otro(), Array.from({ length: 1 + Math.floor(r() * 2.4) }, otro), {
    cvss: Math.round(r() * 100) / 10, epss: r() < 0.3 ? null : Math.round(r() * 100000) / 100000, exploitPublic: r() < 0.5, kev: r() < 0.1,
    status: r() < 0.08 ? 'aceptado' : r() < 0.15 ? 'validado' : r() < 0.1 ? 'no_explotable' : 'abierto', ...(r() < 0.3 ? { edgeFrom: otro() } : {}),
  }));
  const edges = r() < 0.5 ? [{ id: 'm0', from: otro(), to: otro(), technique: 'Confianza' }] : [];
  const segments = [{ id: 's0', cidr: '10.0.0.0/24' }, { id: 's1', cidr: '10.0.1.0/24' }, { id: 'todo', cidr: '10.0.0.0/8' }, { id: 'v6', cidr: '2001:db8:1::/48' }];
  return {
    assets, findings, edges,
    ...(semilla % 3 === 0 ? { scenario: { id: 'e', name: 'Puesto comprometido', kind: 'puesto' as const, assets: [otro(), otro()] } } : {}),
    ...(semilla % 2 === 0 ? { network: { enabled: true, segments, rules: [{ from: 's0', to: 's1' }, { from: 'todo', to: 's0' }, { from: 'v6', to: 's0' }] } } : {}),
  };
}
function rombos(k: number): EngineInput {
  const assets = [activo('z', { criticality: 5 })];
  const findings: Finding[] = [];
  for (let i = 0; i < k; i++) {
    assets.push(activo(`n${i}`, { internetExposed: i === 0 }));
    for (const x of 'abc') {
      assets.push(activo(`n${i}${x}`));
      findings.push(hallazgo(`e${i}${x}`, `n${i}`, [`n${i}${x}`], { epss: 0.7 }), hallazgo(`s${i}${x}`, `n${i}${x}`, [i === k - 1 ? 'z' : `n${i + 1}`], { status: 'validado' }));
    }
  }
  return { assets, findings, edges: [] };
}
const casos: Record<string, EngineInput> = {
  ...Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`red-${i + 1}`, red(i + 1, 8 + (i % 5), 14 + i)])),
  rombos: rombos(22),
  'muchos-ciclos': red(77, 90, 330),
};

it('coincide con shared/golden-grafo.json', () => {
  const salida = Object.fromEntries(Object.entries(casos).map(([nombre, input]) => {
    const r = prioritize(input);
    const g = r.graph;
    const score = new Map(r.scored.map((s) => [s.id, s.score]));
    const fixable = new Set(input.findings.filter(isActive).map((f) => f.id));
    return [nombre, {
      input,
      expected: {
        total: g.total, countMode: g.countMode, truncated: g.truncated, listed: g.paths.length, paths: g.paths.slice(0, 25), edges: g.edges.map((e) => [e.id, e.probability]),
        targets: g.targets, onPath: g.onPath, chokePoints: g.chokePoints, nodePathCount: g.nodePathCount, edgePathCount: g.edgePathCount, blockedByNetwork: g.blockedByNetwork,
        index: scenarioIndex(g, input.findings, r.scored), summary: r.summary,
        minCut: minCut(g.edges, g.targets.map((t) => t.id), fixable, score),
      },
    }];
  }));
  if (process.env.GOLDEN === '1' || !existsSync(file)) writeFileSync(file, JSON.stringify(salida, null, 1) + '\n');
  expect(JSON.parse(JSON.stringify(salida))).toEqual(JSON.parse(readFileSync(file, 'utf8')));
  // Los casos cubren lo que dicen cubrir.
  const e = Object.values(salida).map((x) => x.expected);
  expect(salida.rombos.expected.total).toBe(3 ** 22);
  expect(salida['muchos-ciclos'].expected.countMode).toBe('mas_cortas');
  expect(e.filter((x) => x.total > 0).length).toBeGreaterThan(15);
  expect(e.filter((x) => x.blockedByNetwork.length).length).toBeGreaterThan(5);
  expect(e.filter((x) => x.minCut.ids.length > 1).length).toBeGreaterThan(5);
  expect(e.some((x) => x.minCut.blocked.length)).toBe(true);
});
