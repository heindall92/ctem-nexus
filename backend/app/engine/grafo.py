"""Cálculo exacto sobre el grafo de ataque (traducción línea a línea de frontend/src/engine/grafo.ts y segmentos.ts).

Mismas constantes, mismo orden y mismos resultados: lo comprueba shared/golden-grafo.json (backend/tests/test_parity.py).

- Dominadores y corte mínimo son exactos siempre.
- El número de rutas simples es exacto mientras los ciclos se puedan recorrer enteros (PRESUPUESTO_CICLOS). Contarlas
  todas con ciclos grandes es #P-completo (Valiant, 1979): entonces se cuentan las más cortas y countMode lo dice.
"""
from __future__ import annotations

import heapq
import math
import re
from typing import Any

INTERNET_ID = "internet"
MAX_PATHS = 2000
MAX_PASOS_RUTAS = 40_000
PRESUPUESTO_CICLOS = 200_000
MAX_CONTABLE = 9007199254740991
COSTE_ESCALA = 1_000_000

Json = dict[str, Any]
INF = float("inf")


# ───────────────────────── Grafo relevante ─────────────────────────

class Grafo:
    """Grafo con índices enteros: solo lo que está entre el origen y algún objetivo."""

    def __init__(self, nodes: list[Json], edges: list[Json]) -> None:
        pos = {n["id"]: i for i, n in enumerate(nodes)}
        total = len(nodes)
        sale: list[list[int]] = [[] for _ in range(total)]
        entra: list[list[int]] = [[] for _ in range(total)]
        for e in edges:
            sale[pos[e["from"]]].append(pos[e["to"]])
            entra[pos[e["to"]]].append(pos[e["from"]])

        def alcanza(raices: list[int], vecinos: list[list[int]]) -> list[bool]:
            visto = [False] * total
            cola = list(raices)
            for r in raices:
                visto[r] = True
            for x in cola:
                for v in vecinos[x]:
                    if not visto[v]:
                        visto[v] = True
                        cola.append(v)
            return visto

        s = pos[INTERNET_ID]
        adelante = alcanza([s], sale)
        atras = alcanza([i for i, n in enumerate(nodes) if n["crown"] and adelante[i]], entra)
        orden = [i for i in range(total) if i == s or (adelante[i] and atras[i])]
        orden.sort(key=lambda i: (i != s, nodes[i]["id"]))
        nuevo = {viejo: i for i, viejo in enumerate(orden)}
        aristas = [(nuevo[pos[e["from"]]], nuevo[pos[e["to"]]], e) for e in edges if pos[e["from"]] in nuevo and pos[e["to"]] in nuevo]
        aristas.sort(key=lambda x: (x[0], x[1]))
        self.ids: list[str] = [nodes[i]["id"] for i in orden]
        self.origen = 0
        self.objetivo: list[bool] = [nodes[i]["crown"] for i in orden]
        self.sale: list[list[int]] = [[] for _ in orden]
        self.desde = [x[0] for x in aristas]
        self.hasta = [x[1] for x in aristas]
        self.aristas: list[Json] = [x[2] for x in aristas]
        for k, x in enumerate(aristas):
            self.sale[x[0]].append(k)


# ───────────────────────── Rutas más probables ─────────────────────────

def coste_de(p: float) -> int:
    """Coste entero de una probabilidad: sumar costes es multiplicar probabilidades, sin errores de coma flotante."""
    return math.floor(-math.log(p) * COSTE_ESCALA + 0.5)


def r4(x: float) -> float:
    """Redondeo a cuatro decimales, mitad hacia arriba (igual en TS)."""
    return math.floor(x * 10000 + 0.5) / 10000


def _coste_hasta_objetivo(g: Grafo, coste: list[int]) -> list[float]:
    n = len(g.ids)
    entra: list[list[int]] = [[] for _ in range(n)]
    for k, b in enumerate(g.hasta):
        entra[b].append(k)
    d: list[float] = [INF] * n
    m: list[tuple[float, int]] = []
    for i, o in enumerate(g.objetivo):
        if o:
            d[i] = 0
            heapq.heappush(m, (0, i))
    while m:
        c, v = heapq.heappop(m)
        if c > d[v]:
            continue
        for k in entra[v]:
            u = g.desde[k]
            if c + coste[k] < d[u]:
                d[u] = c + coste[k]
                heapq.heappush(m, (d[u], u))
    return d


