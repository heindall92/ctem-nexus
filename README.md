<p align="center">
  <img src="docs/assets/readme/cabecera.svg" alt="CTEM-Nexus: del escaneo al plan de remediación, en tu navegador. CVSS, EPSS, CISA KEV, rutas de ataque y puntos de estrangulamiento" width="100%">
</p>

<p align="center">
  <b>Del escaneo al plan de remediación con plazos, en tu navegador y sin servidor.</b><br>
  Gestión continua de la exposición a amenazas (CTEM): prioriza con cálculo explicable, corta las rutas de ataque por donde más rinde y lleva la evidencia al GRC.
</p>

<p align="center">
  <a href="https://heindall92.github.io/ctem-nexus/"><img alt="Abrir CTEM-Nexus" src="https://img.shields.io/badge/ABRIR-heindall92.github.io%2Fctem--nexus-3DDCC4?style=for-the-badge"/></a>
  <a href="docs/GUIA.md"><img alt="Guía en 10 minutos" src="https://img.shields.io/badge/GU%C3%8DA-de%20un%20Nmap%20a%20un%20plan%20con%20SLA-6D5DFC?style=for-the-badge"/></a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licencia GPLv2" src="https://img.shields.io/badge/LICENCIA-GPLv2-4169A1?style=flat"/></a>
  <a href="https://doi.org/10.5281/zenodo.25544258"><img alt="DOI 10.5281/zenodo.25544258" src="https://img.shields.io/badge/DOI-10.5281%2Fzenodo.25544258-1682D4?style=flat"/></a>
  <img alt="Gartner CTEM" src="https://img.shields.io/badge/Gartner-CTEM%205%20fases-E07B39?style=flat"/>
  <img alt="CISA KEV + EPSS" src="https://img.shields.io/badge/se%C3%B1ales-CVSS%20%C2%B7%20EPSS%20%C2%B7%20KEV-D9534F?style=flat"/>
  <img alt="MITRE ATT&CK" src="https://img.shields.io/badge/MITRE-ATT%26CK%20%C2%B7%20Navigator-C2410C?style=flat"/>
  <img alt="Ingesta de escáneres" src="https://img.shields.io/badge/ingesta-Nessus%20%C2%B7%20OpenVAS%20%C2%B7%20Nuclei%20%C2%B7%20Trivy%20%C2%B7%20SARIF%20%C2%B7%20Nmap%20%C2%B7%20BloodHound-3DDCC4?style=flat"/>
  <img alt="React 19 + TypeScript" src="https://img.shields.io/badge/React%2019-TypeScript-3178C6?style=flat&logo=typescript&logoColor=white"/>
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=flat&logo=tailwindcss&logoColor=white"/>
  <img alt="FastAPI opcional" src="https://img.shields.io/badge/API-FastAPI%20(opcional)-009688?style=flat&logo=fastapi&logoColor=white"/>
  <img alt="Un solo HTML" src="https://img.shields.io/badge/un%20solo-HTML%20sin%20servidor-2E8B57?style=flat"/>
  <img alt="Pruebas 100% OK" src="https://img.shields.io/badge/pruebas-Vitest%20312%20%C2%B7%20Pytest%2045%20%C2%B7%20e2e%20262-2E8B57?style=flat"/>
  <img alt="Ecosistema GRC" src="https://img.shields.io/badge/ecosistema-Rosetta%20%C2%B7%20KAIROS%20%C2%B7%20Studio%20%C2%B7%20AD%20Auditor-6D5DFC?style=flat"/>
  <img alt="Iconos Lucide" src="https://img.shields.io/badge/iconos-Lucide-F56565?style=flat&logo=lucide&logoColor=white"/>
</p>

<p align="center">
  <img src="docs/screenshots/01-panel.png" alt="Panel de exposición de CTEM-Nexus con franjas por activo, índice de exposición y tres acciones para hoy" width="880"/>
</p>

## <img src="docs/assets/icons/crosshair.svg" width="20" height="20" valign="middle"/> Qué problema resuelve

Los escáneres devuelven cientos de CVE sin decir cuál importa hoy. CTEM-Nexus los cruza con la **explotación real** (CISA KEV, EPSS), la **criticidad de negocio** (también desde el BIA) y las **rutas de ataque** hacia tus activos más valiosos, y devuelve un plan ordenado con plazos, tickets e informe para la dirección. Todo en un único HTML local: **ningún dato sale del equipo**, y desde la 1.4.0 el proyecto se puede cifrar con una frase de paso.

**Activo crítico** es el de criticidad 5: aquel cuyo compromiso pararía el negocio o expondría su información más sensible (el controlador de dominio, el ERP, la base de datos de clientes). Mientras no elijas otros, esos son los **objetivos del atacante**: donde terminan las rutas. Cuanto más cerca está un hallazgo de uno, más sube su prioridad.

**Demo en vivo:** <https://heindall92.github.io/ctem-nexus/> (pulsa *Cargar datos de demo*). **Sin conexión:** descarga [`ctem-nexus.html`](ctem-nexus.html) y ábrelo con doble clic.

