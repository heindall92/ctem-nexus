"""Prueba de extremo a extremo de la protección del proyecto (fase 9), con comprobaciones hechas desde fuera.

Uso:  python3 tests/proteccion_app.py   [cifrado|inactividad|soltar|api|web …]   (tras `npm run build`)
Lo que la herramienta dice haber cifrado se busca en IndexedDB en crudo; lo que exporta se descifra con Python y se
verifica con `sha256sum`; la API se arranca de verdad con `python -m app` y dist/ se sirve por HTTP, como en Pages.
"""
import base64
import functools
import hashlib
import http.server
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "frontend" / "dist"
APP = (DIST / "ctem-nexus.html").as_uri() + "?test"
S = "window.__CTEM__.getState()"
FRASE = "caballo grapa batería correcta"
SECRETO = "srv-nominas-confidencial"
PROPIO = {
    "format": "ctem-nexus", "version": 1, "name": "Red de Acme Secreta", "demo": False, "ranges": [], "edges": [],
    "assets": [
        {"id": "A-1", "name": SECRETO, "type": "servidor", "ip": "10.2.0.4", "owner": "Marta Ríos", "criticality": 5, "internetExposed": True, "tags": []},
        {"id": "A-2", "name": "dc01.acme.local", "type": "controlador_dominio", "ip": "10.2.0.10", "owner": "Sistemas Acme", "criticality": 5, "internetExposed": False, "tags": []},
    ],
    "findings": [{"id": "H-1", "title": f"Escalada en {SECRETO}", "kind": "cve", "cve": "CVE-2024-1086", "cvss": 7.8, "epss": 0.4, "kev": True, "exploitPublic": True, "assetId": "A-1", "status": "abierto", "remediation": "patch_cve", "description": f"Visto en {SECRETO} (10.2.0.4), lo lleva Marta Ríos", "leadsTo": ["A-2"]}],
}
NOMBRES_REALES = [SECRETO, "dc01", "acme", "10.2.0.", "Marta", "Ríos"]

resultados = []


def check(nombre, cond, detalle=""):
    resultados.append((nombre, bool(cond), detalle))
    print(f"  {'✔' if cond else '✘'} {nombre}{'' if cond else f'  → {detalle}'}")


