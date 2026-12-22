"""Accesibilidad con axe-core (WCAG 2.2 A/AA) en todas las vistas, diálogos y estados; claro y oscuro; 1440 y 390 px.

Uso:  python3 tests/a11y_app.py [light|dark 1440|390]   (tras `npm run build`; falla si hay alguna infracción; detalle en tests/artifacts/a11y.json)
axe-core se inyecta con la CSP desactivada solo en este contexto; la CSP y la ausencia de peticiones se prueban en e2e_app.py.
"""
import json
import os
import pathlib
import sys

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = (ROOT / "frontend" / "dist" / "ctem-nexus.html").as_uri() + "?test"
AXE = ROOT / "tests" / "vendor" / "axe.min.js"
OUT = ROOT / "tests" / "artifacts"
OUT.mkdir(parents=True, exist_ok=True)
TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
S = "window.__CTEM__.getState()"
VIEWS = ["panel", "alcance", "priorizacion", "rutas", "mitre", "simulacion", "movilizacion", "ecosistema", "ajustes"]
HELP_TABS = ["Ciclo CTEM", "Cálculo de riesgo", "Ingesta de datos", "Protección", "Atajos de teclado", "Glosario", "Acerca de"]


# Red sintética para los estados de datos reales: 200 activos en cadena (grafo de más de 60 nodos) y 600 hallazgos
# con 40 CVE repetidos en varios activos (agrupación).
RED_GRANDE = {
    "format": "ctem-nexus", "version": 1, "name": "Red grande", "demo": False, "ranges": [], "edges": [],
    "assets": [{"id": f"A-{i}", "name": f"nodo-{i:03d}", "type": "servidor", "ip": f"10.1.0.{i}", "owner": "TI", "criticality": 5 if i % 20 == 0 else 2,
                "internetExposed": i % 15 == 1, "tags": []} for i in range(200)],
    "findings": [{"id": f"H-{i}", "title": f"Fallo {i % 40}", "kind": "cve", "cve": f"CVE-2024-{20000 + i % 40}", "cvss": 5 + (i % 5), "epss": 0.3, "kev": i % 9 == 0,
                  "exploitPublic": i % 4 == 0, "assetId": f"A-{i % 200}", "status": "abierto", "remediation": "patch_cve", "leadsTo": [f"A-{(i % 200 + 1) % 200}"]} for i in range(600)],
}
# Datos propios (no de ejemplo): con ellos aparece la recomendación de cifrar.
PROPIO = {
    "format": "ctem-nexus", "version": 1, "name": "Red propia", "demo": False, "ranges": [], "edges": [],
    "assets": [{"id": "A-1", "name": "srv-nominas", "type": "servidor", "ip": "10.2.0.4", "owner": "Sistemas", "criticality": 5, "internetExposed": True, "tags": []}],
    "findings": [{"id": "H-1", "title": "Fallo en srv-nominas", "kind": "cve", "cve": "CVE-2024-1086", "cvss": 7.8, "epss": 0.4, "kev": True, "exploitPublic": True, "assetId": "A-1", "status": "abierto", "remediation": "patch_cve"}],
}
NESSUS_GRANDE = OUT / "tmp" / f"a11y-21000{'-'.join(('', *sys.argv[1:3]))}.nessus"


def nessus_grande(hosts, por_host):
    partes = ['<?xml version="1.0" ?><NessusClientData_v2><Policy><policyName>Red</policyName></Policy><Report name="a11y">']
    for h in range(hosts):
        partes.append(f'<ReportHost name="10.7.{h // 256}.{h % 256}"><HostProperties><tag name="host-ip">10.7.{h // 256}.{h % 256}</tag></HostProperties>')
        partes += [f'<ReportItem port="443" protocol="tcp" severity="{1 + i % 4}" pluginID="{300000 + i % 30}" pluginName="Complemento {i % 30}"><cve>CVE-2024-{30000 + i}</cve></ReportItem>' for i in range(por_host)]
        partes.append("</ReportHost>")
    return "".join(partes + ["</Report></NessusClientData_v2>"])