def rutas_mas_probables(g: Grafo, maximo: int = MAX_PATHS, pasos_max: int = MAX_PASOS_RUTAS) -> tuple[list[Json], bool]:
    """Rutas simples del origen a los objetivos, de la más probable a la menos (A* con cota exacta)."""
    coste = [coste_de(e["probability"]) for e in g.aristas]
    hasta = _coste_hasta_objetivo(g, coste)
    seguir = [min((coste[k] + hasta[g.hasta[k]] for k in ks), default=INF) for ks in g.sale]
    nodo, padre, largo, llevo = [g.origen], [-1], [0], [0]
    m: list[tuple[float, int, int, int]] = []
    if seguir[g.origen] < INF:
        heapq.heappush(m, (seguir[g.origen], 1, 0, 0))
    encontradas: list[tuple[int, list[int]]] = []
    pasos = 0
    while m and len(encontradas) < maximo and pasos < pasos_max:
        _, tipo, _, ident = heapq.heappop(m)
        p = ident >> 1
        camino: list[int] = []
        x = p
        while x >= 0:
            camino.append(nodo[x])
            x = padre[x]
        if tipo == 0:
            encontradas.append((llevo[p], camino[::-1]))
            continue
        pasos += 1
        for k in g.sale[nodo[p]]:
            v = g.hasta[k]
            if v in camino:
                continue
            q = len(nodo)
            nodo.append(v)
            padre.append(p)
            largo.append(largo[p] + 1)
            llevo.append(llevo[p] + coste[k])
            if g.objetivo[v]:
                heapq.heappush(m, (llevo[q], 0, -largo[q], q * 2))
            if seguir[v] < INF:
                heapq.heappush(m, (llevo[q] + seguir[v], 1, -largo[q], q * 2 + 1))
    completa = not m
    encontradas.sort(key=lambda r: (r[0], len(r[1]), r[1]))
    prob = {e["id"]: e["probability"] for e in g.aristas}
    paths: list[Json] = []
    for _, nodos in encontradas:
        ids = [g.ids[i] for i in nodos]
        pr = 1.0
        for a, b in zip(ids, ids[1:]):
            pr *= prob[f"{a}->{b}"]
        paths.append({"nodes": ids, "target": ids[-1], "length": len(ids) - 1, "probability": r4(pr)})
    return paths, completa


# ───────────────────────── Número de rutas ─────────────────────────

class Conteo:
    def __init__(self, modo: str, total: int, por_nodo: list[int], por_arista: list[int], por_objetivo: list[int]) -> None:
        self.modo, self.total, self.por_nodo, self.por_arista, self.por_objetivo = modo, total, por_nodo, por_arista, por_objetivo


def componentes(n: int, sale: list[list[int]], hasta: list[int]) -> list[list[int]]:
    """Componentes fuertemente conexas (Tarjan sin recursión), en orden topológico."""
    indice, bajo, en_pila = [-1] * n, [0] * n, [False] * n
    pila: list[int] = []
    out: list[list[int]] = []
    t = 0
    for raiz in range(n):
        if indice[raiz] != -1:
            continue
        trabajo = [[raiz, 0]]
        while trabajo:
            top = trabajo[-1]
            v = top[0]
            if top[1] == 0:
                indice[v] = bajo[v] = t
                t += 1
                pila.append(v)
                en_pila[v] = True
            baja = False
            while top[1] < len(sale[v]):
                w = hasta[sale[v][top[1]]]
                top[1] += 1
                if indice[w] == -1:
                    trabajo.append([w, 0])
                    baja = True
                    break
                if en_pila[w]:
                    bajo[v] = min(bajo[v], indice[w])
            if baja:
                continue
            trabajo.pop()
            if trabajo:
                u = trabajo[-1][0]
                bajo[u] = min(bajo[u], bajo[v])
            if bajo[v] == indice[v]:
                c: list[int] = []
                while True:
                    w = pila.pop()
                    en_pila[w] = False
                    c.append(w)
                    if w == v:
                        break
                out.append(sorted(c))
    out.reverse()
    return out


