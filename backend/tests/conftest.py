import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

GOLDEN = Path(__file__).resolve().parents[2] / "shared" / "golden-demo.json"


@pytest.fixture(scope="session")
def golden() -> dict:
    return json.loads(GOLDEN.read_text(encoding="utf-8"))


def cliente(app, token: str | None = None, **kw) -> TestClient:
    """Cliente como el de verdad: desde este equipo, con Host local y con el token que genera la aplicación."""
    from app.main import TOKEN
    return TestClient(app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 50000), headers={"Authorization": f"Bearer {TOKEN if token is None else token}"}, **kw)
