/* Adapted from Pin UI (MIT) — «Dynamic Drop Zone», github.com/shadcn-labs/Pin-UI.
 *
 * La zona para soltar ficheros de toda la herramienta. En reposo, marcos discontinuos concéntricos; al traer un
 * fichero encima se vuelve un túnel que se inclina hacia el puntero; al soltarlo se cierra, y enseña que está leyendo
 * y que ha terminado.
 *
 * Cambios sobre el original: sin fichero de demostración, ancho fluido, los colores salen de los tokens, siempre
 * tiene un botón de verdad para quien no arrastra (teclado, móvil) y «leyendo» dura lo que dura la lectura, no un
 * tiempo fijo. Con movimiento reducido solo cambian los colores. */
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from 'motion/react';
import { CircleArrowDown, LoaderCircle } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useL } from '../i18n';
import { SPRING } from './ui';
import './zona-soltar.css';

type Fase = 'reposo' | 'encima' | 'cierra';
const MARCOS = 5;
/** Cuánto se hunde cada marco al traer un fichero: más juntos cuanto más dentro. */
const HONDO = [0.12, 0.34, 0.52, 0.66, 0.76];
const TIRA_X = 34, TIRA_Y = 18;
const CIERRE_MS = 260;

const VIRUTAS = [
  { a: 200, r: 1.05, s: 14, c: true, d: 3.0, t: 0 }, { a: 335, r: 1, s: 12, c: true, d: 2.6, t: 0.5 }, { a: 95, r: 1.02, s: 6, c: false, d: 2.3, t: 0.3 },
  { a: 20, r: 1.06, s: 15, c: true, d: 3.3, t: 1.0 }, { a: 260, r: 0.95, s: 5, c: false, d: 2.1, t: 1.3 }, { a: 145, r: 1.08, s: 12, c: true, d: 3.1, t: 1.7 },
];

function Marco({ i, fase, w, h, mx, my, quieto }: { i: number; fase: Fase; w: number; h: number; mx: MotionValue<number>; my: MotionValue<number>; quieto: boolean }) {
  const x = useTransform(mx, (v) => v * TIRA_X * HONDO[i]);
  const y = useTransform(my, (v) => v * TIRA_Y * HONDO[i]);
  const hundido = fase !== 'reposo' && !quieto;
  const m = 7 + i * 6;
  const f = (1 - HONDO[i]) * (fase === 'cierra' ? 0.8 : 1);
  const caja = hundido
    ? { left: (w - w * f) / 2, top: (h - h * f) / 2, width: w * f, height: h * f, borderRadius: Math.max(6, 18 * f + 4) }
    : { left: m, top: m, width: Math.max(0, w - m * 2), height: Math.max(0, h - m * 2), borderRadius: 18 - i * 2 };
  return (
    <motion.span
      className="pdz__marco" style={{ x, y, opacity: hundido ? 0.95 - i * 0.14 : 0.85 - i * 0.17 }}
      initial={false} animate={caja}
      transition={quieto ? { duration: 0 } : { ...SPRING, duration: 0.45, delay: hundido ? i * 0.014 : (MARCOS - i) * 0.014 }}
    />
  );
}

export interface ZonaSoltarProps {
  icono: ReactNode;
  titulo: ReactNode;
  detalle?: ReactNode;
  /** Texto del botón y nombre accesible del selector de ficheros. */
  boton: string;
  etiqueta: string;
  accept: string;
  /** Mientras es true, la zona dice que está leyendo y no acepta otro fichero. */
  ocupado?: boolean;
  compacta?: boolean;
  onFichero: (f: File) => void;
  /** Si se da, la zona admite varios ficheros a la vez y los entrega juntos. */
  onFicheros?: (fs: File[]) => void;
}

