import { AlertTriangle, BadgeCheck, ChevronRight, ExternalLink, Swords, FileSearch, FileSpreadsheet, Flame, Pencil, ShieldOff, Undo2, Plus, Radar, Search, Sparkles, Trash2, Upload, Users, Zap } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { agrupar, type Elemento, type Grupo } from '../lib/agrupar';
import { useMedia, useVentana } from '../lib/ventana';
import { BloodHoundUploader } from '../components/BloodHoundUploader';
import { NmapUploader } from '../components/NmapUploader';
import { ScanUploader } from '../components/ScanUploader';
import { techniqueById, techniquesOf } from '../engine/attack';
import { argosFor, argosUrl, CONTROLS, controlsFor } from '../engine/controls';
import { validateValidation, VALIDATION_RESULTS, type Validation, type ValidationError, type ValidationResult } from '../engine/retest';
import { isActive } from '../engine/engine';
import { addDays, exceptionState, isoDay, MAX_ACCEPT_DAYS, validateException, type ExceptionError, type ExceptionInput } from '../engine/exceptions';
import { CSV_TEMPLATE, importFindings, MAX_FILAS } from '../engine/io';
import { MAX_FICHERO } from '../engine/tareas';
import { GUIDE_KEYS, guideIn } from '../engine/remediation';
import type { Band, Finding, FindingKind, FindingStatus } from '../engine/types';
import { Drawer, Modal, TopBar } from '../components/Shell';
import { BandBadge, DemoBadge, Empty, PageHeader, Field, Score, ScoreBar, Segmented } from '../components/ui';
import { useResult } from '../lib/analysis';
import { ZonaSoltar } from '../components/ZonaSoltar';
import { download, readFile } from '../lib/download';
import { explanationIn, factorsIn } from '../engine/explain';
import { BAND_COLOR, kindLabel, n1, pct, statusLabel, plural } from '../lib/format';
import { screen, useL } from '../i18n';
import { nextId, useStore } from '../store/store';

type BandFilter = 'todas' | Band;

