/* Persistencia del proyecto en IndexedDB.
 *
 * Hasta la 1.2.1 el proyecto iba en localStorage, que tiene un tope de unos 5 MB por origen: un Nessus mediano
 * (6.000 hallazgos) lo superaba, el guardado fallaba en silencio y al recargar no quedaba nada. IndexedDB admite
 * cientos de MB y guarda el objeto tal cual (clonado estructurado), sin pasar por JSON.
 *
 * Sin dependencias y sin DOM: se prueba en Node con fake-indexeddb. Los ajustes siguen en localStorage. */

export const DB_NOMBRE = 'ctem-nexus';
/** 2: los proyectos grandes van en trozos. Una versión anterior de la herramienta no puede abrirla, y así no los pisa. */
export const DB_VERSION = 2;
const ALMACEN = 'datos';
const CLAVE_PROYECTO = 'proyecto';
/** Sal de la llave con la que está cifrado el proyecto. No existe si está en claro. */
const CLAVE_MARCA = 'marca';

/** Dónde vive el proyecto: IndexedDB (normal), localStorage (navegador sin IndexedDB) o memoria (nada persiste). */
export type Almacen = 'indexeddb' | 'local' | 'memoria';

export interface EstadoGuardado {
  /** cargando: aún no se ha leído lo guardado; guardando: hay cambios en cola; error: el último intento falló. */
  estado: 'cargando' | 'guardado' | 'guardando' | 'error';
  almacen: Almacen;
  /** Fecha ISO del último guardado correcto. */
  en: string | null;
  /** Motivo legible del último fallo. */
  motivo?: string;
  /** El navegador ha concedido almacenamiento persistente (no lo borra por falta de espacio). */
  persistente?: boolean;
}

type Fabrica = Pick<IDBFactory, 'open'>;
const fabrica = (): Fabrica | null => {
  try { return (globalThis as { indexedDB?: IDBFactory }).indexedDB ?? null; } catch { return null; }
};

let conexion: Promise<IDBDatabase> | null = null;

/** Abre (y crea si hace falta) la base de datos. Rechaza si el navegador no tiene IndexedDB o la bloquea. */
export function abrir(idb: Fabrica | null = fabrica()): Promise<IDBDatabase> {
  if (conexion) return conexion;
  if (!idb) return Promise.reject(new Error('IndexedDB no disponible'));
  conexion = new Promise<IDBDatabase>((ok, ko) => {
    let pet: IDBOpenDBRequest;
    try { pet = idb.open(DB_NOMBRE, DB_VERSION); } catch (e) { ko(e); return; }
    pet.onupgradeneeded = () => { if (!pet.result.objectStoreNames.contains(ALMACEN)) pet.result.createObjectStore(ALMACEN); };
    pet.onsuccess = () => {
      const db = pet.result;
      // Si otra pestaña actualiza la versión, se cierra esta conexión y la próxima operación abre otra.
      db.onversionchange = () => { db.close(); conexion = null; };
      ok(db);
    };
    pet.onerror = () => ko(pet.error ?? new Error('No se pudo abrir IndexedDB'));
    pet.onblocked = () => ko(new Error('IndexedDB bloqueada por otra pestaña'));
  });
  conexion.catch(() => { conexion = null; });
  return conexion;
}

/** Cierra la conexión (pruebas y borrado completo). */
export async function cerrar(): Promise<void> {
  if (!conexion) return;
  try { (await conexion).close(); } catch { /* ya cerrada */ }
  conexion = null;
}

function operacion<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T> {
  return abrir().then((db) => new Promise<T>((ok, ko) => {
    let resultado: T;
    const tx = db.transaction(ALMACEN, modo);
    const pet = fn(tx.objectStore(ALMACEN));
    if (pet) pet.onsuccess = () => { resultado = pet.result as T; };
    // Se resuelve al terminar la transacción, no la petición: solo entonces está escrito de verdad.
    tx.oncomplete = () => ok(resultado);
    tx.onerror = () => ko(tx.error ?? new Error('Error de IndexedDB'));
    tx.onabort = () => ko(tx.error ?? new Error('Transacción cancelada'));
  }));
}

