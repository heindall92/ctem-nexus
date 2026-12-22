# Cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versionado semántico. La hoja de ruta está en [ROADMAP.md](ROADMAP.md).

## [Sin publicar]

### Añadido
- El DOI de CTEM-Nexus, [10.5281/zenodo.25544258](https://doi.org/10.5281/zenodo.25544258), en el README y en `CITATION.cff`.

## [1.5.3] - 2026-12-22

### Añadido
- **CTEM-Nexus se puede citar.** `CITATION.cff` lleva el autor con su ORCID, la licencia y el resumen. GitHub lo ofrece en
  «Cite this repository» y Zenodo lo usa al archivar cada release y darle un DOI.

### Cambiado
- El código fuente que acompaña a cada release ya no lleva las instrucciones para asistentes de código ni el material de
  diseño de terceros. No hacen falta para compilar ni para usar la herramienta.

La aplicación no cambia respecto a la 1.5.2.

## [1.5.2] - 2026-12-22

### Corregido
- Exportar un proyecto grande ya no para la página para firmarlo o cifrarlo: se hace en segundo plano, como las
  importaciones. Los ficheros son iguales que antes, con la misma huella y el mismo cifrado.
- «Ajustes y datos» traía a la página el resultado completo de cada perfil para enseñar tres cifras. Ahora se calculan
  en segundo plano y solo vuelven las cifras.
- Guardar un proyecto grande también paraba la página: cada cambio reescribía todos los hallazgos. Ahora se guardan
  en trozos de 2.000 y solo se escriben los que cambian. Lo guardado con versiones anteriores se lee sin hacer nada,
  pero una versión anterior ya no puede abrir lo que guarda esta: se abre vacía, sin tocarlo.

## [1.5.1] - 2026-12-22

### Corregido
- Al abrir un panel con el equipo muy cargado, el foco saltaba al panel después de que empezaras a escribir y se perdía
  lo que tecleabas en ese instante. Pasaba en todos los paneles y ventanas.
- «Ajustes y datos» repetía la comparación de perfiles en cada repintado: con 50.000 hallazgos, la página se paraba al
  exportar y al escribir el nombre del proyecto. Ahora se hace una sola vez por resultado.

## [1.5.0] - 2026-12-22

Grafo exacto: hasta ahora el grafo solo partía de Internet, daba por objetivo cualquier activo de criticidad 5 y contaba
como mucho 2.000 rutas de 8 saltos. Ahora responde a «¿y si ya están dentro?», y dice cuál es el menor número de
correcciones que cierra el paso. El método y sus límites: [docs/SCORING.md](docs/SCORING.md#rutas-de-ataque-qué-es-exacto).

### Añadido
- **Brecha asumida**: escenarios que parten de un puesto, una cuenta robada, un proveedor, la VPN, la wifi o una persona
  interna. Una tabla los compara (objetivos al alcance, rutas, ruta más probable, saltos e índice) y el elegido manda en
  el grafo, el plan y el informe.
- **Objetivos elegidos**: por activo o por función de negocio de KAIROS, sin depender de la criticidad 5. Cada uno dice
  a cuántos saltos está, con qué probabilidad y cuál es su **paso obligado**.
- **El mínimo para aislar los objetivos**, en «¿Y si…?»: el corte mínimo exacto, para todos o para uno, comparado con el
  plan por pasos.
- **Identidades como nodos**: usuarios, grupos, cuentas de servicio y plantillas de certificado. El importador admite
  todos los ficheros de SharpHound a la vez, el grafo de BloodHound CE y **AzureHound** (Entra ID).
- **Reglas entre segmentos**, en Alcance: con ellas activas, un movimiento solo cuenta si la red lo permite, y el grafo
  dice cuáles ha descartado. Un Nmap del que se sabe desde dónde se lanzó las rellena.
- **Ruta más probable**: las rutas se ordenan por el producto de las probabilidades de sus pasos.
- **Vistas del grafo**: agrupado por segmento o dominio, vecindario a 1 o 2 saltos, minimapa, tabla con búsqueda y dibujo
  en lienzo por encima de 300 nodos.
- API: `/api/v1/validation/min-cut`, y `attack-paths` admite escenario y red.
- Siete ficheros de ejemplo nuevos (SharpHound y AzureHound) y seis términos en el glosario.

### Cambiado
- El número de rutas ya no tiene tope ni profundidad máxima. Si los ciclos son demasiado grandes para recorrerlos, se
  cuentan solo las más cortas y se avisa.
- También es punto de estrangulamiento el paso obligado hacia el 40 % de los objetivos o más.
- El texto del grafo ya no encoge hasta ser ilegible: si no cabe, el grafo se desplaza. En el móvil se nota mucho.
- La tabla de validación ocupa todo el ancho: a 1440 px se cortaba el botón «No explotable».

### Corregido
- **BloodHound inventaba relaciones**: unía cada cuenta vulnerable con el controlador de dominio aunque los ficheros no
  lo dijeran, y ponía un EPSS de 0,65. Ahora usa las relaciones reales y, si no las hay, avisa de que es un supuesto.
- **Nmap inventaba un EPSS de 0,5** en cada CVE. Ahora queda vacío hasta que importas los datos de FIRST, así que la
  puntuación de esos hallazgos puede bajar.
- **La segunda importación de Nmap o BloodHound pisaba la primera** y reabría lo ya validado o mitigado, porque los
  identificadores iban por orden. Ahora salen del contenido.
- Un BloodHound sin ningún objeto válido decía que se había importado.

## [1.4.0] - 2026-12-22

Proteger el mapa: un proyecto de CTEM-Nexus es, literalmente, la lista de por dónde entrar en una organización, y hasta
ahora se guardaba y se exportaba legible. Ahora se puede cifrar, compartir sin nombres y comprobar que nadie lo ha
tocado. Qué protege, de quién y de quién no: [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md).

### Añadido
- **Cifrado con frase de paso** (AES-256-GCM, PBKDF2 con 600.000 iteraciones) de lo que se guarda en el navegador y de
  lo que se exporta (`.ctem`). Es opcional y se propone en cuanto hay datos propios. Se bloquea a mano o tras 15
  minutos sin uso. Nadie puede recuperar una frase perdida, y se avisa antes de cifrar.
- **Copia para compartir**: el mismo análisis con equipos, IP, dominios y responsables cambiados por seudónimos. La
  equivalencia se queda en tu proyecto y traduce de vuelta la respuesta que te den.
- **Integridad**: cada exportación se apunta con su SHA-256, el manifiesto se comprueba con `sha256sum -c` y el
  importador avisa si un proyecto se retocó después de exportarlo.
- **Zona para soltar ficheros** en todos los importadores, adaptada de Pin UI, con botón para teclado y móvil.
- **Entregas verificables**: cada release lleva inventario de dependencias (CycloneDX), sumas y dos atestaciones
  firmadas por la CI. Se comprueban con `gh attestation verify ctem-nexus.html -R heindall92/ctem-nexus`.
- **Ayuda → Protección**, modelo de amenazas y el formato `.ctem` documentado con la receta para abrirlo sin la
  herramienta.
- **Pruebas de propiedades** en los importadores (miles de ficheros rotos o con tipos inesperados por formato) y
  `tests/proteccion_app.py`, que comprueba la protección desde fuera.

### Cambiado
- **La API opcional exige un token** y se arranca con `python -m app`: escucha solo en `127.0.0.1`, escribe la
  dirección que hay que abrir y sirve ella misma la herramienta. Con límites de tamaño y de ritmo y sin Swagger, que
  cargaba código de un CDN.
- El `ctem-nexus.html` abierto con doble clic **ya no puede usar la API** (su origen es `null`, el mismo que el de
  cualquier fichero o página aislada): abre la dirección que escribe la API. El proyecto se lleva de un sitio a otro exportándolo.
- En el móvil, los nombres largos de las franjas del panel ocupan varias líneas en vez de cortarse.

### Corregido
- **Seguridad (API):** un Nmap en UTF-16 esquivaba el rechazo de entidades XML y la API las expandía. Ahora se usa
  `defusedxml`, como ya decía SECURITY.md sin ser cierto.
- **Seguridad (API):** cualquier página abierta en el navegador podía llamar a la API, que aceptaba `Origin: null` y no
  pedía credencial.
- La versión de GitHub Pages no llevaba política de contenido (CSP): solo la tenía el HTML descargable.
- Importar un Trivy con una vulnerabilidad nula o un BloodHound con un objeto nulo fallaba entero. En la API, lo
  segundo era un error 500.
- Un nivel de severidad con el nombre de una propiedad de JavaScript («constructor») daba un CVSS que no era un número.
- La ayuda decía que el límite por fichero son 60 MB; son 400.
- La prueba de accesibilidad fallaba con versiones recientes de Chrome.

## [1.3.0] - 2026-11-11

Datos reales: CTEM-Nexus ya no pierde un proyecto grande ni se congela con él. Un Nessus de 6.000 hallazgos se perdía
entero al recargar (el guardado fallaba en silencio) y los ficheros de más de 5.000 resultados se recortaban sin
aviso. Ahora el proyecto va a IndexedDB, nada se guarda ni se recorta en silencio y 50.000 hallazgos se importan,
se calculan, se recorren, se recargan y se exportan sin bloquear la página. Primera fase de la hoja de ruta hacia la 2.0.

### Añadido
- **Guardado en IndexedDB** con migración automática desde `localStorage`, almacenamiento persistente si el navegador
  lo concede y uso del espacio en Ajustes. Los ajustes siguen en `localStorage`.
- **Ningún guardado falla en silencio.** «Guardado hace N s» junto al nombre del proyecto; si no se puede guardar
  (sin espacio, modo privado), un aviso fijo con el motivo, «Reintentar» y «Exportar proyecto ahora», que no se
  puede cerrar mientras dure el fallo. Un solo aviso por fallo y otro al recuperarse.
- **Ficheros enormes:** hasta 400 MB, leídos en un Web Worker con barra de progreso y «Cancelar». Nessus y OpenVAS
  se analizan por partes (cada `<ReportHost>` o `<result>`, con las comprobaciones de DTD y entidades sobre todo el
  texto). Con más de 20.000 resultados, resumen previo por severidad y tres opciones: todo, solo altas y críticas o
  agrupar por complemento (un hallazgo por regla y equipo con todos sus CVE).
- **Agrupación por CVE** en Priorización: el mismo CVE en muchos activos es una fila que se despliega (con teclado y
  `aria-expanded`), con activos afectados, abiertos, señales y la peor puntuación. Activa por defecto con más de
  1.500 hallazgos.
- **Grafo resumido** con redes grandes: las rutas más cortas hasta 120 nodos, siempre con la ruta o el nodo
  seleccionados, y un aviso de cuántos se muestran.
- **Prueba de carga en la CI** (`tests/carga_app.py`): 50.000 hallazgos y 2.000 activos; tiempos en el resumen de la
  ejecución y en el artefacto `cifras-carga`.

### Cambiado
- **Rendimiento con 50.000 hallazgos** (contenedor de desarrollo, antes → ahora):

  | Momento | Antes | Ahora |
  |---|---|---|
  | Entrar en Priorización (5.000 hallazgos) | 1,8 s · 171.000 nodos | 0,1 s · menos de 1.000 nodos |
  | «¿Y si…?» (5.000 hallazgos) | 17,5 s | 35 ms |
  | Mapa ATT&CK | 4,1 s | menos de 100 ms |
  | Importar 20.000 resultados sobre 50.000 hallazgos | unos 110 s (10,9 s con 2.000) | 0,2 s |
  | Tarea más larga al importar el proyecto | 765 ms | ninguna de más de 50 ms |
  | Tarea más larga al exportar | 520 ms | ninguna de más de 50 ms |
  | Cualquier vista, hasta pintarse | hasta 4,1 s | 30–145 ms |

  Cómo: tablas y listas virtualizadas (`aria-rowcount`, `aria-rowindex`); motor en un Web Worker que guarda una
  copia del proyecto y recibe solo los hallazgos que cambian, con resultados en trozos; plan «¿Y si…?» incremental;
  índices en la importación (activos por IP, nombre y token; hallazgos por activo; ids por prefijo); cobertura
  ATT&CK sin `includes()` cuadrático; inferencia ATT&CK, plazos SLA y guías en inglés con caché; rutas rotas por
  hallazgo calculadas una vez por grafo; exportación por partes; pintado progresivo de los paneles secundarios.
- La lectura de un proyecto JSON admite hasta 400 MB (antes 10 MB) y un CSV de hallazgos hasta 250.000 filas
  (antes 5.000 sin aviso).
- «Mostrar mitigados y no explotables» pasa a «Mostrar cerrados» (con la explicación al pasar el puntero).
- `ENGINE_VERSION` 1.3.0 en TypeScript y Python. La fórmula no cambia: el fichero dorado solo cambia en la versión.

### Corregido
- El proyecto se perdía al recargar si pasaba de unos 5 MB (el guardado en `localStorage` fallaba sin avisar).
- Los resultados por encima de 5.000 en un fichero se contaban como «informativos omitidos»; ahora se leen y, por
  encima del tope de seguridad, se avisa aparte.
- Las cifras del plan de importación, de los catálogos KEV/EPSS y de «¿Y si…?» seguían el idioma del navegador y no
  el de la interfaz («20,000» en español).
- El panel de ciclos recalculaba la instantánea del proyecto con cada tecla del nombre del ciclo.

### Pruebas
- Vitest 230 (+43): guardado en IndexedDB (migración, recarga sin reescribir, cambios durante la carga, cuota
  agotada con un solo aviso, sin almacenamiento, «Borrar todo»), análisis XML por partes (anidados, autocerrados,
  espacios de nombres, DTD), un `.nessus` de más de 40 MB, el tope avisado, CSV de 6.000 filas, resumen y reducción,
  tareas del Worker, copia del proyecto con parches y respuestas en trozos, plan incremental idéntico al anterior en
  300 grafos, rutas rotas por hallazgo, importación equivalente a la anterior, agrupación, grafo resumido,
  exportación por partes, evidencia por control reducida y carga con 50.000 hallazgos.
- e2e 193 (+29): guardado y migración en el navegador, aviso sin espacio con exportación, y un Nessus de 81 MB que se
  cancela, se resume, se agrupa por complemento y se importa sin tareas largas, con agrupación por CVE y tablas
  virtualizadas.
- axe-core: 0 infracciones en 256 estados (+20: avisos de guardado, Priorización agrupada, grafo resumido y resumen
  previo de un escaneo enorme).
- Carga: 7 comprobaciones con 50.000 hallazgos y 2.000 activos.

## [1.2.1] - 2026-10-18

MCP-Shield entra en el ecosistema: CTEM-Nexus importa el sobre `hallazgos` que exporta MCP-Shield 1.6.0 y lo convierte en evidencia para Rosetta. Es la octava herramienta del bloque «Suite».

### Añadido
- **Importador de MCP-Shield** en la vista Ecosistema (`parseMcpShield`). Cada hallazgo de un `mcp.json` (Claude Desktop, Cursor, VS Code) pasa a hallazgo del equipo que ejecuta el cliente MCP: un activo nuevo de tipo estación o el que elija el usuario en la vista previa.
  - La vista previa enseña el riesgo, la nota y si el análisis fue completo.
  - La severidad pasa a la misma escala CVSS del SARIF de MCP-Shield.
  - El título lleva el servidor, y la evidencia la regla, el fichero, la línea y la ruta JSON.
- **Cinco guías de remediación nuevas** (ES/EN) con sus técnicas ATT&CK y sus controles unificados:

  | Guía | Controles | ATT&CK |
  |---|---|---|
  | `mcp_supply_chain` | DES-09, OPE-05, OPE-02 | T1195 |
  | `mcp_secrets` | ACC-06, OPE-14 | T1552.001 |
  | `mcp_filesystem` | ACC-02, OPE-01 | T1083, T1005 |
  | `mcp_tool_poisoning` | OPE-01, OPE-10 | T1059 |
  | `mcp_transport` (MCPS-SC-003, servidor remoto por HTTP) | RED-03, OPE-14 | T1040, T1557 |

  Son guías por categoría, así que no sirven para reconocer un hallazgo: al reimportar, los de MCP-Shield se emparejan por el título, que incluye el servidor. Así no se funden hallazgos distintos de la misma categoría, ni el transporte de un servidor MCP con un hallazgo de TLS de otro escáner sobre el mismo activo (lo detectó Cursor Bugbot).
- **Esquema común:** `mcp-shield` como herramienta y el contrato de sus hallazgos (regla `MCPS-XXX-000`, categoría, severidad, CWE, línea) y de su resumen (riesgo 0–100, nota, completo, servidores y recuento).
- **Ejemplo** `mcp-shield-hallazgos-ejemplo.json`. Lo genera MCP-Shield, que comprueba en su repositorio que coincide byte a byte con su exportador y que cumple este esquema. Se descarga también desde la ayuda.
- MCP-Shield en «Acerca de» (Suite), en la ayuda, en la vista Ecosistema y en el registro de intercambios.

### Pruebas
- Vitest 187 (+16: detección, escala, guías y controles por categoría, importación con y sin destino, reimportación sin duplicados y sin fundir hallazgos de la misma categoría, sin fundirse con el TLS de otro escáner, evidencia para Rosetta, proyecto guardado y un sobre hostil con claves de prototipo).
- Pytest 29 (+1: el contrato rechaza reglas, severidades, categorías y riesgos imposibles).
- e2e 164/164 (+3: vista previa, importación con guía y registro, reimportación sin duplicar).
- axe 0 infracciones en 236 estados (+4: la vista previa de MCP-Shield).

## [1.2.0] - 2026-10-10

Fase 7 del ROADMAP: **Ecosistema 2**. El sobre `yrd-ecosistema` ya no es solo cosa de CTEM-Nexus y Rosetta: las herramientas hermanas lo exportan e importan.

### Añadido
- **Sobres de las herramientas hermanas.** CTEM-Nexus reconoce en la vista Ecosistema el sobre `bia` de KAIROS 1.1.0, el `soa` de ENS Compliance Studio 2.2.0 y el `hallazgos` de ENS AD Auditor 0.4.0. Cada uno se convierte en la forma de su fichero nativo y pasa por la misma vista previa y el mismo saneado: el resultado es idéntico, y las pruebas lo comprueban.
- **Esquema común ampliado** (`shared/schemas/yrd-ecosistema.schema.json`) con los contratos de `bia`, `soa` (con `resumen` obligatorio: categoría y niveles) y los `hallazgos` de ENS AD Auditor. Rechaza un RTO negativo, una categoría inexistente, una medida que no es del Anexo II del ENS o un riesgo fuera de catálogo.
- **Tres ficheros de ejemplo** generados por las propias herramientas con el caso Meridiano (`kairos-bia-meridiano.json`, `studio-soa-meridiano.json` y `ens-ad-auditor-hallazgos-meridiano.json`), descargables desde la ayuda (20 en total).
- `docs/ECOSISTEMA.md`: contrato de cada sobre y tabla de pares con su fichero de ida, el de vuelta y las pruebas de cada repositorio.

### En las herramientas hermanas
- **KAIROS 1.1.0:** exporta el BIA, importa el riesgo de interrupción de cada activo, lo enseña en Recuperación y añade la regla de preauditoría CTM-01.
- **ENS Compliance Studio 2.2.0:** exporta la SoA con la categoría, los niveles y el estado de las 73 medidas.
- **ENS AD Auditor 0.4.0:** exporta sus alertas como sobre (panel y `GET|POST /api/export/ecosistema`) y pasa a 0 infracciones de axe en todas las vistas.
- **Rosetta 2.11.1 y ARGOS 1.3.2:** el bloque «Herramientas GRC del autor» de Acerca de enlaza ya las siete herramientas, como en KAIROS, Studio y ENS AD Auditor.

### Cambiado
- Las tarjetas de KAIROS, Studio y ENS AD Auditor de la vista Ecosistema y de Acerca de dicen qué sobre envía cada herramienta.

### Pruebas
- Vitest 171 (+4: equivalencia de cada sobre con su fichero nativo y un sobre `bia` hostil), Pytest 28 (+1: contratos nuevos), e2e 161/161 (+3: los tres sobres en la vista Ecosistema, sin duplicar hallazgos) y axe 0 infracciones en 232 estados.

## [1.1.1] - 2026-10-09

### Cambiado
- **«Activo crítico» en lugar de «joya de la corona»** en toda la interfaz, la ayuda, los informes, las explicaciones del motor (TypeScript y Python, motor 1.2.1, con paridad), la documentación y la guía. La jerga no se entendía fuera del sector. La definición está en el glosario, en el campo de criticidad y en el README: activo de criticidad 5, aquel cuyo compromiso pararía el negocio o expondría su información más sensible; es el destino final de las rutas de ataque. En inglés, *critical asset*.

## [1.1.0] - 2026-10-09

Fase 6 de la hoja de ruta: validación ofensiva.

### Añadido
- **Importadores de validación ofensiva** en el importador unificado, con plan previo y deduplicación: **OWASP ZAP** (JSON tradicional), **Burp Suite** (XML de *issues*), **PingCastle** (XML *healthcheck*) y **Certipy** (`find -json`, ESC1 a ESC16). De Burp nunca se guardan peticiones ni respuestas y de ZAP tampoco la carga del ataque, porque pueden llevar cookies, tokens o contraseñas. La DTD inerte de Burp se acepta; las entidades se siguen rechazando.
- **Guías nuevas** para inyección web, XSS, bastionado web y reglas de higiene de AD, en español e inglés, con sus controles, su técnica ATT&CK y su máquina de ARGOS.
- **Evidencia de validación** en cada hallazgo (botón «Validar»): resultado (explotado, no explotable, mitigado por un control), quién, cuándo, técnica ATT&CK y prueba. Ajusta el estado y sale en el informe.
- **Retest**: al mitigar, la corrección queda pendiente de verificar hasta que un escaneo posterior de la misma herramienta cubre el activo y ya no la ve (verificación automática) o el analista la confirma. Panel «Validación y verificación» en Movilización con pendientes, verificadas, reabiertas y **tasa de reapertura**.
- Ficheros de ejemplo de los cuatro formatos, descargables desde la ayuda.

### Corregido
- Las técnicas ATT&CK de ENS AD Auditor que no estaban en el catálogo se descartaban en silencio. El catálogo suma T1649 (certificados de AD CS), T1003.006 (DCSync) y T1484.001 (GPO), las reglas usan solo técnicas del catálogo y una prueba lo vigila.
- Las filas de hallazgos mitigados o no explotables se atenuaban con transparencia, y una puntuación crítica atenuada bajaba a 2,6:1 de contraste. Ahora usan tinta secundaria (AA).

### Pruebas
- Vitest 167, Pytest 27, e2e 158/158 y axe-core 0 infracciones en 232 estados.

## [1.0.0] - 2026-10-09

Fase 5 de la hoja de ruta: documentación, rendimiento y lanzamiento. Primera versión estable.

### Añadido
- **Guía práctica** [`docs/GUIA.md`](docs/GUIA.md): «De un Nmap a un plan de remediación con SLA en 10 minutos», con diez capturas generadas desde la interfaz real (`npm run guia`).
- **Ficheros de ejemplo descargables** desde la ayuda (Ingesta de datos): Nmap, BloodHound, Nessus, OpenVAS, Nuclei, Trivy, SARIF, KEV, EPSS, KAIROS, Compliance Studio, ENS AD Auditor y Norvik. Son los mismos que usan las pruebas.
- **Release automática**: al subir una etiqueta `vX.Y.Z` o al lanzarla desde Actions (crea la etiqueta con la versión de `package.json`), la CI pasa las pruebas, compila y publica la release con `ctem-nexus.html` adjunto, su SHA-256 y las notas de este fichero.
- Captura de la vista Ecosistema en claro, oscuro y móvil.

### Cambiado
- **Rendimiento**: las vistas, la ayuda y la búsqueda se cargan bajo demanda y se precargan con el navegador libre. Lighthouse de rendimiento en Pages (con gzip, mediana de tres pasadas): 93 → **96**. El atajo Ctrl + K vive ahora en la raíz de la app, porque la búsqueda se carga al abrirla.
- **README reescrito**: qué resuelve, demo, cinco pasos, fórmula, privacidad, ecosistema, desarrollo y licencia, con aviso de independencia.
- `docs/SCORING.md` (perfiles, políticas de plazos, criticidad desde el BIA, motor 1.2.0) y `docs/ARCHITECTURE.md` (ecosistema, carga bajo demanda, todas las vistas, acento por defecto) al día.

### Pruebas
- e2e 149/149 (ficheros de ejemplo descargables), Vitest 148, Pytest 27 y axe-core 0 infracciones en 220 estados.

## [0.6.0] - 2026-10-09

Fase 4 de la hoja de ruta: integración con el ecosistema por fichero.

### Añadido
- **Vista Ecosistema** con las seis herramientas hermanas, lo que cada una envía y recibe, el estado del vínculo y un registro de intercambios (50 últimos, guardado en el proyecto).
- **Sobre común `yrd-ecosistema`** (versión 1) con esquema JSON en `shared/schemas/` y especificación en `docs/ECOSISTEMA.md`.
- **KAIROS → criticidad**: las funciones del BIA (RTO, o MTPD si falta) fijan la criticidad 1–5 de los activos que las soportan, también a través de las dependencias entre activos. Emparejado por etiqueta, IP o nombre, revisable fila a fila. **CTEM-Nexus → KAIROS**: riesgo de interrupción de cada activo del BIA.
- **Compliance Studio → plazos**: la categoría del sistema (art. 40 y Anexo I del RD 311/2022) elige la política de plazos ENS BÁSICA, MEDIA o ALTA. La política es parte del motor, con paridad TS ↔ Python (motor 1.2.0). **CTEM-Nexus → Studio**: evidencia técnica en el formato `ens-studio-hallazgos` que Studio ya importa.
- **ENS AD Auditor → hallazgos**: cada alerta llega con su guía, su CVSS equivalente al riesgo MAGERIT, sus técnicas ATT&CK y las medidas `op.acc` como evidencia; se funde con lo que ya había (fuente nueva `adauditor`).
- **Rosetta**: evidencia por control unificado con identificadores de ENS, ISO/IEC 27001 (Anexo A), NIS2, NIST CSF 2.0 y DORA, y lectura del estado de los controles. Las **contradicciones** (control implantado con exposición crítica o alta) se ven en la vista Ecosistema, en la ficha del hallazgo y en el informe. Ida y vuelta probada en los dos repositorios.
- **Norvik**: responsables por sobre o CSV (activo, responsable, rol) e indicadores del ciclo con histórico.
- **Ficha del hallazgo**: controles afectados con sus identificadores por norma y su estado en Rosetta, y «Practica esto en ARGOS».
- **Informe Markdown**: tabla de controles afectados y la política de plazos usada.
- Ficheros de ejemplo en `shared/samples/ecosistema/` (entrada de cada herramienta y salida de CTEM-Nexus).

### Cambiado
- «Acerca de»: Rosetta con sus 15 normas y leyes, ENS AD Auditor con su web y Norvik descrito como lo que es.

### Pruebas
- Vitest 148, Pytest 27 (esquema y sobres de ejemplo incluidos), e2e 148/148 y axe-core 0 infracciones en 220 estados.

## [0.5.1] - 2026-10-08

### Corregido
- **Concordancia con «1»**: «1 hallazgos cambian de banda» en los perfiles de Ajustes, «+1 activos» en el registro de importaciones y otros contadores (avisos de importación de Nmap, BloodHound, CSV y proyecto, chips de los importadores, plan de importación, simulación y etiquetas accesibles del mapa ATT&CK). Todos usan ahora singular y plural, en español y en inglés.
- Prueba e2e nueva: con cada perfil, ninguna vista muestra «1 hallazgos» ni «1 activos». e2e 127/127.

## [0.5.0] - 2026-10-08

Fase 3 de la hoja de ruta: más formatos de entrada, inteligencia sin conexión, riesgo aceptado, mapa ATT&CK, simulación y seguimiento del ciclo.

### Añadido
- **Importador unificado** («Importar escáner»): Nessus (`.nessus`), OpenVAS/Greenbone (XML), Nuclei (JSONL/JSON), Trivy (JSON) y SARIF 2.1.0, con detección automática del formato. Enseña el plan antes de aplicar: hallazgos nuevos, actualizados, mitigados que reaparecen (se reabren como regresión), activos nuevos y reconocidos y duplicados fundidos. Permite asignar todo a un activo existente (útil con Trivy y SARIF) y remite Nmap, BloodHound y proyectos a su importador.
- **Deduplicación entre fuentes**: un hallazgo se reconoce por activo y CVE (también los relacionados) o, sin CVE, por título o guía específica. Se suman fuentes y evidencias, se toman el CVSS y el EPSS más altos y se respetan el estado y la remediación del analista. Importar dos veces no duplica.
- **CISA KEV y FIRST EPSS por fichero** (también `.csv.gz`): KEV solo añade marcas y EPSS toma el valor más alto entre los CVE del hallazgo. La versión del catálogo queda en el proyecto, en Ajustes y en el informe. La app nunca los descarga.
- **Riesgo aceptado** con responsable, motivo, caducidad (1 a 365 días) y control compensatorio, obligatorio en crítica y alta. Renovar y retirar conservan el estado original; al cargar el proyecto, las aceptaciones vencidas vuelven solas a su estado y se avisa. Inicio avisa de las que caducan en 14 días.
- **Perfiles de ponderación** General, OT/industrial y Banca, con sus pesos y su efecto en el proyecto (índice, críticos, hallazgos que cambian de banda). Paridad TS ↔ Python en los tres. La fórmula de la ayuda sigue al perfil activo.
- **Mapa ATT&CK**: catálogo de 50 técnicas Enterprise v14 en 11 tácticas. Las técnicas se infieren de la guía, el título (inglés y español, con límites de palabra) y el CVE, o las fija el analista en el hallazgo. Cada celda toma el color de la peor banda de los hallazgos vivos que la habilitan; ficha con esos hallazgos, chips en la ficha del hallazgo, búsqueda por ID con Ctrl + K y capa para ATT&CK Navigator 4.5. En el móvil, lista por táctica.
- **«¿Y si…?»**: simulación sin tocar el proyecto (índice, críticos, KEV, rutas y activos antes y después), plan voraz que rompe más rutas por hallazgo y propone juntos los que solo cortan su arista a la vez, escalera de rutas rotas por paso, grafo resultante y plan en Markdown.
- **Cumplimiento de SLA** global, por prioridad y por responsable del activo, con antigüedad de lo abierto.
- **Ciclos**: instantánea de cierre (índice, abiertos por banda, KEV, rutas, aceptados, vencidos, MTTR) y tendencia frente a hoy.
- **Informe para la dirección en una página** tras la portada: perfil y catálogos usados, cinco acciones del plan, tendencia y riesgos aceptados (también en el Markdown).
- Exportación de tickets a **Jira** (CSV del asistente de importación) y **GitHub Issues** (JSON para la API, sin pasar textos por la shell).
- Ficheros de ejemplo ficticios en `shared/samples/` para cada importador y catálogo.

### Cambiado
- El proyecto guarda perfil, catálogos, registro de importaciones e instantáneas; todo se valida y sanea al importar.
- Barra inferior del móvil con etiquetas cortas; «Más» se resalta cuando la vista activa está dentro.
- Al cambiar de idioma se descartan los avisos pendientes en el idioma anterior.
- En la ficha, «Técnica que habilita» pasa a «Movimiento que habilita» para no confundirse con ATT&CK; el buscador muestra el nombre del activo.

### Seguridad
- XML sin DTD ni entidades, JSON sin claves de prototipo, límite de tamaño y de elementos en todos los importadores. Trivy registra los secretos por regla, fichero y línea, nunca por su valor. Fórmulas neutralizadas también en el CSV de Jira.

### Pruebas
- Vitest 115, Pytest 22, e2e 124/124 (cada importador con su fichero de ejemplo) y axe-core 0 infracciones en 188 estados.

## [0.4.2] - 2026-10-08

### Corregido
- **Movilización en el móvil:** la tabla «Riesgos principales» se cortaba por la derecha (activo, prioridad y SLA quedaban ocultos y no había desplazamiento). Por debajo de 640 px ahora se muestra como tarjetas con el título completo, el CVE, el activo, la puntuación, la banda y el SLA. La causa: la utilidad `table` de Tailwind 4 anulaba `hidden` y el panel con `overflow-hidden` escondía el desbordamiento.
- Nueva comprobación e2e: en 390 px ninguna vista recorta texto por la derecha fuera de una zona con desplazamiento. La prueba de anchura de página no lo detectaba porque el recorte ocurría dentro del panel.

## [0.4.1] - 2026-10-08

### Cambiado
- **Paleta de bandas en tema claro armonizada con el azul del acento.** El rojo, el naranja y el amarillo saturados chocaban con el azul eléctrico. Ahora hay una rampa ordinal por luminosidad: ocre `#eab84f`, coral `#dd6b3d` y carmesí `#a8234a` (también como color de texto de «Crítica»). Validada con el script de visualización: separación de visión normal 18,5 y de daltonismo 15,1.
- Las zonas de las franjas ya no van tintadas (solo un toque en «Crítica») y las marcas claras llevan un borde fino para no perderse sobre blanco.
- El anillo de CISA KEV pasa al color de tinta: en carmesí no se distinguía de una marca crítica.

## [0.4.0] - 2026-10-08

Fase 2 de la hoja de ruta: diseño con identidad propia, sin repetir los anillos de Rosetta.

### Añadido
- **Franjas de exposición por activo** en el panel: una fila por activo y una marca por hallazgo abierto sobre la escala 0–100, con las bandas como zonas rotuladas (la banda se lee por posición, no solo por color), anillo para CISA KEV, corona para las joyas y globo para lo expuesto a Internet. Ficha al pasar el ratón o al enfocar con el teclado; cada marca abre su hallazgo. Marcas cercanas en carriles, con objetivos de 24 × 24 px.
- **Tres acciones para hoy:** las correcciones que más rutas hacia las joyas de la corona rompen (`engine/impact.ts`, comprobado contra el recálculo completo del grafo en los 20 hallazgos del ejemplo).
- **Grafo:** zoom (botones, Ctrl + rueda, pellizco), desplazamiento arrastrando, modo «solo esta ruta» que la encuadra y flujo animado sobre la ruta seleccionada.
- **Detalle y tickets:** pasos de remediación con casillas que se guardan en el proyecto (`progress`), se exportan y se sanean al importar; enlaces a NVD, CISA KEV, FIRST EPSS y a la guía del fabricante.
- **Cabecera de página** común con la fase CTEM, título y entradilla; título de la pestaña por vista.
- **Estado vacío** con tres entradas (demo, Nmap sin salir del panel, alcance manual) y el ciclo CTEM como flujo con retorno.
- **Informe imprimible** con portada, siempre en tonos de tema claro y con tablas que caben en A4; `npm run capturas` genera `docs/informe-ejemplo.pdf`.
- **Móvil:** Priorización en tarjetas por debajo de 640 px.
- Pruebas: e2e 75/75 (franjas, acciones, zoom, «solo esta ruta», casillas, impresión a PDF, tarjetas, movimiento reducido, un h1 por vista) y axe en 144 estados.

### Cambiado
- Rellenos de gráficos por banda (`--color-*-fill`), validados con el script de visualización: separación de visión normal ≥ 15 y CVD en ambos temas.
- El aviso de datos de ejemplo se desplaza con el contenido (fijo arriba ocupaba un 20 % de la pantalla en móvil).
- Aparición escalonada con muelle sin rebote; con movimiento reducido, solo fundido y sin animaciones de flujo.

## [0.3.0] - 2026-10-08

Fase 1 de la hoja de ruta cerrada: accesibilidad AA verificada, controles sin duplicar, plazos visibles e inglés completo.

### Añadido
- **Inglés completo.** Vistas, formularios, diálogos, ayuda, avisos, informe ejecutivo, tickets (Markdown y CSV) y las 16 guías de remediación (`engine/remediation-en.ts`). Los textos se escriben con sus dos idiomas en el punto de uso (`L('…', '…')`) y TypeScript exige ambos. Cifras y fechas siguen el idioma.
- `engine/explain.ts`: la explicación y el desglose de la puntuación en inglés se reconstruyen a partir de los mismos datos. En español se devuelve exactamente lo que produce el motor, así que la paridad con Python no cambia.
- Pruebas: paridad de claves y firmas de los diccionarios ES/EN, exportaciones en inglés, guías en inglés con los mismos comandos y, en el e2e, 14 pantallas en inglés sin texto de interfaz en español.
- `tests/e2e_app.py`: 50 comprobaciones con Playwright sobre el HTML autocontenido. Cubre la CSP, la red bloqueada, la navegación, la ingesta de Nmap y BloodHound, el rechazo de XML con entidades, las rutas que se cortan al validar, los SLA vencidos, exportar y reimportar, los diálogos, el tema, el idioma y el móvil.
- `tests/a11y_app.py`: axe-core (WCAG 2.2 A/AA) en 128 estados (vistas, diálogos, menús, formularios, resultados de ingesta, ayuda y búsqueda), en claro y oscuro, a 1440 y 390 px. Incluye un barrido de contraste propio para los casos que axe deja sin decidir. Ambas suites corren en la CI.
- Plazos de SLA (`engine/sla.ts`): fecha límite, «vencido hace N d», «vence hoy» o «vence en N d» en cada ticket; recuento de tickets fuera de plazo en Movilización y en el panel; fecha límite en los tickets en Markdown.
- Ficheros de ejemplo en `shared/samples/` (Nmap y BloodHound ficticios), con pruebas.
- «Acerca de» enlaza la web publicada de cada herramienta del ecosistema, además de su código. Se corrige la descripción de ARGOS.

### Cambiado
- **Contraste AA en toda la interfaz.** Las bandas tienen tonos propios en el tema claro, `ink-3` es más claro en el oscuro, los acentos se ajustan para llegar a 4,5:1 también sobre sus tintes y el texto mínimo pasa a 11 px. El bloque de comandos de verificación tenía texto turquesa fijo, ilegible en claro.
- Búsqueda, idioma, tema y ayuda aparecen una sola vez, en la barra superior. El lateral se queda con la navegación, el acento y la cuenta. En escritorio, la cuenta solo está en el lateral.
- Sin nombre de perfil, el avatar muestra el icono de usuario en lugar de «·».
- Grafo de ataque: los nombres largos van en dos líneas con el nombre completo accesible, y el grafo es un grupo de nodos enfocables (antes, una imagen con controles dentro).
- La demo desplaza sus fechas al día actual para no envejecer: siempre hay tickets vencidos, a punto de vencer y en plazo.
- Las cifras no se parten (`94,4 %` con espacio duro).

### Corregido
- Paneles y ventanas: Escape cierra aunque el foco aún no haya entrado (antes, el panel de detalle solo cerraba con el foco dentro), y el foco ya no salta fuera del diálogo cuando la vista se vuelve a pintar (por ejemplo, al cambiar el estado de un hallazgo desde el detalle).
- **La ayuda mostraba una fórmula inexistente** («Criticidad × 0,35 + CVSS × 0,30 + Explotabilidad × 0,20 + Ruta × 0,15») y prometía un «porcentaje proyectado de reducción de riesgo» que no existe. Ahora la pestaña «Cálculo de riesgo» se genera con las constantes del motor (30 · 25 · 20 · 10 · 15, bonificación de validación, factor de no explotable, bandas y SLA), y el e2e comprueba que coincide.
- Diálogos accesibles: ayuda, búsqueda, perfil, ventanas y paneles con `role="dialog"`, nombre, Escape y devolución del foco. Pestañas de la ayuda con `tablist` y flechas. Menú de cuenta con foco inicial, flechas y Escape. Selector de acento con Escape.
- Los selectores de fichero de las ingestas (`display: none`) eran inalcanzables con el teclado.
- Las zonas desplazables (paneles, listas de resultados) se pueden recorrer con el teclado.
- Etiquetas de navegación correctas («Secciones») en el lateral y en la barra inferior.

## [0.2.0] - 2026-10-08

Fase 0 de la hoja de ruta: higiene del repositorio.

### Añadido
- `ROADMAP.md`: hoja de ruta por fases hasta la 1.0.0, con criterios de aceptación e integración con el ecosistema.
- Prueba de coherencia del repositorio (`frontend/src/repo.test.ts`). Falla si la versión no coincide entre `package.json`, la API, el README y este fichero, si las cifras de pruebas del README no son las reales, o si el README carga imágenes de servicios de terceros.
- Cabecera y pie del README en SVG locales, generados con `node scripts/readme-header.mjs` a partir de iconos Lucide.
- `SECURITY.md`, `CONTRIBUTING.md` y este registro de cambios.
- Dependabot semanal para npm, pip y GitHub Actions.

### Cambiado
- Fuente única de versión: `package.json` se inyecta en la interfaz (`__APP_VERSION__`) y el informe muestra la versión de la aplicación junto a la del motor.
- CI: acciones fijadas por SHA, permisos mínimos por trabajo y comprobación de que `ctem-nexus.html` coincide con la compilación y de que el árbol queda limpio.
- Pages: el permiso de escritura queda limitado al trabajo de despliegue, que solo se ejecuta tras pasar las pruebas.

### Seguridad
- La ingesta de Nmap (navegador y API) rechaza XML con entidades o DTD interna/externa (XXE, «billion laughs»). Se sigue aceptando el `<!DOCTYPE nmaprun>` que emite Nmap.
- La API limita a 20 MB los ficheros subidos y ya no devuelve el texto de las excepciones internas.
- La importación de BloodHound descarta las claves de prototipo (`__proto__`, `constructor`, `prototype`), igual que la de proyectos.
- `npm run capturas` encuentra el Chromium indicado en `PLAYWRIGHT_BROWSERS_PATH`.

### Eliminado
- `frontend/tsconfig.tsbuildinfo` del repositorio: cada compilación lo modificaba.
- La dependencia del README de un servicio externo para la cabecera.

## [0.1.0] - 2026-10-08

Primera versión publicada: las cinco fases CTEM, el motor TypeScript con su espejo en Python, la ingesta de Nmap XML y BloodHound, el grafo de ataque con puntos de estrangulamiento, el informe ejecutivo y los tickets, en un único HTML sin servidor.
