/* De dónde parte el atacante (brecha asumida), a qué quiere llegar y por dónde pasa sin remedio. */
import { Crown, Footprints, Globe, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ESCENARIO_INTERNET, entradaDe, MAX_ESCENARIOS, resumirEscenario, SCENARIO_KINDS, type ResumenEscenario } from '../engine/escenarios';
import { isCrown } from '../engine/engine';
import type { Asset, GraphAnalysis, Scenario, ScenarioKind } from '../engine/types';
import { useL } from '../i18n';
import { resumirEnSegundoPlano, UMBRAL_WORKER } from '../lib/analysis';
import { assetTypeLabel, cuenta, n1, plural } from '../lib/format';
import { nextId, useStore } from '../store/store';
import { Modal } from './Shell';
import { Field, SectionTitle } from './ui';

const pc = (p: number) => `${p >= 0.0995 || p === 0 ? Math.round(p * 100) : n1(Math.max(0.1, p * 100))}\u00a0%`;
/** Probabilidad de una ruta. Con un solo salto no hay nada que explotar (el objetivo ya es un punto de entrada): un «100 %» parecería un compromiso seguro. */
const textoRuta = (L: ReturnType<typeof useL>, p: number, saltos: number | null) => (saltos === null ? '—' : saltos === 1 ? L('Acceso directo', 'Direct access') : pc(p));

function useTipo(): Record<ScenarioKind, string> {
  const L = useL();
  return {
    puesto: L('Puesto comprometido', 'Compromised workstation'), identidad: L('Cuenta robada', 'Stolen account'), proveedor: L('Proveedor', 'Supplier'),
    vpn: L('Acceso por VPN', 'VPN access'), wifi: L('Red wifi', 'Wi-Fi network'), interno: L('Persona interna', 'Insider'),
  };
}

