/* Importador de BloodHound: exportaciones de SharpHound (BloodHound CE y anteriores), grafo exportado desde BloodHound CE
 * y AzureHound (Entra ID). Admite varios ficheros a la vez: las relaciones van de unos a otros.
 *
 * Las identidades son nodos propios (usuarios, grupos, cuentas de servicio y plantillas de certificado): dejan de
 * plegarse sobre el equipo. Lo que es una pertenencia entra como relación conocida; lo que se puede corregir (un permiso
 * de más, un administrador local, una sesión privilegiada) entra como hallazgo, para que el plan lo pueda cortar.
 * backend/app/importadores/bloodhound.py es la traducción (shared/golden-bloodhound.json). */
import { huella } from './huella';
import type { Asset, AssetType, Finding, ManualEdge, Scenario } from './types';
import { aTexto, safeJsonParse, tabla } from './io';

export interface BloodHoundParseResult {
  assets: Asset[];
  findings: Finding[];
  edges: ManualEdge[];
  /** Punto de partida que el directorio deja ver: cualquier usuario del dominio. */
  scenarios: Scenario[];
  summary: {
    totalComputers: number;
    totalUsers: number;
    totalGroups: number;
    domainControllers: number;
    kerberoastable: number;
    asrepRoastable: number;
    unconstrainedDelegation: number;
    /** Relaciones que quedan en el grafo (pertenencias y movimientos). */
    edgesCreated: number;
    /** Identidades que no se importan porque no llevan a ningún objetivo, o por el tope. */
    omitted: number;
    /** El fichero no trae relaciones: los movimientos hacia el controlador de dominio son un supuesto. */
    assumed: boolean;
  };
}

type Obj = Record<string, any>;
type Tipo = 'usuario' | 'grupo' | 'equipo' | 'dominio' | 'plantilla' | 'ca' | 'servicio' | 'rol' | 'inquilino' | 'vm' | 'otro';
interface Nodo { id: string; tipo: Tipo; nombre: string; tier0: boolean; visto: boolean; nube: boolean; props: Obj }

/** Tope de identidades importadas. Se quedan las más cercanas a un objetivo. */
export const MAX_IDENTIDADES = 1500;

const esObjeto = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const lista = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(esObjeto) : []);
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const cierto = (v: unknown): boolean => v === true || aTexto(v).toLowerCase() === 'true' || v === 1;
const clave = (v: unknown): string => aTexto(v).trim().toUpperCase();


export function cleanName(raw: string): string {
  return raw.replace(/^[^\\]*\\/, '').replace(/@[^.]+.*$/, '').trim();
}

