"""Fase 2 · Descubrimiento: ingesta de hallazgos en CSV y escaneos de red Nmap (XML)."""
from __future__ import annotations

import csv
import io
import ipaddress
import json
import re
from typing import Optional

import defusedxml.ElementTree as ET
from defusedxml import DefusedXmlException, DTDForbidden
from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from ..importadores.bloodhound import huella, parse_bloodhound

router = APIRouter(prefix="/api/v1/discovery", tags=["2 · Descubrimiento"])

TRUE = {"1", "true", "si", "sí", "yes", "y", "s", "x"}
CVE_RE = re.compile(r"CVE-\d{4}-\d{4,7}", re.IGNORECASE)


class CsvImport(BaseModel):
    csv: str = Field(max_length=5_000_000)


class NmapXmlImport(BaseModel):
    xml: str = Field(max_length=20_000_000)


def _is_private_ip(ip_str: str) -> bool:
    """Verifica si la IP pertenece a rangos privados o de bucle local."""
    try:
        ip = ipaddress.ip_address(ip_str)
        return ip.is_private or ip.is_loopback or ip.is_link_local
    except ValueError:
        return False


def _infer_subnet(ip_str: str) -> Optional[str]:
    """Infiere una subred /24 típica para IPv4 para sugerir rangos de alcance."""
    try:
        ip = ipaddress.ip_address(ip_str)
        if ip.version == 4:
            net = ipaddress.IPv4Network(f"{ip_str}/24", strict=False)
            return str(net)
    except ValueError:
        pass
    return None


MAX_UPLOAD = 20_000_000


def _leer_xml(content: bytes):
    """Analiza el XML sin entidades ni DTD interna o externa (XXE, «billion laughs»), en cualquier codificación.

    Un simple `<!DOCTYPE nmaprun>` sí se admite: es lo que emite Nmap."""
    parser = ET.DefusedXMLParser(forbid_dtd=False, forbid_entities=True, forbid_external=True)

    def doctype(nombre, sysid, pubid, interna):
        if sysid or pubid or interna:
            raise DTDForbidden(nombre, sysid, pubid)

    parser.parser.StartDoctypeDeclHandler = doctype
    parser.feed(content)
    return parser.close()


async def leer_limitado(file: UploadFile) -> bytes:
    content = await file.read(MAX_UPLOAD + 1)
    if len(content) > MAX_UPLOAD:
        raise HTTPException(status_code=413, detail="El archivo supera el máximo de 20 MB.")
    return content


