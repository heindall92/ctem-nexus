"""`python -m app`: arranca la API en 127.0.0.1 y escribe la dirección con la que abrir la herramienta."""
from __future__ import annotations

import argparse

import uvicorn

from .main import TOKEN, app


def main() -> None:
    p = argparse.ArgumentParser(prog="python -m app", description="API local de CTEM-Nexus")
    p.add_argument("--puerto", type=int, default=8000)
    a = p.parse_args()
    print(
        "\n  CTEM-Nexus · API local\n\n"
        f"  Abre esta dirección (ya lleva el token):\n    http://127.0.0.1:{a.puerto}/#token={TOKEN}\n\n"
        f"  O pega el token en Ajustes y datos → Motor de cálculo:\n    {TOKEN}\n\n"
        "  El token cambia en cada arranque. No lo compartas.\n",
        flush=True,
    )
    # Sin opción para escuchar en otra interfaz: la API no está pensada para la red. Una sola réplica, sin cabeceras de proxy.
    uvicorn.run(app, host="127.0.0.1", port=a.puerto, access_log=False, server_header=False, proxy_headers=False)


if __name__ == "__main__":
    main()
