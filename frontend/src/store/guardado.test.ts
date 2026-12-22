/* Guardado del proyecto en IndexedDB: migración desde localStorage, recarga, edición durante la carga y fallos
 * visibles. En Node no hay IndexedDB: fake-indexeddb la implementa en memoria, una base nueva por prueba. */
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Finding } from '../engine/types';
import type { Project } from '../engine/io';

const KEY = 'ctem-nexus:v1';
const KEY_AJUSTES = 'ctem-nexus:ajustes';

const hallazgo = (i: number): Finding => ({
  id: `H-${i}`, title: `Hallazgo ${i}`, kind: 'cve', cve: `CVE-2025-${10000 + i}`, cvss: 7, epss: 0.1, kev: false, exploitPublic: false,
  assetId: 'A-1', status: 'abierto', remediation: 'generic', description: 'x'.repeat(400), evidence: 'y'.repeat(300), detectedAt: '2026-10-01',
});
const proyecto = (n: number, name = 'Proyecto de prueba'): Project => ({
  format: 'ctem-nexus', version: 1, name, demo: false, edges: [], ranges: [],
  assets: [{ id: 'A-1', name: 'Servidor', type: 'servidor', ip: '10.0.0.1', owner: 'TI', criticality: 3, internetExposed: false, tags: [] }],
  findings: Array.from({ length: n }, (_, i) => hallazgo(i)),
});
const SECRETO = 'SRV-SECRETO-01';
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Carga los módulos desde cero (estado, almacenamiento y conexión nuevos), con lo que haya en localStorage antes. */
async function arrancar(antes?: (s: typeof import('../lib/storage')) => void) {
  vi.resetModules();
  const storage = await import('../lib/storage');
  antes?.(storage);
  const persistencia = await import('../lib/persistencia');
  const store = await import('./store');
  return { storage, persistencia, store, useStore: store.useStore };
}

