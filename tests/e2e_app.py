"""Pruebas de extremo a extremo de CTEM-Nexus sobre el HTML autocontenido (frontend/dist/ctem-nexus.html).

Uso:  python3 tests/e2e_app.py   (tras `npm run build`; falla si alguna comprobación no se cumple)
Red bloqueada: cualquier petición que no sea file:, data: o blob: cuenta como fallo, igual que un error de consola.
"""
import csv
import io
import json
import os
import pathlib
import re
import sys

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = (ROOT / "frontend" / "dist" / "ctem-nexus.html").as_uri() + "?test"
NMAP = ROOT / "shared" / "samples" / "nmap-ejemplo.xml"
OUT = ROOT / "tests" / "artifacts"
OUT.mkdir(parents=True, exist_ok=True)
S = "window.__CTEM__.getState()"
HOY = "2026-10-08T10:00:00"

resultados = []


def esperar(page, expr, timeout=5000):
    """Sondea una expresión con evaluate: wait_for_function necesita eval y la CSP de la app lo prohíbe."""
    for _ in range(timeout // 50):
        if page.evaluate(expr):
            return
        page.wait_for_timeout(50)
    raise AssertionError(f"no se cumplió a tiempo: {expr}")


def check(nombre, cond, detalle=""):
    resultados.append((nombre, bool(cond), detalle))
    print(f"  {'✔' if cond else '✘'} {nombre}{'' if cond else f'  → {detalle}'}")


def abrir(browser, ancho=1440, alto=900, tema="dark"):
    ctx = browser.new_context(viewport={"width": ancho, "height": alto}, color_scheme=tema, reduced_motion="reduce", accept_downloads=True)
    page = ctx.new_page()
    page.clock.set_fixed_time(HOY)
    problemas = []
    page.on("console", lambda m: problemas.append(f"consola: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: problemas.append(f"excepción: {e}"))
    page.on("request", lambda r: None if re.match(r"^(file|data|blob):", r.url) else problemas.append(f"petición externa: {r.url}"))
    page.goto(APP)
    esperar(page, "!!window.__CTEM__")
    return ctx, page, problemas


ESPANOL = re.compile(r"[áéíóúñ¿¡]|\\b(de|del|los|las|para|con|sin|una|hallazgos?|activos?|rutas?|importar|añadir|guardar|cerrar|todas|cr[ií]ticos?|ajustes|panel|inicio|alcance|exposición|criticidad|validación|movilización|priorización|puntuación|abiertos?|mitigados?|días)\\b", re.I)


def texto_sin_datos(page):
    """Texto visible menos los datos del proyecto (nombres, títulos, técnicas…), el texto del grafo y el nombre del autor."""
    return page.evaluate(f"""() => {{
      const p = {S}.project;
      const datos = [p.name, ...p.assets.flatMap(a => [a.name, a.owner, ...a.tags]), ...p.findings.flatMap(f => [f.title, f.technique || '', f.description || '', f.exception?.owner || '', f.exception?.reason || '', f.exception?.compensating || '']),
        ...p.ranges.map(r => r.label), ...p.edges.map(e => e.technique), ...[...document.querySelectorAll('svg text, svg tspan')].map(t => t.textContent),
        'Yoandy Ramírez Delgado'].filter(Boolean).sort((a, b) => b.length - a.length);
      let t = document.body.innerText;
      for (const d of datos) t = t.split(d).join(' ');
      return t;
    }}""")


def restos_en_espanol(page):
    page.wait_for_timeout(250)
    return sorted({l.strip() for l in texto_sin_datos(page).split("\n") if l.strip() and ESPANOL.search(l)})


def nav(page, nombre):
    page.get_by_role("navigation", name="Secciones").get_by_role("button", name=nombre).click()


def escritorio(b, tmp):
    print("Escritorio · 1440 px")
    ctx, page, problemas = abrir(b)
    J = page.evaluate

    csp = page.locator('meta[http-equiv="Content-Security-Policy"]').get_attribute("content") or ""
    check("CSP estricta: default-src 'none' y scripts solo por hash", "default-src 'none'" in csp and "script-src 'sha256-" in csp and "unsafe" not in csp, csp[:120])

    expect(page.get_by_role("heading", level=1, name="Todavía no hay datos")).to_be_visible()
    check("estado vacío con las tres entradas", all(page.get_by_role("button", name=n).is_visible() for n in ("Cargar datos de demo", "Importar escaneo Nmap", "Definir el alcance")))
    page.get_by_role("button", name="Importar escaneo Nmap").click()
    check("la entrada «Importar escaneo Nmap» abre la ingesta sin salir del panel", page.get_by_role("dialog", name=re.compile("Nmap")).count() == 1)
    page.keyboard.press("Escape")
    flujo = page.locator(".cycle-flow").first
    check("con movimiento reducido, la ilustración del ciclo no se anima", flujo.evaluate("e => getComputedStyle(e).animationName") == "none")
    check("el título de la pestaña sigue a la vista", page.title().startswith("Panel de exposición"), page.title())

    # Controles únicos: búsqueda, idioma, tema y ayuda solo en la barra superior
    check("un solo botón de búsqueda visible", page.get_by_role("button", name=re.compile("^Buscar")).count() == 1, page.get_by_role("button", name=re.compile("^Buscar")).count())
    check("un solo selector de idioma visible", page.get_by_role("group", name="Idioma").count() == 1)
    check("un solo interruptor de tema visible", page.get_by_role("switch", name=re.compile("^Tema")).count() == 1)
    cuenta = page.get_by_role("button", name=re.compile("^Cuenta"))
    check("una sola cuenta visible en escritorio (en el lateral)", cuenta.count() == 1, cuenta.count())
    check("sin nombre, el avatar muestra el icono de usuario y no un «·»", cuenta.locator("svg").count() >= 1 and "·" not in cuenta.inner_text(), cuenta.inner_text())

    page.get_by_role("button", name="Cargar datos de demo").click()
    check("la demo carga 8 activos y 20 hallazgos", J(f"{S}.project.assets.length") == 8 and J(f"{S}.project.findings.length") == 20)
    det = J(f"{S}.project.findings.find(f => f.id === 'H-001').detectedAt")
    check("las fechas de la demo se desplazan a hoy (no envejece)", det == "2026-09-24", det)

    for nombre, vista in [("Alcance y activos", "alcance"), ("Priorización", "priorizacion"), ("Rutas de ataque", "rutas"), ("Mapa ATT&CK", "mitre"), ("¿Y si…?", "simulacion"), ("Movilización", "movilizacion"), ("Ecosistema", "ecosistema"), ("Ajustes y datos", "ajustes"), ("Inicio", "panel")]:
        nav(page, nombre)
        check(f"navegación a {nombre}", J(f"{S}.view") == vista and page.get_by_role("navigation", name="Secciones").get_by_role("button", name=nombre).get_attribute("aria-current") == "page")

    check("el panel avisa de los tickets fuera de plazo", page.get_by_text(re.compile(r"\d+ fuera de plazo \(SLA\)")).count() == 1)

    # Panel: franjas de exposición, tres acciones para hoy y un solo h1 por vista
    franjas = page.get_by_role("group", name="Franjas de exposición por activo")
    marcas = franjas.locator(".lane-mark")
    abiertos = J(f"{S}.project.findings.filter(f => f.status === 'abierto' || f.status === 'validado').length")
    check("una marca por hallazgo abierto en las franjas", marcas.count() == abiertos, f"{marcas.count()} de {abiertos}")
    anillos = J("[...document.querySelectorAll('main svg circle')].filter(c => Number(c.getAttribute('r')) > 30).length")
    check("el panel no usa anillos ni gráficos circulares", anillos == 0, anillos)
    marcas.first.focus()
    expect(franjas.get_by_role("tooltip")).to_be_visible()
    check("enfocar una marca muestra su ficha (teclado incluido)", len(franjas.get_by_role("tooltip").inner_text()) > 10)
    acciones = page.get_by_test_id("acciones-hoy").locator("li")
    check("tres acciones para hoy, con las rutas que rompe cada una", acciones.count() == 3 and "Rompe" in acciones.first.inner_text(), acciones.first.inner_text()[:80])
    acciones.first.get_by_role("button").click()
    check("una acción abre su hallazgo en Priorización", J(f"{S}.view") == "priorizacion" and J(f"{S}.selectedFinding") is not None)
    page.keyboard.press("Escape")
    for nombre in ["Inicio", "Alcance y activos", "Priorización", "Rutas de ataque", "Mapa ATT&CK", "¿Y si…?", "Movilización", "Ecosistema", "Ajustes y datos"]:
        nav(page, nombre)
        h1 = page.locator("h1")
        if h1.count() != 1:
            check(f"un solo h1 en {nombre}", False, h1.count())
    check("cada vista tiene exactamente un h1 visible", True)

    # Priorización: EPSS en una sola línea y detalle del hallazgo
    nav(page, "Priorización")
    celda = page.locator("td", has_text="94,4").first
    alto = celda.locator("xpath=.").bounding_box()["height"]
    texto = celda.inner_text()
    check("EPSS «94,4 %» con espacio duro y en una línea", " %" in texto and alto < 60, f"{texto!r} alto={alto}")
    page.locator("tr", has_text="Log4Shell en Apache Log4j 2").click()
    dialogo = page.get_by_role("dialog")
    expect(dialogo).to_be_visible()
    check("el detalle se abre como diálogo con nombre accesible", dialogo.count() == 1 and (dialogo.get_attribute("aria-labelledby") or "") != "")
    dialogo.get_by_role("button", name="Mitigado").click()
    page.wait_for_timeout(300)
    check("cambiar el estado dentro del detalle no saca el foco del panel", page.evaluate("!!document.activeElement?.closest('[role=dialog]')"), page.evaluate("document.activeElement?.outerHTML?.slice(0, 80)"))
    dialogo.get_by_role("button", name="Validado").click()
    page.keyboard.press("Escape")
    expect(page.get_by_role("dialog")).to_have_count(0)
    check("Escape cierra el detalle", True)

    # Ingesta de Nmap: fichero real y fichero con entidades
    antes = J(f"{S}.project.assets.length")
    page.get_by_role("button", name="Importar Nmap XML").first.click()
    modal = page.get_by_role("dialog", name=re.compile("Nmap"))
    check("la ingesta de Nmap es un diálogo con título", modal.count() == 1)
    entrada = modal.locator('input[type="file"]')
    check("el selector de fichero es accesible con el teclado (no display:none)", entrada.evaluate("e => getComputedStyle(e).display") != "none")
    xxe = tmp / "bomba.xml"
    xxe.write_text('<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><nmaprun>&b;</nmaprun>', encoding="utf-8")
    entrada.set_input_files(str(xxe))
    modal.get_by_role("button", name="Analizar escaneo").click()
    expect(modal.get_by_text("se rechaza por seguridad")).to_be_visible()
    check("rechaza un XML con entidades («billion laughs»)", True)
    entrada.set_input_files(str(NMAP))
    modal.get_by_role("button", name="Analizar escaneo").click()
    expect(modal.get_by_text("Escaneo analizado con éxito")).to_be_visible()
    check("analiza el Nmap de ejemplo en el navegador: 3 hosts activos", modal.get_by_text("3 activos").count() == 1)
    modal.get_by_role("button", name="Incorporar activos al programa CTEM").click()
    despues = J(f"{S}.project.assets.length")
    check("incorpora los activos del escaneo", despues == antes + 3, f"{antes} → {despues}")
    if page.get_by_role("dialog").count():
        page.keyboard.press("Escape")

    # Ingesta de BloodHound desde Rutas de ataque
    nav(page, "Rutas de ataque")
    antes = J(f"{S}.project.findings.length")
    page.get_by_role("button", name="Importar BloodHound (AD)").click()
    bh = page.get_by_role("dialog", name=re.compile("BloodHound"))
    bh.locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / "bloodhound-ejemplo.json"))
    bh.get_by_role("button", name="Analizar BloodHound").click()
    expect(bh.get_by_text("Estructura de Active Directory analizada")).to_be_visible()
    bh.get_by_role("button", name="Incorporar al grafo de ataque").click()
    check("BloodHound añade hallazgos de identidad (kerberoasting, AS-REP, delegación)", J(f"{S}.project.findings.length") >= antes + 3, f"{antes} → {J(f'{S}.project.findings.length')}")
    if page.get_by_role("dialog").count():
        page.keyboard.press("Escape")
    J(f"{S}.loadDemo()")

    # Rutas de ataque: grafo accesible, nombres completos y validación que corta rutas
    nav(page, "Rutas de ataque")
    grafo = page.get_by_role("group", name=re.compile("^Grafo de ataque"))
    check("el grafo es un grupo con nodos enfocables (sin interactivos dentro de una imagen)", grafo.count() == 1 and grafo.get_by_role("button").count() >= 8)
    titulos = page.locator("svg g.g-node > title").all_text_contents()
    check("cada nodo conserva su nombre completo", "Servidor de aplicaciones APP01" in titulos and "Estaciones de trabajo (VLAN 50)" in titulos, titulos[:4])
    rutas = page.locator("[data-testid=ruta]").count()
    fila = page.locator("tr", has_text="H-002")
    fila.get_by_role("button", name="No explotable").click()
    rutas2 = page.locator("[data-testid=ruta]").count()
    check("marcar «No explotable» corta las rutas que dependían del hallazgo", rutas2 < rutas, f"{rutas} → {rutas2}")
    page.locator("[data-testid=ruta]").first.click()
    check("seleccionar una ruta la marca como pulsada", page.locator("[data-testid=ruta]").first.get_attribute("aria-pressed") == "true")
    zoom = page.locator("[data-zoom]")
    page.get_by_role("button", name="Acercar").click()
    check("el grafo se acerca con el botón", float(zoom.get_attribute("data-zoom")) > 1)
    page.get_by_role("button", name="Ajustar a la vista").click()
    check("«Ajustar a la vista» vuelve al encuadre completo", zoom.get_attribute("data-zoom") == "1.00")
    nodos = page.locator("svg g.g-node").count()
    page.get_by_role("button", name="Solo esta ruta").click()
    ruta_nodos = page.locator("svg g.g-node").count()
    check("«Solo esta ruta» oculta lo ajeno a la ruta y la encuadra", ruta_nodos < nodos and float(zoom.get_attribute("data-zoom")) >= 1, f"{nodos} → {ruta_nodos}")
    check("la ruta seleccionada se anima como flujo", page.locator("path.path-flow").count() >= 1)
    page.get_by_role("button", name="Solo esta ruta").click()
    check("al salir de «Solo esta ruta» vuelven todos los nodos", page.locator("svg g.g-node").count() == nodos)

    # Movilización: SLA vencidos visibles e informe con versión
    nav(page, "Movilización")
    check("los tickets vencidos se señalan («vencido hace N d»)", page.get_by_text(re.compile(r"vencido hace \d+ d")).count() >= 1)
    check("la cabecera de tickets cuenta los fuera de plazo", page.get_by_text(re.compile(r"\d+ fuera de plazo$")).count() == 1)
    version = json.loads((ROOT / "frontend" / "package.json").read_text(encoding="utf-8"))["version"]
    check("el informe muestra la versión de la aplicación", page.get_by_text(f"CTEM-Nexus {version}").count() >= 1)
    with page.expect_download() as d:
        page.get_by_role("button", name="Tickets .md").click()
    md = pathlib.Path(d.value.path()).read_text(encoding="utf-8")
    check("los tickets en Markdown incluyen la fecha límite", "**Vence:** 20" in md)

    # Mapa ATT&CK: matriz, ficha de técnica, ida y vuelta con el hallazgo, capa de Navigator y búsqueda por ID
    nav(page, "Mapa ATT&CK")
    check("la matriz ATT&CK muestra las 11 tácticas", page.get_by_test_id("matriz-attack").locator("section").count() == 11)
    celda = page.get_by_test_id("matriz-attack").get_by_test_id("tecnica-T1190")
    anunciados = int(re.search(r": (\d+) hallazgos?", celda.get_attribute("aria-label")).group(1))
    celda.click()
    ficha = page.get_by_test_id("ficha-tecnica")
    check("la ficha de T1190 lista los hallazgos que anuncia su celda, Log4Shell incluido", ficha.locator("li").count() == anunciados >= 2 and "Log4Shell" in ficha.inner_text(), anunciados)
    ficha.locator("li button").first.click()
    check("un hallazgo de la ficha abre su detalle en Priorización", J(f"{S}.view") == "priorizacion" and J(f"{S}.selectedFinding") == "H-001")
    page.get_by_test_id("attack-hallazgo").get_by_role("button").first.click()
    check("un chip ATT&CK del hallazgo abre esa técnica en el mapa", J(f"{S}.view") == "mitre" and page.get_by_test_id("ficha-tecnica").count() == 1)
    page.keyboard.press("Escape")
    with page.expect_download() as d:
        page.get_by_role("button", name="Capa para Navigator").click()
    capa = json.loads(pathlib.Path(d.value.path()).read_text(encoding="utf-8-sig"))
    expuestas = page.locator("[data-testid=matriz-attack] [data-testid^=tecnica-]").count()
    check("la capa de Navigator es válida y trae una técnica por celda expuesta", capa["domain"] == "enterprise-attack" and capa["versions"]["layer"] == "4.5" and len(capa["techniques"]) == expuestas and all(1 <= t["score"] <= 3 for t in capa["techniques"]), (len(capa["techniques"]), expuestas))
    check("un hallazgo mitigado no aporta técnicas a la capa", "H-017" not in json.dumps(capa))
    page.get_by_role("button", name=re.compile("^Buscar")).click()
    caja = page.get_by_role("textbox", name=re.compile("Buscar activo"))
    expect(caja).to_be_focused()
    caja.fill("T1558.003")
    page.get_by_role("dialog").get_by_role("button", name=re.compile("Kerberoasting")).first.click()
    check("buscar por ID de técnica abre su ficha en el mapa", J(f"{S}.view") == "mitre" and page.get_by_role("dialog", name=re.compile("Kerberoasting")).count() == 1)
    page.keyboard.press("Escape")

    # Importador unificado: Nessus con plan previo, catálogo KEV y formato equivocado
    J(f"{S}.loadDemo()"); nav(page, "Priorización")
    antes = J(f"{S}.project.findings.length")
    page.get_by_role("button", name="Importar escáner").first.click()
    imp = page.get_by_test_id("importador-escaner")
    imp.locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / "nmap-ejemplo.xml"))
    expect(imp.get_by_role("alert").filter(has_text="Importar Nmap XML")).to_have_count(1)
    check("un Nmap en el importador de escáneres remite a su importador", True)
    imp.locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / "nessus-ejemplo.nessus"))
    plan = page.get_by_test_id("plan-importacion")
    expect(plan).to_be_visible()
    check("el plan de Nessus enseña nuevos, actualizados y duplicados antes de aplicar", "hallazgos nuevos" in plan.inner_text() and "duplicados fundidos" in plan.inner_text() and J(f"{S}.project.findings.length") == antes)
    page.get_by_role("button", name="Incorporar al proyecto").click()
    check("Nessus añade 2 hallazgos, actualiza Log4Shell sin duplicarlo y queda registrado", J(f"{S}.project.findings.length") == antes + 2 and J(f"{S}.project.findings.find(f => f.id === 'H-001').sources.includes('nessus')") and J(f"{S}.project.imports[0].source") == "nessus")
    page.get_by_role("button", name="Importar escáner").first.click()
    page.get_by_test_id("importador-escaner").locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / "kev-ejemplo.json"))
    expect(page.get_by_test_id("plan-inteligencia")).to_be_visible()
    page.get_by_role("button", name="Aplicar inteligencia").click()
    check("el catálogo KEV aplicado queda versionado en el proyecto", J(f"{S}.project.intel.kev.version") == "2026.10.07")
    # Cada importador con su fichero de ejemplo: plan previo con el nombre de la herramienta, sin aplicar
    page.get_by_role("button", name="Importar escáner").first.click()
    imp = page.get_by_test_id("importador-escaner")
    for fichero, herramienta in [("openvas-ejemplo.xml", "OpenVAS / Greenbone"), ("nuclei-ejemplo.jsonl", "Nuclei"), ("trivy-ejemplo.json", "Trivy"), ("sarif-ejemplo.sarif", "Semgrep")]:
        imp.locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / fichero))
        expect(page.get_by_test_id("plan-importacion")).to_contain_text(herramienta)
        check(f"{fichero}: plan previo de {herramienta} sin tocar el proyecto", J(f"{S}.project.imports.length") == 1)
    imp.locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / "epss-ejemplo.csv"))
    expect(page.get_by_test_id("plan-inteligencia")).to_contain_text("FIRST EPSS")
    page.get_by_role("button", name="Aplicar inteligencia").click()
    check("el CSV de EPSS se aplica y queda versionado", J(f"{S}.project.intel.epss.count") == 11)

    validacion_ofensiva(page, J)

    # El foco inicial de un panel llega en el fotograma siguiente: si ya se está escribiendo, no se quita.
    # Con la CI cargada ese fotograma llegaba tarde; aquí se retrasa solo ese para que pase siempre.
    J(f"{S}.selectFinding('H-014')")
    page.wait_for_timeout(300)
    J("() => { window.__raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => (String(f).includes('preventScroll') ? void setTimeout(f, 400) : window.__raf.call(window, f)); }")
    page.get_by_role("dialog").get_by_role("button", name="Aceptar riesgo").click()
    campo = page.get_by_test_id("form-aceptacion").get_by_label("Responsable del riesgo")
    campo.focus()
    page.wait_for_timeout(700)
    check("un panel no le quita el foco a quien ya está escribiendo", campo.evaluate("e => e === document.activeElement"))
    J("() => { window.requestAnimationFrame = window.__raf; }")
    page.keyboard.press("Escape"); page.keyboard.press("Escape"); J(f"{S}.selectFinding(null)")
    expect(page.get_by_role("dialog")).to_have_count(0)

    # Riesgo aceptado: reglas de gobierno, ficha, retirada y caducidad al cargar
    J(f"{S}.selectFinding('H-014')")
    page.get_by_role("dialog").get_by_role("button", name="Aceptar riesgo").click()
    form = page.get_by_test_id("form-aceptacion")
    form.get_by_label("Responsable del riesgo").fill("")
    form.get_by_role("button", name="Aceptar riesgo").click()
    check("sin responsable ni motivo no se acepta y se explica por qué", J(f"{S}.project.findings.find(f => f.id === 'H-014').status") == "abierto" and form.get_by_text("Indica quién asume el riesgo").count() == 1 and form.get_by_text("control compensatorio.").count() == 1)
    form.get_by_label("Responsable del riesgo").fill("Responsable de sistemas")
    form.get_by_label("Motivo").fill("El proveedor certifica la versión corregida del bróker en diciembre")
    form.get_by_label(re.compile("^Control compensatorio")).fill("Puerto OpenWire filtrado y alerta de deserialización en el SIEM")
    form.get_by_role("button", name="Aceptar riesgo").click()
    h8 = J(f"{S}.project.findings.find(f => f.id === 'H-014')")
    check("la aceptación guarda responsable, caducidad a 90 días y estado previo", h8["status"] == "aceptado" and h8["exception"]["expires"] == "2027-01-06" and h8["exception"]["previous"] == "abierto")
    J(f"{S}.selectFinding('H-014')")
    check("la ficha del hallazgo muestra la aceptación", page.get_by_test_id("ficha-riesgo").filter(has_text="Responsable de sistemas").count() == 1)
    page.get_by_role("dialog").get_by_role("button", name="Retirar").click()
    check("retirar la aceptación lo devuelve a abierto y conserva la ficha", J(f"{S}.project.findings.find(f => f.id === 'H-014').status") == "abierto" and page.get_by_test_id("ficha-riesgo").filter(has_text="Aceptación retirada").count() == 1)
    page.keyboard.press("Escape")
    J(f"""(() => {{ const st = {S}; const p = structuredClone(st.project); const f = p.findings.find(x => x.id === 'H-019'); f.exception.expires = '2026-10-01'; st.replaceProject(p); }})()""")
    check("una aceptación caducada vuelve sola a su estado anterior al cargar el proyecto", J(f"{S}.project.findings.find(f => f.id === 'H-019').status") == "abierto" and page.get_by_text(re.compile("Ha caducado 1 aceptación de riesgo")).count() == 1)

    # Perfil de ponderación
    nav(page, "Ajustes y datos")
    indice = J(f"{S}.project.findings.length")
    perfil = page.get_by_test_id("perfil-ponderacion")
    perfil.get_by_role("button", name="Banca y finanzas").click()
    check("el perfil de banca se guarda en el proyecto y cambia los pesos", J(f"{S}.project.profile") == "banca" and perfil.get_by_text("Amenaza dirigida").count() == 1)
    check("Ajustes enseña los catálogos en uso y el registro de importaciones", page.get_by_test_id("inteligencia").get_by_text(re.compile("versión 2026.10.07")).count() == 1 and page.get_by_test_id("registro-importaciones").locator("li").count() >= 1)
    for prf in ("OT / industrial", "Banca y finanzas", "General"):
        perfil.get_by_role("button", name=prf).click()
        check(f"perfil {prf}: sin «1 hallazgos» ni «1 activos» (concordancia)", re.search(r"\b1 (hallazgos|activos)\b", page.locator("main").inner_text()) is None)

    # ¿Y si…?: borrador sin tocar el proyecto, plan voraz y grupo que solo corta junto
    J(f"{S}.loadDemo()")
    nav(page, "¿Y si…?")
    proyecto = J(f"JSON.stringify({S}.project)")
    page.get_by_label("Dar por corregido H-001").check()
    check("marcar un hallazgo lo simula al instante", J(f"{S}.simFixed") == ["H-001"] and "antes" in page.get_by_test_id("sim-indice").inner_text())
    page.get_by_role("button", name="Simular el plan").click()
    check("el plan simulado deja cero rutas hacia los objetivos", re.search(r"\n0\n", page.get_by_test_id("sim-rutas").inner_text()) is not None, page.get_by_test_id("sim-rutas").inner_text())
    check("el plan propone juntos los dos fallos de Citrix", page.get_by_test_id("pasos-plan").get_by_text("solo juntos cortan su arista").count() == 1)
    check("la simulación no modifica el proyecto", J(f"JSON.stringify({S}.project)") == proyecto)
    nav(page, "Inicio"); nav(page, "¿Y si…?")
    check("el borrador se conserva al navegar", len(J(f"{S}.simFixed")) > 1)
    page.get_by_role("button", name="Vaciar").click()
    check("«Vaciar» quita el borrador", J(f"{S}.simFixed") == [])

    # Movilización: SLA, ciclos, informe con cinco acciones y exportaciones Jira/GitHub
    nav(page, "Movilización")
    check("el cumplimiento de SLA se muestra en porcentaje", re.fullmatch(r"\d+ %", page.get_by_test_id("sla-global").inner_text()) is not None, page.get_by_test_id("sla-global").inner_text())
    check("el informe trae cinco acciones y los riesgos aceptados", page.get_by_test_id("cinco-acciones").locator("ol > li").count() == 5 and "H-019" in page.get_by_test_id("informe-aceptados").inner_text())
    ciclos = page.get_by_test_id("panel-ciclos")
    ciclos.get_by_label("Nombre del ciclo").fill("Ciclo de octubre")
    ciclos.get_by_role("button", name="Cerrar ciclo").click()
    check("cerrar un ciclo guarda la instantánea con su nombre", J(f"{S}.project.snapshots.length") == 1 and J(f"{S}.project.snapshots[0].label") == "Ciclo de octubre" and ciclos.get_by_role("button", name="Actualizar el cierre de hoy").count() == 1)
    with page.expect_download() as d:
        page.get_by_role("button", name="Jira CSV").click()
    jira = pathlib.Path(d.value.path()).read_text(encoding="utf-8-sig")
    tickets = J(f"{S}.project.findings.filter(f => f.status === 'abierto' || f.status === 'validado').length")
    filas = list(csv.reader(io.StringIO(jira)))
    check("el CSV de Jira trae cabecera del asistente y una fila por ticket", filas[0][:4] == ["Summary", "Issue Type", "Priority", "Due Date"] and len(filas) - 1 == tickets and all(f[2] in ("Highest", "High", "Medium", "Low") for f in filas[1:]), (len(filas) - 1, tickets))
    with page.expect_download() as d:
        page.get_by_role("button", name="GitHub Issues").click()
    issues = json.loads(pathlib.Path(d.value.path()).read_text(encoding="utf-8"))
    check("el JSON de GitHub trae un issue por ticket con título, cuerpo y etiquetas", len(issues) == tickets and all(set(i) == {"title", "body", "labels"} for i in issues))
    with page.expect_download() as d:
        page.get_by_role("button", name="Informe .md").click()
    informe = pathlib.Path(d.value.path()).read_text(encoding="utf-8")
    check("el informe Markdown incluye perfil, cinco acciones y riesgos aceptados", all(x in informe for x in ("Perfil de ponderación", "## Cinco acciones", "## Riesgos aceptados")))

    ecosistema(page, J)

    # Pasos de remediación con casillas: se guardan en el proyecto
    J(f"{S}.setView('priorizacion')"); J(f"{S}.selectFinding('H-001')")
    detalle = page.get_by_role("dialog")
    detalle.locator("input[type=checkbox]").first.check()
    check("marcar un paso actualiza el progreso del hallazgo", detalle.get_by_test_id("pasos-hechos").inner_text().startswith("1/") and J(f"{S}.project.progress['H-001']") == [0])
    check("el detalle enlaza NVD, CISA KEV y FIRST EPSS sin consultarlos", all(detalle.get_by_role("link", name=re.compile(n)).count() == 1 for n in ("NVD", "CISA KEV", "FIRST EPSS")))
    page.keyboard.press("Escape")

    # Informe imprimible: portada y nada de la interfaz
    nav(page, "Movilización")
    page.emulate_media(media="print")
    check("al imprimir aparece la portada del informe", page.locator(".print-cover").is_visible())
    check("al imprimir no salen barra lateral, cabecera ni tickets", not page.locator("aside").first.is_visible() and not page.locator("header.no-print, .no-print header").first.is_visible())
    pdf = tmp / "informe.pdf"
    page.pdf(path=str(pdf), format="A4", print_background=True)
    paginas = pdf.read_bytes().count(b"/Type /Page") - pdf.read_bytes().count(b"/Type /Pages")
    check("el informe en PDF ocupa entre 2 y 5 páginas A4", 2 <= paginas <= 5, paginas)
    page.emulate_media(media="screen")

    # Exportar e importar el proyecto
    nav(page, "Ajustes y datos")
    with page.expect_download() as d:
        page.get_by_role("button", name="Exportar proyecto JSON").click()
    exportado = tmp / "proyecto.json"
    exportado.write_bytes(pathlib.Path(d.value.path()).read_bytes())
    datos = json.loads(exportado.read_text(encoding="utf-8"))
    J(f"{S}.reset()")
    page.get_by_label("Proyecto de CTEM-Nexus").set_input_files(str(exportado))
    esperar(page, f"{S}.project.assets.length === {len(datos['assets'])}")
    check("exportar y reimportar conserva activos y hallazgos", J(f"{S}.project.findings.length") == len(datos["findings"]))
    check("exportar y reimportar conserva el progreso de remediación", J(f"{S}.project.progress?.['H-001']") == [0], J(f"{S}.project.progress"))

    # Ayuda: diálogo con pestañas, Escape y foco de vuelta
    ayuda = page.get_by_role("button", name="Ayuda").first
    ayuda.click()
    dlg = page.get_by_role("dialog", name=re.compile("Guía y ayuda"))
    dlg.wait_for()
    check("la ayuda es un diálogo modal con nombre", dlg.count() == 1)
    expect(dlg).to_be_focused()  # al abrirse, el diálogo toma el foco en el siguiente frame
    page.get_by_role("tab", name="Ciclo CTEM").focus()
    page.keyboard.press("ArrowRight")
    expect(page.get_by_role("tab", name="Cálculo de riesgo")).to_have_attribute("aria-selected", "true")
    check("las pestañas de la ayuda se recorren con las flechas", page.get_by_role("tab", name="Cálculo de riesgo").evaluate("e => e === document.activeElement"))
    page.get_by_role("tab", name="Cálculo de riesgo").click()
    formula = page.get_by_test_id("formula").inner_text()
    check("la ayuda muestra la fórmula real del motor (30 · 25 · 20 · 10 · 15)", all(f"× {w}" in formula for w in (30, 25, 20, 10, 15)) and "0.35" not in formula, formula)
    page.get_by_role("tab", name="Ingesta de datos").click()
    with page.expect_download() as d:
        page.get_by_role("button", name="Descargar el ejemplo de KAIROS (kairos-meridiano.json)").click()
    check("la ayuda descarga los ficheros de ejemplo, idénticos a shared/samples", pathlib.Path(d.value.path()).read_bytes() == (ROOT / "shared" / "samples" / "ecosistema" / "kairos-meridiano.json").read_bytes() and page.get_by_test_id("ficheros-ejemplo").get_by_role("button").count() == 28)
    page.get_by_role("tab", name="Acerca de").click()
    check("«Acerca de» enlaza las webs del ecosistema", page.get_by_role("link", name="Abrir ARGOS").count() == 1 and page.get_by_role("link", name="Abrir Rosetta").count() == 1)
    page.keyboard.press("Escape")
    expect(page.get_by_role("dialog")).to_have_count(0)
    check("Escape cierra la ayuda y devuelve el foco", page.evaluate("document.activeElement?.getAttribute('aria-label')") == "Ayuda")

    # Búsqueda, menú de cuenta y perfil
    page.keyboard.press("Control+k")
    busc = page.get_by_role("dialog", name=re.compile("Buscar"))
    check("Ctrl+K abre la búsqueda como diálogo con campo etiquetado", busc.count() == 1 and busc.get_by_role("textbox").get_attribute("aria-label") is not None)
    page.keyboard.press("Escape")
    cuenta.click()
    expect(page.get_by_role("menuitem").first).to_be_focused()
    check("el menú de cuenta enfoca su primera opción", True)
    page.keyboard.press("Escape")
    check("Escape cierra el menú de cuenta", page.get_by_role("menu").count() == 0)

    # Tema e idioma
    page.get_by_role("switch", name=re.compile("^Tema")).click()
    check("el interruptor cambia a tema claro", page.evaluate("document.documentElement.dataset.theme") == "light")
    page.get_by_role("group", name="Idioma").get_by_role("button", name="EN").click()
    check("el idioma cambia a inglés", page.evaluate("document.documentElement.lang") == "en")

    # Inglés completo: ninguna vista, detalle, formulario ni pestaña de ayuda conserva texto de interfaz en español
    J(f"{S}.loadDemo()")
    restos = {}
    for v in ["panel", "alcance", "priorizacion", "rutas", "mitre", "simulacion", "movilizacion", "ecosistema", "ajustes"]:
        J(f"{S}.setView('{v}')")
        restos[v] = restos_en_espanol(page)
    J(f"{S}.setView('mitre')"); page.locator("[data-testid^=tecnica-]:visible").first.click()
    restos["ficha-tecnica"] = restos_en_espanol(page)
    page.keyboard.press("Escape")
    J(f"{S}.setView('priorizacion')"); J(f"{S}.selectFinding('H-001')")
    restos["detalle"] = restos_en_espanol(page)
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Add finding").first.click()
    restos["formulario"] = restos_en_espanol(page)
    page.keyboard.press("Escape")
    J(f"{S}.setHelpOpen(true)")
    for t in ["CTEM cycle", "Risk scoring", "Data intake", "Keyboard shortcuts", "Glossary", "About"]:
        page.get_by_role("tab", name=t).click()
        restos[f"ayuda/{t}"] = restos_en_espanol(page)
    J(f"{S}.setHelpOpen(false)")
    sucios = {k: v[:3] for k, v in restos.items() if v}
    check("en inglés no queda texto de interfaz en español (18 pantallas)", not sucios, sucios)
    J(f"{S}.setLang('es')")

    check("sin errores de consola ni peticiones externas", not problemas, problemas[:5])
    ctx.close()


