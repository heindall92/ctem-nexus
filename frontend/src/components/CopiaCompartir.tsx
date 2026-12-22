/* Copia seudonimizada para enseñar o enviar fuera, y traducción de vuelta de lo que respondan. */
import { ArrowRight, Copy, FileJson, FileText, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { prioritize } from '../engine/engine';
import { entradaDe } from '../engine/escenarios';
import { reportMarkdown } from '../engine/io';
import { restaurar, seudonimizar, type Copia } from '../engine/seudonimos';
import { useL } from '../i18n';
import { calcularEnSegundoPlano, UMBRAL_WORKER } from '../lib/analysis';
import { stamp } from '../lib/download';
import { exportar, exportarCopia } from '../lib/exportar';
import { useStore } from '../store/store';
import { Modal } from './Shell';
import { Segmented } from './ui';

export function CopiaCompartir({ open, onClose }: { open: boolean; onClose: () => void }) {
  const L = useL();
  return (
    <Modal open={open} onClose={onClose} maxWidth={680} title={L('Copia para compartir', 'Copy for sharing')} subtitle={L('El mismo análisis sin nombres, direcciones ni responsables reales', 'The same analysis without real names, addresses or owners')}>
      <Contenido />
    </Modal>
  );
}

function Contenido() {
  const L = useL();
  const lang = useStore((s) => s.lang);
  const project = useStore((s) => s.project);
  const { guardarSeudonimos, notify } = useStore.getState();
  const [pestana, setPestana] = useState<'crear' | 'traducir'>('crear');
  const [conservarTextos, setConservar] = useState(false);
  const [copia, setCopia] = useState<Copia | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [respuesta, setRespuesta] = useState('');
  // Exportar apunta el fichero en el proyecto: la copia solo se rehace si cambian los datos, no por eso.
  const datos = useMemo(() => project, [project.assets, project.findings, project.edges, project.ranges, project.scenarios, project.activeScenario, project.network, project.name]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let vigente = true;
    setCopia(null);
    void seudonimizar({ ...datos, seudonimos: useStore.getState().project.seudonimos }, { conservarTextos }).then((c) => { if (vigente) setCopia(c); });
    return () => { vigente = false; };
  }, [datos, conservarTextos]);
  const traducida = useMemo(() => restaurar(respuesta, project.seudonimos ?? []), [respuesta, project.seudonimos]);

  const bajar = async (que: 'json' | 'md') => {
    if (!copia) return;
    setOcupado(true);
    // El mapa se guarda antes que nada: sin él no se podría traducir la respuesta.
    guardarSeudonimos(copia.mapa);
    const p = copia.project;
    if (que === 'json') await exportarCopia(p);
    else {
      const entrada = entradaDe(p);
      const r = p.findings.length > UMBRAL_WORKER ? await calcularEnSegundoPlano(entrada, 'copia') : prioritize(entrada);
      if (r) exportar(`informe-seudonimizado-${stamp()}.md`, reportMarkdown(p, p.findings, p.assets, r, new Date(), '', lang), 'text/markdown;charset=utf-8');
    }
    setOcupado(false);
    notify(L('Copia exportada. La equivalencia con los nombres reales se queda en tu proyecto.', 'Copy exported. The mapping to the real names stays in your project.'));
  };

  // Un ejemplo de cada clase, para ver de un vistazo qué cambia.
  const muestra = useMemo(() => {
    const porClase = new Map<string, Array<[string, string]>>();
    for (const par of copia?.mapa ?? []) { const k = /^[A-Za-z]+/.exec(par[1])?.[0] ?? 'ip'; const l = porClase.get(k) ?? []; if (l.length < 2) l.push(par); porClase.set(k, l); }
    return [...porClase.values()].flat().slice(0, 14);
  }, [copia]);

  return (
    <div className="flex flex-col gap-5 text-sm" data-testid="copia-compartir">
      <Segmented label={L('Qué hacer', 'What to do')} value={pestana} onChange={setPestana} options={[{ value: 'crear', label: L('Crear la copia', 'Create the copy') }, { value: 'traducir', label: L('Traducir la respuesta', 'Translate the reply') }]} />
      {pestana === 'crear' ? <>
        <div className="rounded-xl shadow-[inset_0_0_0_1px_var(--color-hairline)]" aria-busy={!copia}>
          <p className="border-b border-hairline px-4 py-2.5 text-xs text-ink-3">{copia ? L(`${copia.mapa.length} nombres y direcciones cambian. Por ejemplo:`, `${copia.mapa.length} names and addresses change. For example:`) : L('Preparando la copia…', 'Preparing the copy…')}</p>
          <ul className="max-h-60 overflow-y-auto px-4 py-2" tabIndex={0} aria-label={L('Ejemplos de sustituciones', 'Sample replacements')} data-testid="muestra-seudonimos">
            {muestra.map(([real, seud]) => (
              <li key={seud} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 py-1 text-[0.8125rem]">
                <span className="break-words text-ink-2">{real}</span><ArrowRight className="size-3.5 text-ink-3" aria-hidden="true" /><span className="num break-words font-medium">{seud}</span>
              </li>
            ))}
          </ul>
        </div>
        <label className="flex cursor-pointer items-start gap-2.5 text-[0.8125rem] leading-relaxed">
          <input type="checkbox" checked={conservarTextos} onChange={(e) => setConservar(e.target.checked)} className="mt-1 accent-[var(--color-accent)]" />
          <span>{L('Conservar evidencias, motivos y pruebas', 'Keep evidence, reasons and proofs')}<span className="block text-xs text-ink-3">{L('Son textos libres: se sustituye lo conocido, pero revísalos antes de enviar. Si no, se retiran.', 'They are free text: known names are replaced, but review them before sending. Otherwise they are removed.')}</span></span>
        </label>
        <p className="flex items-start gap-2.5 rounded-xl bg-ground px-3.5 py-3 text-xs leading-relaxed text-ink-2 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-media" aria-hidden="true" />
          {L('Seudonimizar no es anonimizar: los CVE, las fechas y la forma de la red siguen siendo los tuyos. Compártela solo con quien deba ver el análisis.', 'Pseudonymising is not anonymising: CVEs, dates and the shape of the network are still yours. Share it only with people who should see the analysis.')}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn" disabled={!copia || ocupado} onClick={() => void bajar('md')}><FileText />{L('Informe .md', 'Report .md')}</button>
          <button type="button" className="btn btn-primary" disabled={!copia || ocupado} onClick={() => void bajar('json')}><FileJson />{L('Proyecto .json', 'Project .json')}</button>
        </div>
      </> : !project.seudonimos?.length
        ? <p className="py-6 text-center text-ink-3">{L('Aún no has creado ninguna copia. Cuando lo hagas, aquí podrás pegar lo que te respondan y ver los nombres reales.', 'You have not created a copy yet. Once you do, paste any reply here to see the real names.')}</p>
        : <>
            <label className="flex flex-col gap-1.5"><span className="label font-medium text-ink-2">{L('Pega lo que te han respondido', 'Paste the reply you received')}</span>
              <textarea className="field min-h-28 py-2" value={respuesta} onChange={(e) => setRespuesta(e.target.value)} placeholder={L('Empezad por SRV-001…', 'Start with SRV-001…')} /></label>
            <div aria-live="polite">
              <p className="label mb-1.5 font-medium text-ink-2">{respuesta ? L(`Con los nombres reales (${traducida.cambios} sustituciones)`, `With the real names (${traducida.cambios} replacements)`) : L('Con los nombres reales', 'With the real names')}</p>
              <p className="min-h-20 whitespace-pre-wrap break-words rounded-xl bg-ground px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--color-hairline)]" data-testid="respuesta-traducida">{traducida.texto}</p>
            </div>
            <div className="flex justify-end"><button type="button" className="btn" disabled={!respuesta} onClick={() => void navigator.clipboard?.writeText(traducida.texto).then(() => notify(L('Copiado.', 'Copied.')), () => {})}><Copy />{L('Copiar', 'Copy')}</button></div>
          </>}
    </div>
  );
}
