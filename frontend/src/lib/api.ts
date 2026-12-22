/* Única puerta a la API opcional (backend FastAPI). Solo se habla con este mismo equipo y siempre con el token que la
 * API escribe al arrancar. El token vive en la pestaña (sessionStorage): no se guarda con los ajustes ni se exporta. */
const CLAVE = 'ctem-nexus:token-api';
let token = '';
try { token = sessionStorage.getItem(CLAVE) ?? ''; } catch { /* sin acceso: solo en memoria */ }

export const tokenApi = () => token;
export function ponerTokenApi(t: string): void {
  token = t.trim();
  try { if (token) sessionStorage.setItem(CLAVE, token); else sessionStorage.removeItem(CLAVE); } catch { /* en memoria */ }
}

const LOCALES = ['127.0.0.1', 'localhost'];
/** La API recibe el proyecto entero: solo se admite en este equipo. */
export function urlDeApiValida(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && LOCALES.includes(u.hostname) && u.pathname === '/' && !u.search && !u.hash && !u.username && !u.password;
  } catch { return false; }
}

export function pedirApi(base: string, ruta: string, init: RequestInit = {}): Promise<Response> {
  if (!urlDeApiValida(base)) return Promise.reject(new Error('La API solo puede estar en este equipo'));
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(`${new URL(base).origin}${ruta}`, { ...init, headers, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
}

/** Con `python -m app`, la propia API sirve esta página con el token en el fragmento (que no viaja por la red). */
export function tokenDeLaDireccion(): string | null {
  if (typeof window === 'undefined' || !LOCALES.includes(window.location.hostname)) return null;
  const m = /^#token=([\w-]{16,200})$/.exec(window.location.hash);
  if (!m) return null;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  ponerTokenApi(m[1]);
  return m[1];
}
