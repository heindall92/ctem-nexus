import { createDecipheriv, pbkdf2Sync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { aBase64, cifrar, defectoFrase, derivar, descifrar, ErrorFrase, FORMATO_CIFRADO, generarFrase, ITERACIONES, leerCabecera } from './cripto';

const FRASE = 'caballo grapa batería correcta';
const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: BufferSource) => new TextDecoder().decode(b);

describe('contenedor cifrado', () => {
  it('ida y vuelta; el contenido no aparece en claro y cada escritura usa otro IV', async () => {
    const llave = await derivar(FRASE);
    const claro = enc('{"name":"SRV-SECRETO"}');
    const a = await cifrar(llave, claro), b = await cifrar(llave, claro);
    expect(dec(a)).not.toContain('SRV-SECRETO');
    expect(leerCabecera(a)!.cabecera.cifrado.iv).not.toBe(leerCabecera(b)!.cabecera.cifrado.iv);
    expect(leerCabecera(a)!.cabecera).toMatchObject({ format: FORMATO_CIFRADO, version: 1, kdf: { iteraciones: ITERACIONES } });
    expect(ITERACIONES).toBeGreaterThanOrEqual(600_000);
    expect(dec((await descifrar(FRASE, a)).claro)).toBe('{"name":"SRV-SECRETO"}');
  });

  it('la llave no se puede sacar de la memoria del navegador', async () => {
    const { clave } = await derivar(FRASE);
    expect(clave.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', clave)).rejects.toThrow();
  });

  it('se descifra con otra herramienta siguiendo el formato documentado (Node crypto)', async () => {
    const bytes = await cifrar(await derivar(FRASE), enc('hola'));
    const { cabecera: c, fin } = leerCabecera(bytes)!;
    const k = pbkdf2Sync(FRASE, Buffer.from(c.kdf.sal, 'base64'), c.kdf.iteraciones, 32, 'sha256');
    const d = createDecipheriv('aes-256-gcm', k, Buffer.from(c.cifrado.iv, 'base64'));
    d.setAAD(bytes.subarray(0, fin));
    d.setAuthTag(bytes.subarray(-16));
    expect(Buffer.concat([d.update(bytes.subarray(fin, -16)), d.final()]).toString()).toBe('hola');
  });

  it('rechaza otra frase y cualquier cambio de un byte, también en la cabecera', async () => {
    const bytes = await cifrar(await derivar(FRASE, undefined, 1000), enc('contenido'));
    await expect(descifrar(`${FRASE} `, bytes)).rejects.toBeInstanceOf(ErrorFrase);
    const { fin } = leerCabecera(bytes)!;
    for (const i of [fin, fin + 3, bytes.length - 1]) {
      const roto = new Uint8Array(bytes); roto[i] ^= 1;
      await expect(descifrar(FRASE, roto)).rejects.toBeInstanceOf(ErrorFrase);
    }
    // Un espacio de más en la cabecera: el JSON vale lo mismo, pero ya no es lo que se autenticó.
    const t = new Uint8Array(bytes.length + 1);
    t.set(bytes.subarray(0, 1)); t[1] = 0x20; t.set(bytes.subarray(1), 2);
    await expect(descifrar(FRASE, t)).rejects.toBeInstanceOf(ErrorFrase);
  });

  it('la misma frase con las tildes compuestas o descompuestas abre igual', async () => {
    const bytes = await cifrar(await derivar('contraseña camión', undefined, 1000), enc('x'));
    expect(dec((await descifrar('contraseña camión'.normalize('NFD'), bytes)).claro)).toBe('x');
  });

  it('no acepta cabeceras ajenas ni un número de iteraciones absurdo', () => {
    const cab = (o: object) => enc(`${JSON.stringify(o)}\nxx`);
    const sal = aBase64(new Uint8Array(16)), iv = aBase64(new Uint8Array(12));
    const buena = { format: FORMATO_CIFRADO, version: 1, kdf: { nombre: 'PBKDF2', hash: 'SHA-256', iteraciones: 5, sal }, cifrado: { nombre: 'AES-GCM', iv } };
    expect(leerCabecera(cab(buena))).not.toBeNull();
    for (const mala of [{ ...buena, version: 2 }, { ...buena, format: 'x' }, { ...buena, kdf: { ...buena.kdf, iteraciones: 1e12 } }, { ...buena, kdf: { ...buena.kdf, sal: 'AA==' } }, { ...buena, cifrado: { nombre: 'AES-CBC', iv } }]) expect(leerCabecera(cab(mala))).toBeNull();
    expect(leerCabecera(enc('{"format":"ctem-nexus"}'))).toBeNull();
    expect(leerCabecera(new Uint8Array(5000).fill(65))).toBeNull();
  });
});

describe('frase de paso', () => {
  it('exige longitud y variedad; la generada cumple y no se repite', () => {
    expect(defectoFrase('corta')).toBe('corta');
    expect(defectoFrase('aaaaaaaaaaaaaaaa')).toBe('repetitiva');
    expect(defectoFrase(FRASE)).toBeNull();
    const xs = Array.from({ length: 200 }, generarFrase);
    expect(new Set(xs).size).toBe(200);
    for (const x of xs) expect(x).toMatch(/^([2-9A-HJKMNP-TV-Z]{5}-){4}[2-9A-HJKMNP-TV-Z]{5}$/);
  });
});