beforeEach(() => { (globalThis as { indexedDB?: IDBFactory }).indexedDB = new IDBFactory(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('persistencia en IndexedDB', () => {
  it('escribe, lee y borra el proyecto tal cual', async () => {
    const { persistencia: p } = await arrancar();
    expect(await p.leerProyecto()).toBeNull();
    const pr = proyecto(3);
    await p.escribirProyecto(pr);
    expect(await p.leerProyecto()).toEqual(pr);
    await p.borrarProyecto();
    expect(await p.leerProyecto()).toBeNull();
  });

  it('guarda un proyecto de 20.000 hallazgos (unos 20 MB: localStorage no pasa de 5)', async () => {
    const { persistencia: p } = await arrancar();
    const grande = proyecto(20000);
    expect(JSON.stringify(grande).length).toBeGreaterThan(15 * 1024 * 1024);
    await p.escribirProyecto(grande);
    expect(((await p.leerProyecto()) as Project).findings).toHaveLength(20000);
  });

  describe('proyectos grandes, por partes', () => {
    /** Todo lo que hay en la base, en crudo. */
    const crudo = async (p: typeof import('../lib/persistencia')) => {
      const s = (await p.abrir()).transaction('datos').objectStore('datos');
      const leer = <T>(r: IDBRequest<T>) => new Promise<T>((ok) => { r.onsuccess = () => ok(r.result); });
      const claves = leer(s.getAllKeys()), valores = leer(s.getAll());
      return { claves: (await claves).map(String).sort(), texto: JSON.stringify(await valores) };
    };
    /** Trozos de hallazgos que escribe `fn`. */
    const trozosEscritos = async (fn: () => Promise<unknown>) => {
      const put = vi.spyOn(IDBObjectStore.prototype, 'put');
      await fn();
      const claves = put.mock.calls.map((c) => String(c[1])).filter((k) => k.startsWith('hallazgos:'));
      put.mockRestore();
      return claves;
    };

    it('solo escribe los trozos que cambian, y se lee igual que se escribió', async () => {
      const { persistencia: p } = await arrancar();
      const a = proyecto(5000);
      expect(await trozosEscritos(() => p.escribirProyecto(a))).toEqual(['hallazgos:0', 'hallazgos:1', 'hallazgos:2']);
      expect(await trozosEscritos(() => p.escribirProyecto({ ...a, name: 'Otro nombre' }))).toEqual([]);
      const b = { ...a, findings: a.findings.map((f, i) => (i === 4500 ? { ...f, title: 'Cambiado' } : f)) };
      expect(await trozosEscritos(() => p.escribirProyecto(b))).toEqual(['hallazgos:2']);
      expect(await p.leerProyecto()).toEqual(b);
      // Al crecer y al encoger no quedan restos.
      const c = { ...b, findings: b.findings.slice(0, 2500) };
      expect(await trozosEscritos(() => p.escribirProyecto(c))).toEqual(['hallazgos:1']);
      expect(await p.leerProyecto()).toEqual(c);
      await p.escribirProyecto(proyecto(3));
      expect((await crudo(p)).claves).toEqual(['proyecto']);
      expect(await p.leerProyecto()).toEqual(proyecto(3));
    });

    it('tras recargar, la primera edición tampoco lo reescribe todo', async () => {
      const { persistencia: uno } = await arrancar();
      await uno.escribirProyecto(proyecto(5000));
      const { persistencia: dos } = await arrancar();
      const leido = (await dos.leerProyecto()) as Project;
      expect(await trozosEscritos(() => dos.escribirProyecto({ ...leido, name: 'Editado' }))).toEqual([]);
    });

    it('si otra pestaña ha escrito entre medias, no se mezclan los dos proyectos', async () => {
      const { persistencia: uno } = await arrancar();
      const a = proyecto(5000);
      await uno.escribirProyecto(a);
      const { persistencia: dos } = await arrancar();
      await dos.escribirProyecto({ ...a, findings: a.findings.map((f) => ({ ...f, title: 'De la otra pestaña' })) });
      expect(await trozosEscritos(() => uno.escribirProyecto({ ...a, name: 'Mío' }))).toHaveLength(3);
      expect(await uno.leerProyecto()).toEqual({ ...a, name: 'Mío' });
    });

    it('si falla a mitad, queda entero lo que había', async () => {
      const { persistencia: p } = await arrancar();
      const a = proyecto(5000);
      await p.escribirProyecto(a);
      const b = { ...a, name: 'A medias', findings: a.findings.map((f) => ({ ...f, title: 'Nuevo' })) };
      const real = IDBObjectStore.prototype.put;
      vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) {
        if (k === 'hallazgos:1') throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
        return real.call(this, v, k);
      });
      await expect(p.escribirProyecto(b)).rejects.toMatchObject({ name: 'QuotaExceededError' });
      vi.restoreAllMocks();
      expect(await p.leerProyecto()).toEqual(a);
      await p.escribirProyecto(b);
      expect(await p.leerProyecto()).toEqual(b);
    });

    it('al cifrar no queda ningún trozo en claro, y al quitar el cifrado vuelve entero', async () => {
      const { store, persistencia: p, useStore } = await arrancar();
      await store.hidratar();
      const a = proyecto(5000);
      useStore.getState().replaceProject({ ...a, findings: a.findings.map((f) => ({ ...f, title: SECRETO })) });
      await espera(600);
      expect((await crudo(p)).texto).toContain(SECRETO);
      await useStore.getState().activarCifrado('caballo grapa batería correcta');
      expect((await crudo(p)).claves).toEqual(['marca', 'proyecto']);
      expect((await crudo(p)).texto).not.toContain(SECRETO);
      await useStore.getState().desactivarCifrado('caballo grapa batería correcta');
      expect(((await p.leerProyecto()) as Project).findings).toHaveLength(5000);
    });

    it('lee lo que guardó una versión anterior, de una pieza', async () => {
      const a = proyecto(5000);
      await new Promise<void>((ok) => {
        const pet = indexedDB.open('ctem-nexus', 1);
        pet.onupgradeneeded = () => { pet.result.createObjectStore('datos'); };
        pet.onsuccess = () => {
          const tx = pet.result.transaction('datos', 'readwrite');
          tx.objectStore('datos').put(a, 'proyecto');
          tx.oncomplete = () => { pet.result.close(); ok(); };
        };
      });
      const { persistencia: p } = await arrancar();
      expect(await p.leerProyecto()).toEqual(a);
      await p.escribirProyecto({ ...a, name: 'Ya por partes' });
      expect(await p.leerProyecto()).toEqual({ ...a, name: 'Ya por partes' });
    });
  });

  it('explica sin jerga por qué no se pudo guardar', async () => {
    const { persistencia: p } = await arrancar();
    expect(p.motivoDe(Object.assign(new Error('x'), { name: 'QuotaExceededError' }))).toBe('el navegador no tiene más espacio para esta web');
    expect(p.motivoDe(new Error('IndexedDB no disponible'), 'en')).toMatch(/^this browser does not allow saving data here/);
  });
});

describe('el estado guarda el proyecto y nunca falla en silencio', () => {
  it('migra el proyecto del formato antiguo (localStorage) a IndexedDB y libera su espacio', async () => {
    const viejo = proyecto(5, 'De la 1.2.1');
    const { storage, persistencia, store, useStore } = await arrancar((s) => s.save(KEY, { project: viejo, settings: { lang: 'en', accent: 'verde' } }));
    expect(useStore.getState().project.name).toBe('De la 1.2.1');   // primer fotograma, antes de leer IndexedDB
    expect(useStore.getState().guardado.estado).toBe('cargando');
    await store.hidratar();
    expect(((await persistencia.leerProyecto()) as Project).name).toBe('De la 1.2.1');
    expect(storage.load(KEY)).toBeNull();
    expect(storage.load<{ lang: string }>(KEY_AJUSTES)?.lang).toBe('en');
    expect(useStore.getState().guardado).toMatchObject({ estado: 'guardado', almacen: 'indexeddb' });
  });

  it('al recargar lee el proyecto de IndexedDB, sin reescribirlo', async () => {
    const primero = await arrancar();
    await primero.persistencia.escribirProyecto(proyecto(4, 'Guardado antes'));
    const { store, useStore } = await arrancar();
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    await store.hidratar();
    await espera(400);
    expect(useStore.getState().project.name).toBe('Guardado antes');
    expect(useStore.getState().project.findings).toHaveLength(4);
    expect(put).not.toHaveBeenCalled();
    expect(useStore.getState().guardado.estado).toBe('guardado');
  });

  it('cada cambio se guarda agrupado, y el estado pasa por «guardando»', async () => {
    const { store, persistencia, useStore } = await arrancar();
    await store.hidratar();
    useStore.getState().setName('Uno');
    useStore.getState().setName('Dos');
    expect(useStore.getState().guardado.estado).toBe('guardando');
    await espera(450);
    expect(useStore.getState().guardado.estado).toBe('guardado');
    expect(useStore.getState().guardado.en).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(((await persistencia.leerProyecto()) as Project).name).toBe('Dos');
  });

  it('lo que cambias mientras carga no lo pisa lo guardado, y se guarda después', async () => {
    const primero = await arrancar();
    await primero.persistencia.escribirProyecto(proyecto(2, 'Viejo'));
    const { store, persistencia, useStore } = await arrancar();
    useStore.getState().replaceProject(proyecto(7, 'Importado al arrancar'));
    await store.hidratar();
    await espera(100);
    expect(useStore.getState().project.name).toBe('Importado al arrancar');
    expect(((await persistencia.leerProyecto()) as Project).name).toBe('Importado al arrancar');
  });

  it('sin espacio: estado «error», motivo y aviso; al reintentar con espacio, vuelve a «guardado» y lo dice', async () => {
    const { store, persistencia, useStore } = await arrancar();
    await store.hidratar();
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('Cuota superada', 'QuotaExceededError'); });
    useStore.getState().replaceProject(proyecto(6000, 'Nessus grande'));
    await espera(450);
    expect(useStore.getState().guardado).toMatchObject({ estado: 'error', motivo: 'el navegador no tiene más espacio para esta web' });
    expect(useStore.getState().toasts.map((t) => [t.tone, t.text])).toContainEqual(['error', 'No se ha podido guardar el proyecto: el navegador no tiene más espacio para esta web. Expórtalo para no perder los cambios.']);
    // Un segundo fallo no repite el aviso.
    useStore.getState().setName('Otro nombre');
    await espera(450);
    expect(useStore.getState().toasts.filter((t) => t.tone === 'error')).toHaveLength(1);
    put.mockRestore();
    useStore.getState().reintentarGuardado();
    await espera(100);
    expect(useStore.getState().guardado.estado).toBe('guardado');
    expect(useStore.getState().toasts.map((t) => t.text)).toContain('El proyecto vuelve a estar guardado.');
    expect(((await persistencia.leerProyecto()) as Project).findings).toHaveLength(6000);
  });

  it('sin IndexedDB ni localStorage, el estado lo dice desde el principio (no se finge que se guarda)', async () => {
    delete (globalThis as { indexedDB?: IDBFactory }).indexedDB;
    const { store, useStore } = await arrancar();
    await store.hidratar();
    expect(useStore.getState().guardado).toMatchObject({ estado: 'error', almacen: 'memoria', motivo: 'este navegador no permite guardar datos aquí (modo privado o almacenamiento bloqueado)' });
  });

  it('«Restablecer» borra también el proyecto de IndexedDB', async () => {
    const { store, persistencia, useStore } = await arrancar();
    await store.hidratar();
    useStore.getState().replaceProject(proyecto(3));
    await espera(450);
    useStore.getState().reset();
    await espera(50);
    expect(await persistencia.leerProyecto()).toBeNull();
  });
});

