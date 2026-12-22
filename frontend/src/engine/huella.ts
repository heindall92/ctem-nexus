/* Identificadores estables para lo que se importa: el mismo objeto recibe el mismo id en cada fichero. Sin DOM. */

/** FNV-1a de 32 bits en hexadecimal: identificadores estables entre importaciones. */
export function huella(s: string): string {
  let h = 0x811c9dc5;
  for (const c of new TextEncoder().encode(s)) h = Math.imul(h ^ c, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}