def parse_nmap_xml_content(content: bytes | str) -> dict:
    """Parsea el reporte XML de Nmap y genera activos y hallazgos compatibles con CTEM-Nexus."""
    if isinstance(content, str):
        content = content.encode("utf-8")
    try:
        root = _leer_xml(content)
    except DefusedXmlException:
        raise HTTPException(status_code=400, detail="El XML declara entidades o una DTD: se rechaza por seguridad.")
    except (ET.ParseError, ValueError, LookupError):
        raise HTTPException(status_code=400, detail="El archivo XML proporcionado no es válido o está corrupto.")

    assets = []
    findings = []
    discovered_subnets = set()

    for host_idx, host in enumerate(root.findall("host"), start=1):
        status = host.find("status")
        if status is not None and status.get("state") != "up":
            continue

        # Dirección IP (IPv4 preferente, IPv6 como alternativa)
        addr_tag = host.find("address[@addrtype='ipv4']")
        if addr_tag is None:
            addr_tag = host.find("address[@addrtype='ipv6']")
        if addr_tag is None:
            addr_tag = host.find("address")

        ip_addr = addr_tag.get("addr") if addr_tag is not None else ""
        if not ip_addr:
            continue

        subnet = _infer_subnet(ip_addr)
        if subnet:
            discovered_subnets.add(subnet)

        # Hostname
        hostname = ip_addr
        hostnames_tag = host.find("hostnames")
        if hostnames_tag is not None:
            for hn in hostnames_tag.findall("hostname"):
                val = hn.get("name")
                if val:
                    hostname = val
                    break

        # Puertos y servicios
        open_ports: list[str] = []
        port_numbers: list[int] = []
        detected_cves: set[str] = set()

        ports_tag = host.find("ports")
        if ports_tag is not None:
            for port in ports_tag.findall("port"):
                state = port.find("state")
                if state is not None and state.get("state") == "open":
                    port_id_raw = port.get("portid", "0")
                    proto = port.get("protocol", "tcp")
                    try:
                        p_num = int(port_id_raw)
                    except ValueError:
                        p_num = 0
                    port_numbers.append(p_num)

                    svc = port.find("service")
                    svc_name = svc.get("name", "") if svc is not None else ""
                    svc_product = svc.get("product", "") if svc is not None else ""

                    tag = f"{proto}:{p_num}"
                    if svc_name:
                        tag += f"/{svc_name}"
                    open_ports.append(tag)

                    # Búsqueda de CVEs en scripts (NSE: vulners, vulscan, etc.)
                    for script in port.findall("script"):
                        output_txt = script.get("output", "")
                        for match in CVE_RE.findall(output_txt):
                            detected_cves.add(match.upper())

        # Inferencia de rol arquitectónico y criticidad (CTEM)
        is_dc = any(p in port_numbers for p in (88, 389, 636)) or any("ldap" in p or "kerberos" in p for p in open_ports)
        is_db = any(p in port_numbers for p in (1433, 1521, 3306, 5432, 27017, 6379))
        is_web = any(p in port_numbers for p in (80, 443, 8080, 8443, 8000, 5000)) or any("http" in p for p in open_ports)
        is_exposed = not _is_private_ip(ip_addr)

        if is_dc:
            asset_type = "controlador_dominio"
            criticality = 5  # Activo crítico por excelencia
        elif is_db:
            asset_type = "base_datos"
            criticality = 4
        elif is_exposed:
            asset_type = "perimetro"
            criticality = 4
        elif is_web:
            asset_type = "aplicacion_web"
            criticality = 3
        elif any(p in port_numbers for p in (22, 3389, 445)):
            asset_type = "servidor"
            criticality = 3
        else:
            asset_type = "estacion"
            criticality = 2

        asset_id = f"nmap_{ip_addr.replace('.', '_').replace(':', '_')}"
        asset_obj = {
            "id": asset_id,
            "name": hostname,
            "type": asset_type,
            "ip": ip_addr,
            "owner": "TI / Operaciones",
            "criticality": criticality,
            "internetExposed": is_exposed,
            "tags": open_ports[:8],
        }
        assets.append(asset_obj)

        # Generación de hallazgos asociados al activo
        # 1. CVEs descubiertos mediante scripts NSE
        for cve in sorted(detected_cves):
            finding_id = f"F-NMAP-{huella(f'{ip_addr}|{cve}')}"
            findings.append({
                "id": finding_id,
                "title": f"Vulnerabilidad {cve} en {hostname}",
                "kind": "cve",
                "cve": cve,
                "cvss": 7.5,
                "epss": None,
                "kev": False,
                "exploitPublic": True,
                "assetId": asset_id,
                "status": "abierto",
                "remediation": "parchear-vulnerabilidad",
                "description": f"Vulnerabilidad detectada mediante NSE en el activo {ip_addr}.",
                "leadsTo": [],
            })

        # 2. Protocolos inseguros en texto claro
        if 23 in port_numbers:
            findings.append({
                "id": f"F-NMAP-TELNET-{huella(ip_addr)}",
                "title": f"Servicio Telnet sin cifrar en {hostname}",
                "kind": "configuracion",
                "cve": None,
                "cvss": 7.5,
                "epss": None,
                "kev": False,
                "exploitPublic": False,
                "assetId": asset_id,
                "status": "abierto",
                "remediation": "desactivar-telnet",
                "description": f"El puerto 23/TCP transmite credenciales en texto plano en {ip_addr}.",
                "leadsTo": [],
            })

        # 3. Exposición de SMB en hosts no controladores
        if 445 in port_numbers and not is_dc:
            findings.append({
                "id": f"F-NMAP-SMB-{huella(ip_addr)}",
                "title": f"Puerto SMB expuesto en {hostname}",
                "kind": "configuracion",
                "cve": None,
                "cvss": 6.0,
                "epss": None,
                "kev": False,
                "exploitPublic": False,
                "assetId": asset_id,
                "status": "abierto",
                "remediation": "firma-smb",
                "description": f"Servicio SMB 445/TCP activo en {ip_addr}. Requiere verificar firma SMB y cifrado.",
                "leadsTo": [],
            })

    ranges = [{"id": f"r-nmap-{huella(cidr)}", "cidr": cidr, "label": f"Subred descubierta {cidr}", "inScope": True} for cidr in sorted(discovered_subnets)]

    return {
        "message": f"Escaneo de Nmap procesado: {len(assets)} activos y {len(findings)} hallazgos.",
        "total_hosts_activos": len(assets),
        "total_hallazgos": len(findings),
        "assets": assets,
        "findings": findings,
        "ranges": ranges,
    }


