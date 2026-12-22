/* Todo lo que sale de la herramienta pasa por aquí: se descarga y se apunta su SHA-256 en el proyecto, para poder
 * demostrar después que un fichero es el que se generó. */
import { cifradoDisponible, cifrar, derivar } from '../engine/cripto';
import { sha256 } from '../engine/integridad';
import type { Project } from '../engine/io';
import { cifrarConLlaveActual, useStore } from '../store/store';
import { comoBlob, downloadBlob, stamp } from './download';
import { proyectoComoBlob, proyectoSellado } from './serializar';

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

/** La copia seudonimizada: siempre legible y con un nombre que no dice de quién es. */
export async function exportarCopia(p: Project): Promise<void> {
  const datos = cifradoDisponible() ? await proyectoSellado(p) : new Uint8Array(await (await proyectoComoBlob(p)).arrayBuffer());
  const fichero = `ctem-nexus-copia-${stamp()}.json`;
  downloadBlob(fichero, new Blob([datos], { type: 'application/json' }));
  await apuntar(fichero, datos);
}

/** Cómo se exporta el proyecto: con la llave en uso, con una frase para este fichero, o legible. */
export type ModoExportar = { tipo: 'llave' } | { tipo: 'frase'; frase: string } | { tipo: 'claro' };

export async function exportarProyecto(p: Project, modo?: ModoExportar): Promise<string> {
  const m = modo ?? (useStore.getState().seguridad.cifrado ? { tipo: 'llave' as const } : { tipo: 'claro' as const });
  let datos: Uint8Array<ArrayBuffer> = cifradoDisponible() ? await proyectoSellado(p) : new Uint8Array(await (await proyectoComoBlob(p)).arrayBuffer());
  let fichero = `ctem-nexus-${stamp()}.json`, mime = 'application/json';
  if (m.tipo !== 'claro') {
    datos = m.tipo === 'llave' ? await cifrarConLlaveActual(datos) : await cifrar(await derivar(m.frase), datos);
    fichero = `ctem-nexus-${stamp()}.ctem`; mime = 'application/octet-stream';
  }
  downloadBlob(fichero, new Blob([datos], { type: mime }));
  await apuntar(fichero, datos);
  return fichero;
}
