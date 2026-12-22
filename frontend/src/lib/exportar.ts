/* Todo lo que sale de la herramienta pasa por aquí: se descarga y se apunta su SHA-256 en el proyecto, para poder
 * demostrar después que un fichero es el que se generó. */
import { cifradoDisponible, derivar, type Llave } from '../engine/cripto';
import { sha256 } from '../engine/integridad';
import type { Project } from '../engine/io';
import { conLlaveActual, useStore } from '../store/store';
import { comoBlob, downloadBlob, stamp } from './download';
import { sellarEnSegundoPlano } from './segundo-plano';
import { proyectoComoBlob, proyectoPorSellar } from './serializar';

export { proyectoComoBlob, UMBRAL_EXPORTAR } from './serializar';

async function apuntar(fichero: string, datos: BufferSource & { byteLength: number }): Promise<void> {
  if (!cifradoDisponible()) return;   // sin WebCrypto (http que no es localhost) no hay huella que apuntar
  useStore.getState().registrarExportacion({ at: new Date().toISOString(), fichero, sha256: await sha256(datos), bytes: datos.byteLength });
}

/** Descarga un informe, unos tickets o un fichero para otra herramienta. La descarga es inmediata; la huella, después. */
export function exportar(fichero: string, contenido: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = comoBlob(contenido, mime);
  downloadBlob(fichero, blob);
  void blob.arrayBuffer().then((b) => apuntar(fichero, b));
}

/** Descarga un proyecto firmado (y cifrado, con `llave`). La firma va en segundo plano: no pasa por la página. */
async function descargar(p: Project, fichero: string, llave: Llave | null = null): Promise<void> {
  const mime = llave ? 'application/octet-stream' : 'application/json';
  // Sin WebCrypto (http que no es localhost) no hay firma ni huella que apuntar.
  if (!cifradoDisponible()) { downloadBlob(fichero, await proyectoComoBlob(p)); return; }
  const { datos, sha256: huella } = await sellarEnSegundoPlano(await proyectoPorSellar(p), llave);
  downloadBlob(fichero, new Blob([datos], { type: mime }));
  useStore.getState().registrarExportacion({ at: new Date().toISOString(), fichero, sha256: huella, bytes: datos.byteLength });
}

/** La copia seudonimizada: siempre legible y con un nombre que no dice de quién es. */
export const exportarCopia = (p: Project): Promise<void> => descargar(p, `ctem-nexus-copia-${stamp()}.json`);

/** Cómo se exporta el proyecto: con la llave en uso, con una frase para este fichero, o legible. */
export type ModoExportar = { tipo: 'llave' } | { tipo: 'frase'; frase: string } | { tipo: 'claro' };

export async function exportarProyecto(p: Project, modo?: ModoExportar): Promise<string> {
  const m = modo ?? (useStore.getState().seguridad.cifrado ? { tipo: 'llave' as const } : { tipo: 'claro' as const });
  const fichero = `ctem-nexus-${stamp()}.${m.tipo === 'claro' ? 'json' : 'ctem'}`;
  if (m.tipo === 'claro') await descargar(p, fichero);
  else if (m.tipo === 'llave') await conLlaveActual((k) => descargar(p, fichero, k));
  else await descargar(p, fichero, await derivar(m.frase));
  return fichero;
}
