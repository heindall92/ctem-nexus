"""Importador de BloodHound y AzureHound (traducción de frontend/src/engine/bloodhound.ts).

Mismo resultado que el motor local: lo comprueba shared/golden-bloodhound.json (backend/tests/test_parity.py).
"""
from __future__ import annotations

import json
import re
from typing import Any

Json = dict[str, Any]
MAX_IDENTIDADES = 1500
_PELIGROSAS = ("__proto__", "constructor", "prototype")


def _texto(v: object) -> str:
    """Texto de un valor de un fichero ajeno (aTexto en TS); un objeto o un nulo cuentan como vacío."""
    if isinstance(v, str):
        return v
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(int(v)) if float(v).is_integer() else str(v)
    if isinstance(v, list):
        return ",".join(_texto(x) for x in v if isinstance(x, (str, int, float)))
    return ""


def _obj(v: object) -> bool:
    return isinstance(v, dict)


def _lista(v: object) -> list[Json]:
    return [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []


def _cierto(v: object) -> bool:
    return v is True or _texto(v).lower() == "true" or (isinstance(v, (int, float)) and not isinstance(v, bool) and v == 1)


def _clave(v: object) -> str:
    return _texto(v).strip().upper()


def _primero(*vs: object) -> object:
    """El primer valor «con algo» (a || b || c en TS)."""
    for v in vs[:-1]:
        if v or isinstance(v, (dict, list)):
            return v
    return vs[-1]


def _definido(*vs: object) -> object:
    """El primer valor no nulo (a ?? b ?? c en TS)."""
    return next((v for v in vs if v is not None), None)


def huella(s: str) -> str:
    """FNV-1a de 32 bits en hexadecimal: identificadores estables entre importaciones."""
    h = 0x811C9DC5
    for c in s.encode("utf-8", errors="replace"):
        h = ((h ^ c) * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def clean_name(raw: str) -> str:
    return re.sub(r"@[^.]+.*$", "", re.sub(r"^[^\\]*\\", "", raw)).strip()


# Derecho: (nombre legible, técnica ATT&CK, severidad)
DERECHOS: dict[str, tuple[str, str, float]] = {
    "GenericAll": ("control total", "T1098", 8.8),
    "GenericWrite": ("escritura de atributos", "T1098", 8),
    "WriteDacl": ("cambio de permisos", "T1222.001", 8.8),
    "WriteOwner": ("cambio de propietario", "T1222.001", 8.8),
    "Owns": ("propiedad", "T1222.001", 8),
    "AllExtendedRights": ("todos los derechos extendidos", "T1098", 8.8),
    "ForceChangePassword": ("cambio de contraseña sin conocer la actual", "T1098", 8),
    "AddMember": ("alta de miembros", "T1098", 8),
    "AddSelf": ("alta de sí mismo como miembro", "T1098", 8),
    "AddKeyCredentialLink": ("credenciales de clave (shadow credentials)", "T1556", 8),
    "WriteSPN": ("escritura de SPN", "T1558.003", 7),
    "ReadLAPSPassword": ("lectura de contraseñas LAPS", "T1555", 7.5),
    "SyncLAPSPassword": ("lectura de contraseñas LAPS", "T1555", 7.5),
    "ReadGMSAPassword": ("lectura de contraseñas gMSA", "T1555", 7.5),
    "AddAllowedToAct": ("delegación basada en recursos", "T1558", 8),
    "WriteAccountRestrictions": ("delegación basada en recursos", "T1558", 8),
    "AllowedToAct": ("delegación basada en recursos", "T1558", 8),
    "AllowedToDelegate": ("delegación restringida", "T1558", 7.5),
    "DCSync": ("replicación del directorio (DCSync)", "T1003.006", 9.8),
    "AdminTo": ("administración local", "T1021.002", 7.5),
    "CanPSRemote": ("consola remota (WinRM)", "T1021.006", 6.5),
    "ExecuteDCOM": ("ejecución por DCOM", "T1021.003", 6.5),
    "HasSession": ("sesión abierta de otra cuenta", "T1003.001", 7.5),
    "HasSIDHistory": ("historial de SID", "T1134.005", 8),
    "ManageCA": ("administración de la entidad de certificación", "T1649", 8.8),
    "ManageCertificates": ("aprobación de certificados", "T1649", 8),
    "AZOwns": ("propiedad en Entra ID", "T1098", 8),
    "AZAddSecret": ("alta de credenciales en aplicaciones", "T1098.001", 8.8),
    "AZVMAdmin": ("administración de máquinas virtuales", "T1021", 7.5),
}
ESTRUCTURA = {
    "MemberOf": "Pertenece al grupo", "DCFor": "Controla el dominio", "Enroll": "Puede solicitar el certificado",
    "AZMemberOf": "Pertenece al grupo", "AZRunsAs": "La aplicación actúa como", "AZHasRole": "Tiene el rol", "AZGlobalAdmin": "Administra el inquilino",
    "SyncedToEntraUser": "Sincronizada con Entra ID", "SyncedToADUser": "Sincronizada con Active Directory", "AZManagedIdentity": "Usa la identidad administrada",
}
RID = {
    "512": "Administradores del dominio", "513": "Usuarios del dominio", "515": "Equipos del dominio", "516": "Controladores de dominio",
    "518": "Administradores de esquema", "519": "Administradores de empresas", "521": "Controladores de dominio de solo lectura", "544": "Administradores",
}
UNIVERSAL = {"S-1-5-11": "Usuarios autenticados", "S-1-1-0": "Todos"}
ROLES_TIER0 = ("62E90394-69F5-4237-9190-012177145E10", "E8611AB8-C189-46E8-94E1-60213AB1F814", "7BE44C8A-ADAF-4E2A-84D6-AB2649E08A13", "E00E864A-17C5-4A4B-9C06-F5B95A8D5BD8")
ROLES_APLICACIONES = ("9B895D92-2CD3-44C7-9D02-A6AC2D5EA5C3", "158C047A-C907-4556-B7EF-446551A6B5F7")
ROLES_VM = ("8E3AF657-A8FF-443C-A75C-2FE8C4BCB635", "B24988AC-6180-42A0-AB88-20F7382DD24C", "18D7D88D-D35E-4FB5-A5C3-7773C20A72D9", "9980E02C-C2BE-4D73-94E8-173B1DC7CF3C", "1C0163C0-47E6-4577-8991-EA5C82E286E4")
TIPOS = {
    "user": "usuario", "managedserviceaccount": "usuario", "group": "grupo", "computer": "equipo", "domain": "dominio", "certtemplate": "plantilla", "enterpriseca": "ca",
    "serviceprincipal": "servicio", "app": "servicio", "role": "rol", "tenant": "inquilino", "vm": "vm",
}


def _tipo_de(t: object) -> str:
    return TIPOS.get(re.sub(r"s$", "", re.sub(r"^az", "", _texto(t).lower())), "otro")


class Nodo:
    __slots__ = ("id", "tipo", "nombre", "tier0", "visto", "nube", "props")

    def __init__(self, id_: str, tipo: str, nombre: str, tier0: bool, visto: bool, nube: bool, props: Json) -> None:
        self.id, self.tipo, self.nombre, self.tier0, self.visto, self.nube, self.props = id_, tipo, nombre, tier0, visto, nube, props


def _nombre_de_sid(ident: str) -> str:
    for s, nombre in UNIVERSAL.items():
        if ident == s or ident.endswith(f"-{s}"):
            return nombre
    m = re.search(r"^S-1-.*-([0-9]+)$", ident)
    return (RID.get(m.group(1)) if m else None) or ident


def _es_tier0(ident: str, p: Json) -> bool:
    return (_cierto(p.get("highvalue")) or _cierto(p.get("isTierZero")) or "admin_tier_0" in _texto(p.get("system_tags"))
            or bool(re.search(r"^S-1-5-21-[0-9-]+-(512|516|518|519)$", ident)) or bool(re.search(r"(^|-)S-1-5-32-544$", ident)))


class Directorio:
    def __init__(self) -> None:
        self.nodos: dict[str, Nodo] = {}
        self.rel: dict[str, tuple[str, str, str]] = {}
        self.primarios: list[tuple[str, str]] = []
        self.nube = False

    def poner(self, crudo: object, tipo: str, nombre: str, props: Json | None = None, visto: bool = True) -> str:
        props = props if props is not None else {}
        ident = _clave(crudo)
        if not ident:
            return ""
        n = self.nodos.get(ident)
        if n is None:
            self.nodos[ident] = Nodo(ident, tipo, nombre or _nombre_de_sid(ident), _es_tier0(ident, props), visto, self.nube and not ident.startswith("S-1-"), props)
            return ident
        if visto and not n.visto:
            n.tipo, n.props, n.visto = tipo, props, True
            if nombre:
                n.nombre = nombre
        if n.tipo == "otro":
            n.tipo = tipo
        if _es_tier0(ident, props):
            n.tier0 = True
        return ident

    def une(self, de: str, a: str, derecho: str) -> None:
        if de and a and de != a:
            self.rel[f"{de}|{derecho}|{a}"] = (de, a, derecho)


# ───────────── Lectura de cada formato ─────────────

def _leer_sharphound(d: Directorio, items: list[Json], meta: str) -> None:
    for item in items:
        g = item.get
        props = next((p for p in (g("Properties"), g("properties")) if _obj(p)), item)
        nombre = _texto(_primero(props.get("name"), props.get("Name"), props.get("distinguishedname"))).strip()
        ident = _clave(_primero(g("ObjectIdentifier"), props.get("objectid"))) or _clave(nombre)
        if not ident or (not nombre and not g("ObjectIdentifier")):
            continue
        tipo = _tipo_de(meta)
        if tipo == "otro" and meta not in ("gpos", "ous", "containers", "aiacas", "rootcas", "ntauthstores", "issuancepolicies"):
            primario = _texto(_primero(props.get("PrimaryGroupSID"), props.get("primarygroupsid"), g("PrimaryGroupSID")))
            if isinstance(g("Members"), list):
                tipo = "grupo"
            elif any(v or isinstance(v, (dict, list)) for v in (props.get("operatingsystem"), props.get("OperatingSystem"), g("LocalGroups"), g("Sessions"))) or primario.endswith("-516") or "$" in nombre:
                tipo = "equipo"
            else:
                tipo = "usuario"
        if tipo == "otro":
            continue
        primario_crudo = _definido(props.get("PrimaryGroupSID"), props.get("primarygroupsid"), g("PrimaryGroupSID"))
        d.poner(ident, tipo, nombre, {**props, "IsDC": g("IsDC"), "PrimaryGroupSID": primario_crudo, "EnabledCertTemplates": g("EnabledCertTemplates")})

        def persona(x: Json) -> str:
            return d.poner(_definido(x.get("ObjectIdentifier"), x.get("MemberId")), _tipo_de(_definido(x.get("ObjectType"), x.get("MemberType"))), "", {}, False)

        for m in _lista(g("Members")):
            d.une(persona(m), ident, "MemberOf")
        primario = _clave(_definido(g("PrimaryGroupSID"), props.get("PrimaryGroupSID"), props.get("primarygroupsid")))
        if primario and tipo in ("usuario", "equipo"):
            d.primarios.append((ident, primario))
        for lg in _lista(g("LocalGroups")):
            g0 = f"{_texto(lg.get('ObjectIdentifier'))} {_texto(lg.get('Name'))}".upper()
            derecho = "AdminTo" if re.search(r"-544\b|^\S* ADMINISTRATORS@", g0, re.ASCII) else "CanPSRemote" if re.search(r"-580\b", g0, re.ASCII) else "ExecuteDCOM" if re.search(r"-562\b", g0, re.ASCII) else ""
            if derecho:
                for m in _lista(lg.get("Results")):
                    d.une(persona(m), ident, derecho)
        if _obj(g("LocalAdmins")):
            for m in _lista(g("LocalAdmins").get("Results")):
                d.une(persona(m), ident, "AdminTo")
        for k in ("Sessions", "PrivilegedSessions", "RegistrySessions"):
            s = g(k)
            for x in _lista(s.get("Results") if _obj(s) else s):
                d.une(ident, d.poner(x.get("UserSID"), "usuario", "", {}, False), "HasSession")
        for x in _lista(g("AllowedToDelegate")):
            d.une(ident, persona(x), "AllowedToDelegate")
        for x in _lista(g("AllowedToAct")):
            d.une(persona(x), ident, "AllowedToAct")
        for x in _lista(g("HasSIDHistory")):
            d.une(ident, persona(x), "HasSIDHistory")

        # Permisos (ACE). Replicar el directorio exige los dos derechos a la vez.
        replica: dict[str, set[str]] = {}
        for ace in [*_lista(g("Aces")), *_lista(g("aces"))]:
            derecho = _texto(_definido(ace.get("RightName"), ace.get("rightname")))
            de = d.poner(_definido(ace.get("PrincipalSID"), ace.get("PrincipalName")), _tipo_de(ace.get("PrincipalType")), _texto(ace.get("PrincipalName")), {}, False)
            if not de:
                continue
            if derecho in ("GetChanges", "GetChangesAll"):
                s2 = replica.setdefault(de, set())
                s2.add(derecho)
                if len(s2) == 2:
                    d.une(de, ident, "DCSync")
            elif tipo == "plantilla" if derecho == "Enroll" else derecho in DERECHOS:
                d.une(de, ident, derecho)
            elif tipo == "plantilla" and derecho in ("WritePKIEnrollmentFlag", "WritePKINameFlag"):
                d.une(de, ident, "GenericWrite")


def _leer_grafo(d: Directorio, g: Json) -> None:
    """Grafo exportado desde el explorador de BloodHound CE: { data: { nodes, edges } }."""
    ids: dict[str, str] = {}
    crudos = g["nodes"]
    nodos = [(_texto(n.get("id")), n) for n in _lista(crudos)] if isinstance(crudos, list) else [(k, n) for k, n in crudos.items() if _obj(n)]
    for k, n in nodos:
        p = n["properties"] if _obj(n.get("properties")) else {}
        ident = d.poner(
            _definido(n.get("objectId"), n.get("objectid"), p.get("objectid"), k), _tipo_de(_definido(n.get("kind"), n.get("type"))),
            _texto(_definido(n.get("label"), p.get("name"))), {**p, "isTierZero": _definido(n.get("isTierZero"), p.get("isTierZero"))},
        )
        if ident:
            ids[k] = ident
    for e in _lista(g["edges"]):
        de, a, k = ids.get(_texto(e.get("source"))), ids.get(_texto(e.get("target"))), _texto(_primero(e.get("kind"), e.get("label")))
        if de and a and (k in DERECHOS or k in ESTRUCTURA):
            d.une(de, a, k)


def _leer_azure(d: Directorio, items: list[Json]) -> None:
    """AzureHound: { data: [{ kind, data }], meta: { type: 'azure' } }."""
    d.nube = True
    datos = [(_texto(x.get("kind")), x["data"] if _obj(x.get("data")) else {}) for x in items]
    aplicaciones: dict[str, str] = {}
    roles: dict[str, str] = {}
    for kind, v in datos:
        g = v.get
        nombre = _texto(_primero(g("userPrincipalName"), g("displayName"), g("name")))
        if kind == "AZTenant":
            d.poner(_primero(g("tenantId"), g("id")), "inquilino", _texto(_primero(g("displayName"), g("defaultDomain"))), {"isTierZero": True})
        elif kind == "AZUser":
            ident = d.poner(g("id"), "usuario", nombre, v)
            sid = _clave(g("onPremisesSecurityIdentifier"))
            if sid:
                d.une(d.poner(sid, "usuario", "", {}, False), ident, "SyncedToEntraUser")
        elif kind == "AZGroup":
            d.poner(g("id"), "grupo", nombre, v)
        elif kind == "AZApp":
            ident = d.poner(g("id"), "servicio", f"{nombre} (aplicación)", v)
            if g("appId"):
                aplicaciones[_clave(g("appId"))] = ident
        elif kind == "AZServicePrincipal":
            d.poner(g("id"), "servicio", nombre, v)
        elif kind == "AZVM":
            d.poner(g("id"), "vm", nombre, v)
        elif kind == "AZRole":
            plantilla, inquilino = _clave(_primero(g("templateId"), g("id"))), _clave(g("tenantId"))
            k = f"{_clave(g('id'))}@{inquilino}"
            ident = d.poner(k, "rol", nombre, v)
            roles[k] = ident
            if plantilla in ROLES_TIER0:
                d.une(ident, d.poner(inquilino, "inquilino", _texto(g("tenantName")), {"isTierZero": True}, False), "AZGlobalAdmin")

    def otro(x: object) -> str:
        if not _obj(x):
            return ""
        return d.poner(x.get("id"), _tipo_de(_texto(x.get("@odata.type")).split(".")[-1]), _texto(_primero(x.get("userPrincipalName"), x.get("displayName"))), {}, False)

    for kind, v in datos:
        g = v.get
        if kind == "AZGroupMember":
            for m in _lista(g("members")):
                d.une(otro(m.get("member")), _clave(g("groupId")), "AZMemberOf")
        elif kind == "AZGroupOwner":
            for m in _lista(g("owners")):
                d.une(otro(m.get("owner")), _clave(g("groupId")), "AZOwns")
        elif kind == "AZAppOwner":
            for m in _lista(g("owners")):
                d.une(otro(m.get("owner")), aplicaciones.get(_clave(g("appId")), _clave(g("appId"))), "AZOwns")
        elif kind == "AZServicePrincipalOwner":
            for m in _lista(g("owners")):
                d.une(otro(m.get("owner")), _clave(g("servicePrincipalId")), "AZOwns")
        elif kind == "AZServicePrincipal":
            app = aplicaciones.get(_clave(g("appId")))
            if app:
                d.une(app, _clave(g("id")), "AZRunsAs")
        elif kind == "AZRoleAssignment":
            for r in _lista(g("roleAssignments")):
                # Solo asignaciones sobre todo el inquilino: una limitada a una unidad administrativa no da el control.
                if _texto(_primero(r.get("directoryScopeId"), "/")) != "/":
                    continue
                rol = roles.get(f"{_clave(_primero(r.get('roleDefinitionId'), g('roleDefinitionId')))}@{_clave(g('tenantId'))}")
                if rol:
                    d.une(d.poner(r.get("principalId"), "otro", "", {}, False), rol, "AZHasRole")
        elif kind == "AZVMRoleAssignment":
            for r in _lista(g("assignees")):
                asignado = r.get("assignee")
                p = asignado["properties"] if _obj(asignado) and _obj(asignado.get("properties")) else {}
                rol = _clave(_texto(_primero(r.get("roleDefinitionId"), p.get("roleDefinitionId"))).split("/")[-1])
                if rol in ROLES_VM:
                    d.une(d.poner(p.get("principalId"), "otro", "", {}, False), _clave(g("objectId")), "AZVMAdmin")
    # Una máquina con identidad administrada actúa como ella.
    for kind, v in datos:
        if kind == "AZVM" and _obj(v.get("identity")):
            p2 = _clave(v["identity"].get("principalId"))
            if p2:
                d.une(_clave(v.get("id")), d.poner(p2, "servicio", "", {}, False), "AZManagedIdentity")
    # Los roles que administran aplicaciones pueden hacerse con cualquiera de ellas.
    servicios = [n.id for n in d.nodos.values() if n.tipo == "servicio" and n.visto]
    for rol in roles.values():
        if not rol:
            continue
        p3 = d.nodos[rol].props
        if _clave(_primero(p3.get("templateId"), p3.get("id"))) in ROLES_APLICACIONES:
            for s in servicios:
                d.une(rol, s, "AZAddSecret")


def _sin_peligrosas(pares: list[tuple[str, Any]]) -> Json:
    return {k: v for k, v in pares if k not in _PELIGROSAS}


def _leer(d: Directorio, texto: str) -> None:
    d.nube = False
    try:
        parsed = json.loads(texto, object_pairs_hook=_sin_peligrosas)
    except (ValueError, RecursionError):
        parsed = None
    if not isinstance(parsed, (dict, list)):
        raise ValueError("El archivo no es un JSON válido de BloodHound.")
    raiz = parsed if isinstance(parsed, dict) else {}
    grafo = next((x for x in (raiz.get("data"), raiz) if _obj(x) and isinstance(x.get("nodes"), (dict, list)) and isinstance(x.get("edges"), list)), None)
    if grafo is not None:
        _leer_grafo(d, grafo)
        return
    crudos = parsed if isinstance(parsed, list) else next((raiz[k] for k in ("data", "computers", "users") if isinstance(raiz.get(k), list) and raiz[k]), None)
    items = _lista(crudos)
    if not items:
        raise ValueError("No se encontraron objetos de Active Directory en el archivo JSON (data/computers/users).")
    meta = _texto(raiz["meta"].get("type")).lower() if _obj(raiz.get("meta")) else ""
    if meta == "azure" or any(_texto(x.get("kind")).startswith("AZ") and _obj(x.get("data")) for x in items):
        _leer_azure(d, items)
    else:
        _leer_sharphound(d, items, meta)


# ───────────── Del directorio al proyecto ─────────────

TIPO_ACTIVO = {
    "usuario": "identidad", "grupo": "grupo", "equipo": "servidor", "dominio": "controlador_dominio", "plantilla": "plantilla", "ca": "pki",
    "servicio": "cuenta_servicio", "rol": "grupo", "inquilino": "nube", "vm": "servidor", "otro": "identidad",
}
PREFIJO = {"usuario": "usr", "grupo": "grp", "equipo": "comp", "dominio": "dom", "plantilla": "tpl", "ca": "ca", "servicio": "svc", "rol": "rol", "inquilino": "ten", "vm": "vm", "otro": "obj"}


def _so(n: Nodo) -> str:
    return _texto(_primero(n.props.get("operatingsystem"), n.props.get("OperatingSystem"))).lower()


def _es_dc(n: Nodo) -> bool:
    if isinstance(n.props.get("IsDC"), bool):
        return n.props["IsDC"]
    return _texto(n.props.get("PrimaryGroupSID")).endswith("-516") or "domain controller" in _so(n) or "DC" in n.nombre.upper()


def _numero(v: object) -> float:
    try:
        return float(_texto(v) or 0)
    except ValueError:
        return 0


def parse_bloodhound(textos: list[str]) -> Json:
    """Lee uno o varios ficheros y devuelve activos, hallazgos y relaciones listos para el proyecto."""
    d = Directorio()
    for t in textos:
        _leer(d, t)

    con_relaciones = bool(d.rel)
    if con_relaciones:
        for de, a in d.primarios:
            if a in d.nodos or a.endswith("-513"):
                d.une(de, d.poner(a, "grupo", "", {}, False), "MemberOf")
    dcs = [n for n in d.nodos.values() if n.tipo == "equipo" and n.visto and _es_dc(n)]
    dominios = [n for n in d.nodos.values() if n.tipo == "dominio" and n.visto]
    for n in [*dominios, *dcs]:
        n.tier0 = True
    for n in dcs:
        for x in dominios:
            if n.id.startswith(f"{x.id}-"):
                d.une(n.id, x.id, "DCFor")

    # Plantillas ESC1: el solicitante elige la identidad, sirve para autenticarse, sin aprobación y publicada.
    publicadas: set[str] = set()
    hay_ca = False
    for n in d.nodos.values():
        if n.tipo == "ca" and isinstance(n.props.get("EnabledCertTemplates"), list):
            hay_ca = True
            publicadas.update(_clave(t.get("ObjectIdentifier")) for t in _lista(n.props["EnabledCertTemplates"]))
    esc1 = [
        n for n in d.nodos.values()
        if n.tipo == "plantilla" and _cierto(n.props.get("enrolleesuppliessubject")) and _cierto(n.props.get("authenticationenabled"))
        and not _cierto(n.props.get("requiresmanagerapproval")) and not _numero(n.props.get("authorizedsignatures")) > 0 and (not hay_ca or n.id in publicadas)
    ]

    def habilitado(n: Nodo) -> bool:
        return n.tipo == "usuario" and n.visto and n.props.get("enabled") is not False

    def roast(n: Nodo, *ks: str) -> bool:
        return habilitado(n) and any(_cierto(n.props.get(k)) for k in ks)

    def tiene_spn(n: Nodo) -> bool:
        s = n.props.get("serviceprincipalnames")
        return roast(n, "hasspn", "HasSPN") or (habilitado(n) and isinstance(s, list) and len(s) > 0)

    usuarios = [n for n in d.nodos.values() if n.tipo == "usuario"]
    spn = [n for n in usuarios if tiene_spn(n) and not re.search(r"^KRBTGT(@|$)", n.nombre, re.IGNORECASE)]
    asrep = [n for n in usuarios if roast(n, "dontreqpreauth", "DontReqPreauth")]
    sin_clave = [n for n in usuarios if roast(n, "passwordnotreqd", "PasswordNotReqd")]
    delegan = [
        n for n in d.nodos.values()
        if n.tipo == "equipo" and n.visto and not _es_dc(n) and (_cierto(n.props.get("unconstraineddelegation")) or _cierto(n.props.get("UnconstrainedDelegation")))
    ]
    con_delegacion = {n.id for n in delegan}

    def cima(n: Nodo) -> str | None:
        """El Tier 0 al que da acceso lo que compromete el dominio entero: el dominio si está; si no, un controlador."""
        def mismo(xs: list[Nodo]) -> Nodo | None:
            raiz = re.sub(r"-[0-9]+$", "", n.id)
            return (next((x for x in xs if n.id.startswith(f"{x.id}-")), None)
                    or next((x for x in xs if re.sub(r"-[0-9]+$", "", x.id) == raiz), None) or (xs[0] if xs else None))
        x = mismo(dominios) or mismo(dcs)
        return x.id if x else None

    def usuarios_de(n: Nodo) -> str | None:
        m = re.search(r"^(S-1-5-21-[0-9-]+)-[0-9]+$", n.id)
        return d.poner(f"{m.group(1)}-513", "grupo", "", {}, False) if m else None

    mov: list[tuple[str, Nodo, list[str], str | None]] = []

    def paso(clase: str, n: Nodo) -> None:
        if not con_relaciones:
            mov.append((clase, n, [dcs[0].id] if dcs and dcs[0].id != n.id else [], None))
            return
        g = usuarios_de(n)
        mov.append((clase, n, [n.id] if g else [], g))
        if g:
            d.une(g, n.id, f"~{clase}")

    for clase, ns in (("KERB", spn), ("ASREP", asrep), ("NOPWD", sin_clave)):
        for n in ns:
            paso(clase, n)
    for n in delegan:
        t = cima(n) if con_relaciones else (dcs[0].id if dcs else None)
        mov.append(("DEL", n, [t] if t else [], None))
        if t:
            d.une(n.id, t, "~DEL")
    for n in esc1:
        t = cima(n)
        mov.append(("ESC1", n, [t] if t else [], None))
        if t:
            d.une(n.id, t, "~ESC1")
    # Todo usuario del dominio es, además, un usuario autenticado.
    for n in list(d.nodos.values()):
        if n.tipo == "grupo" and re.search(r"^S-1-5-21-[0-9-]+-513$", n.id):
            for x in list(d.nodos.values()):
                if re.search(r"(^|-)(S-1-5-11|S-1-1-0)$", x.id):
                    d.une(n.id, x.id, "MemberOf")

    # Qué se importa: equipos y cuentas con hallazgo, siempre; de lo demás, lo que lleva a un objetivo, de cerca a lejos.
    entra: dict[str, list[str]] = {}
    for de, a, _ in d.rel.values():
        entra.setdefault(a, []).append(de)
    dist: dict[str, int] = {}
    cola: list[str] = []
    for n in sorted(d.nodos.values(), key=lambda n: n.id):
        if n.tier0:
            dist[n.id] = 0
            cola.append(n.id)
    for x in cola:
        for p in entra.get(x, []):
            if p not in dist:
                dist[p] = dist[x] + 1
                cola.append(p)
    fijos = {n.id for n in d.nodos.values() if n.tipo in ("equipo", "dominio", "inquilino") and n.visto} | {m[1].id for m in mov}
    resto = [n for n in d.nodos.values() if n.id not in fijos and n.id in dist]
    resto.sort(key=lambda n: (n.id not in entra and not n.tier0, dist[n.id], n.id))
    dentro = fijos | {n.id for n in resto[:MAX_IDENTIDADES]}

    # Activos, con identificador estable.
    id_de: dict[str, str] = {}
    usados: set[str] = set()
    assets: list[Json] = []
    for n in d.nodos.values():
        if n.id not in dentro:
            continue
        llano = re.sub(r"[^a-z0-9]", "_", n.nombre.lower())
        aid = f"bh_{PREFIJO[n.tipo]}_{llano[:30]}"
        if len(llano) > 30 or aid in usados or n.tipo in ("servicio", "rol"):
            aid = f"bh_{PREFIJO[n.tipo]}_{llano[:21]}_{huella(n.id)}"
        usados.add(aid)
        id_de[n.id] = aid
        dc, servidor = n.tipo == "equipo" and _es_dc(n), "server" in _so(n)
        if dc:
            tipo = "controlador_dominio"
        elif n.tipo == "equipo":
            tipo = "servidor" if servidor or n.tier0 else "estacion"
        elif n.tipo == "usuario" and tiene_spn(n):
            tipo = "cuenta_servicio"
        else:
            tipo = TIPO_ACTIVO[n.tipo]
        admin = _cierto(n.props.get("admincount"))
        if n.tipo == "equipo":
            crit = 5 if dc else 4 if n.tier0 else 3 if servidor else 2
        elif n.tier0 and n.tipo != "usuario":
            crit = 5
        else:
            crit = 4 if n.tier0 or admin or n.tipo == "ca" else 2 if n.tipo == "grupo" else 3
        tags = ["EntraID" if n.nube else "ActiveDirectory"]
        if n.tipo not in ("equipo", "vm", "inquilino"):
            tags.append("Identidad")
        if n.tier0:
            tags.append("Tier-0")
        if dc:
            tags.append("Controlador de Dominio")
        if n.id in con_delegacion:
            tags.append("Delegación")
        if admin:
            tags.append("AdminCount")
        nombre = clean_name(n.nombre) or n.nombre
        visible = {"usuario": f"Cuenta: {nombre}", "dominio": f"Dominio {n.nombre}", "plantilla": f"Plantilla {nombre}", "rol": f"Rol {nombre}"}.get(n.tipo, nombre)
        assets.append({
            "id": aid, "name": visible[:120], "type": tipo, "ip": "",
            "owner": "Administración de Sistemas / AD" if n.tipo == "equipo" else "Identidad en la nube" if n.nube else "Directorio Activo",
            "criticality": crit, "internetExposed": False, "tags": tags[:6],
        })

    def nombre_de(ident: str) -> str:
        return clean_name(d.nodos[ident].nombre) or d.nodos[ident].nombre

    findings: list[Json] = []
    base = {"cve": None, "kev": False, "status": "abierto", "sources": ["bloodhound"], "epss": None}
    for clase, n, a, origen in mov:
        quien = nombre_de(n.id)
        edge_from = id_de.get(origen) if origen else None
        comun = {**base, "id": f"BH-{clase}-{huella(n.id)}", "assetId": id_de[n.id], "edgeFrom": edge_from, "leadsTo": [] if origen and not edge_from else [id_de[x] for x in a if x in id_de]}
        findings.append({**comun, **{
            "KERB": {"title": f"Cuenta susceptible a Kerberoasting: {quien}", "kind": "identidad", "cvss": 7.8, "exploitPublic": True, "remediation": "kerberoast", "technique": "Kerberoasting (T1558.003)", "attack": ["T1558.003"], "description": f"Cuenta con SPN: cualquier usuario del dominio puede pedir su ticket TGS e intentar romperlo sin conexión. ({n.nombre})"},
            "ASREP": {"title": f"Autenticación previa deshabilitada (AS-REP Roasting): {quien}", "kind": "identidad", "cvss": 7.5, "exploitPublic": True, "remediation": "asrep_roast", "technique": "AS-REP Roasting (T1558.004)", "attack": ["T1558.004"], "description": f"No exige autenticación previa de Kerberos: se puede pedir su AS-REP e intentar romperlo sin conexión. ({n.nombre})"},
            "NOPWD": {"title": f"Contraseña no obligatoria en {quien}", "kind": "configuracion", "cvss": 7, "exploitPublic": False, "remediation": "weak_credentials", "technique": "Cuenta sin contraseña obligatoria", "attack": ["T1078.002"], "description": f"El atributo PASSWD_NOTREQD está activo. ({n.nombre})"},
            "DEL": {"title": f"Delegación sin restricciones en {quien}", "kind": "identidad", "cvss": 8.5, "exploitPublic": True, "remediation": "unconstrained_delegation", "technique": "Delegación sin restricciones (T1558)", "attack": ["T1558"], "description": f"El equipo puede guardar los TGT de quien se autentica en él. ({n.nombre})"},
            "ESC1": {"title": f"ADCS ESC1: la plantilla {quien} permite elegir la identidad del certificado", "kind": "configuracion", "cvss": 9, "exploitPublic": True, "remediation": "adcs_esc1", "technique": "ADCS ESC1 (T1649)", "attack": ["T1649"], "description": f"Quien puede solicitarla obtiene un certificado a nombre de cualquier cuenta. ({n.nombre})"},
        }[clase]})

    # Relaciones: pertenencias como aristas conocidas; permisos, administradores y sesiones, como hallazgos por origen.
    edges: list[Json] = []
    grupos: dict[str, tuple[str, str, list[str]]] = {}
    for de, a, derecho in sorted(d.rel.values(), key=lambda r: (r[0], r[2], r[1])):
        # Desde el Tier 0 hacia fuera no hay nada que ganar: ya se ha llegado.
        if de not in dentro or a not in dentro or a not in dist or derecho[0] == "~" or (d.nodos[de].tier0 and not (d.nodos[a].tier0 and derecho in ESTRUCTURA)):
            continue
        if derecho in ESTRUCTURA:
            edges.append({"id": f"bh_{huella(f'{de}|{derecho}|{a}')}", "from": id_de[de], "to": id_de[a], "technique": ESTRUCTURA[derecho], "certain": True})
            continue
        grupos.setdefault(f"{de}|{derecho}", (de, derecho, []))[2].append(a)
    for k, (de, derecho, destinos) in grupos.items():
        texto, tecnica, cvss = DERECHOS[derecho]
        quien = nombre_de(de)
        sobre = nombre_de(destinos[0]) if len(destinos) == 1 else f"{len(destinos)} objetos"
        sesion = derecho == "HasSession"
        findings.append({
            **base, "id": f"BH-ACL-{huella(k)}", "title": (f"Sesión abierta en {quien}: {sobre}" if sesion else f"{quien}: {texto} sobre {sobre}")[:200], "kind": "identidad", "cvss": cvss, "exploitPublic": True,
            "assetId": id_de[de], "edgeFrom": None, "leadsTo": [id_de[a] for a in destinos], "remediation": "ad_hygiene",
            "technique": f"{'Robo de credenciales en memoria' if sesion else f'Abuso de permisos: {derecho}'} ({tecnica})", "attack": [tecnica],
            "description": f"{derecho}: {', '.join(nombre_de(a) for a in destinos[:12])}{f' y {len(destinos) - 12} más' if len(destinos) > 12 else ''}.",
        })

    partida = sorted(id_de[x] for x in dentro if re.search(r"^S-1-5-21-[0-9-]+-513$", x))
    return {
        "assets": assets, "findings": findings, "edges": edges,
        "scenarios": [{"id": "bh-usuario", "name": "Usuario del dominio comprometido", "kind": "identidad", "assets": partida}] if partida else [],
        "summary": {
            "totalComputers": sum(1 for n in d.nodos.values() if n.tipo in ("equipo", "vm") and n.visto),
            "totalUsers": sum(1 for n in usuarios if n.visto),
            "totalGroups": sum(1 for n in d.nodos.values() if n.tipo in ("grupo", "rol") and n.visto),
            "domainControllers": len(dcs), "kerberoastable": len(spn), "asrepRoastable": len(asrep), "unconstrainedDelegation": len(delegan),
            "edgesCreated": len(edges) + sum(len(f["leadsTo"]) for f in findings),
            "omitted": sum(1 for n in d.nodos.values() if n.visto and n.id not in dentro),
            "assumed": not con_relaciones,
        },
    }
