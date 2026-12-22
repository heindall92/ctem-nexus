/* Alcanzabilidad de red: en qué segmento está cada activo y qué segmentos se ven entre sí. Sin DOM.
 * backend/app/engine/grafo.py tiene la misma lógica. */
import type { Network } from './types';

/** Dirección IPv4 o IPv6 como cadena de bits; null si no es válida. */
export function bitsDeIp(ip: string): string | null {
  const s = ip.trim().toLowerCase();
  const bits = (n: number, ancho: number) => n.toString(2).padStart(ancho, '0');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) {
    const p = s.split('.').map(Number);
    return p.some((x) => x > 255) ? null : p.map((x) => bits(x, 8)).join('');
  }
  if (!/^[0-9a-f:]+$/.test(s) || !s.includes(':')) return null;
  const partes = s.split('::');
  if (partes.length > 2) return null;
  const grupo = (t: string) => (t === '' ? [] : t.split(':'));
  const ini = grupo(partes[0]), fin = partes.length === 2 ? grupo(partes[1]) : [];
  const faltan = 8 - ini.length - fin.length;
  if (partes.length === 2 ? faltan < 1 : faltan !== 0) return null;
  const todos = [...ini, ...new Array<string>(Math.max(0, faltan)).fill('0'), ...fin];
  if (todos.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return todos.map((g) => bits(parseInt(g, 16), 16)).join('');
}

/** Prefijo de red en bits de una IP o un bloque CIDR. */
export function prefijo(cidr: string): string | null {
  const [ip, len] = cidr.trim().split('/');
  const b = bitsDeIp(ip ?? '');
  if (b === null) return null;
  if (len === undefined) return b;
  if (!/^\d{1,3}$/.test(len) || Number(len) > b.length) return null;
  return b.slice(0, Number(len));
}

/** Segmento de una dirección: el rango más específico que la contiene (null si ninguno). */
export function segmentoDe(ip: string, segments: ReadonlyArray<{ id: string; bits: string | null; v6: boolean }>): string | null {
  const b = prefijo(ip);
  if (b === null) return null;
  const v6 = ip.includes(':');
  let mejor: { id: string; n: number } | null = null;
  for (const s of segments) {
    if (s.bits === null || s.v6 !== v6 || !b.startsWith(s.bits)) continue;
    if (!mejor || s.bits.length > mejor.n || (s.bits.length === mejor.n && s.id < mejor.id)) mejor = { id: s.id, n: s.bits.length };
  }
  return mejor ? mejor.id : null;
}

/** Tabla activo → segmento de una red. */
export function segmentosDe(assets: ReadonlyArray<{ id: string; ip: string }>, network: Pick<Network, 'segments'>): Map<string, string> {
  const segs = network.segments.map((s) => ({ id: s.id, bits: prefijo(s.cidr), v6: s.cidr.includes(':') }));
  const out = new Map<string, string>();
  for (const a of assets) { const s = segmentoDe(a.ip, segs); if (s !== null) out.set(a.id, s); }
  return out;
}
