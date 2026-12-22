import { describe, expect, it } from 'vitest';
import { demoProject } from '../store/store';
import { prioritize } from './engine';
import { deducirRed, entradaDe, fijarObjetivos, incorporar, resumirEscenario, sinActivo } from './escenarios';
import { parseProject, reportMarkdown, type Project } from './io';
import { parseNmapXml } from './nmap';
import { seudonimizar } from './seudonimos';
import type { Asset, Finding } from './types';

const completo = (): Project => {
  const p = demoProject();
  return {
    ...p, activeScenario: 'esc1', network: { enabled: true, rules: p.network!.rules }, assets: p.assets.map((a) => (a.id === 'a07' ? { ...a, crown: true } : a)),
    kairos: { at: '2026-12-01', functions: [{ id: 'fn1', name: 'Facturación electrónica', level: 5, assets: ['a08'] }] },
    edges: [{ ...p.edges[0], certain: true }],
  };
};

describe('escenarios, objetivos y red en el proyecto', () => {
  it('lo exportado se vuelve a leer igual, y da el mismo grafo', () => {
    const p = completo();
    const q = parseProject(JSON.stringify(p))!;
    for (const k of ['scenarios', 'activeScenario', 'network', 'kairos', 'edges'] as const) expect(q[k]).toEqual(p[k]);
    expect(prioritize(entradaDe(q)).graph).toEqual(prioritize(entradaDe(p)).graph);
  });

  it('lo que no cuadra se descarta: activos y rangos que no existen, escenarios repetidos, el activo inexistente', () => {
    const p = completo();
    const q = parseProject(JSON.stringify({
      ...p, activeScenario: 'otro',
      scenarios: [{ id: 'x', name: 'Uno', kind: 'raro', assets: ['a05', 'nada', 'a05'] }, { id: 'x', name: 'Dos', kind: 'vpn', assets: [] }, { id: 'internet', name: 'No', assets: [] }],
      network: { enabled: true, rules: [null, { from: 'r01', to: 'r01' }, { from: 'r01', to: 'zz' }, { from: 'r01', to: 'r02' }, { from: 'r01', to: 'r02' }] },
    }))!;
    expect(q.scenarios).toEqual([{ id: 'x', name: 'Uno', kind: 'puesto', assets: ['a05'] }]);
    expect(q.activeScenario).toBeUndefined();
    expect(q.network!.rules).toEqual([{ from: 'r01', to: 'r02' }]);
  });

  it('la copia para compartir cambia los nombres y conserva el grafo', async () => {
    const p = completo();
    const { project } = await seudonimizar(p);
    const t = JSON.stringify(project);
    for (const secreto of ['Puesto de usuario comprometido', 'Proveedor con', 'Facturación', 'fn1']) expect(t).not.toContain(secreto);
    const a = prioritize(entradaDe(p)).graph, b = prioritize(entradaDe(project)).graph;
    expect([b.total, b.blockedByNetwork.length, b.targets.length]).toEqual([a.total, a.blockedByNetwork.length, a.targets.length]);
    expect(a.blockedByNetwork.length).toBeGreaterThan(0);
  });

  it('el informe dice desde dónde parte el atacante y el mínimo que aísla los objetivos', () => {
    const p = completo();
    const md = reportMarkdown(p, p.findings, p.assets, prioritize(entradaDe(p)));
    expect(md).toContain('Punto de partida: Puesto de usuario comprometido.');
    expect(md).toContain('limitan a lo que permiten las reglas de red');
    expect(md).toMatch(/El mínimo para aislar \d objetivos (es una corrección|son \d+ correcciones):/);
  });

  it('cada escenario tiene sus rutas y su índice; Internet es el de siempre', () => {
    const p = demoProject();
    const [internet, puesto] = [null, p.scenarios![0]].map((s) => resumirEscenario(s?.id ?? 'internet', entradaDe(p, s)));
    expect(internet.rutas).toBe(7);
    expect(puesto).toMatchObject({ alcanzados: 2, saltos: 2 });
    expect(puesto.rutas).not.toBe(internet.rutas);
    expect([internet.probabilidad, puesto.probabilidad]).toEqual([0.943, 0.6]);
  });

  it('borrar un activo lo quita de escenarios y funciones', () => {
    const q = sinActivo(completo(), 'a05');
    expect(q.scenarios!.find((s) => s.id === 'esc1')!.assets).toEqual([]);
    expect(sinActivo(completo(), 'a08').kairos!.functions).toEqual([]);
  });

  it('elegir objetivos solo guarda lo que se aparta de la criticidad', () => {
    const as = fijarObjetivos(demoProject().assets, new Set(['a06', 'a07']));
    expect(as.filter((a) => a.crown !== undefined).map((a) => [a.id, a.crown])).toEqual([['a07', true], ['a08', false]]);
    expect(fijarObjetivos(as, new Set(['a06', 'a08'])).some((a) => 'crown' in a)).toBe(false);
  });
});

