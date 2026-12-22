/* Copia para compartir (sin DOM): el mismo proyecto con equipos, IP, dominios y responsables cambiados por seudónimos.
 *
 * - El mapa (original → seudónimo) se queda en el proyecto de quien exporta y nunca viaja en la copia. Se reutiliza:
 *   SRV-001 es el mismo equipo en la copia de hoy y en la del mes que viene, y permite traducir la respuesta.
 * - Los textos que escribe una persona (motivos, pruebas, evidencias) pueden decir cualquier cosa y se retiran salvo
 *   que se pida lo contrario. En los demás se sustituye todo lo conocido y, después, lo que tenga forma de IP,
 *   correo, URL, ruta de red o equipo de un dominio interno.
 * - Seudonimizar no es anonimizar: el grafo, los CVE y las fechas siguen siendo los de la red real. */
import type { AssetType, Finding } from './types';
import type { Project } from './io';

/** Pares [original, seudónimo], en orden de creación. */
export type MapaSeudonimos = Array<[string, string]>;
export const MAX_SEUDONIMOS = 100_000;
export const RETIRADO = '[texto retirado]';

const PREFIJO: Record<AssetType, string> = {
  servidor: 'SRV', estacion: 'PC', aplicacion_web: 'WEB', base_datos: 'BD', controlador_dominio: 'CD', pki: 'PKI', perimetro: 'PER', nube: 'NUBE', identidad: 'ID', grupo: 'GRP', cuenta_servicio: 'SVC', plantilla: 'TPL',
};
const SEUDONIMO = /^(?:(?:SRV|PC|WEB|BD|CD|PKI|PER|NUBE|ID|GRP|SVC|TPL|ESC|FUNCION|RESP|RED|EQUIPO|PROYECTO|USUARIO)-\d{2,6}|dominio-\d{2,6}\.example|correo-\d{2,6}@dominio\.example|198\.(?:18|19)\.\d{1,3}\.\d{1,3}(?:\/\d{1,2})?|24\d\.\d{1,3}\.\d{1,3}\.\d{1,3}(?:\/\d{1,2})?|2001:db8:[0-9a-f:]+(?:\/\d{1,3})?)$/;

