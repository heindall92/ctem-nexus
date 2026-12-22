// Capturas del HTML autocontenido con los datos de demo.
// Escritorio 1440×900 y móvil 390×844, en claro y en oscuro: docs/screenshots/*.png
// Uso: npm run build && npm run capturas   (CHROME_PATH=/ruta/a/chrome si no se encuentra)
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const here = dirname(fileURLToPath(import.meta.url));
const html = resolve(here, '../dist/ctem-nexus.html');
const outDir = resolve(here, '../../docs/screenshots');
mkdirSync(outDir, { recursive: true });

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const cache = join(homedir(), '.cache/ms-playwright');
  const local = join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  for (const root of [process.env.PLAYWRIGHT_BROWSERS_PATH || '', cache, local].filter(Boolean)) {
    if (!existsSync(root)) continue;
    for (const d of readdirSync(root).filter((x) => x.startsWith('chromium-')).sort().reverse()) {
      for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
        const p = join(root, d, sub);
        if (existsSync(p)) return p;
      }
    }
  }
  const pf = process.env.PROGRAMFILES || '';
  const pf86 = process.env['PROGRAMFILES(X86)'] || '';
  const localApp = process.env.LOCALAPPDATA || '';
  for (const p of [
    join(pf, 'Google/Chrome/Application/chrome.exe'),
    join(pf86, 'Google/Chrome/Application/chrome.exe'),
    join(localApp, 'Google/Chrome/Application/chrome.exe'),
    join(pf, 'Microsoft/Edge/Application/msedge.exe'),
    join(pf86, 'Microsoft/Edge/Application/msedge.exe'),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ]) if (p && existsSync(p)) return p;
  return undefined;
}

const shots = [
  ['01-panel.png', null],
  ['02-priorizacion.png', 'Priorización'],
  ['03-detalle-hallazgo.png', 'detalle'],
  ['04-rutas-de-ataque.png', 'Rutas de ataque'],
  ['05-movilizacion.png', 'Movilización'],
  ['06-alcance.png', 'Alcance y activos'],
  ['07-mapa-attack.png', 'Mapa ATT&CK'],
  ['08-simulacion.png', 'simulacion'],
  ['09-ecosistema.png', 'Ecosistema'],
  ['10-copia-para-compartir.png', 'copia'],
  ['11-proteccion.png', 'proteccion'],
  ['12-bloqueo.png', 'bloqueo'],
];

const browser = await chromium.launch({ executablePath: findChrome() });
const problems = [];

async function runSet({ width, height, theme, prefix, mobile }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion: 'reduce' });
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) problems.push(`Petición externa: ${r.url()}`); });

  await page.goto(pathToFileURL(html).href);
  await page.getByRole('button', { name: 'Cargar datos de demo' }).first().click();
  await page.getByRole('button', { name: 'Ocultar aviso' }).waitFor();
  if (theme === 'light') await page.getByRole('switch', { name: 'Tema claro' }).first().click();

  const desktopNav = (name) => page.getByRole('navigation', { name: 'Secciones' }).getByRole('button', { name });
  const go = async (name) => {
    if (!mobile) { await desktopNav(name).click(); return; }
    const tab = page.getByRole('navigation', { name: 'Secciones' }).getByRole('button', { name, exact: true });
    if (await tab.count()) { await tab.click(); return; }
    await page.getByRole('navigation', { name: 'Secciones' }).getByRole('button', { name: 'Más', exact: true }).click();
    await page.getByRole('button', { name, exact: true }).click();
  };

  for (const [file, target] of shots) {
    if (target === 'detalle') {
      await go('Priorización');
      // En móvil la tabla pasa a tarjetas: se pulsa la primera fila o tarjeta visible.
      await page.locator('tbody tr:visible, [data-testid=tarjetas-hallazgos] button:visible').first().click();
      await page.getByRole('dialog').waitFor();
    } else if (target === 'simulacion') {
      await go('¿Y si…?');
      await page.getByRole('button', { name: 'Simular el plan' }).click();
    } else if (target === 'copia') {
      await go('Ajustes y datos');
      await page.getByRole('button', { name: 'Copia para compartir…' }).click();
      await page.getByTestId('muestra-seudonimos').locator('li').first().waitFor();
    } else if (target === 'proteccion') {
      // Con una exportación hecha y el proyecto cifrado, como quedaría en uso.
      const bajada = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Proyecto .json' }).click();
      await bajada;
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Cifrar este proyecto' }).click();
      await page.getByRole('button', { name: 'Generar una' }).click();
      await page.getByRole('dialog').getByRole('checkbox').check();
      await page.getByRole('button', { name: 'Cifrar el proyecto' }).click();
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
    } else if (target === 'bloqueo') {
      await page.getByRole('button', { name: 'Bloquear ahora' }).first().click();
      await page.getByTestId('bloqueo').waitFor();
    } else if (target) {
      await go(target);
    }
    for (const b of await page.getByRole('button', { name: 'Ocultar aviso' }).all()) await b.click({ timeout: 1000 }).catch(() => {});  // bajo un diálogo no se pueden pulsar
    for (const b of await page.getByRole('button', { name: 'Cerrar aviso' }).all()) await b.click({ timeout: 1000 }).catch(() => {});  // bajo un diálogo no se pueden pulsar
    if (target === 'proteccion') await page.getByTestId('proteccion').evaluate((el) => { el.style.scrollMarginTop = '88px'; el.scrollIntoView({ block: 'start' }); });
    else if (target === 'Rutas de ataque') {
      // Escenarios y grafo a la vez; en el móvil no caben los dos: el grafo.
      const zona = mobile ? page.locator('section', { has: page.locator('[data-zoom]') }).last() : page.getByTestId('escenarios');
      await zona.evaluate((el) => { document.getElementById('contenido').scrollTop += el.getBoundingClientRect().top - 90; });
    }
    else if (target !== 'bloqueo') await page.locator('#contenido').evaluate((el) => el.scrollTo(0, 0));
    await page.waitForTimeout(350);
    const name = prefix ? `${prefix}-${file}` : file;
    await page.screenshot({ path: join(outDir, name) });
    console.log('✓', name);
    if (target === 'detalle') await page.keyboard.press('Escape');
  }
  await page.close();
}

await Promise.all([
  runSet({ width: 1440, height: 900, theme: 'dark', prefix: '', mobile: false }),
  runSet({ width: 1440, height: 900, theme: 'light', prefix: 'claro', mobile: false }),
  runSet({ width: 390, height: 844, theme: 'dark', prefix: 'movil', mobile: true }),
  runSet({ width: 390, height: 844, theme: 'light', prefix: 'movil-claro', mobile: true }),
]);

// Informe ejecutivo de ejemplo en PDF (A4, tal como sale al imprimir desde Movilización).
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await page.goto(pathToFileURL(html).href);
  await page.getByRole('button', { name: 'Cargar datos de demo' }).first().click();
  await page.getByRole('navigation', { name: 'Secciones' }).getByRole('button', { name: 'Movilización' }).click();
  await page.waitForTimeout(400);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: resolve(here, '../../docs/informe-ejemplo.pdf'), format: 'A4', printBackground: true });
  console.log('✓ informe-ejemplo.pdf');
  await page.close();
}

await browser.close();
if (problems.length) { console.error('Problemas detectados:\n' + [...new Set(problems)].join('\n')); process.exit(1); }
console.log(`Capturas en ${outDir}`);