/** Derechos sobre un objeto que permiten controlarlo, con su nombre legible y su técnica ATT&CK. */
const DERECHOS: Record<string, { texto: string; tecnica: string; cvss: number }> = tabla({
  GenericAll: { texto: 'control total', tecnica: 'T1098', cvss: 8.8 },
  GenericWrite: { texto: 'escritura de atributos', tecnica: 'T1098', cvss: 8 },
  WriteDacl: { texto: 'cambio de permisos', tecnica: 'T1222.001', cvss: 8.8 },
  WriteOwner: { texto: 'cambio de propietario', tecnica: 'T1222.001', cvss: 8.8 },
  Owns: { texto: 'propiedad', tecnica: 'T1222.001', cvss: 8 },
  AllExtendedRights: { texto: 'todos los derechos extendidos', tecnica: 'T1098', cvss: 8.8 },
  ForceChangePassword: { texto: 'cambio de contraseña sin conocer la actual', tecnica: 'T1098', cvss: 8 },
  AddMember: { texto: 'alta de miembros', tecnica: 'T1098', cvss: 8 },
  AddSelf: { texto: 'alta de sí mismo como miembro', tecnica: 'T1098', cvss: 8 },
  AddKeyCredentialLink: { texto: 'credenciales de clave (shadow credentials)', tecnica: 'T1556', cvss: 8 },
  WriteSPN: { texto: 'escritura de SPN', tecnica: 'T1558.003', cvss: 7 },
  ReadLAPSPassword: { texto: 'lectura de contraseñas LAPS', tecnica: 'T1555', cvss: 7.5 },
  SyncLAPSPassword: { texto: 'lectura de contraseñas LAPS', tecnica: 'T1555', cvss: 7.5 },
  ReadGMSAPassword: { texto: 'lectura de contraseñas gMSA', tecnica: 'T1555', cvss: 7.5 },
  AddAllowedToAct: { texto: 'delegación basada en recursos', tecnica: 'T1558', cvss: 8 },
  WriteAccountRestrictions: { texto: 'delegación basada en recursos', tecnica: 'T1558', cvss: 8 },
  AllowedToAct: { texto: 'delegación basada en recursos', tecnica: 'T1558', cvss: 8 },
  AllowedToDelegate: { texto: 'delegación restringida', tecnica: 'T1558', cvss: 7.5 },
  DCSync: { texto: 'replicación del directorio (DCSync)', tecnica: 'T1003.006', cvss: 9.8 },
  AdminTo: { texto: 'administración local', tecnica: 'T1021.002', cvss: 7.5 },
  CanPSRemote: { texto: 'consola remota (WinRM)', tecnica: 'T1021.006', cvss: 6.5 },
  ExecuteDCOM: { texto: 'ejecución por DCOM', tecnica: 'T1021.003', cvss: 6.5 },
  HasSession: { texto: 'sesión abierta de otra cuenta', tecnica: 'T1003.001', cvss: 7.5 },
  HasSIDHistory: { texto: 'historial de SID', tecnica: 'T1134.005', cvss: 8 },
  ManageCA: { texto: 'administración de la entidad de certificación', tecnica: 'T1649', cvss: 8.8 },
  ManageCertificates: { texto: 'aprobación de certificados', tecnica: 'T1649', cvss: 8 },
  AZOwns: { texto: 'propiedad en Entra ID', tecnica: 'T1098', cvss: 8 },
  AZAddSecret: { texto: 'alta de credenciales en aplicaciones', tecnica: 'T1098.001', cvss: 8.8 },
  AZVMAdmin: { texto: 'administración de máquinas virtuales', tecnica: 'T1021', cvss: 7.5 },
});
/** Relaciones que describen cómo es el directorio, no un fallo que se corrija una a una. */
const ESTRUCTURA: Record<string, string> = tabla({
  MemberOf: 'Pertenece al grupo', DCFor: 'Controla el dominio', Enroll: 'Puede solicitar el certificado',
  AZMemberOf: 'Pertenece al grupo', AZRunsAs: 'La aplicación actúa como', AZHasRole: 'Tiene el rol', AZGlobalAdmin: 'Administra el inquilino',
  SyncedToEntraUser: 'Sincronizada con Entra ID', SyncedToADUser: 'Sincronizada con Active Directory', AZManagedIdentity: 'Usa la identidad administrada',
});
const RID: Record<string, string> = tabla({
  '512': 'Administradores del dominio', '513': 'Usuarios del dominio', '515': 'Equipos del dominio', '516': 'Controladores de dominio',
  '518': 'Administradores de esquema', '519': 'Administradores de empresas', '521': 'Controladores de dominio de solo lectura', '544': 'Administradores',
});
const UNIVERSAL: Record<string, string> = tabla({ 'S-1-5-11': 'Usuarios autenticados', 'S-1-1-0': 'Todos' });
/** Roles de Entra ID que administran el inquilino entero (identificador de plantilla, el mismo en todos). */
const ROLES_TIER0 = ['62E90394-69F5-4237-9190-012177145E10', 'E8611AB8-C189-46E8-94E1-60213AB1F814', '7BE44C8A-ADAF-4E2A-84D6-AB2649E08A13', 'E00E864A-17C5-4A4B-9C06-F5B95A8D5BD8'];
/** Roles que pueden añadir credenciales a cualquier aplicación. */
const ROLES_APLICACIONES = ['9B895D92-2CD3-44C7-9D02-A6AC2D5EA5C3', '158C047A-C907-4556-B7EF-446551A6B5F7'];
/** Roles de Azure con control de una máquina virtual: propietario, colaborador, acceso de usuarios, colaborador de VM e inicio de sesión de administrador. */
const ROLES_VM = ['8E3AF657-A8FF-443C-A75C-2FE8C4BCB635', 'B24988AC-6180-42A0-AB88-20F7382DD24C', '18D7D88D-D35E-4FB5-A5C3-7773C20A72D9', '9980E02C-C2BE-4D73-94E8-173B1DC7CF3C', '1C0163C0-47E6-4577-8991-EA5C82E286E4'];

const TIPOS = tabla<Tipo>({
  user: 'usuario', managedserviceaccount: 'usuario', group: 'grupo', computer: 'equipo', domain: 'dominio', certtemplate: 'plantilla', enterpriseca: 'ca',
  serviceprincipal: 'servicio', app: 'servicio', role: 'rol', tenant: 'inquilino', vm: 'vm',
});
const tipoDe = (t: unknown): Tipo => TIPOS[aTexto(t).toLowerCase().replace(/^az/, '').replace(/s$/, '')] ?? 'otro';

class Directorio {
  nodos = new Map<string, Nodo>();
  rel = new Map<string, { de: string; a: string; derecho: string }>();
  /** Grupos primarios: solo cuentan como relación si el fichero trae alguna más. */
  primarios: Array<[string, string]> = [];
  /** Lo que se está leyendo viene de Entra ID. */
  nube = false;

