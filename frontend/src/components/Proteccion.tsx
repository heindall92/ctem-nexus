/* Ajustes → Protección (cifrado y bloqueo) e Integridad (huellas de lo exportado). */
import { BadgeCheck, FileCheck2, FileDown, KeyRound, Lock, LockKeyhole, LockOpen, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { cifradoDisponible, leerCabecera } from '../engine/cripto';
import { comprobarHuella, manifiesto, sha256 } from '../engine/integridad';
import { useL } from '../i18n';
import { download, stamp } from '../lib/download';
import { BLOQUEO_MIN, useStore } from '../store/store';
import { DialogoFrase, type ModoFrase } from './Frase';
import { SectionTitle } from './ui';
import { ZonaSoltar } from './ZonaSoltar';

export function Proteccion() {
  const L = useL();
  const { cifrado } = useStore((s) => s.seguridad);
  const almacen = useStore((s) => s.guardado.almacen);
  const min = useStore((s) => s.settings.bloqueoMin ?? BLOQUEO_MIN);
  const { setSettings, activarCifrado, cambiarFrase, desactivarCifrado, bloquear, notify } = useStore.getState();
  const [modo, setModo] = useState<ModoFrase | null>(null);
  const puede = cifradoDisponible() && almacen === 'indexeddb';
  return (
    <section className="panel overflow-hidden" data-testid="proteccion">
      <SectionTitle title={L('Protección', 'Protection')} detail={L('Aquí dentro está el mapa de por dónde entrar en tu organización. Cífralo en cualquier equipo que no sea solo tuyo.', 'This holds the map of how to break into your organization. Encrypt it on any computer that is not yours alone.')} />
      <div className="divide-hair border-t border-hairline">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex min-w-0 flex-1 basis-72 items-start gap-3">
            <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 ${cifrado ? 'text-ok' : 'text-ink-3'}`}>{cifrado ? <LockKeyhole className="size-4.5" /> : <LockOpen className="size-4.5" />}</span>
            <div>
              <div className="font-medium">{cifrado ? L('Cifrado con tu frase de paso', 'Encrypted with your passphrase') : L('Guardado sin cifrar', 'Stored unencrypted')}</div>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-3">{cifrado
                ? L('AES-256-GCM, con la clave derivada de tu frase (PBKDF2, 600.000 iteraciones). La frase no se guarda en ningún sitio.', 'AES-256-GCM, with the key derived from your passphrase (PBKDF2, 600,000 iterations). The passphrase is not stored anywhere.')
                : puede ? L('Cualquiera con acceso a tu sesión de este equipo puede leerlo. Con una frase de paso, no.', 'Anyone with access to your account on this computer can read it. With a passphrase, they cannot.')
                  : L('Este navegador no permite cifrar aquí: abre la herramienta desde https, desde este equipo o como fichero, y fuera del modo privado.', 'This browser cannot encrypt here: open the tool over https, from this computer or as a file, and outside private mode.')}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!cifrado
              ? <button type="button" className="btn btn-primary" disabled={!puede} onClick={() => setModo('activar')}><LockKeyhole />{L('Cifrar este proyecto', 'Encrypt this project')}</button>
              : <>
                  <button type="button" className="btn btn-primary" onClick={() => void bloquear()}><Lock />{L('Bloquear ahora', 'Lock now')}</button>
                  <button type="button" className="btn" onClick={() => setModo('cambiar')}><KeyRound />{L('Cambiar la frase', 'Change passphrase')}</button>
                  <button type="button" className="btn btn-ghost" onClick={() => setModo('quitar')}>{L('Quitar el cifrado', 'Remove encryption')}</button>
                </>}
          </div>
        </div>
        {cifrado && (
          <label className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <span><span className="font-medium">{L('Bloquear si no lo uso', 'Lock when idle')}</span><span className="block text-xs text-ink-3">{L('Guarda, olvida la clave y vacía la pantalla.', 'Saves, forgets the key and clears the screen.')}</span></span>
            <select className="field w-auto" value={min} onChange={(e) => setSettings({ bloqueoMin: Number(e.target.value) })}>
              {[5, 15, 30, 60].map((n) => <option key={n} value={n}>{L(`Tras ${n} minutos`, `After ${n} minutes`)}</option>)}
              <option value={0}>{L('Nunca', 'Never')}</option>
            </select>
          </label>
        )}
      </div>
      <DialogoFrase modo={modo} onCerrar={() => setModo(null)} onAceptar={async (actual, nueva) => {
        if (modo === 'activar') { await activarCifrado(nueva); notify(L('Proyecto cifrado. A partir de ahora solo se abre con tu frase.', 'Project encrypted. From now on it only opens with your passphrase.')); }
        else if (modo === 'cambiar') { await cambiarFrase(actual, nueva); notify(L('Frase cambiada. Los ficheros .ctem anteriores siguen abriéndose con la antigua.', 'Passphrase changed. Earlier .ctem files still open with the old one.')); }
        else { await desactivarCifrado(actual); notify(L('Cifrado quitado: el proyecto se guarda legible.', 'Encryption removed: the project is stored readable.'), 'info'); }
      }} />
    </section>
  );
}

type Veredicto = { tono: 'ok' | 'mal' | 'nada'; texto: string; huella: string };

export function Integridad() {
  const L = useL();
  const lang = useStore((s) => s.lang);
  const xs = useStore((s) => s.project.exportaciones) ?? [];
  const [ver, setVer] = useState<Veredicto | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const fecha = (iso: string) => new Date(iso).toLocaleString(lang === 'en' ? 'en-GB' : 'es-ES', { dateStyle: 'medium', timeStyle: 'short' });
  const comprobar = async (f: File) => {
    setOcupado(true); setVer(null);
    try {
      const b = new Uint8Array(await f.arrayBuffer());
      const huella = await sha256(b);
      const x = xs.find((e) => e.sha256 === huella);
      const mismoNombre = xs.find((e) => e.fichero === f.name);
      const interna = await comprobarHuella(b);
      if (x) setVer({ tono: 'ok', huella, texto: L(`Es exactamente el fichero «${x.fichero}» que exportaste el ${fecha(x.at)}.`, `This is exactly the file “${x.fichero}” you exported on ${fecha(x.at)}.`) });
      else if (interna === 'alterada') setVer({ tono: 'mal', huella, texto: L('Modificado: el proyecto lleva una huella que ya no corresponde a su contenido.', 'Modified: the project carries a fingerprint that no longer matches its contents.') });
      else if (mismoNombre) setVer({ tono: 'mal', huella, texto: L(`No coincide: exportaste un «${f.name}», pero con otro contenido.`, `No match: you exported a “${f.name}”, but with different contents.`) });
      else if (interna === 'correcta') setVer({ tono: 'ok', huella, texto: L('Proyecto íntegro: su huella interna corresponde a su contenido. No consta en el registro de este navegador.', 'Intact project: its internal fingerprint matches its contents. It is not in this browser’s log.') });
      else if (leerCabecera(b)) setVer({ tono: 'nada', huella, texto: L('Proyecto cifrado que no consta en el registro. Al abrirlo con su frase se comprueba entero.', 'Encrypted project not in the log. Opening it with its passphrase verifies all of it.') });
      else setVer({ tono: 'nada', huella, texto: L('No consta en el registro: no salió de este proyecto, o se ha modificado y renombrado.', 'Not in the log: it did not come from this project, or it was modified and renamed.') });
    } catch (e) { setVer({ tono: 'mal', huella: '', texto: e instanceof Error ? e.message : String(e) }); }
    setOcupado(false);
  };
  return (
    <section className="panel overflow-hidden" data-testid="integridad">
      <SectionTitle
        title={L('Integridad de lo exportado', 'Integrity of exports')}
        detail={L('Cada informe, ticket o proyecto que sale de aquí queda apuntado con su SHA-256, para demostrar después que nadie lo ha tocado.', 'Every report, ticket or project leaving this tool is logged with its SHA-256, so you can later prove nobody touched it.')}
        actions={xs.length ? <button type="button" className="btn btn-sm" title="sha256sum -c SHA256SUMS" onClick={() => download(`SHA256SUMS-${stamp()}.txt`, manifiesto(xs))}><FileDown />{L('Descargar SHA256SUMS', 'Download SHA256SUMS')}</button> : undefined}
      />
      <div className="flex flex-col gap-4 border-t border-hairline px-5 py-4">
        {cifradoDisponible()
          ? <ZonaSoltar
              compacta icono={<FileCheck2 />} accept="" ocupado={ocupado} onFichero={(f) => void comprobar(f)}
              titulo={L('Comprobar un fichero', 'Check a file')} detalle={L('Suéltalo aquí y te digo si es el que se exportó.', 'Drop it here to see whether it is the one that was exported.')}
              boton={L('Elegir fichero', 'Choose file')} etiqueta={L('Fichero que comprobar', 'File to check')}
            />
          : <p className="text-xs text-ink-3">{L('Este navegador no permite calcular huellas aquí (hace falta https o este mismo equipo).', 'This browser cannot compute fingerprints here (https or this computer is required).')}</p>}
        {ver && (
          <div role="status" data-testid="veredicto" data-tono={ver.tono} className="flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[0.8125rem] shadow-[inset_0_0_0_1px_var(--color-hairline-strong)]">
            {ver.tono === 'ok' ? <BadgeCheck className="mt-0.5 size-4 shrink-0 text-ok" /> : <ShieldAlert className={`mt-0.5 size-4 shrink-0 ${ver.tono === 'mal' ? 'text-critica' : 'text-ink-3'}`} />}
            <div className="min-w-0"><p>{ver.texto}</p>{ver.huella && <p className="num mt-1 break-all text-[0.6875rem] text-ink-3">{ver.huella}</p>}</div>
          </div>
        )}
        {xs.length > 0 && (
          <ul className="flex flex-col gap-2 text-xs" data-testid="registro-exportaciones" aria-label={L('Últimas exportaciones', 'Latest exports')}>
            {xs.slice(0, 6).map((x, i) => (
              <li key={`${x.at}-${i}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="num text-ink-3">{fecha(x.at)}</span><span className="break-all font-medium text-ink">{x.fichero}</span>
                <span className="num break-all text-[0.6875rem] text-ink-3" title={x.sha256}>{x.sha256.slice(0, 16)}…</span>
              </li>
            ))}
            {xs.length > 6 && <li className="text-ink-3">{L(`y ${xs.length - 6} más en SHA256SUMS`, `and ${xs.length - 6} more in SHA256SUMS`)}</li>}
          </ul>
        )}
      </div>
    </section>
  );
}
