# Modelo de amenazas · CTEM-Nexus

Un proyecto de CTEM-Nexus es una lista de equipos, sus fallos explotables y el camino más corto hasta lo que más
duele. En manos de otra persona es un plan de ataque. Este documento dice qué hace la herramienta para protegerlo, de
quién lo protege y, sobre todo, **de quién no**.

Vale para la versión 1.5.1. Si algo de aquí no se cumple, es un fallo de seguridad: cómo avisar está en
[SECURITY.md](../SECURITY.md).

## Qué se protege

| Activo | Dónde está | Por qué importa |
|---|---|---|
| El proyecto (activos, hallazgos, rutas, evidencias) | IndexedDB del navegador y ficheros exportados | Es el mapa para comprometer a la organización |
| La equivalencia de seudónimos | Dentro del proyecto | Deshace la copia para compartir |
| La frase de paso y su clave | Solo en memoria, mientras el proyecto está abierto | Abre todo lo anterior |
| El token de la API local | Memoria de la API y `sessionStorage` de la pestaña | Permite usar la API |
| El propio `ctem-nexus.html` | Release, GitHub Pages y tu disco | Si alguien lo cambia, ve todo lo que abras con él |

## De quién protege

| Quién | Qué intenta | Qué lo impide |
|---|---|---|
| Quien se lleva el equipo, el disco o el perfil del navegador | Leer el proyecto guardado | Cifrado con frase de paso (AES-256-GCM). **Hay que activarlo**: sin frase, se guarda legible |
| Quien se sienta en tu equipo con la sesión abierta | Mirar la pantalla | «Bloquear ahora» y bloqueo tras 15 minutos sin uso. Olvida la clave y desmonta la aplicación |
| Quien intercepta o recibe por error un fichero | Abrir el `.ctem` | El mismo cifrado. Cada intento de frase cuesta 600.000 iteraciones de PBKDF2 |
| Quien recibe tu petición de ayuda | Saber de quién es la red | Copia para compartir, con nombres, IP, dominios y responsables cambiados |
| Quien retoca un proyecto exportado | Que importes datos falsos sin notarlo | Huella SHA-256 dentro del fichero, comprobada al importar. En un `.ctem`, además, autenticación: no se abre |
| Quien prepara un informe de escáner malicioso | Ejecutar código, leer ficheros o colgar la página | Importadores sin entidades ni DTD, sin claves de prototipo, con límites, en un Worker y probados con entradas generadas. CSP sin código en línea |
| Una web abierta en otra pestaña | Usar la API local a tus espaldas | Token en cada petición, comprobación de `Host` (DNS rebinding), CORS cerrado y sin `Origin: null` |
| Otra máquina de la red | Conectarse a la API | Solo escucha en `127.0.0.1`, sin opción para cambiarlo |
| Quien cambia el HTML publicado en una release | Que uses una versión con puerta trasera | Procedencia firmada por la CI y compilación reproducible |

## De quién NO protege

- **De un programa malicioso o una persona con tu sesión mientras el proyecto está abierto.** La clave y los datos están
  en la memoria del navegador. Lo mismo vale para una extensión con permiso para leer la página.
- **De una frase débil.** Se exigen 12 caracteres y algo de variedad, no se consulta ningún diccionario. PBKDF2 no
  resiste las tarjetas gráficas tan bien como Argon2, que los navegadores no traen. Usa «Generar una» (unos 122 bits)
  o cinco palabras elegidas al azar.
- **De perder la frase.** No hay recuperación ni copia de la clave. Si se pierde, se pierde lo cifrado.
- **De lo que ya se escribió antes de cifrar.** Al activar el cifrado se sustituye el contenido, pero el navegador y el
  disco pueden conservar restos de la versión anterior durante un tiempo. En un equipo que no sea de confianza, cifra
  antes de importar nada, o usa cifrado de disco.
- **De la memoria.** JavaScript no permite borrar una cadena de la memoria. Al bloquear se sueltan todas las referencias;
  cuándo se reutiliza ese espacio lo decide el navegador.
- **De los metadatos.** Se ve que hay un proyecto cifrado, cuánto ocupa y cuándo cambió. El nombre, el idioma, el tema y
  el perfil (tu nombre y tu puesto, si los rellenas) van en `localStorage`, sin cifrar.
- **De lo que exportas legible.** Informes, tickets, CSV, PDF y ficheros para otras herramientas salen en claro, porque
  otra persona o programa tiene que leerlos.
- **De quien identifique la red por su forma.** La copia para compartir es **seudónima, no anónima**: conserva los CVE,
  las fechas, las puntuaciones y el dibujo de la red. Los textos libres se retiran salvo que pidas conservarlos, y
  entonces solo se cambia lo que la herramienta conoce: léelos antes de enviar.
- **De quien pueda cambiar un fichero y su huella.** El SHA-256 no lleva clave: detecta daños y retoques, no a quien
  rehace también la huella o el manifiesto. Guarda `SHA256SUMS` aparte, o exporta en `.ctem`.