  id(v: unknown): string { return clave(v); }
  /** Da de alta un objeto. `visto` = tiene ficha propia (no solo lo nombra otro). */
  poner(idCrudo: unknown, tipo: Tipo, nombre: string, props: Obj = {}, visto = true): string {
    const id = this.id(idCrudo);
    if (!id) return '';
    const n = this.nodos.get(id);
    if (!n) { this.nodos.set(id, { id, tipo, nombre: nombre || nombreDeSid(id), tier0: esTier0(id, props), visto, nube: this.nube && !id.startsWith('S-1-'), props }); return id; }
    if (visto && !n.visto) { n.tipo = tipo; n.props = props; n.visto = true; if (nombre) n.nombre = nombre; }
    if (n.tipo === 'otro') n.tipo = tipo;
    if (esTier0(id, props)) n.tier0 = true;
    return id;
  }
  une(de: string, a: string, derecho: string): void {
    if (de && a && de !== a) this.rel.set(`${de}|${derecho}|${a}`, { de, a, derecho });
  }
}
function nombreDeSid(id: string): string {
  for (const s of Object.keys(UNIVERSAL)) if (id === s || id.endsWith(`-${s}`)) return UNIVERSAL[s];
  const m = /^S-1-.*-(\d+)$/.exec(id);
  return (m && RID[m[1]]) || id;
}
function esTier0(id: string, p: Obj): boolean {
  return cierto(p.highvalue) || cierto(p.isTierZero) || /admin_tier_0/.test(aTexto(p.system_tags)) || /^S-1-5-21-[\d-]+-(512|516|518|519)$/.test(id) || /(^|-)S-1-5-32-544$/.test(id);
}

/* ───────────── Lectura de cada formato ───────────── */

function leerSharpHound(d: Directorio, items: Obj[], metaTipo: string): void {
  for (const item of items) {
    const props: Obj = [item.Properties, item.properties].find(esObjeto) ?? item;
    const nombre = aTexto(props.name || props.Name || props.distinguishedname).trim();
    const id = clave(item.ObjectIdentifier || props.objectid) || clave(nombre);
    if (!id || (!nombre && !item.ObjectIdentifier)) continue;
    let tipo = tipoDe(metaTipo);
    if (tipo === 'otro' && !['gpos', 'ous', 'containers', 'aiacas', 'rootcas', 'ntauthstores', 'issuancepolicies'].includes(metaTipo)) {
      const grupoPrimario = aTexto(props.PrimaryGroupSID || props.primarygroupsid || item.PrimaryGroupSID);
      tipo = Array.isArray(item.Members) ? 'grupo'
        : props.operatingsystem || props.OperatingSystem || grupoPrimario.endsWith('-516') || nombre.includes('$') || item.LocalGroups || item.Sessions ? 'equipo' : 'usuario';
    }
    if (tipo === 'otro') continue;
    d.poner(id, tipo, nombre, { ...props, IsDC: item.IsDC, PrimaryGroupSID: props.PrimaryGroupSID ?? props.primarygroupsid ?? item.PrimaryGroupSID, EnabledCertTemplates: item.EnabledCertTemplates });
    const persona = (x: Obj) => d.poner(x.ObjectIdentifier ?? x.MemberId, tipoDe(x.ObjectType ?? x.MemberType), '', {}, false);

    for (const m of lista(item.Members)) d.une(persona(m), id, 'MemberOf');
    const primario = clave(item.PrimaryGroupSID ?? props.PrimaryGroupSID ?? props.primarygroupsid);
    if (primario && (tipo === 'usuario' || tipo === 'equipo')) d.primarios.push([id, primario]);
    for (const g of lista(item.LocalGroups)) {
      const g0 = `${aTexto(g.ObjectIdentifier)} ${aTexto(g.Name)}`.toUpperCase();
      const derecho = /-544\b|^\S* ADMINISTRATORS@/.test(g0) ? 'AdminTo' : /-580\b/.test(g0) ? 'CanPSRemote' : /-562\b/.test(g0) ? 'ExecuteDCOM' : '';
      if (derecho) for (const m of lista(g.Results)) d.une(persona(m), id, derecho);
    }
    if (esObjeto(item.LocalAdmins)) for (const m of lista(item.LocalAdmins.Results)) d.une(persona(m), id, 'AdminTo');
    for (const k of ['Sessions', 'PrivilegedSessions', 'RegistrySessions']) {
      const s = item[k];
      for (const x of lista(esObjeto(s) ? s.Results : s)) d.une(id, d.poner(x.UserSID, 'usuario', '', {}, false), 'HasSession');
    }
    for (const x of lista(item.AllowedToDelegate)) d.une(id, persona(x), 'AllowedToDelegate');
    for (const x of lista(item.AllowedToAct)) d.une(persona(x), id, 'AllowedToAct');
    for (const x of lista(item.HasSIDHistory)) d.une(id, persona(x), 'HasSIDHistory');

    // Permisos (ACE). Replicar el directorio exige los dos derechos a la vez.
    const replica = new Map<string, Set<string>>();
    for (const ace of [...lista(item.Aces), ...lista(item.aces)]) {
      const derecho = aTexto(ace.RightName ?? ace.rightname);
      const de = d.poner(ace.PrincipalSID ?? ace.PrincipalName, tipoDe(ace.PrincipalType), aTexto(ace.PrincipalName), {}, false);
      if (!de) continue;
      if (derecho === 'GetChanges' || derecho === 'GetChangesAll') {
        const s = replica.get(de) ?? new Set<string>();
        s.add(derecho);
        replica.set(de, s);
        if (s.size === 2) d.une(de, id, 'DCSync');
      } else if (derecho === 'Enroll' ? tipo === 'plantilla' : derecho in DERECHOS) d.une(de, id, derecho);
      else if (tipo === 'plantilla' && ['WritePKIEnrollmentFlag', 'WritePKINameFlag'].includes(derecho)) d.une(de, id, 'GenericWrite');
    }
  }
}