describe('cifrado y bloqueo', () => {
  const FRASE = 'caballo grapa batería correcta';
  const secreto = (n = 3): Project => { const p = proyecto(n); return { ...p, assets: [{ ...p.assets[0], name: SECRETO }] }; };
  const enDisco = async (p: typeof import('../lib/persistencia')) => { const v = await p.leerProyecto(); return v instanceof Uint8Array ? new TextDecoder('latin1').decode(v) : JSON.stringify(v); };

  async function cifrado(n = 3) {
    const a = await arrancar();
    await a.store.hidratar();
    a.useStore.getState().replaceProject(secreto(n));
    await a.useStore.getState().activarCifrado(FRASE);
    return a;
  }

  it('al cifrar, en IndexedDB no queda nada legible, y lo que se edita después tampoco', async () => {
    const { persistencia, useStore } = await cifrado();
    expect(await enDisco(persistencia)).not.toContain(SECRETO);
    useStore.getState().setName('NOMBRE-NUEVO');
    await espera(500);
    expect(useStore.getState().guardado.estado).toBe('guardado');
    const t = await enDisco(persistencia);
    expect(t).toContain('ctem-nexus-cifrado');
    expect(t).not.toMatch(/SECRETO|NOMBRE-NUEVO/);
  });

  it('al recargar pide la frase; una mala no abre nada y la buena devuelve el proyecto entero', async () => {
    await cifrado();
    const { store, useStore } = await arrancar();
    await store.hidratar();
    expect(useStore.getState().seguridad).toEqual({ estado: 'bloqueado', cifrado: true });
    expect(JSON.stringify(useStore.getState().project)).not.toContain(SECRETO);
    await expect(useStore.getState().desbloquear('otra frase distinta')).rejects.toMatchObject({ name: 'ErrorFrase' });
    expect(useStore.getState().seguridad.estado).toBe('bloqueado');
    await useStore.getState().desbloquear(FRASE);
    expect(useStore.getState().seguridad).toEqual({ estado: 'abierto', cifrado: true });
    expect(useStore.getState().project).toMatchObject(secreto());
  });

  it('bloquear guarda lo último y vacía la memoria del estado; bloqueado no se escribe nada', async () => {
    const { store, persistencia, useStore } = await cifrado();
    const aviso = vi.fn();
    store.alBloquear(aviso);
    useStore.getState().setName('Cambio de última hora');
    expect(await useStore.getState().bloquear()).toBe(true);
    expect(aviso).toHaveBeenCalledOnce();
    expect(JSON.stringify(useStore.getState())).not.toMatch(/SECRETO|última hora/);
    const antes = await enDisco(persistencia);
    useStore.getState().setName('intruso');
    await espera(450);
    expect(await enDisco(persistencia)).toBe(antes);
    await useStore.getState().desbloquear(FRASE);
    expect(useStore.getState().project.name).toBe('Cambio de última hora');
  });

  it('si lo último no se puede guardar, no se bloquea (se perdería) y lo dice', async () => {
    const { useStore } = await cifrado();
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('Cuota', 'QuotaExceededError'); });
    useStore.getState().setName('Sin espacio');
    expect(await useStore.getState().bloquear()).toBe(false);
    expect(useStore.getState().project.name).toBe('Sin espacio');
    expect(useStore.getState().toasts.some((t) => t.text.startsWith('No se ha bloqueado'))).toBe(true);
    put.mockRestore();
  });

  it('si no se puede escribir cifrado, el proyecto sigue en claro y el estado no miente', async () => {
    const { store, persistencia, useStore } = await arrancar();
    await store.hidratar();
    useStore.getState().replaceProject(secreto());
    await espera(450);
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('Cuota', 'QuotaExceededError'); });
    await expect(useStore.getState().activarCifrado(FRASE)).rejects.toThrow('el navegador no tiene más espacio para esta web');
    expect(useStore.getState().seguridad.cifrado).toBe(false);
    put.mockRestore();
    expect(await enDisco(persistencia)).toContain(SECRETO);
  });

  it('cambiar y quitar la frase exigen la actual', async () => {
    const { persistencia, store, useStore } = await cifrado();
    const s = useStore.getState();
    await expect(s.cambiarFrase('no es esta frase', 'nueva frase larga')).rejects.toMatchObject({ name: 'ErrorFrase' });
    await s.cambiarFrase(FRASE, 'nueva frase larga');
    await s.bloquear();
    await expect(s.desbloquear(FRASE)).rejects.toMatchObject({ name: 'ErrorFrase' });
    await s.desbloquear('nueva frase larga');
    await expect(s.desactivarCifrado(FRASE)).rejects.toMatchObject({ name: 'ErrorFrase' });
    await s.desactivarCifrado('nueva frase larga');
    expect(useStore.getState().seguridad.cifrado).toBe(false);
    expect(await enDisco(persistencia)).toContain(SECRETO);
    await expect(store.conLlaveActual(async () => 1)).rejects.toThrow();
  });

  it('una pestaña abierta desde antes de cifrar no puede volver a dejar el proyecto en claro', async () => {
    const vieja = await arrancar();
    await vieja.store.hidratar();
    vieja.useStore.getState().replaceProject(secreto());
    await espera(450);
    const otra = await arrancar();
    await otra.store.hidratar();
    await otra.useStore.getState().activarCifrado(FRASE);
    vieja.useStore.getState().setName('Desde la pestaña vieja');
    await espera(450);
    expect(vieja.useStore.getState().guardado).toMatchObject({ estado: 'error', motivo: expect.stringContaining('otra pestaña ha cambiado el cifrado') });
    expect(await enDisco(otra.persistencia)).not.toContain(SECRETO);
  });

  it('cifrar mientras se está escribiendo en claro acaba cifrado', async () => {
    const { store, persistencia, useStore } = await arrancar();
    await store.hidratar();
    useStore.getState().replaceProject(secreto(8000));
    store.programarGuardado(0);
    await espera(1);
    await useStore.getState().activarCifrado(FRASE);
    useStore.getState().setStatus('H-3', 'mitigado');
    await espera(900);
    expect(await enDisco(persistencia)).not.toContain(SECRETO);
    expect(useStore.getState().guardado.estado).toBe('guardado');
  });

  it('«Borrar todo» quita también el cifrado, y no vuelve a pedir la frase', async () => {
    const { persistencia, useStore } = await cifrado();
    useStore.getState().setName('algo pendiente');
    useStore.getState().reset();
    await espera(500);
    expect(await enDisco(persistencia)).not.toMatch(/cifrado|SECRETO/);
    const { store, useStore: otra } = await arrancar();
    await store.hidratar();
    expect(otra.getState().seguridad).toEqual({ estado: 'abierto', cifrado: false });
    expect(useStore.getState().guardado.estado).toBe('guardado');
  });
});