def states(page, mobile):
    """Recorre vistas y diálogos: vacío, demo en cada vista, detalle, formularios, ingestas, ayuda, búsqueda, menús y perfil."""
    J = page.evaluate
    J(f"{S}.reset()"); J(f"{S}.setView('panel')"); yield "vacio/panel"
    J(f"{S}.loadDemo()")
    for v in VIEWS:
        J(f"{S}.setView('{v}')"); yield f"demo/{v}"
    # 1.3.0: aviso de guardado fallido (sin espacio y sin almacenamiento) y «Sin guardar» en la barra lateral.
    J(f"{S}.setView('panel')")
    J("window.__CTEM__.setState({ guardado: { estado: 'error', almacen: 'indexeddb', en: null, motivo: 'el navegador no tiene más espacio para esta web' } })"); yield "guardado/sin-espacio"
    J("window.__CTEM__.setState({ guardado: { estado: 'error', almacen: 'memoria', en: null, motivo: 'este navegador no permite guardar datos aquí' } })"); yield "guardado/memoria"
    J("window.__CTEM__.setState({ guardado: { estado: 'guardado', almacen: 'indexeddb', en: new Date().toISOString() } })")
    J(f"{S}.setView('panel')"); page.locator(".lane-mark").first.focus(); yield "panel/ficha-franja"
    J(f"{S}.setView('priorizacion')"); J(f"{S}.selectFinding('H-001')"); yield "detalle/H-001"
    page.get_by_role("dialog").locator("input[type=checkbox]").first.check(); yield "detalle/paso-hecho"
    page.keyboard.press("Escape"); J(f"{S}.selectFinding(null)")
    page.get_by_role("button", name="Añadir hallazgo").first.click(); yield "formulario/hallazgo"
    page.get_by_role("button", name="Cerrar panel").click()
    page.get_by_role("button", name="Importar Nmap XML").first.click(); yield "ingesta/nmap"
    page.locator('input[type="file"][accept=".xml,text/xml"]').set_input_files(str(ROOT / "shared" / "samples" / "nmap-ejemplo.xml"))
    page.get_by_role("button", name="Analizar escaneo").click()
    page.get_by_text("Escaneo analizado con éxito").wait_for(); yield "ingesta/nmap-resultado"
    page.get_by_role("button", name="Cerrar ventana").click()
    page.get_by_role("button", name="Importar BloodHound").first.click(); yield "ingesta/bloodhound"
    page.locator('input[type="file"][accept=".json,application/json"]').last.set_input_files(str(ROOT / "shared" / "samples" / "bloodhound-ejemplo.json"))
    page.get_by_role("button", name="Analizar BloodHound").click()
    page.get_by_text("Estructura de Active Directory analizada").wait_for(); yield "ingesta/bloodhound-resultado"
    page.get_by_role("button", name="Cerrar ventana").click()
    J(f"{S}.setView('alcance')")
    page.get_by_role("button", name="Añadir activo").first.click(); yield "formulario/activo"
    page.get_by_role("button", name="Cerrar panel").click()
    J(f"{S}.setView('rutas')")
    page.locator("[data-testid=ruta]").first.click(); yield "rutas/seleccionada"
    page.get_by_role("button", name="Solo esta ruta").click(); yield "rutas/solo-esta-ruta"
    page.get_by_role("button", name="Acercar").click(); yield "rutas/zoom"
    J(f"{S}.setView('priorizacion')"); J(f"{S}.selectFinding('H-019')"); yield "detalle/riesgo-aceptado"
    J(f"{S}.selectFinding('H-008')")
    page.get_by_role("dialog").get_by_role("button", name="Aceptar riesgo").click()
    page.get_by_test_id("form-aceptacion").get_by_label("Responsable del riesgo").fill("")
    page.get_by_test_id("form-aceptacion").get_by_role("button", name="Aceptar riesgo").click(); yield "riesgo/formulario-errores"
    page.keyboard.press("Escape"); J(f"{S}.selectFinding(null)")
    page.get_by_role("button", name="Importar escáner").first.click()
    page.get_by_test_id("importador-escaner").locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / "nessus-ejemplo.nessus"))
    page.get_by_test_id("plan-importacion").wait_for(); yield "ingesta/escaner-plan"
    page.get_by_test_id("importador-escaner").locator('input[type="file"]').set_input_files(str(ROOT / "shared" / "samples" / "epss-ejemplo.csv"))
    page.get_by_test_id("plan-inteligencia").wait_for(); yield "ingesta/epss-plan"
    page.get_by_role("button", name="Cerrar ventana").click()
    J(f"{S}.selectFinding('H-002')")
    page.get_by_role("dialog").get_by_role("button", name="Validar").click()
    page.get_by_test_id("form-validacion").get_by_role("button", name="Guardar validación").click(); yield "validacion/formulario-errores"
    page.get_by_test_id("form-validacion").get_by_role("textbox", name="Probado por").fill("Equipo rojo")
    page.get_by_test_id("form-validacion").locator("textarea").fill("Ejecución remota confirmada en preproducción.")
    page.get_by_test_id("form-validacion").get_by_role("button", name="Guardar validación").click(); yield "detalle/validacion"
    page.keyboard.press("Escape"); J(f"{S}.selectFinding(null)")
    J(f"{S}.setStatus('H-003', 'mitigado')"); J(f"{S}.selectFinding('H-003')"); yield "detalle/retest-pendiente"
    page.keyboard.press("Escape"); J(f"{S}.selectFinding(null)")
    J(f"{S}.setView('mitre')")
    page.locator("[data-testid^=tecnica-]:visible").first.click(); yield "attack/ficha-tecnica"
    page.keyboard.press("Escape")
    J(f"{S}.setView('rutas')")
    page.get_by_role("radio", name="Puesto de usuario comprometido").check(); yield "rutas/escenario"
    page.get_by_role("button", name="Añadir escenario").click(); yield "rutas/escenario-nuevo"
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Elegir objetivos").click(); yield "rutas/objetivos"
    page.keyboard.press("Escape")
    J(f"{S}.setNetwork({{enabled: true, rules: []}})"); page.get_by_test_id("cortados-red").locator("summary").click(); yield "rutas/cortados-por-la-red"
    J(f"{S}.setView('alcance')"); yield "alcance/reglas-activas"
    J(f"{S}.loadDemo()")
    J(f"{S}.setView('simulacion')"); page.get_by_role("button", name="Simular el plan").click(); yield "simulacion/plan"
    J(f"{S}.setSimFixed([])")
    J(f"{S}.addSnapshot({{at:'2026-09-08',label:'Ciclo 1',profile:'defecto',exposureIndex:93,open:17,byBand:{{critica:6,alta:6,media:3,baja:2}},kev:8,attackPaths:8,accepted:0,overdue:4,mttrDays:11}})")
    J(f"{S}.setView('movilizacion')"); yield "movilizacion/con-ciclos"
    # 1.3.0 · datos reales: Priorización agrupada por CVE con un grupo desplegado, grafo resumido (más de 60 nodos) y
    # resumen previo de un escaneo de más de 20.000 resultados. Después vuelve la demo para los estados siguientes.
    page.evaluate("p => window.__CTEM__.getState().replaceProject(p)", RED_GRANDE)
    J(f"{S}.setView('priorizacion')")
    agrupar = page.get_by_test_id("agrupar-cve")
    if not agrupar.is_checked():
        agrupar.check()
    page.locator("[data-grupo] button[aria-expanded]").first.click(); yield "priorizacion/agrupada"
    J(f"{S}.setView('rutas')"); page.get_by_test_id("grafo-resumido").wait_for(); yield "rutas/grafo-resumido"
    # 1.5.0: las otras vistas del grafo (el lienzo es una imagen con nombre: su contenido está en la tabla) y un nodo enfocado.
    for m in ("Completo", "Agrupado", "Tabla"):
        page.get_by_role("button", name=m, exact=True).click(); yield f"rutas/grafo-{m.lower()}"
    page.get_by_test_id("grafo-tabla").get_by_role("searchbox").fill("nodo-003")
    page.get_by_test_id("grafo-tabla").get_by_role("button", name="nodo-003").click()
    page.get_by_role("button", name="Completo", exact=True).click(); page.get_by_role("button", name="A 1 salto").click(); yield "rutas/grafo-enfocado"
    J(f"{S}.setView('priorizacion')")
    page.get_by_role("button", name="Importar escáner").first.click()
    page.get_by_test_id("importador-escaner").locator('input[type="file"]').set_input_files(str(NESSUS_GRANDE))
    page.get_by_test_id("resumen-escaneo").wait_for(timeout=60000); yield "ingesta/escaner-resumen"
    page.get_by_role("button", name="Cerrar ventana").click()
    J(f"{S}.loadDemo()")
    eco = ROOT / "shared" / "samples" / "ecosistema"
    J(f"{S}.setView('ecosistema')")
    entrada = page.get_by_test_id("eco-importar").locator('input[type="file"]')
    entrada.set_input_files(str(eco / "kairos-meridiano.json")); page.get_by_test_id("eco-kairos").wait_for(); yield "ecosistema/kairos"
    entrada.set_input_files(str(eco / "ens-ad-auditor-meridiano.json")); page.get_by_test_id("eco-adauditor").wait_for(); yield "ecosistema/adauditor"
    entrada.set_input_files(str(eco / "mcp-shield-hallazgos-ejemplo.json")); page.get_by_test_id("eco-mcpshield").wait_for(); yield "ecosistema/mcpshield"
    entrada.set_input_files(str(eco / "studio-meridiano.json")); page.get_by_test_id("eco-studio").wait_for(); yield "ecosistema/studio"
    entrada.set_input_files(str(eco / "responsables-norvik.csv")); page.get_by_test_id("eco-responsables").wait_for(); yield "ecosistema/responsables"
    entrada.set_input_files(str(eco / "rosetta-a-ctem.json")); page.get_by_test_id("eco-rosetta").get_by_role("button", name="Vincular con Rosetta").click()
    page.get_by_test_id("eco-contradicciones").wait_for(); yield "ecosistema/contradicciones"
    J(f"{S}.setView('priorizacion')"); J(f"{S}.selectFinding('H-001')"); yield "detalle/controles-rosetta"
    page.keyboard.press("Escape"); J(f"{S}.selectFinding(null)")
    J(f"{S}.setHelpOpen(true)")
    for t in HELP_TABS:
        page.get_by_role("tab", name=t).click(); yield f"ayuda/{t}"
    J(f"{S}.setHelpOpen(false)")
    J(f"{S}.setSearchOpen(true)"); yield "buscar/vacio"
    page.keyboard.type("log4"); yield "buscar/resultados"
    page.keyboard.press("Escape")
    if mobile:
        page.get_by_role("button", name="Más").click(); yield "movil/mas"
        page.get_by_role("button", name="Más").click()
    else:
        page.get_by_role("button", name="Color de acento").click(); yield "lateral/acento"
        page.keyboard.press("Escape")
    page.get_by_role("button", name="Cuenta").first.click(); yield "menu/cuenta"
    page.get_by_role("menuitem", name="Perfil").click(); yield "perfil"
    page.keyboard.press("Escape")
    J(f"{S}.setLang('en')")
    for v in VIEWS:
        J(f"{S}.setView('{v}')"); yield f"en/{v}"
    J(f"{S}.setLang('es')")
    # 1.4.0: cifrado, bloqueo, copia para compartir e integridad.
    J(f"{S}.replaceProject({json.dumps(PROPIO)})"); J(f"{S}.setView('panel')"); page.get_by_test_id("aviso-cifrado").wait_for(); yield "proteccion/aviso"
    J(f"{S}.setView('ajustes')")
    page.get_by_role("button", name="Cifrar este proyecto").click(); yield "proteccion/cifrar"
    page.get_by_role("button", name="Cifrar el proyecto").click(); yield "proteccion/cifrar-errores"
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Exportar cifrado…").click(); yield "proteccion/exportar"
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Copia para compartir…").click()
    page.get_by_test_id("muestra-seudonimos").locator("li").first.wait_for(); yield "copia/crear"
    page.get_by_role("button", name="Proyecto .json").click(); page.get_by_test_id("registro-exportaciones").wait_for(state="attached")
    page.get_by_role("button", name="Traducir la respuesta").click()
    page.get_by_label("Pega lo que te han respondido").fill("Empezad por SRV-001"); yield "copia/traducir"
    page.keyboard.press("Escape")
    page.get_by_label("Fichero que comprobar").set_input_files(str(ROOT / "LICENSE")); page.get_by_test_id("veredicto").wait_for(); yield "integridad/veredicto"
    J(f"{S}.activarCifrado('caballo grapa batería correcta')"); page.get_by_role("button", name="Bloquear ahora").wait_for(); yield "proteccion/cifrado"
    page.get_by_role("button", name="Quitar el cifrado").click(); yield "proteccion/quitar"
    page.keyboard.press("Escape")
    J(f"{S}.bloquear()"); page.get_by_test_id("bloqueo").wait_for(); yield "bloqueo"
    page.get_by_role("textbox", name="Frase de paso").fill("no es"); page.get_by_role("button", name="Desbloquear").click(); page.get_by_role("alert").wait_for(); yield "bloqueo/frase-mala"
    page.get_by_role("button", name="He olvidado la frase").click(); yield "bloqueo/olvidada"
    page.get_by_role("button", name="EN", exact=True).click(); yield "bloqueo/en"
    page.get_by_role("button", name="Delete the project").click(); J(f"{S}.setLang('es')")


