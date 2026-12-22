/* Integridad de lo que sale (sin DOM): cada proyecto en JSON lleva su propia huella SHA-256 al final, y cada
 * exportación se apunta en un registro que se puede bajar en el formato de `sha256sum -c`.
 *
 * La huella del proyecto se calcula sobre el fichero entero con la propia huella a ceros, así que se comprueba sin
 * reordenar ni normalizar nada. Detecta ficheros dañados o editados; no a quien, además, recalcule la huella: para
 * eso está la exportación cifrada, que va autenticada (AES-GCM). */

export const CEROS = '0'.repeat(64);
const COLA = /"integridad"\s*:\s*\{\s*"alg"\s*:\s*"SHA-256"\s*,\s*"huella"\s*:\s*"([0-9a-f]{64})"\s*\}\s*\}\s*$/;
/** Bytes del final donde está la huella (sobra para la sangría). */
const TRAMO = 400;

export type EstadoHuella = 'sin-huella' | 'correcta' | 'alterada';

export const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (datos: BufferSource): Promise<string> => hex(await crypto.subtle.digest('SHA-256', datos));

/** Posición de la huella dentro del fichero (en bytes), o null si no termina en una. */
function buscar(bytes: Uint8Array): { en: number; huella: string } | null {
  const desde = Math.max(0, bytes.length - TRAMO);
  // latin1: un carácter por byte, así la posición en el texto es la posición en el fichero.
  const cola = new TextDecoder('latin1').decode(bytes.subarray(desde));
  const m = COLA.exec(cola);
  return m ? { en: desde + m.index + m[0].indexOf(m[1]), huella: m[1] } : null;
}

/** Rellena la huella de un proyecto escrito con ceros en su sitio. Modifica y devuelve los mismos bytes. */
export async function sellar(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const h = buscar(bytes);
  if (!h || h.huella !== CEROS) throw new Error('El proyecto no tiene hueco para la huella.');
  bytes.set(new TextEncoder().encode(await sha256(bytes)), h.en);
  return bytes;
}

export async function comprobarHuella(original: Uint8Array): Promise<EstadoHuella> {
  const h = buscar(original);
  if (!h) {
    // Con la marca pero sin su forma exacta, alguien ha tocado el final del fichero.
    const cola = new TextDecoder('latin1').decode(original.subarray(Math.max(0, original.length - TRAMO)));
    return /"integridad"\s*:\s*\{\s*"alg"/.test(cola) ? 'alterada' : 'sin-huella';
  }
  const copia = new Uint8Array(original);
  copia.fill(0x30, h.en, h.en + 64);
  return (await sha256(copia)) === h.huella ? 'correcta' : 'alterada';
}

/* ───────── Registro de exportaciones ───────── */

export interface Exportacion { at: string; fichero: string; sha256: string; bytes: number }
export const MAX_EXPORTACIONES = 100;

export function parseExportacion(r: Record<string, unknown>): Exportacion | null {
  const at = typeof r.at === 'string' ? r.at : '';
  const fichero = typeof r.fichero === 'string' ? r.fichero.replace(/[\u0000-\u001f\u007f/\\]/g, '').trim().slice(0, 160) : '';
  const sha = typeof r.sha256 === 'string' ? r.sha256 : '';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(at) || !fichero || !/^[0-9a-f]{64}$/.test(sha)) return null;
  return { at, fichero, sha256: sha, bytes: Number.isFinite(r.bytes) ? Math.max(0, Math.round(r.bytes as number)) : 0 };
}

/** Manifiesto en el formato de `sha256sum -c`. Si un nombre se repite, vale la última exportación. */
export function manifiesto(xs: Exportacion[]): string {
  const vistos = new Set<string>();
  return xs.filter((x) => !vistos.has(x.fichero) && vistos.add(x.fichero)).map((x) => `${x.sha256}  ${x.fichero}\n`).join('');
}
