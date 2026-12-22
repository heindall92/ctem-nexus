/* El grafo de ataque dibujado en un lienzo: con más de 300 nodos, los elementos SVG hacen que arrastrar vaya a tirones.
 * Solo dibuja; el zoom, el arrastre y la selección los lleva AttackGraph. La alternativa accesible es su vista de tabla. */
import { useEffect, useRef, useState } from 'react';
import type { GraphAnalysis } from '../engine/types';
import { curva, NH, NW, type Trazado } from '../lib/trazado';
import { wrapLabel } from '../lib/format';

export interface Vista { k: number; x: number; y: number }
export interface Geometria { s: number; ox: number; oy: number }

const VARS = { linea: '--color-ink-4', texto: '--color-ink', suave: '--color-ink-3', nodo: '--color-surface-2', origen: '--color-surface-3', fondo: '--color-surface', borde: '--color-hairline-strong', acento: '--color-accent', alta: '--color-alta' } as const;
type Colores = Record<keyof typeof VARS, string>;
function leerColores(el: HTMLElement): Colores {
  const cs = getComputedStyle(el);
  return Object.fromEntries(Object.entries(VARS).map(([k, v]) => [k, cs.getPropertyValue(v).trim() || '#888'])) as Colores;
}
/** Los colores salen de los tokens: se vuelven a leer si cambia el tema o el acento. */
function useColores(ref: React.RefObject<HTMLElement | null>): Colores | null {
  const [c, setC] = useState<Colores | null>(null);
  useEffect(() => {
    const leer = () => { if (ref.current) setC(leerColores(ref.current)); };
    leer();
    const o = new MutationObserver(leer);
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent', 'class'] });
    return () => o.disconnect();
  }, [ref]);
  return c;
}
function preparar(cv: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const c = cv.getContext('2d');
  c?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return c;
}

