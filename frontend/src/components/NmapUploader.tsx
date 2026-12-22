import { AlertCircle, CheckCircle2, ChevronRight, Crown, FileCode, Globe, Radar, Server, ShieldAlert, Upload } from 'lucide-react';
import { useState } from 'react';
import { parseNmapXml, type NmapParseResult } from '../engine/nmap';
import { readFile } from '../lib/download';
import { assetTypeLabel, plural } from '../lib/format';
import { pedirApi } from '../lib/api';
import { useStore } from '../store/store';
import { isCrown } from '../engine/engine';
import { deducirRed, ESCENARIO_INTERNET } from '../engine/escenarios';
import { Field } from './ui';
import { ZonaSoltar } from './ZonaSoltar';
import { useL } from '../i18n';

interface Props {
  onDone?: () => void;
}

export function NmapUploader({ onDone }: Props) {
  const L = useL();
  const settings = useStore((s) => s.settings);
  const importNmap = useStore((s) => s.importNmapResult);
  const notify = useStore((s) => s.notify);
  const project = useStore((s) => s.project);
  /** Id de un rango, «internet» o vacío si no se sabe. */
  const [desde, setDesde] = useState('');

  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NmapParseResult | null>(null);
  const [engineUsed, setEngineUsed] = useState<'api' | 'local'>('local');

  const handleFile = (f: File) => {
    setFile(f);
    setError(null);
    setResult(null);
  };

  const handleProcess = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);

    try {
      // 1. Si la API de FastAPI está activada en ajustes, intentamos la llamada al backend
      if (settings.useApi) {
        try {
          const formData = new FormData();
          formData.append('file', file);
          const res = await pedirApi(settings.apiUrl, '/api/v1/discovery/nmap/upload', {
            method: 'POST',
            body: formData,
          });
          if (res.ok) {
            const data = await res.json();
            setResult({
              assets: data.assets ?? [],
              findings: data.findings ?? [],
              ranges: data.ranges ?? [],
              totalHosts: data.total_hosts_activos ?? (data.assets?.length || 0),
              totalFindings: data.total_hallazgos ?? (data.findings?.length || 0),
            });
            setEngineUsed('api');
            setLoading(false);
            return;
          }
        } catch {
          // Si falla la API, caemos limpiamente al motor local de TypeScript sin interrumpir
        }
      }

      // 2. Motor TypeScript local (cliente/offline)
      const xmlText = await readFile(file);
      const parsed = parseNmapXml(xmlText);
      if (parsed.totalHosts === 0) {
        throw new Error(L('No se encontraron hosts activos (<status state="up">) en el archivo XML suministrado.', 'No live hosts (<status state="up">) were found in the XML file.'));
      }
      setResult(parsed);
      setEngineUsed('local');
    } catch (err) {
      setError(err instanceof Error ? err.message : L('Error al procesar el archivo XML de Nmap.', 'Error processing the Nmap XML file.'));
    } finally {
      setLoading(false);
    }
  };

  const handleApply = () => {
    if (!result) return;
    const nuevos = result.ranges.filter((r) => !project.ranges.some((x) => x.cidr === r.cidr));
    const alcanzados = result.assets.filter((a) => a.tags.length);
    const red = desde ? deducirRed(desde, alcanzados, [...project.ranges, ...nuevos], project.network?.rules ?? []) : null;
    const expuestos = new Set(red?.expuestos);
    importNmap({
      assets: result.assets.map((a) => (expuestos.has(a.id) ? { ...a, internetExposed: true } : a)),
      findings: result.findings,
      ranges: result.ranges,
      ...(red?.nuevas ? { network: { enabled: project.network?.enabled ?? false, rules: red.rules } } : {}),
    });
    if (red?.nuevas) {
      notify(L(`${plural(red.nuevas, 'regla de red deducida', 'reglas de red deducidas')} del escaneo.${project.network?.enabled ? '' : ' Actívalas en Alcance cuando la matriz esté completa.'}`, `${plural(red.nuevas, 'network rule', 'network rules')} deduced from the scan.${project.network?.enabled ? '' : ' Turn them on in Scoping when the matrix is complete.'}`), 'info');
    }
    notify(
      L(`Ingestados ${plural(result.assets.length, 'activo', 'activos')} y ${plural(result.findings.length, 'hallazgo', 'hallazgos')} desde Nmap.`, `Imported ${plural(result.assets.length, 'asset', 'assets')} and ${plural(result.findings.length, 'finding', 'findings')} from Nmap.`),
      'ok',
    );
    if (onDone) onDone();
  };

  return (
    <div className="flex flex-col gap-5 text-sm">
      {/* Zona de bienvenida y drag & drop */}
      <div className="rounded-2xl border border-hairline bg-surface-2/40 p-5">
        <div className="flex items-start gap-3.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Radar className="size-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">
              {L('Descubrimiento Activo · Ingesta de escaneo Nmap (XML)', 'Active discovery · Nmap scan intake (XML)')}
            </h3>
            <p className="mt-1 text-xs text-ink-3 leading-relaxed">
              {L('Carga el reporte de salida generado por Nmap (ejemplo:', 'Load the output report generated by Nmap (example:')}{' '}
              <code className="rounded bg-surface-3 px-1.5 py-0.5 font-mono text-ink">
                nmap -sV -sC -O -oX red_auditoria.xml &lt;{L('rango', 'range')}&gt;
              </code>
              ). {L('CTEM-Nexus extraerá automáticamente hosts, puertos abiertos, activos críticos y posibles CVEs.', 'CTEM-Nexus automatically extracts hosts, open ports, critical assets and possible CVEs.')}
            </p>
          </div>
        </div>

        <div className="mt-4">
          <ZonaSoltar
            icono={<FileCode />} accept=".xml,text/xml" ocupado={loading} onFichero={handleFile}
            titulo={file ? `${file.name} (${(file.size / 1024).toFixed(1)} KB)` : L('Arrastra aquí tu reporte Nmap XML o haz clic para seleccionarlo', 'Drop your Nmap XML report here or click to choose it')}
            detalle={L('Soporta formato nativo XML exportado con -oX', 'Supports native XML exported with -oX')}
            boton={file ? L('Cambiar archivo', 'Change file') : L('Explorar archivos', 'Browse files')}
            etiqueta={L('Informe XML de Nmap', 'Nmap XML report')}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <Field label={L('¿Desde dónde se lanzó?', 'Where was it run from?')} hint={desde === ESCENARIO_INTERNET ? L('Lo que tenga puertos abiertos quedará como expuesto a Internet.', 'Anything with open ports will be marked as exposed to the Internet.') : desde ? L('Sus puertos abiertos prueban a qué segmentos llega este.', 'Its open ports prove which segments this one can reach.') : L('Sirve para saber qué segmentos se ven entre sí.', 'It tells which segments can reach each other.')}>
            <select className="field sm:w-72" value={desde} onChange={(e) => setDesde(e.target.value)}>
              <option value="">{L('No lo sé', 'I don’t know')}</option>
              <option value={ESCENARIO_INTERNET}>Internet</option>
              {project.ranges.map((r) => <option key={r.id} value={r.id}>{r.label && r.label !== r.cidr ? `${r.label} · ${r.cidr}` : r.cidr}</option>)}
            </select>
          </Field>
          <button
            type="button"
            className="btn btn-primary rounded-full px-5"
            onClick={handleProcess}
            disabled={!file || loading}
          >
            <Upload className="size-4" />
            {loading ? L('Analizando XML…', 'Analyzing XML…') : L('Analizar escaneo', 'Analyze scan')}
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
                <span className="font-semibold text-ink">{L('Escaneo analizado con éxito', 'Scan analyzed successfully')}</span>
                <span className="ml-2 text-xs text-ink-3">
                  ({L('Motor', 'Engine')} {engineUsed === 'api' ? 'FastAPI' : L('Navegador TS', 'Browser TS')})
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-full bg-surface-3 px-2.5 py-1 text-ink font-mono">
                {L(plural(result.totalHosts, 'activo', 'activos'), plural(result.totalHosts, 'asset', 'assets'))}
              </span>
              <span className="rounded-full bg-surface-3 px-2.5 py-1 text-ink font-mono">
                {L(plural(result.totalFindings, 'hallazgo', 'hallazgos'), plural(result.totalFindings, 'finding', 'findings'))}
              </span>
              <span className="rounded-full bg-surface-3 px-2.5 py-1 text-ink font-mono">
                {L(plural(result.ranges.length, 'subred', 'subredes'), plural(result.ranges.length, 'subnet', 'subnets'))}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-3">
              {L('Muestra de activos identificados', 'Sample of identified assets')} ({result.assets.length})
            </h4>
            <div tabIndex={0} className="max-h-56 divide-y divide-hairline overflow-y-auto rounded-xl border border-hairline bg-surface">
              {result.assets.slice(0, 6).map((a) => (
                <div key={a.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <div className="flex items-center gap-2.5">
                    {isCrown(a) ? (
                      <span title={L('Objetivo del atacante', 'Attacker target')}><Crown className="size-3.5 text-accent" /></span>
                    ) : (
                      <Server className="size-3.5 text-ink-3" />
                    )}
                    <span className="font-mono text-ink">{a.ip}</span>
                    <span className="text-ink-3">· {a.name}</span>
                    <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-ink-2">
                      {assetTypeLabel(a.type)}
                    </span>
                    {a.internetExposed && (
                      <span className="flex items-center gap-1 text-[11px] text-alta font-medium">
                        <Globe className="size-3" /> Internet
                      </span>
                    )}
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
                  {L(`… y ${result.assets.length - 6} activos adicionales listos para incorporar.`, `… and ${result.assets.length - 6} more assets ready to add.`)}
                </div>
              )}
            </div>
          </div>

          {result.findings.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-3">
                {L('Hallazgos y vectores identificados', 'Identified findings and vectors')} ({result.findings.length})
              </h4>
              <div tabIndex={0} className="max-h-40 divide-y divide-hairline overflow-y-auto rounded-xl border border-hairline bg-surface">
                {result.findings.slice(0, 4).map((f) => (
                  <div key={f.id} className="flex items-center justify-between px-3.5 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="size-3.5 text-critica" />
                      <span className="font-medium text-ink">{f.title}</span>
                      {f.cve && (
                        <span className="rounded bg-critica/10 px-1.5 py-0.5 font-mono text-[11px] text-critica">
                          {f.cve}
                        </span>
                      )}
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
              {L('Incorporar activos al programa CTEM', 'Add assets to the CTEM program')}
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