def validacion_ofensiva(page, J):
    """Fase 6: Burp, ZAP, PingCastle y Certipy por el importador unificado; validación registrada y retest."""
    antes = J(f"{S}.project.findings.length")
    page.get_by_role("button", name="Importar escáner").first.click()
    imp = page.get_by_test_id("importador-escaner")
    for fichero, herramienta in [("zap-ejemplo.json", "OWASP ZAP"), ("pingcastle-ejemplo.xml", "PingCastle"), ("certipy-ejemplo.json", "Certipy")]:
        imp.locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / fichero))
        expect(page.get_by_test_id("plan-importacion")).to_contain_text(herramienta)
        check(f"{fichero}: plan previo de {herramienta} sin tocar el proyecto", J(f"{S}.project.findings.length") == antes)
    imp.locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / "burp-ejemplo.xml"))
    expect(page.get_by_test_id("plan-importacion")).to_contain_text("Burp Suite")
    page.get_by_role("button", name="Incorporar al proyecto").click()
    burp = J(f"{S}.project.findings.filter(f => f.id.startsWith('BRP-')).map(f => f.assetId)")
    check("Burp (con su DTD inerte) añade 2 hallazgos al portal por su IP y sin guardar peticiones", burp == ["a01", "a01"] and "SECRETO" not in J(f"JSON.stringify({S}.project)"), burp)
    # Validación ofensiva registrada en la ficha
    J(f"{S}.selectFinding('H-002')")
    page.get_by_role("dialog").get_by_role("button", name="Validar").click()
    form = page.get_by_test_id("form-validacion")
    form.locator("textarea").fill("")
    form.get_by_role("button", name="Guardar validación").click()
    check("sin prueba no se guarda la validación y se explica", form.get_by_text("Describe la prueba").count() == 1 and not J(f"{S}.project.findings.find(f => f.id === 'H-002').validation"))
    form.get_by_role("textbox", name="Probado por").fill("Equipo rojo")
    form.locator("textarea").fill("Ejecución remota confirmada con el módulo de ProxyShell en preproducción; shell como SYSTEM.")
    form.get_by_role("button", name="Guardar validación").click()
    page.get_by_test_id("ficha-validacion").wait_for()
    h2 = J(f"{S}.project.findings.find(f => f.id === 'H-002')")
    check("«Explotado» deja el hallazgo validado y la ficha enseña la prueba", h2["status"] == "validado" and h2["validation"]["result"] == "explotado" and page.get_by_test_id("ficha-validacion").count() == 1)
    page.keyboard.press("Escape")
    # Retest: mitigar deja pendiente; confirmar lo verifica
    J(f"{S}.setStatus('H-003', 'mitigado')")
    check("mitigar deja la corrección pendiente de verificar", J(f"{S}.project.findings.find(f => f.id === 'H-003').retest.state") == "pendiente")
    nav(page, "Movilización")
    panel = page.get_by_test_id("panel-retest")
    check("Movilización lista las correcciones pendientes de verificar", "H-003" in panel.get_by_test_id("retest-pendientes").inner_text())
    panel.get_by_role("button", name="Confirmar la verificación de H-003").click()
    check("confirmar la verificación la deja verificada", J(f"{S}.project.findings.find(f => f.id === 'H-003').retest.state") == "verificado")
    nav(page, "Priorización")


