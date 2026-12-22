/* Constantes del motor. Deben coincidir EXACTAMENTE con backend/app/engine/prioritization.py
 * (lo comprueban frontend/src/engine/engine.test.ts y backend/tests/test_parity.py). */
import type { Band, ProfileId, SlaPolicy } from './types';

export const ENGINE_VERSION = '1.4.0';

export interface Weights { severidad: number; explotabilidad: number; criticidad: number; exposicion: number; proximidad: number }

/** Perfiles de ponderación. Cada uno suma 100 (lo comprueban las pruebas de los dos motores).
 * - defecto: equilibrio general entre severidad, explotación y negocio.
 * - ot: entornos industriales; pesa más la criticidad del proceso y la cercanía a la zona de control que el CVSS.
 * - banca: amenaza dirigida (DORA, TLPT): pesa más la explotación real y la exposición a Internet. */
export const PROFILES: Record<ProfileId, Weights> = {
  defecto: { severidad: 30, explotabilidad: 25, criticidad: 20, exposicion: 10, proximidad: 15 },
  ot: { severidad: 20, explotabilidad: 20, criticidad: 30, exposicion: 10, proximidad: 20 },
  banca: { severidad: 25, explotabilidad: 30, criticidad: 20, exposicion: 15, proximidad: 10 },
};
export const PROFILE_IDS: ProfileId[] = ['defecto', 'ot', 'banca'];
export const DEFAULT_PROFILE: ProfileId = 'defecto';
export const WEIGHTS = PROFILES.defecto;

/** Explotabilidad: KEV = 1; exploit público = 0,6; si no, EPSS. Se toma el máximo. */
export const EXPLOIT_PUBLIC_FLOOR = 0.6;
/** Proximidad: 1 − saltos / PROXIMITY_HOPS (0 a 4 o más saltos de un activo crítico). */
export const PROXIMITY_HOPS = 4;
/** Hallazgo confirmado (validado) en la fase de Validación. */
export const VALIDATED_BONUS = 5;
/** Hallazgo validado como no explotable: la puntuación se multiplica por este factor. */
export const NOT_EXPLOITABLE_FACTOR = 0.25;

export const BAND_THRESHOLDS: Array<[Band, number]> = [
  ['critica', 80],
  ['alta', 60],
  ['media', 40],
  ['baja', 0],
];

export const SLA_DAYS: Record<Band, number> = { critica: 3, alta: 14, media: 30, baja: 90 };

/** Políticas de plazos (días por banda). «estandar» es la de siempre. Las tres del ENS son una propuesta orientativa
 * según la categoría del sistema (Compliance Studio): el RD 311/2022 no fija días, pero exige más diligencia cuanto más
 * alta es la categoría (art. 40 y medidas op.exp.2 y op.exp.4). */
export const SLA_POLICIES: Record<SlaPolicy, Record<Band, number>> = {
  estandar: SLA_DAYS,
  ens_basica: { critica: 7, alta: 30, media: 60, baja: 120 },
  ens_media: { critica: 3, alta: 14, media: 30, baja: 90 },
  ens_alta: { critica: 2, alta: 7, media: 21, baja: 60 },
};
export const SLA_POLICY_IDS: SlaPolicy[] = ['estandar', 'ens_basica', 'ens_media', 'ens_alta'];
export const DEFAULT_SLA_POLICY: SlaPolicy = 'estandar';

export const BAND_LABEL: Record<Band, string> = { critica: 'Crítica', alta: 'Alta', media: 'Media', baja: 'Baja' };

/** Rutas que se listan (las más probables). El número total no tiene tope: se calcula aparte (grafo.ts). */
export const MAX_PATHS = 2000;
/** Pasos de la búsqueda de rutas: si se agotan, la lista se queda en las encontradas (siempre las más probables). */
export const MAX_PASOS_RUTAS = 40_000;
/** Pasos para recorrer las rutas simples dentro de los ciclos. Si no bastan, se cuentan solo las rutas más cortas. */
export const PRESUPUESTO_CICLOS = 200_000;
/** Tope de los recuentos en el JSON (2^53 − 1). */
export const MAX_CONTABLE = 9007199254740991;
/** Escala de los costes enteros con los que se ordenan las rutas por probabilidad. */
export const COSTE_ESCALA = 1_000_000;

/** Probabilidad de que un hallazgo dé el paso que promete. Es una estimación para comparar rutas, no una frecuencia. */
export const PROB_VALIDADO = 1;
export const PROB_KEV = 0.9;
export const PROB_EXPLOIT = 0.6;
export const PROB_MINIMA = 0.1;
/** Relación conocida que apunta el analista (arista manual). */
export const PROB_MANUAL = 0.8;
/** Un nodo o arista es punto de estrangulamiento si aparece en ≥ CHOKE_SHARE de las rutas (y en ≥ 2),
 * o si es paso obligado hacia ≥ CHOKE_SHARE de los objetivos alcanzables. */
export const CHOKE_SHARE = 0.4;
export const CHOKE_MIN_PATHS = 2;

export const INTERNET_ID = 'internet';
/** Identidades: el movimiento hacia o desde ellas no depende de los segmentos de red. */
export const TIPOS_IDENTIDAD: string[] = ['identidad', 'grupo', 'cuenta_servicio', 'plantilla'];