/* Un proyecto grande se guarda por partes: el resto del proyecto por un lado y los hallazgos en trozos. Guardar 50.000
 * hallazgos de una vez copia todo en una sola tarea y para la página, y casi siempre ha cambiado uno o ninguno. Cada
 * escritura lleva un sello: si lo que hay en el disco es lo último que esta pestaña leyó o escribió, solo se escriben los
 * trozos que han cambiado; si lo ha tocado otra pestaña, se escriben todos. Todo va en una transacción: o entra entero o
 * no entra nada. */
export const TROZO_GUARDADO = 2000;
const CLAVE_TROZOS = 'trozos';
const claveTrozo = (i: number) => `hallazgos:${i}`;
interface Indice { n: number; sello: string }
/** Lo que hay en el disco según la última lectura o escritura de esta pestaña. El estado es inmutable: basta comparar referencias. */
let conocido: { sello: string; findings: unknown[] } | null = null;

const enTrozos = (p: unknown): p is { findings: unknown[] } =>
  !!p && typeof p === 'object' && Array.isArray((p as { findings?: unknown }).findings) && (p as { findings: unknown[] }).findings.length > TROZO_GUARDADO;

function trozoIgual(a: unknown[], b: unknown[], i: number): boolean {
  const desde = i * TROZO_GUARDADO, hasta = Math.min(desde + TROZO_GUARDADO, Math.max(a.length, b.length));
  for (let k = desde; k < hasta; k++) if (a[k] !== b[k]) return false;
  return true;
}

export function leerProyecto(): Promise<unknown> {
  return abrir().then((db) => new Promise<unknown>((ok, ko) => {
    const tx = db.transaction(ALMACEN, 'readonly');
    const s = tx.objectStore(ALMACEN);
    let proyecto: unknown = null;
    let indice: Indice | undefined;
    const trozos: unknown[] = [];
    s.get(CLAVE_PROYECTO).onsuccess = (e) => { proyecto = (e.target as IDBRequest).result ?? null; };
    s.get(CLAVE_TROZOS).onsuccess = (e) => {
      indice = (e.target as IDBRequest).result as Indice | undefined;
      for (let i = 0; i < (indice?.n ?? 0); i++) s.get(claveTrozo(i)).onsuccess = (x) => { trozos[i] = (x.target as IDBRequest).result; };
    };
    tx.oncomplete = () => {
      if (!indice) { ok(proyecto); return; }
      if (trozos.length !== indice.n || !trozos.every(Array.isArray)) { ko(new Error('Al proyecto guardado le falta una parte')); return; }
      const findings = (trozos as unknown[][]).flat();
      // Si ya se conocía este sello, valen las referencias que tiene el estado, no las de esta copia.
      if (conocido?.sello !== indice.sello) conocido = { sello: indice.sello, findings };
      ok({ ...(proyecto as object), findings });
    };
    tx.onerror = () => ko(tx.error ?? new Error('Error de IndexedDB'));
    tx.onabort = () => ko(tx.error ?? new Error('Transacción cancelada'));
  }));
}

/** Otra pestaña ha activado, quitado o cambiado el cifrado: escribir desde esta desharía ese cambio. */
export class ErrorOtraLlave extends Error {
  constructor() { super('otra llave'); this.name = 'ErrorOtraLlave'; }
}

/**
 * Escribe el proyecto y, en la misma transacción, la sal de su llave (`marca`, null si va en claro). Con `esperada`
 * comprueba antes que nadie haya cambiado el cifrado: una pestaña abierta desde antes de cifrar no puede volver a
 * dejar el proyecto en claro.
 */
