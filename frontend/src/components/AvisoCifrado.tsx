/* Recomendación de cifrar en cuanto hay datos propios (no de ejemplo). Se puede descartar y no vuelve. */
import { LockKeyhole, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { cifradoDisponible } from '../engine/cripto';
import { useL } from '../i18n';
import { useStore } from '../store/store';
import { DialogoFrase } from './Frase';
import { SPRING } from './ui';

export function AvisoCifrado() {
  const L = useL();
  const mostrar = useStore((s) => !s.project.demo && s.project.assets.length > 0 && !s.seguridad.cifrado && !s.settings.avisoCifrado && s.guardado.almacen === 'indexeddb' && s.guardado.estado !== 'error');
  const setSettings = useStore((s) => s.setSettings);
  const activar = useStore((s) => s.activarCifrado);
  const notify = useStore((s) => s.notify);
  const [abierto, setAbierto] = useState(false);
  if ((!mostrar && !abierto) || !cifradoDisponible()) return null;
  return (
    <div className="no-print mx-auto mt-2 max-w-[1240px] px-2 sm:px-4">
      <motion.div data-testid="aviso-cifrado" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface px-4 py-2.5 text-xs sm:rounded-full">
        <p className="flex min-w-0 flex-1 basis-64 items-center gap-2.5 leading-normal text-ink-2">
          <LockKeyhole className="size-4 shrink-0 text-accent" aria-hidden="true" />
          <span><strong className="font-semibold text-ink">{L('Este proyecto se guarda sin cifrar.', 'This project is stored unencrypted.')}</strong> {L('Quien use este equipo con tu sesión puede leer el mapa de tu exposición.', 'Anyone using this computer under your account can read your exposure map.')}</span>
        </p>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setAbierto(true)}>{L('Cifrar con una frase', 'Encrypt with a passphrase')}</button>
          <button type="button" className="grid size-7 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label={L('No volver a mostrar', 'Do not show again')} title={L('No volver a mostrar', 'Do not show again')} onClick={() => setSettings({ avisoCifrado: true })}><X className="size-3.5" /></button>
        </div>
      </motion.div>
      <DialogoFrase modo={abierto ? 'activar' : null} onCerrar={() => setAbierto(false)} onAceptar={async (_, f) => { await activar(f); notify(L('Proyecto cifrado. Se bloqueará tras 15 minutos sin uso; lo cambias en Ajustes.', 'Project encrypted. It will lock after 15 idle minutes; change it in Settings.')); }} />
    </div>
  );
}