ECO = ROOT / "shared" / "samples" / "ecosistema"


def ecosistema(page, J):
    """Fase 4: KAIROS, Compliance Studio, ENS AD Auditor, MCP-Shield, Rosetta y Norvik por fichero, con vista previa antes de aplicar."""
    J(f"{S}.loadDemo()")
    nav(page, "Ecosistema")
    zona = page.get_by_test_id("eco-importar")
    entrada = zona.locator('input[type="file"]')
    check("Ecosistema: siete herramientas con lo que reciben y envían", all(page.get_by_test_id(f"eco-tool-{t}").count() == 1 for t in ("rosetta", "studio", "kairos", "adauditor", "mcpshield", "norvik", "argos")))
    # Fichero que no es del ecosistema
    entrada.set_input_files({"name": "otro.json", "mimeType": "application/json", "buffer": b'{"hola": 1}'})
    zona.get_by_role("alert").wait_for()
    check("un JSON ajeno se rechaza con un mensaje", zona.get_by_role("alert").count() == 1 and "No es un fichero del ecosistema" in zona.get_by_role("alert").inner_text())
    # KAIROS: criticidad desde el BIA
    antes = J(f"{S}.project.assets.find(a => a.id === 'a04').criticality")
    entrada.set_input_files(str(ECO / "kairos-meridiano.json"))
    prev = page.get_by_test_id("eco-kairos")
    prev.locator("tbody tr").first.wait_for()
    check("KAIROS: vista previa con 6 activos emparejados sin tocar el proyecto", prev.locator("tbody tr").count() == 6 and J(f"{S}.project.assets.find(a => a.id === 'a04').criticality") == antes, (prev.locator("tbody tr").count(), antes, J(f"{S}.project.assets.find(a => a.id === 'a04').criticality")))
    prev.get_by_label("Activo de CTEM-Nexus para Exchange OWA (correo)").select_option("")
    prev.get_by_role("button", name="Aplicar criticidades").click()
    check("KAIROS: APP01 sube a criticidad 5 y queda etiquetado; el desvinculado no", J(f"{S}.project.assets.find(a => a.id === 'a04').criticality") == 5 and "kairos:A-04" in J(f"{S}.project.assets.find(a => a.id === 'a04').tags") and not any(t.startswith("kairos:") for t in J(f"{S}.project.assets.find(a => a.id === 'a02').tags")))
    with page.expect_download() as d:
        page.get_by_test_id("eco-tool-kairos").get_by_role("button", name="Riesgo de interrupción").click()
    k = json.loads(pathlib.Path(d.value.path()).read_text(encoding="utf-8"))
    check("KAIROS: el sobre de vuelta trae los 5 activos vinculados", k["format"] == "yrd-ecosistema" and k["tipo"] == "activos" and len(k["datos"]) == 5)
    # Compliance Studio: categoría ENS → plazos
    entrada.set_input_files(str(ECO / "studio-meridiano.json"))
    page.get_by_test_id("eco-studio").get_by_role("button", name="Usar la categoría ENS").click()
    check("Studio: categoría MEDIA y política de plazos ENS", J(f"{S}.project.ens.category") == "MEDIA" and J(f"{S}.project.slaPolicy") == "ens_media")
    studio = page.get_by_test_id("eco-tool-studio")
    studio.get_by_label("Activo de destino en Studio").fill("ACT-001")
    with page.expect_download() as d:
        studio.get_by_role("button", name="Evidencia técnica").click()
    ev = json.loads(pathlib.Path(d.value.path()).read_text(encoding="utf-8"))
    check("Studio: evidencia técnica en su formato y al activo elegido", ev["formato"] == "ens-studio-hallazgos" and ev["hallazgos"] and all(h["activoId"] == "ACT-001" for h in ev["hallazgos"]))
    # ENS AD Auditor: hallazgos de identidad sobre el controlador de dominio
    antes = J(f"{S}.project.findings.length")
    entrada.set_input_files(str(ECO / "ens-ad-auditor-meridiano.json"))
    ad = page.get_by_test_id("eco-adauditor")
    ad.wait_for()
    check("AD Auditor: avisa de datos de ejemplo y propone el DC", ad.get_by_role("status").count() == 1 and ad.get_by_role("combobox").input_value() == "a06")
    ad.get_by_role("button", name="Importar hallazgos").click()
    nuevos = J(f"{S}.project.findings.filter(f => f.id.startsWith('ADA-')).length")
    check("AD Auditor: 6 alertas, sin duplicar las que ya estaban (se funden en el hallazgo existente)", nuevos >= 1 and J(f"{S}.project.findings.length") == antes + nuevos and J(f"{S}.project.findings.filter(f => (f.sources || []).includes('adauditor')).length") == 6, (nuevos, J(f"{S}.project.findings.length") - antes))
    check("AD Auditor: queda en el registro de importaciones y de intercambios", J(f"{S}.project.imports[0].source") == "adauditor" and J(f"{S}.project.ecoLog.some(l => l.tool === 'ens-ad-auditor')"))
    # Sobres «yrd-ecosistema» de las herramientas hermanas: misma vista previa que sus ficheros nativos
    entrada.set_input_files(str(ECO / "kairos-bia-meridiano.json"))
    prev = page.get_by_test_id("eco-kairos"); prev.locator("tbody tr").first.wait_for()
    check("sobre «bia» de KAIROS: la misma vista previa de 6 activos que su proyecto", prev.locator("tbody tr").count() == 6)
    entrada.set_input_files(str(ECO / "studio-soa-meridiano.json"))
    page.get_by_test_id("eco-studio").wait_for()
    check("sobre «soa» de Compliance Studio: categoría MEDIA en la vista previa", "MEDIA" in page.get_by_test_id("eco-studio").inner_text())
    antes = J(f"{S}.project.findings.length")
    entrada.set_input_files(str(ECO / "ens-ad-auditor-hallazgos-meridiano.json"))
    ad = page.get_by_test_id("eco-adauditor"); ad.wait_for()
    ad.get_by_role("button", name="Importar hallazgos").click()
    check("sobre «hallazgos» de ENS AD Auditor: se reconoce y no duplica lo ya importado del informe", J(f"{S}.project.findings.length") == antes, (antes, J(f"{S}.project.findings.length")))
    # MCP-Shield: sobre «hallazgos» de una configuración MCP, sobre el equipo que ejecuta el cliente
    antes = J(f"{S}.project.findings.length")
    entrada.set_input_files(str(ECO / "mcp-shield-hallazgos-ejemplo.json"))
    mcp = page.get_by_test_id("eco-mcpshield"); mcp.wait_for()
    total = len(json.loads((ECO / "mcp-shield-hallazgos-ejemplo.json").read_text(encoding="utf-8"))["datos"])
    check("MCP-Shield: vista previa con riesgo, nota y un activo nuevo sin tocar el proyecto", "riesgo 98/100" in mcp.inner_text() and "nota F" in mcp.inner_text() and mcp.get_by_role("combobox").input_value() == "" and J(f"{S}.project.findings.length") == antes)
    mcp.get_by_role("button", name="Importar hallazgos").click()
    check("MCP-Shield: cada hallazgo entra con su guía y en el registro de intercambios", J(f"{S}.project.findings.filter(f => (f.sources || []).includes('mcpshield') && f.remediation.length).length") == total and J(f"{S}.project.ecoLog.some(l => l.tool === 'mcp-shield')"), (total, J(f"{S}.project.findings.length") - antes))
    entrada.set_input_files(str(ECO / "mcp-shield-hallazgos-ejemplo.json"))
    mcp = page.get_by_test_id("eco-mcpshield"); mcp.wait_for()
    antes = J(f"{S}.project.findings.length")
    mcp.get_by_role("button", name="Importar hallazgos").click()
    check("MCP-Shield: reimportar el mismo sobre no duplica hallazgos", J(f"{S}.project.findings.length") == antes, (antes, J(f"{S}.project.findings.length")))
    # Rosetta: evidencia por control y vuelta con los estados
    with page.expect_download() as d:
        page.get_by_test_id("eco-tool-rosetta").get_by_role("button", name=re.compile("Evidencia por control")).click()
    ro = json.loads(pathlib.Path(d.value.path()).read_text(encoding="utf-8"))
    check("Rosetta: sobre de hallazgos por control con identificadores ISO sin texto", ro["tipo"] == "hallazgos" and ro["datos"] and all(all(re.fullmatch(r"A\d+\.\d+", x) for x in c["iso27001"]) for c in ro["datos"]))
    entrada.set_input_files(str(ECO / "rosetta-a-ctem.json"))
    page.get_by_test_id("eco-rosetta").get_by_role("button", name="Vincular con Rosetta").click()
    check("Rosetta: estados vinculados y contradicciones señaladas", J(f"Object.keys({S}.project.rosetta.estados).length") >= 100 and page.get_by_test_id("eco-contradicciones").locator("li").count() >= 1)
    # Norvik: responsables por CSV
    entrada.set_input_files(str(ECO / "responsables-norvik.csv"))
    rsp = page.get_by_test_id("eco-responsables")
    rsp.locator("tbody tr").first.wait_for()
    check("Norvik: 3 cambios de responsable y el activo inexistente sin emparejar", rsp.locator("tbody tr").count() == 3 and "Servidor inexistente" in rsp.inner_text())
    rsp.get_by_role("button", name="Aplicar responsables").click()
    check("Norvik: responsables aplicados", J(f"{S}.project.assets.find(a => a.id === 'a01').owner") == "Lucía Romero (Product Owner web)")
    with page.expect_download() as d:
        page.get_by_test_id("eco-tool-norvik").get_by_role("button", name="Indicadores del ciclo").click()
    nv = json.loads(pathlib.Path(d.value.path()).read_text(encoding="utf-8"))
    check("Norvik: indicadores con índice, SLA y MTTR", {"indice_exposicion", "sla_cumplimiento", "mttr_dias"} <= {i["indicador"] for i in nv["datos"]})
    check("el registro de intercambios guarda entradas y salidas", page.get_by_test_id("eco-registro").locator("tbody tr").count() >= 8)
    # Ficha del hallazgo: controles con el estado de Rosetta y ARGOS
    J(f"{S}.setView('priorizacion')"); J(f"{S}.selectFinding('H-001')")
    det = page.get_by_role("dialog")
    check("la ficha lista los controles afectados con ENS e ISO", "OPE-04" in det.get_by_test_id("controles-hallazgo").inner_text() and "op.exp.4" in det.get_by_test_id("controles-hallazgo").inner_text())
    check("la ficha enlaza la máquina de ARGOS en otra pestaña", det.get_by_test_id("argos-hallazgo").get_by_role("link").first.get_attribute("href").startswith("https://heindall92.github.io/argos-grc/#maquina/") and det.get_by_test_id("argos-hallazgo").get_by_role("link").first.get_attribute("target") == "_blank")
    page.keyboard.press("Escape")
    # El proyecto exportado conserva el vínculo y se sanea al volver a cargarlo
    p = json.loads(J(f"JSON.stringify({S}.project)"))
    check("el proyecto guarda política de plazos, ENS, Rosetta y registro", p["slaPolicy"] == "ens_media" and p["ens"]["category"] == "MEDIA" and p["rosetta"]["estados"] and len(p["ecoLog"]) >= 8)