def esperar(page, expr, timeout=15000):
    """Sondea con evaluate: wait_for_function necesita eval y la CSP de la app lo prohíbe."""
    for _ in range(timeout // 50):
        if page.evaluate(expr):
            return
        page.wait_for_timeout(50)
    raise AssertionError(f"no se cumplió a tiempo: {expr}")


def vigilar(page, permitido=r"^(file|data|blob):"):
    problemas = []
    page.on("console", lambda m: problemas.append(f"consola: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: problemas.append(f"excepción: {e}"))
    page.on("request", lambda r: None if re.match(permitido, r.url) else problemas.append(f"petición externa: {r.url}"))
    return problemas


def en_disco(page):
    """Todo lo que hay en IndexedDB y en localStorage, en crudo, como lo leería otra persona con este equipo."""
    return page.evaluate("""async () => {
      const db = await new Promise((ok, ko) => { const r = indexedDB.open('ctem-nexus'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
      const partes = [];
      for (const almacen of db.objectStoreNames) {
        const xs = await new Promise((ok) => { const r = db.transaction(almacen).objectStore(almacen).getAll(); r.onsuccess = () => ok(r.result); });
        const volcar = async (v) => {
          if (v instanceof Blob) partes.push(new TextDecoder('utf-8').decode(await v.arrayBuffer()));
          else if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) partes.push(new TextDecoder('utf-8').decode(v));
          else if (v && typeof v === 'object') for (const x of Object.values(v)) await volcar(x);
          else partes.push(String(v));
        };
        for (const x of xs) await volcar(x);
      }
      db.close();
      return partes.join('\\n') + JSON.stringify({ ...localStorage });
    }""")


def a_la_vista(page):
    """El documento entero menos el código de la herramienta, que trae sus propios datos de demostración."""
    return page.evaluate("document.title + document.getElementById('root').outerHTML")


def descifrar_en_python(datos, frase):
    """Receta de docs/THREAT-MODEL.md, sin una línea de código de la herramienta."""
    cabecera, cifrado = datos.split(b"\n", 1)
    c = json.loads(cabecera)
    clave = hashlib.pbkdf2_hmac("sha256", frase.encode(), base64.b64decode(c["kdf"]["sal"]), c["kdf"]["iteraciones"], 32)
    return AESGCM(clave).decrypt(base64.b64decode(c["cifrado"]["iv"]), cifrado, cabecera + b"\n")


def descargar(page, accion, carpeta):
    with page.expect_download() as d:
        accion()
    destino = carpeta / d.value.suggested_filename
    d.value.save_as(destino)
    return destino


def boton(page, nombre):
    return page.get_by_role("button", name=nombre, exact=True)


def desbloquear(page, frase=FRASE):
    page.get_by_label("Frase de paso", exact=True).fill(frase)
    boton(page, "Desbloquear").click()


def cifrado_y_bloqueo(b, tmp):
    print("Cifrado, recarga y bloqueo")
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce", accept_downloads=True)
    page = ctx.new_page()
    problemas = vigilar(page)
    page.goto(APP); esperar(page, "!!window.__CTEM__")
    page.evaluate(f"{S}.replaceProject({json.dumps(PROPIO)})")
    esperar(page, f"{S}.guardado.estado === 'guardado'")
    check("sin cifrar, el nombre del servidor está legible en el disco (el control de la prueba funciona)", SECRETO in en_disco(page))

    page.evaluate(f"{S}.setView('panel')")
    page.get_by_test_id("aviso-cifrado").get_by_role("button", name="Cifrar con una frase").click()
    dialogo = page.get_by_role("dialog")
    dialogo.get_by_label("Frase de paso", exact=True).fill("corta")
    boton(dialogo, "Cifrar el proyecto").click()
    check("una frase corta no se acepta y se dice por qué", dialogo.get_by_text("Al menos 12 caracteres").is_visible())
    dialogo.get_by_label("Frase de paso", exact=True).fill(FRASE)
    dialogo.get_by_label("Repite la frase", exact=True).fill(FRASE)
    dialogo.get_by_role("checkbox").check()
    boton(dialogo, "Cifrar el proyecto").click()
    esperar(page, f"{S}.seguridad.cifrado && {S}.guardado.estado === 'guardado'")
    dialogo.wait_for(state="hidden")
    crudo = en_disco(page)
    check("cifrado, en el disco no queda ningún nombre, IP ni responsable", not [n for n in NOMBRES_REALES if n.lower() in crudo.lower()], [n for n in NOMBRES_REALES if n.lower() in crudo.lower()])
    check("ni la frase de paso", FRASE not in crudo)

    page.reload(); page.get_by_test_id("bloqueo").wait_for()
    check("al recargar pide la frase y no enseña nada", not [n for n in NOMBRES_REALES if n.lower() in a_la_vista(page).lower()])
    check("bloqueado, el proyecto tampoco está en la memoria de la aplicación", SECRETO not in page.evaluate(f"JSON.stringify({S}.project)"))
    desbloquear(page, "otra frase cualquiera")
    expect(page.get_by_text("La frase no abre este proyecto")).to_be_visible(timeout=15000)
    check("una frase equivocada no abre y lo dice", page.get_by_test_id("bloqueo").is_visible())
    desbloquear(page)
    page.get_by_test_id("bloqueo").wait_for(state="hidden", timeout=15000)
    check("con la frase vuelve todo", page.evaluate(f"{S}.project.assets.map(a => a.name)") == [SECRETO, "dc01.acme.local"])

    page.evaluate(f"{S}.setView('ajustes')")
    boton(page.get_by_test_id("proteccion"), "Bloquear ahora").click()
    page.get_by_test_id("bloqueo").wait_for()
    check("«Bloquear ahora» quita la aplicación entera de la página", page.get_by_role("navigation", name="Secciones").count() == 0 and SECRETO not in a_la_vista(page))
    desbloquear(page); page.get_by_test_id("bloqueo").wait_for(state="hidden", timeout=15000)

    print("Exportar y verificar fuera de la herramienta")
    page.evaluate(f"{S}.setView('ajustes')")
    ctem = descargar(page, boton(page, "Exportar cifrado (.ctem)").click, tmp)
    datos = ctem.read_bytes()
    claro = json.loads(descifrar_en_python(datos, FRASE))
    check("el .ctem se descifra con Python siguiendo el formato documentado", claro["assets"][0]["name"] == SECRETO)
    check("el fichero cifrado no lleva ningún nombre legible", not any(n.encode() in datos for n in NOMBRES_REALES))
    check("la cabecera solo lleva los parámetros del cifrado", set(json.loads(datos.split(b"\n", 1)[0])) == {"format", "version", "kdf", "cifrado"})
    rechazos = 0
    for donde in (datos.index(b"\n") - 5, datos.index(b"\n") + 1, len(datos) - 1):
        roto = bytearray(datos); roto[donde] ^= 1
        try:
            descifrar_en_python(bytes(roto), FRASE)
        except (InvalidTag, ValueError):
            rechazos += 1
    check("cambiar un solo bit (cabecera, contenido o etiqueta) lo invalida", rechazos == 3, rechazos)

    legible = descargar(page, boton(page, "Exportar sin cifrar (.json)").click, tmp)
    esperar(page, f"{S}.project.exportaciones?.length === 2")
    sumas = descargar(page, boton(page, "Descargar SHA256SUMS").click, tmp)
    r = subprocess.run(["sha256sum", "-c", sumas.name], cwd=tmp, capture_output=True, text=True)
    check("sha256sum da por buenos los dos ficheros exportados", r.returncode == 0 and r.stdout.count(": ") == 2, r.stdout + r.stderr)
    legible.write_bytes(legible.read_bytes().replace(b'"cvss":7.8', b'"cvss":1.1').replace(b'"cvss": 7.8', b'"cvss": 1.1'))
    r = subprocess.run(["sha256sum", "-c", sumas.name], cwd=tmp, capture_output=True, text=True)
    check("y detecta el que se ha retocado", r.returncode != 0 and legible.name in r.stdout + r.stderr, r.stdout)
    page.get_by_label("Fichero que comprobar").set_input_files(str(ctem))
    expect(page.get_by_test_id("veredicto")).to_have_attribute("data-tono", "ok")
    page.get_by_label("Fichero que comprobar").set_input_files(str(legible))
    expect(page.get_by_test_id("veredicto")).to_have_attribute("data-tono", "mal")
    check("«Comprobar un fichero» distingue el bueno del retocado", True)

    print("Copia para compartir")
    boton(page, "Copia para compartir…").click()
    page.get_by_test_id("muestra-seudonimos").locator("li").first.wait_for()
    copia = descargar(page, boton(page, "Proyecto .json").click, tmp)
    page.get_by_role("dialog").get_by_text("Crear la copia").first.wait_for()
    informe = descargar(page, boton(page, "Informe .md").click, tmp)
    for f in (copia, informe):
        texto = f.read_text(encoding="utf-8").lower()
        fugas = [n for n in NOMBRES_REALES if n.lower() in texto]
        check(f"{f.suffix}: sin un solo nombre, IP ni responsable reales", not fugas and "cve-2024-1086" in texto, fugas)
    check("el nombre del fichero tampoco dice de quién es", "acme" not in copia.name.lower())
    page.get_by_role("dialog").get_by_text("Traducir la respuesta").click()
    seud = json.loads(copia.read_text(encoding="utf-8"))["assets"][0]["name"]
    page.get_by_label("Pega lo que te han respondido").fill(f"Empezad por {seud}.")
    check("la respuesta se traduce de vuelta", f"Empezad por {SECRETO}." in page.get_by_role("dialog").inner_text())
    page.keyboard.press("Escape")

    page.evaluate(f"{S}.bloquear()"); page.get_by_test_id("bloqueo").wait_for()
    boton(page, "He olvidado la frase").click(); boton(page, "Borrar el proyecto y empezar").click()
    page.get_by_test_id("bloqueo").wait_for(state="hidden")
    check("sin la frase se puede empezar de cero, avisando de que no hay recuperación", page.evaluate(f"{S}.project.assets.length") == 0)

    print("Importar")
    page.evaluate(f"{S}.setView('ajustes')")
    entrada = page.get_by_label("Proyecto de CTEM-Nexus")
    entrada.set_input_files(str(ctem))
    d = page.get_by_role("dialog", name="Abrir un proyecto cifrado")
    d.get_by_label("Frase del fichero").fill("no es esta frase"); boton(d, "Abrir").click()
    expect(d.get_by_text("No se abre:")).to_be_visible(timeout=15000)
    d.get_by_label("Frase del fichero").fill(FRASE); boton(d, "Abrir").click()
    esperar(page, f"{S}.project.assets.length === 2 && {S}.seguridad.cifrado && {S}.guardado.estado === 'guardado'")
    check("un .ctem se importa con su frase y el navegador queda cifrado con la misma", SECRETO not in en_disco(page))
    entrada.set_input_files(str(legible))
    expect(page.get_by_text("el fichero se modificó después de exportarlo")).to_be_visible(timeout=15000)
    check("un proyecto retocado se importa avisando de que su huella no corresponde", True)
    ctx.close()
    check("sin errores de consola ni peticiones en todo el recorrido", not problemas, problemas[:3])


def inactividad(b, _):
    print("Bloqueo por inactividad")
    ctx = b.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, reduced_motion="reduce")
    page = ctx.new_page()
    problemas = vigilar(page)
    page.clock.install()
    page.goto(APP); page.clock.run_for(500); esperar(page, "!!window.__CTEM__")
    page.evaluate(f"{S}.replaceProject({json.dumps(PROPIO)})"); page.clock.run_for(2000)
    page.evaluate(f"{S}.activarCifrado({json.dumps(FRASE)})"); page.clock.run_for(2000)
    page.clock.run_for(10 * 60_000); page.keyboard.press("Shift"); page.clock.run_for(10 * 60_000)
    check("mientras se usa, no se bloquea (20 minutos con una pulsación en medio)", page.get_by_test_id("bloqueo").count() == 0)
    page.clock.run_for(4 * 60_000 + 10_000)
    check("un minuto antes avisa", page.get_by_text("se bloqueará en un minuto").count() > 0)
    page.clock.run_for(70_000); page.clock.resume()
    page.get_by_test_id("bloqueo").wait_for()
    check("a los 15 minutos sin tocar nada se bloquea solo", SECRETO not in a_la_vista(page))
    check("la pantalla de bloqueo cabe en el móvil", page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    ctx.close()
    check("sin errores de consola", not problemas, problemas[:3])


def soltar_ficheros(b, _):
    print("Zona para soltar ficheros")
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    problemas = vigilar(page)
    page.goto(APP); esperar(page, "!!window.__CTEM__")
    page.evaluate(f"{S}.setView('ajustes')")
    zona = page.locator(".pdz", has=page.get_by_label("Proyecto de CTEM-Nexus"))
    dt = page.evaluate_handle("t => { const d = new DataTransfer(); d.items.add(new File([t], 'red.json', { type: 'application/json' })); return d; }", json.dumps(PROPIO))
    zona.dispatch_event("dragenter", {"dataTransfer": dt}); zona.dispatch_event("dragover", {"dataTransfer": dt})
    esperar(page, "[...document.querySelectorAll('.pdz')].some(z => z.dataset.fase === 'encima')")
    zona.dispatch_event("drop", {"dataTransfer": dt})
    esperar(page, f"{S}.project.assets.length === 2")
    check("soltar un proyecto lo importa y la zona vuelve al reposo", True)
    esperar(page, "[...document.querySelectorAll('.pdz')].every(z => z.dataset.fase === 'reposo')")
    page.evaluate("() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'x.txt')); document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })) || (window.__parado = true); }")
    check("soltar fuera de la zona no abre el fichero en lugar de la herramienta", page.evaluate("window.__parado === true"))
    with page.expect_file_chooser() as fc:
        page.get_by_label("Proyecto de CTEM-Nexus").focus(); page.keyboard.press("Enter")
    check("con el teclado se elige el fichero igual", fc.value is not None)
    ctx.close()
    check("sin errores de consola ", not problemas, problemas[:3])


def pedir(url, metodo="GET", cabeceras=None, datos=None):
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(urllib.request.Request(url, datos, cabeceras or {}, method=metodo), timeout=5) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code


def api_local(b, _):
    print("API local con token (python -m app)")
    puerto = 8765
    proc = subprocess.Popen([sys.executable, "-u", "-m", "app", "--puerto", str(puerto)], cwd=ROOT / "backend", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        url = next((m[0] for l in proc.stdout if (m := re.search(r"http://127\.0\.0\.1:\d+/#token=[\w-]+", l))), None)
        base = f"http://127.0.0.1:{puerto}"
        for _ in range(100):
            try:
                pedir(f"{base}/health"); break
            except OSError:
                time.sleep(0.1)
        check("sin token la API no contesta", pedir(f"{base}/api/v1/prioritize", "POST", {"Content-Type": "application/json"}, b"{}") == 401)
        check("con otro nombre de servidor tampoco (DNS rebinding)", pedir(f"{base}/api/v1/prioritize", "POST", {"Host": "atacante.example"}, b"{}") == 421)
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        problemas = vigilar(page, rf"^(data:|blob:|{re.escape(base)}/)")
        page.goto(url.replace("/#", "/?test#")); esperar(page, "!!window.__CTEM__")
        check("la página toma el token y lo borra de la dirección", "token" not in page.url, page.url)
        page.evaluate(f"{S}.replaceProject({json.dumps(PROPIO)})")
        with page.expect_response(lambda r: "/api/v1/" in r.url) as resp:
            page.evaluate(f"{S}.setSettings({{ useApi: true, apiUrl: {json.dumps(base)} }})")
            page.evaluate(f"{S}.setView('priorizacion')")
        check("calcula en la API y recibe el resultado", resp.value.status == 200, resp.value.status)
        check("el token no se guarda con el proyecto ni con los ajustes", url.split("token=")[1] not in en_disco(page))
        ctx.close()
        check("sin errores de consola con la API", not problemas, problemas[:3])
    finally:
        proc.terminate(); proc.wait(5)


def como_en_pages(b, _):
    print("La versión publicada (dist/ por HTTP, bajo /ctem-nexus/)")
    with tempfile.TemporaryDirectory() as t:
        shutil.copytree(DIST, pathlib.Path(t) / "ctem-nexus")

        class Callado(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a):
                pass
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Callado, directory=t))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{srv.server_port}/ctem-nexus/"
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        problemas = vigilar(page, rf"^(data:|blob:|{re.escape(base)})")
        page.goto(base + "?test"); esperar(page, "!!window.__CTEM__")
        csp = page.locator('meta[http-equiv="Content-Security-Policy"]').get_attribute("content") or ""
        check("lleva su propia política de contenido, sin «unsafe»", "default-src 'none'" in csp and "unsafe" not in csp, csp[:200])
        page.evaluate(f"{S}.replaceProject({json.dumps(PROPIO)})")
        for v in ("panel", "alcance", "priorizacion", "rutas", "mitre", "simulacion", "movilizacion", "ecosistema", "ajustes"):
            page.evaluate(f"{S}.setView('{v}')"); page.wait_for_timeout(250)
        page.evaluate(f"{S}.activarCifrado({json.dumps(FRASE)})"); esperar(page, f"{S}.guardado.estado === 'guardado'")
        page.reload(); page.get_by_test_id("bloqueo").wait_for(); desbloquear(page)
        page.get_by_test_id("bloqueo").wait_for(state="hidden", timeout=15000)
        check("cifra, recarga y abre también en la web", page.evaluate(f"{S}.project.assets.length") == 2)
        ctx.close(); srv.shutdown()
        check("ninguna vista incumple la política ni pide nada fuera", not problemas, problemas[:3])


PARTES = {"cifrado": cifrado_y_bloqueo, "inactividad": inactividad, "soltar": soltar_ficheros, "api": api_local, "web": como_en_pages}


def main():
    inicio = time.time()
    with sync_playwright() as p, tempfile.TemporaryDirectory() as t:
        b = p.chromium.launch(executable_path=os.environ.get("PW_CHROMIUM"))
        for nombre, prueba in PARTES.items():
            if not sys.argv[1:] or nombre in sys.argv[1:]:
                prueba(b, pathlib.Path(t))
        b.close()
    fallos = [r for r in resultados if not r[1]]
    print(f"\n{len(resultados) - len(fallos)}/{len(resultados)} comprobaciones correctas en {time.time() - inicio:.0f} s")
    sys.exit(1 if fallos else 0)


if __name__ == "__main__":
    main()