/** Grafo exportado desde el explorador de BloodHound CE: { data: { nodes, edges } }. */
function leerGrafo(d: Directorio, g: Obj): void {
  const ids = new Map<string, string>();
  const nodos: [string, Obj][] = Array.isArray(g.nodes) ? lista(g.nodes).map((n) => [aTexto(n.id), n]) : Object.entries(g.nodes as Obj).filter((x): x is [string, Obj] => esObjeto(x[1]));
  for (const [k, n] of nodos) {
    const p: Obj = esObjeto(n.properties) ? n.properties : {};
    const id = d.poner(n.objectId ?? n.objectid ?? p.objectid ?? k, tipoDe(n.kind ?? n.type), aTexto(n.label ?? p.name), { ...p, isTierZero: n.isTierZero ?? p.isTierZero });
    if (id) ids.set(k, id);
  }
  for (const e of lista(g.edges)) {
    const de = ids.get(aTexto(e.source)), a = ids.get(aTexto(e.target)), k = aTexto(e.kind || e.label);
    if (de && a && (k in DERECHOS || k in ESTRUCTURA)) d.une(de, a, k);
  }
}

/** AzureHound: { data: [{ kind, data }], meta: { type: 'azure' } }. */
function leerAzure(d: Directorio, items: Obj[]): void {
  d.nube = true;
  const datos = items.map((x) => ({ kind: aTexto(x.kind), v: esObjeto(x.data) ? x.data : {} }));
  const aplicaciones = new Map<string, string>();
  const roles = new Map<string, string>();
  for (const { kind, v } of datos) {
    const nombre = aTexto(v.userPrincipalName || v.displayName || v.name);
    if (kind === 'AZTenant') d.poner(v.tenantId || v.id, 'inquilino', aTexto(v.displayName || v.defaultDomain), { isTierZero: true });
    else if (kind === 'AZUser') {
      const id = d.poner(v.id, 'usuario', nombre, v);
      const sid = clave(v.onPremisesSecurityIdentifier);
      if (sid) d.une(d.poner(sid, 'usuario', '', {}, false), id, 'SyncedToEntraUser');
    } else if (kind === 'AZGroup') d.poner(v.id, 'grupo', nombre, v);
    else if (kind === 'AZApp') { const id = d.poner(v.id, 'servicio', `${nombre} (aplicación)`, v); if (v.appId) { aplicaciones.set(clave(v.appId), id); } }
    else if (kind === 'AZServicePrincipal') d.poner(v.id, 'servicio', nombre, v);
    else if (kind === 'AZVM') d.poner(v.id, 'vm', nombre, v);
    else if (kind === 'AZRole') {
      const plantilla = clave(v.templateId || v.id), inquilino = clave(v.tenantId);
      const id = d.poner(`${clave(v.id)}@${inquilino}`, 'rol', nombre, v);
      roles.set(`${clave(v.id)}@${inquilino}`, id);
      if (ROLES_TIER0.includes(plantilla)) d.une(id, d.poner(inquilino, 'inquilino', aTexto(v.tenantName), { isTierZero: true }, false), 'AZGlobalAdmin');
    }
  }
  const porAplicacion = (x: unknown) => aplicaciones.get(clave(x)) ?? d.id(x);
  for (const { kind, v } of datos) {
    const otro = (x: unknown) => (esObjeto(x) ? d.poner(x.id, tipoDe(aTexto(x['@odata.type']).split('.').pop()), aTexto(x.userPrincipalName || x.displayName), {}, false) : '');
    if (kind === 'AZGroupMember') for (const m of lista(v.members)) d.une(otro(m.member), d.id(v.groupId), 'AZMemberOf');
    else if (kind === 'AZGroupOwner') for (const m of lista(v.owners)) d.une(otro(m.owner), d.id(v.groupId), 'AZOwns');
    else if (kind === 'AZAppOwner') for (const m of lista(v.owners)) d.une(otro(m.owner), porAplicacion(v.appId), 'AZOwns');
    else if (kind === 'AZServicePrincipalOwner') for (const m of lista(v.owners)) d.une(otro(m.owner), d.id(v.servicePrincipalId), 'AZOwns');
    else if (kind === 'AZServicePrincipal') { const app = aplicaciones.get(clave(v.appId)); if (app) d.une(app, d.id(v.id), 'AZRunsAs'); }
    else if (kind === 'AZRoleAssignment') {
      for (const r of lista(v.roleAssignments)) {
        // Solo asignaciones sobre todo el inquilino: una limitada a una unidad administrativa no da el control.
        if (aTexto(r.directoryScopeId || '/') !== '/') continue;
        const rol = roles.get(`${clave(r.roleDefinitionId || v.roleDefinitionId)}@${clave(v.tenantId)}`);
        if (rol) d.une(d.poner(r.principalId, 'otro', '', {}, false), rol, 'AZHasRole');
      }
    } else if (kind === 'AZVMRoleAssignment') {
      for (const r of lista(v.assignees)) {
        const p: Obj = esObjeto(r.assignee) && esObjeto(r.assignee.properties) ? r.assignee.properties : {};
        const rol = clave(aTexto(r.roleDefinitionId || p.roleDefinitionId).split('/').pop());
        if (ROLES_VM.includes(rol)) d.une(d.poner(p.principalId, 'otro', '', {}, false), d.id(v.objectId), 'AZVMAdmin');
      }
    }
  }
  // Una máquina con identidad administrada actúa como ella.
  for (const { kind, v } of datos) if (kind === 'AZVM' && esObjeto(v.identity)) {
    const p = clave(v.identity.principalId);
    if (p) d.une(d.id(v.id), d.poner(p, 'servicio', '', {}, false), 'AZManagedIdentity');
  }
  // Los roles que administran aplicaciones pueden hacerse con cualquiera de ellas.
  const servicios = [...d.nodos.values()].filter((n) => n.tipo === 'servicio' && n.visto).map((n) => n.id);
  for (const rol of roles.values()) {
    const p = d.nodos.get(rol)!.props;
    if (ROLES_APLICACIONES.includes(clave(p.templateId || p.id))) for (const s of servicios) d.une(rol, s, 'AZAddSecret');
  }
}

