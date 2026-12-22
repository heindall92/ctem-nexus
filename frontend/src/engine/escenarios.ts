/* Escenarios de brecha asumida, objetivos y red de un proyecto (sin DOM): del proyecto guardado a la entrada del motor. */
import { isCrown, prioritize, scenarioIndex } from './engine';
import type { Project } from './io';
import { segmentosDe } from './segmentos';
import type { Asset, EngineInput, Finding, ManualEdge, Network, NetworkRange, Scenario, ScenarioKind } from './types';
import { withStatus } from './retest';

/** El escenario de siempre: el atacante parte de Internet. No se guarda en el proyecto. */
export const ESCENARIO_INTERNET = 'internet';
export const SCENARIO_KINDS: ScenarioKind[] = ['puesto', 'identidad', 'proveedor', 'vpn', 'wifi', 'interno'];
export const MAX_ESCENARIOS = 20;

/** Reglas de red del proyecto. Los segmentos son sus rangos: `from` y `to` son ids de rango. */
export interface ReglasRed { enabled: boolean; rules: Network['rules'] }

export const escenarioActivo = (p: Pick<Project, 'scenarios' | 'activeScenario'>): Scenario | null =>
  p.scenarios?.find((s) => s.id === p.activeScenario) ?? null;

/** La red que usa el motor, o null si el proyecto no la tiene activada (todo se ve con todo). */
export function redDe(red: ReglasRed | undefined, ranges: NetworkRange[]): Network | null {
  if (!red?.enabled) return null;
  return { enabled: true, segments: ranges.map(({ id, cidr }) => ({ id, cidr })), rules: red.rules };
}

type Partes = Pick<Project, 'assets' | 'findings' | 'edges' | 'ranges' | 'profile' | 'slaPolicy' | 'scenarios' | 'activeScenario' | 'network'>;

export function entradaDe(p: Partes, escenario: Scenario | null = escenarioActivo(p)): EngineInput {
  return {
    assets: p.assets, findings: p.findings, edges: p.edges, profile: p.profile ?? 'defecto', slaPolicy: p.slaPolicy ?? 'estandar',
    scenario: escenario, network: redDe(p.network, p.ranges),
  };
}

/* ───────── Comparación ───────── */

export interface ResumenEscenario {
  id: string;
  rutas: number;
  /** Solo se han contado las rutas más cortas. */
  soloCortas: boolean;
  objetivos: number;
  alcanzados: number;
  /** Probabilidad de la mejor ruta a cualquier objetivo. */
  probabilidad: number;
  /** Saltos mínimos hasta un objetivo. */
  saltos: number | null;
  /** Índice de exposición de lo que participa en sus rutas. */
  indice: number;
}

export function resumirEscenario(id: string, input: EngineInput): ResumenEscenario {
  const r = prioritize(input);
  const llega = r.graph.targets.filter((t) => t.hops !== null);
  return {
    id, rutas: r.graph.total, soloCortas: r.graph.countMode === 'mas_cortas', objetivos: r.graph.targets.length, alcanzados: llega.length,
    probabilidad: Math.max(0, ...llega.map((t) => t.probability)), saltos: llega.length ? Math.min(...llega.map((t) => t.hops!)) : null,
    indice: scenarioIndex(r.graph, input.findings, r.scored),
  };
}

/* ───────── Objetivos ───────── */

/** Marca como objetivos solo los activos dados: guarda el valor cuando no coincide con lo que da la criticidad. */
export function fijarObjetivos(assets: Asset[], ids: ReadonlySet<string>): Asset[] {
  return assets.map((a) => {
    const quiere = ids.has(a.id);
    if (isCrown(a) === quiere) return a;
    const { crown: _, ...base } = a;
    return isCrown(base) === quiere ? base : { ...base, crown: quiere };
  });
}

/* ───────── Red deducida de un escaneo ───────── */

export interface DeduccionRed { rules: Network['rules']; nuevas: number; expuestos: string[] }

/**
 * Un puerto abierto visto desde un segmento prueba que ese segmento llega al del equipo. `desde` es el id de un rango
 * o «internet»: en ese caso los equipos con puertos abiertos quedan expuestos y no hay regla que añadir.
 */
export function deducirRed(desde: string, alcanzados: Asset[], ranges: NetworkRange[], reglas: Network['rules']): DeduccionRed {
  if (desde === ESCENARIO_INTERNET) return { rules: reglas, nuevas: 0, expuestos: alcanzados.map((a) => a.id) };
  const segmento = segmentosDe(alcanzados, { segments: ranges });
  const hay = new Set(reglas.map((r) => `${r.from}>${r.to}`));
  const nuevas = [...new Set(segmento.values())].filter((s) => s !== desde && !hay.has(`${desde}>${s}`)).sort().map((to) => ({ from: desde, to }));
  return { rules: [...reglas, ...nuevas], nuevas: nuevas.length, expuestos: [] };
}

