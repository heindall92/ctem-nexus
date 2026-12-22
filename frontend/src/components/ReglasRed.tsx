/* Qué segmentos llegan a cuáles. Al activarlo, un movimiento solo cuenta si la red lo permite. */
import { Check } from 'lucide-react';
import { useMemo } from 'react';
import { segmentosDe } from '../engine/segmentos';
import { useL } from '../i18n';
import { plural } from '../lib/format';
import { useStore } from '../store/store';
import { SectionTitle, Toggle } from './ui';

const MAX_MATRIZ = 40;

export function ReglasRed() {
  const L = useL();
  const ranges = useStore((s) => s.project.ranges);
  const assets = useStore((s) => s.project.assets);
  const red = useStore((s) => s.project.network) ?? { enabled: false, rules: [] };
  const setRed = useStore((s) => s.setNetwork);
  const porSegmento = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of segmentosDe(assets, { segments: ranges }).values()) m.set(s, (m.get(s) ?? 0) + 1);
    return m;
  }, [assets, ranges]);
  if (ranges.length < 2) return null;
  const hay = new Set(red.rules.map((r) => `${r.from}>${r.to}`));
  // Con muchos rangos, primero los que tienen activos: los vacíos no cambian ninguna ruta.
  const vistos = [...ranges].sort((a, b) => Number(porSegmento.has(b.id)) - Number(porSegmento.has(a.id))).slice(0, MAX_MATRIZ);
  const cambiar = (from: string, to: string) => setRed({ ...red, rules: hay.has(`${from}>${to}`) ? red.rules.filter((r) => r.from !== from || r.to !== to) : [...red.rules, { from, to }] });
  const nombre = (r: { label: string; cidr: string }) => r.label || r.cidr;
  return (
    <section className="panel overflow-hidden" aria-label={L('Reglas entre segmentos', 'Rules between segments')} data-testid="reglas-red">
      <SectionTitle
        title={L('Qué segmentos se ven entre sí', 'Which segments can reach each other')}
        detail={L('Marca el tráfico que permiten tus cortafuegos. Con las reglas activas, un movimiento entre segmentos sin marcar deja de contar en el grafo.', 'Tick the traffic your firewalls allow. With the rules on, a move between unticked segments no longer counts in the graph.')}
        actions={<span className="flex items-center gap-2 text-[0.8125rem]">{L('Aplicar al grafo', 'Apply to the graph')}<Toggle checked={red.enabled} onChange={(enabled) => setRed({ ...red, enabled })} label={L('Aplicar las reglas de red al grafo de ataque', 'Apply the network rules to the attack graph')} /></span>}
      />
      <div tabIndex={0} role="region" aria-label={L('Matriz de segmentos', 'Segment matrix')} className="overflow-x-auto border-t border-hairline">
        <table className="table">
          <thead><tr><th scope="col">{L('Desde ↓ hacia →', 'From ↓ to →')}</th>{vistos.map((r) => <th key={r.id} scope="col" className="!whitespace-normal text-center"><span className="block min-w-[5.5rem]">{nombre(r)}</span></th>)}</tr></thead>
          <tbody>
            {vistos.map((de) => (
              <tr key={de.id}>
                <th scope="row" className="!static !text-[0.8125rem] !text-ink"><span className="block">{nombre(de)}</span><span className="num block text-xs font-normal text-ink-3">{de.cidr} · {plural(porSegmento.get(de.id) ?? 0, L('activo', 'asset'), L('activos', 'assets'))}</span></th>
                {vistos.map((a) => (
                  <td key={a.id} className="text-center">
                    {a.id === de.id ? <Check className="mx-auto size-4 text-ink-3" aria-label={L('Siempre permitido', 'Always allowed')} />
                      : <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={hay.has(`${de.id}>${a.id}`)} onChange={() => cambiar(de.id, a.id)} aria-label={L(`De ${nombre(de)} a ${nombre(a)}`, `From ${nombre(de)} to ${nombre(a)}`)} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-hairline px-5 py-2.5 text-xs text-ink-3">
        {ranges.length > MAX_MATRIZ && <>{L(`Se muestran ${MAX_MATRIZ} de ${ranges.length} rangos, los que tienen activos primero.`, `Showing ${MAX_MATRIZ} of ${ranges.length} ranges, those with assets first.`)} </>}
        {L('Si importas un Nmap y dices desde qué segmento se lanzó, las reglas que demuestra se marcan solas. Los activos sin segmento, las identidades y las relaciones conocidas no se filtran.', 'If you import an Nmap scan and say which segment it was run from, the rules it proves are ticked for you. Assets without a segment, identities and known relationships are not filtered.')}
      </p>
    </section>
  );
}
