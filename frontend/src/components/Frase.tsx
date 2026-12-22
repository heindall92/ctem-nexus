/* Campos y diálogo de la frase de paso: cifrar, cambiar, quitar y exportar un fichero cifrado. */
import { AlertCircle, Copy, Eye, EyeOff, KeyRound } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { defectoFrase, generarFrase, MIN_FRASE } from '../engine/cripto';
import { useL } from '../i18n';
import { useStore } from '../store/store';
import { Modal } from './Shell';

export function CampoFrase({ label, value, onChange, nueva = false, error, foco = false, visible, onVisible, children }: {
  label: string; value: string; onChange: (v: string) => void; nueva?: boolean; error?: string | null; foco?: boolean; visible: boolean; onVisible: (v: boolean) => void; children?: ReactNode;
}) {
  const L = useL();
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="label font-medium text-ink-2">{label}</label>
      <div className="relative">
        <input
          id={id} className="field pr-11" type={visible ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
          autoComplete={nueva ? 'new-password' : 'current-password'} autoCapitalize="off" autoCorrect="off" spellCheck={false}
          aria-invalid={!!error} aria-describedby={error ? `${id}-e` : undefined} {...(foco ? { 'data-foco': '' } : {})}
        />
        <button type="button" onClick={() => onVisible(!visible)} aria-pressed={visible} aria-label={L('Mostrar la frase', 'Show passphrase')} title={L('Mostrar la frase', 'Show passphrase')}
          className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink">
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {error ? <p id={`${id}-e`} role="alert" className="flex items-center gap-1.5 text-xs text-critica"><AlertCircle className="size-3.5 shrink-0" />{error}</p> : children}
    </div>
  );
}

export type ModoFrase = 'activar' | 'cambiar' | 'quitar' | 'exportar';

/** `onAceptar` recibe la frase actual y la nueva; si rechaza, el motivo se enseña junto al campo. */
export function DialogoFrase({ modo, onCerrar, onAceptar }: { modo: ModoFrase | null; onCerrar: () => void; onAceptar: (actual: string, nueva: string) => Promise<void> }) {
  const L = useL();
  const TITULO: Record<ModoFrase, [string, string]> = {
    activar: [L('Cifrar este proyecto', 'Encrypt this project'), L('Lo guardado en este navegador solo se abrirá con tu frase.', 'What this browser stores will only open with your passphrase.')],
    cambiar: [L('Cambiar la frase de paso', 'Change the passphrase'), L('El proyecto se vuelve a cifrar entero con la nueva.', 'The whole project is encrypted again with the new one.')],
    quitar: [L('Quitar el cifrado', 'Remove encryption'), L('El proyecto volverá a guardarse legible en este navegador.', 'The project will be stored readable in this browser again.')],
    exportar: [L('Exportar cifrado', 'Encrypted export'), L('Un fichero .ctem que solo se abre con la frase que elijas aquí.', 'A .ctem file that only opens with the passphrase you choose here.')],
  };
  return (
    <Modal open={modo !== null} onClose={onCerrar} title={modo ? TITULO[modo][0] : ''} subtitle={modo ? TITULO[modo][1] : ''} maxWidth={520}>
      {modo && <Formulario key={modo} modo={modo} onCerrar={onCerrar} onAceptar={onAceptar} />}
    </Modal>
  );
}