describe('red deducida de un Nmap', () => {
  const p = demoProject();
  const visto = p.assets.filter((a) => ['a04', 'a06', 'a05'].includes(a.id));
  it('un puerto abierto prueba que el segmento de partida llega; no repite reglas ni se añade a sí mismo', () => {
    const r = deducirRed('r05', visto, p.ranges, [{ from: 'r05', to: 'r03' }]);
    expect(r.rules).toEqual([{ from: 'r05', to: 'r03' }, { from: 'r05', to: 'r02' }]);
    expect(r.nuevas).toBe(1);
  });
  it('desde Internet no hay regla: lo que responde está expuesto', () => {
    expect(deducirRed('internet', visto, p.ranges, [])).toEqual({ rules: [], nuevas: 0, expuestos: ['a04', 'a05', 'a06'] });
  });
});

describe('reimportar sin perder el trabajo', () => {
  const act = (o: Partial<Asset>): Asset => ({ id: 'nmap_10_0_0_1', name: 'srv', type: 'servidor', ip: '10.0.0.1', owner: 'TI', criticality: 3, internetExposed: false, tags: ['tcp:22'], ...o });
  const hal = (o: Partial<Finding>): Finding => ({ id: 'F', title: 'Nuevo título', kind: 'cve', cvss: 7, kev: false, exploitPublic: true, assetId: 'nmap_10_0_0_1', status: 'abierto', remediation: '', ...o });
  const vacio = { ...demoProject(), assets: [], findings: [], edges: [], ranges: [], scenarios: undefined, network: undefined };

  it('conserva lo que decidió una persona y toma lo que dice el escaneo', () => {
    const p = { ...vacio, assets: [act({ name: 'Nóminas', criticality: 5, crown: false })], findings: [hal({ title: 'Viejo', status: 'no_explotable' })] } as Project;
    const q = incorporar(p, { assets: [act({ tags: ['tcp:443'] })], findings: [hal({})] }, '2026-12-22');
    expect(q.assets).toEqual([act({ name: 'Nóminas', criticality: 5, crown: false, tags: ['tcp:22', 'tcp:443'] })]);
    expect(q.findings[0]).toMatchObject({ status: 'no_explotable', title: 'Nuevo título' });
  });

  it('la misma IP es el mismo equipo, y sus hallazgos y relaciones van con él; lo mitigado que reaparece se reabre', () => {
    const p = { ...vacio, assets: [act({ id: 'a01', name: 'A mano' })], findings: [hal({ assetId: 'a01', status: 'mitigado', resolvedAt: '2026-01-01' })] } as Project;
    const q = incorporar(p, { assets: [act({})], findings: [hal({})], edges: [{ id: 'e', from: 'nmap_10_0_0_1', to: 'z', technique: 't' }] }, '2026-12-22');
    expect(q.assets.map((a) => a.id)).toEqual(['a01']);
    expect(q.findings).toHaveLength(1);
    expect(q.findings[0]).toMatchObject({ assetId: 'a01', status: 'abierto', resolvedAt: null });
    expect(q.edges[0].from).toBe('a01');
  });

  it('dos escaneos de redes distintas no se pisan: ids distintos por equipo y por subred', () => {
    const xml = (ip: string) => `<nmaprun><host><status state="up"/><address addr="${ip}" addrtype="ipv4"/><ports><port protocol="tcp" portid="23"><state state="open"/></port></ports></host></nmaprun>`;
    const [a, b] = [parseNmapXml(xml('10.0.1.5')), parseNmapXml(xml('10.0.2.5'))];
    let p = incorporar(vacio as Project, a, '2026-12-22');
    p = incorporar(p, b, '2026-12-22');
    expect([p.assets.length, p.findings.length, p.ranges.length]).toEqual([2, 2, 2]);
    const otra = incorporar(p, a, '2026-12-22');
    expect([otra.assets.length, otra.findings.length, otra.ranges.length]).toEqual([2, 2, 2]);
  });
});
