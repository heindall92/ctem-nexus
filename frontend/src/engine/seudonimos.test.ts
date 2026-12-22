import { entradaDe } from './escenarios';
import { describe, expect, it } from 'vitest';
import { demoProject } from '../store/store';
import { prioritize } from './engine';
import { parseProject, reportMarkdown, type Project } from './io';
import { parseMapa, restaurar, RETIRADO, Seudonimizador, seudonimizar } from './seudonimos';

const base = (): Project => ({
  format: 'ctem-nexus', version: 1, name: 'Industrias Meridiano', demo: false, edges: [{ id: 'e1', from: 'nmap_10_0_0_5', to: 'A-2', technique: 'RDP a DC01' }],
  ranges: [{ id: 'r1', cidr: '10.0.0.0/22', label: 'Red de planta Getafe', inScope: true }],
  assets: [
    { id: 'nmap_10_0_0_5', name: 'erp01.meridiano.local', type: 'servidor', ip: '10.0.0.5', owner: 'Lucía Prado', criticality: 5, internetExposed: false, tags: ['meridiano.local'] },
    { id: 'A-2', name: 'DC01', type: 'controlador_dominio', ip: '10.0.0.9', owner: 'Sistemas', criticality: 5, internetExposed: false, tags: [] },
  ],
  findings: [
    { id: 'H-7', title: 'SMB sin firma en ERP01 (10.0.0.5)', kind: 'cve', cve: 'CVE-2024-1086', cvss: 7.8, epss: 0.4, kev: true, exploitPublic: true, assetId: 'nmap_10_0_0_5', status: 'aceptado', remediation: 'generic',
      description: 'Ver https://nvd.nist.gov/vuln/detail/CVE-2024-1086 y https://wiki.meridiano.local/x. Cuenta MERIDIANO\\svc_backup desde \\\\dc01.meridiano.local\\sysvol; avisa a lucia@meridiano.es. Versión 10.0.19045.1, 12:30:15.',
      evidence: 'Clave en el despacho de Lucía Prado', detectedAt: '2026-10-01', leadsTo: ['A-2'],
      exception: { reason: 'Lo decide Lucía Prado', compensating: 'EDR', owner: 'Lucía Prado', expires: '2027-01-01', approvedAt: '2026-10-02', previous: 'abierto' } },
  ],
  progress: { 'H-7': [0] },
  imports: [{ at: '2026-10-01', source: 'nessus', tool: 'Nessus', file: 'meridiano_getafe.nessus', newAssets: 1, newFindings: 1, updated: 0, reopened: 0 }],
} as Project);
const SECRETOS = /meridiano|getafe|luc[ií]a|prado|erp01|dc01|10\.0\.0\.|svc_backup/i;

describe('copia para compartir', () => {
  it('no deja ningún nombre, IP, dominio, cuenta ni responsable en el JSON', async () => {
    const { project } = await seudonimizar(base());
    const t = JSON.stringify(project);
    expect(t).not.toMatch(SECRETOS);
    expect(project.findings[0].evidence).toBe(RETIRADO);
    expect(project.findings[0].exception!.reason).toBe(RETIRADO);
    // Lo público y lo que no es una dirección se queda.
    expect(t).toContain('https://nvd.nist.gov/vuln/detail/CVE-2024-1086');
    expect(t).toContain('10.0.19045.1');
    expect(t).toContain('12:30:15');
    expect(project.seudonimos).toBeUndefined();
  });

  it('conservando los textos, sustituye en ellos lo conocido', async () => {
    const { project } = await seudonimizar(base(), { conservarTextos: true });
    expect(project.findings[0].exception!.reason).toMatch(/^Lo decide RESP-\d+$/);
    expect(JSON.stringify(project)).not.toMatch(SECRETOS);
  });

  it('el análisis es idéntico: mismas puntuaciones y mismas rutas', async () => {
    const p = demoProject();
    const { project } = await seudonimizar(p);
    const a = prioritize(entradaDe(p)), b = prioritize(entradaDe(project));
    expect(b.summary).toEqual(a.summary);
    expect(b.scored.map((x) => x.score)).toEqual(a.scored.map((x) => x.score));
  });

  it('ni el proyecto de ejemplo ni su informe dejan escapar un activo o una IP', async () => {
    const p = demoProject();
    const { project } = await seudonimizar(p);
    const t = JSON.stringify(project) + reportMarkdown(project, project.findings, project.assets, prioritize(entradaDe(project)));
    for (const a of p.assets) { expect(t).not.toContain(a.name); if (a.ip) expect(t).not.toContain(`${a.ip}"`); }
    for (const r of p.ranges) expect(t).not.toContain(r.cidr);
  });

  it('la copia siguiente usa los mismos seudónimos aunque cambie el orden', async () => {
    const p = base();
    const uno = await seudonimizar(p);
    const dos = await seudonimizar({ ...p, seudonimos: uno.mapa, assets: [{ ...p.assets[1], id: 'nuevo', name: 'NAS07', ip: '10.0.0.77' }, ...p.assets].reverse() });
    const de = (x: typeof uno, n: string) => x.mapa.find(([r]) => r === n)![1];
    for (const n of ['DC01', 'erp01.meridiano.local', '10.0.0.5', 'Lucía Prado']) expect(de(dos, n)).toBe(de(uno, n));
    expect(new Set(dos.mapa.map(([, s]) => s)).size).toBe(dos.mapa.length);
  });

  it('un FQDN del mismo equipo recibe el seudónimo del equipo, y la red conserva su tamaño', async () => {
    const { project, mapa } = await seudonimizar(base());
    const dc = mapa.find(([r]) => r === 'DC01')![1];
    expect(project.findings[0].description).toContain(`\\\\${dc}\\sysvol`);
    expect(project.ranges[0].cidr).toMatch(/\/22$/);
  });

  it('dos equipos de la misma /24 siguen juntos y distintos; dos redes no chocan', () => {
    const z = new Seudonimizador();
    const [a, b, c] = ['10.1.1.5', '10.1.1.9', '10.1.2.5'].map((x) => z.ip(x));
    expect(a.split('.').slice(0, 3)).toEqual(b.split('.').slice(0, 3));
    expect(a).not.toBe(b);
    expect(c.split('.').slice(0, 3)).not.toEqual(a.split('.').slice(0, 3));
    expect(z.ip('10.1.0.0/16')).not.toBe(z.ip('10.1.0.0/24'));
  });

  it('traduce la respuesta sin confundir SRV-001 con SRV-0011', async () => {
    const { mapa } = await seudonimizar(base());
    const erp = mapa.find(([r]) => r === 'erp01.meridiano.local')![1], ip = mapa.find(([r]) => r === '10.0.0.5')![1];
    expect(restaurar(`Parchea ${erp} (${ip}). ${erp}1 no.`, mapa)).toEqual({ texto: `Parchea erp01.meridiano.local (10.0.0.5). ${erp}1 no.`, cambios: 2 });
  });

  it('el mapa se conserva al importar el proyecto completo, y se descarta lo que no sea un seudónimo', async () => {
    const { mapa } = await seudonimizar(base());
    expect(parseProject(JSON.stringify({ ...base(), seudonimos: mapa }))!.seudonimos).toEqual(mapa);
    expect(parseMapa([['x', '<script>'], ['y'], 'z', ['a', 'SRV-001']])).toEqual([['a', 'SRV-001']]);
  });
});