**¿Es el auténtico?** Desde la 1.4.0, la CI firma de dónde sale cada release. Con la [CLI de GitHub](https://cli.github.com):

```bash
gh attestation verify ctem-nexus.html -R heindall92/ctem-nexus
```

<div align="center">

## `$ cat ctem-nexus.yaml`

<table>
  <thead>
    <tr>
      <th colspan="2" align="left"><code>ctem-nexus:~$ cat ctem-nexus.yaml</code></th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td width="50%" valign="top"><code>├─</code> <img src="docs/assets/icons/waypoints.svg" width="16" height="16" alt="" valign="middle"/> <code>ctem_fases:</code><br><br>
        <img src="docs/assets/stack/gartner.svg" height="48" alt="Gartner CTEM">
        <img src="docs/assets/stack/nmap.svg" height="48" alt="Nmap XML">
        <img src="docs/assets/stack/cisa.svg" height="48" alt="CISA KEV + EPSS"><br>
        <sub><code>1. Alcance · 2. Descubrimiento · 3. Priorización · 4. Validación · 5. Movilización</code></sub>
      </td>
      <td width="50%" valign="top"><code>├─</code> <img src="docs/assets/icons/calculator.svg" width="16" height="16" alt="" valign="middle"/> <code>motor_y_analisis:</code><br><br>
        <img src="docs/assets/icons/calculator.svg" height="42" alt="Scoring explicable">
        <img src="docs/assets/icons/network.svg" height="42" alt="Grafo SVG">
        <img src="docs/assets/icons/crown.svg" height="42" alt="Activos críticos">
        <img src="docs/assets/icons/flame.svg" height="42" alt="Choke Points"><br>
        <sub><code>Scoring 0–100 · Grafo de ataque exacto · Escenarios y objetivos · Corte mínimo · Puntos de estrangulamiento</code></sub>
      </td>
    </tr>
    <tr>
      <td valign="top"><code>├─</code> <img src="docs/assets/icons/sparkles.svg" width="16" height="16" alt="" valign="middle"/> <code>frontend_app:</code><br><br>
        <img src="docs/assets/stack/react.svg" height="48" alt="React 19">
        <img src="docs/assets/stack/typescript.svg" height="48" alt="TypeScript">
        <img src="docs/assets/stack/tailwind.svg" height="48" alt="Tailwind CSS 4">
        <img src="docs/assets/stack/lucide.svg" height="48" alt="Lucide"><br>
        <sub><code>React 19 · TypeScript estricto · Tailwind CSS 4 · Single-File HTML</code></sub>
      </td>
      <td valign="top"><code>├─</code> <img src="docs/assets/icons/settings.svg" width="16" height="16" alt="" valign="middle"/> <code>backend_api:</code><br><br>
        <img src="docs/assets/stack/python.svg" height="48" alt="Python 3.12">
        <img src="docs/assets/stack/fastapi.svg" height="48" alt="FastAPI">
        <img src="docs/assets/stack/nodejs.svg" height="48" alt="Node.js"><br>
        <sub><code>Python 3.12 · FastAPI · Pydantic v2 (camelCase) · Ingesta Nmap multipart</code></sub>
      </td>
    </tr>
    <tr>
      <td valign="top"><code>├─</code> <img src="docs/assets/icons/check-check.svg" width="16" height="16" alt="" valign="middle"/> <code>pruebas_calidad:</code><br><br>
        <img src="docs/assets/stack/vitest.svg" height="48" alt="Vitest">
        <img src="docs/assets/stack/pytest.svg" height="48" alt="Pytest"><br>
        <sub><code>Vitest 312 pruebas · Pytest 45 pruebas · e2e 262 · axe-core 0 infracciones en 348 estados · carga con 50.000 hallazgos en la CI · Paridad exacta TS ↔ Python (golden-demo, 3 perfiles y 4 políticas de plazos)</code></sub>
      </td>
      <td valign="top"><code>╰─</code> <img src="docs/assets/icons/shield-check.svg" width="16" height="16" alt="" valign="middle"/> <code>seguridad_privacidad:</code><br><br>
        <img src="docs/assets/stack/csp.svg" height="48" alt="CSP estricta"><br>
        <sub><code>Cero terceros · CSP con hashes · Local-first · Saneado contra inyección de fórmulas</code></sub>
      </td>
    </tr>
  </tbody>
  <tfoot>
    <tr>
      <td colspan="2"><code>version: 1.5.3&nbsp;&nbsp;·&nbsp;&nbsp;motor: TS + FastAPI&nbsp;&nbsp;·&nbsp;&nbsp;Gartner CTEM · MITRE ATT&amp;CK · ecosistema GRC&nbsp;&nbsp;·&nbsp;&nbsp;pruebas: Vitest 312 · Pytest 45 · e2e 262&nbsp;&nbsp;·&nbsp;&nbsp;licencia: GPLv2</code></td>
    </tr>
  </tfoot>
</table>

</div>

---

## Índice

- [Cómo se usa en cinco pasos](#cómo-se-usa-en-cinco-pasos)
- [Fórmula](#fórmula)
- [Privacidad y seguridad](#privacidad-y-seguridad)
- [Ecosistema](#ecosistema)
- [Capturas](#capturas)
- [Importadores](#importadores)
- [Desarrollo](#desarrollo)
- [Calidad y pruebas](#calidad-y-pruebas)
- [Limitaciones conocidas](#limitaciones-conocidas)
- [Hoja de ruta](#hoja-de-ruta)
- [Licencia e independencia](#licencia-e-independencia)
- [Autor](#autor)

## <img src="docs/assets/icons/route.svg" width="20" height="20" valign="middle"/> Cómo se usa en cinco pasos

Las cinco fases del ciclo CTEM de Gartner. La [guía práctica](docs/GUIA.md) las recorre con capturas y los ficheros de ejemplo (Ayuda → Ingesta de datos → Ficheros de ejemplo).

| Paso | Vista | Qué haces |
|---|---|---|
| **1. Alcance** | Alcance y activos | Activos con su criticidad 1–5 (los de criticidad 5 son los objetivos por defecto), rangos en alcance y **qué segmentos se ven entre sí**. Importa un **Nmap XML** o trae la criticidad del **BIA de KAIROS**. |
| **2. Descubrimiento** | Priorización | Importa **Nessus, OpenVAS, Nuclei, Trivy, SARIF, BloodHound** o **ENS AD Auditor** (y el sobre de **MCP-Shield** en Ecosistema) con vista previa y sin duplicar entre fuentes, y aplica **CISA KEV** y **FIRST EPSS**. |
| **3. Priorización** | Priorización | Puntuación 0–100 explicada factor a factor, con perfiles **General, OT/industrial y Banca**. Ficha con guía paso a paso, técnicas ATT&CK, controles afectados y **riesgo aceptado** con caducidad. |
| **4. Validación** | Rutas de ataque · Mapa ATT&CK · Priorización | Grafo de rutas hacia los objetivos **desde Internet o desde una brecha asumida** (puesto, cuenta, proveedor, VPN), ordenadas por probabilidad, con **pasos obligados** y puntos de estrangulamiento; usuarios, grupos y plantillas de **BloodHound CE y AzureHound** como nodos; resultados de **OWASP ZAP, Burp Suite, PingCastle y Certipy**; **evidencia de validación** (quién, cuándo, técnica y prueba) y ***retest***: un mitigado queda pendiente hasta que un escaneo posterior deja de verlo. Matriz ATT&CK con capa para Navigator. |
| **5. Movilización** | ¿Y si…? · Movilización · Ecosistema | Plan que más rutas rompe y **mínimo exacto de correcciones** que aísla los objetivos, **cumplimiento de SLA** (también por categoría ENS), ciclos con tendencia, informe para la dirección y tickets para **Jira** y **GitHub**. La evidencia sale hacia **Rosetta** y **Compliance Studio**. |

## <img src="docs/assets/icons/calculator.svg" width="20" height="20" valign="middle"/> Fórmula

```
puntuación = severidad (CVSS × 30) + explotabilidad (máx. de KEV, exploit público 0,6 y EPSS × 25)
           + criticidad del activo × 20 + exposición a Internet × 10 + proximidad a un objetivo × 15
           (+5 si está validado; × 0,25 si no es explotable)
```

| Banda | Puntuación | Plazo estándar | ENS ALTA |
|---|---|---:|---:|
| Crítica | ≥ 80 | 3 días | 2 días |
| Alta | ≥ 60 | 14 días | 7 días |
| Media | ≥ 40 | 30 días | 21 días |
| Baja | < 40 | 90 días | 60 días |

Los pesos cambian con el perfil (OT/industrial, Banca) y los plazos con la categoría ENS. El motor TypeScript tiene un gemelo en Python (API FastAPI opcional) y los dos dan exactamente lo mismo en el fichero dorado. Detalle completo en [SCORING.md](docs/SCORING.md).

## <img src="docs/assets/icons/shield-check.svg" width="20" height="20" valign="middle"/> Privacidad y seguridad

- **Local-first:** los escaneos, el proyecto y los ficheros del ecosistema se procesan en el navegador y se guardan en su almacenamiento local (IndexedDB, con almacenamiento persistente si el navegador lo concede). Las integraciones son por fichero: nada se envía a otra herramienta ni a ningún servidor.
- **Cifrado con frase de paso (1.4.0):** lo guardado en el navegador y lo exportado (`.ctem`) con AES-256-GCM. Es opcional: sin frase, el proyecto se guarda legible, y la herramienta lo avisa en cuanto metes datos propios. Se bloquea a mano o tras 15 minutos sin uso. **Si pierdes la frase, nadie puede recuperar el contenido.**
- **Copia para compartir (1.4.0):** el mismo análisis con equipos, IP, dominios y responsables cambiados por seudónimos, para pedir ayuda sin enseñar tu red, y la respuesta se traduce de vuelta. Es seudónima, no anónima.
- **Integridad (1.4.0):** cada exportación se apunta con su SHA-256 (`sha256sum -c`) y el importador avisa si un proyecto se retocó.
- **Hasta dónde llega todo esto**, y de quién no protege, en el [modelo de amenazas](docs/THREAT-MODEL.md).
- **Ningún guardado falla en silencio:** junto al nombre del proyecto se ve «Guardado hace N s»; si el navegador no puede guardar (sin espacio, modo privado), aparece un aviso fijo con el motivo, «Reintentar» y «Exportar proyecto ahora».
- **Cero dependencias externas en tiempo de ejecución:** Fuentes autoalojadas e incrustadas en base64; sin CDNs externos, sin Google Analytics y sin telemetría.
- **Política de Seguridad de Contenido (CSP) estricta:** `default-src 'none'`, estilos y scripts autorizados exclusivamente por hash SHA-256, y conexiones limitadas a `localhost` para la API opcional. Desde la 1.4.0, también en la versión web. La API pide un token que cambia en cada arranque.
- **Protección contra inyección de fórmulas CSV:** Toda celda que comience por caracteres peligrosos (`=`, `+`, `-`, `@`, `\t`, `\r`) es neutralizada con apóstrofe inicial en la interfaz y en el backend.
- **Análisis defensivo:** Sanitización de claves prohibidas (`__proto__`, `constructor`, `prototype`) al leer proyectos y exportaciones de BloodHound, y rechazo de XML con entidades o DTD (XXE, «billion laughs») con un tamaño máximo por fichero. Los secretos que detecta Trivy se registran por regla, fichero y línea, nunca por su valor. Política completa en [SECURITY.md](SECURITY.md).

## <img src="docs/assets/icons/blocks.svg" width="20" height="20" valign="middle"/> Ecosistema

CTEM-Nexus es el puente entre lo ofensivo y el GRC de un conjunto de herramientas abiertas y locales. Se comunican por fichero, con un sobre común (`yrd-ecosistema`) que tiene [esquema JSON](shared/schemas/yrd-ecosistema.schema.json) y [especificación](docs/ECOSISTEMA.md).

| Herramienta | CTEM-Nexus recibe | CTEM-Nexus envía |
|---|---|---|
| [Rosetta Multinorma](https://github.com/heindall92/rosetta_multinorma) | Estado de los 152 controles: señala los implantados con exposición crítica abierta | Hallazgos por control con identificadores ENS, ISO/IEC 27001, NIS2, NIST CSF 2.0 y DORA (regla CO-23 en Rosetta) |
| [ENS Compliance Studio](https://github.com/heindall92/grc_ens_compliance_studio) | Categoría del sistema → plazos ENS | Evidencia técnica en el formato que Studio ya importa |
| [KAIROS](https://github.com/heindall92/kairos) | Funciones con RTO y MTPD → criticidad de los activos, también por dependencias | Riesgo de interrupción de cada activo del BIA |
| [ENS AD Auditor](https://github.com/heindall92/ens_ad-auditor) | Alertas de directorio activo con técnica ATT&CK y medidas `op.acc` | — |
| [MCP-Shield](https://github.com/heindall92/mcp-shield) | Hallazgos de las configuraciones MCP de los asistentes de IA, con guía, ATT&CK y controles por categoría | — |
| [Norvik](https://github.com/heindall92/Norvik_Gobernanza) | Responsables y roles | Indicadores del ciclo (índice, SLA, MTTR, KEV, rutas e histórico) |
| [ARGOS](https://github.com/heindall92/argos-grc) | — | «Practica esto en ARGOS» en cada hallazgo |

## <img src="docs/assets/icons/camera.svg" width="20" height="20" valign="middle"/> Capturas

### Escritorio · modo oscuro

| | |
|---|---|
| ![Panel en oscuro](docs/screenshots/01-panel.png) | ![Priorización en oscuro](docs/screenshots/02-priorizacion.png) |
| **Panel central de exposición y ciclo CTEM** | **Descubrimiento y priorización explicable** |
| ![Detalle en oscuro](docs/screenshots/03-detalle-hallazgo.png) | ![Rutas de ataque en oscuro](docs/screenshots/04-rutas-de-ataque.png) |
| **Detalle analítico y desglose de factores** | **Grafo de rutas y puntos de estrangulamiento** |
| ![Movilización en oscuro](docs/screenshots/05-movilizacion.png) | ![Alcance en oscuro](docs/screenshots/06-alcance.png) |
| **Movilización, informes ejecutivos y tickets** | **Alcance, activos críticos y subredes** |
| ![Mapa ATT&CK en oscuro](docs/screenshots/07-mapa-attack.png) | ![Simulación en oscuro](docs/screenshots/08-simulacion.png) |
| **Mapa ATT&CK de exposición** | **¿Y si…? con el plan simulado** |
| ![Ecosistema en oscuro](docs/screenshots/09-ecosistema.png) | ![Copia para compartir en oscuro](docs/screenshots/10-copia-para-compartir.png) |
| **Ecosistema: intercambio con las herramientas hermanas** | **Copia para compartir sin nombres reales** |
| ![Protección en oscuro](docs/screenshots/11-proteccion.png) | ![Pantalla de bloqueo en oscuro](docs/screenshots/12-bloqueo.png) |
| **Proyecto cifrado y huellas de lo exportado** | **Bloqueado: hace falta la frase** |

<details>
<summary><b>Modo claro y móvil</b></summary>

### Escritorio · modo claro

| | |
|---|---|
| ![Panel en claro](docs/screenshots/claro-01-panel.png) | ![Priorización en claro](docs/screenshots/claro-02-priorizacion.png) |
| **Panel central de exposición y ciclo CTEM** | **Descubrimiento y priorización explicable** |
| ![Detalle en claro](docs/screenshots/claro-03-detalle-hallazgo.png) | ![Rutas de ataque en claro](docs/screenshots/claro-04-rutas-de-ataque.png) |
| **Detalle analítico y desglose de factores** | **Grafo de rutas y puntos de estrangulamiento** |
| ![Movilización en claro](docs/screenshots/claro-05-movilizacion.png) | ![Alcance en claro](docs/screenshots/claro-06-alcance.png) |
| **Movilización, informes ejecutivos y tickets** | **Alcance, activos críticos y subredes** |
| ![Mapa ATT&CK en claro](docs/screenshots/claro-07-mapa-attack.png) | ![Simulación en claro](docs/screenshots/claro-08-simulacion.png) |
| **Mapa ATT&CK de exposición** | **¿Y si…? con el plan simulado** |

### Móvil · modo oscuro

| | |
|---|---|
| <img src="docs/screenshots/movil-01-panel.png" alt="Panel en el móvil, modo oscuro" width="280"/> | <img src="docs/screenshots/movil-02-priorizacion.png" alt="Priorización en el móvil, modo oscuro" width="280"/> |
| **Panel** | **Priorización** |
| <img src="docs/screenshots/movil-03-detalle-hallazgo.png" alt="Detalle de un hallazgo en el móvil, modo oscuro" width="280"/> | <img src="docs/screenshots/movil-04-rutas-de-ataque.png" alt="Rutas de ataque en el móvil, modo oscuro" width="280"/> |
| **Detalle de un hallazgo** | **Rutas de ataque** |
| <img src="docs/screenshots/movil-05-movilizacion.png" alt="Movilización en el móvil, modo oscuro" width="280"/> | <img src="docs/screenshots/movil-06-alcance.png" alt="Alcance en el móvil, modo oscuro" width="280"/> |
| **Movilización** | **Alcance y activos** |
| <img src="docs/screenshots/movil-07-mapa-attack.png" alt="Mapa ATT&CK en el móvil, modo oscuro" width="280"/> | <img src="docs/screenshots/movil-08-simulacion.png" alt="Simulación en el móvil, modo oscuro" width="280"/> |
| **Mapa ATT&CK** | **¿Y si…?** |

### Móvil · modo claro

| | |
|---|---|
| <img src="docs/screenshots/movil-claro-01-panel.png" alt="Panel en el móvil, modo claro" width="280"/> | <img src="docs/screenshots/movil-claro-02-priorizacion.png" alt="Priorización en el móvil, modo claro" width="280"/> |
| **Panel** | **Priorización** |
| <img src="docs/screenshots/movil-claro-03-detalle-hallazgo.png" alt="Detalle de un hallazgo en el móvil, modo claro" width="280"/> | <img src="docs/screenshots/movil-claro-04-rutas-de-ataque.png" alt="Rutas de ataque en el móvil, modo claro" width="280"/> |
| **Detalle de un hallazgo** | **Rutas de ataque** |
| <img src="docs/screenshots/movil-claro-05-movilizacion.png" alt="Movilización en el móvil, modo claro" width="280"/> | <img src="docs/screenshots/movil-claro-06-alcance.png" alt="Alcance en el móvil, modo claro" width="280"/> |
| **Movilización** | **Alcance y activos** |
| <img src="docs/screenshots/movil-claro-07-mapa-attack.png" alt="Mapa ATT&CK en el móvil, modo claro" width="280"/> | <img src="docs/screenshots/movil-claro-08-simulacion.png" alt="Simulación en el móvil, modo claro" width="280"/> |
| **Mapa ATT&CK** | **¿Y si…?** |

</details>

## <img src="docs/assets/icons/file-search.svg" width="20" height="20" valign="middle"/> Importadores

| Fuente | Formato | Qué se aprovecha |
|---|---|---|
| Nessus | `.nessus` (XML v2) | Hosts, CVE, CVSS v3, exploit disponible, marca KEV y EPSS si vienen |
| OpenVAS / Greenbone | Informe XML | Resultados con QoD, CVE de los NVT; descarta «Log» y duplicados del informe anidado |
| Nuclei | `-jsonl` o `-json-export` | Plantilla, CVE, CVSS, EPSS y etiquetas `kev` |
| Trivy | `--format json` | Vulnerabilidades por paquete, configuración y secretos (**nunca** guarda el valor del secreto) |
| SARIF 2.1.0 | Semgrep, CodeQL… | Regla, `security-severity`, fichero y línea; el repositorio pasa a ser un activo |
| CISA KEV | `known_exploited_vulnerabilities.json` | Marca KEV (solo añade, nunca quita la del analista) |
| FIRST EPSS | `epss_scores-AAAA-MM-DD.csv(.gz)` | EPSS más alto entre los CVE del hallazgo |
| OWASP ZAP | Informe JSON tradicional (`-quickout zap.json`) | Alertas por URL con riesgo, confianza y CWE; omite informativos y falsos positivos y **nunca** guarda la carga del ataque |
| Burp Suite | Exportación XML de *issues* | Gravedad, certeza, ubicación y CWE; acepta su DTD inerte (las entidades se siguen rechazando) y **nunca** guarda peticiones ni respuestas |
| PingCastle | Informe XML *healthcheck* | Reglas con puntos → hallazgos del dominio con guía y técnica ATT&CK |
| Certipy | `certipy find -json` | Plantillas y CA vulnerables (ESC1 a ESC16) y quién puede inscribirse |

```bash
nuclei -l objetivos.txt -jsonl -o nuclei.jsonl
trivy image --format json -o trivy.json registro/app:1.0
semgrep --sarif -o semgrep.sarif
```

Un hallazgo existente se reconoce por activo y CVE (también los relacionados) o, sin CVE, por título o guía específica: importar dos veces el mismo fichero no duplica nada. XML sin DTD ni entidades y JSON sin claves de prototipo.

**Ficheros grandes (1.3.0).** Hasta 400 MB por fichero y sin tope de 5.000 resultados: el fichero se lee en un Web Worker, con barra de progreso y «Cancelar», y la página sigue respondiendo. Nessus y OpenVAS se analizan por partes (cada `<ReportHost>` o `<result>` por separado). Con más de 20.000 resultados se ofrece un resumen previo por severidad y tres opciones: **todo**, **solo altas y críticas** o **agrupar por complemento** (un hallazgo por regla y equipo, con todos sus CVE). El tope de seguridad es de 250.000 resultados por fichero y, si se supera, se dice cuántos no se han leído.

**Nmap XML (`-oX`).**
- **Identificación de Activos:** Extrae IPs activas, nombres de host DNS y puertos abiertos como etiquetas de contexto.
- **Inferencia de Tipo y Criticidad:**
  - Si detecta Kerberos (88) o LDAP (389/636), clasifica el nodo como `controlador_dominio` y asigna **criticidad 5 (objetivo del atacante)**.
  - Si detecta bases de datos (PostgreSQL, MySQL, MSSQL, Oracle), clasifica como `base_datos` (criticidad 4).
  - Si la IP no pertenece a rangos privados (RFC 1918), clasifica como `perimetro` y marca `internetExposed = true`.
- **Generación de Hallazgos y Rutas:**
  - Extrae CVEs presentes en la salida de scripts NSE (ej. `CVE-2023-4966`, `CVE-2021-44228`).
  - Detecta protocolos en texto plano (Telnet en puerto 23) y exposición de SMB (puerto 445).
  - Sugiere automáticamente los rangos de subred descubiertos para la fase de Alcance.
  - Si indicas desde qué segmento se lanzó, sus puertos abiertos prueban qué segmentos se ven y rellenan las reglas de red.

**BloodHound CE, SharpHound y AzureHound.** Suelta todos los JSON de la recogida a la vez: unos se refieren a otros. Usuarios, grupos, cuentas de servicio y plantillas de certificado entran como nodos. Lo que se puede corregir (un permiso de más, un administrador local, una sesión privilegiada) entra como hallazgo y el plan lo puede cortar; una pertenencia a un grupo entra como relación conocida. Solo se importa lo que lleva a algún objetivo, y se dice cuánto queda fuera. Si los ficheros no traen relaciones, el salto hasta el controlador de dominio es un supuesto, y la herramienta lo avisa.

## <img src="docs/assets/icons/blocks.svg" width="20" height="20" valign="middle"/> Ecosistema: Rosetta, Compliance Studio, KAIROS, ENS AD Auditor, MCP-Shield, Norvik y ARGOS

CTEM-Nexus es el puente entre lo ofensivo y el GRC. Las herramientas no se llaman por red: el usuario mueve ficheros con un sobre común (`yrd-ecosistema`, versión 1), con [esquema JSON](shared/schemas/yrd-ecosistema.schema.json) y [especificación](docs/ECOSISTEMA.md). Cada importación enseña qué cambiará antes de aplicarlo.

| Herramienta | CTEM-Nexus recibe | CTEM-Nexus envía |
|---|---|---|
| [Rosetta Multinorma](https://github.com/heindall92/rosetta_multinorma) | Estado de los 152 controles: si uno figura como implantado con hallazgos críticos o altos abiertos, se marca como contradicción | Hallazgos abiertos por control, con identificadores ENS, ISO/IEC 27001, NIS2, NIST CSF 2.0 y DORA (Rosetta los enseña y lanza la regla CO-23) |
| [ENS Compliance Studio](https://github.com/heindall92/grc_ens_compliance_studio) | Categoría del sistema → plazos de corrección (ENS BÁSICA, MEDIA o ALTA) | Evidencia técnica en el formato que Studio ya importa |
| [KAIROS](https://github.com/heindall92/kairos) | Funciones con RTO y MTPD → criticidad 1–5 de los activos que las soportan, también por dependencias | Riesgo de interrupción de cada activo del BIA |
| [ENS AD Auditor](https://github.com/heindall92/ens_ad-auditor) | Alertas de directorio activo → hallazgos de identidad con técnica ATT&CK y medidas `op.acc` | — |
| [MCP-Shield](https://github.com/heindall92/mcp-shield) | Sobre «hallazgos» de un `mcp.json` (Claude Desktop, Cursor, VS Code) → hallazgos del equipo que ejecuta el cliente MCP: cadena de suministro → DES-09/OPE-05, secretos → ACC-06/OPE-14, sistema de ficheros → ACC-02/OPE-01, *tool poisoning* → OPE-01/OPE-10 y transporte sin TLS → RED-03/OPE-14. Se reconocen por el título, que incluye el servidor, para no fundir hallazgos distintos de la misma categoría | — |
| [Norvik](https://github.com/heindall92/Norvik_Gobernanza) | Responsables y roles (sobre o CSV) | Indicadores del ciclo (índice, SLA, MTTR, KEV, rutas e histórico) |
| [ARGOS](https://github.com/heindall92/argos-grc) | — | «Practica esto en ARGOS» en cada hallazgo |

La ida y vuelta con Rosetta se prueba en los dos repositorios con el mismo par de ficheros, y todos los ejemplos de [`shared/samples/ecosistema/`](shared/samples/ecosistema/) se validan contra el esquema.


## <img src="docs/assets/icons/terminal.svg" width="20" height="20" valign="middle"/> Desarrollo

```bash
# Interfaz (Node.js ≥ 20)
cd frontend && npm ci
npm run dev          # http://localhost:5173
npm test             # Vitest: motor, importadores, ecosistema y coherencia del repositorio
npm run build        # dist/ (Pages) y ctem-nexus.html autocontenido con CSP por hashes
npm run golden       # regenera el fichero dorado si cambia la fórmula (y después: pytest)
npm run capturas     # capturas de docs/screenshots e informe PDF de ejemplo
npm run guia         # capturas de la guía práctica

# API opcional (Python ≥ 3.11)
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
pytest
python -m app       # escribe la dirección que abrir, con su token; solo escucha en 127.0.0.1

# Navegador (Playwright): e2e y accesibilidad sobre el HTML autocontenido
pip install -r tests/requirements.txt
python tests/e2e_app.py && python tests/a11y_app.py
pip install -r backend/requirements.txt && python tests/proteccion_app.py   # cifrado, integridad y API, desde fuera
python tests/carga_app.py     # 50.000 hallazgos y 2.000 activos: tiempos y nada perdido
```

Con la API arrancada, abre la dirección que escribe y activa **Ajustes y datos › Motor de cálculo › Usar la API**. Si no responde, la app vuelve al motor local. Arquitectura y decisiones en [ARCHITECTURE.md](docs/ARCHITECTURE.md).

```
ctem-nexus/
├── ctem-nexus.html            # Aplicación autocontenida (abrir con doble clic)
├── frontend/
│   ├── src/
│   │   ├── engine/            # Motor TS sin DOM: scoring, grafo, importadores, ATT&CK, simulación, SLA, ecosistema, tests
│   │   ├── components/        # Shell, AttackGraph, NmapUploader, UI
│   │   ├── views/             # Panel, Alcance, Priorización, Rutas, Mapa ATT&CK, ¿Y si…?, Movilización, Ecosistema, Ajustes
│   │   ├── store/             # Estado reactivo (Zustand) con guardado en IndexedDB
│   │   └── index.css          # Tokens de diseño, estética oscura y estilos de impresión
│   ├── scripts/               # Postbuild (CSP), iconos, capturas y capturas de la guía
│   └── vite.config.ts
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI + CORS local (se arranca con python -m app)
│   │   ├── proteccion.py      # Token, Host, ritmo y tamaño de cada petición
│   │   ├── models.py          # Modelos Pydantic v2 en camelCase
│   │   ├── routers/           # scoping, discovery (Nmap XML/CSV), prioritization, validation, mobilization
│   │   └── engine/            # prioritization.py (lógica idéntica al motor TS)
│   └── tests/                 # Pytest (pruebas unitarias, paridad y endpoints)
├── shared/
│   ├── golden-demo.json       # Fichero dorado para verificar paridad TS ↔ Python
│   ├── samples/               # Ficheros de ejemplo de cada importador y del ecosistema
│   └── schemas/               # Esquema JSON del sobre yrd-ecosistema
├── ROADMAP.md · CHANGELOG.md · SECURITY.md · CONTRIBUTING.md · NOTICE · CITATION.cff
├── docs/
│   ├── GUIA.md                # De un Nmap a un plan de remediación con SLA
│   ├── ECOSISTEMA.md          # Intercambio con las herramientas hermanas
│   ├── ARCHITECTURE.md        # Documentación de arquitectura
│   ├── THREAT-MODEL.md        # Qué protege, de quién y de quién no; formato .ctem
│   ├── SCORING.md             # Especificación matemática del cálculo de riesgo
│   ├── screenshots/ · guia/   # Capturas de la interfaz y de la guía
│   └── assets/                # Iconos Lucide, insignias del stack y cabecera del README (readme/)
└── .github/workflows/         # CI/CD y despliegue en GitHub Pages
```

## <img src="docs/assets/icons/check-check.svg" width="20" height="20" valign="middle"/> Calidad y pruebas

- **Motor TypeScript:** 312 pruebas con Vitest: fórmula y grafo, importadores con casos hostiles (ZAP, Burp con su DTD inerte, PingCastle y Certipy incluidos), validación ofensiva y *retest*, deduplicación, KEV/EPSS, perfiles y políticas de plazos, riesgo aceptado, ATT&CK y capa de Navigator, simulación, SLA, exportaciones, ecosistema (sobre común, KAIROS con dependencias, ENS AD Auditor, Studio, Rosetta de ida y vuelta, Norvik, MCP-Shield con su sobre hostil y los sobres `bia`, `soa` y `hallazgos` de las herramientas hermanas, que dan exactamente el mismo resultado que sus ficheros nativos), correspondencias sin texto ISO, diccionarios ES/EN, guardado en IndexedDB (migración, cuota agotada, sin almacenamiento), análisis XML por partes, copia del proyecto en el Worker con parches y respuestas en trozos, plan «¿Y si…?» incremental idéntico al anterior en 300 grafos, grafo exacto (corte mínimo, dominadores y número de rutas iguales a la fuerza bruta en grafos al azar, y mismo resultado con 2.000 nodos y 10.000 aristas barajados), escenarios, segmentos, BloodHound y AzureHound, agrupación por CVE, grafo resumido, exportación por partes, cifrado, seudónimos, huellas, propiedades de todos los importadores con ficheros rotos generados al azar y coherencia del repositorio.
- **Motor Python y API:** 45 pruebas con Pytest: endpoints, puerta de la API (token, `Host`, ritmo y tamaño), XML con entidades también en UTF-16, Nmap multipart, fórmulas CSV, paridad con los ficheros dorados (tres perfiles, cuatro políticas de plazos, grafo exacto e importador de directorio), y validación de los sobres de ejemplo (también `bia`, `soa` y los `hallazgos` de ENS AD Auditor y MCP-Shield) contra el esquema JSON, que rechaza datos imposibles.
- **Navegador (e2e):** 220 comprobaciones con Playwright sobre el HTML autocontenido: CSP, red bloqueada, todas las vistas e importadores (también ZAP, Burp, PingCastle y Certipy), validación registrada y *retest*, grafo con escenarios, objetivos, reglas de red, corte mínimo, lienzo, minimapa, grupos y tabla, simulación, informe en PDF, Jira y GitHub validados, vista Ecosistema con los seis importadores, los sobres de KAIROS, Studio, ENS AD Auditor y MCP-Shield y las cuatro exportaciones, ficheros de ejemplo descargables, inglés completo en 18 pantallas, móvil sin recortes, guardado en IndexedDB que sobrevive a recargar con 6.000 hallazgos y avisa sin espacio, y un Nessus de 81 MB que se cancela, se resume, se agrupa y se importa sin bloquear la página (tablas virtualizadas con `aria-rowcount` y agrupación por CVE con teclado).
- **Protección (e2e):** 42 comprobaciones más hechas desde fuera: IndexedDB volcado en crudo, el `.ctem` descifrado con Python, `sha256sum -c`, bloqueo por inactividad, arrastrar y soltar, la API arrancada de verdad y `dist/` servido por HTTP como en Pages.
- **Accesibilidad:** axe-core (WCAG 2.2 A/AA) en 348 estados (vistas, diálogos, formularios de validación y aceptación, vistas previas de importación, avisos de guardado, Priorización agrupada, grafo resumido, agrupado y en tabla, escenarios, objetivos y reglas de red, y resumen previo de un escaneo enorme, ayuda y búsqueda; claro y oscuro; 1440 y 390 px) y barrido de contraste propio: **0 infracciones**.
- **Carga (CI, 1.3.0):** un proyecto sintético de 50.000 hallazgos y 2.000 activos se importa, se calcula, se recorre vista a vista, se recarga y se exporta sin perder nada (`tests/carga_app.py`). En un portátil, cada vista se pinta en menos de 150 ms y ninguna tarea bloquea la página mucho más de 100 ms; importar, guardar y exportar no la bloquean nada. Las cifras de cada ejecución quedan en el resumen de la CI.
- **Lighthouse 12** (con gzip, como en Pages; mediana de tres pasadas en la 1.0.0): rendimiento **96** · accesibilidad 100 · buenas prácticas 100 · SEO 100. Las vistas se cargan bajo demanda; el HTML autocontenido, que lo lleva todo en un fichero, da 94.

## <img src="docs/assets/icons/list-checks.svg" width="20" height="20" valign="middle"/> Limitaciones conocidas

- Interfaz, ayuda, informes, tickets y guías de remediación en español e inglés. Los datos del proyecto (incluido el caso de ejemplo, en español) se muestran tal cual se registraron.
- Hay siete acentos: rosa, solar, glaciar, orquídea (malva), verde bosque, azul eléctrico y rojo. El modo claro arranca en azul eléctrico; orquídea se aplica al elegirla.
- La barra lateral es de escritorio. En pantallas estrechas la navegación pasa a la barra inferior.
- Los importadores interpretan el fichero en el navegador. No ejecutan el escáner, no consultan el directorio ni descargan catálogos: KEV y EPSS los aportas tú.
- Las técnicas ATT&CK se infieren por heurística (guía, título y CVE) sobre un catálogo de 53 técnicas Enterprise v14 (AD CS, DCSync y GPO incluidas); el analista puede fijarlas a mano en cada hallazgo.
- El motor de puntuación no cambia con el tema ni con el idioma. La fórmula publicada en este README es la del código.

- La probabilidad de una ruta es una estimación para compararlas entre sí, no la frecuencia con la que ocurrirá. Con ciclos muy grandes se cuentan solo las rutas más cortas, y se avisa: contarlas todas no tiene un método rápido ([por qué](docs/SCORING.md#número-de-rutas)).
- El cifrado protege lo guardado y lo exportado, no un equipo ya comprometido con el proyecto abierto. Las pruebas de navegador corren en Chromium; Firefox y Safari no se han probado.
- El `ctem-nexus.html` abierto con doble clic no puede usar la API: hay que abrir la dirección que escribe `python -m app`.
- Los plazos por categoría ENS son una propuesta orientativa: el ENS no fija días. Puedes volver a la política estándar en un clic.
- Norvik (escritorio) aún no exporta el sobre de responsables; el contrato está publicado y se acepta un CSV equivalente.

## <img src="docs/assets/icons/route.svg" width="20" height="20" valign="middle"/> Hoja de ruta

Las fases 0 a 10 están cerradas: de la higiene del repositorio a la 1.5.0, que calcula el grafo de ataque de forma exacta. Lo que viene, hasta la 2.0 (CVSS 4.0 y SSVC, superficie externa, validación y detección, gobierno y riesgo en euros), está en [ROADMAP.md](ROADMAP.md); los cambios de cada versión, en [CHANGELOG.md](CHANGELOG.md), y cómo colaborar, en [CONTRIBUTING.md](CONTRIBUTING.md).

## Cómo citar

Los datos para citar CTEM-Nexus están en [CITATION.cff](CITATION.cff). En GitHub, el botón **Cite this repository** de la columna derecha los da en formato APA y BibTeX.

DOI: [10.5281/zenodo.25544258](https://doi.org/10.5281/zenodo.25544258). Lleva siempre a la última versión archivada en Zenodo. Para citar una versión concreta, usa el DOI propio que aparece en su ficha.

## Licencia e independencia

Distribuido bajo la licencia [GPL-2.0](LICENSE). El código de terceros adaptado está en [NOTICE](NOTICE).

**Independencia.** CTEM-Nexus es un proyecto personal de código abierto. No está afiliado a Gartner, MITRE, CISA, FIRST, ISO, IEC, el CCN ni a ninguna entidad de certificación, ni cuenta con su respaldo. CTEM es un marco publicado por Gartner; CVSS y EPSS son de FIRST y el catálogo KEV, de CISA; ATT&CK es una marca de MITRE. De las normas ISO solo se citan números de control. Los datos del ejemplo son ficticios y usan rangos de documentación (RFC 5737).

## <img src="docs/assets/icons/user.svg" width="20" height="20" valign="middle"/> Autor

Desarrollado por **Yoandy Ramírez Delgado**:

- **GitHub:** [@heindall92](https://github.com/heindall92)
- **Repositorio:** [heindall92/ctem-nexus](https://github.com/heindall92/ctem-nexus)