def movil(b):
    print("Móvil · 390 px")
    ctx, page, problemas = abrir(b, 390, 844, "light")
    page.evaluate(f"{S}.loadDemo()")
    barra = page.get_by_role("navigation", name="Secciones")
    check("barra inferior con cinco destinos", barra.get_by_role("button").count() == 5)
    barra.get_by_role("button", name="Priorización").click()
    page.get_by_test_id("tarjetas-hallazgos").wait_for()
    check("la barra inferior navega", page.evaluate(f"{S}.view") == "priorizacion")
    check("en móvil, Priorización muestra tarjetas y no la tabla", page.get_by_test_id("tarjetas-hallazgos").is_visible() and not page.locator("table").first.is_visible())
    page.evaluate("document.getElementById('contenido').scrollTop = 600")
    page.wait_for_timeout(200)
    aviso = page.get_by_text("Caso de ejemplo con datos ficticios.")
    check("el aviso de datos de ejemplo no se queda fijo al desplazar", aviso.bounding_box() is None or aviso.bounding_box()["y"] < 0, aviso.bounding_box())
    cuenta = page.get_by_role("button", name=re.compile("^Cuenta"))
    check("en móvil la cuenta está en la barra superior", cuenta.count() == 1)
    ancho = page.evaluate("document.documentElement.scrollWidth")
    check("sin desplazamiento horizontal de la página", ancho <= 390, ancho)
    # Nada recortado: ningún texto visible se sale de la pantalla (salvo dentro de zonas con desplazamiento horizontal).
    recorte = """() => {
      const W = window.innerWidth;
      const scrollable = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth) return true; } return false; };
      const out = [];
      for (const el of document.querySelectorAll('main td, main th, main li, main p, main h2, main h3, main dd')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
        if (r.right > W + 1 && !scrollable(el)) out.push(el.tagName + ': ' + (el.textContent || '').trim().slice(0, 40));
      }
      return out.slice(0, 5);
    }"""
    for v in ["panel", "alcance", "priorizacion", "rutas", "mitre", "simulacion", "movilizacion", "ecosistema", "ajustes"]:
        page.evaluate(f"{S}.setView('{v}')")
        page.wait_for_timeout(250)
        fuera = page.evaluate(recorte)
        check(f"en móvil, «{v}» no recorta contenido por la derecha", not fuera, fuera)
    page.evaluate(f"{S}.setView('movilizacion')")
    check("en móvil, los riesgos principales se ven como tarjetas", page.get_by_test_id("tarjetas-riesgos").is_visible())
    page.evaluate(f"{S}.setView('mitre')")
    check("en móvil, el mapa ATT&CK es una lista por táctica y no la matriz", page.get_by_test_id("lista-attack").is_visible() and not page.get_by_test_id("matriz-attack").is_visible())
    barra.get_by_role("button", name="Más").click()
    page.get_by_role("button", name="Mapa ATT&CK").click()
    check("«Más» lleva al mapa ATT&CK", page.evaluate(f"{S}.view") == "mitre")
    barra.get_by_role("button", name="Más").click()
    page.get_by_role("button", name="¿Y si…?").click()
    check("«Más» lleva a la simulación", page.evaluate(f"{S}.view") == "simulacion")
    barra.get_by_role("button", name="Más").click()
    page.get_by_role("button", name="Alcance y activos").click()
    check("«Más» lleva a las vistas secundarias", page.evaluate(f"{S}.view") == "alcance")
    check("sin errores de consola ni peticiones externas", not problemas, problemas[:5])
    ctx.close()