- **De la impresión.** El PDF lo escribe el navegador y no pasa por la herramienta, así que no consta en el registro de
  exportaciones.
- **De GitHub.** La versión web la sirve GitHub Pages. Si no quieres depender de ello, usa el HTML descargado y verificado.

## Cómo está hecho

### Formato `.ctem`

El mismo contenedor se usa en IndexedDB y en el fichero exportado:

```
{"format":"ctem-nexus-cifrado","version":1,"kdf":{…},"cifrado":{…}}\n<bytes cifrados>
```

| Pieza | Valor |
|---|---|
| Clave | PBKDF2-HMAC-SHA-256 de la frase (UTF-8, normalizada en NFKC), 600.000 iteraciones, sal aleatoria de 16 bytes → 256 bits |
| Cifrado | AES-256-GCM, IV aleatorio de 12 bytes en cada escritura, etiqueta de 16 bytes al final |
| Datos autenticados | La primera línea entera, con su salto de línea: cambiar la sal, las iteraciones o el IV también invalida el fichero |
| Contenido | El proyecto en JSON, igual que el que se exporta sin cifrar |

No dependes de CTEM-Nexus para abrir lo tuyo. Esto es todo lo que hace falta (`pip install cryptography`), y la CI
comprueba en cada cambio que esta receta funciona:

```python
import base64, getpass, hashlib, json, sys, unicodedata
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

cabecera, cifrado = open(sys.argv[1], "rb").read().split(b"\n", 1)
c = json.loads(cabecera)
frase = unicodedata.normalize("NFKC", getpass.getpass("Frase: ")).encode()
clave = hashlib.pbkdf2_hmac("sha256", frase, base64.b64decode(c["kdf"]["sal"]), c["kdf"]["iteraciones"], 32)
sys.stdout.buffer.write(AESGCM(clave).decrypt(base64.b64decode(c["cifrado"]["iv"]), cifrado, cabecera + b"\n"))
```

La clave se importa como no extraíble. Cambiar la frase genera sal y clave nuevas y vuelve a cifrar el proyecto; los
`.ctem` que ya exportaste siguen abriéndose con la frase antigua. Con dos pestañas abiertas, una que tenga la clave
antigua no puede pisar lo que la otra guardó con la nueva.

### Huella del proyecto

Un proyecto exportado en JSON termina en `"integridad":{"alg":"SHA-256","huella":"…"}`. La huella es el SHA-256 del
fichero entero con esos 64 caracteres puestos a cero.

### API local

`python -m app` escucha en `127.0.0.1`, genera un token de 256 bits en cada arranque y lo escribe en la dirección que
debes abrir, detrás de `#`: esa parte no viaja por la red ni queda en registros, y la página la borra al leerla.
Cada petición pasa, por este orden, por: origen local, `Host` local (421), ritmo de 300 por minuto (429), token (401) y
64 MB de cuerpo como máximo, también si llega por trozos (413). No hay Swagger ni `openapi.json`. Para fijar el token
en una automatización está `CTEM_API_TOKEN` (24 caracteres como mínimo).

Cualquier programa que ya corra con tu usuario puede leer el token de la terminal o de la memoria: el token protege de
las webs y de otras máquinas, no de tu propia sesión.

### Entregas verificables

Desde la 1.4.0, cada release lleva el HTML, su SHA-256, un inventario de dependencias en CycloneDX
(`ctem-nexus.cdx.json`) y dos atestaciones firmadas por la CI con Sigstore: de dónde salió el fichero y qué contiene.

```bash
gh attestation verify ctem-nexus.html -R heindall92/ctem-nexus
gh attestation verify ctem-nexus.html -R heindall92/ctem-nexus --predicate-type https://cyclonedx.org/bom
```

La compilación es reproducible: `npm ci && npm run build` da, byte a byte, el `ctem-nexus.html` de la raíz. La CI lo
comprueba en cada cambio, así que también puedes verificarlo sin fiarte de GitHub.

## Qué lo comprueba

| Afirmación | Prueba |
|---|---|
| Cifrado, no queda ni un nombre, IP ni responsable en IndexedDB, en `localStorage` ni en el `.ctem` | `tests/proteccion_app.py` |
| El `.ctem` se abre con código ajeno y un solo bit cambiado lo invalida | `tests/proteccion_app.py` |
| Bloqueo manual y por inactividad | `tests/proteccion_app.py` |
| `sha256sum -c` acepta lo exportado y detecta lo retocado | `tests/proteccion_app.py` |
| La copia para compartir no lleva un solo dato real | `tests/proteccion_app.py` y `seudonimos.test.ts` |
| La API rechaza sin token, con otro `Host`, demasiado rápido o demasiado grande | `backend/tests/test_proteccion.py` |
| Ningún importador falla sin control ante ficheros rotos o con tipos inesperados | `propiedades.test.ts` |
| La web y el HTML no piden nada a terceros y cumplen su CSP | `tests/e2e_app.py` y `tests/proteccion_app.py` |

Las pruebas de navegador corren en Chromium. Firefox y Safari traen las mismas funciones (WebCrypto e IndexedDB), pero
aquí no se han probado.