def _ciclos_abarcables(g: Grafo, comps: list[list[int]], presupuesto: int) -> bool:
    pasos = 0
    comp = [0] * len(g.ids)
    for i, c in enumerate(comps):
        for v in c:
            comp[v] = i
    en = [False] * len(g.ids)

    def baja(v: int) -> bool:
        nonlocal pasos
        en[v] = True
        for k in g.sale[v]:
            w = g.hasta[k]
            if comp[w] != comp[v] or en[w]:
                continue
            pasos += 1
            if pasos > presupuesto or not baja(w):
                en[v] = False
                return False
        en[v] = False
        return True

    for c in comps:
        if len(c) < 2:
            continue
        # Desde cada nodo se llega a todos los demás: menos pasos que estos no puede haber (y la recursión es corta).
        if len(c) * (len(c) - 1) > presupuesto:
            return False
        for u in c:
            if not baja(u):
                return False
    return True


def contar_rutas(g: Grafo, presupuesto: int = PRESUPUESTO_CICLOS) -> Conteo:
    """Todas las rutas simples del origen a los objetivos: programación dinámica sobre el grafo condensado."""
    n = len(g.ids)
    comps = componentes(n, g.sale, g.hasta)
    usa = [True] * len(g.aristas)
    modo = "todas"
    if not _ciclos_abarcables(g, comps, presupuesto):
        modo = "mas_cortas"
        d = [-1] * n
        cola = [g.origen]
        d[g.origen] = 0
        for x in cola:
            for k in g.sale[x]:
                if d[g.hasta[k]] == -1:
                    d[g.hasta[k]] = d[x] + 1
                    cola.append(g.hasta[k])
        usa = [d[g.hasta[k]] == d[g.desde[k]] + 1 for k in range(len(g.aristas))]
        comps = [[v] for v in cola]
    comp = [0] * n
    for i, c in enumerate(comps):
        for v in c:
            comp[v] = i
    dentro = [usa[k] and comp[g.desde[k]] == comp[g.hasta[k]] for k in range(len(g.aristas))]
    entra, llega, resto, sigue, por_nodo = [0] * n, [0] * n, [0] * n, [0] * n, [0] * n
    por_arista = [0] * len(g.aristas)
    en = [False] * n
    entra[g.origen] = 1

    def adelante(v: int, veces: int) -> None:
        llega[v] += veces
        en[v] = True
        for k in g.sale[v]:
            if dentro[k] and not en[g.hasta[k]]:
                adelante(g.hasta[k], veces)
        en[v] = False

    def atras(v: int, veces: int) -> int:
        r = resto[v]
        en[v] = True
        for k in g.sale[v]:
            if dentro[k] and not en[g.hasta[k]]:
                x = atras(g.hasta[k], veces)
                por_arista[k] += veces * x
                r += x
        en[v] = False
        # Las rutas que terminan en v no pasan «por» v.
        por_nodo[v] += veces * (r - 1 if g.objetivo[v] else r)
        return r

    for c in comps:
        for u in c:
            if entra[u]:
                adelante(u, entra[u])
        for v in c:
            for k in g.sale[v]:
                if usa[k] and not dentro[k]:
                    entra[g.hasta[k]] += llega[v]
    for c in reversed(comps):
        for v in c:
            resto[v] = 1 if g.objetivo[v] else 0
            for k in g.sale[v]:
                if usa[k] and not dentro[k]:
                    s = sigue[g.hasta[k]]
                    resto[v] += s
                    por_arista[k] = llega[v] * s
        for u in c:
            if entra[u]:
                sigue[u] = atras(u, entra[u])
    por_nodo[g.origen] = 0
    return Conteo(modo, sigue[g.origen], por_nodo, por_arista, [x if g.objetivo[v] else 0 for v, x in enumerate(llega)])