const IPV4 = /(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d]|\.\d)/g;
const IPV6 = /(?<![\w:.])(?=[0-9a-f:]*:[0-9a-f]*:)(?:[0-9a-f]{1,4})?(?::{1,2}[0-9a-f]{1,4}){2,7}(?:::)?(?![\w:])/gi;
const CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const URL_HOST = /\b([a-z][a-z0-9+.-]{1,12}:\/\/)([^\s/:?#"'<>()[\]]+)/gi;
const UNC = /\\\\([\w.-]+)/g;
const CUENTA_NT = /(?<![\\\w.-])([A-Z][A-Z0-9-]{1,14})\\([\w.$-]+)/g;
/** Sufijos que solo existen dentro de una organización. */
const INTERNO = /\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:local|lan|corp|intra|intranet|internal|interno|interna|home|priv|private|ad|red)\b/gi;
/** Referencias públicas: no dicen nada de la red y conviene que sigan funcionando. */
const PUBLICOS = /(?:^|\.)(?:nist\.gov|cisa\.gov|first\.org|mitre\.org|cve\.org|github\.com|microsoft\.com|owasp\.org|debian\.org|ubuntu\.com|redhat\.com|apache\.org|cisco\.com|citrix\.com|vmware\.com|oracle\.com|tenable\.com|exploit-db\.com|w3\.org)$/i;

const ALNUM = /[\p{L}\p{N}]/u;
const clave = (s: string) => s.toLowerCase();

export class Seudonimizador {
  private readonly deReal = new Map<string, string>();
  private readonly usados = new Set<string>();
  private readonly contadores = new Map<string, number>();
  private readonly redes = new Map<string, { n: number; hosts: number }>();
  /** Primera palabra → términos que empiezan por ella, del más largo al más corto. */
  private readonly indice = new Map<string, Array<{ termino: string; por: string; exacto: boolean }>>();
  readonly mapa: MapaSeudonimos = [];

  constructor(previo: MapaSeudonimos = []) {
    for (const [real, seud] of previo) {
      if (this.deReal.has(clave(real)) || this.usados.has(seud)) continue;
      this.anotar(real, seud);
      const m = /^([A-Z]+|dominio|correo)-(\d+)/.exec(seud);
      if (m) this.contadores.set(m[1], Math.max(this.contadores.get(m[1]) ?? 0, Number(m[2])));
      const real24 = /^(\d+\.\d+\.\d+)\.\d+$/.exec(real), seud24 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(seud);
      if (seud24) {
        const n = Seudonimizador.numeroDeRed(seud24.slice(1, 4).map(Number));
        this.contadores.set('red4', Math.max(this.contadores.get('red4') ?? 0, n + 1));
        if (real24) { const r = this.redes.get(real24[1]); this.redes.set(real24[1], { n, hosts: Math.max(r?.hosts ?? 0, Number(seud24[4])) }); }
      }
      const v6 = /^2001:db8::([0-9a-f]+)$/.exec(seud);
      if (v6) this.contadores.set('ip6', Math.max(this.contadores.get('ip6') ?? 0, parseInt(v6[1], 16)));
    }
  }

  private anotar(real: string, seud: string) {
    this.deReal.set(clave(real), seud);
    this.usados.add(seud);
    this.mapa.push([real, seud]);
  }

  private siguiente(tipo: string): number {
    const n = (this.contadores.get(tipo) ?? 0) + 1;
    this.contadores.set(tipo, n);
    return n;
  }

  /** 512 redes /24 en 198.18.0.0/15 (reservado para pruebas, RFC 2544) y, si no bastan, 240.0.0.0/4 (sin uso). */
  private static red(n: number): string {
    if (n < 512) return `198.${18 + (n >> 8)}.${n & 255}`;
    const m = n - 512;
    return `${240 + ((m >> 16) & 7)}.${(m >> 8) & 255}.${m & 255}`;
  }
  private static numeroDeRed([a, b, c]: number[]): number {
    return a === 198 ? ((b - 18) << 8) + c : 512 + ((a - 240) << 16) + (b << 8) + c;
  }

  private red24(prefijo: string): { n: number; hosts: number } {
    let r = this.redes.get(prefijo);
    if (!r) {
      const n = this.contadores.get('red4') ?? 0;
      this.contadores.set('red4', n + 1);
      r = { n, hosts: 0 };
      this.redes.set(prefijo, r);
    }
    return r;
  }

  /** IP o CIDR. Dos equipos de la misma /24 siguen estando juntos; el último número no se conserva. */
  ip(real: string): string {
    const s = real.trim();
    if (!s) return '';
    const ya = this.deReal.get(clave(s));
    if (ya) return ya;
    const [dir, pre] = s.split('/');
    let seud: string;
    if (dir.includes(':')) {
      seud = `2001:db8::${this.siguiente('ip6').toString(16)}${pre ? `/${pre}` : ''}`;
    } else {
      const m = /^(\d+\.\d+\.\d+)\.(\d+)$/.exec(dir);
      if (!m) return this.termino('EQUIPO', s);
      const r = this.red24(m[1]);
      if (pre !== undefined && Number(pre) < 32) {
        // Se conserva el tamaño de la red (dice cuánto abarca el alcance), no su dirección.
        seud = `${Seudonimizador.red(r.n)}.0/${Number(pre)}`;
        if (this.usados.has(seud)) { this.contadores.set('red4', (this.contadores.get('red4') ?? 0) + 1); seud = `${Seudonimizador.red(this.contadores.get('red4')! - 1)}.0/${Number(pre)}`; }
      } else {
        r.hosts = r.hosts >= 254 ? 254 : r.hosts + 1;
        seud = `${Seudonimizador.red(r.n)}.${r.hosts}${pre ? '/32' : ''}`;
      }
    }
    this.anotar(s, seud);
    return seud;
  }

  /** Seudónimo estable para un nombre (PREFIJO-001). */
  termino(prefijo: string, real: string): string {
    const s = real.trim();
    if (!s) return '';
    const ya = this.deReal.get(clave(s));
    if (ya) return ya;
    const n = String(this.siguiente(prefijo)).padStart(prefijo === 'RESP' || prefijo === 'RED' || prefijo === 'PROYECTO' ? 2 : 3, '0');
    const seud = prefijo === 'dominio' ? `dominio-${n}.example` : prefijo === 'correo' ? `correo-${n}@dominio.example` : `${prefijo}-${n}`;
    this.anotar(s, seud);
    return seud;
  }

  /** Apunta un término para buscarlo dentro de los textos. `exacto` distingue mayúsculas (palabras corrientes). */
  buscar(termino: string, por: string, exacto = false) {
    const t = termino.trim();
    const primera = /[\p{L}\p{N}]+(?:[._-]+[\p{L}\p{N}]+)*/u.exec(t);
    if (!primera || t.length < 2) return;
    // Se indexa desde su primera letra o cifra; lo que haya delante («(», «\\») no cuenta.
    const util = t.slice(primera.index);
    const k = clave(primera[0]);
    const l = this.indice.get(k) ?? [];
    if (l.some((x) => clave(x.termino) === clave(util))) return;
    l.push({ termino: util, por, exacto });
    l.sort((a, b) => b.termino.length - a.termino.length);
    this.indice.set(k, l);
  }

  /** Sustituye los términos conocidos. Recorre el texto una vez, sin una expresión con miles de alternativas. */
  private conocidos(s: string): string {
    if (!this.indice.size) return s;
    let out = '', copiado = 0;
    const re = /[\p{L}\p{N}]+(?:[._-]+[\p{L}\p{N}]+)*/gu;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      // Dentro de «APP01.corp.local-backup» se prueban todos los tramos, del más largo al más corto desde cada inicio.
      const tramos = [...m[0].matchAll(/[\p{L}\p{N}]+/gu)].slice(0, 40).map((x) => [m!.index + x.index, m!.index + x.index + x[0].length]);
      let hecho = false;
      for (let i = 0; i < tramos.length && !hecho; i++) {
        for (let j = tramos.length - 1; j >= i && !hecho; j--) {
          const ini = tramos[i][0];
          for (const c of this.indice.get(clave(s.slice(ini, tramos[j][1]))) ?? []) {
            const trozo = s.slice(ini, ini + c.termino.length);
            if (c.exacto ? trozo !== c.termino : clave(trozo) !== clave(c.termino)) continue;
            const sig = s[ini + c.termino.length];
            if (sig && ALNUM.test(sig) && ALNUM.test(c.termino[c.termino.length - 1])) continue;
            out += s.slice(copiado, ini) + c.por;
            copiado = ini + c.termino.length;
            re.lastIndex = copiado;
            hecho = true;
            break;
          }
        }
      }
    }
    return out + s.slice(copiado);
  }

  texto(s: string): string {
    if (!s) return s;
    const propio = (x: string) => SEUDONIMO.test(x);
    return this.conocidos(s
      .replace(CORREO, (x) => (propio(x) ? x : this.termino('correo', x)))
      .replace(URL_HOST, (x, esq: string, host: string) => {
        const h = host.split('@').pop()!;   // usuario:clave@equipo
        if (PUBLICOS.test(h)) return x;
        return esq + this.equipo(h);
      })
      .replace(UNC, (_x, h: string) => `\\\\${this.equipo(h)}`)
      .replace(IPV4, (x) => (propio(x) ? x : this.ip(x)))
      .replace(IPV6, (x) => (propio(x) || !/[0-9a-f]/i.test(x) || /^\d{1,2}(:\d{2}){1,2}$/.test(x) ? x : this.ip(x)))
      .replace(CUENTA_NT, (x, d: string, u: string) => (/^(?:HKLM|HKCU|HKEY|BUILTIN)/.test(d) ? x : `${this.termino('dominio', d)}\\${this.termino('USUARIO', u)}`))
      .replace(INTERNO, (x) => this.equipo(x)));
  }

  private equipo(h: string): string {
    if (SEUDONIMO.test(h)) return h;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return this.ip(h);
    const exacto = this.indice.get(clave(h))?.find((x) => clave(x.termino) === clave(h));
    // «dc01.corp.local» es el activo «DC01»: mismo seudónimo.
    const corto = h.includes('.') ? this.indice.get(clave(h.split('.')[0]))?.find((x) => clave(x.termino) === clave(h.split('.')[0])) : undefined;
    return exacto?.por ?? this.deReal.get(clave(h)) ?? corto?.por ?? this.termino('EQUIPO', h);
  }

  /** Un activo: su nombre, el nombre corto, su dominio y los códigos de equipo que lleve dentro («… DC01»). */
  activo(nombre: string, tipo: AssetType): string {
    const seud = this.termino(PREFIJO[tipo] ?? 'EQUIPO', nombre);
    this.buscar(nombre, seud);
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(nombre) && /[a-z]/i.test(nombre)) {
      const [corto, ...resto] = nombre.split('.');
      if (corto.length >= 3) this.buscar(corto, seud);
      if (resto.length >= 2 || (resto.length === 1 && INTERNO.test(nombre))) {
        const d = resto.join('.');
        const sd = this.termino('dominio', d);
        this.buscar(d, sd);
        if (resto[0].length >= 3) this.buscar(resto[0], sd, resto[0].length < 5);
      }
      INTERNO.lastIndex = 0;
    }
    for (const t of nombre.match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) ?? []) {
      if (t.length >= 3 && t !== nombre && /\d/.test(t) && /[A-Za-z]/.test(t)) this.buscar(t, seud);
    }
    return seud;
  }
}