/* ───────── Reimportar sin perder el trabajo ───────── */

export interface DatosImportados { assets?: Asset[]; findings?: Finding[]; ranges?: NetworkRange[]; edges?: ManualEdge[]; scenarios?: Scenario[]; network?: ReglasRed }

/**
 * Incorpora lo que sacan Nmap y BloodHound. Lo que ya estaba conserva lo que decidió una persona (nombre, responsable,
 * criticidad, objetivo, estado, validación, aceptación y fechas) y toma del fichero lo que es un hecho del escaneo.
 * Un equipo con la misma IP es el mismo equipo, aunque se diera de alta a mano. Lo mitigado que se vuelve a ver, se reabre.
 */
export function incorporar(p: Project, d: DatosImportados, hoy: string): Project {
  const porId = new Map(p.assets.map((a) => [a.id, a]));
  const porIp = new Map<string, Asset>();
  for (const a of p.assets) if (a.ip && !a.ip.includes('/') && !porIp.has(a.ip)) porIp.set(a.ip, a);
  const equivale = new Map<string, string>();
  for (const a of d.assets ?? []) {
    const ya = porId.get(a.id) ?? porIp.get(a.ip);
    if (!ya) { porId.set(a.id, a); if (a.ip) porIp.set(a.ip, a); continue; }
    if (ya.id !== a.id) equivale.set(a.id, ya.id);
    porId.set(ya.id, { ...ya, ip: ya.ip || a.ip, owner: ya.owner || a.owner, internetExposed: ya.internetExposed || a.internetExposed, tags: [...new Set([...ya.tags, ...a.tags])].slice(0, 12) });
  }
  const id = (x: string) => equivale.get(x) ?? x;

  const hallazgos = new Map(p.findings.map((f) => [f.id, f]));
  for (const nuevo of d.findings ?? []) {
    const f: Finding = { ...nuevo, assetId: id(nuevo.assetId), ...(nuevo.edgeFrom ? { edgeFrom: id(nuevo.edgeFrom) } : {}), ...(nuevo.leadsTo ? { leadsTo: nuevo.leadsTo.map(id) } : {}) };
    const ya = hallazgos.get(f.id);
    if (!ya) { hallazgos.set(f.id, f); continue; }
    const fusion: Finding = { ...ya, title: f.title, description: f.description, assetId: f.assetId, edgeFrom: f.edgeFrom, leadsTo: f.leadsTo, technique: f.technique ?? ya.technique };
    hallazgos.set(f.id, ya.status === 'mitigado' ? withStatus(fusion, 'abierto', hoy) : fusion);
  }

  const rangos = [...p.ranges];
  for (const r of d.ranges ?? []) if (!rangos.some((x) => x.id === r.id || x.cidr === r.cidr)) rangos.push(r);
  const aristas = new Map(p.edges.map((e) => [e.id, e]));
  for (const e of d.edges ?? []) aristas.set(e.id, { ...e, from: id(e.from), to: id(e.to) });
  const escenarios = new Map((p.scenarios ?? []).map((s) => [s.id, s]));
  for (const s of d.scenarios ?? []) {
    const ya = escenarios.get(s.id);
    escenarios.set(s.id, { ...s, name: ya?.name ?? s.name, assets: [...new Set([...(ya?.assets ?? []), ...s.assets.map(id)])] });
  }
  return {
    ...p, assets: [...porId.values()], findings: [...hallazgos.values()], ranges: rangos, edges: [...aristas.values()],
    ...(escenarios.size ? { scenarios: [...escenarios.values()].slice(0, MAX_ESCENARIOS) } : {}),
    ...(d.network ? { network: d.network } : {}),
  };
}

/** Quita del proyecto lo que apuntaba a un activo borrado. */
export const sinActivo = (p: Project, id: string): Project => ({
  ...p, assets: p.assets.filter((a) => a.id !== id), edges: p.edges.filter((e) => e.from !== id && e.to !== id),
  ...(p.kairos ? { kairos: { ...p.kairos, functions: p.kairos.functions.map((f) => ({ ...f, assets: f.assets.filter((x) => x !== id) })).filter((f) => f.assets.length) } } : {}),
  ...(p.scenarios ? { scenarios: p.scenarios.map((s) => (s.assets.includes(id) ? { ...s, assets: s.assets.filter((x) => x !== id) } : s)) } : {}),
});
