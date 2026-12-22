import { AlertCircle, CheckCircle2, ChevronRight, Crown, FileCode, Server, ShieldAlert, Upload, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { BloodHoundParseResult } from '../engine/bloodhound';
import { isCrown } from '../engine/engine';
import { esCancelacion, leerDirectorioEnSegundoPlano } from '../lib/segundo-plano';
import { assetTypeLabel, plural } from '../lib/format';
import { useL } from '../i18n';
import { pedirApi } from '../lib/api';
import { useStore } from '../store/store';
import { ZonaSoltar } from './ZonaSoltar';

interface Props {
  onDone?: () => void;
}

export function BloodHoundUploader({ onDone }: Props) {
  const L = useL();
  const settings = useStore((s) => s.settings);
  const importScanData = useStore((s) => s.importNmapResult);
  const notify = useStore((s) => s.notify);

  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BloodHoundParseResult | null>(null);
  const [engineUsed, setEngineUsed] = useState<'api' | 'local'>('local');
  const cancelar = useRef<AbortController | null>(null);
  useEffect(() => () => cancelar.current?.abort(), []);

  // Se van sumando: SharpHound deja un fichero por tipo de objeto y se refieren unos a otros.
  const anadir = (fs: File[]) => {
    setFiles((ya) => [...ya.filter((x) => !fs.some((f) => f.name === x.name)), ...fs]);
    setError(null);
    setResult(null);
  };

  const handleProcess = async () => {
    if (!files.length) return;
    setLoading(true);
    setError(null);
    const ctrl = new AbortController();
    cancelar.current = ctrl;
    try {
      if (settings.useApi) {
        try {
          const formData = new FormData();
          for (const f of files) formData.append('file', f);
          const res = await pedirApi(settings.apiUrl, '/api/v1/discovery/bloodhound/upload', { method: 'POST', body: formData, signal: ctrl.signal });
          if (res.ok) {
            const { assets, findings, edges, scenarios, summary } = (await res.json()) as BloodHoundParseResult;
            // Una API anterior a la 1.5.0 no lee las relaciones: se usa el motor local.
            if (summary?.assumed !== undefined) { setResult({ assets, findings, edges, scenarios, summary }); setEngineUsed('api'); return; }
          }
        } catch (e) { if (esCancelacion(e)) throw e; /* sin API, sigue el motor local */ }
      }
      setResult(await leerDirectorioEnSegundoPlano(files, { signal: ctrl.signal }));
      setEngineUsed('local');
    } catch (err) {
      if (!esCancelacion(err)) setError(err instanceof Error ? err.message : L('Error al procesar los ficheros de BloodHound.', 'Error processing the BloodHound files.'));
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  };

  const handleApply = () => {
    if (!result) return;
    importScanData({ assets: result.assets, findings: result.findings, edges: result.edges, scenarios: result.scenarios });
    notify(
      L(`Incorporados ${plural(result.assets.length, 'objeto', 'objetos')}, ${plural(result.findings.length, 'hallazgo', 'hallazgos')} y ${plural(result.edges.length, 'relación', 'relaciones')}.${result.scenarios.length ? ' Hay un escenario nuevo en Rutas de ataque: «Usuario del dominio comprometido».' : ''}`,
        `Added ${plural(result.assets.length, 'object', 'objects')}, ${plural(result.findings.length, 'finding', 'findings')} and ${plural(result.edges.length, 'relationship', 'relationships')}.${result.scenarios.length ? ' There is a new scenario in Attack paths: “Usuario del dominio comprometido”.' : ''}`),
      'ok',
    );
    if (onDone) onDone();
  };

  return (
    <div className="flex flex-col gap-5 text-sm">
      {/* Zona de bienvenida y drag & drop */}
      <div className="rounded-2xl border border-hairline bg-surface-2/40 p-5">
        <div className="flex items-start gap-3.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-alta/15 text-alta">
            <Users className="size-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">
              {L('Active Directory y Entra ID · SharpHound, BloodHound CE y AzureHound', 'Active Directory and Entra ID · SharpHound, BloodHound CE and AzureHound')}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-ink-3">
              {L('Descomprime el ZIP de SharpHound y suelta aquí todos sus JSON a la vez: usuarios, grupos, equipos, dominios y plantillas de certificado se refieren unos a otros. Usuarios, grupos, cuentas de servicio y plantillas pasan a ser nodos del grafo.', 'Unzip the SharpHound file and drop all its JSON files here at once: users, groups, computers, domains and certificate templates refer to each other. Users, groups, service accounts and templates become graph nodes.')}
            </p>
          </div>
        </div>

        <div className="mt-4">
          <ZonaSoltar
            icono={<FileCode />} accept=".json,application/json" ocupado={loading} onFichero={(f) => anadir([f])} onFicheros={anadir}
            titulo={files.length ? L(plural(files.length, 'fichero listo', 'ficheros listos'), plural(files.length, 'file ready', 'files ready')) : L('Arrastra aquí los JSON de la recogida o haz clic para elegirlos', 'Drop the collection’s JSON files here or click to choose them')}
            detalle={L('SharpHound, AzureHound o el grafo exportado desde BloodHound CE', 'SharpHound, AzureHound or the graph exported from BloodHound CE')}
            boton={files.length ? L('Añadir más', 'Add more') : L('Explorar archivos', 'Browse files')}
            etiqueta={L('Ficheros JSON de BloodHound o AzureHound', 'BloodHound or AzureHound JSON files')}
          />
        </div>
        {files.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={L('Ficheros elegidos', 'Chosen files')}>
            {files.map((f) => (
              <li key={f.name} className="chip max-w-full gap-1.5"><span className="truncate">{f.name}</span><span className="num text-ink-3">{(f.size / 1024).toFixed(1)} KB</span>
                <button type="button" disabled={loading} aria-label={L(`Quitar ${f.name}`, `Remove ${f.name}`)} className="-m-1 p-1" onClick={() => { setFiles((x) => x.filter((y) => y !== f)); setResult(null); }}><X /></button></li>
            ))}
          </ul>
        )}

        {/* Botón de análisis */}
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            className="btn btn-primary rounded-full px-5"
            onClick={handleProcess}
            disabled={!files.length || loading}
          >
            <Upload className="size-4" />
            {loading ? L('Analizando BloodHound…', 'Analyzing BloodHound…') : L('Analizar BloodHound', 'Analyze BloodHound')}
          </button>
        </div>

        {error && (
          <div className="mt-3.5 flex items-center gap-2 rounded-xl border border-critica/30 bg-critica/10 p-3 text-xs text-critica">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Resultados listos para incorporar */}
      {result && (
        <div className="flex flex-col gap-4 rounded-2xl border border-hairline bg-surface-2/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-ok" />
              <div>
                <span className="font-semibold text-ink">{L('Estructura de Active Directory analizada', 'Active Directory structure parsed')}</span>
                <span className="ml-2 text-xs text-ink-3">
                  ({L('Motor', 'Engine')} {engineUsed === 'api' ? 'FastAPI' : L('Navegador TS', 'Browser TS')})
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-surface-3 px-2.5 py-1 text-ink font-mono">
                {plural(result.summary.domainControllers, 'DC', 'DCs')}
              </span>
              <span className="rounded-full bg-surface-3 px-2.5 py-1 text-ink font-mono">
                {L(plural(result.summary.totalComputers, 'equipo', 'equipos'), plural(result.summary.totalComputers, 'computer', 'computers'))}
              </span>
              <span className="rounded-full bg-surface-3 px-2.5 py-1 text-ink font-mono">
                {L(plural(result.summary.totalUsers, 'usuario', 'usuarios'), plural(result.summary.totalUsers, 'user', 'users'))}
              </span>
              <span className="rounded-full bg-surface-3 px-2.5 py-1 text-ink font-mono">
                {L(plural(result.summary.totalGroups, 'grupo o rol', 'grupos o roles'), plural(result.summary.totalGroups, 'group or role', 'groups or roles'))}
              </span>
              <span className="rounded-full bg-surface-3 px-2.5 py-1 text-ink font-mono">
                {L(plural(result.summary.edgesCreated, 'movimiento', 'movimientos'), plural(result.summary.edgesCreated, 'move', 'moves'))}
              </span>
            </div>
          </div>

          {(result.summary.assumed || result.summary.omitted > 0) && (
            <div className="flex flex-col gap-1.5 rounded-xl bg-surface p-3 text-xs text-ink-2 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
              {result.summary.assumed && <p>{L('Estos ficheros no traen relaciones (miembros, permisos, sesiones), así que el paso de cada cuenta al controlador de dominio es un supuesto. Añade el resto de la recogida para ver los caminos reales.', 'These files have no relationships (members, permissions, sessions), so the step from each account to the domain controller is an assumption. Add the rest of the collection to see the real paths.')}</p>}
              {result.summary.omitted > 0 && <p>{L(`Se dejan fuera ${plural(result.summary.omitted, 'objeto que no lleva', 'objetos que no llevan')} a ningún objetivo o que ${result.summary.omitted === 1 ? 'queda' : 'quedan'} más lejos.`, `${plural(result.summary.omitted, 'object is', 'objects are')} left out: they lead to no target or are further away.`)}</p>}
            </div>
          )}

          {/* Vectores AD detectados */}
          <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
            <div className="rounded-xl border border-hairline bg-surface p-3">
              <div className="text-[0.6875rem] text-ink-3">Kerberoasting</div>
              <div className="mt-1 font-mono text-base font-semibold text-alta">
                {result.summary.kerberoastable}
              </div>
            </div>
            <div className="rounded-xl border border-hairline bg-surface p-3">
              <div className="text-[0.6875rem] text-ink-3">AS-REP Roasting</div>
              <div className="mt-1 font-mono text-base font-semibold text-media">
                {result.summary.asrepRoastable}
              </div>
            </div>
            <div className="rounded-xl border border-hairline bg-surface p-3">
              <div className="text-[0.6875rem] text-ink-3">{L('Delegación sin restricciones', 'Unconstrained delegation')}</div>
              <div className="mt-1 font-mono text-base font-semibold text-critica">
                {result.summary.unconstrainedDelegation}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-3">
              {L('Objetos que se incorporan', 'Objects to add')} ({result.assets.length})
            </h4>
            <div tabIndex={0} className="max-h-52 divide-y divide-hairline overflow-y-auto rounded-xl border border-hairline bg-surface">
              {result.assets.slice(0, 6).map((a) => (
                <div key={a.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    {isCrown(a) ? (
                      <span title={L('Controlador de dominio / activo crítico', 'Domain controller / critical asset')}>
                        <Crown className="size-3.5 text-accent" />
                      </span>
                    ) : (
                      <Server className="size-3.5 text-ink-3" />
                    )}
                    <span className="font-semibold text-ink">{a.name}</span>
                    <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-ink-2">
                      {assetTypeLabel(a.type)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {a.tags.slice(0, 3).map((t) => (
                      <span key={t} className="chip text-[11px]">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              {result.assets.length > 6 && (
                <div className="px-3 py-2 text-center text-xs text-ink-3">
                  {L(`… y ${result.assets.length - 6} objetos más listos para incorporar.`, `… and ${result.assets.length - 6} more objects ready to add.`)}
                </div>
              )}
            </div>
          </div>

          {result.findings.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-3">
                {L('Debilidades y vectores de escalada', 'Weaknesses and escalation vectors')} ({result.findings.length})
              </h4>
              <div tabIndex={0} className="max-h-40 divide-y divide-hairline overflow-y-auto rounded-xl border border-hairline bg-surface">
                {result.findings.slice(0, 4).map((f) => (
                  <div key={f.id} className="flex items-center justify-between px-3.5 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="size-3.5 text-critica" />
                      <span className="font-medium text-ink">{f.title}</span>
                    </div>
                    <span className="font-mono text-[11px] text-ink-3">{f.assetId}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
            <button
              type="button"
              className="btn btn-primary rounded-full px-5"
              onClick={handleApply}
            >
              {L('Incorporar al grafo de ataque', 'Add to the attack graph')}
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
