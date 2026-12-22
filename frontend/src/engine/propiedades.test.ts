/* Pruebas de propiedades de los importadores: entradas generadas (no solo los ejemplos hostiles escritos a mano).
 * Lo que se exige a todos: ante cualquier fichero, o devuelven datos dentro de sus límites o lanzan un Error con un
 * mensaje para quien importa. Un TypeError o un RangeError es un fallo del importador, no del fichero. */
import { entradaDe } from './escenarios';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseBloodHoundJson } from './bloodhound';
import { prioritize } from './engine';
import { parseEpss, parseKev } from './intel';
import { importFindings, parseCsv, parseProject, toCsv } from './io';
import { parseNmapXml } from './nmap';
import { parseScan } from './scanners';
import { parseXml } from './xml';

const VECES = { numRuns: Number(process.env.PROPIEDADES ?? 300) };
const muestra = (f: string) => readFileSync(resolve(__dirname, '../../../shared/samples', f), 'utf8');

/** Ejecuta un importador y distingue «fichero rechazado» de «importador roto». */
function rechazaBien<T>(fn: () => T): T | null {
  try { return fn(); } catch (e) {
    if (!(e instanceof Error) || e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError) throw e;
    expect(e.message.length).toBeGreaterThan(0);
    return null;
  }
}

const raro = fc.oneof(fc.string({ unit: 'binary', maxLength: 40 }), fc.constantFrom('', '__proto__', 'constructor', '=1+1', '<script>', '&amp;', '&#x0;', ']]>', '10.0.0.1', 'CVE-2024-1234', '1e999', '-1', 'NaN', '\u202e', '\ud800'));
const valor: fc.Arbitrary<unknown> = fc.letrec((tie) => ({
  v: fc.oneof({ maxDepth: 3 }, raro, fc.double(), fc.integer(), fc.boolean(), fc.constant(null), fc.array(tie('v'), { maxLength: 4 }), fc.dictionary(raro, tie('v'), { maxKeys: 4 })),
})).v;

/** Rompe un texto de verdad: borra, repite, cambia o corta trozos. */
const roturas = fc.array(fc.record({ en: fc.double({ min: 0, max: 1, noNaN: true }), largo: fc.nat(60), que: fc.constantFrom('borrar', 'repetir', 'meter', 'cortar'), texto: raro }), { minLength: 1, maxLength: 5 });
const romper = (t: string, rs: Array<{ en: number; largo: number; que: string; texto: string }>) => rs.reduce((s, r) => {
  const i = Math.floor(r.en * s.length);
  if (r.que === 'borrar') return s.slice(0, i) + s.slice(i + r.largo);
  if (r.que === 'repetir') return s.slice(0, i + r.largo) + s.slice(i);
  if (r.que === 'meter') return s.slice(0, i) + r.texto + s.slice(i);
  return s.slice(0, i);
}, t);

/** Sustituye valores sueltos de un JSON válido por otros de cualquier tipo: el fichero se lee, pero no trae lo esperado. */
function trastocar(v: unknown, cambios: unknown[], cada: number, n = { i: 0 }): unknown {
  if (n.i++ % cada === cada - 1 && cambios.length) return cambios[n.i % cambios.length];
  if (Array.isArray(v)) return v.map((x) => trastocar(x, cambios, cada, n));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trastocar(x, cambios, cada, n)]));
  return v;
}

function escaneoValido(r: ReturnType<typeof parseScan> | null) {
  for (const x of r?.items ?? []) {
    expect(typeof x.title).toBe('string');
    if (x.cvss !== null && x.cvss !== undefined) { expect(x.cvss).toBeGreaterThanOrEqual(0); expect(x.cvss).toBeLessThanOrEqual(10); }
  }
}

const ESCANERES = ['nessus-ejemplo.nessus', 'openvas-ejemplo.xml', 'nuclei-ejemplo.jsonl', 'trivy-ejemplo.json', 'sarif-ejemplo.sarif', 'zap-ejemplo.json', 'burp-ejemplo.xml', 'pingcastle-ejemplo.xml', 'certipy-ejemplo.json'];

describe('escáneres con ficheros rotos (XML, JSON y JSONL)', () => {
  it.each(ESCANERES)('%s cortado, repetido o con basura', async (f) => {
    const t = muestra(f);
    await fc.assert(fc.property(roturas, (rs) => escaneoValido(rechazaBien(() => parseScan(romper(t, rs), f)))), VECES);
  });
  it.each(ESCANERES.filter((f) => /json|sarif/.test(f)))('%s bien formado pero con tipos inesperados', async (f) => {
    const t = muestra(f);
    const lineas = f.endsWith('jsonl') ? t.trim().split('\n').map((l) => JSON.parse(l)) : null;
    await fc.assert(fc.property(fc.array(valor, { minLength: 1, maxLength: 4 }), fc.integer({ min: 2, max: 60 }), (cs, cada) => {
      const roto = lineas ? lineas.map((l) => JSON.stringify(trastocar(l, cs, cada))).join('\n') : JSON.stringify(trastocar(JSON.parse(t), cs, cada));
      escaneoValido(rechazaBien(() => parseScan(roto, f)));
    }), VECES);
  });
  it('cualquier texto, con cualquier nombre de fichero', async () => {
    await fc.assert(fc.property(fc.oneof(raro, valor.map((v) => JSON.stringify(v) ?? '')), fc.constantFrom(...ESCANERES), (t, f) => escaneoValido(rechazaBien(() => parseScan(t, f)))), VECES);
  });
});