/** Selector y comparación de escenarios: la misma tabla sirve para las dos cosas. */
export function EscenariosPanel() {
  const L = useL();
  const tipo = useTipo();
  const project = useStore((s) => s.project);
  const setScenario = useStore((s) => s.setScenario);
  const borrar = useStore((s) => s.deleteScenario);
  const notify = useStore((s) => s.notify);
  const [editando, setEditando] = useState<Scenario | 'nuevo' | null>(null);
  const [resumenes, setResumenes] = useState<{ de: unknown; r: Map<string, ResumenEscenario> }>({ de: null, r: new Map() });

  const { assets, findings, edges, ranges, network, profile, slaPolicy, scenarios } = project;
  const entradas = useMemo(() => {
    const p = { assets, findings, edges, ranges, network, profile, slaPolicy };
    return [null, ...(scenarios ?? [])].map((s) => ({ id: s?.id ?? ESCENARIO_INTERNET, input: entradaDe(p, s) }));
  }, [assets, findings, edges, ranges, network, profile, slaPolicy, scenarios]);
  const grande = findings.length > UMBRAL_WORKER;
  const deUna = useMemo(() => (grande ? null : new Map(entradas.map((e) => [e.id, resumirEscenario(e.id, e.input)]))), [grande, entradas]);
  useEffect(() => {
    if (!grande) return;
    let vigente = true;
    void Promise.all(entradas.map((e) => resumirEnSegundoPlano(e.input, e.id))).then((rs) => {
      if (vigente) setResumenes({ de: entradas, r: new Map(rs.filter((r): r is ResumenEscenario => !!r).map((r) => [r.id, r])) });
    });
    return () => { vigente = false; };
  }, [grande, entradas]);
  const r = deUna ?? (resumenes.de === entradas ? resumenes.r : new Map<string, ResumenEscenario>());
  const activo = scenarios?.some((s) => s.id === project.activeScenario) ? project.activeScenario! : ESCENARIO_INTERNET;
  const nombreActivo = new Map(assets.map((a) => [a.id, a.name]));
  const filas = [null, ...(scenarios ?? [])];

  return (
    <section className="panel overflow-hidden" aria-label={L('Punto de partida', 'Starting point')} data-testid="escenarios">
      <SectionTitle
        title={L('¿Desde dónde parte el atacante?', 'Where does the attacker start?')}
        detail={L('Elige un punto de partida y el grafo, las rutas y el plan se calculan desde ahí. Añade los que te preocupen: un puesto, una cuenta robada, un proveedor.', 'Pick a starting point and the graph, the paths and the plan are computed from there. Add the ones that worry you: a workstation, a stolen account, a supplier.')}
        actions={<button type="button" className="btn btn-sm" disabled={(scenarios?.length ?? 0) >= MAX_ESCENARIOS} onClick={() => setEditando('nuevo')}><Plus />{L('Añadir escenario', 'Add scenario')}</button>}
      />
      <div className="overflow-x-auto border-t border-hairline">
        <table className="table" data-testid="tabla-escenarios">
          <thead><tr>
            <th>{L('Escenario', 'Scenario')}</th><th className="hidden text-right sm:table-cell">{L('Objetivos a su alcance', 'Targets in reach')}</th><th className="hidden text-right sm:table-cell">{L('Rutas', 'Paths')}</th>
            <th className="hidden text-right sm:table-cell">{L('Ruta más probable', 'Likeliest path')}</th><th className="hidden text-right sm:table-cell">{L('Saltos', 'Hops')}</th><th className="hidden text-right sm:table-cell">{L('Índice', 'Index')}</th><th><span className="sr-only">{L('Acciones', 'Actions')}</span></th>
          </tr></thead>
          <tbody>
            {filas.map((s) => {
              const id = s?.id ?? ESCENARIO_INTERNET;
              const x = r.get(id);
              const on = id === activo;
              const nombre = s?.name ?? 'Internet';
              return (
                <tr key={id} className="row-interactive" aria-current={on || undefined} onClick={() => setScenario(id)}>
                  <td className="sm:min-w-[15rem]">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input type="radio" name="escenario" className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" checked={on} onChange={() => setScenario(id)} aria-label={nombre} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 font-medium">{s ? <Footprints className="size-3.5 text-ink-3" /> : <Globe className="size-3.5 text-ink-3" />}{nombre}</span>
                        <span className="block text-xs text-ink-3">
                          {!s ? L('Los activos expuestos', 'The exposed assets')
                            : `${tipo[s.kind]} · ${s.assets.length ? `${s.assets.slice(0, 2).map((a) => nombreActivo.get(a) ?? a).join(', ')}${s.assets.length > 2 ? L(` y ${s.assets.length - 2} más`, ` and ${s.assets.length - 2} more`) : ''}` : L('sin activos: edítalo', 'no assets: edit it')}`}
                        </span>
                        {x && <span className="num mt-1 block whitespace-normal text-xs text-ink-2 sm:hidden">{L(`${x.alcanzados} de ${x.objetivos} objetivos`, `${x.alcanzados} of ${x.objetivos} targets`)} · {cuenta(x.rutas)}{x.soloCortas ? '*' : ''} {x.rutas === 1 ? L('ruta', 'path') : L('rutas', 'paths')}{x.saltos !== null && <> · {textoRuta(L, x.probabilidad, x.saltos)}</>} · {L('índice', 'index')} {n1(x.indice)}</span>}
                      </span>
                    </label>
                  </td>
                  <td className="num hidden text-right sm:table-cell">{x ? `${x.alcanzados} / ${x.objetivos}` : '…'}</td>
                  <td className="num hidden text-right sm:table-cell font-semibold">{x ? `${cuenta(x.rutas)}${x.soloCortas ? '*' : ''}` : '…'}</td>
                  <td className="num hidden text-right sm:table-cell">{x ? textoRuta(L, x.probabilidad, x.saltos) : '…'}</td>
                  <td className="num hidden text-right sm:table-cell">{x ? x.saltos ?? '—' : '…'}</td>
                  <td className="num hidden text-right sm:table-cell">{x ? n1(x.indice) : '…'}</td>
                  <td className="text-right" onClick={(e) => e.stopPropagation()}>
                    {s && (
                      <span className="flex justify-end gap-1">
                        <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={L(`Editar ${s.name}`, `Edit ${s.name}`)} onClick={() => setEditando(s)}><Pencil /></button>
                        <button type="button" className="btn btn-ghost btn-sm btn-icon btn-danger" aria-label={L(`Eliminar ${s.name}`, `Delete ${s.name}`)} onClick={() => { borrar(s.id); notify(L(`Escenario «${s.name}» eliminado.`, `Scenario “${s.name}” deleted.`), 'info'); }}><Trash2 /></button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-hairline px-5 py-2.5 text-xs text-ink-3">
        {L('El índice de cada escenario cuenta solo los hallazgos que están en sus rutas. La probabilidad es una estimación para comparar rutas entre sí, no la frecuencia con la que ocurrirá.', 'Each scenario’s index only counts the findings on its paths. The probability is an estimate for comparing paths with each other, not how often it will happen.')}
        {[...r.values()].some((x) => x.soloCortas) && ` ${L('* Hay demasiados ciclos para contarlas todas: se cuentan las más cortas.', '* Too many cycles to count them all: only the shortest are counted.')}`}
      </p>
      <Modal open={!!editando} onClose={() => setEditando(null)} title={editando === 'nuevo' ? L('Nuevo escenario', 'New scenario') : L('Editar escenario', 'Edit scenario')} subtitle={L('Lo que el atacante ya controla cuando empieza', 'What the attacker already controls at the start')} maxWidth={560}>
        {editando && <FormularioEscenario inicial={editando === 'nuevo' ? null : editando} onHecho={() => setEditando(null)} />}
      </Modal>
    </section>
  );
}

function FormularioEscenario({ inicial, onHecho }: { inicial: Scenario | null; onHecho: () => void }) {
  const L = useL();
  const tipo = useTipo();
  const assets = useStore((s) => s.project.assets);
  const escenarios = useStore((s) => s.project.scenarios);
  const guardar = useStore((s) => s.upsertScenario);
  const activar = useStore((s) => s.setScenario);
  const [name, setName] = useState(inicial?.name ?? '');
  const [kind, setKind] = useState<ScenarioKind>(inicial?.kind ?? 'puesto');
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set(inicial?.assets ?? []));
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      e.preventDefault();
      if (!ids.size) return;
      const s: Scenario = { id: inicial?.id ?? nextId('esc', (escenarios ?? []).map((x) => x.id), 1), name: name.trim() || tipo[kind], kind, assets: [...ids] };
      guardar(s);
      activar(s.id);
      onHecho();
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={L('Tipo', 'Type')}>
          <select className="field" value={kind} onChange={(e) => setKind(e.target.value as ScenarioKind)}>{SCENARIO_KINDS.map((k) => <option key={k} value={k}>{tipo[k]}</option>)}</select>
        </Field>
        <Field label={L('Nombre', 'Name')}><input className="field" value={name} maxLength={120} placeholder={tipo[kind]} onChange={(e) => setName(e.target.value)} /></Field>
      </div>
      <ElegirActivos etiqueta={L('Activos bajo su control', 'Assets under their control')} assets={assets} elegidos={ids} onCambio={setIds} />
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onHecho}>{L('Cancelar', 'Cancel')}</button>
        <button type="submit" className="btn btn-primary" disabled={!ids.size}>{L('Guardar y ver sus rutas', 'Save and see its paths')}</button>
      </div>
    </form>
  );
}

const MAX_LISTA = 100;
/** Lista de activos con casillas y búsqueda. Lo elegido va arriba; con miles de activos se pintan los primeros. */
function ElegirActivos({ etiqueta, assets, elegidos, onCambio }: { etiqueta: string; assets: Asset[]; elegidos: ReadonlySet<string>; onCambio: (ids: ReadonlySet<string>) => void }) {
  const L = useL();
  const [q, setQ] = useState('');
  const [alEntrar] = useState(elegidos);
  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    return assets.filter((a) => !t || a.name.toLowerCase().includes(t) || a.ip.includes(t)).sort((a, b) => Number(alEntrar.has(b.id)) - Number(alEntrar.has(a.id)));
  }, [assets, q, alEntrar]);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="label mb-1.5 font-medium text-ink-2">{etiqueta} ({elegidos.size})</legend>
      <input type="search" className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Buscar por nombre o IP…', 'Search by name or IP…')} aria-label={L('Buscar un activo', 'Search for an asset')} />
      <div tabIndex={0} className="max-h-64 divide-hair overflow-y-auto rounded-xl shadow-[inset_0_0_0_1px_var(--color-hairline)]">
        {lista.slice(0, MAX_LISTA).map((a) => (
          <label key={a.id} className="row-interactive flex cursor-pointer items-center gap-3 px-3 py-2 text-[0.8125rem]">
            <input type="checkbox" className="size-4 shrink-0 accent-[var(--color-accent)]" checked={elegidos.has(a.id)} onChange={() => { const n = new Set(elegidos); if (!n.delete(a.id)) n.add(a.id); onCambio(n); }} />
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.name}</span><span className="num block text-xs text-ink-3">{assetTypeLabel(a.type)}{a.ip ? ` · ${a.ip}` : ''}</span></span>
            <span className="num text-xs text-ink-3">{a.criticality}/5</span>
          </label>
        ))}
        {lista.length > MAX_LISTA && <p className="px-3 py-2 text-xs text-ink-3">{L(`Hay ${lista.length - MAX_LISTA} más: búscalos por nombre.`, `${lista.length - MAX_LISTA} more: search for them by name.`)}</p>}
        {!lista.length && <p className="px-3 py-3 text-xs text-ink-3">{L('Ningún activo coincide.', 'No asset matches.')}</p>}
      </div>
    </fieldset>
  );
}

