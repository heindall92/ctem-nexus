import { AppWindow, Boxes, Cloud, Crown, Database, FileBadge, Focus, Globe, KeyRound, LogIn, Maximize2, Monitor, Network, Server, ShieldCheck, User, UserCog, Users, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent as RPointerEvent } from 'react';
import { segmentosDe } from '../engine/segmentos';
import type { GraphAnalysis, GraphNode } from '../engine/types';
import { useL } from '../i18n';
import { assetTypeLabel, cuenta, plural, wrapLabel } from '../lib/format';
import { grafoVisible, MAX_NODOS_GRAFO } from '../lib/grafo-visible';
import { agruparGrafo, esGrupo, resaltadoAgrupado, vecindario } from '../lib/grupos';
import { curva, NH, NW, PAD, trazar } from '../lib/trazado';
import { useVentana } from '../lib/ventana';
import { useStore } from '../store/store';
import { GrafoCanvas, Minimapa, type Vista } from './GrafoCanvas';
import { Segmented } from './ui';

const ICON: Record<GraphNode['type'], ComponentType<{ x?: number; y?: number; width?: number; height?: number; color?: string; strokeWidth?: number }>> = {
  internet: Globe, origen: LogIn, servidor: Server, estacion: Monitor, aplicacion_web: AppWindow, base_datos: Database,
  controlador_dominio: KeyRound, pki: ShieldCheck, perimetro: Network, nube: Cloud, identidad: User, grupo: Users, cuenta_servicio: UserCog, plantilla: FileBadge,
};
const esOrigen = (n: GraphNode) => n.type === 'internet' || n.type === 'origen';

/** Por encima de esto se dibuja en canvas. */
const MAX_SVG = 300;
/** Escala mínima en SVG: por debajo el texto no se lee, así que el grafo se desplaza en horizontal en vez
 * de encoger. Con más de MAX_NODOS_GRAFO se ve entero y se amplía con el zoom: a escala real ocuparía varias pantallas. */
const ESCALA_MIN = 0.9;
type Modo = 'esencial' | 'agrupado' | 'completo' | 'tabla';

