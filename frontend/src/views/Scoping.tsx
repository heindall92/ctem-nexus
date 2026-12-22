import { Crown, Crosshair, Globe, Pencil, Plus, Radar, Sparkles, Trash2, TriangleAlert, Users } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { useVentana } from '../lib/ventana';
import { BloodHoundUploader } from '../components/BloodHoundUploader';
import { NmapUploader } from '../components/NmapUploader';
import { isCrown } from '../engine/engine';
import { ReglasRed } from '../components/ReglasRed';
import { isIpOrCidr } from '../engine/io';
import type { Asset, AssetType, NetworkRange } from '../engine/types';
import { Drawer, Modal, TopBar } from '../components/Shell';
import { DemoBadge, PageHeader, Empty, Field, SectionTitle, Toggle } from '../components/ui';
import { ipv4InCidr } from '../lib/format';
import { screen, useL } from '../i18n';
import { nextId, useStore } from '../store/store';

export function Scoping() {
  const L = useL();
  const c = screen[useStore((s) => s.lang)];
  const project = useStore((s) => s.project);
  const del = useStore((s) => s.deleteAsset);
  const loadDemo = useStore((s) => s.loadDemo);
  const notify = useStore((s) => s.notify);
  const [editing, setEditing] = useState<Asset | 'nuevo' | null>(null);
  const [showNmap, setShowNmap] = useState(false);
  const [showBloodhound, setShowBloodhound] = useState(false);
  const inScope = project.ranges.filter((r) => r.inScope);
  const outside = (a: Asset) => a.ip && inScope.length > 0 && inScope.every((r) => ipv4InCidr(a.ip, r.cidr) === false);
  const findingsPer = new Map<string, number>();
  for (const f of project.findings) if (f.status === 'abierto' || f.status === 'validado') findingsPer.set(f.assetId, (findingsPer.get(f.assetId) ?? 0) + 1);
  const crown = project.assets.filter(isCrown).length;
  // Miles de activos: solo se pintan las filas visibles (la página hace scroll en #contenido).
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  const contenido = useCallback(() => document.getElementById('contenido'), []);
  const v = useVentana(project.assets.length, 61, contenido, tbodyRef);

  return (
    <>
      <TopBar title={c.scopeTitle} />
      <div className="mx-auto flex max-w-[1240px] flex-col gap-5 px-4 pb-6 sm:px-8">
        <PageHeader
          icon={<Crosshair />}
          eyebrow={L('Fase 1 · Alcance', 'Stage 1 · Scoping')}
          title={c.surfaceTitle}
          badge={project.demo ? <DemoBadge /> : undefined}
          lead={c.surfaceLead}
          actions={<>
            <button type="button" className="btn" onClick={() => setShowNmap(true)}><Radar className="size-4" />{c.importNmap}</button>
            <button type="button" className="btn" onClick={() => setShowBloodhound(true)}><Users className="size-4" />{c.importBh}</button>
            <button type="button" className="btn btn-primary" onClick={() => setEditing('nuevo')}><Plus className="size-4" />{c.addAsset}</button>
          </>}
        />
        <section className="panel overflow-hidden">
          <SectionTitle
            title={c.assetsTitle}
            detail={c.assetsDetail(project.assets.length, crown)}
          />
          {project.assets.length === 0 ? (
            <Empty icon={<Crosshair />} title={c.noAssets} text={c.noAssetsText}>
              <button type="button" className="btn btn-primary" onClick={() => setEditing('nuevo')}><Plus />{c.addAsset}</button>
              <button type="button" className="btn" onClick={() => setShowNmap(true)}><Radar />{c.importNmapScan}</button>
              <button type="button" className="btn" onClick={() => { loadDemo(); notify(c.demoLoadedShort); }}><Sparkles />{c.loadDemo}</button>
            </Empty>
          ) : (
            <div className="overflow-x-auto border-t border-hairline">
              <table className="table" aria-rowcount={v.activa ? project.assets.length + 1 : undefined}>
                <thead><tr aria-rowindex={v.activa ? 1 : undefined}><th>{c.thAsset}</th><th>{c.thType}</th><th>{c.thIp}</th><th>{c.thOwner}</th><th>{c.thCrit}</th><th>{c.thExposure}</th><th>{c.thTags}</th><th className="text-right">{c.thOpen}</th><th><span className="sr-only">{L('Acciones', 'Actions')}</span></th></tr></thead>
                <tbody ref={tbodyRef}>
                  {v.arriba > 0 && <tr aria-hidden="true" data-hueco="1" style={{ height: v.arriba }}><td colSpan={9} className="p-0" /></tr>}
                  {project.assets.slice(v.inicio, v.fin).map((a, i) => (
                    <tr key={a.id} aria-rowindex={v.activa ? v.inicio + i + 2 : undefined}>
                      <td>
                        <div className="flex items-center gap-2 font-medium">
                          {isCrown(a) && <Crown className="size-3.5 text-accent" aria-label={c.crownJewel} />}
                          {a.name}
                        </div>
                        <div className="num text-xs text-ink-3">{a.id}</div>
                      </td>
                      <td className="text-ink-2">{c.assetTypes[a.type]}</td>
                      <td>
                        <span className="num text-ink-2">{a.ip || '—'}</span>
                        {outside(a) && <span className="ml-2 inline-flex items-center gap-1 text-xs text-alta" title={c.outOfScope}><TriangleAlert className="size-3.5" />{c.outOfScope}</span>}
                      </td>
                      <td className="text-ink-2">{a.owner || '—'}</td>
                      <td><Criticality value={a.criticality} /></td>
                      <td>{a.internetExposed ? <span className="chip" style={{ color: 'var(--color-alta)' }}><Globe />{c.internet}</span> : <span className="text-xs text-ink-3">{c.internal}</span>}</td>
                      <td><div className="flex max-w-[12rem] flex-wrap gap-1">{a.tags.map((t) => <span key={t} className="chip">{t}</span>)}</div></td>
                      <td className="num text-right">{findingsPer.get(a.id) ?? 0}</td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1">
                          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={L(`Editar ${a.name}`, `Edit ${a.name}`)} onClick={() => setEditing(a)}><Pencil /></button>
                          <button type="button" className="btn btn-ghost btn-sm btn-icon btn-danger" aria-label={L(`Eliminar ${a.name}`, `Delete ${a.name}`)} onClick={() => { del(a.id); notify(c.assetRemoved(a.name), 'info'); }}><Trash2 /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {v.abajo > 0 && <tr aria-hidden="true" data-hueco="1" style={{ height: v.abajo }}><td colSpan={9} className="p-0" /></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <Ranges />
        <ReglasRed />
      </div>
      <Drawer open={!!editing} onClose={() => setEditing(null)} title={<h2 className="title-md">{editing === 'nuevo' ? L('Nuevo activo', 'New asset') : L('Editar activo', 'Edit asset')}</h2>}>
        {editing && <AssetForm initial={editing === 'nuevo' ? null : editing} onDone={() => setEditing(null)} />}
      </Drawer>
      <Modal
        open={showNmap}
        onClose={() => setShowNmap(false)}
        title={L('Descubrimiento de activos con Nmap', 'Asset discovery with Nmap')}
        subtitle={L('Ingesta de escaneo de red XML (-sV -sC -O -oX)', 'Network scan intake, XML (-sV -sC -O -oX)')}
        maxWidth={680}
      >
        <NmapUploader onDone={() => setShowNmap(false)} />
      </Modal>
      <Modal
        open={showBloodhound}
        onClose={() => setShowBloodhound(false)}
        title={L('Ingesta de Active Directory con BloodHound', 'Active Directory intake with BloodHound')}
        subtitle={L('Usuarios, grupos y equipos del directorio, y lo que cada uno puede hacer sobre los demás', 'Directory users, groups and computers, and what each can do to the others')}
        maxWidth={740}
      >
        <BloodHoundUploader onDone={() => setShowBloodhound(false)} />
      </Modal>
    </>
  );
}

function Criticality({ value }: { value: number }) {
  const L = useL();
  return (
    <span className="flex items-center gap-2" aria-label={L(`Criticidad ${value} de 5`, `Criticality ${value} of 5`)}>
      <span className="flex gap-[3px]" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => <span key={i} className="h-3 w-1.5 rounded-sm" style={{ background: i <= value ? (value === 5 ? 'var(--color-accent)' : 'var(--color-ink-2)') : 'var(--color-surface-3)' }} />)}
      </span>
      <span className="num text-xs text-ink-3">{value}/5</span>
    </span>
  );
}

function Ranges() {
  const L = useL();
  const c = screen[useStore((s) => s.lang)];
  const ranges = useStore((s) => s.project.ranges);
  const upsert = useStore((s) => s.upsertRange);
  const del = useStore((s) => s.deleteRange);
  const [cidr, setCidr] = useState('');
  const [label, setLabel] = useState('');
  const err = cidr && !isIpOrCidr(cidr) ? c.invalidCidr : null;
  return (
    <section className="panel overflow-hidden">
      <SectionTitle title={c.rangesTitle} detail={c.rangesDetail} />
      <form
        className="flex flex-wrap items-start gap-2 border-t border-hairline px-5 py-3"
        onSubmit={(e) => { e.preventDefault(); if (!cidr || err) return; upsert({ id: nextId('r', ranges.map((r) => r.id), 2), cidr: cidr.trim(), label: label.trim() || cidr.trim(), inScope: true }); setCidr(''); setLabel(''); }}
      >
        <div className="w-48"><input className="field num" placeholder="10.20.0.0/16" value={cidr} aria-invalid={!!err} aria-label="CIDR" onChange={(e) => setCidr(e.target.value)} />{err && <div className="mt-1 text-xs text-critica">{err}</div>}</div>
        <input className="field w-64" placeholder={c.rangeDesc} value={label} aria-label={c.rangeDesc} onChange={(e) => setLabel(e.target.value)} />
        <button type="submit" className="btn" disabled={!cidr || !!err}><Plus />{c.addRange}</button>
      </form>
      <ul className="divide-hair border-t border-hairline">
        {ranges.map((r: NetworkRange) => (
          <li key={r.id} className="flex items-center gap-4 px-5 py-2.5">
            <span className="num w-44 text-ink">{r.cidr}</span>
            <span className={`flex-1 truncate ${r.inScope ? 'text-ink-2' : 'text-ink-3 line-through decoration-ink-4'}`}>{r.label}</span>
            <span className="text-xs text-ink-3">{r.inScope ? c.inScope : c.excluded}</span>
            <Toggle checked={r.inScope} onChange={(v) => upsert({ ...r, inScope: v })} label={L(`${r.cidr} en alcance`, `${r.cidr} in scope`)} />
            <button type="button" className="btn btn-ghost btn-sm btn-icon btn-danger" aria-label={L(`Eliminar ${r.cidr}`, `Delete ${r.cidr}`)} onClick={() => del(r.id)}><Trash2 /></button>
          </li>
        ))}
        {ranges.length === 0 && <li className="px-5 py-5 text-ink-3">{c.noRanges}</li>}
      </ul>
    </section>
  );
}

function AssetForm({ initial, onDone }: { initial: Asset | null; onDone: () => void }) {
  const L = useL();
  const c = screen[useStore((s) => s.lang)];
  const assets = useStore((s) => s.project.assets);
  const upsert = useStore((s) => s.upsertAsset);
  const notify = useStore((s) => s.notify);
  const [a, setA] = useState<Asset>(() => initial ?? { id: nextId('a', assets.map((x) => x.id), 2), name: '', type: 'servidor', ip: '', owner: '', criticality: 3, internetExposed: false, tags: [] });
  const [tags, setTags] = useState(a.tags.join(', '));
  const set = <K extends keyof Asset>(k: K, v: Asset[K]) => setA((p) => ({ ...p, [k]: v }));
  const ipErr = a.ip && !isIpOrCidr(a.ip) ? L('IP o CIDR no válido', 'Invalid IP or CIDR') : null;
  const valid = a.name.trim() && !ipErr;
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => {
      e.preventDefault();
      if (!valid) return;
      upsert({ ...a, name: a.name.trim(), tags: tags.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 12) });
      notify(initial ? L(`Activo «${a.name}» actualizado.`, `Asset “${a.name}” updated.`) : L(`Activo «${a.name}» añadido.`, `Asset “${a.name}” added.`));
      onDone();
    }}>
      <Field label={L('Nombre', 'Name')}><input className="field" value={a.name} onChange={(e) => set('name', e.target.value)} placeholder={L('p. ej. Controlador de dominio DC01', 'e.g. Domain controller DC01')} autoFocus /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={L('Tipo', 'Type')}>
          <select className="field" value={a.type} onChange={(e) => set('type', e.target.value as AssetType)}>
            {(Object.keys(c.assetTypes) as AssetType[]).map((t) => <option key={t} value={t}>{c.assetTypes[t]}</option>)}
          </select>
        </Field>
        <Field label="IP / CIDR" error={ipErr}><input className="field num" value={a.ip} aria-invalid={!!ipErr} onChange={(e) => set('ip', e.target.value.trim())} placeholder="10.10.10.5" /></Field>
      </div>
      <Field label={c.thOwner}><input className="field" value={a.owner} onChange={(e) => set('owner', e.target.value)} placeholder={L('Equipo o persona', 'Team or person')} /></Field>
      <Field label={L(`Criticidad de negocio: ${a.criticality}/5`, `Business criticality: ${a.criticality}/5`)} hint={L('5 = activo crítico: su compromiso pararía el negocio o expondría sus datos más sensibles.', '5 = critical asset: its compromise would stop the business or expose its most sensitive data.')}>
        <input type="range" min={1} max={5} step={1} value={a.criticality} onChange={(e) => set('criticality', Number(e.target.value) as Asset['criticality'])} className="accent-[var(--color-accent)]" />
      </Field>
      <div className="flex items-center justify-between rounded-xl px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
        <div><div className="text-[0.8125rem] font-medium">{L('Expuesto a Internet', 'Exposed to the Internet')}</div><div className="text-xs text-ink-3">{L('Punto de entrada de las rutas de ataque', 'Entry point for attack paths')}</div></div>
        <Toggle checked={a.internetExposed} onChange={(v) => set('internetExposed', v)} label={L('Expuesto a Internet', 'Exposed to the Internet')} />
      </div>
      <div className="flex items-center justify-between rounded-xl px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--color-hairline)]">
        <div><div className="text-[0.8125rem] font-medium">{L('Objetivo del atacante', 'Attacker target')}</div><div className="text-xs text-ink-3">{a.crown == null ? L('Lo decide la criticidad: 5 es objetivo', 'Decided by criticality: 5 is a target') : L('Elegido a mano', 'Chosen by hand')}</div></div>
        <Toggle checked={isCrown(a)} onChange={(v) => set('crown', v === (a.criticality === 5) ? undefined : v)} label={L('Objetivo del atacante', 'Attacker target')} />
      </div>
      <Field label={c.thTags} hint={L('Separadas por comas', 'Comma separated')}><input className="field" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="dmz, tier0" /></Field>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="btn btn-ghost" onClick={onDone}>{L('Cancelar', 'Cancel')}</button>
        <button type="submit" className="btn btn-primary" disabled={!valid}>{initial ? L('Guardar cambios', 'Save changes') : c.addAsset}</button>
      </div>
    </form>
  );
}