/** Objetivos del atacante vistos desde el escenario activo: a cuántos saltos, con qué probabilidad y por dónde pasa siempre. */
export function ObjetivosPanel({ graph, onNode }: { graph: GraphAnalysis; onNode: (id: string) => void }) {
  const L = useL();
  const [editar, setEditar] = useState(false);
  const nombre = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n.label])), [graph.nodes]);
  const orden = useMemo(() => [...graph.targets].sort((a, b) => Number(a.hops === null) - Number(b.hops === null) || b.probability - a.probability), [graph.targets]);
  return (
    <section className="panel overflow-hidden" aria-label={L('Objetivos del atacante', 'Attacker targets')} data-testid="objetivos">
      <SectionTitle title={L('Objetivos del atacante', 'Attacker targets')} detail={L('Un paso obligado está en todas las rutas hacia ese objetivo: cortarlo lo aísla.', 'A mandatory step is on every path to that target: cutting it isolates the target.')}
        actions={<button type="button" className="btn btn-sm" onClick={() => setEditar(true)}><Target />{L('Elegir objetivos', 'Choose targets')}</button>} />
      <ul className="max-h-[420px] divide-hair overflow-y-auto border-t border-hairline">
        {orden.slice(0, 200).map((t) => {
          const pasos = t.mustPass.filter((x) => !x.includes('->'));
          return (
            <li key={t.id} className="flex flex-col gap-1 px-5 py-3">
              <button type="button" className="flex items-center gap-2 text-left text-[0.8125rem] font-medium" onClick={() => onNode(t.id)}><Crown className="size-3.5 shrink-0 text-accent" /><span className="min-w-0 truncate">{t.label}</span></button>
              {t.hops === null ? <p className="text-xs text-ok">{L('Sin ruta desde este punto de partida.', 'No path from this starting point.')}</p> : (
                <>
                  <p className="num text-xs text-ink-2">{plural(t.paths, L('ruta', 'path'), L('rutas', 'paths'))} · {plural(t.hops, L('salto', 'hop'), L('saltos', 'hops'))} · {t.hops === 1 ? L('es un punto de entrada', 'it is an entry point') : <>{L('la más probable', 'likeliest')} {pc(t.probability)}</>}</p>
                  <p className="text-xs text-ink-3">{pasos.length ? <>{L('Paso obligado:', 'Mandatory step:')} <span className="text-alta">{pasos.map((x) => nombre.get(x) ?? x).join(' → ')}</span></> : L('Sin paso obligado: hay caminos independientes.', 'No mandatory step: there are independent paths.')}</p>
                </>
              )}
            </li>
          );
        })}
        {!orden.length && <li className="px-5 py-4 text-ink-3">{L('No hay objetivos: elige los activos que el atacante querría alcanzar.', 'There are no targets: choose the assets the attacker would want to reach.')}</li>}
      </ul>
      <Modal open={editar} onClose={() => setEditar(false)} title={L('Objetivos del atacante', 'Attacker targets')} subtitle={L('Sin elegir nada, lo son los activos de criticidad 5', 'If you choose nothing, they are the assets with criticality 5')} maxWidth={600}>
        {editar && <EditorObjetivos onHecho={() => setEditar(false)} />}
      </Modal>
    </section>
  );
}