IDB_HALLAZGOS = """() => new Promise((ok) => {
  const r = indexedDB.open('ctem-nexus');
  r.onsuccess = () => { try { const s = r.result.transaction('datos').objectStore('datos'); const g = s.get('proyecto');
    // Los proyectos grandes llevan los hallazgos en trozos aparte.
    g.onsuccess = () => { const t = s.getAll(IDBKeyRange.bound('hallazgos:', 'hallazgos:~')); t.onsuccess = () => ok(g.result ? g.result.findings.length + t.result.flat().length : null); }; } catch (e) { ok(null); } };
  r.onerror = () => ok(null);
})"""


def proyecto_grande(n):
    """Proyecto sintético del tamaño de un Nessus mediano: con 6.000 hallazgos pasa de los 5 MB de localStorage."""
    activos = [{"id": f"A-{i}", "name": f"Servidor {i}", "type": "servidor", "ip": f"10.0.{i // 256}.{i % 256}", "owner": "TI",
                "criticality": 5 if i % 50 == 0 else 1 + i % 4, "internetExposed": i % 20 == 1, "tags": []} for i in range(300)]
    hallazgos = [{"id": f"H-{i}", "title": f"Hallazgo {i} de un escáner", "kind": "cve", "cve": f"CVE-2025-{10000 + i}", "cvss": 4 + (i % 60) / 10,
                  "epss": (i % 30) / 100, "kev": i % 33 == 0, "exploitPublic": i % 10 == 0, "assetId": f"A-{i % 300}", "status": "abierto",
                  "remediation": "generic", "description": "x" * 400, "evidence": "y" * 300, "detectedAt": "2026-10-01"} for i in range(n)]
    return {"format": "ctem-nexus", "version": 1, "name": f"Carga {n}", "demo": False, "assets": activos, "ranges": [], "findings": hallazgos, "edges": []}


