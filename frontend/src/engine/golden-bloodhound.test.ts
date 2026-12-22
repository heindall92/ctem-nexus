/* Importador de BloodHound y AzureHound sobre los ejemplos de shared/samples, con fichero dorado para el motor Python
 * (shared/golden-bloodhound.json; `npm run golden` lo regenera). */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_IDENTIDADES, parseBloodHound } from './bloodhound';
import { prioritize } from './engine';
import { minCut } from './grafo';

const S = resolve(__dirname, '../../../shared/samples');
const file = resolve(__dirname, '../../../shared/golden-bloodhound.json');
const ad = readdirSync(`${S}/sharphound`).sort().map((f) => `sharphound/${f}`);
const casos: Record<string, string[]> = { antiguo: ['bloodhound-ejemplo.json'], directorio: ad, nube: ['azurehound-ejemplo.json'], hibrido: [...ad, 'azurehound-ejemplo.json'] };
const leer = (fs: string[]) => parseBloodHound(fs.map((f) => readFileSync(`${S}/${f}`, 'utf8')));

it('coincide con shared/golden-bloodhound.json', () => {
  const out = Object.fromEntries(Object.entries(casos).map(([k, files]) => [k, { files, expected: leer(files) }]));
  if (process.env.GOLDEN === '1' || !existsSync(file)) writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
  expect(JSON.parse(JSON.stringify(out))).toEqual(JSON.parse(readFileSync(file, 'utf8')));
});

describe('identidades como nodos', () => {
  it('SharpHound: de un usuario cualquiera al dominio por la plantilla ESC1 y por la cuenta de copias', () => {
    const r = leer(ad);
    expect(r.summary).toMatchObject({ totalComputers: 3, totalUsers: 6, domainControllers: 1, kerberoastable: 1, asrepRoastable: 1, unconstrainedDelegation: 1, assumed: false });
    expect(r.assets.map((a) => a.type)).toEqual(expect.arrayContaining(['identidad', 'grupo', 'cuenta_servicio', 'plantilla', 'controlador_dominio']));
    const nombre = new Map(r.assets.map((a) => [a.id, a.name]));
    const g = prioritize({ assets: r.assets, findings: r.findings, edges: r.edges, scenario: r.scenarios[0] }).graph;
    expect(g.paths.map((p) => p.nodes.slice(1).map((n) => nombre.get(n)))).toEqual([
      ['DOMAIN USERS', 'Plantilla USUARIOWEB', 'Dominio EJEMPLO-FICTICIO.TEST'],
      ['DOMAIN USERS', 'Cuenta: SVC_BACKUP', 'OPERADORES DE IDENTIDAD', 'DOMAIN ADMINS'],
    ]);
    // La plantilla que no sirve para autenticarse no es ESC1, y quien solo está en «Ventas» no aporta ese grupo.
    expect(r.findings.filter((f) => f.id.startsWith('BH-ESC1'))).toHaveLength(1);
    expect(r.assets.some((a) => /VENTAS$/.test(a.name) && a.type === 'grupo')).toBe(false);
    const corte = minCut(g.edges, g.targets.map((t) => t.id), new Set(r.findings.map((f) => f.id)), new Map());
    expect(corte.ids).toHaveLength(2);
    expect(corte.blocked).toEqual([]);
  });

  it('AzureHound: propietario de una aplicación con rol de administrador global → inquilino; y AD enlaza con Entra ID', () => {
    const r = leer(casos.hibrido);
    const laura = r.assets.filter((a) => /laura\.soporte/i.test(a.name)).map((a) => a.id);
    expect(laura).toHaveLength(2);   // la del directorio y la de la nube
    expect(r.edges).toContainEqual(expect.objectContaining({ technique: 'Sincronizada con Entra ID', from: laura.find((x) => r.edges.some((e) => e.from === x && e.technique.startsWith('Sincronizada'))) }));
    const g = prioritize({ assets: r.assets, findings: r.findings, edges: r.edges, scenario: { id: 'l', name: 'Laura', kind: 'identidad', assets: laura } }).graph;
    expect(g.targets.find((t) => /Ejemplo Ficticio/i.test(t.label) && !t.label.startsWith('Dominio'))!.paths).toBeGreaterThan(0);
  });

  it('sin relaciones en el fichero, el movimiento hacia el controlador es un supuesto y se dice', () => {
    const r = leer(casos.antiguo);
    expect(r.summary.assumed).toBe(true);
    expect(r.findings.every((f) => f.leadsTo?.length === 1)).toBe(true);
  });

  it('los identificadores son estables: importar dos veces o en otro orden no duplica ni pisa', () => {
    const ids = (r: ReturnType<typeof leer>) => [r.assets, r.findings, r.edges].map((l) => l.map((x) => x.id).sort());
    expect(ids(leer([...ad].reverse()))).toEqual(ids(leer(ad)));
  });

  it('un directorio enorme se queda con lo que lleva a un objetivo, de cerca a lejos, y cuenta lo que omite', () => {
    const D = 'S-1-5-21-1-2-3';
    const users = Array.from({ length: 4000 }, (_, i) => ({ ObjectIdentifier: `${D}-${5000 + i}`, Properties: { name: `U${i}@X.TEST` } }));
    const groups = [
      { ObjectIdentifier: `${D}-512`, Properties: { name: 'DOMAIN ADMINS@X.TEST' }, Aces: [{ PrincipalSID: `${D}-2000`, PrincipalType: 'Group', RightName: 'GenericAll' }], Members: [] },
      { ObjectIdentifier: `${D}-2000`, Properties: { name: 'TODOS@X.TEST' }, Aces: [], Members: users.map((u) => ({ ObjectIdentifier: u.ObjectIdentifier, ObjectType: 'User' })) },
    ];
    const r = parseBloodHound([JSON.stringify({ data: users, meta: { type: 'users' } }), JSON.stringify({ data: groups, meta: { type: 'groups' } })]);
    expect(r.assets.length).toBe(MAX_IDENTIDADES);
    expect(r.assets.filter((a) => a.type === 'grupo')).toHaveLength(2);
    expect(r.summary.omitted).toBe(4002 - MAX_IDENTIDADES);
  });

  it('grafo exportado desde BloodHound CE', () => {
    const r = parseBloodHound([JSON.stringify({ data: {
      nodes: { 1: { label: 'ANA@X.TEST', kind: 'User', objectId: 'S-1-5-21-1-2-3-1100' }, 2: { label: 'DOMAIN ADMINS@X.TEST', kind: 'Group', objectId: 'S-1-5-21-1-2-3-512', isTierZero: true } },
      edges: [{ source: '1', target: '2', kind: 'ForceChangePassword' }, { source: '1', target: '9', kind: 'MemberOf' }, { source: '1', target: '2', kind: 'constructor' }],
    } })]);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({ title: 'ANA: cambio de contraseña sin conocer la actual sobre DOMAIN ADMINS', attack: ['T1098'] });
  });
});
