/* Importar un proyecto, legible (.json) o cifrado (.ctem). Si va cifrado, pide su frase; si su huella no cuadra, lo dice. */
import { FileJson, LockOpen } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { cifradoDisponible, descifrar, leerCabecera } from '../engine/cripto';
import { comprobarHuella } from '../engine/integridad';
import type { Project } from '../engine/io';
import { useL } from '../i18n';
import { plural } from '../lib/format';
import { esCancelacion, leerProyectoEnSegundoPlano } from '../lib/segundo-plano';
import { useStore } from '../store/store';
import { CampoFrase } from './Frase';
import { ProgresoTarea, useTarea } from './ProgresoTarea';
import { Modal } from './Shell';
import { ZonaSoltar } from './ZonaSoltar';

export function ImportarProyecto() {
  const L = useL();
  const { replaceProject, notify, activarCifrado } = useStore.getState();
  const yaCifrado = useStore((s) => s.seguridad.cifrado);
  const puedeCifrar = useStore((s) => s.guardado.almacen === 'indexeddb');
  const tarea = useTarea();
  const [cifrado, setCifrado] = useState<File | null>(null);
  const [frase, setFrase] = useState('');
  const [visible, setVisible] = useState(false);
  const [cifrarAqui, setCifrarAqui] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState(false);

  /** Lee, valida y abre. Devuelve true si ha quedado abierto. */
  const abrir = async (blob: Blob): Promise<boolean> => {
    const opciones = tarea.empezar();
    try {
      // En un Worker: un proyecto de 50.000 hallazgos (unos 50 MB) se valida sin congelar la página.
      const p: Project | null = await leerProyectoEnSegundoPlano(blob, opciones);
      const huella = p && cifradoDisponible() ? await comprobarHuella(new Uint8Array(await blob.arrayBuffer())) : 'sin-huella';
      tarea.terminar();
      if (!p) { notify(L('El archivo no es un proyecto de CTEM-Nexus válido.', 'The file is not a valid CTEM-Nexus project.'), 'error'); return false; }
      replaceProject(p);
      if (huella === 'alterada') notify(L(`«${p.name}» se ha importado, pero el fichero se modificó después de exportarlo: su huella no corresponde. Revísalo antes de fiarte.`, `“${p.name}” was imported, but the file was modified after being exported: its fingerprint does not match. Review it before trusting it.`), 'error');
      else notify(L(`Proyecto «${p.name}» importado: ${plural(p.assets.length, 'activo', 'activos')}, ${plural(p.findings.length, 'hallazgo', 'hallazgos')}.`, `Project “${p.name}” imported: ${plural(p.assets.length, 'asset', 'assets')}, ${plural(p.findings.length, 'finding', 'findings')}.`));
      return true;
    } catch (err) {
      if (esCancelacion(err)) return false;
      tarea.terminar();
      notify(err instanceof Error ? err.message : L('No se pudo leer el archivo.', 'The file could not be read.'), 'error');
      return false;
    }
  };

  const elegir = async (f: File) => {
    const inicio = new Uint8Array(await f.slice(0, 1024).arrayBuffer());
    if (leerCabecera(inicio)) { setFrase(''); setError(null); setCifrarAqui(true); setCifrado(f); } else await abrir(f);
  };

  const conFrase = async (e: FormEvent) => {
    e.preventDefault();
    if (!cifrado || !frase) return;
    setAbriendo(true); setError(null);
    try {
      const { claro } = await descifrar(frase, new Uint8Array(await cifrado.arrayBuffer()));
      setCifrado(null);
      if (await abrir(new Blob([claro])) && !yaCifrado && cifrarAqui && puedeCifrar) {
        await activarCifrado(frase).catch((x) => notify(L(`Importado, pero no se ha podido cifrar aquí: ${(x as Error).message}.`, `Imported, but it could not be encrypted here: ${(x as Error).message}.`), 'error'));
      }
    } catch (x) {
      setError((x as Error).name === 'ErrorFrase' ? L('No se abre: la frase no es esa, o el fichero está dañado o modificado.', 'It does not open: wrong passphrase, or the file is damaged or modified.') : (x as Error).message);
    }
    setAbriendo(false);
  };

  return (
    <>
      <ZonaSoltar
        compacta icono={<FileJson />} accept=".json,application/json,.ctem" ocupado={tarea.estado !== null} onFichero={(f) => void elegir(f)}
        titulo={L('Importar un proyecto', 'Import a project')} detalle={L('Suelta aquí un .json o un .ctem cifrado. Sustituye al proyecto actual.', 'Drop a .json or an encrypted .ctem here. It replaces the current project.')}
        boton={L('Elegir proyecto', 'Choose project')} etiqueta={L('Proyecto de CTEM-Nexus', 'CTEM-Nexus project')}
      />
      {tarea.estado && <ProgresoTarea estado={tarea.estado} onCancelar={tarea.cancelar} que={L('el proyecto', 'the project')} />}
      <Modal open={cifrado !== null} onClose={() => setCifrado(null)} title={L('Abrir un proyecto cifrado', 'Open an encrypted project')} subtitle={cifrado?.name} maxWidth={460}>
        <form className="flex flex-col gap-4 text-sm" onSubmit={(e) => void conFrase(e)}>
          <CampoFrase label={L('Frase del fichero', 'File passphrase')} value={frase} onChange={(v) => { setFrase(v); setError(null); }} error={error} visible={visible} onVisible={setVisible} foco />
          {!yaCifrado && puedeCifrar && (
            <label className="flex cursor-pointer items-start gap-2.5 text-[0.8125rem]">
              <input type="checkbox" checked={cifrarAqui} onChange={(e) => setCifrarAqui(e.target.checked)} className="mt-0.5 accent-[var(--color-accent)]" />
              <span>{L('Cifrar también lo que se guarde en este navegador, con la misma frase', 'Also encrypt what this browser stores, with the same passphrase')}</span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setCifrado(null)}>{L('Cancelar', 'Cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={!frase || abriendo}><LockOpen />{abriendo ? L('Descifrando…', 'Decrypting…') : L('Abrir', 'Open')}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