def guardado(b, tmp):
    """1.3.0: el proyecto vive en IndexedDB, migra el formato antiguo y nunca falla en silencio."""
    print("Guardado · IndexedDB")
    grande = tmp / "proyecto-6000.json"
    grande.write_text(json.dumps(proyecto_grande(6000)), encoding="utf-8")

    # Un proyecto que no cabía en localStorage se guarda y sobrevive a recargar.
    ctx, page, problemas = abrir(b)
    nav(page, "Ajustes y datos")
    page.locator('input[type=file][accept*="json"]').first.set_input_files(str(grande))
    esperar(page, f"{S}.project.findings.length === 6000 && {S}.guardado.estado === 'guardado'", 20000)
    estado = page.get_by_test_id("estado-guardado").first
    check("tras importar 6.000 hallazgos, «Guardado» junto al nombre del proyecto", estado.get_attribute("data-estado") == "guardado" and "Guardado" in estado.inner_text(), estado.inner_text())
    check("los 6.000 hallazgos están en IndexedDB", page.evaluate(IDB_HALLAZGOS) == 6000, page.evaluate(IDB_HALLAZGOS))
    check("Ajustes dice dónde se guarda", "IndexedDB" in page.get_by_test_id("almacenamiento").inner_text(), page.get_by_test_id("almacenamiento").inner_text())
    page.reload()
    esperar(page, f"!!window.__CTEM__ && {S}.guardado.estado === 'guardado' && {S}.project.findings.length === 6000", 20000)
    check("al recargar siguen los 6.000 hallazgos (en la 1.2.1 se perdían sin aviso)", page.evaluate(f"{S}.project.name") == "Carga 6000")
    check("guardado: sin errores de consola ni peticiones", not problemas, "; ".join(problemas[:3]))
    ctx.close()

    # Migración: un proyecto guardado por la 1.2.1 en localStorage pasa a IndexedDB y libera su espacio.
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    ctx.add_init_script("""if (!sessionStorage.getItem('sembrado')) { sessionStorage.setItem('sembrado', '1');
      localStorage.setItem('ctem-nexus:v1', JSON.stringify({ project: { format: 'ctem-nexus', version: 1, name: 'De la 1.2.1', demo: false, assets: [], ranges: [], findings: [], edges: [] }, settings: { lang: 'es', theme: 'light' } })); }""")
    page = ctx.new_page()
    page.goto(APP)
    esperar(page, f"!!window.__CTEM__ && {S}.guardado.estado === 'guardado'", 10000)
    check("migración: el proyecto de localStorage aparece", page.evaluate(f"{S}.project.name") == "De la 1.2.1")
    check("migración: pasa a IndexedDB y la clave antigua se borra", page.evaluate(IDB_HALLAZGOS) == 0 and page.evaluate("localStorage.getItem('ctem-nexus:v1')") is None)
    check("migración: los ajustes se conservan", page.evaluate("JSON.parse(localStorage.getItem('ctem-nexus:ajustes')).theme") == "light")
    ctx.close()

    # Sin espacio: aviso fijo con el motivo, «Reintentar» y «Exportar proyecto ahora».
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce", accept_downloads=True)
    ctx.add_init_script("""const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...a) { if (window.__sinEspacio) throw new DOMException('Cuota superada', 'QuotaExceededError'); return put.apply(this, a); };""")
    page = ctx.new_page()
    page.goto(APP)
    esperar(page, f"!!window.__CTEM__ && {S}.guardado.estado === 'guardado'", 10000)
    page.evaluate("window.__sinEspacio = true")
    page.get_by_role("button", name="Cargar datos de demo").click()
    aviso = page.get_by_test_id("aviso-guardado")
    expect(aviso).to_be_visible(timeout=5000)
    check("sin espacio: aviso con role=alert y el motivo", aviso.get_attribute("role") == "alert" and "no tiene más espacio" in aviso.inner_text(), aviso.inner_text()[:160])
    check("sin espacio: «Sin guardar» junto al nombre del proyecto", page.get_by_test_id("estado-guardado").first.inner_text() == "Sin guardar")
    check("sin espacio: el aviso no se puede cerrar", aviso.get_by_role("button", name=re.compile("Ocultar|Cerrar")).count() == 0)
    with page.expect_download() as d:
        aviso.get_by_role("button", name="Exportar proyecto ahora").click()
    exportado = json.loads(pathlib.Path(d.value.path()).read_text(encoding="utf-8"))
    check("«Exportar proyecto ahora» descarga el proyecto entero", exportado.get("format") == "ctem-nexus" and len(exportado.get("findings", [])) == 20)
    page.evaluate("window.__sinEspacio = false")
    aviso.get_by_role("button", name="Reintentar").click()
    expect(aviso).to_have_count(0, timeout=5000)
    check("al reintentar con espacio se guarda y el aviso desaparece", page.evaluate(IDB_HALLAZGOS) == 20)
    ctx.close()


def nessus_grande(hosts, por_host, relleno=600):
    """Nessus sintético: `hosts` equipos con `por_host` resultados cada uno (50 complementos con un CVE por resultado)."""
    partes = ['<?xml version="1.0" ?><NessusClientData_v2><Policy><policyName>Red completa</policyName></Policy><Report name="carga">']
    pad = "x" * relleno
    for h in range(hosts):
        ip = f"10.9.{h // 256}.{h % 256}"
        partes.append(f'<ReportHost name="{ip}"><HostProperties><tag name="host-ip">{ip}</tag><tag name="host-fqdn">nodo{h}.carga.example</tag></HostProperties>')
        for i in range(por_host):
            partes.append(f'<ReportItem port="443" svc_name="www" protocol="tcp" severity="{1 + i % 4}" pluginID="{200000 + i % 50}" pluginName="Complemento {i % 50}">'
                          f'<cve>CVE-2024-{20000 + i}</cve><cvss3_base_score>{4 + i % 6}.0</cvss3_base_score><synopsis>Sinopsis</synopsis><plugin_output>{pad}</plugin_output></ReportItem>')
        partes.append("</ReportHost>")
    partes.append("</Report></NessusClientData_v2>")
    return "".join(partes)


LARGAS = """window.__largas = [];
try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__largas.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}"""


