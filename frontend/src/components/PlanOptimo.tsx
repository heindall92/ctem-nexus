/* El menor número de correcciones que aísla los objetivos, frente al plan por pasos. */
import { Scissors, Wand2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { optimalPlan, type OptimalPlan } from '../engine/simulate';
import type { EngineResult, Finding } from '../engine/types';
import { useL } from '../i18n';
import { UMBRAL_WORKER } from '../lib/analysis';
import { n1, plural } from '../lib/format';
import { SectionTitle } from './ui';

export function PlanOptimo({ result, findings, onSimular }: { result: EngineResult; findings: Finding[]; onSimular: (ids: string[]) => void }) {
  const L = useL();
  const [meta, setMeta] = useState('');
  const alcanzables = result.graph.targets.filter((t) => t.hops !== null);
  const objetivo = alcanzables.some((t) => t.id === meta) ? meta : '';
  // En proyectos grandes la comparación con el plan por pasos tarda: el óptimo sale al momento y la comparación se pide.
  const [comparado, setComparado] = useState<unknown>(null);
  const comparar = findings.length <= UMBRAL_WORKER || comparado === result;
  useEffect(() => { setComparado(null); }, [result]);
  const plan: OptimalPlan = useMemo(() => optimalPlan(result, findings, objetivo ? [objetivo] : undefined, comparar), [result, findings, objetivo, comparar]);
  const fById = useMemo(() => new Map(findings.map((f) => [f.id, f])), [findings]);
  const score = useMemo(() => new Map(result.scored.map((s) => [s.id, s.score])), [result.scored]);
  const nombre = new Map(result.graph.targets.map((t) => [t.id, t.label]));
  if (!alcanzables.length) return null;
  const n = plan.ids.length, v = plan.greedy;
  return (
    <section className="panel overflow-hidden" aria-label={L('Plan mínimo', 'Minimum plan')} data-testid="plan-optimo">
      <SectionTitle
        title={L('El mínimo para aislar los objetivos', 'The minimum to isolate the targets')}
        detail={L('Corte mínimo del grafo: no existe un conjunto más pequeño de correcciones que deje sin ruta a los objetivos.', 'Minimum cut of the graph: no smaller set of fixes leaves the targets without a path.')}
        actions={<>
          <select className="field h-8 w-auto max-w-[15rem] text-[0.8125rem]" value={objetivo} onChange={(e) => setMeta(e.target.value)} aria-label={L('Objetivo que se quiere aislar', 'Target to isolate')}>
            <option value="">{L('Todos los objetivos', 'All targets')}</option>
            {alcanzables.slice(0, 200).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          {n > 0 && <button type="button" className="btn btn-sm btn-primary" onClick={() => onSimular(plan.ids)}><Wand2 />{L('Simular el mínimo', 'Simulate the minimum')}</button>}
        </>}
      />
      {n > 0 && (
        <div className="grid gap-px border-t border-hairline bg-[var(--color-hairline)] sm:grid-cols-[14rem_minmax(0,1fr)] [&>*]:bg-surface">
          <div className="flex flex-col gap-1 px-5 py-4">
            <span className="display-num text-[1.75rem] leading-none" data-testid="optimo-n">{n}</span>
            <span className="text-xs text-ink-2">{L(n === 1 ? 'corrección aísla' : 'correcciones aíslan', n === 1 ? 'fix isolates' : 'fixes isolate')} {plural(plan.isolated.length, L('objetivo', 'target'), L('objetivos', 'targets'))}</span>
            <span className="mt-1 text-xs text-ink-3" data-testid="optimo-voraz">
              {!comparar ? <button type="button" className="text-accent underline underline-offset-4" onClick={() => setComparado(result)}>{L('Comparar con el plan por pasos', 'Compare with the step-by-step plan')}</button>
                : v === null ? L('El plan por pasos no llega a aislarlos.', 'The step-by-step plan does not isolate them.')
                  : v > n ? L(`El plan por pasos necesita ${v}: ${v - n} más.`, `The step-by-step plan needs ${v}: ${v - n} more.`) : L('El plan por pasos necesita las mismas.', 'The step-by-step plan needs the same number.')}
            </span>
          </div>
          <ul className="max-h-72 divide-hair overflow-y-auto">
            {plan.ids.map((id) => (
              <li key={id} className="flex items-start gap-3 px-5 py-2.5 text-[0.8125rem]">
                <Scissors className="mt-0.5 size-3.5 shrink-0 text-accent" />
                <span className="min-w-0 flex-1"><span className="num text-ink-3">{id}</span> {fById.get(id)?.title}</span>
                <span className="num text-xs text-ink-3">{n1(score.get(id) ?? 0)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {plan.blocked.length > 0 && (
        <p className="border-t border-hairline px-5 py-3 text-xs text-ink-2">
          {L('No se aíslan corrigiendo hallazgos, porque el atacante parte de ellos (están expuestos) o alguna ruta usa solo relaciones conocidas o riesgos aceptados:', 'Fixing findings does not isolate these, because the attacker starts on them (they are exposed) or some path only uses known relationships or accepted risks:')} {plan.blocked.map((id) => nombre.get(id) ?? id).join(', ')}.
        </p>
      )}
      <p className="border-t border-hairline px-5 py-2.5 text-xs text-ink-3">{L('El plan por pasos sirve para ir reduciendo rutas cuanto antes; el mínimo, para cerrar el paso del todo con el menor trabajo.', 'The step-by-step plan is for reducing paths as early as possible; the minimum is for closing the way completely with the least work.')}</p>
    </section>
  );
}
