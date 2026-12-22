"""La puerta de la API: token, origen, Host, tamaño, ritmo, y que nada de esto dependa de cada punto de entrada."""
import subprocess
import sys

import httpx
import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app import main
from app.main import TOKEN, app
from app.proteccion import Proteccion, nuevo_token

from .conftest import cliente

RUTAS = [(m.upper(), ruta) for ruta, ms in app.openapi()["paths"].items() for m in ms] + [("POST", "/api/discovery/nmap/upload")]


def test_hay_puntos_de_entrada_que_comprobar():
    assert len(RUTAS) == 12


@pytest.mark.parametrize("metodo,ruta", RUTAS + [("GET", "/docs"), ("GET", "/openapi.json"), ("GET", "/no-existe")])
def test_sin_token_o_con_otro_todo_es_401(metodo, ruta):
    for cab in ({}, {"Authorization": "Bearer otro"}, {"Authorization": f"Basic {TOKEN}"}, {"Authorization": "Bearer ñ".encode("latin1")}):
        r = TestClient(app, base_url="http://127.0.0.1", client=("127.0.0.1", 1)).request(metodo, ruta, headers=cab)
        assert r.status_code == 401
        assert r.headers["www-authenticate"] == "Bearer"


def test_otro_equipo_no_entra_ni_con_el_token():
    r = TestClient(app, base_url="http://127.0.0.1", client=("192.168.1.20", 1)).get("/health", headers={"Authorization": f"Bearer {TOKEN}"})
    assert r.status_code == 403


@pytest.mark.parametrize("host,estado", [("127.0.0.1:8000", 200), ("localhost", 200), ("[::1]:8000", 200), ("malo.example", 421), ("127.0.0.1.malo.example:8000", 421), ("", 421)])
def test_host_ajeno_se_rechaza_dns_rebinding(host, estado):
    assert cliente(app).get("/health", headers={"Host": host}).status_code == estado


def test_cors_no_admite_null_ni_otras_webs_y_si_el_desarrollo_local():
    pre = {"Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type"}
    for origen in ("null", "https://malo.example"):
        r = cliente(app).options("/api/v1/prioritize", headers={"Origin": origen, **pre})
        assert "access-control-allow-origin" not in r.headers
    r = cliente(app).options("/api/v1/prioritize", headers={"Origin": "http://localhost:5173", **pre})
    assert r.status_code == 200 and "authorization" in r.headers["access-control-allow-headers"].lower()
    # El rechazo por token también lleva CORS: si no, la interfaz vería «sin conexión» en vez del motivo.
    r = cliente(app, token="malo").get("/health", headers={"Origin": "http://localhost:5173"})
    assert r.status_code == 401 and r.headers["access-control-allow-origin"] == "http://localhost:5173"


def _mini(**kw):
    a = FastAPI()

    @a.post("/eco")
    async def eco(req: Request):
        return {"n": len(await req.body())}

    @a.post("/json")
    def con_json(req: dict):
        return req

    a.add_middleware(Proteccion, token="t" * 32, **kw)
    return TestClient(a, base_url="http://127.0.0.1", client=("127.0.0.1", 1), headers={"Authorization": f"Bearer {'t' * 32}"})


@pytest.mark.parametrize("ruta", ["/eco", "/json"])
def test_limite_de_tamano_tambien_por_trozos(ruta):
    c = _mini(max_cuerpo=1000)
    assert c.post(ruta, content=b"x" * 1001).status_code == 413

    def trozos():
        for _ in range(20):
            yield b"x" * 100

    r = c.post(ruta, content=trozos())
    assert r.status_code == 413 and "máximo" in r.json()["detail"]
    assert c.post("/eco", content=b"x" * 1000).json() == {"n": 1000}


def test_limite_de_ritmo_tambien_probando_tokens():
    ahora = [0.0]
    c = _mini(max_por_minuto=5, reloj=lambda: ahora[0])
    assert [c.post("/eco", headers={"Authorization": "Bearer x"}).status_code for _ in range(5)] == [401] * 5
    r = c.post("/eco")
    assert r.status_code == 429 and 1 <= int(r.headers["retry-after"]) <= 61
    ahora[0] = 61
    assert c.post("/eco").status_code == 200


def test_el_token_es_largo_distinto_cada_vez_y_no_admite_uno_corto(monkeypatch):
    monkeypatch.delenv("CTEM_API_TOKEN", raising=False)
    assert len(nuevo_token()) >= 43 and nuevo_token() != nuevo_token()
    monkeypatch.setenv("CTEM_API_TOKEN", "corto")
    with pytest.raises(RuntimeError):
        nuevo_token()
    monkeypatch.setenv("CTEM_API_TOKEN", "x" * 24)
    assert nuevo_token() == "x" * 24


def test_la_pagina_se_sirve_sin_token_y_no_lo_contiene():
    r = TestClient(app, base_url="http://127.0.0.1", client=("127.0.0.1", 1)).get("/")
    assert r.status_code == 200 and "CTEM-Nexus" in r.text and TOKEN not in r.text
    assert r.headers["x-frame-options"] == "DENY"
    assert main._PAGINA.name == "ctem-nexus.html"


@pytest.mark.parametrize("codificacion", ["utf-8", "utf-16", "utf-16-le", "utf-16-be"])
def test_xml_con_entidades_se_rechaza_en_cualquier_codificacion(codificacion):
    # Hasta la 1.3.0 se buscaba «<!ENTITY» en los bytes: en UTF-16 no aparecía y las entidades se expandían.
    x = f'<?xml version="1.0" encoding="{codificacion[:6]}"?><!DOCTYPE r [<!ENTITY a "10.9.9.9">]><nmaprun><host><status state="up"/><address addr="&a;" addrtype="ipv4"/></host></nmaprun>'
    r = cliente(app).post("/api/v1/discovery/nmap/upload", files={"file": ("x.xml", x.encode(codificacion), "application/xml")})
    assert r.status_code == 400


def test_python_m_app_escucha_solo_en_local_y_escribe_el_token():
    import socket
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        puerto = s.getsockname()[1]
    p = subprocess.Popen([sys.executable, "-m", "app", "--puerto", str(puerto)], cwd=main._PAGINA.parent / "backend", stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8")
    try:
        token = ""
        for linea in p.stdout:
            if "#token=" in linea:
                token = linea.split("#token=")[1].strip()
                break
        with httpx.Client(transport=httpx.HTTPTransport(retries=8), trust_env=False) as c:
            for _ in range(50):
                try:
                    r = c.get(f"http://127.0.0.1:{puerto}/health", headers={"Authorization": f"Bearer {token}"})
                    break
                except httpx.ConnectError:
                    pass
            assert r.status_code == 200 and "server" not in r.headers
            assert c.get(f"http://127.0.0.1:{puerto}/health").status_code == 401
    finally:
        p.terminate()
        p.wait(10)