function EditorObjetivos({ onHecho }: { onHecho: () => void }) {
  const L = useL();
  const assets = useStore((s) => s.project.assets);
  const kairos = useStore((s) => s.project.kairos);
  const fijar = useStore((s) => s.setTargets);
  const notify = useStore((s) => s.notify);
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set(assets.filter(isCrown).map((a) => a.id)));
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      e.preventDefault();
      fijar(ids);
      notify(L(`${plural(ids.size, 'objetivo', 'objetivos')} para el atacante.`, `${plural(ids.size, 'target', 'targets')} for the attacker.`));
      onHecho();
    }}>
      {kairos ? (
        <fieldset className="flex flex-col gap-2" data-testid="funciones-kairos">
          <legend className="label mb-1.5 font-medium text-ink-2">{L('Por función de negocio (KAIROS)', 'By business function (KAIROS)')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {kairos.functions.map((f) => {
              const todos = f.assets.every((a) => ids.has(a));
              return (
                <button key={f.id} type="button" className="btn btn-sm" aria-pressed={todos} onClick={() => { const n = new Set(ids); for (const a of f.assets) { if (todos) n.delete(a); else n.add(a); } setIds(n); }}>
                  {f.name} <span className="num text-ink-3">{f.assets.length}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : <p className="text-xs text-ink-3">{L('Si importas el BIA de KAIROS en Ecosistema, podrás elegirlos también por función de negocio.', 'If you import the KAIROS BIA in Ecosystem, you will also be able to choose them by business function.')}</p>}
      <ElegirActivos etiqueta={L('Activos', 'Assets')} assets={assets} elegidos={ids} onCambio={setIds} />
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-ghost mr-auto" onClick={() => setIds(new Set(assets.filter((a) => a.criticality === 5).map((a) => a.id)))}>{L('Volver a la criticidad 5', 'Back to criticality 5')}</button>
        <button type="button" className="btn btn-ghost" onClick={onHecho}>{L('Cancelar', 'Cancel')}</button>
        <button type="submit" className="btn btn-primary">{L('Guardar objetivos', 'Save targets')}</button>
      </div>
    </form>
  );
}
export { textoRuta };