function leer(d: Directorio, jsonText: string): void {
  d.nube = false;
  const parsed: any = safeJsonParse(jsonText);
  if (parsed === null || typeof parsed !== 'object') throw new Error('El archivo no es un JSON válido de BloodHound.');
  const grafo = [parsed.data, parsed].find((x) => esObjeto(x) && x.nodes && typeof x.nodes === 'object' && Array.isArray(x.edges));
  if (grafo) { leerGrafo(d, grafo); return; }
  const crudos: unknown = Array.isArray(parsed) ? parsed : [parsed.data, parsed.computers, parsed.users].find((x) => Array.isArray(x) && x.length);
  const items = lista(crudos);
  if (!items.length) throw new Error('No se encontraron objetos de Active Directory en el archivo JSON (data/computers/users).');
  const meta = aTexto(esObjeto(parsed.meta) ? parsed.meta.type : '').toLowerCase();
  if (meta === 'azure' || items.some((x) => /^AZ/.test(aTexto(x.kind)) && esObjeto(x.data))) leerAzure(d, items);
  else leerSharpHound(d, items, meta);
}

/* ───────────── Del directorio al proyecto ───────────── */

const TIPO_ACTIVO: Record<Tipo, AssetType> = {
  usuario: 'identidad', grupo: 'grupo', equipo: 'servidor', dominio: 'controlador_dominio', plantilla: 'plantilla', ca: 'pki',
  servicio: 'cuenta_servicio', rol: 'grupo', inquilino: 'nube', vm: 'servidor', otro: 'identidad',
};
const PREFIJO: Record<Tipo, string> = { usuario: 'usr', grupo: 'grp', equipo: 'comp', dominio: 'dom', plantilla: 'tpl', ca: 'ca', servicio: 'svc', rol: 'rol', inquilino: 'ten', vm: 'vm', otro: 'obj' };

const esDc = (n: Nodo): boolean => {
  const os = aTexto(n.props.operatingsystem || n.props.OperatingSystem).toLowerCase();
  if (typeof n.props.IsDC === 'boolean') return n.props.IsDC;
  return aTexto(n.props.PrimaryGroupSID).endsWith('-516') || os.includes('domain controller') || n.nombre.toUpperCase().includes('DC');
};

