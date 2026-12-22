# Política de seguridad

## Versiones con soporte

Solo la última versión publicada en `main` (y en https://heindall92.github.io/ctem-nexus/) recibe correcciones.

## Cómo informar de una vulnerabilidad

No abras un *issue* público. Escribe a **yoandyramirezdelgado@gmail.com** con el asunto `CTEM-Nexus · seguridad` e incluye:

- la versión (pie de «Acerca de» o `package.json`) y el navegador;
- los pasos para reproducirla y, si se trata de un fichero importado, una muestra **sin datos reales**;
- el impacto que estimas.

Recibirás acuse en un plazo de 7 días. Una vez publicada la corrección, la vulnerabilidad se explica en el [CHANGELOG](CHANGELOG.md), con crédito si lo deseas.

## Modelo de amenazas

Qué protege la herramienta, de quién y de quién no está explicado, con el formato de cifrado y las pruebas que lo respaldan, en **[docs/THREAT-MODEL.md](docs/THREAT-MODEL.md)**. En resumen, trata como **hostil** todo lo que importa: XML de escáneres, JSON de BloodHound, CSV y proyectos.

- **XML** sin DTD ni entidades externas, con límites de tamaño. En el backend, el análisis se hace con `defusedxml` (desde la 1.4.0; antes era una búsqueda en el texto que un fichero en UTF-16 esquivaba).
- **JSON** analizado con un *reviver* que descarta `__proto__`, `constructor` y `prototype`. Después se validan y recortan todos los campos.
- **CSV exportado** con neutralización de fórmulas: las celdas que empiezan por `=`, `+`, `-`, `@`, tabulador o retorno de carro se prefijan con un apóstrofo.
- **HTML autocontenido** con CSP `default-src 'none'`: scripts y estilos solo por hash SHA-256 y `connect-src` limitado a `localhost` para la API opcional. No hay peticiones a terceros ni telemetría.
- **Cifrado opcional** (1.4.0) del proyecto guardado y exportado, con AES-256-GCM y una frase de paso. Sin frase, se guarda legible.
- **API local opcional** solo en `127.0.0.1` y con un token que cambia en cada arranque.
- **Entregas verificables**: `gh attestation verify ctem-nexus.html -R heindall92/ctem-nexus`.
- **Datos locales**: el proyecto vive en el IndexedDB de tu navegador (desde la 1.3.0; los ajustes, en `localStorage`). «Borrar todo» en Ajustes lo elimina. Si no se puede guardar, la aplicación lo dice con un aviso fijo y ofrece exportar el proyecto: nunca falla en silencio.

**Fuera de alcance:** CTEM-Nexus no ejecuta escáneres ni se conecta a tus sistemas. Los ficheros que importas los has generado tú con tus herramientas y bajo tu autorización.