export function Prioritization() {
  const c = screen[useStore((s) => s.lang)];
  const L = useL();
  const project = useStore((s) => s.project);
  const selected = useStore((s) => s.selectedFinding);
  const select = useStore((s) => s.selectFinding);
  const addFindings = useStore((s) => s.addFindings);
  const loadDemo = useStore((s) => s.loadDemo);
  const notify = useStore((s) => s.notify);
  const { result } = useResult();
  const [q, setQ] = useState('');
  const [band, setBand] = useState<BandFilter>('todas');
  const [showClosed, setShowClosed] = useState(true);
  // Con proyectos grandes se agrupa por CVE desde el principio; con pocos hallazgos, se elige.
  const [agrupado, setAgrupado] = useState(() => project.findings.length > 1500);
  const [desplegados, setDesplegados] = useState<ReadonlySet<string>>(() => new Set());
  const alternar = useCallback((clave: string) => setDesplegados((d) => { const n = new Set(d); if (n.has(clave)) n.delete(clave); else n.add(clave); return n; }), []);
  const [editing, setEditing] = useState<Finding | 'nuevo' | null>(null);
  const [accepting, setAccepting] = useState<Finding | null>(null);
  const [validating, setValidating] = useState<Finding | null>(null);
  const [showNmap, setShowNmap] = useState(false);
  const [showScan, setShowScan] = useState(false);
  const [showBloodhound, setShowBloodhound] = useState(false);
  const [showTabla, setShowTabla] = useState(false);
  // Listas largas: solo se pinta lo visible, y solo la tabla (escritorio) o solo las tarjetas (móvil), no las dos.
  const escritorio = useMedia('(min-width: 640px)');
  const tablaCont = useRef<HTMLDivElement>(null);
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  const tarjetasRef = useRef<HTMLUListElement>(null);
  const contenido = useCallback(() => document.getElementById('contenido'), []);

  const fById = useMemo(() => new Map(project.findings.map((f) => [f.id, f])), [project.findings]);
  const aById = useMemo(() => new Map(project.assets.map((a) => [a.id, a])), [project.assets]);
  const rows = useMemo(() => result.scored.filter((s) => {
    const f = fById.get(s.id);
    if (!f) return false;
    if (band !== 'todas' && s.band !== band) return false;
    if (!showClosed && (f.status === 'mitigado' || f.status === 'no_explotable')) return false;
    if (!q) return true;
    const hay = `${f.id} ${f.title} ${f.cve ?? ''} ${aById.get(f.assetId)?.name ?? ''}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  }), [result.scored, fById, aById, band, showClosed, q]);
  const { elementos, grupos } = useMemo(() => (agrupado ? agrupar(rows, fById, desplegados) : { elementos: rows.map((s): Elemento => ({ tipo: 'fila', s })), grupos: 0 }), [agrupado, rows, fById, desplegados]);
  const vT = useVentana(escritorio ? elementos.length : 0, 58, tablaCont, tbodyRef);
  const vM = useVentana(escritorio ? 0 : elementos.length, 104, contenido, tarjetasRef);
  const nActivos = (g: Grupo) => L(plural(g.activos, 'activo', 'activos'), plural(g.activos, 'asset', 'assets'));

  const onImport = async (file: File) => {
    try {
      const text = await readFile(file, MAX_FICHERO);
      const { findings, rejected, truncated } = importFindings(text, project.assets);
      if (!findings.length) { notify(L('No se ha encontrado ningún hallazgo válido en el archivo.', 'No valid finding was found in the file.'), 'error'); return; }
      addFindings(findings);
      const orphan = findings.filter((f) => !aById.has(f.assetId)).length;
      notify(L(`Importados ${plural(findings.length, 'hallazgo', 'hallazgos')}${rejected ? `, ${plural(rejected, 'fila descartada', 'filas descartadas')}` : ''}${orphan ? `; ${orphan} sin activo conocido` : ''}${truncated ? `; ${plural(truncated, 'fila no leída', 'filas no leídas')} por superar el máximo de ${MAX_FILAS.toLocaleString('es-ES')}` : ''}.`, `Imported ${plural(findings.length, 'finding', 'findings')}${rejected ? `, ${plural(rejected, 'row discarded', 'rows discarded')}` : ''}${orphan ? `; ${orphan} without a known asset` : ''}${truncated ? `; ${truncated} rows not read (over the ${MAX_FILAS.toLocaleString('en-GB')} limit)` : ''}.`), rejected || orphan || truncated ? 'info' : 'ok');
    } catch (e) {
      notify(e instanceof Error ? e.message : L('No se pudo leer el archivo.', 'The file could not be read.'), 'error');
    }
  };

  const sel = selected ? result.scored.find((s) => s.id === selected) : undefined;
  const selF = selected ? fById.get(selected) : undefined;

  return (
    <>
      <TopBar title={c.prioTitle} />
      <div className="mx-auto max-w-[1240px] px-4 pb-6 sm:px-8">
        <PageHeader
          icon={<Radar />}
          eyebrow={L('Fases 2 y 3 · Descubrimiento y priorización', 'Stages 2 & 3 · Discovery and prioritization')}
          title={L('Catálogo de exposición', 'Exposure catalog')}
          badge={project.demo ? <DemoBadge /> : undefined}
          lead={L('Cada hallazgo con su puntuación de 0 a 100, explicada factor a factor: severidad, explotación real (KEV, EPSS), criticidad, exposición y cercanía a un activo crítico.', 'Every finding with its 0–100 score, explained factor by factor: severity, real exploitation (KEV, EPSS), criticality, exposure and closeness to a critical asset.')}
          actions={<>
            <button type="button" className="btn" onClick={() => setShowScan(true)}><FileSearch className="size-4" />{L('Importar escáner', 'Import scanner')}</button>
            <button type="button" className="btn" onClick={() => setShowNmap(true)}><Radar className="size-4" />{c.importNmap}</button>
            <button type="button" className="btn" onClick={() => setShowBloodhound(true)}><Users className="size-4" />{c.importBh}</button>
            <button type="button" className="btn" onClick={() => setShowTabla(true)}><Upload className="size-4" />{L('Importar JSON/CSV', 'Import JSON/CSV')}</button>
            <button type="button" className="btn btn-primary" onClick={() => setEditing('nuevo')} disabled={project.assets.length === 0}><Plus className="size-4" />{L('Añadir hallazgo', 'Add finding')}</button>
          </>}
        />
        <div className="mt-5" />
        {project.findings.length === 0 ? (
          <div className="panel">
            <Empty icon={<Radar />} title={c.noFindings} text={c.noFindingsText}>
              <button type="button" className="btn btn-primary" onClick={() => setShowNmap(true)}><Radar />{c.importNmapScan}</button>
              <button type="button" className="btn" onClick={() => setShowScan(true)}><FileSearch />{L('Importar escáner', 'Import scanner')}</button>
              <button type="button" className="btn" onClick={() => setShowBloodhound(true)}><Users />{c.importBh}</button>
              <button type="button" className="btn" onClick={() => { loadDemo(); notify(c.demoLoadedShort); }}><Sparkles />{c.loadDemo}</button>
              <button type="button" className="btn" onClick={() => download('plantilla-hallazgos.csv', CSV_TEMPLATE, 'text/csv;charset=utf-8')}><FileSpreadsheet />{L('Descargar plantilla CSV', 'Download CSV template')}</button>
            </Empty>
          </div>
        ) : (
          <section className="panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b border-hairline px-4 py-3">
              <div className="relative w-full sm:w-[280px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
                <input className="field pl-9" placeholder={L('Buscar por ID, CVE, título o activo', 'Search by ID, CVE, title or asset')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('Buscar hallazgos', 'Search findings')} />
              </div>
              <Segmented<BandFilter>
                label={L('Filtrar por prioridad', 'Filter by priority')} value={band} onChange={setBand}
                options={[{ value: 'todas', label: c.allBands }, ...(['critica', 'alta', 'media', 'baja'] as Band[]).map((b) => ({ value: b, label: <span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full" style={{ background: BAND_COLOR[b] }} />{c.band[b]}</span> }))]}
              />
              <label className="ml-auto flex items-center gap-2 text-xs text-ink-3">
                <input type="checkbox" checked={agrupado} onChange={(e) => setAgrupado(e.target.checked)} className="accent-[var(--color-accent)]" data-testid="agrupar-cve" />
                {L('Agrupar por CVE', 'Group by CVE')}
              </label>
              <label className="flex items-center gap-2 text-xs text-ink-3" title={L('Mitigados y no explotables', 'Mitigated and not exploitable')}>
                <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} className="accent-[var(--color-accent)]" />
                {L('Mostrar cerrados', 'Show closed')}
              </label>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => download('plantilla-hallazgos.csv', CSV_TEMPLATE, 'text/csv;charset=utf-8')}><FileSpreadsheet />{L('Plantilla CSV', 'CSV template')}</button>
            </div>
            {/* Móvil: tarjetas en lugar de tabla */}
            {!escritorio && <ul ref={tarjetasRef} className="divide-hair sm:hidden" data-testid="tarjetas-hallazgos">
              {vM.arriba > 0 && <li aria-hidden="true" data-hueco="1" style={{ height: vM.arriba }} />}
              {elementos.slice(vM.inicio, vM.fin).map((el) => {
                if (el.tipo === 'grupo') {
                  const { g, abierto } = el;
                  const mejor = g.miembros[0];
                  return (
                    <li key={`g:${g.clave}`} data-grupo={g.clave}>
                      <button type="button" aria-expanded={abierto} onClick={() => alternar(g.clave)} className="row-interactive flex w-full items-start gap-3 px-4 py-3 text-left">
                        <Score score={mejor.score} band={mejor.band} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start gap-1"><ChevronRight className={`mt-0.5 size-4 shrink-0 text-ink-3 transition-transform ${abierto ? 'rotate-90' : ''}`} aria-hidden="true" /><span className="line-clamp-2 font-medium">{g.titulo}</span></span>
                          <span className="mt-0.5 block truncate text-xs text-ink-3"><span className="num">{g.cve}</span> · {L(`en ${nActivos(g)}`, `on ${nActivos(g)}`)} · {L(`${g.abiertos} abiertos`, `${g.abiertos} open`)}</span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-1">
                            {g.kev && <span className="chip" style={{ color: 'var(--color-critica)' }}><Flame />KEV</span>}
                            {g.exploit && <span className="chip"><Zap />Exploit</span>}
                            {g.enRuta && <span className="chip" style={{ color: 'var(--color-accent)' }}>{L('Ruta', 'Path')}</span>}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                }
                const sc = el.s;
                const f = fById.get(sc.id)!;
                const closed = f.status === 'mitigado' || f.status === 'no_explotable';
                return (
                  <li key={sc.id} className={el.grupo ? 'bg-ground' : undefined}>
                    <button type="button" className={`row-interactive flex w-full items-start gap-3 py-3 pr-4 text-left ${el.grupo ? 'pl-9' : 'pl-4'} ${closed ? 'row-closed' : ''}`} aria-current={selected === sc.id ? 'true' : undefined} onClick={() => select(sc.id)}>
                      <Score score={sc.score} band={sc.band} muted={closed} />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 font-medium">{f.title}</span>
                        <span className="mt-0.5 block truncate text-xs text-ink-3"><span className="num">{f.cve ?? f.id}</span> · {aById.get(f.assetId)?.name ?? f.assetId}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-1">
                          {f.kev && <span className="chip" style={closed ? undefined : { color: 'var(--color-critica)' }}><Flame />KEV</span>}
                          {f.exploitPublic && <span className="chip"><Zap />Exploit</span>}
                          {sc.onAttackPath && <span className="chip" style={closed ? undefined : { color: 'var(--color-accent)' }}>{L('Ruta', 'Path')}</span>}
                          <StatusPill status={f.status} />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {vM.abajo > 0 && <li aria-hidden="true" data-hueco="1" style={{ height: vM.abajo }} />}
              {rows.length === 0 && <li className="px-4 py-10 text-center text-ink-3">{L('Ningún hallazgo coincide con el filtro.', 'No finding matches the filter.')}</li>}
            </ul>}
            {escritorio && <div ref={tablaCont} className="hidden max-h-[calc(100dvh-14rem)] overflow-auto sm:block">
              <table className="table" aria-rowcount={vT.activa ? elementos.length + 1 : undefined}>
                <thead>
                  <tr aria-rowindex={vT.activa ? 1 : undefined}>
                    <th className="w-[6.5rem]">{L('Puntuación', 'Score')}</th>
                    <th>{L('Hallazgo', 'Finding')}</th>
                    <th>{c.thAsset}</th>
                    <th className="text-right">CVSS</th>
                    <th className="text-right">EPSS</th>
                    <th>{L('Señales', 'Signals')}</th>
                    <th>{L('Estado', 'Status')}</th>
                  </tr>
                </thead>
                <tbody ref={tbodyRef}>
                  {vT.arriba > 0 && <tr aria-hidden="true" data-hueco="1" style={{ height: vT.arriba }}><td colSpan={7} className="p-0" /></tr>}
                  {elementos.slice(vT.inicio, vT.fin).map((el, i) => {
                    const fila = vT.activa ? vT.inicio + i + 2 : undefined;
                    if (el.tipo === 'grupo') {
                      const { g, abierto } = el;
                      const mejor = g.miembros[0];
                      return (
                        <tr key={`g:${g.clave}`} aria-rowindex={fila} data-grupo={g.clave} className="row-interactive" onClick={() => alternar(g.clave)}>
                          <td><Score score={mejor.score} band={mejor.band} /></td>
                          <td className="max-w-[26rem]">
                            <button type="button" aria-expanded={abierto} onClick={(e) => { e.stopPropagation(); alternar(g.clave); }} className="flex max-w-full items-start gap-1 text-left">
                              <ChevronRight className={`mt-0.5 size-4 shrink-0 text-ink-3 transition-transform ${abierto ? 'rotate-90' : ''}`} aria-hidden="true" />
                              <span className="min-w-0">
                                <span className="block truncate font-medium">{g.titulo}</span>
                                <span className="mt-0.5 flex items-center gap-2 text-xs text-ink-3"><span className="num text-ink-2">{g.cve}</span><span>{L(`${plural(g.miembros.length, 'hallazgo', 'hallazgos')}`, `${plural(g.miembros.length, 'finding', 'findings')}`)}</span></span>
                              </span>
                            </button>
                          </td>
                          <td className="text-ink-2">{nActivos(g)}</td>
                          <td className="num text-right">{n1(g.cvss)}</td>
                          <td className="num text-right text-ink-2">{g.epss == null ? '—' : pct(g.epss)}</td>
                          <td>
                            <div className="flex gap-1">
                              {g.kev && <span className="chip" style={{ color: 'var(--color-critica)' }}><Flame />KEV</span>}
                              {g.exploit && <span className="chip"><Zap />Exploit</span>}
                              {g.enRuta && <span className="chip" style={{ color: 'var(--color-accent)' }}>{L('Ruta', 'Path')}</span>}
                            </div>
                          </td>
                          <td className="text-xs text-ink-2">{L(`${g.abiertos} de ${g.miembros.length} abiertos`, `${g.abiertos} of ${g.miembros.length} open`)}</td>
                        </tr>
                      );
                    }
                    const s = el.s;
                    const f = fById.get(s.id)!;
                    const closed = f.status === 'mitigado' || f.status === 'no_explotable';
                    return (
                      <tr key={s.id} aria-rowindex={fila} data-en-grupo={el.grupo} className={`row-interactive ${closed ? 'row-closed' : ''} ${el.grupo ? 'bg-ground' : ''}`} aria-selected={selected === s.id} onClick={() => select(s.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(s.id); } }}>
                        <td><Score score={s.score} band={s.band} muted={closed} /></td>
                        <td className={`max-w-[26rem] ${el.grupo ? 'pl-9' : ''}`}>
                          <div className="truncate font-medium">{f.title}</div>
                          <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-3">
                            <span className="num">{f.id}</span>
                            {f.cve && <span className="num text-ink-2">{f.cve}</span>}
                            <span>{kindLabel(f.kind)}</span>
                          </div>
                        </td>
                        <td className="max-w-[14rem]"><div className="truncate text-ink-2">{aById.get(f.assetId)?.name ?? <span className="text-alta">{L('Activo desconocido', 'Unknown asset')} ({f.assetId})</span>}</div></td>
                        <td className="num text-right">{n1(f.cvss)}</td>
                        <td className="num text-right text-ink-2">{f.epss == null ? '—' : pct(f.epss)}</td>
                        <td>
                          <div className="flex gap-1">
                            {f.kev && <span className="chip" style={closed ? undefined : { color: 'var(--color-critica)' }} title={L('En el catálogo CISA KEV', 'In the CISA KEV catalog')}><Flame />KEV</span>}
                            {f.exploitPublic && <span className="chip" title={L('Exploit público disponible', 'Public exploit available')}><Zap />Exploit</span>}
                            {s.onAttackPath && <span className="chip" style={closed ? undefined : { color: 'var(--color-accent)' }} title={L('El activo está en una ruta de ataque', 'The asset is on an attack path')}>{L('Ruta', 'Path')}</span>}
                          </div>
                        </td>
                        <td><StatusPill status={f.status} /></td>
                      </tr>
                    );
                  })}
                  {vT.abajo > 0 && <tr aria-hidden="true" data-hueco="1" style={{ height: vT.abajo }}><td colSpan={7} className="p-0" /></tr>}
                  {rows.length === 0 && <tr><td colSpan={7} className="py-10 text-center text-ink-3">{L('Ningún hallazgo coincide con el filtro.', 'No finding matches the filter.')}</td></tr>}
                </tbody>
              </table>
            </div>}
            <div className="border-t border-hairline px-4 py-2.5 text-xs text-ink-3">{L(`${rows.length.toLocaleString('es-ES')} de ${plural(project.findings.length, 'hallazgo', 'hallazgos')}${grupos ? ` · ${plural(grupos, 'CVE agrupado', 'CVE agrupados')}` : ''} · ordenados por puntuación`, `${rows.length.toLocaleString('en-GB')} of ${plural(project.findings.length, 'finding', 'findings')}${grupos ? ` · ${plural(grupos, 'CVE grouped', 'CVEs grouped')}` : ''} · sorted by score`)}</div>
          </section>
        )}
      </div>

      <Drawer
        open={!!(sel && selF) && !editing && !accepting && !validating}
        onClose={() => select(null)}
        title={selF && sel ? (
          <div>
            <div className="flex items-center gap-2 text-xs text-ink-3"><span className="num">{selF.id}</span>{selF.cve && <span className="num text-ink-2">{selF.cve}</span>}</div>
            <h2 className="title-md mt-1">{selF.title}</h2>
          </div>
        ) : ''}
        footer={selF && <FindingActions finding={selF} onEdit={() => setEditing(selF)} onAccept={() => setAccepting(selF)} onValidate={() => setValidating(selF)} />}
      >
        {sel && selF && <FindingDetail findingId={selF.id} />}
      </Drawer>

      <Drawer open={!!accepting} onClose={() => setAccepting(null)} title={accepting ? <div><div className="num text-xs text-ink-3">{accepting.id}</div><h2 className="title-md mt-1">{accepting.status === 'aceptado' ? L('Renovar la aceptación del riesgo', 'Renew the risk acceptance') : L('Aceptar el riesgo', 'Accept the risk')}</h2></div> : ''} width={500}>
        {accepting && <AcceptForm finding={accepting} band={result.scored.find((x) => x.id === accepting.id)?.band ?? 'media'} onDone={() => setAccepting(null)} />}
      </Drawer>

      <Drawer open={!!validating} onClose={() => setValidating(null)} title={validating ? <div><div className="num text-xs text-ink-3">{validating.id}</div><h2 className="title-md mt-1">{L('Registrar la validación', 'Record the validation')}</h2></div> : ''} width={500}>
        {validating && <ValidationForm finding={validating} onDone={() => setValidating(null)} />}
      </Drawer>

      <Drawer open={!!editing} onClose={() => setEditing(null)} title={<h2 className="title-md">{editing === 'nuevo' ? L('Nuevo hallazgo', 'New finding') : L('Editar hallazgo', 'Edit finding')}</h2>} width={500}>
        {editing && <FindingForm initial={editing === 'nuevo' ? null : editing} onDone={() => setEditing(null)} />}
      </Drawer>

      <Modal open={showScan} onClose={() => setShowScan(false)} title={L('Importar escáner o inteligencia', 'Import scanner or intelligence')} subtitle={L('Escáneres, validación ofensiva (ZAP, Burp, PingCastle, Certipy), CISA KEV y FIRST EPSS', 'Scanners, offensive validation (ZAP, Burp, PingCastle, Certipy), CISA KEV and FIRST EPSS')} maxWidth={720}>
        <ScanUploader onDone={() => setShowScan(false)} />
      </Modal>

      <Modal open={showNmap} onClose={() => setShowNmap(false)} title={L('Ingesta de escaneo Nmap (XML)', 'Nmap scan intake (XML)')} maxWidth={680}>
        <NmapUploader onDone={() => setShowNmap(false)} />
      </Modal>

      <Modal open={showTabla} onClose={() => setShowTabla(false)} title={L('Importar hallazgos en JSON o CSV', 'Import findings as JSON or CSV')} subtitle={L('Para los que ya tienes en una hoja de cálculo o en otra herramienta', 'For the ones you already keep in a spreadsheet or another tool')} maxWidth={620}>
        <div data-testid="importador-tabla">
          <ZonaSoltar
            icono={<FileSpreadsheet />} accept=".json,.csv,application/json,text/csv" onFichero={(f) => { setShowTabla(false); void onImport(f); }}
            titulo={L('Arrastra aquí el JSON o el CSV', 'Drop the JSON or CSV here')} detalle={L('El CSV usa las columnas de la plantilla. El archivo no sale de este navegador.', 'The CSV uses the template’s columns. The file never leaves this browser.')}
            boton={L('Elegir archivo', 'Choose file')} etiqueta={L('Hallazgos en JSON o CSV', 'Findings as JSON or CSV')}
          />
        </div>
      </Modal>
      <Modal open={showBloodhound} onClose={() => setShowBloodhound(false)} title={L('Ingesta de Active Directory (BloodHound)', 'Active Directory intake (BloodHound)')} maxWidth={680}>
        <BloodHoundUploader onDone={() => setShowBloodhound(false)} />
      </Modal>
    </>
  );
}

export function StatusPill({ status }: { status: FindingStatus }) {
  const color = status === 'validado' ? 'var(--color-critica)' : status === 'mitigado' ? 'var(--color-ok)' : status === 'no_explotable' ? 'var(--color-ink-3)' : 'var(--color-ink-2)';
  useStore((s) => s.lang); // vuelve a pintar al cambiar de idioma
  return <span className="chip" style={{ color }}>{statusLabel(status)}</span>;
}

function FindingDetail({ findingId }: { findingId: string }) {
  const lang = useStore((s) => s.lang);
  const L = useL();
  const { result } = useResult();
  const project = useStore((s) => s.project);
  const s = result.scored.find((x) => x.id === findingId)!;
  const f = project.findings.find((x) => x.id === findingId)!;
  const asset = project.assets.find((a) => a.id === f.assetId);
  const g = guideIn(lang, f.remediation, f.kind);
  const done = project.progress?.[f.id] ?? [];
  const toggleStep = useStore((st) => st.toggleStep);
  const setFocusTechnique = useStore((st) => st.setFocusTechnique);
  const setView = useStore((st) => st.setView);
  const techs = techniquesOf(f);
  const cve = f.cve && /^CVE-\d{4}-\d{4,7}$/i.test(f.cve) ? f.cve.toUpperCase() : null;
  const refs = [
    ...(cve ? [
      { label: `NVD · ${cve}`, href: `https://nvd.nist.gov/vuln/detail/${cve}` },
      { label: 'CISA KEV', href: `https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext=${cve}` },
      { label: 'FIRST EPSS', href: 'https://www.first.org/epss/' },
    ] : []),
    ...(g.reference ? [{ label: L('Guía del fabricante', 'Vendor guidance'), href: g.reference }] : []),
  ];
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <span className="display-num text-[2.5rem] leading-none" style={{ color: BAND_COLOR[s.band] }}>{n1(s.score)}</span>
        <div className="flex flex-col items-start gap-1">
          <BandBadge band={s.band} />
          <span className="text-xs text-ink-3">{L('SLA de remediación', 'Remediation SLA')}: <span className="num text-ink-2">{s.slaDays}</span> {L('días', 'days')}</span>
        </div>
      </div>
      <p className="rounded-xl bg-ground px-3.5 py-3 text-[0.8125rem] leading-relaxed text-ink-2 shadow-[inset_0_0_0_1px_var(--color-hairline)]">{explanationIn(lang, s, f, asset)}</p>
      {f.exception && <RiskCard finding={f} />}
      {f.validation && <ValidationCard finding={f} />}
      {f.status === 'mitigado' && <RetestCard finding={f} />}
      <div>
        <h3 className="label mb-2 font-medium">{L('Desglose de la puntuación', 'Score breakdown')}</h3>
        <ul className="flex flex-col gap-3">
          {factorsIn(lang, s, f, asset).map((fa) => (
            <li key={fa.key}>
              <div className="flex items-baseline justify-between gap-3 text-[0.8125rem]">
                <span className="font-medium">{fa.label}</span>
                <span className="num text-ink-2">{fa.points > 0 && fa.key === 'validacion' ? '+' : ''}{n1(fa.points)}{fa.max > 0 && <span className="text-ink-3"> / {fa.max}</span>}</span>
              </div>
              {fa.max > 0 && <div className="mt-1.5"><ScoreBar value={fa.points} max={fa.max} color={fa.key === 'validacion' ? 'var(--color-critica)' : 'var(--color-accent)'} /></div>}
              <div className="mt-1 text-xs text-ink-3">{fa.detail}</div>
            </li>
          ))}
        </ul>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[0.8125rem]">
        <div><dt className="label">{L('Activo', 'Asset')}</dt><dd>{asset?.name ?? f.assetId}</dd></div>
        <div><dt className="label">IP / CIDR</dt><dd className="num">{asset?.ip || '—'}</dd></div>
        <div><dt className="label">{L('Tipo', 'Type')}</dt><dd>{kindLabel(f.kind)}</dd></div>
        <div><dt className="label">{L('Detectado', 'Detected')}</dt><dd className="num">{f.detectedAt ?? '—'}</dd></div>
        {f.technique && <div className="col-span-2"><dt className="label">{L('Movimiento que habilita', 'Movement it enables')}</dt><dd>{f.technique}</dd></div>}
        {f.description && <div className="col-span-2"><dt className="label">{L('Descripción', 'Description')}</dt><dd className="text-ink-2">{f.description}</dd></div>}
      </dl>
      <div data-testid="attack-hallazgo">
        <h3 className="label mb-2 font-medium">MITRE ATT&amp;CK <span className="font-normal text-ink-3">· {f.attack?.length ? L('fijadas por el analista', 'pinned by the analyst') : L('inferidas', 'inferred')}</span></h3>
        {techs.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {techs.map((id) => {
              const t = techniqueById(id)!;
              return (
                <li key={id}>
                  <button type="button" className="chip transition-transform duration-150 ease-[var(--ease-out)] hover:bg-surface-3 active:scale-[0.97]" style={{ background: 'var(--color-surface-2)', color: 'var(--color-ink-2)' }} onClick={() => { setFocusTechnique(id); setView('mitre'); }} aria-label={L(`Ver ${id} ${t.nameEs} en el mapa ATT&CK`, `Show ${id} ${t.name} on the ATT&CK map`)}>
                    <span className="num">{id}</span><span>{lang === 'es' ? t.nameEs : t.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-xs text-ink-3">{L('Sin técnica identificable. Puedes fijarla al editar el hallazgo.', 'No identifiable technique. You can pin one when editing the finding.')}</p>}
      </div>
      <div>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h3 className="label font-medium">{L('Remediación', 'Remediation')} · {g.owner}</h3>
          <span className="num text-xs text-ink-3" data-testid="pasos-hechos">{done.length}/{g.steps.length}</span>
        </div>
        <ol className="flex flex-col gap-1">
          {g.steps.map((st, i) => (
            <li key={st}>
              <label className="step-row">
                <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" checked={done.includes(i)} onChange={() => toggleStep(f.id, i)} />
                <span className={done.includes(i) ? 'text-ink-3 line-through decoration-ink-3/60' : 'text-ink-2'}>{st}</span>
              </label>
            </li>
          ))}
        </ol>
      </div>
      <FindingControls finding={f} band={s.band} />
      <div>
        <h3 className="label mb-2 font-medium">{L('Referencias', 'References')}</h3>
        <ul className="flex flex-wrap gap-2">
          {refs.map((r) => (
            <li key={r.href}>
              <a className="btn btn-sm" href={r.href} target="_blank" rel="noopener noreferrer"><ExternalLink />{r.label}</a>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-ink-3">{L('Se abren en una pestaña nueva. CTEM-Nexus no consulta estas fuentes por su cuenta.', 'They open in a new tab. CTEM-Nexus never queries these sources by itself.')}</p>
      </div>
    </div>
  );
}

/** Controles afectados (Rosetta) con sus identificadores por norma, el estado declarado en Rosetta y dónde practicarlo en ARGOS. */
function FindingControls({ finding: f, band }: { finding: Finding; band: Band }) {
  const L = useL();
  const lang = useStore((st) => st.lang);
  const rosetta = useStore((st) => st.project.rosetta);
  const ids = controlsFor(f);
  const ST: Record<string, string> = { implantado: L('implantado', 'implemented'), parcial: L('parcial', 'partial'), pendiente: L('pendiente', 'pending'), 'no-aplica': L('no aplica', 'not applicable') };
  const serious = isActive(f) && (band === 'critica' || band === 'alta');
  const argos = argosFor(f);
  return (
    <>
      <div data-testid="controles-hallazgo">
        <h3 className="label mb-2 font-medium">{L('Controles afectados', 'Affected controls')} <span className="font-normal text-ink-3">· Rosetta Multinorma</span></h3>
        <ul className="flex flex-col gap-2">
          {ids.map((id) => {
            const c = CONTROLS[id];
            const st = rosetta?.estados[id];
            const clash = serious && st === 'implantado';
            return (
              <li key={id} className="rounded-xl bg-ground px-3 py-2.5 text-[0.8125rem] shadow-[inset_0_0_0_1px_var(--color-hairline)]">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="num font-semibold">{id}</span>
                  <span>{lang === 'en' ? c.titleEn : c.title}</span>
                  {st && <span className="chip" style={clash ? { color: 'var(--color-alta)', background: 'color-mix(in oklab, var(--color-alta) 14%, transparent)' } : undefined}>{clash && <AlertTriangle aria-hidden />}{L('Rosetta', 'Rosetta')}: {ST[st]}</span>}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-ink-3">
                  {[c.ens.length ? `ENS ${c.ens.join(', ')}` : '', c.iso27001.length ? `ISO/IEC 27001 ${c.iso27001.join(', ')}` : '', c.nis2.length ? `NIS2 ${c.nis2.join(', ')}` : '', c.nist.length ? `NIST CSF ${c.nist.join(', ')}` : '', c.dora.length ? `DORA art. ${c.dora.join(', ')}` : ''].filter(Boolean).join(' · ')}
                </p>
                {clash && <p className="mt-1 text-xs text-alta">{L('Declarado implantado en Rosetta con este hallazgo abierto: revisa la declaración o corrígelo antes de la auditoría.', 'Declared implemented in Rosetta with this finding open: review the statement or fix it before the audit.')}</p>}
              </li>
            );
          })}
        </ul>
      </div>
      <div data-testid="argos-hallazgo">
        <h3 className="label mb-2 font-medium">{L('Practica esto en ARGOS', 'Practise this in ARGOS')}</h3>
        <ul className="flex flex-col gap-1.5">
          {argos.map((m) => (
            <li key={m.id} className="text-[0.8125rem]">
              <a className="inline-flex items-center gap-1 font-medium text-accent underline-offset-2 hover:underline" href={argosUrl(m.id)} target="_blank" rel="noopener noreferrer">{lang === 'en' ? m.nameEn : m.name}<ExternalLink className="size-3" aria-hidden /><span className="sr-only">{L('(se abre en otra pestaña)', '(opens in a new tab)')}</span></a>
              <span className="text-ink-3"> · {lang === 'en' ? m.whyEn : m.why}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function FindingActions({ finding, onEdit, onAccept, onValidate }: { finding: Finding; onEdit: () => void; onAccept: () => void; onValidate: () => void }) {
  const L = useL();
  const setStatus = useStore((s) => s.setStatus);
  const revoke = useStore((s) => s.revokeRisk);
  const canAccept = finding.status === 'abierto' || finding.status === 'validado';
  const del = useStore((s) => s.deleteFinding);
  const notify = useStore((s) => s.notify);
  return (
    <div className="flex flex-col gap-3">
      <Segmented<FindingStatus>
        label={L('Estado del hallazgo', 'Finding status')} value={finding.status}
        onChange={(st) => { setStatus(finding.id, st); notify(`${finding.id}: ${statusLabel(st).toLowerCase()}.`); }}
        options={(['abierto', 'validado', 'no_explotable', 'mitigado'] as FindingStatus[]).map((st) => ({ value: st, label: statusLabel(st) }))}
      />
      <div className="flex gap-2">
        <button type="button" className="btn btn-sm" onClick={onEdit}><Pencil />{L('Editar', 'Edit')}</button>
        {finding.status !== 'mitigado' && finding.status !== 'aceptado' && <button type="button" className="btn btn-sm" onClick={onValidate}><Swords />{L('Validar', 'Validate')}</button>}
        {canAccept && <button type="button" className="btn btn-sm" onClick={onAccept}><ShieldOff />{L('Aceptar riesgo', 'Accept risk')}</button>}
        {finding.status === 'aceptado' && <>
          <button type="button" className="btn btn-sm" onClick={onAccept}><ShieldOff />{L('Renovar', 'Renew')}</button>
          <button type="button" className="btn btn-sm" onClick={() => { revoke(finding.id); notify(L(`${finding.id}: aceptación retirada; vuelve a ${statusLabel(finding.exception?.previous ?? 'abierto').toLowerCase()}.`, `${finding.id}: acceptance withdrawn; back to ${statusLabel(finding.exception?.previous ?? 'abierto').toLowerCase()}.`), 'info'); }}><Undo2 />{L('Retirar', 'Withdraw')}</button>
        </>}
        <button type="button" className="btn btn-sm btn-ghost btn-danger ml-auto" onClick={() => { del(finding.id); notify(L(`Hallazgo ${finding.id} eliminado.`, `Finding ${finding.id} deleted.`), 'info'); }}><Trash2 />{L('Eliminar', 'Delete')}</button>
      </div>
    </div>
  );
}

const RESULT_LABEL = (L: (es: string, en: string) => string): Record<ValidationResult, string> => ({ explotado: L('Explotado', 'Exploited'), no_explotable: L('No explotable', 'Not exploitable'), mitigado_control: L('Mitigado por un control', 'Mitigated by a control') });

function ValidationCard({ finding: f }: { finding: Finding }) {
  const L = useL();
  const v = f.validation!;
  const tone = v.result === 'explotado' ? 'var(--color-critica)' : 'var(--color-ok)';
  return (
    <section className="rounded-xl px-3.5 py-3 text-[0.8125rem]" style={{ background: `color-mix(in oklab, ${tone} 8%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${tone} 30%, transparent)` }} data-testid="ficha-validacion" aria-label={L('Validación ofensiva', 'Offensive validation')}>
      <h3 className="flex items-center gap-2 font-semibold" style={{ color: tone }}><Swords className="size-4" />{L('Validación', 'Validation')}: {RESULT_LABEL(L)[v.result]}</h3>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
        <div><dt className="label">{L('Por', 'By')}</dt><dd>{v.by}</dd></div>
        <div><dt className="label">{L('Fecha', 'Date')}</dt><dd className="num">{v.at}</dd></div>
        {v.technique && <div className="col-span-2"><dt className="label">ATT&amp;CK</dt><dd className="num">{v.technique}{techniqueById(v.technique) ? ` · ${L(techniqueById(v.technique)!.nameEs, techniqueById(v.technique)!.name)}` : ''}</dd></div>}
        <div className="col-span-2"><dt className="label">{L('Prueba', 'Proof')}</dt><dd className="whitespace-pre-wrap break-words text-ink-2">{v.proof}</dd></div>
      </dl>
    </section>
  );
}

function RetestCard({ finding: f }: { finding: Finding }) {
  const L = useL();
  const confirm = useStore((s) => s.confirmRetest);
  const notify = useStore((s) => s.notify);
  const author = useStore((s) => s.settings.profile?.nombre?.trim() || '');
  const r = f.retest;
  const verified = r?.state === 'verificado';
  const tone = verified ? 'var(--color-ok)' : 'var(--color-media)';
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-[0.8125rem]" style={{ background: `color-mix(in oklab, ${tone} 8%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${tone} 30%, transparent)` }} data-testid="ficha-retest">
      <div>
        <h3 className="flex items-center gap-2 font-semibold" style={{ color: tone }}><BadgeCheck className="size-4" />{verified ? L('Corrección verificada', 'Fix verified') : L('Pendiente de verificar', 'Pending verification')}</h3>
        <p className="mt-0.5 text-xs text-ink-3">{verified ? L(`El ${r?.verifiedAt ?? '—'} · ${r?.by ?? 'analista'}`, `On ${r?.verifiedAt ?? '—'} · ${r?.by ?? 'analyst'}`) : L(`Mitigado el ${r?.since ?? f.resolvedAt ?? '—'}. Se verifica solo cuando un escaneo de la misma herramienta ya no lo ve, o confírmalo tú.`, `Mitigated on ${r?.since ?? f.resolvedAt ?? '—'}. It is verified when a scan by the same tool no longer sees it, or confirm it yourself.`)}</p>
      </div>
      {!verified && <button type="button" className="btn btn-sm" onClick={() => { confirm(f.id, author ? L(`analista (${author})`, `analyst (${author})`) : L('analista', 'analyst')); notify(L(`${f.id}: corrección verificada.`, `${f.id}: fix verified.`)); }}><BadgeCheck />{L('Confirmar verificación', 'Confirm verification')}</button>}
    </section>
  );
}

function ValidationForm({ finding, onDone }: { finding: Finding; onDone: () => void }) {
  const L = useL();
  const record = useStore((s) => s.recordValidation);
  const notify = useStore((s) => s.notify);
  const author = useStore((s) => s.settings.profile?.nombre?.trim() || '');
  const today = isoDay(new Date());
  const suggested = techniquesOf(finding)[0] ?? '';
  const [v, setV] = useState<Validation>(() => finding.validation ?? { result: 'explotado', at: today, by: author, technique: suggested, proof: '' });
  const [tried, setTried] = useState(false);
  const errors = validateValidation(v, today);
  const MSG: Record<ValidationError, string> = {
    resultado: L('Elige un resultado.', 'Choose a result.'),
    responsable: L('Indica quién hizo la prueba.', 'Say who ran the test.'),
    fecha: L('Fecha no válida.', 'Invalid date.'),
    futura: L('La fecha no puede ser futura.', 'The date cannot be in the future.'),
    tecnica: L('Formato ATT&CK: T1234 o T1234.001.', 'ATT&CK format: T1234 or T1234.001.'),
    prueba: L('Describe la prueba con al menos 10 caracteres (sin credenciales).', 'Describe the proof in at least 10 characters (no credentials).'),
  };
  const err = (k: ValidationError) => (tried && errors.includes(k) ? MSG[k] : null);
  const set = <K extends keyof Validation>(k: K, val: Validation[K]) => setV((p) => ({ ...p, [k]: val }));
  const RL = RESULT_LABEL(L);
  return (
    <form className="flex flex-col gap-4" data-testid="form-validacion" noValidate onSubmit={(e) => {
      e.preventDefault();
      setTried(true);
      if (errors.length) return;
      record(finding.id, { ...v, by: v.by.trim(), technique: v.technique.trim().toUpperCase(), proof: v.proof.trim() });
      notify(L(`${finding.id}: validación registrada (${RL[v.result].toLowerCase()}).`, `${finding.id}: validation recorded (${RL[v.result].toLowerCase()}).`));
      onDone();
    }}>
      <p className="rounded-xl bg-ground px-3.5 py-3 text-[0.8125rem] leading-relaxed text-ink-2 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
        <span className="font-medium text-ink">{finding.title}</span><br />
        {L('«Explotado» deja el hallazgo validado (+5 puntos). «No explotable» o «mitigado por un control» lo dejan como no explotable (× 0,25) y cortan sus aristas en el grafo.', '“Exploited” marks the finding as validated (+5 points). “Not exploitable” or “mitigated by a control” mark it not exploitable (× 0.25) and cut its edges in the graph.')}
      </p>
      <Segmented<ValidationResult> label={L('Resultado de la prueba', 'Test result')} value={v.result} onChange={(r) => set('result', r)} options={VALIDATION_RESULTS.map((r) => ({ value: r, label: RL[r] }))} />
      <div className="grid grid-cols-2 gap-3">
        <Field label={L('Probado por', 'Tested by')} error={err('responsable')}><input className="field" value={v.by} aria-invalid={!!err('responsable')} onChange={(e) => set('by', e.target.value)} placeholder={L('Persona o equipo', 'Person or team')} /></Field>
        <Field label={L('Fecha', 'Date')} error={err('fecha') ?? err('futura')}><input className="field num" type="date" max={today} value={v.at} aria-invalid={!!(err('fecha') ?? err('futura'))} onChange={(e) => set('at', e.target.value)} /></Field>
      </div>
      <Field label={L('Técnica ATT&CK usada (opcional)', 'ATT&CK technique used (optional)')} error={err('tecnica')} hint={suggested ? L(`Sugerida: ${suggested}`, `Suggested: ${suggested}`) : undefined}><input className="field num" value={v.technique} aria-invalid={!!err('tecnica')} onChange={(e) => set('technique', e.target.value)} placeholder="T1190" /></Field>
      <Field label={L('Prueba', 'Proof')} error={err('prueba')} hint={L('Comando, salida resumida o captura descrita. No pegues contraseñas ni tokens.', 'Command, summarised output or described screenshot. Do not paste passwords or tokens.')}>
        <textarea className="field" rows={4} value={v.proof} aria-invalid={!!err('prueba')} onChange={(e) => set('proof', e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn btn-ghost" onClick={onDone}>{L('Cancelar', 'Cancel')}</button>
        <button type="submit" className="btn btn-primary">{L('Guardar validación', 'Save validation')}</button>
      </div>
    </form>
  );
}

function RiskCard({ finding: f }: { finding: Finding }) {
  const L = useL();
  const e = f.exception!;
  const live = f.status === 'aceptado';
  const { state, daysLeft } = exceptionState(e, isoDay(new Date()));
  const tone = !live ? 'var(--color-ink-3)' : state === 'por_caducar' ? 'var(--color-alta)' : 'var(--color-media)';
  const title = !live
    ? (state === 'caducada' ? L('Aceptación caducada', 'Expired acceptance') : L('Aceptación retirada', 'Withdrawn acceptance'))
    : state === 'por_caducar' ? L(`Riesgo aceptado · caduca en ${daysLeft} d`, `Risk accepted · expires in ${daysLeft} d`) : L('Riesgo aceptado', 'Risk accepted');
  return (
    <section className="rounded-xl px-3.5 py-3 text-[0.8125rem]" style={{ background: `color-mix(in oklab, ${tone} 9%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${tone} 30%, transparent)` }} data-testid="ficha-riesgo" aria-label={title}>
      <h3 className="flex items-center gap-2 font-semibold" style={{ color: tone }}><ShieldOff className="size-4" />{title}</h3>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
        <div><dt className="label">{L('Responsable', 'Owner')}</dt><dd>{e.owner || '—'}</dd></div>
        <div><dt className="label">{L('Caduca', 'Expires')}</dt><dd className="num">{e.expires}</dd></div>
        <div className="col-span-2"><dt className="label">{L('Motivo', 'Reason')}</dt><dd className="text-ink-2">{e.reason || '—'}</dd></div>
        {e.compensating && <div className="col-span-2"><dt className="label">{L('Control compensatorio', 'Compensating control')}</dt><dd className="text-ink-2">{e.compensating}</dd></div>}
      </dl>
      <p className="mt-2 text-xs text-ink-3">{L(`Aprobada el ${e.approvedAt || '—'} · al caducar vuelve a «${statusLabel(e.previous)}»`, `Approved on ${e.approvedAt || '—'} · on expiry it returns to “${statusLabel(e.previous)}”`)}</p>
    </section>
  );
}

function AcceptForm({ finding, band, onDone }: { finding: Finding; band: Band; onDone: () => void }) {
  const L = useL();
  const project = useStore((s) => s.project);
  const accept = useStore((s) => s.acceptRisk);
  const notify = useStore((s) => s.notify);
  const today = isoDay(new Date());
  const prev = finding.status === 'aceptado' ? finding.exception : undefined;
  const assetOwner = project.assets.find((a) => a.id === finding.assetId)?.owner ?? '';
  const [v, setV] = useState<ExceptionInput>({ owner: prev?.owner ?? assetOwner, reason: prev?.reason ?? '', expires: addDays(today, 90), compensating: prev?.compensating ?? '' });
  const [tried, setTried] = useState(false);
  const errors = validateException(finding, v, today, band);
  const MSG: Record<ExceptionError, string> = {
    estado: L('Solo se acepta el riesgo de hallazgos abiertos o validados.', 'Only open or validated findings can be accepted.'),
    responsable: L('Indica quién asume el riesgo (persona o área).', 'Say who owns the risk (person or area).'),
    motivo: L('Explica el motivo con al menos 10 caracteres.', 'Explain the reason in at least 10 characters.'),
    fecha: L('Fecha no válida.', 'Invalid date.'),
    pasada: L('La caducidad debe ser posterior a hoy.', 'The expiry must be after today.'),
    lejana: L(`Como mucho ${MAX_ACCEPT_DAYS} días: una aceptación se revisa al menos una vez al año.`, `At most ${MAX_ACCEPT_DAYS} days: an acceptance is reviewed at least once a year.`),
    compensatorio: L('En prioridad crítica o alta hace falta un control compensatorio.', 'Critical or high priority needs a compensating control.'),
  };
  const err = (k: ExceptionError) => (tried && errors.includes(k) ? MSG[k] : null);
  const set = <K extends keyof ExceptionInput>(k: K, val: string) => setV((p) => ({ ...p, [k]: val }));
  return (
    <form className="flex flex-col gap-4" data-testid="form-aceptacion" noValidate onSubmit={(e) => {
      e.preventDefault();
      setTried(true);
      if (errors.length) return;
      accept(finding.id, v);
      notify(L(`${finding.id}: riesgo aceptado hasta el ${v.expires}.`, `${finding.id}: risk accepted until ${v.expires}.`));
      onDone();
    }}>
      <p className="rounded-xl bg-ground px-3.5 py-3 text-[0.8125rem] leading-relaxed text-ink-2 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
        <span className="font-medium text-ink">{finding.title}</span><br />
        {L('El hallazgo sale de los abiertos y del SLA, pero sus rutas de ataque siguen en el grafo y su técnica en el mapa ATT&CK. Al caducar vuelve solo a su estado anterior.', 'The finding leaves the open list and the SLA, but its attack paths stay in the graph and its technique on the ATT&CK map. On expiry it returns to its previous state by itself.')}
      </p>
      {errors.includes('estado') && <p role="alert" className="text-[0.8125rem] text-critica">{MSG.estado}</p>}
      <Field label={L('Responsable del riesgo', 'Risk owner')} error={err('responsable')}><input className="field" value={v.owner} aria-invalid={!!err('responsable')} onChange={(e) => set('owner', e.target.value)} placeholder={L('p. ej. Dirección financiera', 'e.g. Finance department')} /></Field>
      <Field label={L('Motivo', 'Reason')} error={err('motivo')}><textarea className="field" rows={3} value={v.reason} aria-invalid={!!err('motivo')} onChange={(e) => set('reason', e.target.value)} placeholder={L('Por qué no se corrige ahora y qué lo impide', 'Why it is not fixed now and what prevents it')} /></Field>
      <Field label={L('Caduca el', 'Expires on')} error={err('fecha') ?? err('pasada') ?? err('lejana')} hint={L(`Entre mañana y ${addDays(today, MAX_ACCEPT_DAYS)}`, `Between tomorrow and ${addDays(today, MAX_ACCEPT_DAYS)}`)}>
        <input className="field num" type="date" min={addDays(today, 1)} max={addDays(today, MAX_ACCEPT_DAYS)} value={v.expires} aria-invalid={!!(err('fecha') ?? err('pasada') ?? err('lejana'))} onChange={(e) => set('expires', e.target.value)} />
      </Field>
      <Field label={(band === 'critica' || band === 'alta') ? L('Control compensatorio (obligatorio en crítica y alta)', 'Compensating control (required for critical and high)') : L('Control compensatorio (recomendado)', 'Compensating control (recommended)')} error={err('compensatorio')}>
        <textarea className="field" rows={2} value={v.compensating} aria-invalid={!!err('compensatorio')} onChange={(e) => set('compensating', e.target.value)} placeholder={L('p. ej. Segmentación y monitorización reforzada del servicio', 'e.g. Segmentation and stepped-up monitoring of the service')} />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn btn-ghost" onClick={onDone}>{L('Cancelar', 'Cancel')}</button>
        <button type="submit" className="btn btn-primary">{finding.status === 'aceptado' ? L('Renovar aceptación', 'Renew acceptance') : L('Aceptar riesgo', 'Accept risk')}</button>
      </div>
    </form>
  );
}

const CVE_RE = /^CVE-\d{4}-\d{4,7}$/i;

function FindingForm({ initial, onDone }: { initial: Finding | null; onDone: () => void }) {
  const lang = useStore((s) => s.lang);
  const L = useL();
  const project = useStore((s) => s.project);
  const upsert = useStore((s) => s.upsertFinding);
  const notify = useStore((s) => s.notify);
  const select = useStore((s) => s.selectFinding);
  const [f, setF] = useState<Finding>(() => initial ?? {
    id: nextId('H-', project.findings.map((x) => x.id)), title: '', kind: 'cve', cve: '', cvss: 7.5, epss: null, kev: false, exploitPublic: false,
    assetId: project.assets[0]?.id ?? '', status: 'abierto', remediation: 'patch_cve', detectedAt: new Date().toISOString().slice(0, 10), leadsTo: [], technique: '', edgeFrom: null,
  });
  const set = <K extends keyof Finding>(k: K, v: Finding[K]) => setF((p) => ({ ...p, [k]: v }));
  const [attackText, setAttackText] = useState(() => (initial?.attack ?? []).join(', '));
  const attackIds = [...new Set(attackText.split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean))];
  const unknownAttack = attackIds.filter((id) => !techniqueById(id));
  const attackErr = unknownAttack.length ? L(`No están en el catálogo: ${unknownAttack.join(', ')}`, `Not in the catalogue: ${unknownAttack.join(', ')}`) : null;
  const inferred = techniquesOf({ ...f, attack: [] });
  const cveErr = f.cve && !CVE_RE.test(f.cve) ? L('Formato esperado: CVE-AAAA-NNNN', 'Expected format: CVE-YYYY-NNNN') : null;
  const titleErr = !f.title.trim() ? L('Obligatorio', 'Required') : null;
  const dupErr = !initial && project.findings.some((x) => x.id === f.id) ? L('Ese ID ya existe', 'That ID already exists') : null;
  const valid = !cveErr && !titleErr && !dupErr && !attackErr && f.assetId;
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      e.preventDefault();
      if (!valid) return;
      const next: Finding = { ...f, title: f.title.trim(), cve: f.cve ? f.cve.toUpperCase() : null, technique: f.technique?.trim() || null, attack: attackIds };
      if (!attackIds.length) delete next.attack;
      upsert(next);
      notify(initial ? L(`Hallazgo ${f.id} actualizado.`, `Finding ${f.id} updated.`) : L(`Hallazgo ${f.id} añadido.`, `Finding ${f.id} added.`));
      select(f.id);
      onDone();
    }}>
      <div className="grid grid-cols-[8rem_1fr] gap-3">
        <Field label="ID" error={dupErr}><input className="field num" value={f.id} disabled={!!initial} onChange={(e) => set('id', e.target.value.trim())} /></Field>
        <Field label={L('Título', 'Title')} error={f.title ? null : titleErr}><input className="field" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder={L('p. ej. Log4Shell en el portal', 'e.g. Log4Shell on the portal')} autoFocus /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={L('Tipo', 'Type')}>
          <select className="field" value={f.kind} onChange={(e) => set('kind', e.target.value as FindingKind)}>
            {(['cve', 'configuracion', 'identidad'] as FindingKind[]).map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
          </select>
        </Field>
        <Field label="CVE" error={cveErr}><input className="field num" value={f.cve ?? ''} aria-invalid={!!cveErr} onChange={(e) => set('cve', e.target.value.trim())} placeholder="CVE-2021-44228" /></Field>
        <Field label="CVSS (0–10)"><input className="field num" type="number" min={0} max={10} step={0.1} value={f.cvss} onChange={(e) => set('cvss', Math.min(10, Math.max(0, Number(e.target.value))))} /></Field>
        <Field label="EPSS (0–1)" hint={L('Probabilidad de explotación en 30 días', 'Probability of exploitation in 30 days')}><input className="field num" type="number" min={0} max={1} step={0.001} value={f.epss ?? ''} onChange={(e) => set('epss', e.target.value === '' ? null : Math.min(1, Math.max(0, Number(e.target.value))))} /></Field>
      </div>
      <div className="flex gap-5 text-[0.8125rem]">
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[var(--color-accent)]" checked={f.kev} onChange={(e) => set('kev', e.target.checked)} />{L('En CISA KEV', 'In CISA KEV')}</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[var(--color-accent)]" checked={f.exploitPublic} onChange={(e) => set('exploitPublic', e.target.checked)} />{L('Exploit público', 'Public exploit')}</label>
      </div>
      <Field label={L('Activo afectado', 'Affected asset')}>
        <select className="field" value={f.assetId} onChange={(e) => set('assetId', e.target.value)}>
          {project.assets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
      <Field label={L('Guía de remediación', 'Remediation guide')}>
        <select className="field" value={f.remediation} onChange={(e) => set('remediation', e.target.value)}>
          {GUIDE_KEYS.map((k) => <option key={k} value={k}>{guideIn(lang, k).title}</option>)}
        </select>
      </Field>
      <fieldset className="flex flex-col gap-3 rounded-xl p-3 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
        <legend className="label px-1 font-medium">{L('Movimiento que habilita (opcional, para las rutas de ataque)', 'Movement it enables (optional, for attack paths)')}</legend>
        <Field label={L('Técnica', 'Technique')}><input className="field" value={f.technique ?? ''} onChange={(e) => set('technique', e.target.value)} placeholder={L('p. ej. Reutilización de credenciales', 'e.g. Credential reuse')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={L('Desde', 'From')} hint={L('Por defecto, el activo afectado', 'Defaults to the affected asset')}>
            <select className="field" value={f.edgeFrom ?? ''} onChange={(e) => set('edgeFrom', e.target.value || null)}>
              <option value="">{L('Activo afectado', 'Affected asset')}</option>
              {project.assets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label={L('Da acceso a', 'Gives access to')}>
            <select className="field" value={f.leadsTo?.[0] ?? ''} onChange={(e) => set('leadsTo', e.target.value ? [e.target.value] : [])}>
              <option value="">{L('Ninguno', 'None')}</option>
              {project.assets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
      </fieldset>
      <Field
        label={L('Técnicas MITRE ATT&CK (opcional)', 'MITRE ATT&CK techniques (optional)')}
        error={attackErr}
        hint={L(`Vacío = automáticas${inferred.length ? `: ${inferred.join(', ')}` : ''}. Separa los ID con comas.`, `Empty = automatic${inferred.length ? `: ${inferred.join(', ')}` : ''}. Separate IDs with commas.`)}
      >
        <input className="field num" value={attackText} aria-invalid={!!attackErr} onChange={(e) => setAttackText(e.target.value)} placeholder={inferred.join(', ') || 'T1190, T1059'} />
      </Field>
      <Field label={L('Descripción', 'Description')}><textarea className="field" rows={3} value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} /></Field>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn btn-ghost" onClick={onDone}>{L('Cancelar', 'Cancel')}</button>
        <button type="submit" className="btn btn-primary" disabled={!valid}>{initial ? L('Guardar cambios', 'Save changes') : L('Añadir hallazgo', 'Add finding')}</button>
      </div>
    </form>
  );
}