# Barrido propio de contraste: cubre lo que axe deja «incompleto» (sombras, solapes). Compone los fondos sólidos de los
# ancestros; omite SVG, controles deshabilitados, elementos atenuados a propósito y fondos con imagen o degradado.
CONTRASTE = """() => {
  const rgba = (s) => { const m = s.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1); };
  const fallos = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const vistos = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || vistos.has(el) || !n.textContent.trim() || el.closest('svg, [disabled], [aria-disabled=true], .sr-only, [aria-hidden=true]')) continue;
    vistos.add(el);
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    let op = 1, bgs = [], imagen = false;
    for (let a = el; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.visibility === 'hidden' || cs.display === 'none') { op = 0; break; }
      op *= Number(cs.opacity);
      if (cs.backgroundImage !== 'none') imagen = true;
      const bg = rgba(cs.backgroundColor);
      if (bg && bg[3] > 0) { bgs.push(bg); if (bg[3] >= 1) break; }
    }
    if (op < 1 || imagen) continue;
    let fondo = [255, 255, 255, 1];
    for (const b of bgs.reverse()) fondo = over(b, fondo);
    const cs = getComputedStyle(el);
    const fg = over(rgba(cs.color) || [0, 0, 0, 1], fondo);
    const L1 = lum(fg), L2 = lum(fondo);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
    const minimo = px >= 24 || (bold && px >= 18.66) ? 3 : 4.5;
    if (ratio < minimo - 0.02) fallos.push({ texto: n.textContent.trim().slice(0, 40), clase: el.className.toString().slice(0, 60), ratio: Math.round(ratio * 100) / 100 });
  }
  return fallos;
}"""


