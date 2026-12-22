"""Puerta de la API: solo este equipo, solo con token y con límites de tamaño y de ritmo.

Escuchar en 127.0.0.1 no basta: cualquier web abierta en el navegador puede mandar peticiones a ese puerto, y con
«DNS rebinding» incluso leer las respuestas. Por eso cada petición necesita el token que se genera al arrancar, y se
rechaza la que no venga de este equipo o traiga un `Host` que no sea el local.
"""
from __future__ import annotations

import json
import os
import secrets
import time
from collections import deque

MAX_CUERPO = 64 * 1024 * 1024
MAX_POR_MINUTO = 300
LOCALES = {"127.0.0.1", "localhost", "::1"}
#: La página se sirve sin token: es la misma para todos y no lleva datos.
SIN_TOKEN = {("GET", "/"), ("HEAD", "/")}


def nuevo_token() -> str:
    """El de `CTEM_API_TOKEN` si se ha fijado (mínimo 24 caracteres), o uno aleatorio de 256 bits."""
    fijado = os.getenv("CTEM_API_TOKEN", "").strip()
    if fijado and (len(fijado) < 24 or not fijado.isascii()):
        raise RuntimeError("CTEM_API_TOKEN debe tener al menos 24 caracteres ASCII.")
    return fijado or secrets.token_urlsafe(32)


def _anfitrion(host: str) -> str:
    """`Host` sin puerto, también para IPv6 entre corchetes."""
    if host.startswith("["):
        return host[1:].split("]", 1)[0]
    return host.rsplit(":", 1)[0] if ":" in host else host


class CuerpoExcesivo(Exception):
    pass


class Proteccion:
    """Middleware ASGI. Comprueba origen, Host, ritmo, token y tamaño, por ese orden, antes de leer el cuerpo."""

    def __init__(self, app, token: str, max_cuerpo: int = MAX_CUERPO, max_por_minuto: int = MAX_POR_MINUTO, reloj=time.monotonic):
        self.app, self.token, self.max_cuerpo, self.max_por_minuto, self.reloj = app, token.encode(), max_cuerpo, max_por_minuto, reloj
        self.recientes: deque[float] = deque()

    def _espera(self) -> int:
        """Segundos que faltan para admitir otra petición (0 si ya se puede)."""
        ahora = self.reloj()
        while self.recientes and ahora - self.recientes[0] >= 60:
            self.recientes.popleft()
        if len(self.recientes) >= self.max_por_minuto:
            return max(1, int(60 - (ahora - self.recientes[0])) + 1)
        self.recientes.append(ahora)
        return 0

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":
            return await self.app(scope, receive, send)
        if scope["type"] != "http":   # la API no usa WebSockets
            return await send({"type": "websocket.close", "code": 1008})
        cab = {k.decode("latin1").lower(): v.decode("latin1") for k, v in scope["headers"]}
        cliente = (scope.get("client") or ("",))[0]
        if cliente not in LOCALES:
            return await self._negar(send, 403, "La API solo atiende a este equipo.")
        if _anfitrion(cab.get("host", "")).lower() not in LOCALES:
            return await self._negar(send, 421, "Host no admitido: usa http://127.0.0.1.")
        if (scope["method"], scope["path"]) not in SIN_TOKEN:
            # El ritmo se cuenta también para los tokens malos: probar a ciegas sale igual de lento.
            espera = self._espera()
            if espera:
                return await self._negar(send, 429, "Demasiadas peticiones: espera un momento.", [(b"retry-after", str(espera).encode())])
            esquema, _, dado = cab.get("authorization", "").partition(" ")
            if esquema.lower() != "bearer" or not secrets.compare_digest(dado.strip().encode("latin1"), self.token):
                return await self._negar(send, 401, "Falta el token de la API o no es correcto. Lo escribe «python -m app» al arrancar.", [(b"www-authenticate", b"Bearer")])
        largo = cab.get("content-length", "")
        if largo and (not largo.isdigit() or int(largo) > self.max_cuerpo):
            return await self._negar(send, 413, self._texto_tamano())

        leido, excedido, empezada, cortada = 0, False, False, False

        async def recibir():
            # Un cuerpo por trozos (chunked) no anuncia su tamaño: se cuenta según llega.
            nonlocal leido, excedido
            m = await receive()
            leido += len(m.get("body", b""))
            if leido > self.max_cuerpo:
                excedido = True
                raise CuerpoExcesivo
            return m

        async def enviar(m):
            nonlocal empezada, cortada
            if excedido and not empezada:
                # FastAPI convierte el corte en un «400» genérico: se dice el motivo de verdad.
                if not cortada:
                    cortada = True
                    await self._negar(send, 413, self._texto_tamano())
                return
            empezada = True
            await send(m)

        try:
            await self.app(scope, recibir, enviar)
        except CuerpoExcesivo:
            if not empezada and not cortada:
                await self._negar(send, 413, self._texto_tamano())

    def _texto_tamano(self) -> str:
        return f"La petición supera el máximo de {self.max_cuerpo // (1024 * 1024)} MB."

    @staticmethod
    async def _negar(send, estado: int, detalle: str, extra: list | None = None):
        cuerpo = json.dumps({"detail": detalle}, ensure_ascii=False).encode()
        await send({"type": "http.response.start", "status": estado, "headers": [(b"content-type", b"application/json; charset=utf-8"), (b"content-length", str(len(cuerpo)).encode()), *(extra or [])]})
        await send({"type": "http.response.body", "body": cuerpo})
