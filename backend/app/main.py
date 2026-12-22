"""CTEM-Nexus · API opcional. La interfaz funciona sin ella; si se activa en Ajustes, delega aquí el cálculo.

Se arranca con `python -m app`. Toda petición necesita el token (véase proteccion.py)."""
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from . import __version__
from .engine import ENGINE_VERSION
from .models import Health
from .proteccion import Proteccion, nuevo_token
from .routers import discovery, mobilization, prioritization, scoping, validation

app = FastAPI(
    title="CTEM-Nexus API",
    version=__version__,
    description="Gestión continua de la exposición a amenazas (CTEM): alcance, descubrimiento, priorización, validación y movilización.",
    # Swagger carga su código de un CDN: aquí no se pide nada a terceros. Los puntos de entrada están en docs/ARCHITECTURE.md.
    docs_url=None, redoc_url=None, openapi_url=None,
)

TOKEN = nuevo_token()
app.add_middleware(Proteccion, token=TOKEN)

# CORS (por fuera, para que también lleven sus cabeceras los rechazos): solo el desarrollo local, Vite en :5173 y la
# vista previa en :4173. `null` no está: lo envían los ficheros locales, pero también cualquier marco aislado de cualquier
# web. Quien usa el HTML suelto lo abre desde la propia API, en http://127.0.0.1:8000/.
_default_origins = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CTEM_CORS_ORIGINS", _default_origins).split(",") if o.strip()],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
    allow_credentials=False,
)


_PAGINA = Path(__file__).resolve().parents[2] / "ctem-nexus.html"


@app.api_route("/", methods=["GET", "HEAD"], include_in_schema=False)
def pagina() -> FileResponse:
    """La interfaz, servida por la propia API: mismo origen, sin CORS y sin depender de una web."""
    if not _PAGINA.is_file():
        raise HTTPException(status_code=404, detail="No se encuentra ctem-nexus.html junto a la carpeta backend.")
    return FileResponse(_PAGINA, media_type="text/html; charset=utf-8", headers={
        "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": "frame-ancestors 'none'",
    })


@app.get("/health", response_model=Health, tags=["Estado"])
def health() -> Health:
    return Health(version=__version__, engine=ENGINE_VERSION)


for module in (scoping, discovery, prioritization, validation, mobilization):
    app.include_router(module.router)

# Alias de compatibilidad directa
app.post("/api/discovery/nmap/upload", tags=["2 · Descubrimiento"], include_in_schema=False)(discovery.upload_nmap_scan)
