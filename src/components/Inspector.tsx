import React, { useMemo, useState } from 'react';
import {
  X, Plus, Trash2, Link2, Sparkles, Eye, EyeOff, GripVertical, ChevronUp, ChevronDown,
  ArrowUpRight, Check, Ban, BookOpen, FileText, ScanSearch, Info, MapPin,
} from 'lucide-react';
import { useStore } from '../store';
import type { Entity, Chapter, EntityType } from '../lib/types';
import { ENTITY_STATUSES, CHAPTER_STATUSES } from '../lib/types';
import type { DetectionResult, NewCandidate, KnownMention } from '../lib/detection';
import { backlinksFor, entityNamesFor } from '../lib/detection';
import { htmlToText, wordCount } from '../lib/utils';
import { TypeIcon } from '../lib/icons';

export type InspectorTab = 'dettagli' | 'rilevate' | 'menzioni';
export type Sensitivity = 'essenziale' | 'bilanciato' | 'sensibile';

interface Props {
  mode: 'mondo' | 'quill';
  activeEntity: Entity | null;
  activeChapter: Chapter | null;
  detection: DetectionResult | null;
  peekEntity: Entity | null;
  onPeekClose: () => void;
  onOpenEntity: (id: string) => void;
  onOpenChapter: (id: string) => void;
  onCandidateClick: (c: NewCandidate) => void;
  onKnownClick: (m: KnownMention) => void;
  onLinkAllKnown: (m: KnownMention) => void;
  onBulkCreate: (cs: NewCandidate[]) => void;
  onIgnoreHere: (name: string) => void;
  onIgnoreWorld: (name: string) => void;
  onReadWhole: () => void;
  showDetections: boolean;
  onToggleDetections: () => void;
  tab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  sensitivity: Sensitivity;
  onSensitivityChange: (s: Sensitivity) => void;
  onBatchOllama: () => void;
  onMergeAlias: (entityId: string, name: string) => void;
}

const inputCls = 'w-full rounded-lg border border-[#EAE6DF] bg-white px-2.5 py-1.5 text-sm outline-none transition focus:border-[#C9BFD8] dark:border-[#2C2B28] dark:bg-[#1C1C1A]';
const labelCls = 'mb-1 block font-mono text-[10.5px] uppercase tracking-wider text-neutral-400';