export function GrafoCanvas({ graph, trazado, vista, geo, ancho, alto, resaltado, oculto, estrechos, foco, etiqueta }: {
  graph: GraphAnalysis; trazado: Trazado; vista: Vista; geo: Geometria; ancho: number; alto: number;
  resaltado: ReadonlySet<string> | null; oculto: (id: string) => boolean; estrechos: ReadonlySet<string>; foco: string | null; etiqueta: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const col = useColores(ref);
  useEffect(() => {
    if (!ref.current || !col || !ancho || !alto) return;
    const id = requestAnimationFrame(() => {
      const c = ref.current && preparar(ref.current, ancho, alto);
      if (!c) return;
      const s = geo.s * vista.k;
      c.translate(geo.ox + vista.x * geo.s, geo.oy + vista.y * geo.s);
      c.scale(s, s);
      // Lo que se ve, en unidades del trazado: lo demás no se dibuja.
      const x0 = -(geo.ox + vista.x * geo.s) / s, y0 = -(geo.oy + vista.y * geo.s) / s, x1 = x0 + ancho / s, y1 = y0 + alto / s;
      const arista = (e: GraphAnalysis['edges'][number], color: string, grosor: number, alfa: number) => {
        const a = trazado.pos.get(e.from), b = trazado.pos.get(e.to);
        if (!a || !b) return;
        const p = curva(a, b);
        if (Math.max(p[0], p[2], p[4], p[6]) < x0 || Math.min(p[0], p[2], p[4], p[6]) > x1 || Math.max(p[1], p[3], p[5], p[7]) < y0 || Math.min(p[1], p[3], p[5], p[7]) > y1) return;
        c.globalAlpha = alfa; c.strokeStyle = color; c.lineWidth = Math.max(grosor, 0.6 / s);
        c.setLineDash(e.manual ? [4, 4] : []);
        c.beginPath(); c.moveTo(p[0], p[1]); c.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]); c.stroke();
      };
      const visibles = graph.edges.filter((e) => !oculto(e.id));
      for (const e of visibles) if (!resaltado?.has(e.id)) arista(e, estrechos.has(e.id) ? col.alta : col.linea, 1.25, resaltado ? 0.1 : 0.45);
      for (const e of visibles) if (resaltado?.has(e.id)) arista(e, col.acento, 2.5, 1);
      c.setLineDash([]);
      const conTexto = s * 12 >= 5;
      for (const n of graph.nodes) {
        const p = trazado.pos.get(n.id)!;
        if (oculto(n.id) || p.x > x1 || p.x + NW < x0 || p.y > y1 || p.y + NH < y0) continue;
        const sel = resaltado?.has(n.id) || foco === n.id, est = estrechos.has(n.id);
        c.globalAlpha = resaltado && !sel ? 0.28 : 1;
        c.fillStyle = n.type === 'internet' || n.type === 'origen' ? col.origen : col.nodo;
        c.strokeStyle = sel || n.crown ? col.acento : est ? col.alta : col.borde;
        c.lineWidth = Math.max(sel || est || n.crown ? 2 : 1, 0.75 / s);
        c.beginPath(); c.roundRect(p.x, p.y, NW, NH, 12); c.fill(); c.stroke();
        if (!conTexto) continue;
        const [l1, l2] = wrapLabel(n.label, 28);
        c.fillStyle = sel || n.crown ? col.acento : est ? col.alta : col.texto;
        c.font = '500 12px Geist, system-ui, sans-serif'; c.textBaseline = 'middle';
        c.fillText(l1, p.x + 14, p.y + (l2 ? NH / 2 - 8 : NH / 2));
        if (l2) c.fillText(l2, p.x + 14, p.y + NH / 2 + 8);
      }
      // De lejos los nombres no caben en las cajas: los de la ruta elegida van debajo, a tamaño fijo, sin pisarse.
      if (s * 12 < 9 && resaltado) {
        c.globalAlpha = 1;
        c.font = `500 ${11 / s}px Geist, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
        const puestos: Array<[number, number, number, number]> = [];
        const cajas = graph.nodes.filter((n) => resaltado.has(n.id)).sort((a, b) => Number(b.crown) - Number(a.crown));
        for (const n of cajas) {
          const p = trazado.pos.get(n.id)!;
          if (p.x > x1 || p.x + NW < x0 || p.y > y1 || p.y + NH < y0) continue;
          const t = n.label.length > 26 ? `${n.label.slice(0, 25)}…` : n.label;
          const w = c.measureText(t).width, h = 14 / s;
          const x = Math.min(x1 - w / 2 - 4 / s, Math.max(x0 + w / 2 + 4 / s, p.x + NW / 2));
          const y = [p.y + NH + 10 / s, p.y - 10 / s, p.y + NH + 25 / s, p.y - 25 / s].find((v) => !puestos.some(([a, b, an, al]) => Math.abs(a - x) < (an + w) / 2 + 4 / s && Math.abs(b - v) < (al + h) / 2));
          if (y === undefined) continue;
          puestos.push([x, y, w, h]);
          c.strokeStyle = col.fondo; c.lineWidth = 4 / s; c.strokeText(t, x, y);
          c.fillStyle = col.texto; c.fillText(t, x, y);
        }
        c.textAlign = 'start';
      }
      c.globalAlpha = 1;
    });
    return () => cancelAnimationFrame(id);
  }, [graph, trazado, vista, geo, ancho, alto, resaltado, oculto, estrechos, foco, col]);
  return <canvas ref={ref} role="img" aria-label={etiqueta} style={{ width: ancho, height: alto, display: 'block' }} data-testid="grafo-canvas" />;
}

const MINI_W = 168, MINI_H = 104;
/** Mapa pequeño con el encuadre actual; al pulsar o arrastrar, la vista va allí. Es un atajo: para el teclado están los botones. */
export function Minimapa({ graph, trazado, vista, visible, resaltado, alMover }: {
  graph: GraphAnalysis; trazado: Trazado; vista: Vista; /** Tamaño de lo visible con k = 1, en unidades del trazado. */ visible: { x: number; y: number; w: number; h: number };
  resaltado: ReadonlySet<string> | null; alMover: (cx: number, cy: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const col = useColores(ref);
  const s = Math.min((MINI_W - 8) / trazado.width, (MINI_H - 8) / trazado.height);
  const ox = (MINI_W - trazado.width * s) / 2, oy = (MINI_H - trazado.height * s) / 2;
  useEffect(() => {
    const c = ref.current && col && preparar(ref.current, MINI_W, MINI_H);
    if (!c || !col) return;
    for (const n of graph.nodes) {
      const p = trazado.pos.get(n.id)!;
      c.fillStyle = n.crown || resaltado?.has(n.id) ? col.acento : col.suave;
      c.fillRect(ox + p.x * s, oy + p.y * s, Math.max(2, NW * s), Math.max(1.5, NH * s));
    }
  }, [graph, trazado, resaltado, col, s, ox, oy]);
  const recorta = (v: number, max: number) => Math.max(0, Math.min(max, v));
  const izq = recorta(ox + ((visible.x - vista.x) / vista.k) * s, MINI_W), arr = recorta(oy + ((visible.y - vista.y) / vista.k) * s, MINI_H);
  const der = recorta(ox + ((visible.x + visible.w - vista.x) / vista.k) * s, MINI_W), aba = recorta(oy + ((visible.y + visible.h - vista.y) / vista.k) * s, MINI_H);
  const ir = (e: React.PointerEvent) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    alMover((e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s);
  };
  return (
    <div aria-hidden="true" data-testid="minimapa" className="glass absolute bottom-2 right-2 z-[2] cursor-crosshair touch-none overflow-hidden rounded-xl shadow-md ring-1 ring-hairline-strong"
      style={{ width: MINI_W, height: MINI_H }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); ir(e); }} onPointerMove={(e) => { if (e.buttons & 1) ir(e); }}>
      <canvas ref={ref} style={{ width: MINI_W, height: MINI_H, display: 'block' }} />
      <span className="absolute rounded-[3px] ring-2 ring-accent" style={{ left: izq, top: arr, width: Math.max(4, der - izq), height: Math.max(4, aba - arr) }} />
    </div>
  );
}