export function ZonaSoltar({ icono, titulo, detalle, boton, etiqueta, accept, ocupado = false, compacta = false, onFichero, onFicheros }: ZonaSoltarProps) {
  const L = useL();
  const quieto = useReducedMotion() ?? false;
  const [fase, setFase] = useState<Fase>('reposo');
  const ref = useRef<HTMLDivElement>(null);
  const dentro = useRef(0);
  const reloj = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [caja, setCaja] = useState({ w: 0, h: 0 });
  const mx = useSpring(useMotionValue(0), { stiffness: 220, damping: 26, mass: 0.6 });
  const my = useSpring(useMotionValue(0), { stiffness: 220, damping: 26, mass: 0.6 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => setCaja({ w: el.clientWidth, h: el.clientHeight });
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // Un fichero soltado fuera de la zona no debe sustituir la página (se perdería el sitio en el que estabas).
  useEffect(() => {
    const parar = (e: globalThis.DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', parar);
    window.addEventListener('drop', parar);
    return () => { window.removeEventListener('dragover', parar); window.removeEventListener('drop', parar); clearTimeout(reloj.current); };
  }, []);

  const seguir = (e: DragEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || quieto) return;
    mx.set(Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1)));
    my.set(Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1)));
  };
  const soltar = () => { dentro.current = 0; mx.set(0); my.set(0); };
  const traeFicheros = (e: DragEvent) => !ocupado && e.dataTransfer.types.includes('Files');

  const entregar = (fs: File[]) => { if (onFicheros) onFicheros(fs); else onFichero(fs[0]); };

  const hoyo = fase !== 'reposo';
  const abajo = Math.max(caja.w, 200) / 2, arriba = Math.max(caja.h, 100) / 2;
  return (
    <div
      ref={ref} className="pdz" data-fase={fase} data-ocupado={ocupado || undefined} data-compacta={compacta || undefined} aria-busy={ocupado}
      onDragEnter={(e) => { if (!traeFicheros(e)) return; e.preventDefault(); dentro.current++; seguir(e); setFase('encima'); }}
      onDragOver={(e) => { if (!traeFicheros(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; seguir(e); }}
      onDragLeave={() => { if (fase !== 'encima') return; if (--dentro.current <= 0) { soltar(); setFase('reposo'); } }}
      onDrop={(e) => {
        e.preventDefault();
        const fs = [...(e.dataTransfer.files ?? [])];
        soltar();
        if (!fs.length || ocupado) { setFase('reposo'); return; }
        setFase('cierra');
        reloj.current = setTimeout(() => setFase('reposo'), CIERRE_MS);
        entregar(fs);
      }}
    >
      <span aria-hidden="true" className="pdz__capa">
        {caja.w > 0 && Array.from({ length: MARCOS }, (_, i) => <Marco key={i} i={i} fase={fase} w={caja.w} h={caja.h} mx={mx} my={my} quieto={quieto} />)}
        {hoyo && !quieto && VIRUTAS.map((v, i) => {
          const g = (v.a * Math.PI) / 180, g2 = g + Math.PI / 4;
          return (
            <motion.i
              key={i} className="pdz__viruta" style={{ width: v.s, height: v.s, borderRadius: v.c ? 4 : 99 }}
              animate={{ x: [Math.cos(g) * abajo * v.r, Math.cos(g2) * abajo * 0.5, 0], y: [Math.sin(g) * arriba * v.r, Math.sin(g2) * arriba * 0.5, 0], opacity: [0, 0.8, 0], scale: [1, 0.7, 0.1], rotate: [0, 120, 300] }}
              transition={{ duration: v.d, delay: v.t, repeat: Infinity, ease: [0.55, 0, 0.85, 0.6], times: [0, 0.55, 1] }}
            />
          );
        })}
      </span>
      <div className="pdz__texto" inert={hoyo}>
        <span className="pdz__icono" aria-hidden="true">{ocupado ? <LoaderCircle className="motion-safe:animate-spin" /> : icono}</span>
        <div className="min-w-0">
          <p className="pdz__titulo">{ocupado ? L('Leyendo el fichero…', 'Reading the file…') : titulo}</p>
          {detalle && <p className="pdz__detalle">{detalle}</p>}
        </div>
        <label className={`btn btn-sm cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${ocupado ? 'opacity-50' : ''}`}>
          {boton}
          <input type="file" accept={accept} multiple={!!onFicheros} disabled={ocupado} className="sr-only" aria-label={etiqueta} onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) entregar(fs); }} />
        </label>
      </div>
      <AnimatePresence>
        {hoyo && (
          <motion.p
            className="pdz__suelta" aria-hidden="true"
            initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: fase === 'cierra' ? 0.4 : 1, scale: fase === 'cierra' ? 0.85 : 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={SPRING}
          >
            <CircleArrowDown className="size-5" />{(onFicheros ? L('Suelta los ficheros', 'Drop the files') : L('Suelta el fichero', 'Drop the file'))}
          </motion.p>
        )}
      </AnimatePresence>
      <p className="sr-only" aria-live="polite">{fase === 'encima' ? (onFicheros ? L('Suelta los ficheros', 'Drop the files') : L('Suelta el fichero', 'Drop the file')) : ''}</p>
    </div>
  );
}