/** Grupo de un activo: su segmento de red; si no tiene, su dominio o directorio; si tampoco, su tipo. */
function useClaveDeGrupo(): (id: string) => string {
  const L = useL();
  const assets = useStore((s) => s.project.assets);
  const ranges = useStore((s) => s.project.ranges);
  return useMemo(() => {
    const seg = segmentosDe(assets, { segments: ranges });
    const rango = new Map(ranges.map((r) => [r.id, r.label || r.cidr]));
    const clave = new Map(assets.map((a) => {
      const s = seg.get(a.id);
      if (s) return [a.id, rango.get(s)!];
      const dominio = /^[a-z0-9_-]+\.([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i.exec(a.name)?.[1];
      if (dominio) return [a.id, dominio.toLowerCase()];
      const dir = a.tags.includes('EntraID') ? 'Entra ID · ' : a.tags.includes('ActiveDirectory') ? 'Active Directory · ' : '';
      return [a.id, `${dir}${assetTypeLabel(a.type)}`];
    }));
    return (id: string) => clave.get(id) ?? L('Otros', 'Other');
  }, [assets, ranges, L]);
}

/** Grafo de rutas de ataque: columnas por distancia desde el origen, sin dependencias. SVG hasta 300 nodos y canvas por encima. */
export function AttackGraph({ graph: entero, highlight: elegido, focusNode, onNode }: {
  graph: GraphAnalysis;
  highlight: Set<string> | null; // ids de nodos y aristas de la ruta seleccionada
  focusNode: string | null;
  onNode: (id: string | null) => void;
}) {
  const L = useL();
  const [modoPedido, setModo] = useState<Modo | null>(null);
  const grande = entero.nodes.length > MAX_NODOS_GRAFO;
  const modo: Modo = modoPedido === 'esencial' && !grande ? 'completo' : modoPedido ?? (grande ? 'esencial' : 'completo');
  const [saltos, setSaltos] = useState<0 | 1 | 2>(0);
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(new Set());
  const claveDe = useClaveDeGrupo();

  // 1) Enfoque: solo el vecindario del nodo elegido. 2) Según el modo: lo esencial, agrupado o todo.
  const enfocado = saltos > 0 && !!focusNode && entero.nodes.some((n) => n.id === focusNode);
  const completo = useMemo(() => (enfocado ? vecindario(entero, focusNode!, saltos) : entero), [entero, enfocado, focusNode, saltos]);
  const fijos = useMemo(() => { const f = new Set<string>(elegido ?? []); if (focusNode) f.add(focusNode); return f; }, [elegido, focusNode]);
  const vis = useMemo(() => (modo === 'esencial' ? grafoVisible(completo, fijos) : null), [completo, fijos, modo]);
  const agr = useMemo(() => (modo === 'agrupado' ? agruparGrafo(completo, claveDe, abiertos, fijos) : null), [completo, claveDe, abiertos, fijos, modo]);
  const graph = vis?.graph ?? agr?.graph ?? completo;
  const highlight = useMemo(() => (elegido && agr ? resaltadoAgrupado(elegido, agr.de) : elegido), [elegido, agr]);
  const layout = useMemo(() => trazar(graph), [graph]);
  const enCanvas = modo !== 'tabla' && graph.nodes.length > MAX_SVG;

  const estrechos = useMemo(() => {
    const ids = new Set(entero.chokePoints.map((c) => c.id));
    return agr ? resaltadoAgrupado(ids, agr.de) : ids;
  }, [entero.chokePoints, agr]);
  const dim = (id: string) => !!highlight && !highlight.has(id);
  // «Solo esta ruta»: oculta lo que no pertenece a la ruta o al nodo resaltado.
  const [only, setOnly] = useState(false);
  const hide = useCallback((id: string) => only && !!highlight && !highlight.has(id), [only, highlight]);

  // Zoom y desplazamiento: botones, Ctrl + rueda (y el pellizco del trackpad, que llega como Ctrl + rueda),
  // arrastre con el puntero y pellizco táctil con dos dedos.
  const [view, setView] = useState<Vista>({ k: 1, x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null);
  const tira = useRef<HTMLDivElement>(null);
  const [caja, setCaja] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const medir = () => setCaja((c) => (c.w === el.clientWidth && c.h === el.clientHeight ? c : { w: el.clientWidth, h: el.clientHeight }));
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, [modo, enCanvas]);
  /** Del trazado a la pantalla con k = 1. En SVG manda el ancho; en canvas cabe entero y centrado. */
  const geo = useMemo(() => {
    if (!caja.w) return { s: 1, ox: 0, oy: 0 };
    if (!enCanvas) return { s: caja.w / layout.width, ox: 0, oy: 0 };
    const s = Math.min(caja.w / layout.width, caja.h / layout.height);
    return { s, ox: (caja.w - layout.width * s) / 2, oy: (caja.h - layout.height * s) / 2 };
  }, [caja, enCanvas, layout]);
  /** Hasta que el texto se lea a su tamaño, y como poco 3×. */
  const kMax = Math.max(3, 1.15 / geo.s);
  const clampK = (k: number) => Math.min(kMax, Math.max(1, k));
  const zoomAt = (factor: number, px = layout.width / 2, py = layout.height / 2) => setView((v) => {
    const k = clampK(v.k * factor);
    // Mantiene fijo el punto (px, py) de la ventana, en unidades del trazado.
    return k === 1 ? { k: 1, x: 0, y: 0 } : { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
  });
  const aUnidades = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (clientX - r.left - geo.ox) / geo.s, y: (clientY - r.top - geo.oy) / geo.s };
  };
  // La rueda va con un oyente propio: los de React son pasivos y no pueden impedir que el navegador amplíe la página.
  const alGirar = useRef<(e: WheelEvent) => void>(() => {});
  alGirar.current = (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const p = aUnidades(e.clientX, e.clientY);
    zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y);
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const f = (e: WheelEvent) => alGirar.current(e);
    el.addEventListener('wheel', f, { passive: false });
    return () => el.removeEventListener('wheel', f);
  }, [modo, enCanvas]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const arrastrado = useRef(false);
  const onPointerDown = (e: RPointerEvent) => { pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); arrastrado.current = false; if (pointers.current.size === 2) pinch.current = null; };
  const onPointerMove = (e: RPointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) { const p = aUnidades((a.x + b.x) / 2, (a.y + b.y) / 2); zoomAt(d / pinch.current, p.x, p.y); }
      pinch.current = d;
      arrastrado.current = true;
    } else if (view.k > 1 && (e.buttons & 1)) {
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      if (Math.abs(dx) + Math.abs(dy) > 0) { box.current?.setPointerCapture?.(e.pointerId); arrastrado.current = true; }
      setView((v) => ({ ...v, x: v.x + dx / geo.s, y: v.y + dy / geo.s }));
    }
  };
  const onPointerUp = (e: RPointerEvent) => { pointers.current.delete(e.pointerId); pinch.current = null; };
  // Encuadre de la ruta resaltada: caja de sus nodos con margen.
  const fitTo = (ids: ReadonlySet<string>): Vista => {
    const ps = [...ids].map((id) => layout.pos.get(id)).filter((p): p is { x: number; y: number } => !!p);
    if (!ps.length) return { k: 1, x: 0, y: 0 };
    const x0 = Math.min(...ps.map((p) => p.x)) - PAD, x1 = Math.max(...ps.map((p) => p.x)) + NW + PAD;
    const y0 = Math.min(...ps.map((p) => p.y)) - PAD, y1 = Math.max(...ps.map((p) => p.y)) + NH + PAD;
    const k = clampK(Math.min(layout.width / (x1 - x0), layout.height / (y1 - y0)));
    return k === 1 ? { k: 1, x: 0, y: 0 } : { k, x: (layout.width - (x0 + x1) * k) / 2, y: (layout.height - (y0 + y1) * k) / 2 };
  };
  // Al cambiar lo resaltado o el trazado, se reencuadra: la ruta si se ve sola o en canvas (si no, sería un punto), o todo.
  useEffect(() => {
    if (!highlight) setOnly(false);
    setView(highlight && (only || enCanvas) ? fitTo(highlight) : { k: 1, x: 0, y: 0 });
    // Si el grafo es más ancho que la pantalla, lleva a la vista lo resaltado.
    const t = tira.current;
    const xs = highlight ? [...highlight].flatMap((id) => layout.pos.get(id)?.x ?? []) : [];
    if (t && xs.length && !enCanvas) t.scrollTo({ left: Math.max(0, Math.min(...xs) * geo.s - PAD), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [highlight, layout, enCanvas]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!focusNode) setSaltos(0); }, [focusNode]);

  const pulsar = (id: string) => {
    if (esGrupo(id)) setAbiertos((s) => new Set(s).add(id));
    else onNode(focusNode === id ? null : id);
  };
  const pulsarCanvas = (e: React.MouseEvent) => {
    if (arrastrado.current) return;
    const u = aUnidades(e.clientX, e.clientY);
    const x = (u.x - view.x) / view.k, y = (u.y - view.y) / view.k;
    for (const [id, p] of layout.pos) if (x >= p.x && x <= p.x + NW && y >= p.y && y <= p.y + NH && !hide(id)) { pulsar(id); return; }
  };

  const etiqueta = vis?.resumido
    ? L(`Grafo de ataque resumido: ${graph.nodes.length} de ${completo.nodes.length} nodos`, `Summarised attack graph: ${graph.nodes.length} of ${completo.nodes.length} nodes`)
    : L(`Grafo de ataque: ${graph.nodes.length} nodos, ${graph.edges.length} aristas, ${cuenta(entero.total)} rutas`, `Attack graph: ${graph.nodes.length} nodes, ${graph.edges.length} edges, ${cuenta(entero.total)} paths`);
  const nota = vis?.resumido
    ? L(`Lo esencial: ${graph.nodes.length} de ${completo.nodes.length.toLocaleString('es-ES')} nodos, los de las ${vis.rutas} rutas más cortas. Elige otra ruta en la lista para verla aquí.`,
      `The essentials: ${graph.nodes.length} of ${completo.nodes.length.toLocaleString('en-GB')} nodes, those of the ${vis.rutas} shortest paths. Pick another path in the list to see it here.`)
    : agr && agr.grupos.size
      ? L('Agrupado por segmento de red, dominio o tipo. Pulsa un grupo para abrirlo. Los objetivos y los puntos de estrangulamiento van siempre sueltos.', 'Grouped by network segment, domain or type. Select a group to open it. Targets and choke points always stand alone.')
      : agr ? L('No hay nada que agrupar: cada nodo está en un segmento distinto o es importante por sí mismo.', 'Nothing to group: each node is in a different segment or matters on its own.')
        : enCanvas ? L(`${graph.nodes.length.toLocaleString('es-ES')} nodos. Acércate con Ctrl + rueda o pellizcando. Con teclado o lector de pantalla, usa la vista Tabla.`, `${graph.nodes.length.toLocaleString('en-GB')} nodes. Zoom with Ctrl + wheel or by pinching. With a keyboard or screen reader, use the Table view.`) : null;
  const abiertosAqui = agr ? [...agr.grupos.values()].filter((g) => abiertos.has(g.id)) : [];
  const ruta = { w: enCanvas && caja.w ? caja.w / geo.s : layout.width, h: enCanvas && caja.h ? caja.h / geo.s : layout.height };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="max-w-full overflow-x-auto">
          <Segmented<Modo> label={L('Vista del grafo', 'Graph view')} value={modo} onChange={setModo} options={[
            ...(grande ? [{ value: 'esencial' as const, label: L('Esencial', 'Essentials') }] : []),
            { value: 'completo', label: L('Completo', 'Full') }, { value: 'agrupado', label: L('Agrupado', 'Grouped') }, { value: 'tabla', label: L('Tabla', 'Table') },
          ]} />
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-2xl bg-surface p-1 shadow-sm ring-1 ring-hairline-strong" role="group" aria-label={L('Herramientas del grafo', 'Graph tools')}>
          {focusNode && ([1, 2] as const).map((n) => (
            <button key={n} type="button" className="graph-tool w-auto px-2.5 text-xs font-medium" aria-pressed={saltos === n} title={L('Ver solo lo que está cerca de este nodo', 'See only what is close to this node')} onClick={() => setSaltos(saltos === n ? 0 : n)}>
              {n === 1 ? L('A 1 salto', '1 hop away') : L('A 2 saltos', '2 hops away')}
            </button>
          ))}
          {highlight && modo !== 'tabla' && (
            <button type="button" className="graph-tool w-auto gap-1.5 px-2.5 text-xs font-medium" aria-pressed={only} onClick={() => { const next = !only; setOnly(next); setView(next || enCanvas ? fitTo(highlight) : { k: 1, x: 0, y: 0 }); }}>
              <Focus className="size-3.5" />{L('Solo esta ruta', 'This path only')}
            </button>
          )}
          <button type="button" className="graph-tool" aria-label={L('Acercar', 'Zoom in')} title={L('Acercar (Ctrl + rueda)', 'Zoom in (Ctrl + wheel)')} disabled={modo === 'tabla' || view.k >= kMax} onClick={() => zoomAt(1.3)}><ZoomIn className="size-4" /></button>
          <button type="button" className="graph-tool" aria-label={L('Alejar', 'Zoom out')} title={L('Alejar', 'Zoom out')} disabled={modo === 'tabla' || view.k <= 1} onClick={() => zoomAt(1 / 1.3)}><ZoomOut className="size-4" /></button>
          <button type="button" className="graph-tool" aria-label={L('Ajustar a la vista', 'Fit to view')} title={L('Ajustar a la vista', 'Fit to view')} disabled={modo === 'tabla' || view.k === 1} onClick={() => setView({ k: 1, x: 0, y: 0 })}><Maximize2 className="size-4" /></button>
        </div>
      </div>
      {nota && modo !== 'tabla' && <p className="text-xs leading-snug text-ink-3" data-testid={vis?.resumido ? 'grafo-resumido' : 'grafo-nota'}>{nota}</p>}
      {abiertosAqui.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
          {L('Grupos abiertos:', 'Open groups:')}
          {abiertosAqui.map((g) => (
            <button key={g.id} type="button" className="chip transition-transform active:scale-[0.97]" aria-label={L(`Cerrar el grupo ${g.label}`, `Close group ${g.label}`)} onClick={() => setAbiertos((s) => { const n = new Set(s); n.delete(g.id); return n; })}>{g.label}<X /></button>
          ))}
        </div>
      )}
      {modo === 'tabla' ? <TablaGrafo graph={completo} focusNode={focusNode} onNode={onNode} /> : (
        <div className="relative">
          <div ref={tira} className="overflow-x-auto overscroll-x-contain">
          <div ref={box} className={`overflow-hidden ${view.k > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`} style={{ touchAction: view.k > 1 ? 'none' : 'pan-x pan-y', minWidth: graph.nodes.length > MAX_NODOS_GRAFO ? undefined : layout.width * ESCALA_MIN, height: enCanvas ? 'min(70vh, 620px)' : undefined }}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={enCanvas ? pulsarCanvas : undefined} data-zoom={view.k.toFixed(2)}>
            {enCanvas
              ? <GrafoCanvas graph={graph} trazado={layout} vista={view} geo={geo} ancho={caja.w} alto={caja.h} resaltado={highlight} oculto={hide} estrechos={estrechos} foco={focusNode} etiqueta={etiqueta} />
              : (
                <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="h-auto w-full select-none" role="group" aria-label={etiqueta}>
                  <defs>
                    {([['arr', 'ink-4'], ['arr-hot', 'alta'], ['arr-sel', 'accent']] as const).map(([id, color]) => (
                      <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9 z" fill={`var(--color-${color})`} /></marker>
                    ))}
                  </defs>
                  {layout.xSinRuta !== null && !only && (
                    <text x={layout.xSinRuta} y={14} fill="var(--color-ink-3)" fontSize={11}>{L('Sin ruta desde el origen', 'No path from the start')}</text>
                  )}
                  <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`} style={{ transition: pointers.current.size ? 'none' : 'transform 220ms cubic-bezier(0.32, 0.72, 0, 1)' }}>
                    <g fill="none">
                      {graph.edges.filter((e) => !hide(e.id)).map((e) => {
                        const p = curva(layout.pos.get(e.from)!, layout.pos.get(e.to)!);
                        const sel = highlight?.has(e.id);
                        const hot = estrechos.has(e.id);
                        const stroke = sel ? 'var(--color-accent)' : hot ? 'var(--color-alta)' : 'var(--color-ink-4)';
                        return (
                          <path key={e.id} d={`M${p[0]} ${p[1]} C${p[2]} ${p[3]}, ${p[4]} ${p[5]}, ${p[6]} ${p[7]}`} className={`g-edge ${sel ? 'path-flow' : ''}`} stroke={stroke} strokeWidth={sel ? 2.25 : hot ? 1.75 : 1.25} strokeDasharray={e.manual ? '4 4' : undefined}
                            markerEnd={`url(#${sel ? 'arr-sel' : hot ? 'arr-hot' : 'arr'})`} opacity={dim(e.id) ? 0.14 : 1}>
                            <title>{e.techniques.join(' · ')}{e.manual ? L(' (relación conocida)', ' (known relationship)') : ''} · {Math.round(e.probability * 100)} %</title>
                          </path>
                        );
                      })}
                    </g>
                    {graph.nodes.filter((n) => !hide(n.id)).map((n) => {
                      const p = layout.pos.get(n.id)!;
                      const Icon = ICON[n.type] ?? Server;
                      const grupo = agr?.grupos.get(n.id);
                      const choke = estrechos.has(n.id);
                      const sel = highlight?.has(n.id);
                      const focused = focusNode === n.id;
                      const ring = focused || sel ? 'var(--color-accent)' : choke ? 'var(--color-alta)' : n.crown ? 'color-mix(in oklab, var(--color-accent) 45%, transparent)' : 'var(--color-hairline-strong)';
                      const count = graph.nodePathCount[n.id] ?? 0;
                      const [l1, l2] = wrapLabel(n.label, n.crown ? 21 : 24);
                      return (
                        <g key={n.id} className="g-node cursor-pointer" opacity={dim(n.id) ? 0.28 : 1} onClick={() => { if (!arrastrado.current) pulsar(n.id); }}
                          role="button" tabIndex={0} aria-label={`${n.label}${grupo ? L(`, grupo de ${grupo.nodos.length} nodos: abrir`, `, group of ${grupo.nodos.length} nodes: open`) : ''}${n.crown ? L(', objetivo', ', target') : ''}${choke ? L(', punto de estrangulamiento', ', choke point') : ''}`}
                          onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pulsar(n.id); } }}>
                          {grupo && <rect x={p.x + 5} y={p.y + 5} width={NW} height={NH} rx={12} fill="var(--color-surface)" stroke="var(--color-hairline-strong)" />}
                          <rect x={p.x} y={p.y} width={NW} height={NH} rx={12} fill={esOrigen(n) ? 'var(--color-surface-3)' : 'var(--color-surface-2)'} stroke={ring} strokeWidth={focused || choke || sel ? 1.75 : 1} />
                          {grupo ? <Boxes x={p.x + 12} y={p.y + NH / 2 - 9} width={18} height={18} color="var(--color-ink-2)" strokeWidth={1.75} />
                            : <Icon x={p.x + 12} y={p.y + NH / 2 - 9} width={18} height={18} color={n.crown ? 'var(--color-accent)' : choke ? 'var(--color-alta)' : 'var(--color-ink-2)'} strokeWidth={1.75} />}
                          <title>{n.label}</title>
                          <text x={p.x + 40} y={p.y + (l2 ? 19 : 26)} fill="var(--color-ink)" fontSize={12} fontWeight={500}>
                            {l1}
                            {l2 && <tspan x={p.x + 40} dy={14}>{l2}</tspan>}
                          </text>
                          <text x={p.x + 40} y={p.y + (l2 ? 52 : 44)} fill={choke ? 'var(--color-alta)' : 'var(--color-ink-3)'} fontSize={10.5}>
                            {esOrigen(n) ? L('Origen de las rutas', 'Where paths start')
                              : grupo ? L(`${grupo.nodos.length} nodos · ${grupo.enRuta} en rutas`, `${grupo.nodos.length} nodes · ${grupo.enRuta} on paths`)
                                : choke ? L(`Estrangulamiento · ${cuenta(count)} rutas`, `Choke point · ${cuenta(count)} paths`)
                                  : n.crown ? L('Objetivo', 'Target') : n.entry ? L('Punto de entrada', 'Entry point')
                                    : count ? L(`En ${plural(count, 'ruta', 'rutas')}`, `On ${plural(count, 'path', 'paths')}`) : L(`Criticidad ${n.criticality}/5`, `Criticality ${n.criticality}/5`)}
                          </text>
                          {n.crown && <Crown x={p.x + NW - 22} y={p.y + 8} width={13} height={13} color="var(--color-accent)" strokeWidth={2} />}
                        </g>
                      );
                    })}
                  </g>
                </svg>
              )}
          </div>
          </div>
          {view.k > 1 && graph.nodes.length > 40 && (
            <Minimapa graph={graph} trazado={layout} vista={view} resaltado={highlight} visible={{ x: -geo.ox / geo.s, y: -geo.oy / geo.s, ...ruta }}
              alMover={(cx, cy) => setView((v) => ({ ...v, x: layout.width / 2 - cx * v.k, y: layout.height / 2 - cy * v.k }))} />
          )}
        </div>
      )}
    </div>
  );
}