def contar_lista(g: Grafo, paths: list[Json]) -> Conteo:
    """Las mismas cuentas a partir de la lista de todas las rutas (cuando está completa)."""
    pos = {x: i for i, x in enumerate(g.ids)}
    arista = {e["id"]: k for k, e in enumerate(g.aristas)}
    por_nodo, por_arista, por_objetivo = [0] * len(g.ids), [0] * len(g.aristas), [0] * len(g.ids)
    for p in paths:
        ns = p["nodes"]
        for x in ns[1:-1]:
            por_nodo[pos[x]] += 1
        for a, b in zip(ns, ns[1:]):
            por_arista[arista[f"{a}->{b}"]] += 1
        por_objetivo[pos[p["target"]]] += 1
    return Conteo("todas", len(paths), por_nodo, por_arista, por_objetivo)


def contable(x: int) -> int:
    """Número para el JSON: por encima de 2^53 − 1 se queda en ese tope."""
    return min(x, MAX_CONTABLE)


def proporcion(a: int, b: int) -> float:
    """Proporción a/b con cuatro decimales, calculada con enteros."""
    return 0 if b == 0 else ((a * 20000 + b) // (2 * b)) / 10000


# ───────────────────────── Dominadores ─────────────────────────

def pasos_obligados(g: Grafo) -> dict[int, list[int]]:
    """Nodos y aristas por los que pasan TODAS las rutas a cada objetivo (Cooper, Harvey y Kennedy). Exacto."""
    n, m = len(g.ids), len(g.aristas)

    def vecinos(x: int) -> list[int]:
        return [n + k for k in g.sale[x]] if x < n else [g.hasta[x - n]]

    previos: list[list[int]] = [[] for _ in range(n + m)]
    for k in range(m):
        previos[n + k].append(g.desde[k])
        previos[g.hasta[k]].append(n + k)
    num = [-1] * (n + m)
    visto = [False] * (n + m)
    post: list[int] = []
    pila: list[list[Any]] = [[g.origen, vecinos(g.origen), 0]]
    visto[g.origen] = True
    while pila:
        top = pila[-1]
        if top[2] < len(top[1]):
            y = top[1][top[2]]
            top[2] += 1
            if not visto[y]:
                visto[y] = True
                pila.append([y, vecinos(y), 0])
        else:
            num[top[0]] = len(post)
            post.append(top[0])
            pila.pop()
    idom = [-1] * (n + m)
    idom[g.origen] = g.origen
    cambia = True
    while cambia:
        cambia = False
        for i in range(len(post) - 2, -1, -1):
            x = post[i]
            nuevo = -1
            for p in previos[x]:
                if idom[p] == -1:
                    continue
                if nuevo == -1:
                    nuevo = p
                    continue
                a, b = p, nuevo
                while a != b:
                    while num[a] < num[b]:
                        a = idom[a]
                    while num[b] < num[a]:
                        b = idom[b]
                nuevo = a
            if idom[x] != nuevo:
                idom[x] = nuevo
                cambia = True
    out: dict[int, list[int]] = {}
    for t, o in enumerate(g.objetivo):
        if not o or idom[t] == -1:
            continue
        cadena: list[int] = []
        x = idom[t]
        while x != g.origen:
            cadena.append(x)
            x = idom[x]
        out[t] = cadena[::-1]
    return out


# ───────────────────────── Corte mínimo ─────────────────────────

def min_cut(edges: list[Json], targets: list[str], fixable: set[str], score: dict[str, float]) -> Json:
    """El conjunto más pequeño de hallazgos cuya corrección deja sin ruta a los objetivos. Exacto (ver grafo.ts)."""
    metas = sorted(set(targets))
    orden = sorted(edges, key=lambda e: (e["from"], e["to"]))

    def fija(e: Json) -> bool:
        return e["manual"] or not e["findingIds"] or any(f not in fixable for f in e["findingIds"])

    fijas: dict[str, list[str]] = {}
    todas: dict[str, list[str]] = {}
    for e in orden:
        todas.setdefault(e["from"], []).append(e["to"])
        if fija(e):
            fijas.setdefault(e["from"], []).append(e["to"])

    def alcanza(adj: dict[str, list[str]]) -> set[str]:
        visto = {INTERNET_ID}
        cola = [INTERNET_ID]
        for x in cola:
            for y in adj.get(x, []):
                if y not in visto:
                    visto.add(y)
                    cola.append(y)
        return visto

    por_fijas, alguna = alcanza(fijas), alcanza(todas)
    blocked = [t for t in metas if t in por_fijas]
    isolated = [t for t in metas if t in alguna and t not in por_fijas]
    if not isolated:
        return {"ids": [], "isolated": isolated, "blocked": blocked}

    nodo: dict[str, int] = {}

    def de(k: str) -> int:
        return nodo.setdefault(k, len(nodo))

    a: list[int] = []
    b: list[int] = []
    cap: list[int] = []

    def arco(u: int, v: int, c: int) -> None:
        a.extend((u, v))
        b.extend((v, u))
        cap.extend((c, 0))

    pesos: dict[str, int] = {}
    for e in orden:
        if not fija(e):
            for f in e["findingIds"]:
                pesos[f] = math.floor(score.get(f, 0) * 10 + 0.5)
    base = 1 + sum(pesos.values())
    infinito = 10 ** 15
    s, t = de(f"n:{INTERNET_ID}"), de("t:")
    hechos: dict[str, tuple[str, int, int]] = {}
    for e in orden:
        u, v = de(f"n:{e['from']}"), de(f"n:{e['to']}")
        if fija(e):
            arco(u, v, infinito)
            continue
        for f in sorted(e["findingIds"]):
            k = f"f:{f}:{e['from']}"
            if k not in hechos:
                hechos[k] = (f, u, de(k))
                arco(u, hechos[k][2], base - pesos[f])
            arco(hechos[k][2], v, infinito)
    for x in isolated:
        arco(de(f"n:{x}"), t, infinito)
    n = len(nodo)
    sale: list[list[int]] = [[] for _ in range(n)]
    for k, u in enumerate(a):
        sale[u].append(k)
    nivel = [-1] * n

    def niveles() -> bool:
        for i in range(n):
            nivel[i] = -1
        nivel[s] = 0
        cola = [s]
        for x in cola:
            for k in sale[x]:
                if cap[k] > 0 and nivel[b[k]] == -1:
                    nivel[b[k]] = nivel[x] + 1
                    cola.append(b[k])
        return nivel[t] != -1

    while niveles():
        it = [0] * n
        camino: list[int] = []
        u = s
        while True:
            if u == t:
                f_min = min(cap[k] for k in camino)
                corte = len(camino)
                for i, k in enumerate(camino):
                    cap[k] -= f_min
                    cap[k ^ 1] += f_min
                    if cap[k] == 0 and i < corte:
                        corte = i
                u = a[camino[corte]]
                del camino[corte:]
                continue
            while it[u] < len(sale[u]) and not (cap[sale[u][it[u]]] > 0 and nivel[b[sale[u][it[u]]]] == nivel[u] + 1):
                it[u] += 1
            if it[u] < len(sale[u]):
                k = sale[u][it[u]]
                camino.append(k)
                u = b[k]
                continue
            if not camino:
                break
            u = a[camino.pop()]
            it[u] += 1
    # Corte más cercano al origen: es único, así que el resultado no depende del orden de los datos.
    ids = {f for f, desde, en in hechos.values() if nivel[desde] != -1 and nivel[en] == -1}
    return {"ids": sorted(ids, key=lambda x: (-score.get(x, 0), x)), "isolated": isolated, "blocked": blocked}


def detalle_objetivos(nodes: list[Json], g: Grafo, c: Conteo) -> list[Json]:
    """Objetivos con rutas, saltos mínimos, probabilidad de la mejor ruta y pasos obligados."""
    coste = [coste_de(e["probability"]) for e in g.aristas]
    n = len(g.ids)
    d: list[float] = [INF] * n
    via = [-1] * n
    m: list[tuple[float, int]] = [(0, g.origen)]
    d[g.origen] = 0
    while m:
        x, v = heapq.heappop(m)
        if x > d[v]:
            continue
        for k in g.sale[v]:
            if x + coste[k] < d[g.hasta[k]]:
                d[g.hasta[k]] = x + coste[k]
                via[g.hasta[k]] = k
                heapq.heappush(m, (d[g.hasta[k]], g.hasta[k]))
    saltos = [-1] * n
    cola = [g.origen]
    saltos[g.origen] = 0
    for x in cola:
        for k in g.sale[x]:
            if saltos[g.hasta[k]] == -1:
                saltos[g.hasta[k]] = saltos[x] + 1
                cola.append(g.hasta[k])
    pos = {x: i for i, x in enumerate(g.ids)}
    pasos = pasos_obligados(g)
    out: list[Json] = []
    for nd in nodes:
        if not nd["crown"]:
            continue
        t = pos.get(nd["id"])
        if t is None:
            out.append({"id": nd["id"], "label": nd["label"], "paths": 0, "hops": None, "probability": 0, "mustPass": []})
            continue
        cadena: list[int] = []
        k = via[t]
        while k != -1:
            cadena.append(k)
            k = via[g.desde[k]]
        p = 1.0
        for k in reversed(cadena):
            p *= g.aristas[k]["probability"]
        out.append({
            "id": nd["id"], "label": nd["label"], "paths": contable(c.por_objetivo[t]), "hops": saltos[t], "probability": r4(p),
            "mustPass": [g.ids[y] if y < n else g.aristas[y - n]["id"] for y in pasos.get(t, [])],
        })
    out.sort(key=lambda x: (-x["probability"], -x["paths"], x["id"]))
    return out


# ───────────────────────── Segmentos de red ─────────────────────────

def bits_de_ip(ip: str) -> str | None:
    """Dirección IPv4 o IPv6 como cadena de bits; None si no es válida."""
    s = ip.strip().lower()
    if re.fullmatch(r"[0-9]{1,3}(\.[0-9]{1,3}){3}", s):
        p = [int(x) for x in s.split(".")]
        return None if any(x > 255 for x in p) else "".join(f"{x:08b}" for x in p)
    if not re.fullmatch(r"[0-9a-f:]+", s) or ":" not in s:
        return None
    partes = s.split("::")
    if len(partes) > 2:
        return None
    ini = partes[0].split(":") if partes[0] else []
    fin = partes[1].split(":") if len(partes) == 2 and partes[1] else []
    faltan = 8 - len(ini) - len(fin)
    if faltan < 1 if len(partes) == 2 else faltan != 0:
        return None
    todos = [*ini, *["0"] * max(0, faltan), *fin]
    if any(not re.fullmatch(r"[0-9a-f]{1,4}", x) for x in todos):
        return None
    return "".join(f"{int(x, 16):016b}" for x in todos)


def prefijo(cidr: str) -> str | None:
    """Prefijo de red en bits de una IP o un bloque CIDR."""
    partes = cidr.strip().split("/")
    b = bits_de_ip(partes[0])
    if b is None:
        return None
    if len(partes) == 1:
        return b
    if not re.fullmatch(r"[0-9]{1,3}", partes[1]) or int(partes[1]) > len(b):
        return None
    return b[: int(partes[1])]


def segmentos_de(assets: list[Json], network: Json) -> dict[str, str]:
    """Tabla activo → segmento (el rango más específico que contiene su dirección)."""
    segs = [(s["id"], prefijo(s["cidr"]), ":" in s["cidr"]) for s in network.get("segments") or []]
    out: dict[str, str] = {}
    for a in assets:
        ip = a.get("ip") or ""
        b = prefijo(ip)
        if b is None:
            continue
        mejor: tuple[int, str] | None = None
        for sid, bits, v6 in segs:
            if bits is None or v6 != (":" in ip) or not b.startswith(bits):
                continue
            if mejor is None or (-len(bits), sid) < mejor:
                mejor = (-len(bits), sid)
        if mejor:
            out[a["id"]] = mejor[1]
    return out