def datos_reales(b, tmp):
    """1.3.0: un Nessus de 30.000 resultados se lee en segundo plano, con progreso, resumen y cancelar; las tablas
    se virtualizan y el motor calcula en un Worker sin bloquear la página."""
    print("Datos reales · Worker, resumen, cancelar y virtualización")
    fichero = tmp / "red-30000.nessus"
    fichero.write_text(nessus_grande(400, 75), encoding="utf-8")
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    ctx.add_init_script(LARGAS)
    page = ctx.new_page()
    problemas = []
    page.on("console", lambda m: m.type == "error" and problemas.append(m.text))
    page.on("pageerror", lambda e: problemas.append(str(e)))
    page.on("request", lambda r: not r.url.startswith(("file:", "data:", "blob:")) and problemas.append(r.url))
    page.goto(APP)
    esperar(page, f"!!window.__CTEM__ && {S}.guardado.estado === 'guardado'", 10000)
    page.evaluate(f"{S}.reset()")
    nav(page, "Ajustes y datos")
    page.get_by_role("button", name="Importar escáner o catálogo").click()
    modal = page.get_by_test_id("importador-escaner")

    # Cancelar: la lectura se detiene y no queda ni error ni plan. Con un fichero de 100.000 resultados hay margen.
    enorme = tmp / "red-100000.nessus"
    enorme.write_text(nessus_grande(1000, 100), encoding="utf-8")
    # Sin carreras: un observador dentro de la página anota la barra y pulsa «Cancelar» en cuanto aparece (en una
    # máquina rápida la lectura puede acabar entre dos pasos de Playwright).
    page.evaluate("""() => { window.__progreso = new Promise((ok) => {
      const mirar = () => {
        const p = document.querySelector('[data-testid=progreso-tarea]');
        if (!p) return false;
        const r = { texto: p.textContent, barras: p.querySelectorAll('[role=progressbar]').length, estado: p.querySelectorAll('[role=status]').length };
        [...p.querySelectorAll('button')].find((b) => b.textContent.includes('Cancelar')).click();
        ok(r);
        return true;
      };
      const o = new MutationObserver(() => { if (mirar()) o.disconnect(); });
      o.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => { o.disconnect(); ok(null); }, 60000);
    }); }""")
    modal.locator("input[type=file]").set_input_files(str(enorme))
    visto = page.evaluate("window.__progreso")
    check(f"un Nessus de {enorme.stat().st_size / 1048576:.0f} MB enseña el progreso (role=progressbar y role=status) mientras se lee",
          bool(visto) and visto["barras"] == 1 and visto["estado"] == 1 and "el informe" in visto["texto"], str(visto))
    expect(page.get_by_test_id("progreso-tarea")).to_have_count(0, timeout=3000)
    page.wait_for_timeout(500)
    check("«Cancelar» detiene la lectura sin error ni plan", modal.get_by_role("alert").count() == 0 and page.get_by_test_id("plan-importacion").count() == 0)

    # Leer de verdad: resumen con las tres opciones y sin bloquear la página.
    page.evaluate("window.__largas = []")
    modal.locator("input[type=file]").set_input_files(str(fichero))
    resumen = page.get_by_test_id("resumen-escaneo")
    expect(resumen).to_be_visible(timeout=60000)
    largas_lectura = page.evaluate("window.__largas.slice()")
    check("el resumen previo aparece con más de 20.000 resultados", "30.000 resultados" in resumen.inner_text() and resumen.get_by_role("radio").count() == 3, resumen.inner_text()[:160])
    check("leer el Nessus en el Worker no bloquea la página más de 200 ms seguidos", max(largas_lectura or [0]) < 200, f"tareas largas: {sorted(largas_lectura)[-5:]}")
    plan = page.get_by_test_id("plan-importacion")
    check("con «Todo», el plan incluye los 30.000 resultados", "30.000" in plan.inner_text())
    resumen.get_by_role("radio", name=re.compile("Agrupar por complemento")).check()
    expect(plan).to_contain_text("20.000", timeout=5000)
    check("«Agrupar por complemento» deja un hallazgo por complemento y equipo (400 × 50)", "20.000" in plan.inner_text(), plan.inner_text()[:200])
    page.get_by_role("button", name="Incorporar al proyecto").click()
    esperar(page, f"{S}.project.findings.length === 20000 && {S}.project.assets.length === 400", 20000)
    check("se incorporan 20.000 hallazgos y 400 activos", True)

    # El motor calcula en el Worker: aviso «Calculando…» y las vistas responden.
    aviso = page.get_by_test_id("aviso-calculo")
    check("el aviso de cálculo es una región role=status", aviso.get_attribute("role") == "status")
    esperar(page, "!document.querySelector('[data-testid=aviso-calculo]').textContent", 30000)
    page.evaluate("window.__largas = []")
    tiempos = {}
    for vista in ["Priorización", "Rutas de ataque", "Movilización", "Alcance", "¿Y si…?"]:
        t = page.evaluate("performance.now()")
        nav(page, vista)
        page.wait_for_timeout(50)
        tiempos[vista] = round(page.evaluate("performance.now()") - t)
    check("con 20.000 hallazgos, cada vista responde en menos de 1 s", all(v < 1000 for v in tiempos.values()), str(tiempos))

    # Agrupación: con 20.000 hallazgos se agrupa por CVE desde el principio; cada grupo se despliega con teclado.
    nav(page, "Priorización")
    agrupar = page.get_by_test_id("agrupar-cve")
    check("con más de 1.500 hallazgos, Priorización agrupa por CVE desde el principio", agrupar.is_checked())
    grupo = page.locator("tr[data-grupo]").first
    boton = grupo.get_by_role("button")
    check("cada grupo dice en cuántos activos está y cuántos siguen abiertos", re.search(r"\d+ activos", grupo.inner_text()) is not None and "abiertos" in grupo.inner_text(), grupo.inner_text()[:160])
    boton.focus()
    page.keyboard.press("Enter")
    expect(boton).to_have_attribute("aria-expanded", "true")
    clave = grupo.get_attribute("data-grupo")
    miembros = page.locator(f"tr[data-en-grupo='{clave}']").count()
    check("Intro despliega el grupo (aria-expanded) y enseña sus hallazgos debajo", miembros > 1, f"{miembros} filas")
    page.keyboard.press("Enter")
    expect(boton).to_have_attribute("aria-expanded", "false")
    check("y lo vuelve a plegar", page.locator(f"tr[data-en-grupo='{clave}']").count() == 0)
    agrupar.uncheck()

    # Virtualización: la tabla declara cuántas filas hay y solo pinta las visibles.
    tabla = page.locator("table[aria-rowcount]").first
    expect(tabla).to_have_attribute("aria-rowcount", "20001", timeout=5000)
    filas = tabla.locator("tbody tr:not([data-hueco])").count()
    check("Priorización: aria-rowcount = 20.001 y menos de 100 filas pintadas", tabla.get_attribute("aria-rowcount") == "20001" and filas < 100, f"rowcount {tabla.get_attribute('aria-rowcount')}, filas {filas}")
    tabla.evaluate("t => { const c = t.closest('.overflow-auto'); c.scrollTop = c.scrollHeight; }")
    page.wait_for_timeout(300)
    ultima = tabla.locator("tbody tr[aria-rowindex='20001']")
    check("al bajar hasta el final se pinta la última fila (aria-rowindex 20001)", ultima.count() == 1)
    check("datos reales: sin errores de consola ni peticiones", not problemas, "; ".join(problemas[:3]))
    ctx.close()


def red_grande(n):
    """n equipos en seis segmentos; cada uno lleva a otros más adentro. Determinista."""
    seg = ["DMZ", "Aplicaciones", "Usuarios", "Datos", "Gestión", "Planta"]
    return {
        "format": "ctem-nexus", "version": 1, "name": "Red grande", "demo": False, "edges": [],
        "ranges": [{"id": f"r{k}", "cidr": f"10.{k}.0.0/16", "label": s, "inScope": True} for k, s in enumerate(seg)],
        "assets": [{"id": f"n{i}", "name": f"srv-{i:04d}", "type": "servidor", "ip": f"10.{i * 6 // n}.{i % 4}.{i % 250 + 1}", "owner": "TI", "criticality": 5 if i >= n - 5 else 3, "internetExposed": i < 10, "tags": []} for i in range(n)],
        "findings": [{"id": f"H-{i}", "title": f"Fallo {i}", "kind": "cve", "cvss": 7, "epss": 0.3, "kev": i % 30 == 0, "exploitPublic": i % 4 == 0, "assetId": f"n{i % n}", "status": "abierto", "remediation": "patch_cve",
                      "leadsTo": [f"n{min(n - 1, i % n + 1 + i * 37 % (n // 6))}"]} for i in range(int(n * 1.4))],
    }