export interface OpcionesCopia { /** Conserva (sustituyendo lo conocido) motivos, pruebas y evidencias. */ conservarTextos?: boolean }
export interface Copia { project: Project; mapa: MapaSeudonimos }

const pausa = () => new Promise<void>((r) => setTimeout(r, 0));

/** Copia seudonimizada del proyecto y el mapa actualizado. Cede el hilo cada 500 hallazgos. */
export async function seudonimizar(p: Project, o: OpcionesCopia = {}): Promise<Copia> {
  const z = new Seudonimizador(p.seudonimos);
  const ids = new Map<string, string>();
  p.assets.forEach((a, i) => ids.set(a.id, `A-${String(i + 1).padStart(3, '0')}`));
  const idDe = (id: string) => ids.get(id) ?? 'A-000';

  // Primero se aprende todo lo que hay que buscar; después se tocan los textos.
  const nombres = p.assets.map((a) => z.activo(a.name, a.type));
  const duenos = new Map<string, string>();
  const persona = (s: string) => {
    if (!s.trim()) return '';
    let r = duenos.get(s);
    if (!r) { r = z.termino('RESP', s); z.buscar(s, r, true); duenos.set(s, r); }
    return r;
  };
  p.assets.forEach((a) => persona(a.owner));
  for (const f of p.findings) { if (f.exception?.owner) persona(f.exception.owner); if (f.validation?.by) persona(f.validation.by); }
  const nombreProyecto = z.termino('PROYECTO', p.name);
  z.buscar(p.name, nombreProyecto);
  // El id de un activo importado lleva su IP o su nombre («nmap_10_0_0_5»).
  for (const [real, seud] of ids) if (real.length >= 4) z.buscar(real, seud, true);

  const libre = (s: string) => (s ? (o.conservarTextos ? z.texto(s) : RETIRADO) : s);
  const assets = p.assets.map((a, i) => ({ ...a, id: idDe(a.id), name: nombres[i], ip: z.ip(a.ip), owner: persona(a.owner), tags: a.tags.map((t) => z.texto(t)) }));
  const ranges = p.ranges.map((r, i) => ({ id: `r${i + 1}`, cidr: z.ip(r.cidr), label: z.termino('RED', r.label || r.cidr), inScope: r.inScope }));
  const rango = new Map(p.ranges.map((r, i) => [r.id, `r${i + 1}`]));
  const idsH = new Map<string, string>();
  const findings: Finding[] = [];
  for (let i = 0; i < p.findings.length; i++) {
    const f = p.findings[i];
    const id = `H-${String(i + 1).padStart(3, '0')}`;
    idsH.set(f.id, id);
    findings.push({
      ...f, id, assetId: idDe(f.assetId), title: z.texto(f.title),
      ...(f.description ? { description: z.texto(f.description) } : {}),
      ...(f.technique ? { technique: z.texto(f.technique) } : {}),
      ...(f.evidence ? { evidence: libre(f.evidence) } : {}),
      ...(f.edgeFrom ? { edgeFrom: idDe(f.edgeFrom) } : {}),
      ...(f.leadsTo ? { leadsTo: f.leadsTo.map(idDe) } : {}),
      ...(f.exception ? { exception: { ...f.exception, owner: persona(f.exception.owner), reason: libre(f.exception.reason), compensating: libre(f.exception.compensating) } } : {}),
      ...(f.validation ? { validation: { ...f.validation, by: persona(f.validation.by), proof: libre(f.validation.proof) } } : {}),
      ...(f.retest?.by ? { retest: { ...f.retest, by: z.texto(f.retest.by) } } : {}),
    });
    if (i % 500 === 499) await pausa();
  }
  const project: Project = {
    format: 'ctem-nexus', version: 1, name: nombreProyecto, demo: p.demo, assets, ranges, findings,
    edges: p.edges.map((e, i) => ({ id: `e${i + 1}`, from: idDe(e.from), to: idDe(e.to), technique: z.texto(e.technique), ...(e.certain ? { certain: true } : {}) })),
    ...(p.scenarios ? { scenarios: p.scenarios.map((s, i) => ({ id: `esc${i + 1}`, name: z.termino('ESC', s.name), kind: s.kind, assets: s.assets.map(idDe) })) } : {}),
    ...(p.scenarios?.some((s) => s.id === p.activeScenario) ? { activeScenario: `esc${p.scenarios.findIndex((s) => s.id === p.activeScenario) + 1}` } : {}),
    ...(p.kairos ? { kairos: { at: p.kairos.at, functions: p.kairos.functions.map((f, i) => ({ id: `f${i + 1}`, name: z.termino('FUNCION', f.name), level: f.level, assets: f.assets.map(idDe) })) } } : {}),
    ...(p.network ? { network: { enabled: p.network.enabled, rules: p.network.rules.filter((r) => rango.has(r.from) && rango.has(r.to)).map((r) => ({ from: rango.get(r.from)!, to: rango.get(r.to)! })) } } : {}),
    progress: Object.fromEntries(Object.entries(p.progress ?? {}).filter(([k]) => idsH.has(k)).map(([k, v]) => [idsH.get(k)!, v])),
    // Fuera a propósito: el mapa, el registro de exportaciones y el de intercambios (llevan nombres de ficheros).
    ...(p.profile ? { profile: p.profile } : {}),
    ...(p.slaPolicy ? { slaPolicy: p.slaPolicy } : {}),
    ...(p.intel ? { intel: p.intel } : {}),
    ...(p.imports ? { imports: p.imports.map((x, i) => ({ ...x, file: `fichero-${i + 1}` })) } : {}),
    ...(p.snapshots ? { snapshots: p.snapshots.map(({ scenario, ...x }) => ({ ...x, label: '', ...(scenario ? { scenario: z.termino('ESC', scenario) } : {}) })) } : {}),
    ...(p.ens ? { ens: { ...p.ens, project: '' } } : {}),
    ...(p.rosetta ? { rosetta: { ...p.rosetta, proyecto: '' } } : {}),
  };
  return { project, mapa: z.mapa };
}

/** Deshace los seudónimos en un texto (la respuesta de quien recibió la copia). */
export function restaurar(texto: string, mapa: MapaSeudonimos): { texto: string; cambios: number } {
  const real = new Map(mapa.map(([r, s]) => [clave(s), r]));
  let cambios = 0;
  // Un seudónimo entero: ni «SRV-0011» ni «198.18.0.10» cuentan como «SRV-001» o «198.18.0.1».
  const out = texto.replace(/(?<![\w.-])(?:correo-\d+@dominio\.example|dominio-\d+\.example|[A-Z]{2,8}-\d{2,6}|2001:db8::[0-9a-f]+(?:\/\d{1,3})?|\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?)(?![\w-])/gi, (x) => {
    const r = real.get(clave(x));
    if (r === undefined) return x;
    cambios++;
    return r;
  });
  return { texto: out, cambios };
}

export function parseMapa(v: unknown): MapaSeudonimos {
  if (!Array.isArray(v)) return [];
  const out: MapaSeudonimos = [];
  for (const x of v.slice(0, MAX_SEUDONIMOS)) {
    if (Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string' && x[0] && SEUDONIMO.test(x[1])) out.push([x[0].slice(0, 200), x[1]]);
  }
  return out;
}