function Formulario({ modo, onCerrar, onAceptar }: { modo: ModoFrase; onCerrar: () => void; onAceptar: (actual: string, nueva: string) => Promise<void> }) {
  const L = useL();
  const lang = useStore((s) => s.lang);
  const notify = useStore((s) => s.notify);
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [visible, setVisible] = useState(false);
  const [entiendo, setEntiendo] = useState(false);
  const [intentado, setIntentado] = useState(false);
  const [errorActual, setErrorActual] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const pideActual = modo === 'cambiar' || modo === 'quitar', pideNueva = modo !== 'quitar';
  const defecto = pideNueva ? defectoFrase(nueva) : null;
  const errNueva = !intentado || !defecto ? null : defecto === 'corta' ? L(`Al menos ${MIN_FRASE} caracteres: cuatro o cinco palabras sin relación funcionan bien.`, `At least ${MIN_FRASE} characters: four or five unrelated words work well.`) : L('Demasiado repetitiva: usa caracteres más variados.', 'Too repetitive: use more varied characters.');
  const errRep = intentado && pideNueva && !defecto && nueva !== repetida ? L('Las dos frases no coinciden.', 'The two passphrases do not match.') : null;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setIntentado(true); setErrorActual(null); setError(null);
    if (pideNueva && (defecto || nueva !== repetida || !entiendo)) return;
    if (pideActual && !actual) { setErrorActual(L('Escribe la frase actual.', 'Enter the current passphrase.')); return; }
    setOcupado(true);
    try { await onAceptar(actual, nueva); onCerrar(); } catch (x) {
      if ((x as Error).name === 'ErrorFrase') setErrorActual(L('Esa no es la frase actual.', 'That is not the current passphrase.'));
      else setError(x instanceof Error ? x.message : String(x));
      setOcupado(false);
    }
  };
  const generar = () => { const f = generarFrase(); setNueva(f); setRepetida(f); setVisible(true); };
  const ACCION = { activar: L('Cifrar el proyecto', 'Encrypt the project'), cambiar: L('Cambiar la frase', 'Change passphrase'), quitar: L('Quitar el cifrado', 'Remove encryption'), exportar: L('Exportar cifrado', 'Export encrypted') }[modo];

  return (
    <form className="flex flex-col gap-4 text-sm" onSubmit={(e) => void enviar(e)} noValidate>
      {/* Los gestores de contraseñas necesitan un nombre de usuario para guardar la frase con sentido. */}
      <input type="text" autoComplete="username" value="CTEM-Nexus" readOnly hidden />
      {pideActual && <CampoFrase label={L('Frase actual', 'Current passphrase')} value={actual} onChange={setActual} error={errorActual} visible={visible} onVisible={setVisible} foco />}
      {pideNueva && <>
        <CampoFrase label={modo === 'cambiar' ? L('Frase nueva', 'New passphrase') : L('Frase de paso', 'Passphrase')} value={nueva} onChange={setNueva} nueva error={errNueva} visible={visible} onVisible={setVisible} foco={!pideActual}>
          <p className="text-xs text-ink-3">{L(`${MIN_FRASE} caracteres como mínimo. Lo que la hace fuerte es la longitud, no los símbolos.`, `${MIN_FRASE} characters at least. Length is what makes it strong, not symbols.`)}</p>
        </CampoFrase>
        <CampoFrase label={L('Repite la frase', 'Repeat the passphrase')} value={repetida} onChange={setRepetida} nueva error={errRep} visible={visible} onVisible={setVisible} />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-sm" onClick={generar}><KeyRound />{L('Generar una', 'Generate one')}</button>
          {nueva && !defecto && nueva === repetida && <button type="button" className="btn btn-sm" onClick={() => { void navigator.clipboard?.writeText(nueva).then(() => notify(L('Frase copiada. Pégala en tu gestor de contraseñas.', 'Passphrase copied. Paste it into your password manager.')), () => setVisible(true)); }}><Copy />{L('Copiar', 'Copy')}</button>}
        </div>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-ground px-3.5 py-3 text-[0.8125rem] leading-relaxed shadow-[inset_0_0_0_1px_var(--color-hairline)]">
          <input type="checkbox" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} className="mt-1 accent-[var(--color-accent)]" aria-invalid={intentado && !entiendo} />
          <span>{L('Entiendo que nadie puede recuperar esta frase. Si la pierdo, pierdo el contenido.', 'I understand nobody can recover this passphrase. If I lose it, I lose the contents.')}
            {intentado && !entiendo && <span role="alert" className="block text-xs text-critica">{L('Márcalo para continuar.', 'Tick this to continue.')}</span>}
          </span>
        </label>
      </>}
      {error && <p role="alert" className="flex items-start gap-2 text-[0.8125rem] text-critica"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</p>}
      <div className="flex flex-wrap justify-end gap-2" lang={lang}>
        <button type="button" className="btn btn-ghost" onClick={onCerrar}>{L('Cancelar', 'Cancel')}</button>
        <button type="submit" className="btn btn-primary" disabled={ocupado}>{ocupado ? L('Un momento…', 'One moment…') : ACCION}</button>
      </div>
    </form>
  );
}