def grafo_de_ataque(b, tmp):
    """1.5.0: escenarios, objetivos, reglas de red, identidades, corte mínimo y vistas del grafo."""
    print("Grafo de ataque")
    ctx, page, problemas = abrir(b)
    J = page.evaluate
    rutas = lambda: page.get_by_test_id("ruta")
    J(f"{S}.loadDemo()")
    nav(page, "Rutas de ataque")

    # Escenarios de brecha asumida
    tabla = page.get_by_test_id("tabla-escenarios")
    filas = tabla.locator("tbody tr")
    expect(filas).to_have_count(3)
    check("tabla de escenarios: Internet y los dos del ejemplo, con sus cifras", filas.count() == 3 and "7" in filas.nth(0).inner_text() and "90,9" in filas.nth(0).inner_text(), filas.nth(0).inner_text())
    puntos = J(f"JSON.stringify({S}.project.findings)")
    tabla.get_by_role("radio", name="Puesto de usuario comprometido").check()
    expect(rutas()).to_have_count(4)
    check("al cambiar de escenario cambian las rutas y todas salen de él", all(x.startswith("Puesto de usuario comprometido") for x in [r.locator("span").nth(1).inner_text() for r in rutas().all()]), rutas().first.inner_text())
    check("cambiar de escenario no toca los hallazgos", J(f"JSON.stringify({S}.project.findings)") == puntos)
    page.get_by_role("button", name="Añadir escenario").click()
    form = page.get_by_role("dialog", name="Nuevo escenario")
    guardar = form.get_by_role("button", name="Guardar y ver sus rutas")
    check("un escenario sin activos no se puede guardar", guardar.is_disabled())
    form.get_by_label("Tipo").select_option("wifi")
    form.get_by_role("checkbox", name=re.compile("Servidor de aplicaciones")).check()
    guardar.click()
    expect(filas).to_have_count(4)
    check("el escenario nuevo queda activo y se guarda en el proyecto", J(f"{S}.project.scenarios.at(-1).kind") == "wifi" and J(f"{S}.project.activeScenario === {S}.project.scenarios.at(-1).id"))
    tabla.get_by_role("button", name="Eliminar Red wifi").click()
    expect(filas).to_have_count(3)
    check("al borrar el escenario activo se vuelve a Internet", tabla.get_by_role("radio", name="Internet").is_checked() and rutas().count() == 7)

    # Objetivos: a mano y por función de negocio de KAIROS
    obj = page.get_by_test_id("objetivos")
    check("por defecto, los objetivos son los de criticidad 5", obj.locator("li").count() == 2)
    nav(page, "Ecosistema")
    page.get_by_test_id("eco-importar").locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / "ecosistema" / "kairos-bia-meridiano.json"))
    page.get_by_test_id("eco-kairos").get_by_role("button", name="Aplicar criticidades").click()
    esperar(page, f"!!{S}.project.kairos")
    nav(page, "Rutas de ataque")
    obj.get_by_role("button", name="Elegir objetivos").click()
    ed = page.get_by_role("dialog", name="Objetivos del atacante")
    funciones = ed.get_by_test_id("funciones-kairos").get_by_role("button")
    check("con el BIA de KAIROS se puede elegir por función de negocio", funciones.count() >= 1, funciones.count())
    while ed.get_by_role("checkbox", checked=True).count():
        ed.get_by_role("checkbox", checked=True).first.uncheck()
    ed.get_by_role("checkbox", name=re.compile("Entidad de certificación")).check()
    ed.get_by_role("button", name="Guardar objetivos").click()
    expect(obj.locator("li")).to_have_count(1)
    check("elegir otro objetivo recalcula las rutas hacia él", "PKI-CA01" in obj.inner_text() and all("PKI-CA01" in x for x in rutas().all_inner_texts()) and rutas().count() > 0, obj.inner_text()[:120])
    J(f"{S}.loadDemo()")

    # Reglas de red: sin ellas nada cambia; al aplicarlas se descarta lo que el cortafuegos no permite
    nav(page, "Alcance y activos")
    red = page.get_by_test_id("reglas-red")
    red.get_by_role("switch", name=re.compile("Aplicar las reglas")).click()
    red.get_by_role("checkbox", name="De DMZ pública a Puestos de usuario").uncheck()
    nav(page, "Rutas de ataque")
    cortados = page.get_by_test_id("cortados-red")
    expect(cortados).to_be_visible()
    cortados.locator("summary").click()
    check("quitar una regla corta sus movimientos y dice cuáles", rutas().count() < 7 and "Citrix NetScaler Gateway → Estaciones de trabajo" in cortados.inner_text(), f"{rutas().count()} rutas; {cortados.inner_text()[:160]}")
    J(f"{S}.loadDemo()")

    # Nmap desde un segmento: marca solo las reglas que demuestra
    J(f"{S}.setNetwork({{enabled: false, rules: []}})")
    nav(page, "Alcance y activos")
    page.get_by_role("button", name="Importar Nmap XML").first.click()
    modal = page.get_by_role("dialog", name=re.compile("Nmap"))
    modal.locator('input[type="file"]').set_input_files(str(NMAP))
    modal.get_by_role("button", name="Analizar escaneo").click()
    expect(modal.get_by_text("Escaneo analizado con éxito")).to_be_visible()
    modal.get_by_label("¿Desde dónde se lanzó?").select_option(label="Puestos de usuario · 10.10.50.0/24")
    modal.get_by_role("button", name="Incorporar activos al programa CTEM").click()
    reglas = J(f"{S}.project.network.rules")
    puestos = J(f"{S}.project.ranges.find(r => r.label === 'Puestos de usuario').id")
    check("un Nmap lanzado desde un segmento añade reglas que salen de él", len(reglas) >= 1 and all(r["from"] == puestos for r in reglas), reglas)

    # Directorio activo: varios ficheros a la vez
    J(f"{S}.reset()")
    nav(page, "Alcance y activos")
    page.get_by_role("button", name="Importar BloodHound").first.click()
    bh = page.get_by_role("dialog").filter(has_text="BloodHound")
    bh.locator('input[type="file"]').set_input_files([str(p) for p in sorted((ROOT / "shared" / "samples" / "sharphound").glob("*.json"))])
    check("SharpHound: se eligen los seis ficheros a la vez", bh.get_by_role("list", name="Ficheros elegidos").locator("li").count() == 6)
    bh.get_by_role("button", name="Analizar BloodHound").click()
    bh.get_by_role("button", name="Incorporar al grafo de ataque").click()
    esperar(page, f"{S}.project.assets.length > 0")
    nav(page, "Rutas de ataque")
    page.get_by_test_id("tabla-escenarios").get_by_role("radio").nth(1).check()
    expect(rutas().first).to_be_visible()
    tipos = set(J(f"{S}.project.assets.map(a => a.type)"))
    check("usuarios y grupos son nodos y hay rutas hasta el controlador de dominio", {"identidad", "grupo", "controlador_dominio"} <= tipos and rutas().count() > 0, f"{tipos}, {rutas().count()} rutas")
    n = J(f"[{S}.project.assets.length, {S}.project.findings.length, {S}.project.edges.length]")
    nav(page, "Alcance y activos")
    page.get_by_role("button", name="Importar BloodHound").first.click()
    bh.locator('input[type="file"]').set_input_files([str(p) for p in sorted((ROOT / "shared" / "samples" / "sharphound").glob("*.json"))])
    bh.get_by_role("button", name="Analizar BloodHound").click()
    bh.get_by_role("button", name="Incorporar al grafo de ataque").click()
    expect(bh).to_have_count(0)
    n2 = J(f"[{S}.project.assets.length, {S}.project.findings.length, {S}.project.edges.length]")
    check("importar la misma recogida dos veces no duplica nada", n == n2, f"{n} → {n2}")

    # Corte mínimo frente al plan por pasos
    J(f"{S}.loadDemo()")
    nav(page, "¿Y si…?")
    opt = page.get_by_test_id("plan-optimo")
    check("el corte mínimo del ejemplo son 4 correcciones, las mismas que el plan por pasos", opt.get_by_test_id("optimo-n").inner_text() == "4" and "las mismas" in opt.get_by_test_id("optimo-voraz").inner_text(), opt.inner_text()[:200])
    opt.get_by_role("button", name="Simular el mínimo").click()
    check("simular el mínimo deja cero rutas", len(J(f"{S}.simFixed")) == 4 and re.search(r"\n0\n", page.get_by_test_id("sim-rutas").inner_text()) is not None, page.get_by_test_id("sim-rutas").inner_text())
    J(f"{S}.setSimFixed([])")

    # Vistas del grafo con una red grande
    J(f"p => {S}.replaceProject(p)", red_grande(600))
    nav(page, "Rutas de ataque")
    expect(page.get_by_test_id("grafo-resumido")).to_be_visible()
    nodos = page.locator("svg g.g-node").count()
    check("lo esencial: 60 nodos como mucho y a tamaño legible", 0 < nodos <= 60 and page.locator("svg g.g-node text").first.evaluate("e => e.getBoundingClientRect().height") >= 11, nodos)
    page.get_by_role("button", name="Completo", exact=True).click()
    lienzo = page.get_by_test_id("grafo-canvas")
    expect(lienzo).to_be_visible()
    check("601 nodos se dibujan en un lienzo, sin elementos SVG por nodo", page.locator("svg g.g-node").count() == 0 and "601 nodos" in lienzo.get_attribute("aria-label"), lienzo.get_attribute("aria-label"))
    page.wait_for_timeout(150)  # se pinta en el fotograma siguiente
    pintados = lienzo.evaluate("c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n / (d.length / 4); }")
    check("el lienzo pinta el grafo", pintados > 0.05, f"{pintados:.1%} de píxeles")
    zoom = page.locator("[data-zoom]")
    for _ in range(4):
        page.get_by_role("button", name="Acercar").click()
    mini = page.get_by_test_id("minimapa")
    expect(mini).to_be_visible()
    mini.scroll_into_view_if_needed()
    marco = mini.locator("span")
    antes = marco.bounding_box()["x"]
    c = mini.bounding_box()
    page.mouse.click(c["x"] + c["width"] - 20, c["y"] + c["height"] / 2)
    page.wait_for_timeout(100)
    check("el minimapa lleva la vista a donde se pulsa", marco.bounding_box()["x"] > antes + 10, f"{antes:.0f} → {marco.bounding_box()['x']:.0f}")
    zoom.scroll_into_view_if_needed()
    caja = zoom.bounding_box()
    k = float(zoom.get_attribute("data-zoom"))
    page.mouse.move(caja["x"] + 300, caja["y"] + 200)
    page.keyboard.down("Control"); page.mouse.wheel(0, -200); page.keyboard.up("Control")
    page.wait_for_timeout(100)
    check("Ctrl + rueda acerca el grafo y no la página", float(zoom.get_attribute("data-zoom")) > k and J("window.visualViewport.scale") == 1)
    page.get_by_role("button", name="Agrupado", exact=True).click()
    grupo = page.get_by_role("button", name=re.compile("^Aplicaciones, grupo de"))
    expect(grupo).to_be_visible()
    juntos = page.locator("svg g.g-node").count()
    check("agrupado: la red de 601 nodos cabe en menos de 20 cajas", juntos < 20, juntos)
    grupo.press("Enter")
    expect(page.get_by_role("button", name="Cerrar el grupo Aplicaciones")).to_be_visible()
    check("al abrir un grupo con el teclado salen sus nodos", page.locator("svg g.g-node").count() > juntos)
    page.get_by_role("button", name="Cerrar el grupo Aplicaciones").click()
    page.get_by_role("button", name="Tabla", exact=True).click()
    tn = page.get_by_test_id("grafo-tabla")
    check("la tabla tiene todos los nodos", tn.locator("table").get_attribute("aria-rowcount") == "602", tn.locator("table").get_attribute("aria-rowcount"))
    tn.get_by_role("searchbox").fill("srv-0003")
    tn.get_by_role("button", name="srv-0003").click()
    page.get_by_role("button", name="Completo", exact=True).click()
    page.get_by_role("button", name="A 1 salto").click()
    vecinos = page.locator("svg g.g-node").count()
    check("«A 1 salto» deja solo el nodo y sus vecinos", 2 <= vecinos < 30, vecinos)
    check("grafo de ataque: sin errores de consola ni peticiones", not problemas, "; ".join(problemas[:3]))
    ctx.close()


def main():
    tmp = OUT / "tmp"
    tmp.mkdir(exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("PW_CHROMIUM") or None)
        escritorio(b, tmp)
        guardado(b, tmp)
        datos_reales(b, tmp)
        grafo_de_ataque(b, tmp)
        movil(b)
        b.close()
    fallos = [r for r in resultados if not r[1]]
    print(f"\ne2e: {len(resultados) - len(fallos)}/{len(resultados)} comprobaciones superadas")
    sys.exit(1 if fallos else 0)


if __name__ == "__main__":
    main()