function PeekCard({ entity, types, onClose, onOpen }: { entity: Entity; types: EntityType[]; onClose: () => void; onOpen: (id: string) => void }) {
  const type = types.find((t) => t.id === entity.typeId);
  const text = htmlToText(entity.body);
  return (
    <div className="pop-in mb-4 overflow-hidden rounded-2xl border border-[var(--hairline)] bg-[var(--sheet)]">
      <div className="h-1.5" style={{ background: `linear-gradient(90deg, ${type?.color || '#999'}, transparent)` }} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${type?.color || '#888'}1f`, color: type?.color || '#888' }}>
              <TypeIcon name={type?.icon || 'FileText'} size={17} />
            </span>
            <div className="min-w-0">
              <p className="truncate font-serif text-[1.05rem] font-semibold leading-tight">{entity.title}</p>
              <p className="text-[11px]" style={{ color: type?.color }}>{type?.name} · {entity.status}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-neutral-400 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]" title="Chiudi anteprima"><X size={15} strokeWidth={1.5} /></button>
        </div>
        {entity.infobox.length > 0 && (
          <dl className="mt-3 space-y-1.5 border-t border-[#EAE6DF] pt-3 dark:border-[#2C2B28]">
            {entity.infobox.slice(0, 5).map((r) => (
              <div key={r.id} className="flex gap-2 text-[12.5px]">
                <dt className="w-28 shrink-0 text-neutral-400">{r.key}</dt>
                <dd className="min-w-0 font-medium">
                  {r.entityId ? (
                    <button type="button" onClick={() => onOpen(r.entityId + ':peek')} className="text-left font-medium text-violet-700 underline decoration-dotted underline-offset-2 transition hover:text-violet-900 dark:text-violet-300 dark:hover:text-violet-100" title="Anteprima rapida della scheda collegata">{r.value}</button>
                  ) : r.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-3 line-clamp-4 text-[13px] leading-relaxed text-neutral-600 dark:text-neutral-300">{text.slice(0, 320)}{text.length > 320 ? '…' : ''}</p>
        <button type="button" onClick={() => onOpen(entity.id)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#EAE6DF] px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/[0.04] dark:border-[#2C2B28] dark:hover:bg-white/[0.06]">
          Apri scheda nel Mondo <ArrowUpRight size={13} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}

export default function Inspector(props: Props) {
  const { mode, activeEntity, activeChapter, detection, peekEntity, onPeekClose, onOpenEntity, onOpenChapter,
    onCandidateClick, onKnownClick, onLinkAllKnown, onBulkCreate, onIgnoreHere, onIgnoreWorld, onReadWhole, showDetections, onToggleDetections, tab, onTabChange: setTab, sensitivity, onSensitivityChange, onBatchOllama, onMergeAlias } = props;
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [aliasInput, setAliasInput] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [dragRow, setDragRow] = useState<string | null>(null);

  const entityTypes = useStore((s) => s.entityTypes);
  const entities = useStore((s) => s.entities);
  const chapters = useStore((s) => s.chapters);
  const activeWorldId = useStore((s) => s.activeWorldId);
  const settings = useStore((s) => s.settings[activeWorldId || '']);
  const updateEntity = useStore((s) => s.updateEntity);
  const updateChapter = useStore((s) => s.updateChapter);
  const deleteEntity = useStore((s) => s.deleteEntity);

  const worldEntities = useMemo(() => entities.filter((e) => e.worldId === activeWorldId), [entities, activeWorldId]);
  const worldTypes = useMemo(() => entityTypes.filter((t) => t.worldId === activeWorldId).sort((a, b) => a.sortOrder - b.sortOrder), [entityTypes, activeWorldId]);
  const typeOf = (id: string) => worldTypes.find((t) => t.id === id);

  const parentOptions = useMemo(() => {
    const opts: Array<{ e: Entity; depth: number }> = [];
    const childrenOf = (pid: string | null) => worldEntities.filter((e) => e.parentId === pid).sort((a, b) => a.title.localeCompare(b.title, 'it'));
    const walk = (pid: string | null, depth: number, seen: Set<string>) => {
      for (const e of childrenOf(pid)) {
        if (activeEntity && e.id === activeEntity.id) continue;
        if (seen.has(e.id)) continue;
        opts.push({ e, depth });
        walk(e.id, depth + 1, new Set([...seen, e.id]));
      }
    };
    walk(null, 0, new Set());
    if (activeEntity) {
      // Schede non raggiungibili dalle radici (dati legacy/import con padre mancante):
      // restano selezionabili, ma mai sé stesso né i propri discendenti.
      const included = new Set(opts.map((o) => o.e.id));
      const excluded = new Set<string>([activeEntity.id]);
      const stack = [activeEntity.id];
      while (stack.length) {
        const cur = stack.pop()!;
        for (const c of childrenOf(cur)) if (!excluded.has(c.id)) { excluded.add(c.id); stack.push(c.id); }
      }
      const orphans = worldEntities
        .filter((e) => !included.has(e.id) && !excluded.has(e.id))
        .sort((a, b) => a.title.localeCompare(b.title, 'it'));
      for (const e of orphans) opts.push({ e, depth: 0 });
    }
    return opts;
  }, [worldEntities, activeEntity]);

  const backlinks = useMemo(() => {
    if (!activeEntity) return [];
    return backlinksFor(activeEntity, worldEntities, chapters.filter((c) => c.worldId === activeWorldId));
  }, [activeEntity, worldEntities, chapters, activeWorldId]);

  const chapterLinkedEntities = useMemo(() => {
    if (!activeChapter) return [];
    const ids = new Set<string>();
    const doc = new DOMParser().parseFromString(activeChapter.body, 'text/html');
    doc.querySelectorAll('[data-entity-id]').forEach((el) => ids.add(el.getAttribute('data-entity-id') as string));
    return worldEntities.filter((e) => ids.has(e.id));
  }, [activeChapter, worldEntities]);

  const currentTab: InspectorTab = tab === 'menzioni' ? 'dettagli' : tab;
  const tabBtn = (id: InspectorTab, label: string, icon: React.ReactNode, badge?: number) => (
    <button key={id} type="button" onClick={() => setTab(id)}
      className={`relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium transition-colors duration-150 ${currentTab === id ? 'text-neutral-800 dark:text-neutral-100' : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'}`}>
      {icon}{label}
      {typeof badge === 'number' && badge > 0 && <span className="tnum rounded-full bg-black/[0.07] px-1.5 text-[10px] font-semibold text-[var(--ink-2)] dark:bg-white/[0.09]">{badge}</span>}
    </button>
  );

  const freshCount = detection?.fresh.length || 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {peekEntity && <div className="px-4 pt-4"><PeekCard entity={peekEntity} types={worldTypes} onClose={onPeekClose} onOpen={onOpenEntity} /></div>}

      <div className="px-4 pt-3">
        <div className="relative flex rounded-xl bg-black/[0.045] p-1 dark:bg-white/[0.06]" role="tablist" aria-label="Pannello destro">
          <span aria-hidden className="seg-indicator absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-sm dark:bg-[#2A2A27]" style={{ transform: currentTab === 'rilevate' ? 'translateX(0)' : 'translateX(100%)' }} />
          {tabBtn('rilevate', 'Rilevate', <ScanSearch size={13} strokeWidth={1.5} />, (detection?.fresh.length || 0) + (detection?.known.length || 0))}
          {tabBtn('dettagli', mode === 'quill' ? 'Capitolo' : 'Dettagli', <Info size={13} strokeWidth={1.5} />, backlinks.length || chapterLinkedEntities.length || undefined)}
        </div>
      </div>

      <div className="scroll-contain min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-4">
        {currentTab === 'dettagli' && mode === 'mondo' && activeEntity && (
          <div className="fade-in space-y-5">
            <div>
              <span className={labelCls}>Tipo di scheda</span>
              <div className="flex flex-wrap gap-1.5">
                {worldTypes.map((t) => (
                  <button key={t.id} type="button" onClick={() => updateEntity(activeEntity.id, { typeId: t.id })} aria-pressed={activeEntity.typeId === t.id}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${activeEntity.typeId === t.id ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-1)]' : 'border-[var(--hairline)] text-[var(--ink-2)] hover:bg-[var(--hover-fill)]'}`}>
                    <span className="type-dot" style={{ backgroundColor: t.color }} />{t.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className={labelCls}>Alias (nomi, soprannomi, forme brevi)</span>
              <div className="flex flex-wrap gap-1.5">
                {activeEntity.aliases.map((a) => (
                  <span key={a} className="group inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-700 dark:text-violet-300">
                    {a}
                    <button type="button" onClick={() => updateEntity(activeEntity.id, { aliases: activeEntity.aliases.filter((x) => x !== a) })} className="opacity-50 transition hover:opacity-100"><X size={11} strokeWidth={1.5} /></button>
                  </span>
                ))}
              </div>
              <form className="mt-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const v = aliasInput.trim(); if (v && !activeEntity.aliases.includes(v)) updateEntity(activeEntity.id, { aliases: [...activeEntity.aliases, v] }); setAliasInput(''); }}>
                <input value={aliasInput} onChange={(e) => setAliasInput(e.target.value)} placeholder="Aggiungi un alias…" className={inputCls} />
                <button type="submit" className="shrink-0 rounded-lg border border-[#EAE6DF] px-2.5 dark:border-[#2C2B28]" title="Aggiungi alias"><Plus size={14} strokeWidth={1.5} /></button>
              </form>
              <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-400">Gli alias vengono riconosciuti automaticamente in Mondo e Quill.</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className={labelCls}>Stato</span>
                <select value={activeEntity.status} onChange={(e) => updateEntity(activeEntity.id, { status: e.target.value as Entity['status'] })} className={inputCls}>
                  {ENTITY_STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <span className={labelCls}>Scheda padre</span>
                <select value={activeEntity.parentId || ''} onChange={(e) => updateEntity(activeEntity.id, { parentId: e.target.value || null })} className={inputCls}>
                  <option value="">— Nessuna —</option>
                  {parentOptions.map(({ e, depth }) => <option key={e.id} value={e.id}>{' '.repeat(depth)}{e.title}</option>)}
                </select>
              </div>
            </div>

            <div>
              <span className={labelCls}>Tag</span>
              <div className="flex flex-wrap gap-1.5">
                {activeEntity.tags.map((tg) => (
                  <span key={tg} className="inline-flex items-center gap-1 rounded-full bg-black/[0.06] px-2.5 py-1 text-xs font-medium dark:bg-white/[0.08]">
                    #{tg}
                    <button type="button" onClick={() => updateEntity(activeEntity.id, { tags: activeEntity.tags.filter((x) => x !== tg) })} className="opacity-50 transition hover:opacity-100"><X size={11} strokeWidth={1.5} /></button>
                  </span>
                ))}
              </div>
              <form className="mt-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const v = tagInput.trim().replace(/^#/, ''); if (v && !activeEntity.tags.includes(v)) updateEntity(activeEntity.id, { tags: [...activeEntity.tags, v] }); setTagInput(''); }}>
                <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} placeholder="Nuovo tag…" className={inputCls} />
                <button type="submit" className="shrink-0 rounded-lg border border-[#EAE6DF] px-2.5 dark:border-[#2C2B28]" title="Aggiungi tag"><Plus size={14} strokeWidth={1.5} /></button>
              </form>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className={labelCls + ' !mb-0'}>Infobox</span>
                <button type="button" className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-neutral-500 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
                  onClick={() => updateEntity(activeEntity.id, { infobox: [...activeEntity.infobox, { id: Math.random().toString(36).slice(2), key: '', value: '', entityId: null }] })}>
                  <Plus size={12} strokeWidth={1.5} /> Riga
                </button>
              </div>
              <div className="tk-card overflow-hidden rounded-xl">
                {activeEntity.infobox.length === 0 && <p className="px-3 py-2.5 text-xs text-neutral-400">Nessun campo. Aggiungi righe chiave → valore; puoi collegare un’altra scheda nel campo di destra.</p>}
                {activeEntity.infobox.map((r, i) => (
                  <div key={r.id} draggable
                    onDragStart={(e) => { setDragRow(r.id); e.dataTransfer.effectAllowed = 'move'; }}
                    onDragEnd={() => setDragRow(null)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!dragRow || dragRow === r.id) return;
                      const rows = [...activeEntity.infobox];
                      const from = rows.findIndex((x) => x.id === dragRow); const to = rows.findIndex((x) => x.id === r.id);
                      const [moved] = rows.splice(from, 1); rows.splice(to, 0, moved);
                      updateEntity(activeEntity.id, { infobox: rows });
                    }}
                    className={`group border-t border-[var(--hairline)] px-2 py-1.5 first:border-t-0 ${dragRow === r.id ? 'dragging' : ''}`}>
                    <div className="flex items-center gap-1">
                      <GripVertical size={13} strokeWidth={1.5} className="cursor-grab text-neutral-300 opacity-0 transition group-hover:opacity-100" />
                      <input value={r.key} placeholder={typeOf(activeEntity.typeId)?.fields[i] || 'Campo'} onChange={(e) => updateEntity(activeEntity.id, { infobox: activeEntity.infobox.map((x) => (x.id === r.id ? { ...x, key: e.target.value } : x)) })} className="w-[38%] rounded-md bg-transparent px-1.5 py-1 text-[12.5px] font-medium text-[var(--ink-2)] outline-none placeholder:text-neutral-400" />
                      <input value={r.value} placeholder="Valore…" onChange={(e) => updateEntity(activeEntity.id, { infobox: activeEntity.infobox.map((x) => (x.id === r.id ? { ...x, value: e.target.value, entityId: x.entityId } : x)) })} className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-[12.5px] outline-none placeholder:text-neutral-400" />
                      <button type="button" title="Sposta su" onClick={() => { if (i === 0) return; const rows = [...activeEntity.infobox]; [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; updateEntity(activeEntity.id, { infobox: rows }); }} className="rounded p-0.5 text-neutral-400 hover:text-neutral-600"><ChevronUp size={13} strokeWidth={1.5} /></button>
                      <button type="button" title="Sposta giù" onClick={() => { if (i === activeEntity.infobox.length - 1) return; const rows = [...activeEntity.infobox]; [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; updateEntity(activeEntity.id, { infobox: rows }); }} className="rounded p-0.5 text-neutral-400 hover:text-neutral-600"><ChevronDown size={13} strokeWidth={1.5} /></button>
                      <button type="button" title="Elimina riga" onClick={() => updateEntity(activeEntity.id, { infobox: activeEntity.infobox.filter((x) => x.id !== r.id) })} className="rounded p-0.5 text-neutral-400 transition hover:text-red-500"><Trash2 size={13} strokeWidth={1.5} /></button>
                    </div>
                    <div className="ml-5 mt-1 flex items-center gap-1">
                      <select value={r.entityId || ''} onChange={(e) => updateEntity(activeEntity.id, { infobox: activeEntity.infobox.map((x) => (x.id === r.id ? { ...x, entityId: e.target.value || null, value: e.target.value ? (worldEntities.find((en) => en.id === e.target.value)?.title || x.value) : x.value } : x)) })} className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-0.5 text-[11.5px] text-neutral-500 outline-none">
                        <option value="">— Valore libero (non collegato) —</option>
                        {worldEntities.filter((en) => en.id !== activeEntity.id).map((en) => <option key={en.id} value={en.id}>Collega a: {en.title}</option>)}
                      </select>
                      {r.entityId && (
                        <button type="button" onClick={() => onOpenEntity(r.entityId + ':peek')} title="Anteprima rapida della scheda collegata" className="shrink-0 rounded-md p-1 text-violet-500 transition hover:bg-violet-500/10"><Link2 size={12} strokeWidth={1.5} /></button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-black/[0.03] p-3 dark:bg-white/[0.04]">
              <p className="font-mono text-[11px] text-neutral-400">{wordCount(htmlToText(activeEntity.body))} parole · {entityNamesFor(activeEntity).length} nomi riconosciuti</p>
              {activeEntity.ignoredNames.length > 0 && (
                <p className="mt-1.5 text-[11px] text-neutral-400">Ignorati in questa scheda: {activeEntity.ignoredNames.join(', ')}</p>
              )}
              {settings && settings.ignoredNames.length > 0 && (
                <p className="mt-1 text-[11px] text-neutral-400">Lista ignorati del mondo: {settings.ignoredNames.slice(0, 6).join(', ')}{settings.ignoredNames.length > 6 ? '…' : ''}</p>
              )}
            </div>

            <button type="button"
              onClick={() => { if (confirm(`Eliminare definitivamente «${activeEntity.title}»? L’operazione non è annullabile.`)) void deleteEntity(activeEntity.id); }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-red-500 transition hover:bg-red-500/10">
              <Trash2 size={13} strokeWidth={1.5} /> Elimina scheda
            </button>
          </div>
        )}

        {currentTab === 'dettagli' && mode === 'quill' && activeChapter && (
          <div className="fade-in space-y-4">
            <div>
              <span className={labelCls}>Punto di vista (POV)</span>
              <select value={activeChapter.povEntityId || ''} onChange={(e) => updateChapter(activeChapter.id, { povEntityId: e.target.value || null })} className={inputCls}>
                <option value="">— Nessuno —</option>
                {worldTypes.map((t) => (
                  <optgroup key={t.id} label={t.name}>
                    {worldEntities.filter((en) => en.typeId === t.id).map((en) => <option key={en.id} value={en.id}>{en.title}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            <div>
              <span className={labelCls}>Luogo</span>
              <select value={activeChapter.locationEntityId || ''} onChange={(e) => updateChapter(activeChapter.id, { locationEntityId: e.target.value || null })} className={inputCls}>
                <option value="">— Nessuno —</option>
                {worldEntities.filter((en) => (typeOf(en.typeId)?.name || '').toLowerCase().includes('luoghi')).map((en) => <option key={en.id} value={en.id}>{en.title}</option>)}
                <optgroup label="Altre schede">
                  {worldEntities.filter((en) => !(typeOf(en.typeId)?.name || '').toLowerCase().includes('luoghi')).map((en) => <option key={en.id} value={en.id}>{en.title} ({typeOf(en.typeId)?.name})</option>)}
                </optgroup>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className={labelCls}>Stato</span>
                <select value={activeChapter.status} onChange={(e) => updateChapter(activeChapter.id, { status: e.target.value as Chapter['status'] })} className={inputCls}>
                  {CHAPTER_STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <span className={labelCls}>Obiettivo sessione (parole)</span>
                <input type="number" min={0} value={activeChapter.targetWords || ''} onChange={(e) => updateChapter(activeChapter.id, { targetWords: Number(e.target.value) || 0 })} className={inputCls} placeholder="1000" />
              </div>
            </div>
            <div>
              <span className={labelCls}>Posizione nella timeline</span>
              <input value={activeChapter.timeline} onChange={(e) => updateChapter(activeChapter.id, { timeline: e.target.value })} className={inputCls} placeholder="Es. Autunno, anno 3 — giorno 12" />
            </div>
            <div>
              <span className={labelCls}>Sinossi</span>
              <textarea value={activeChapter.synopsis} onChange={(e) => updateChapter(activeChapter.id, { synopsis: e.target.value })} rows={4} className={inputCls + ' resize-none'} placeholder="Di cosa parla questo capitolo…" />
            </div>
            <div className="rounded-xl bg-black/[0.03] p-3 dark:bg-white/[0.04]">
              {(() => {
                const wc = wordCount(htmlToText(activeChapter.body));
                const target = activeChapter.targetWords || 0;
                const pct = target > 0 ? Math.min(100, Math.round((wc / target) * 100)) : 0;
                return (
                  <>
                    <div className="flex items-baseline justify-between text-xs"><span className="font-medium">{wc} parole</span><span className="text-neutral-400">{target > 0 ? `obiettivo ${target}` : 'nessun obiettivo'}</span></div>
                    {target > 0 && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/[0.09]"><div className="h-full rounded-full bg-[#7C6AAE] transition-all duration-300" style={{ width: `${pct}%` }} /></div>}
                  </>
                );
              })()}
            </div>
            {chapterLinkedEntities.length > 0 && (
              <div>
                <span className={labelCls}>Entità in questo capitolo</span>
                <div className="flex flex-wrap gap-2">
                  {chapterLinkedEntities.map((en) => (
                    <button key={en.id} type="button" onClick={() => onOpenEntity(en.id + ':peek')} title={`${en.title} — ${typeOf(en.typeId)?.name || ''}`}
                      className="group flex flex-col items-center gap-1" style={{ width: 54 }}>
                      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--hairline)] bg-[var(--sheet)] font-serif text-[15px] font-semibold transition group-hover:shadow-sm" style={{ color: typeOf(en.typeId)?.color || 'var(--ink-1)' }}>
                        {(en.title.trim()[0] || '?').toUpperCase()}
                      </span>
                      <span className="w-full truncate text-center text-[10px] leading-tight text-[var(--ink-2)]">{en.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button type="button" onClick={onReadWhole} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-800 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">
              <BookOpen size={15} strokeWidth={1.5} /> Leggi storia intera
            </button>
          </div>
        )}

        {currentTab === 'dettagli' && ((mode === 'mondo' && !activeEntity) || (mode === 'quill' && !activeChapter)) && (
          <p className="text-sm leading-relaxed text-neutral-400">Seleziona una scheda o un capitolo per vedere i dettagli qui.</p>
        )}

        {currentTab === 'rilevate' && (
          <div className="fade-in space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-xs leading-relaxed text-neutral-400">Rilevamento locale istantaneo, aggiornato mentre scrivi. I nomi nuovi sono sottolineati in ambra nel testo.</p>
              <button type="button" onClick={onToggleDetections} title={showDetections ? 'Nascondi sottolineature' : 'Mostra sottolineature'} className="ml-2 shrink-0 rounded-lg border border-[#EAE6DF] p-1.5 text-neutral-500 transition hover:bg-black/[0.04] dark:border-[#2C2B28]">
                {showDetections ? <Eye size={14} strokeWidth={1.5} /> : <EyeOff size={14} strokeWidth={1.5} />}
              </button>
            </div>

            <div>
              <span className={labelCls}>Sensibilità del rilevamento</span>
              <div className="flex rounded-lg bg-black/[0.045] p-0.5 dark:bg-white/[0.06]" role="group" aria-label="Sensibilità rilevamento">
                {([['essenziale', 'Essenziale'], ['bilanciato', 'Bilanciato'], ['sensibile', 'Sensibile']] as Array<[Sensitivity, string]>).map(([v, label]) => (
                  <button key={v} type="button" onClick={() => onSensitivityChange(v)} aria-pressed={sensitivity === v}
                    className={`flex-1 rounded-md px-2 py-1 text-[11.5px] font-medium transition ${sensitivity === v ? 'bg-white text-neutral-800 shadow-sm dark:bg-[#2A2A27] dark:text-neutral-100' : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'}`}>
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-neutral-400">{sensitivity === 'essenziale' ? 'Solo suggerimenti ad alta confidenza (≥65).' : sensitivity === 'bilanciato' ? 'Confidenza media in su (≥45): il comportamento consigliato.' : 'Anche i nomi deboli (≥25): massima copertura.'}</p>
              {settings?.ollamaEnabled && (
                <button type="button" onClick={onBatchOllama} disabled={!detection?.fresh.length}
                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-300/70 px-3 py-2 text-[12px] font-medium text-violet-700 transition hover:bg-violet-500/10 disabled:opacity-40 dark:border-violet-400/40 dark:text-violet-300">
                  <Sparkles size={13} strokeWidth={1.5} /> Arricchisci i suggerimenti con Ollama
                </button>
              )}
            </div>

            {!detection && <p className="text-sm text-neutral-400">Scrivi nel documento per rilevare le entità.</p>}
            {detection && detection.fresh.length === 0 && detection.known.length === 0 && detection.linked.length === 0 && (
              <p className="text-sm text-neutral-400">Nessuna entità rilevata in questo documento.</p>
            )}

            {detection && detection.fresh.length > 0 && (
              <section>
                <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold"><Sparkles size={14} strokeWidth={1.5} className="text-amber-500" /> Nuove da creare <span className="rounded-full bg-amber-500/15 px-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">{detection.fresh.length}</span></h3>
                <div className="space-y-2">
                  {detection.fresh.map((c) => {
                    const ty = c.guessedTypeId ? typeOf(c.guessedTypeId) : undefined;
                    const isChecked = checked.has(c.name.toLowerCase());
                    return (
                      <div key={c.name} className="rounded-xl border border-[#EAE6DF] bg-white p-3 dark:border-[#2C2B28] dark:bg-[#1C1C1A]">
                        <div className="flex items-start gap-2">
                          <input type="checkbox" checked={isChecked} onChange={(e) => { const s = new Set(checked); if (e.target.checked) s.add(c.name.toLowerCase()); else s.delete(c.name.toLowerCase()); setChecked(s); }} className="mt-0.5 accent-[#7C6AAE]" />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button type="button" onClick={() => onCandidateClick(c)} className="text-left font-serif text-[15px] font-semibold leading-tight hover:underline">{c.name}</button>
                              <span className="rounded-full bg-black/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 dark:bg-white/[0.08]">{c.count}×</span>
                              <span title="Confidenza del suggerimento" className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${c.confidence >= 65 ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : c.confidence >= 45 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-black/[0.06] text-neutral-500 dark:bg-white/[0.08]'}`}>{c.confidence}%</span>
                              {c.typeScores.slice(0, 2).map((ts) => {
                                const tty = typeOf(ts.typeId);
                                if (!tty) return null;
                                const sum = c.typeScores.reduce((a, s) => a + s.score, 0) || 1;
                                const pct = Math.round((ts.score / sum) * 100);
                                return <span key={ts.typeId} title={`${tty.name} · ${pct}%`} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium text-white" style={{ backgroundColor: tty.color }}><TypeIcon name={tty.icon} size={11} />{tty.name}<span className="opacity-75">{pct}%</span></span>;
                              })}
                              {c.typeScores.length === 0 && ty && <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium text-white" style={{ backgroundColor: ty.color }}><TypeIcon name={ty.icon} size={11} />{ty.name}</span>}
                            </div>
                            <p className="mt-1 text-[11px] font-medium text-violet-600 dark:text-violet-300">{c.reason}</p>
                            {c.suggestedAlias && <p className="mt-0.5 text-[11px] text-neutral-400">Alias suggerito alla creazione: <span className="font-medium text-neutral-600 dark:text-neutral-300">{c.suggestedAlias}</span></p>}
                            {c.ollamaSummary && <p className="mt-0.5 flex items-start gap-1 text-[11.5px] italic leading-relaxed text-neutral-500 dark:text-neutral-400"><Sparkles size={11} strokeWidth={1.5} className="mt-0.5 shrink-0 text-violet-400" />{c.ollamaSummary}</p>}
                            <p className="mt-1 line-clamp-2 text-[12px] italic leading-relaxed text-neutral-500 dark:text-neutral-400">“{c.snippet}”</p>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5 pl-6">
                          {c.nearDuplicate && (
                            <button type="button" onClick={() => onMergeAlias(c.nearDuplicate!.entityId, c.name)} className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2 py-1 text-[11px] font-medium text-white transition hover:bg-violet-700"><Link2 size={11} strokeWidth={1.5} /> Unisci come alias di {c.nearDuplicate.entityTitle}</button>
                          )}
                          <button type="button" onClick={() => onCandidateClick(c)} className="inline-flex items-center gap-1 rounded-md bg-[#7C6AAE] px-2 py-1 text-[11px] font-medium text-white transition hover:bg-[#6d5b9e]"><Plus size={11} strokeWidth={1.5} /> Crea scheda</button>
                          <button type="button" onClick={() => onIgnoreHere(c.name)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-neutral-500 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"><EyeOff size={11} strokeWidth={1.5} /> Ignora qui</button>
                          <button type="button" onClick={() => onIgnoreWorld(c.name)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-neutral-500 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"><Ban size={11} strokeWidth={1.5} /> Ignora sempre</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <button type="button" disabled={checked.size === 0}
                  onClick={() => { const sel = detection.fresh.filter((c) => checked.has(c.name.toLowerCase())); onBulkCreate(sel); setChecked(new Set()); }}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-neutral-800 px-3 py-2.5 text-[13px] font-medium text-white transition hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">
                  <Check size={14} strokeWidth={1.5} /> Crea selezionate{checked.size ? ` (${checked.size})` : ''}
                </button>
              </section>
            )}

            {detection && detection.known.length > 0 && (
              <section>
                <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold"><Link2 size={14} strokeWidth={1.5} className="text-violet-500" /> Già nel Mondo (non collegate)</h3>
                <div className="space-y-1.5">
                  {detection.known.map((m) => {
                    const en = worldEntities.find((e) => e.id === m.entityId);
                    const ty = en ? typeOf(en.typeId) : undefined;
                    return (
                      <div key={m.entityId + m.name} className="flex items-center gap-2 rounded-xl border border-dashed border-[#D8D2C4] bg-violet-500/[0.04] px-3 py-2.5 dark:border-[#3A382F]">
                        <button type="button" onClick={() => onKnownClick(m)} className="min-w-0 flex-1 text-left">
                          <span className="block truncate font-serif text-[14.5px] font-semibold">{en?.title || m.name}</span>
                          <span className="block text-[11px] text-neutral-400">trovato come “{m.name}” · {m.count}×{ty ? ` · ${ty.name}` : ''}</span>
                        </button>
                        <button type="button" onClick={() => onLinkAllKnown(m)} className="shrink-0 rounded-lg bg-[#7C6AAE] px-2.5 py-1.5 text-[11.5px] font-medium text-white transition hover:bg-[#6d5b9e]">Collega tutte</button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {detection && detection.linked.length > 0 && (
              <section>
                <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold"><Check size={14} strokeWidth={1.5} className="text-emerald-600" /> Collegate in questa pagina</h3>
                <div className="flex flex-wrap gap-1.5">
                  {detection.linked.map((m) => {
                    const en = worldEntities.find((e) => e.id === m.entityId);
                    const ty = en ? typeOf(en.typeId) : undefined;
                    return (
                      <button key={m.entityId} type="button" onClick={() => onKnownClick(m)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE6DF] bg-white px-2.5 py-1 text-xs font-medium transition hover:border-violet-300 dark:border-[#2C2B28] dark:bg-[#1C1C1A]">
                        {ty && <span style={{ color: ty.color }}><TypeIcon name={ty.icon} size={12} /></span>}
                        {en?.title || m.name}<span className="text-neutral-400">×{m.count}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {freshCount === 0 && settings?.ollamaEnabled && (
              <p className="rounded-xl bg-black/[0.03] p-3 text-[11.5px] leading-relaxed text-neutral-400 dark:bg-white/[0.04]">Ollama è attivo: quando crei una scheda da un nome rilevato, Atlante chiede al modello locale solo il paragrafo intorno per rifinire tipo, alias e riassunto. Se Ollama è offline, usa le regole locali.</p>
            )}
          </div>
        )}

        {currentTab === 'dettagli' && (
          <div className="fade-in space-y-4">
            {mode === 'mondo' && activeEntity && (
              <>
                <section>
                  <h3 className="mb-2 text-[13px] font-semibold">Collegamenti in entrata</h3>
                  {backlinks.length === 0 && <p className="text-sm text-neutral-400">Nessun’altra scheda o capitolo menziona «{activeEntity.title}».</p>}
                  <div className="space-y-2">
                    {backlinks.map((b) => (
                      <button key={b.kind + b.id} type="button" onClick={() => (b.kind === 'scheda' ? onOpenEntity(b.id) : onOpenChapter(b.id))}
                        className="cv-auto-tall block w-full rounded-xl border border-[#EAE6DF] bg-white p-3 text-left transition hover:border-violet-300 dark:border-[#2C2B28] dark:bg-[#1C1C1A]">
                        <span className="flex items-center gap-1.5 text-[13px] font-medium">
                          {b.kind === 'scheda' ? <FileText size={13} strokeWidth={1.5} className="text-neutral-400" /> : <BookOpen size={13} strokeWidth={1.5} className="text-neutral-400" />}
                          <span className="truncate">{b.label}</span>
                          <span className="ml-auto shrink-0 rounded-full bg-black/[0.05] px-1.5 py-0.5 text-[10px] text-neutral-500 dark:bg-white/[0.07]">{b.kind === 'scheda' ? 'Mondo' : 'Quill'}</span>
                        </span>
                        <span className="mt-1 block line-clamp-2 text-[12px] italic leading-relaxed text-neutral-500 dark:text-neutral-400">“{b.snippet}”</span>
                      </button>
                    ))}
                  </div>
                </section>
                <section>
                  <h3 className="mb-2 text-[13px] font-semibold">Questa scheda cita</h3>
                  {(() => {
                    const text = htmlToText(activeEntity.body);
                    const cited = worldEntities.filter((e) => e.id !== activeEntity.id && entityNamesFor(e).some((n) => new RegExp(`(?<![\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'i').test(text)));
                    if (!cited.length) return <p className="text-sm text-neutral-400">Nessuna altra scheda è nominata nel testo.</p>;
                    return (
                      <div className="flex flex-wrap gap-1.5">
                        {cited.map((e) => {
                          const ty = typeOf(e.typeId);
                          return (
                            <button key={e.id} type="button" onClick={() => onOpenEntity(e.id)} className="inline-flex items-center gap-1 rounded-full border border-[#EAE6DF] px-2.5 py-1 text-xs font-medium transition hover:border-violet-300 dark:border-[#2C2B28]">
                              {ty && <span style={{ color: ty.color }}><TypeIcon name={ty.icon} size={12} /></span>}{e.title}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </section>
              </>
            )}
            {mode === 'quill' && (
              <section>
                <h3 className="mb-2 text-[13px] font-semibold">Entità collegate in questo capitolo</h3>
                {chapterLinkedEntities.length === 0 && <p className="text-sm text-neutral-400">Nessuna scheda è ancora collegata in questo capitolo. Usa «Collega tutte» nella scheda Entità rilevate, oppure @ nel testo.</p>}
                <div className="space-y-2">
                  {chapterLinkedEntities.map((e) => {
                    const ty = typeOf(e.typeId);
                    return (
                      <button key={e.id} type="button" onClick={() => onOpenEntity(e.id + ':peek')} className="flex w-full items-center gap-2.5 rounded-xl border border-[var(--hairline)] bg-[var(--sheet)] px-3 py-2.5 text-left transition hover:border-[var(--accent)]">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: `${ty?.color || '#888'}1f`, color: ty?.color || '#888' }}><TypeIcon name={ty?.icon || 'FileText'} size={15} /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{e.title}</span><span className="block text-[11px] text-neutral-400">{ty?.name} · {e.status}</span></span>
                        <MapPin size={13} strokeWidth={1.5} className="text-neutral-300" />
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
            {mode === 'mondo' && !activeEntity && <p className="text-sm text-neutral-400">Seleziona una scheda per vedere le menzioni.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
