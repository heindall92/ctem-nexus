/* Descargas locales (Blob + enlace temporal): no sale nada del equipo. */

/** Texto como Blob. Los CSV llevan BOM para que Excel reconozca las tildes. */
export const comoBlob = (content: string, mime = 'text/plain;charset=utf-8'): Blob => new Blob([(mime.startsWith('text/csv') ? '\uFEFF' : '') + content], { type: mime });

/** Descarga sin apuntarla en el registro: solo para plantillas y ficheros de ejemplo. Lo demás, lib/exportar.ts. */
export function download(filename: string, content: string, mime?: string): void {
  downloadBlob(filename, comoBlob(content, mime));
}

export function readFile(file: File, maxBytes = 10 * 1024 * 1024): Promise<string> {
  if (file.size > maxBytes) return Promise.reject(new Error(`El archivo supera ${Math.round(maxBytes / 1048576)} MB.`));
  return file.text();
}

export const stamp = () => new Date().toISOString().slice(0, 10);

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
