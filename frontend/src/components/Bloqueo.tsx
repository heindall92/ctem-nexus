/* Pantalla de bloqueo (sustituye a la aplicación entera: con el proyecto cifrado no queda ninguna vista montada) y
 * bloqueo automático por inactividad. */
import { LockKeyhole, LockOpen } from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useL } from '../i18n';
import { BLOQUEO_MIN, useStore } from '../store/store';
import { CampoFrase } from './Frase';
import { LangSwitch, Logo, ThemeSwitch } from './Shell';
import { SPRING } from './ui';

export function PantallaBloqueo() {
  const L = useL();
  const desbloquear = useStore((s) => s.desbloquear);
  const reset = useStore((s) => s.reset);
  const cargando = useStore((s) => s.guardado.estado === 'cargando');
  const [frase, setFrase] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [olvidada, setOlvidada] = useState(false);
  const caja = useRef<HTMLFormElement>(null);
  const enfocar = () => requestAnimationFrame(() => caja.current?.querySelector<HTMLInputElement>('[data-foco]')?.focus());
  useEffect(() => { document.title = L('Proyecto bloqueado · CTEM-Nexus', 'Project locked · CTEM-Nexus'); }, [L]);
  useEffect(() => { enfocar(); }, []);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!frase || ocupado || cargando) return;
    setOcupado(true); setError(null);
    try { await desbloquear(frase); } catch (x) {
      setOcupado(false);
      setError((x as Error).name === 'ErrorFrase' ? L('La frase no abre este proyecto. Revisa mayúsculas y espacios.', 'That passphrase does not open this project. Check capitals and spaces.') : (x instanceof Error ? x.message : String(x)));
      enfocar();
    }
  };
  return (
    <MotionConfig reducedMotion="user">
      <main className="flex min-h-dvh flex-col bg-ground px-4 py-4 text-ink" data-testid="bloqueo">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2.5 text-sm font-bold tracking-tight"><Logo />CTEM-Nexus</span>
          <span className="flex items-center gap-2"><LangSwitch /><ThemeSwitch /></span>
        </div>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} className="m-auto w-full max-w-[400px] py-8">
          <span className="grid size-12 place-items-center rounded-2xl bg-surface-2 text-accent"><LockKeyhole className="size-6" aria-hidden="true" /></span>
          <h1 className="page-title mt-5">{L('Proyecto bloqueado', 'Project locked')}</h1>
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2">{L('Está cifrado en este navegador. Escribe tu frase de paso para abrirlo.', 'It is encrypted in this browser. Enter your passphrase to open it.')}</p>
          <form ref={caja} className="mt-6 flex flex-col gap-4" onSubmit={(e) => void enviar(e)}>
            <input type="text" autoComplete="username" value="CTEM-Nexus" readOnly hidden />
            <CampoFrase label={L('Frase de paso', 'Passphrase')} value={frase} onChange={(v) => { setFrase(v); setError(null); }} error={error} visible={visible} onVisible={setVisible} foco />
            <button type="submit" className="btn btn-primary justify-center" disabled={!frase || ocupado || cargando}><LockOpen />{ocupado ? L('Descifrando…', 'Decrypting…') : L('Desbloquear', 'Unlock')}</button>
          </form>
          <div className="mt-6 border-t border-hairline pt-4 text-[0.8125rem] text-ink-3">
            {!olvidada
              ? <button type="button" className="btn btn-ghost btn-sm -ml-3" onClick={() => setOlvidada(true)}>{L('He olvidado la frase', 'I forgot the passphrase')}</button>
              : <div role="group" aria-label={L('He olvidado la frase', 'I forgot the passphrase')}>
                  <p className="leading-relaxed">{L('No hay forma de recuperarla, tampoco para quien hace la herramienta. Si tienes un fichero exportado, borra lo de este navegador e impórtalo.', 'There is no way to recover it, not even for whoever makes this tool. If you have an exported file, delete what this browser holds and import it.')}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" className="btn btn-sm btn-danger" onClick={reset}>{L('Borrar el proyecto y empezar', 'Delete the project and start over')}</button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setOlvidada(false); enfocar(); }}>{L('Cancelar', 'Cancel')}</button>
                  </div>
                </div>}
          </div>
        </motion.div>
      </main>
    </MotionConfig>
  );
}

/** Bloquea tras N minutos sin tocar nada. Cuenta con la hora, no con temporizadores: vale también si el equipo se suspende. */
export function BloqueoAutomatico() {
  const L = useL();
  const cifrado = useStore((s) => s.seguridad.cifrado);
  const min = useStore((s) => s.settings.bloqueoMin ?? BLOQUEO_MIN);
  const textoAviso = L('Sin actividad: el proyecto se bloqueará en un minuto.', 'No activity: the project will lock in one minute.');
  const aviso = useRef(textoAviso);
  aviso.current = textoAviso;
  useEffect(() => {
    if (!cifrado || !(min > 0)) return;
    const tope = min * 60_000;
    let ultima = Date.now(), avisado = false;
    const vivo = () => { if (Date.now() - ultima < tope) { ultima = Date.now(); avisado = false; } };
    const mirar = () => {
      const quieto = Date.now() - ultima;
      if (quieto >= tope) { ultima = Date.now(); void useStore.getState().bloquear(); }
      else if (!avisado && quieto >= tope - 60_000 && tope > 60_000) { avisado = true; useStore.getState().notify(aviso.current, 'info'); }
    };
    const eventos = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
    for (const e of eventos) window.addEventListener(e, vivo, { passive: true });
    document.addEventListener('visibilitychange', mirar);
    const id = setInterval(mirar, 5000);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', mirar); for (const e of eventos) window.removeEventListener(e, vivo); };
  }, [cifrado, min]);
  return null;
}
