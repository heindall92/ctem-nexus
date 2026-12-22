import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { proyectoPorSellar } from '../lib/serializar';
import { derivar, descifrar, type Llave } from './cripto';
import { CEROS, comprobarHuella, manifiesto, parseExportacion, sha256 } from './integridad';
import { parseProject, type Project } from './io';
import { atender, type Sellado } from './tareas';

const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: BufferSource) => new TextDecoder().decode(b);
const p = (n: number): Project => ({
  format: 'ctem-nexus', version: 1, name: 'Ñandú S.A.', demo: false, ranges: [], edges: [],
  assets: [{ id: 'A', name: 'Portal', type: 'servidor', ip: '', owner: '', criticality: 3, internetExposed: false, tags: [] }],
  findings: Array.from({ length: n }, (_, i) => ({ id: `H${i}`, title: `Fallo ${i} é`, kind: 'cve', cve: null, cvss: 5, epss: null, kev: false, exploitPublic: false, assetId: 'A', status: 'abierto', remediation: '' })),
});

const sellado = async (x: Project, llave: Llave | null = null) => (await atender({ id: 1, tipo: 'sellar', archivo: await proyectoPorSellar(x), firmar: true, llave })) as Sellado;
const proyectoSellado = async (x: Project) => new Uint8Array((await sellado(x)).datos);

describe('huella del proyecto exportado', () => {
  it.each([3, 2500])('la huella que se apunta es la del fichero que se descarga, en claro y cifrado (%i hallazgos)', async (n) => {
    const claro = await sellado(p(n));
    expect(claro.sha256).toBe(createHash('sha256').update(new Uint8Array(claro.datos)).digest('hex'));
    const cifrado = await sellado(p(n), await derivar('una frase larga de prueba', undefined, 1000));
    expect(cifrado.sha256).toBe(createHash('sha256').update(new Uint8Array(cifrado.datos)).digest('hex'));
    const abierto = await descifrar('una frase larga de prueba', new Uint8Array(cifrado.datos));
    expect(new Uint8Array(abierto.claro)).toEqual(new Uint8Array(claro.datos));
  });

  it.each([3, 2500])('se comprueba y se puede recalcular a mano (%i hallazgos)', async (n) => {
    const bytes = await proyectoSellado(p(n));
    expect(await comprobarHuella(bytes)).toBe('correcta');
    const texto = dec(bytes);
    const { integridad } = JSON.parse(texto) as { integridad: { huella: string } };
    // La receta del documento: el fichero con la huella a ceros.
    expect(createHash('sha256').update(texto.replace(integridad.huella, CEROS)).digest('hex')).toBe(integridad.huella);
    expect(parseProject(texto)!.findings).toHaveLength(n);
  });

  it('detecta un cambio en cualquier sitio, también en la propia huella', async () => {
    const texto = dec(await proyectoSellado(p(3)));
    expect(await comprobarHuella(enc(texto.replace('"status": "abierto"', '"status": "mitigado"')))).toBe('alterada');
    expect(await comprobarHuella(enc(texto.replace('Ñandú', 'Nandú')))).toBe('alterada');
    expect(await comprobarHuella(enc(texto.replace(/"huella": "../, '"huella": "zz')))).toBe('alterada');
    expect(await comprobarHuella(enc(JSON.stringify(JSON.parse(texto))))).toBe('alterada');
  });

  it('un proyecto de una versión anterior no tiene huella, y no se toma por alterado', async () => {
    expect(await comprobarHuella(enc(JSON.stringify(p(1), null, 2)))).toBe('sin-huella');
    // El contenido no puede hacerse pasar por la huella.
    expect(await comprobarHuella(enc(JSON.stringify({ ...p(1), name: '"integridad":{"alg":"SHA-256"' })))).toBe('sin-huella');
  });
});

describe('registro de exportaciones', () => {
  it('el manifiesto sigue el formato de sha256sum y se queda con la última versión de cada fichero', async () => {
    const h = await sha256(enc('abc'));
    expect(h).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const x = { at: '2026-12-22T10:00:00.000Z', fichero: 'informe.md', sha256: h, bytes: 3 };
    expect(manifiesto([x, { ...x, sha256: CEROS }, { ...x, fichero: 'b.csv' }])).toBe(`${h}  informe.md\n${h}  b.csv\n`);
  });
  it('al importar se sanea: nada de rutas ni saltos de línea en el nombre', () => {
    const x = { at: '2026-12-22T10:00:00.000Z', fichero: '../../etc/pas\nswd', sha256: CEROS, bytes: -5 };
    expect(parseExportacion(x)).toEqual({ ...x, fichero: '....etcpasswd', bytes: 0 });
    expect(parseExportacion({ ...x, sha256: 'no' })).toBeNull();
    expect(parseExportacion({ ...x, at: 'ayer' })).toBeNull();
  });
});
