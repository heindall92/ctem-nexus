/* Cifrado del proyecto (sin DOM ni dependencias: solo WebCrypto, igual en el navegador y en Node).
 *
 * Un único contenedor sirve para lo que se guarda en IndexedDB y para el fichero .ctem que se exporta:
 *
 *   {"format":"ctem-nexus-cifrado","version":1,"kdf":{…},"cifrado":{…}}\n<texto cifrado en binario>
 *
 * - La clave sale de la frase de paso con PBKDF2-HMAC-SHA-256 (600.000 iteraciones, el mínimo que recomienda OWASP) y
 *   una sal aleatoria de 16 bytes. No es extraíble: ni el propio código de la página puede leerla.
 * - AES-256-GCM con un IV aleatorio de 12 bytes por escritura. La cabecera entera va como datos autenticados: si
 *   alguien cambia la sal, las iteraciones o un solo byte del contenido, no se descifra.
 * - No hay puerta trasera: sin la frase, el contenido no se recupera. El formato está en docs/THREAT-MODEL.md, para
 *   poder descifrarlo con cualquier otra herramienta. */

export const FORMATO_CIFRADO = 'ctem-nexus-cifrado';
export const ITERACIONES = 600_000;
/** Tope al leer: una cabecera manipulada no puede dejar la pestaña derivando claves durante horas. */
const MAX_ITERACIONES = 10_000_000;
const MAX_CABECERA = 1024;
const NL = 0x0a;

export interface CabeceraCifrada {
  format: typeof FORMATO_CIFRADO;
  version: 1;
  kdf: { nombre: 'PBKDF2'; hash: 'SHA-256'; iteraciones: number; sal: string };
  cifrado: { nombre: 'AES-GCM'; iv: string };
}

/** Clave lista para usar. `sal` identifica de qué frase salió (la comparten todas las escrituras con esa clave). */
export interface Llave { clave: CryptoKey; sal: string; iteraciones: number }

/** La frase no abre el contenido, o el contenido está dañado: AES-GCM no distingue una cosa de la otra. */
export class ErrorFrase extends Error {
  constructor() { super('La frase de paso no es correcta o el contenido está dañado.'); this.name = 'ErrorFrase'; }
}

/** WebCrypto solo existe en contextos seguros (https, localhost o fichero local). */
export function cifradoDisponible(): boolean {
  return typeof globalThis.crypto?.subtle?.encrypt === 'function';
}

export function aBase64(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
}
export function deBase64(s: string): Uint8Array<ArrayBuffer> {
  const t = atob(s);
  const out = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i);
  return out;
}

/** La misma frase escrita con teclados distintos (ñ, tildes) da los mismos bytes. */
const normalizar = (frase: string) => new TextEncoder().encode(frase.normalize('NFKC'));

export async function derivar(frase: string, sal: string = aBase64(crypto.getRandomValues(new Uint8Array(16))), iteraciones = ITERACIONES): Promise<Llave> {
  const material = await crypto.subtle.importKey('raw', normalizar(frase), 'PBKDF2', false, ['deriveKey']);
  const clave = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: deBase64(sal), iterations: iteraciones },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
  return { clave, sal, iteraciones };
}

export async function cifrar(llave: Llave, claro: BufferSource): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cabecera: CabeceraCifrada = {
    format: FORMATO_CIFRADO, version: 1,
    kdf: { nombre: 'PBKDF2', hash: 'SHA-256', iteraciones: llave.iteraciones, sal: llave.sal },
    cifrado: { nombre: 'AES-GCM', iv: aBase64(iv) },
  };
  const cab = new TextEncoder().encode(`${JSON.stringify(cabecera)}\n`);
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: cab }, llave.clave, claro);
  const out = new Uint8Array(cab.length + datos.byteLength);
  out.set(cab);
  out.set(new Uint8Array(datos), cab.length);
  return out;
}

/** Lee y valida la cabecera. Null si no es un contenedor cifrado de CTEM-Nexus (o está mal formado). */
export function leerCabecera(bytes: Uint8Array): { cabecera: CabeceraCifrada; fin: number } | null {
  const corte = bytes.subarray(0, MAX_CABECERA).indexOf(NL);
  if (corte < 0) return null;
  try {
    const c = JSON.parse(new TextDecoder().decode(bytes.subarray(0, corte))) as CabeceraCifrada;
    if (c?.format !== FORMATO_CIFRADO || c.version !== 1) return null;
    if (c.kdf?.nombre !== 'PBKDF2' || c.kdf.hash !== 'SHA-256' || c.cifrado?.nombre !== 'AES-GCM') return null;
    if (!Number.isInteger(c.kdf.iteraciones) || c.kdf.iteraciones < 1 || c.kdf.iteraciones > MAX_ITERACIONES) return null;
    if (deBase64(c.kdf.sal).length !== 16 || deBase64(c.cifrado.iv).length !== 12) return null;
    return { cabecera: c, fin: corte + 1 };
  } catch { return null; }
}

/** Descifra con una llave ya derivada. Lanza ErrorFrase si no corresponde o si se ha tocado un solo byte. */
export async function descifrarCon(llave: Llave, bytes: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  const c = leerCabecera(bytes);
  if (!c) throw new Error('No es un proyecto cifrado de CTEM-Nexus.');
  try {
    return await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: deBase64(c.cabecera.cifrado.iv), additionalData: bytes.subarray(0, c.fin) },
      llave.clave, bytes.subarray(c.fin),
    );
  } catch { throw new ErrorFrase(); }
}

/** Descifra con la frase de paso y devuelve también la llave, para seguir guardando sin volver a pedirla. */
export async function descifrar(frase: string, bytes: Uint8Array<ArrayBuffer>): Promise<{ claro: ArrayBuffer; llave: Llave }> {
  const c = leerCabecera(bytes);
  if (!c) throw new Error('No es un proyecto cifrado de CTEM-Nexus.');
  const llave = await derivar(frase, c.cabecera.kdf.sal, c.cabecera.kdf.iteraciones);
  return { claro: await descifrarCon(llave, bytes), llave };
}

/* ───────── Frase de paso ───────── */

export const MIN_FRASE = 12;
export type DefectoFrase = 'corta' | 'repetitiva' | null;
/** Mínimo exigible sin un diccionario: 12 caracteres y al menos 6 distintos. Lo que decide de verdad es la longitud. */
export function defectoFrase(frase: string): DefectoFrase {
  const c = [...frase.normalize('NFKC').trim()];
  if (c.length < MIN_FRASE) return 'corta';
  return new Set(c.map((x) => x.toLowerCase())).size < 6 ? 'repetitiva' : null;
}

/** Sin 0/O, 1/I/L ni U: se dicta y se copia a mano sin errores. 30 símbolos, 5 grupos de 5 → unos 122 bits. */
const ALFABETO = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export function generarFrase(): string {
  const out: string[] = [];
  while (out.length < 25) {
    // Se descartan los bytes ≥ 240 para que todos los símbolos salgan con la misma probabilidad.
    for (const b of crypto.getRandomValues(new Uint8Array(40))) if (b < 240 && out.length < 25) out.push(ALFABETO[b % 30]);
  }
  return [0, 5, 10, 15, 20].map((i) => out.slice(i, i + 5).join('')).join('-');
}