/** Lee uno o varios ficheros y devuelve activos, hallazgos y relaciones listos para el proyecto. */
export function parseBloodHound(textos: string[]): BloodHoundParseResult {
  const d = new Directorio();
  for (const t of textos) leer(d, t);

  const conRelaciones = d.rel.size > 0;
  if (conRelaciones) for (const [de, a] of d.primarios) if (d.nodos.has(a) || a.endsWith('-513')) d.une(de, d.poner(a, 'grupo', '', {}, false), 'MemberOf');
  const dcs = [...d.nodos.values()].filter((n) => n.tipo === 'equipo' && n.visto && esDc(n));
  const dominios = [...d.nodos.values()].filter((n) => n.tipo === 'dominio' && n.visto);
  for (const n of dominios) n.tier0 = true;
  for (const n of dcs) n.tier0 = true;
  // Un controlador controla su dominio (mismo prefijo de SID).
  for (const n of dcs) for (const x of dominios) if (n.id.startsWith(`${x.id}-`)) d.une(n.id, x.id, 'DCFor');

  // Plantillas ESC1: el solicitante elige la identidad, sirve para autenticarse, sin aprobación y publicada.
  const publicadas = new Set<string>();
  let hayCa = false;
  for (const n of d.nodos.values()) if (n.tipo === 'ca' && Array.isArray(n.props.EnabledCertTemplates)) {
    hayCa = true;
    for (const t of lista(n.props.EnabledCertTemplates)) publicadas.add(d.id(t.ObjectIdentifier));
  }
  const esc1 = [...d.nodos.values()].filter((n) => n.tipo === 'plantilla' && cierto(n.props.enrolleesuppliessubject) && cierto(n.props.authenticationenabled)
    && !cierto(n.props.requiresmanagerapproval) && !(Number(aTexto(n.props.authorizedsignatures)) > 0) && (!hayCa || publicadas.has(n.id)));

  const roast = (n: Nodo, ...ks: string[]) => n.tipo === 'usuario' && n.visto && n.props.enabled !== false && ks.some((k) => cierto(n.props[k]));
  const tieneSpn = (n: Nodo) => roast(n, 'hasspn', 'HasSPN') || (n.tipo === 'usuario' && n.visto && n.props.enabled !== false && Array.isArray(n.props.serviceprincipalnames) && n.props.serviceprincipalnames.length > 0);
  const usuarios = [...d.nodos.values()].filter((n) => n.tipo === 'usuario');
  const spn = usuarios.filter((n) => tieneSpn(n) && !/^KRBTGT(@|$)/i.test(n.nombre)), asrep = usuarios.filter((n) => roast(n, 'dontreqpreauth', 'DontReqPreauth'));
  const sinClave = usuarios.filter((n) => roast(n, 'passwordnotreqd', 'PasswordNotReqd'));
  const delegan = [...d.nodos.values()].filter((n) => n.tipo === 'equipo' && n.visto && !esDc(n) && (cierto(n.props.unconstraineddelegation) || cierto(n.props.UnconstrainedDelegation)));
  const conDelegacion = new Set(delegan.map((n) => n.id));

  // El Tier 0 al que da acceso lo que compromete el dominio entero: el dominio si está; si no, un controlador.
  const cima = (n: Nodo): string | null => {
    const mismo = (xs: Nodo[]) => xs.find((x) => n.id.startsWith(`${x.id}-`)) ?? xs.find((x) => x.id.replace(/-\d+$/, '') === n.id.replace(/-\d+$/, '')) ?? xs[0];
    return (mismo(dominios) ?? mismo(dcs))?.id ?? null;
  };
  // Pedir un ticket para romperlo sin conexión puede hacerlo cualquier usuario del dominio.
  const usuariosDe = (n: Nodo): string | null => {
    const m = /^(S-1-5-21-[\d-]+)-\d+$/.exec(n.id);
    return m ? d.poner(`${m[1]}-513`, 'grupo', '', {}, false) : null;
  };
  interface Movimiento { clase: string; de: Nodo; a: string[]; origen: string | null }
  const mov: Movimiento[] = [];
  const paso = (clase: string, n: Nodo) => {
    if (!conRelaciones) { mov.push({ clase, de: n, a: dcs.length && dcs[0].id !== n.id ? [dcs[0].id] : [], origen: null }); return; }
    const g = usuariosDe(n);
    mov.push({ clase, de: n, a: g ? [n.id] : [], origen: g });
    if (g) d.une(g, n.id, `~${clase}`);
  };
  for (const n of spn) paso('KERB', n);
  for (const n of asrep) paso('ASREP', n);
  for (const n of sinClave) paso('NOPWD', n);
  for (const n of delegan) { const t = conRelaciones ? cima(n) : dcs[0]?.id ?? null; mov.push({ clase: 'DEL', de: n, a: t ? [t] : [], origen: null }); if (t) d.une(n.id, t, '~DEL'); }
  for (const n of esc1) { const t = cima(n); mov.push({ clase: 'ESC1', de: n, a: t ? [t] : [], origen: null }); if (t) d.une(n.id, t, '~ESC1'); }
  // Todo usuario del dominio es, además, un usuario autenticado.
  for (const n of [...d.nodos.values()]) if (n.tipo === 'grupo' && /^S-1-5-21-[\d-]+-513$/.test(n.id)) {
    for (const x of [...d.nodos.values()]) if (/(^|-)(S-1-5-11|S-1-1-0)$/.test(x.id)) d.une(n.id, x.id, 'MemberOf');
  }

  // Qué se importa: equipos y cuentas con hallazgo, siempre; de lo demás, lo que lleva a un objetivo, de cerca a lejos.
  const entra = new Map<string, string[]>(), conEntrada = new Set<string>();
  for (const r of d.rel.values()) { const l = entra.get(r.a); if (l) l.push(r.de); else entra.set(r.a, [r.de]); conEntrada.add(r.a); }
  const dist = new Map<string, number>();
  const cola: string[] = [];
  for (const n of [...d.nodos.values()].sort((a, b) => cmp(a.id, b.id))) if (n.tier0) { dist.set(n.id, 0); cola.push(n.id); }
  for (let i = 0; i < cola.length; i++) for (const p of entra.get(cola[i]) ?? []) if (!dist.has(p)) { dist.set(p, dist.get(cola[i])! + 1); cola.push(p); }
  const fijos = new Set<string>();
  for (const n of d.nodos.values()) if ((n.tipo === 'equipo' || n.tipo === 'dominio' || n.tipo === 'inquilino') && n.visto) fijos.add(n.id);
  for (const m of mov) fijos.add(m.de.id);
  const resto = [...d.nodos.values()].filter((n) => !fijos.has(n.id) && dist.has(n.id));
  // Primero lo que está en medio de una ruta; al final, las cuentas que solo son miembros de algo.
  resto.sort((a, b) => Number(!conEntrada.has(a.id) && !a.tier0) - Number(!conEntrada.has(b.id) && !b.tier0) || dist.get(a.id)! - dist.get(b.id)! || cmp(a.id, b.id));
  const dentro = new Set([...fijos, ...resto.slice(0, MAX_IDENTIDADES).map((n) => n.id)]);

  // Activos, con identificador estable.
  const idDe = new Map<string, string>();
  const usados = new Set<string>();
  const assets: Asset[] = [];
  for (const n of d.nodos.values()) {
    if (!dentro.has(n.id)) continue;
    const llano = n.nombre.toLowerCase().replace(/[^a-z0-9]/g, '_');
    let id = `bh_${PREFIJO[n.tipo]}_${llano.slice(0, 30)}`;
    if (llano.length > 30 || usados.has(id) || n.tipo === 'servicio' || n.tipo === 'rol') id = `bh_${PREFIJO[n.tipo]}_${llano.slice(0, 21)}_${huella(n.id)}`;
    usados.add(id);
    idDe.set(n.id, id);
    const dc = n.tipo === 'equipo' && esDc(n), servidor = aTexto(n.props.operatingsystem || n.props.OperatingSystem).toLowerCase().includes('server');
    const type: AssetType = dc ? 'controlador_dominio' : n.tipo === 'equipo' ? (servidor || n.tier0 ? 'servidor' : 'estacion') : n.tipo === 'usuario' && tieneSpn(n) ? 'cuenta_servicio' : TIPO_ACTIVO[n.tipo];
    const admin = cierto(n.props.admincount);
    const criticality: Asset['criticality'] = n.tipo === 'equipo' ? (dc ? 5 : n.tier0 ? 4 : servidor ? 3 : 2)
      : n.tier0 && n.tipo !== 'usuario' ? 5 : n.tier0 || admin || n.tipo === 'ca' ? 4 : n.tipo === 'grupo' ? 2 : 3;
    const tags = [n.nube ? 'EntraID' : 'ActiveDirectory'];
    if (n.tipo !== 'equipo' && n.tipo !== 'vm' && n.tipo !== 'inquilino') tags.push('Identidad');
    if (n.tier0) tags.push('Tier-0');
    if (dc) tags.push('Controlador de Dominio');
    if (conDelegacion.has(n.id)) tags.push('Delegación');
    if (admin) tags.push('AdminCount');
    const nombre = cleanName(n.nombre) || n.nombre;
    assets.push({
      id, name: (n.tipo === 'usuario' ? `Cuenta: ${nombre}` : n.tipo === 'dominio' ? `Dominio ${n.nombre}` : n.tipo === 'plantilla' ? `Plantilla ${nombre}` : n.tipo === 'rol' ? `Rol ${nombre}` : nombre).slice(0, 120),
      type, ip: '', owner: n.tipo === 'equipo' ? 'Administración de Sistemas / AD' : n.nube ? 'Identidad en la nube' : 'Directorio Activo', criticality, internetExposed: false, tags: tags.slice(0, 6),
    });
  }

  const nombreDe = (id: string) => cleanName(d.nodos.get(id)!.nombre) || d.nodos.get(id)!.nombre;
  const findings: Finding[] = [];
  const base = { cve: null, kev: false, status: 'abierto' as const, sources: ['bloodhound' as const] };
  for (const m of mov) {
    const quien = nombreDe(m.de.id), assetId = idDe.get(m.de.id)!, id = `BH-${m.clase}-${huella(m.de.id)}`;
    const leadsTo = m.a.map((x) => idDe.get(x)).filter((x): x is string => !!x);
    const edgeFrom = m.origen && idDe.has(m.origen) ? idDe.get(m.origen)! : null;
    const comun = { ...base, id, assetId, edgeFrom, leadsTo: m.origen && !edgeFrom ? [] : leadsTo };
    if (m.clase === 'KERB') findings.push({ ...comun, title: `Cuenta susceptible a Kerberoasting: ${quien}`, kind: 'identidad', cvss: 7.8, epss: null, exploitPublic: true, remediation: 'kerberoast', technique: 'Kerberoasting (T1558.003)', attack: ['T1558.003'], description: `Cuenta con SPN: cualquier usuario del dominio puede pedir su ticket TGS e intentar romperlo sin conexión. (${m.de.nombre})` });
    else if (m.clase === 'ASREP') findings.push({ ...comun, title: `Autenticación previa deshabilitada (AS-REP Roasting): ${quien}`, kind: 'identidad', cvss: 7.5, epss: null, exploitPublic: true, remediation: 'asrep_roast', technique: 'AS-REP Roasting (T1558.004)', attack: ['T1558.004'], description: `No exige autenticación previa de Kerberos: se puede pedir su AS-REP e intentar romperlo sin conexión. (${m.de.nombre})` });
    else if (m.clase === 'NOPWD') findings.push({ ...comun, title: `Contraseña no obligatoria en ${quien}`, kind: 'configuracion', cvss: 7, epss: null, exploitPublic: false, remediation: 'weak_credentials', technique: 'Cuenta sin contraseña obligatoria', attack: ['T1078.002'], description: `El atributo PASSWD_NOTREQD está activo. (${m.de.nombre})` });
    else if (m.clase === 'DEL') findings.push({ ...comun, title: `Delegación sin restricciones en ${quien}`, kind: 'identidad', cvss: 8.5, epss: null, exploitPublic: true, remediation: 'unconstrained_delegation', technique: 'Delegación sin restricciones (T1558)', attack: ['T1558'], description: `El equipo puede guardar los TGT de quien se autentica en él. (${m.de.nombre})` });
    else findings.push({ ...comun, title: `ADCS ESC1: la plantilla ${quien} permite elegir la identidad del certificado`, kind: 'configuracion', cvss: 9, epss: null, exploitPublic: true, remediation: 'adcs_esc1', technique: 'ADCS ESC1 (T1649)', attack: ['T1649'], description: `Quien puede solicitarla obtiene un certificado a nombre de cualquier cuenta. (${m.de.nombre})` });
  }

  // Relaciones: pertenencias como aristas conocidas; permisos, administradores y sesiones, como hallazgos por origen.
  const edges: ManualEdge[] = [];
  const grupos = new Map<string, { de: string; derecho: string; a: string[] }>();
  for (const r of [...d.rel.values()].sort((x, y) => cmp(x.de, y.de) || cmp(x.derecho, y.derecho) || cmp(x.a, y.a))) {
    // Desde el Tier 0 hacia fuera no hay nada que ganar: ya se ha llegado.
    if (!dentro.has(r.de) || !dentro.has(r.a) || !dist.has(r.a) || r.derecho[0] === '~' || (d.nodos.get(r.de)!.tier0 && !(d.nodos.get(r.a)!.tier0 && r.derecho in ESTRUCTURA))) continue;
    if (r.derecho in ESTRUCTURA) {
      const from = idDe.get(r.de)!, to = idDe.get(r.a)!;
      edges.push({ id: `bh_${huella(`${r.de}|${r.derecho}|${r.a}`)}`, from, to, technique: ESTRUCTURA[r.derecho], certain: true });
      continue;
    }
    const k = `${r.de}|${r.derecho}`;
    const g = grupos.get(k);
    if (g) g.a.push(r.a); else grupos.set(k, { de: r.de, derecho: r.derecho, a: [r.a] });
  }
  for (const [k, g] of grupos) {
    const x = DERECHOS[g.derecho], quien = nombreDe(g.de);
    const sobre = g.a.length === 1 ? nombreDe(g.a[0]) : `${g.a.length} objetos`;
    const sesion = g.derecho === 'HasSession';
    findings.push({
      ...base, id: `BH-ACL-${huella(k)}`, title: (sesion ? `Sesión abierta en ${quien}: ${sobre}` : `${quien}: ${x.texto} sobre ${sobre}`).slice(0, 200), kind: 'identidad', cvss: x.cvss, epss: null, exploitPublic: true,
      assetId: idDe.get(g.de)!, edgeFrom: null, leadsTo: g.a.map((a) => idDe.get(a)!), remediation: 'ad_hygiene', technique: `${sesion ? 'Robo de credenciales en memoria' : `Abuso de permisos: ${g.derecho}`} (${x.tecnica})`, attack: [x.tecnica],
      description: `${g.derecho}: ${g.a.slice(0, 12).map(nombreDe).join(', ')}${g.a.length > 12 ? ` y ${g.a.length - 12} más` : ''}.`,
    });
  }

  const partida = [...dentro].filter((id) => /^S-1-5-21-[\d-]+-513$/.test(id)).map((id) => idDe.get(id)!).sort();
  return {
    assets, findings, edges,
    scenarios: partida.length ? [{ id: 'bh-usuario', name: 'Usuario del dominio comprometido', kind: 'identidad', assets: partida }] : [],
    summary: {
      totalComputers: [...d.nodos.values()].filter((n) => (n.tipo === 'equipo' || n.tipo === 'vm') && n.visto).length,
      totalUsers: usuarios.filter((n) => n.visto).length,
      totalGroups: [...d.nodos.values()].filter((n) => (n.tipo === 'grupo' || n.tipo === 'rol') && n.visto).length,
      domainControllers: dcs.length, kerberoastable: spn.length, asrepRoastable: asrep.length, unconstrainedDelegation: delegan.length,
      edgesCreated: edges.length + findings.reduce((s, f) => s + (f.leadsTo?.length ?? 0), 0),
      omitted: [...d.nodos.values()].filter((n) => n.visto && !dentro.has(n.id)).length,
      assumed: !conRelaciones,
    },
  };
}

export const parseBloodHoundJson = (jsonText: string): BloodHoundParseResult => parseBloodHound([jsonText]);