describe('Nmap, BloodHound, KEV y EPSS', () => {
  const casos: Array<[string, (t: string) => unknown]> = [['nmap-ejemplo.xml', parseNmapXml], ['bloodhound-ejemplo.json', parseBloodHoundJson], ['kev-ejemplo.json', parseKev], ['epss-ejemplo.csv', parseEpss]];
  it.each(casos)('%s roto', async (f, fn) => { const t = muestra(f); await fc.assert(fc.property(roturas, (rs) => { rechazaBien(() => fn(romper(t, rs))); }), VECES); });
  it.each(casos.filter(([f]) => f.endsWith('.json')))('%s con tipos inesperados', async (f, fn) => {
    const j = JSON.parse(muestra(f)) as unknown;
    await fc.assert(fc.property(fc.array(valor, { minLength: 1, maxLength: 4 }), fc.integer({ min: 2, max: 60 }), (cs, cada) => { rechazaBien(() => fn(JSON.stringify(trastocar(j, cs, cada)))); }), VECES);
  });
});

describe('XML', () => {
  it('lo que se escribe escapado se lee igual, sin interpretar nada', async () => {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const texto = fc.string({ unit: 'grapheme', maxLength: 60 }).filter((s) => !/[\u0000-\u001f\ufffe\uffff]/.test(s));
    await fc.assert(fc.property(texto, texto, (a, b) => {
      const n = parseXml(`<r><x k="${esc(a)}">${esc(b)}</x></r>`);
      expect(JSON.stringify(n)).toContain(JSON.stringify(a).slice(1, -1));
    }), VECES);
  });
});

describe('proyecto y CSV', () => {
  const proyecto = JSON.parse(muestra('../golden-demo.json')) as { input: object };
  const base = { format: 'ctem-nexus', version: 1, name: 'x', demo: false, ranges: [{ id: 'r', cidr: '10.0.0.0/8', label: '', inScope: true }], edges: [], ...proyecto.input };

  it('importar es estable: lo importado, exportado y vuelto a importar no cambia', async () => {
    await fc.assert(fc.property(fc.array(valor, { minLength: 1, maxLength: 5 }), fc.integer({ min: 2, max: 80 }), (cs, cada) => {
      const p = parseProject(JSON.stringify({ ...(trastocar(base, cs, cada) as object), format: 'ctem-nexus' }));
      if (!p) return;
      expect(parseProject(JSON.stringify(p))).toEqual(p);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      // Y el motor siempre puede con ello.
      for (const s of prioritize(entradaDe(p)).scored) { expect(s.score).toBeGreaterThanOrEqual(0); expect(s.score).toBeLessThanOrEqual(100); }
    }), VECES);
  });

  it('CSV: ida y vuelta sin perder celdas ni dejar pasar una fórmula', async () => {
    const celda = fc.string({ unit: 'grapheme', maxLength: 30 }).filter((s) => !/\r/.test(s));
    await fc.assert(fc.property(fc.array(fc.array(celda, { minLength: 3, maxLength: 3 }), { minLength: 1, maxLength: 6 }), (filas) => {
      const conCabecera = [['a', 'b', 'c'], ...filas.map((f) => ['x', ...f.slice(1)])];
      const leidas = parseCsv(toCsv(conCabecera));
      expect(leidas).toHaveLength(conCabecera.length);
      leidas.forEach((f, i) => f.forEach((c, j) => {
        expect(c.replace(/^'/, '').trim()).toBe(conCabecera[i][j].replace(/^'/, '').trim());
        expect(c).not.toMatch(/^[=+\-@\t]/);
      }));
    }), VECES);
  });

  it('hallazgos en CSV o JSON: nunca rompe y respeta los límites', async () => {
    await fc.assert(fc.property(fc.oneof(raro, valor.map((v) => JSON.stringify(v) ?? ''), fc.array(fc.array(raro, { maxLength: 8 }), { maxLength: 6 }).map((f) => toCsv([['id', 'title', 'cve', 'cvss', 'epss', 'kev', 'assetId', 'status'], ...f]))), (t) => {
      const r = rechazaBien(() => importFindings(t, []));
      for (const f of r?.findings ?? []) { expect(f.cvss).toBeGreaterThanOrEqual(0); expect(f.cvss).toBeLessThanOrEqual(10); if (f.epss !== null) { expect(f.epss).toBeGreaterThanOrEqual(0); expect(f.epss).toBeLessThanOrEqual(1); } }
    }), VECES);
  });
});