@router.post("/import-csv")
def import_csv(req: CsvImport) -> dict:
    """Convierte un CSV (separador , o ;) en hallazgos con el formato de la interfaz."""
    text = req.csv.lstrip("\ufeff")
    first = text.splitlines()[0] if text else ""
    sep = ";" if first.count(";") > first.count(",") else ","
    rows = list(csv.DictReader(io.StringIO(text), delimiter=sep))
    findings, rejected = [], 0
    for i, r in enumerate(rows):
        r = {(k or "").strip(): (v or "").strip() for k, v in r.items()}
        title = r.get("title") or r.get("titulo") or r.get("cve")
        if not title:
            rejected += 1
            continue
        try:
            cvss = min(10.0, max(0.0, float((r.get("cvss") or "5").replace(",", "."))))
        except ValueError:
            cvss = 5.0
        epss_raw = (r.get("epss") or "").replace(",", ".")
        try:
            epss = float(epss_raw) if epss_raw else None
            if epss is not None and epss > 1:
                epss = epss / 100
        except ValueError:
            epss = None
        findings.append({
            "id": r.get("id") or f"IMP-{i + 1:03d}",
            "title": title,
            "kind": r.get("kind") or ("cve" if r.get("cve") else "configuracion"),
            "cve": (r.get("cve") or "").upper() or None,
            "cvss": cvss,
            "epss": epss,
            "kev": (r.get("kev") or "").lower() in TRUE,
            "exploitPublic": (r.get("exploitPublic") or r.get("exploit") or "").lower() in TRUE,
            "assetId": r.get("assetId") or r.get("activo") or "",
            "status": r.get("status") or "abierto",
            "remediation": r.get("remediation") or "",
            "technique": r.get("technique") or None,
            "edgeFrom": r.get("edgeFrom") or None,
            "leadsTo": [x.strip() for x in (r.get("leadsTo") or "").split(";") if x.strip()],
        })
    return {"findings": findings, "rejected": rejected}


@router.post("/import-nmap")
def import_nmap_json(req: NmapXmlImport) -> dict:
    """Convierte el contenido XML de Nmap enviado como texto JSON en activos y hallazgos."""
    return parse_nmap_xml_content(req.xml)


@router.post("/nmap/upload")
async def upload_nmap_scan(file: UploadFile = File(...)) -> dict:
    """Recibe un archivo XML de Nmap mediante formulario multipart y devuelve activos y hallazgos."""
    if not (file.filename or "").lower().endswith(".xml"):
        raise HTTPException(status_code=400, detail="El archivo debe tener extensión .xml generado por Nmap (-oX).")
    try:
        content = await leer_limitado(file)
        return parse_nmap_xml_content(content)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail="Error interno procesando el archivo.") from e


def _bloodhound(textos: list[str]) -> dict:
    try:
        r = parse_bloodhound(textos)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    n, m = len(r["assets"]), len(r["findings"])
    return {"message": f"BloodHound procesado: {n} objetos y {m} hallazgos.", **r, "total_activos": n, "total_hallazgos": m}


@router.post("/import-bloodhound")
def import_bloodhound_json(req: dict) -> dict:
    """Convierte el JSON de BloodHound o AzureHound enviado en el cuerpo en activos, hallazgos y relaciones."""
    return _bloodhound([json.dumps(req)])


@router.post("/bloodhound/upload")
async def upload_bloodhound_file(file: list[UploadFile] = File(...)) -> dict:
    """Recibe uno o varios JSON de SharpHound, BloodHound CE o AzureHound y devuelve el directorio procesado."""
    if any(not (f.filename or "").lower().endswith(".json") for f in file):
        raise HTTPException(status_code=400, detail="El archivo debe tener extensión .json (SharpHound / BloodHound).")
    return _bloodhound([(await leer_limitado(f)).decode("utf-8-sig", errors="replace") for f in file])