/** El mismo grafo como tabla: con teclado, con lector de pantalla o para buscar un nombre. */
function TablaGrafo({ graph, focusNode, onNode }: { graph: GraphAnalysis; focusNode: string | null; onNode: (id: string | null) => void }) {
  const L = useL();
  const caja = useRef<HTMLDivElement>(null);
  const cuerpo = useRef<HTMLTableSectionElement>(null);
  const [q, setQ] = useState('');
  const filas = useMemo(() => {
    const nombre = new Map(graph.nodes.map((n) => [n.id, n.label]));
    const sale = new Map<string, string[]>(), entra = new Map<string, string[]>();
    for (const e of graph.edges) {
      (sale.get(e.from) ?? sale.set(e.from, []).get(e.from)!).push(nombre.get(e.to)!);
      (entra.get(e.to) ?? entra.set(e.to, []).get(e.to)!).push(nombre.get(e.from)!);
    }
    return graph.nodes.map((n) => ({ n, rutas: esOrigen(n) ? graph.total : graph.nodePathCount[n.id] ?? 0, de: entra.get(n.id) ?? [], a: sale.get(n.id) ?? [] }))
      .sort((x, y) => Number(esOrigen(y.n)) - Number(esOrigen(x.n)) || y.rutas - x.rutas || x.n.label.localeCompare(y.n.label, 'es'));
  }, [graph]);
  const vistas = useMemo(() => { const t = q.trim().toLowerCase(); return t ? filas.filter((f) => f.n.label.toLowerCase().includes(t)) : filas; }, [filas, q]);
  const v = useVentana(vistas.length, 48, caja, cuerpo);
  const lista = (l: string[]) => (l.length ? `${l.slice(0, 3).join(', ')}${l.length > 3 ? L(` y ${l.length - 3} más`, ` and ${l.length - 3} more`) : ''}` : '—');
  return (
    <div className="flex flex-col gap-2" data-testid="grafo-tabla">
      <input type="search" className="field max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Buscar un nodo…', 'Find a node…')} aria-label={L('Buscar un nodo', 'Find a node')} />
      <div ref={caja} tabIndex={0} role="region" aria-label={L('Nodos del grafo de ataque', 'Attack graph nodes')} className="max-h-[520px] overflow-auto rounded-xl bg-surface shadow-[inset_0_0_0_1px_var(--color-hairline)]">
        <table className="table" aria-rowcount={v.activa ? vistas.length + 1 : undefined}>
          <thead><tr><th>{L('Nodo', 'Node')}</th><th>{L('Papel', 'Role')}</th><th className="text-right">{L('Rutas', 'Paths')}</th><th>{L('Se llega desde', 'Reached from')}</th><th>{L('Lleva a', 'Leads to')}</th></tr></thead>
          <tbody ref={cuerpo}>
            {v.arriba > 0 && <tr aria-hidden="true" data-hueco="1" style={{ height: v.arriba }}><td colSpan={5} className="p-0" /></tr>}
            {vistas.slice(v.inicio, v.fin).map(({ n, rutas, de, a }, i) => (
              <tr key={n.id} aria-rowindex={v.activa ? v.inicio + i + 2 : undefined}>
                <td className="min-w-[11rem]"><button type="button" className="text-left font-medium underline decoration-hairline-strong underline-offset-4" aria-pressed={focusNode === n.id} onClick={() => onNode(focusNode === n.id ? null : n.id)}>{n.label}</button></td>
                <td className="text-ink-2">{esOrigen(n) ? L('Origen', 'Start') : n.crown ? <span className="inline-flex items-center gap-1 text-accent"><Crown className="size-3.5" />{L('Objetivo', 'Target')}</span> : n.entry ? L('Punto de entrada', 'Entry point') : assetTypeLabel(n.type as Exclude<GraphNode['type'], 'internet' | 'origen'>)}</td>
                <td className="num text-right">{cuenta(rutas)}</td>
                <td className="min-w-[12rem] text-xs text-ink-2">{lista(de)}</td>
                <td className="min-w-[12rem] text-xs text-ink-2">{lista(a)}</td>
              </tr>
            ))}
            {v.abajo > 0 && <tr aria-hidden="true" data-hueco="1" style={{ height: v.abajo }}><td colSpan={5} className="p-0" /></tr>}
            {vistas.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-ink-3">{L('Ningún nodo coincide.', 'No node matches.')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