def minimo(data):
    """Contraste exigido según axe: unas versiones lo dan como número y otras como texto («4.5:1»)."""
    return float(str(data.get("expectedContrastRatio") or 4.5).split(":")[0])


def settle(page):
    """Espera a que terminen transiciones y animaciones: axe mediría colores a medio fundido."""
    page.wait_for_timeout(50)
    page.wait_for_function("document.getAnimations().every(a => a.playState !== 'running')", timeout=5000)


def main():
    total, report, vistos = 0, [], 0
    # Sin argumentos, las cuatro combinaciones; «light 1440» hace solo una, para lanzarlas en paralelo.
    solo = tuple(sys.argv[1:3])
    NESSUS_GRANDE.parent.mkdir(parents=True, exist_ok=True)
    NESSUS_GRANDE.write_text(nessus_grande(300, 70), encoding="utf-8")
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("PW_CHROMIUM") or None)
        for scheme in ["light", "dark"]:
            for w, h in [(1440, 900), (390, 844)]:
                if solo and solo != (scheme, str(w)):
                    continue
                ctx = b.new_context(viewport={"width": w, "height": h}, color_scheme=scheme, bypass_csp=True, reduced_motion="reduce")
                page = ctx.new_page()
                page.clock.set_fixed_time("2026-10-08T10:00:00")
                page.route("**/*", lambda r: r.abort() if r.request.url.startswith("http") else r.continue_())
                page.goto(APP)
                page.wait_for_function("!!window.__CTEM__")
                page.evaluate(f"{S}.setTheme('{scheme}')")
                page.add_script_tag(path=str(AXE))
                for name in states(page, w < 768):
                    vistos += 1
                    settle(page)
                    res = page.evaluate("tags => axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations', 'incomplete'] })", TAGS)
                    # axe deja como «incompleto» el texto corto (cifras, insignias) aunque mida el contraste: si lo mide y no llega, es una infracción.
                    cortos = [n for v in res["incomplete"] if v["id"] == "color-contrast" for n in v["nodes"]
                              if any((c.get("data") or {}).get("contrastRatio", 0) and c["data"]["contrastRatio"] < minimo(c["data"]) for c in n["any"])]
                    if cortos:
                        res["violations"].append({"id": "color-contrast (texto corto)", "nodes": cortos})
                    propios = page.evaluate(CONTRASTE)
                    if propios:
                        res["violations"].append({"id": "contraste (barrido propio)", "nodes": [{"target": [f"{x['texto']} · {x['clase']}"], "failureSummary": f"contraste {x['ratio']}:1"} for x in propios]})
                    for v in res["violations"]:
                        n = len(v["nodes"]); total += n
                        report.append({"tema": scheme, "ancho": w, "estado": name, "regla": v["id"], "nodos": n,
                                       "ejemplos": [x["target"] for x in v["nodes"][:4]],
                                       "detalle": v["nodes"][0].get("failureSummary", "")[:300]})
                ctx.close()
        b.close()
    (OUT / f"a11y{'-'.join(('', *solo))}.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    for r in report:
        print(f"  ✘ {r['tema']:5} {r['ancho']:4} {r['estado']:26} {r['regla']:22} {r['nodos']:3}  {r['ejemplos'][0]}  {r['detalle'][:150]}")
    print(f"\naxe-core: {vistos} estados analizados · {total} nodos con infracciones en {len(report)} combinaciones")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