export function escribirProyecto(proyecto: unknown, marca: string | null = null, esperada?: string | null): Promise<void> {
  return abrir().then((db) => new Promise<void>((ok, ko) => {
    const tx = db.transaction(ALMACEN, 'readwrite');
    const s = tx.objectStore(ALMACEN);
    let fallo: unknown = null;
    let escrito: typeof conocido = null;
    const actual = s.get(CLAVE_MARCA);
    const previo = s.get(CLAVE_TROZOS);
    previo.onsuccess = () => {
      try {
        if (esperada !== undefined && ((actual.result as string | undefined) ?? null) !== esperada) throw new ErrorOtraLlave();
        const antes = previo.result as Indice | undefined;
        const n = enTrozos(proyecto) ? Math.ceil(proyecto.findings.length / TROZO_GUARDADO) : 0;
        // Los trozos que sobran se borran siempre: al cifrar no puede quedar nada en claro.
        for (let i = n; i < (antes?.n ?? 0); i++) s.delete(claveTrozo(i));
        if (enTrozos(proyecto)) {
          const { findings } = proyecto;
          const base = antes && conocido?.sello === antes.sello ? conocido.findings : null;
          escrito = { sello: `${Date.now()}-${Math.random()}`, findings };
          s.put({ ...proyecto, findings: [] }, CLAVE_PROYECTO);
          s.put({ n, sello: escrito.sello } satisfies Indice, CLAVE_TROZOS);
          // De uno en uno: cada copia es una tarea corta y la página responde entre medias.
          const seguir = (desde: number) => {
            let i = desde;
            while (i < n && base && trozoIgual(base, findings, i)) i++;
            if (i >= n) return;
            s.put(findings.slice(i * TROZO_GUARDADO, (i + 1) * TROZO_GUARDADO), claveTrozo(i)).onsuccess = () => {
              try { seguir(i + 1); } catch (e) { fallo = e; tx.abort(); }
            };
          };
          seguir(0);
        } else {
          s.put(proyecto, CLAVE_PROYECTO);
          s.delete(CLAVE_TROZOS);
        }
        if (marca === null) s.delete(CLAVE_MARCA); else s.put(marca, CLAVE_MARCA);
      } catch (e) { fallo = e; tx.abort(); }
    };
    tx.oncomplete = () => { conocido = escrito; ok(); };
    tx.onerror = () => ko(fallo ?? tx.error ?? new Error('Error de IndexedDB'));
    tx.onabort = () => ko(fallo ?? tx.error ?? new Error('Transacción cancelada'));
  }));
}

export const borrarProyecto = (): Promise<void> => operacion<void>('readwrite', (s) => { s.clear(); });

/** Explicación de un fallo de guardado, sin jerga. */
export function motivoDe(e: unknown, lang: 'es' | 'en' = 'es'): string {
  const nombre = (e as { name?: string } | null)?.name ?? '';
  const msg = (e as { message?: string } | null)?.message ?? String(e ?? '');
  if (nombre === 'QuotaExceededError' || /quota/i.test(msg)) {
    return lang === 'en' ? 'the browser has no storage space left for this site' : 'el navegador no tiene más espacio para esta web';
  }
  if (nombre === 'ErrorOtraLlave') {
    return lang === 'en' ? 'another tab has changed this project’s encryption. Export your changes from here and reload' : 'otra pestaña ha cambiado el cifrado de este proyecto. Exporta desde aquí tus cambios y recarga';
  }
  if (/no disponible|not available/i.test(msg)) {
    return lang === 'en' ? 'this browser does not allow saving data here (private mode or blocked storage)' : 'este navegador no permite guardar datos aquí (modo privado o almacenamiento bloqueado)';
  }
  if (/bloqueada|blocked/i.test(msg)) {
    return lang === 'en' ? 'another tab with CTEM-Nexus is blocking the storage' : 'otra pestaña con CTEM-Nexus está bloqueando el almacenamiento';
  }
  return lang === 'en' ? `storage error (${nombre || msg})` : `error del almacenamiento (${nombre || msg})`;
}

/** Pide almacenamiento persistente: el navegador no lo borrará al quedarse sin espacio. */
export async function pedirPersistencia(): Promise<boolean> {
  try {
    const sm = (globalThis as { navigator?: { storage?: StorageManager } }).navigator?.storage;
    if (!sm?.persist) return false;
    if (sm.persisted && (await sm.persisted())) return true;
    return await sm.persist();
  } catch { return false; }
}

/** Uso y cuota del almacenamiento del sitio, si el navegador lo dice. */
export async function espacio(): Promise<{ usado: number; cuota: number } | null> {
  try {
    const sm = (globalThis as { navigator?: { storage?: StorageManager } }).navigator?.storage;
    if (!sm?.estimate) return null;
    const e = await sm.estimate();
    return typeof e.usage === 'number' && typeof e.quota === 'number' ? { usado: e.usage, cuota: e.quota } : null;
  } catch { return null; }
}
