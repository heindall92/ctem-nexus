/* Qué cambiaría con cada perfil de ponderación. Es calcular el motor una vez por perfil y quedarse con tres cifras:
 * con proyectos grandes se hace en el Worker, y a la página solo vuelven las cifras (sin DOM). */
import { PROFILE_IDS } from './constants';
import { prioritize } from './engine';
import type { Band, EngineInput, ProfileId } from './types';

export interface CifrasPerfil { indice: number; criticos: number; /** Hallazgos que cambian de banda respecto al perfil en uso. */ cambian: number }
export type ComparacionPerfiles = Record<ProfileId, CifrasPerfil>;

export function compararPerfiles(input: EngineInput): ComparacionPerfiles {
  const resultados = PROFILE_IDS.map((profile) => prioritize({ ...input, profile }));
  const actual = new Map<string, Band>(resultados[PROFILE_IDS.indexOf(input.profile ?? 'defecto')].scored.map((x) => [x.id, x.band]));
  return Object.fromEntries(resultados.map(({ scored, summary }, i) => {
    let criticos = 0, cambian = 0;
    for (const x of scored) { if (x.band === 'critica') criticos++; if (actual.get(x.id) !== x.band) cambian++; }
    return [PROFILE_IDS[i], { indice: summary.exposureIndex, criticos, cambian }];
  })) as ComparacionPerfiles;
}
