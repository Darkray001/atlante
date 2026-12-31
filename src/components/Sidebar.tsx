import { useMemo, useState } from 'react';
import {
  Search, Plus, ChevronRight, Globe2, Feather, GripVertical, Settings2,
  Pencil, Trash2, BookOpen, Filter, X,
} from 'lucide-react';
import { useStore } from '../store';
import type { Entity, SortMode, MondoView } from '../lib/types';
import { ENTITY_STATUSES } from '../lib/types';
import { htmlToText, wordCount } from '../lib/utils';

export interface ListFilters { typeId: string; status: string; tag: string; parentId: string; stubOnly: boolean; query: string; }

export function isStub(e: Entity): boolean {
  return htmlToText(e.body).trim().length < 80 || e.infobox.filter((r) => r.key.trim() && r.value.trim()).length === 0;
}

export function sortEntities(list: Entity[], mode: SortMode, counts: Map<string, number>): Entity[] {
  const arr = [...list];
  switch (mode) {
    case 'manuale': return arr.sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, 'it'));
    case 'az': return arr.sort((a, b) => a.title.localeCompare(b.title, 'it'));
    case 'za': return arr.sort((a, b) => b.title.localeCompare(a.title, 'it'));
    case 'modifica': return arr.sort((a, b) => b.updatedAt - a.updatedAt);
    case 'creazione': return arr.sort((a, b) => b.createdAt - a.createdAt);
    case 'menzioni': return arr.sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0) || a.title.localeCompare(b.title, 'it'));
    case 'stato': return arr.sort((a, b) => a.status.localeCompare(b.status, 'it') || a.title.localeCompare(b.title, 'it'));
    default: return arr;
  }
}

export function filterEntities(list: Entity[], f: ListFilters): Entity[] {
  const q = f.query.trim().toLowerCase();
  return list.filter((e) => {
    if (f.typeId && e.typeId !== f.typeId) return false;
    if (f.status && e.status !== f.status) return false;
    if (f.tag && !e.tags.some((t) => t.toLowerCase() === f.tag.toLowerCase())) return false;
    if (f.parentId && e.parentId !== f.parentId) return false;
    if (f.stubOnly && !isStub(e)) return false;
    if (q) {
      const hay = `${e.title} ${e.aliases.join(' ')} ${e.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

interface Props {
  mode: 'mondo' | 'quill';
  setMode: (m: 'mondo' | 'quill') => void;
  mondoView: MondoView;
  setMondoView: (v: MondoView) => void;
  sortMode: SortMode;
  setSortMode: (s: SortMode) => void;
  filters: ListFilters;
  setFilters: (f: ListFilters) => void;
  selectedEntityId: string | null;
  selectedChapterId: string | null;
  onSelectEntity: (id: string) => void;
  onSelectChapter: (id: string) => void;
  onNewEntity: (typeId?: string) => void;
  onNewStory: () => void;
  onNewChapter: (storyId: string) => void;
  onOpenLibrary?: () => void;
  libraryActive?: boolean;
  onEditStory: (storyId: string) => void;
  onDeleteStory: (storyId: string) => void;
  onOpenTypeManager: () => void;
  mentionCounts: Map<string, number>;
}

const selectCls = 'w-full rounded-lg border border-[#EAE6DF] bg-white px-2 py-1.5 text-[12.5px] outline-none dark:border-[#2C2B28] dark:bg-[#1C1C1A]';

export default function Sidebar(props: Props) {
  const { mode, setMode, mondoView, sortMode, setSortMode, filters, setFilters,
    selectedEntityId, selectedChapterId, onSelectEntity, onSelectChapter, onNewEntity, onNewStory, onNewChapter, onOpenLibrary, libraryActive,
    onEditStory, onDeleteStory, onOpenTypeManager, mentionCounts } = props;

  const activeWorldId = useStore((s) => s.activeWorldId);
  const entities = useStore((s) => s.entities);
  const entityTypes = useStore((s) => s.entityTypes);
  const stories = useStore((s) => s.stories);
  const chapters = useStore((s) => s.chapters);
  const reorderEntities = useStore((s) => s.reorderEntities);
  const reorderChapters = useStore((s) => s.reorderChapters);

  const [closedTypes, setClosedTypes] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragStoryId, setDragStoryId] = useState<string | null>(null);

  const worldEntities = useMemo(() => entities.filter((e) => e.worldId === activeWorldId), [entities, activeWorldId]);
  const worldTypes = useMemo(() => entityTypes.filter((t) => t.worldId === activeWorldId).sort((a, b) => a.sortOrder - b.sortOrder), [entityTypes, activeWorldId]);
  const worldStories = useMemo(() => stories.filter((s) => s.worldId === activeWorldId).sort((a, b) => a.sortOrder - b.sortOrder), [stories, activeWorldId]);
  const filtered = useMemo(() => sortEntities(filterEntities(worldEntities, filters), sortMode, mentionCounts), [worldEntities, filters, sortMode, mentionCounts]);
  const allTags = useMemo(() => Array.from(new Set(worldEntities.flatMap((e) => e.tags))).sort((a, b) => a.localeCompare(b, 'it')), [worldEntities]);
  const typeOf = (id: string) => worldTypes.find((t) => t.id === id);

  const activeFilterCount = [filters.typeId, filters.status, filters.tag, filters.parentId, filters.stubOnly ? '1' : ''].filter(Boolean).length;

  const handleDropEntity = (targetId: string) => {
    if (!dragId || dragId === targetId || sortMode !== 'manuale') return;
    const target = worldEntities.find((e) => e.id === targetId);
    const dragged = worldEntities.find((e) => e.id === dragId);
    if (!target || !dragged || target.typeId !== dragged.typeId) return;
    const siblings = sortEntities(worldEntities.filter((e) => e.typeId === target.typeId), 'manuale', mentionCounts).map((e) => e.id);
    const from = siblings.indexOf(dragId); const to = siblings.indexOf(targetId);
    siblings.splice(from, 1); siblings.splice(to, 0, dragId);
    void reorderEntities(siblings);
  };

  const handleDropChapter = (targetId: string, storyId: string) => {
    if (!dragId || dragId === targetId) return;
    const siblings = chapters.filter((c) => c.storyId === storyId).sort((a, b) => a.sortOrder - b.sortOrder).map((c) => c.id);
    const from = siblings.indexOf(dragId); const to = siblings.indexOf(targetId);
    if (from === -1 || to === -1) return;
    siblings.splice(from, 1); siblings.splice(to, 0, dragId);
    void reorderChapters(siblings);
  };

  const treeRows = useMemo(() => {
    const rows: Array<{ e: Entity; depth: number }> = [];
    const byParent = new Map<string | null, Entity[]>();
    for (const e of filtered) {
      const key = e.parentId && filtered.some((x) => x.id === e.parentId) ? e.parentId : null;
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key)!.push(e);
    }
    const walk = (pid: string | null, depth: number, seen: Set<string>) => {
      const list = (byParent.get(pid) || []).sort((a, b) => a.title.localeCompare(b.title, 'it'));
      for (const e of list) {
        if (seen.has(e.id)) continue;
        rows.push({ e, depth });
        walk(e.id, depth + 1, new Set([...seen, e.id]));
      }
    };
    walk(null, 0, new Set());
    return rows;
  }, [filtered]);

  const entityRow = (e: Entity, depth = 0) => {
    const ty = typeOf(e.typeId);
    const selected = e.id === selectedEntityId;
    const count = mentionCounts.get(e.id) || 0;
    return (
      <div key={e.id} draggable={sortMode === 'manuale' && mondoView === 'scheda'}
        onDragStart={(ev) => { setDragId(e.id); ev.dataTransfer.effectAllowed = 'move'; }}
        onDragEnd={() => setDragId(null)}
        onDragOver={(ev) => { if (dragId) ev.preventDefault(); }}
        onDrop={(ev) => { ev.preventDefault(); handleDropEntity(e.id); }}
        className={`cv-auto group flex items-center gap-1.5 rounded-lg px-2 py-[7px] transition ${selected ? 'bg-neutral-800 text-white dark:bg-white dark:text-neutral-900' : 'text-neutral-700 hover:bg-black/[0.04] dark:text-neutral-300 dark:hover:bg-white/[0.05]'} ${dragId === e.id ? 'dragging' : ''}`}
        style={{ marginLeft: depth ? depth * 14 : 0 }}>
        {sortMode === 'manuale' && mondoView === 'scheda' && <GripVertical size={12} strokeWidth={1.5} className={`shrink-0 cursor-grab ${selected ? 'text-white/50' : 'text-neutral-300'}`} />}
        <button type="button" onClick={() => onSelectEntity(e.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className="type-dot shrink-0" style={{ backgroundColor: ty?.color || '#999' }} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-medium leading-tight">{e.title}</span>
            {e.aliases[0] && <span className={`block truncate text-[11px] leading-tight ${selected ? 'opacity-70' : 'text-neutral-400'}`}>{e.aliases[0]}</span>}
          </span>
          {count > 0 && <span className={`tnum shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] ${selected ? 'bg-white/20 dark:bg-black/10' : 'bg-black/[0.05] text-neutral-400 dark:bg-white/[0.07]'}`} title="Numero di menzioni">{count}</span>}
          {isStub(e) && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${selected ? 'bg-amber-300' : 'bg-amber-500'}`} title="Scheda incompleta" />}
        </button>
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Segmented Mondo / Quill */}
      <div className="px-3 pb-2 pt-3">
        <div className="relative flex rounded-xl bg-black/[0.05] p-1 dark:bg-white/[0.06]" role="tablist" aria-label="Ambiente">
          <span aria-hidden className="seg-indicator absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-sm dark:bg-[#2A2A27]" style={{ transform: mode === 'mondo' ? 'translateX(0)' : 'translateX(100%)' }} />
          <button type="button" role="tab" aria-selected={mode === 'mondo'} onClick={() => setMode('mondo')}
            className={`relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-colors duration-150 ${mode === 'mondo' ? 'text-neutral-900 dark:text-white' : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'}`}>
            <Globe2 size={14} strokeWidth={1.5} /> Mondo
          </button>
          <button type="button" role="tab" aria-selected={mode === 'quill'} onClick={() => setMode('quill')}
            className={`relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition-colors duration-150 ${mode === 'quill' ? 'text-neutral-900 dark:text-white' : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'}`}>
            <Feather size={14} strokeWidth={1.5} /> Quill
          </button>
        </div>
      </div>

      {mode === 'mondo' ? (
        <>
          <div className="px-3 pb-2">
            <div className="relative">
              <Search size={14} strokeWidth={1.5} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} placeholder="Cerca schede, alias, tag…"
                className="w-full rounded-lg border border-[#EAE6DF] bg-white py-1.5 pl-8 pr-2.5 text-[13px] outline-none transition focus:border-[#C9BFD8] dark:border-[#2C2B28] dark:bg-[#1C1C1A]" />
            </div>
            <div className="mt-2 flex gap-1.5">
              <select value={sortMode} onChange={(e) => setSortMode(e.target.value as SortMode)} className={selectCls + ' flex-1'} aria-label="Ordina per">
                <option value="manuale">Ordine manuale</option>
                <option value="az">Alfabetico A–Z</option>
                <option value="za">Alfabetico Z–A</option>
                <option value="modifica">Ultima modifica</option>
                <option value="creazione">Data di creazione</option>
                <option value="menzioni">Numero di menzioni</option>
                <option value="stato">Stato</option>
              </select>
              <button type="button" onClick={() => setShowFilters(!showFilters)} title="Filtri"
                className={`relative flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition ${showFilters || activeFilterCount ? 'border-violet-300 bg-violet-500/10 text-violet-700 dark:text-violet-300' : 'border-[#EAE6DF] text-neutral-500 hover:bg-black/[0.04] dark:border-[#2C2B28]'}`}>
                <Filter size={13} strokeWidth={1.5} /> Filtri{activeFilterCount > 0 && <span className="rounded-full bg-[#7C6AAE] px-1 text-[10px] text-white">{activeFilterCount}</span>}
              </button>
            </div>
            {showFilters && (
              <div className="fade-in mt-2 space-y-2 rounded-xl border border-[#EAE6DF] bg-white p-2.5 dark:border-[#2C2B28] dark:bg-[#1C1C1A]">
                <select value={filters.typeId} onChange={(e) => setFilters({ ...filters, typeId: e.target.value })} className={selectCls}>
                  <option value="">Tutti i tipi</option>
                  {worldTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className={selectCls}>
                  <option value="">Tutti gli stati</option>
                  {ENTITY_STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
                <select value={filters.tag} onChange={(e) => setFilters({ ...filters, tag: e.target.value })} className={selectCls}>
                  <option value="">Tutti i tag</option>
                  {allTags.map((tg) => <option key={tg} value={tg}>#{tg}</option>)}
                </select>
                <select value={filters.parentId} onChange={(e) => setFilters({ ...filters, parentId: e.target.value })} className={selectCls}>
                  <option value="">Qualsiasi padre</option>
                  {worldEntities.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
                </select>
                <label className="flex items-center gap-2 text-[12.5px] text-neutral-600 dark:text-neutral-300">
                  <input type="checkbox" checked={filters.stubOnly} onChange={(e) => setFilters({ ...filters, stubOnly: e.target.checked })} className="accent-[#7C6AAE]" />
                  Solo schede incomplete
                </label>
                {activeFilterCount > 0 && (
                  <button type="button" onClick={() => setFilters({ typeId: '', status: '', tag: '', parentId: '', stubOnly: false, query: filters.query })}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-violet-600 hover:underline dark:text-violet-300"><X size={11} strokeWidth={1.5} /> Azzera filtri</button>
                )}
              </div>
            )}
          </div>

          <nav className="scroll-contain min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-3" aria-label="Schede del Mondo">
            {mondoView === 'albero' ? (
              <div>
                {treeRows.length === 0 && <p className="px-2 py-3 text-[13px] text-neutral-400">Nessuna scheda da mostrare.</p>}
                {treeRows.map(({ e, depth }) => entityRow(e, depth))}
              </div>
            ) : mondoView === 'indice' ? (
              <div>
                {filtered.length === 0 && <p className="px-2 py-3 text-[13px] text-neutral-400">Nessuna scheda corrisponde ai filtri.</p>}
                {filtered.map((e) => entityRow(e))}
              </div>
            ) : (
              worldTypes.map((t) => {
                const list = filtered.filter((e) => e.typeId === t.id);
                const closed = closedTypes.has(t.id);
                return (
                  <section key={t.id}>
                    <div className="group flex items-center gap-1 px-1 pb-1">
                      <button type="button" onClick={() => { const s = new Set(closedTypes); if (closed) s.delete(t.id); else s.add(t.id); setClosedTypes(s); }} className="flex flex-1 items-center gap-1.5 text-left">
                        <ChevronRight size={13} strokeWidth={1.5} className={`chevron-disc text-neutral-400 ${closed ? '' : 'rotate-90'}`} />
                        <span className="type-dot" style={{ backgroundColor: t.color }} />
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">{t.name}</span>
                        <span className="tnum rounded-full bg-black/[0.05] px-1.5 text-[10px] font-medium text-neutral-400 dark:bg-white/[0.07]">{list.length}</span>
                      </button>
                      <button type="button" onClick={() => onNewEntity(t.id)} title={`Nuova scheda ${t.name}`} className="rounded-md p-1 text-neutral-400 opacity-0 transition hover:bg-black/[0.05] group-hover:opacity-100 dark:hover:bg-white/[0.06]"><Plus size={13} strokeWidth={1.5} /></button>
                    </div>
                    {!closed && (
                      <div>
                        {list.length === 0 && <p className="px-2 py-1 text-[12px] italic text-neutral-400">Nessuna scheda</p>}
                        {list.map((e) => entityRow(e))}
                      </div>
                    )}
                  </section>
                );
              })
            )}
          </nav>

          <div className="border-t border-[#EAE6DF] px-3 py-2.5 dark:border-[#2C2B28]">
            <div className="flex gap-1.5">
              <button type="button" onClick={() => onNewEntity()} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-neutral-800 px-3 py-2 text-[13px] font-medium text-white transition hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">
                <Plus size={14} strokeWidth={1.5} /> Nuova scheda
              </button>
              <button type="button" onClick={onOpenTypeManager} title="Gestisci tipi di entità" className="flex items-center gap-1.5 rounded-lg border border-[#EAE6DF] px-2.5 py-2 text-xs font-medium text-neutral-600 transition hover:bg-black/[0.04] dark:border-[#2C2B28] dark:text-neutral-300">
                <Settings2 size={14} strokeWidth={1.5} /> Tipi
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <nav className="scroll-contain min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-3 pt-1" aria-label="Storie e capitoli">
            {onOpenLibrary && (
              <button type="button" onClick={onOpenLibrary} aria-pressed={!!libraryActive}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition ${libraryActive ? 'bg-[var(--active-fill)] text-[var(--ink-1)]' : 'text-neutral-600 hover:bg-[var(--hover-fill)] dark:text-neutral-300'}`}>
                <BookOpen size={15} strokeWidth={1.5} />
                Biblioteca
                <span className="tnum ml-auto text-[11px] text-neutral-400">{worldStories.length}</span>
              </button>
            )}
            {worldStories.length === 0 && (
              <p className="px-2 py-3 text-[13px] leading-relaxed text-neutral-400">Non ci sono ancora storie in questo mondo. Creane una per iniziare a scrivere capitoli collegati alla lore.</p>
            )}
            {worldStories.map((story) => {
              const storyChapters = chapters.filter((c) => c.worldId === activeWorldId && c.storyId === story.id).sort((a, b) => a.sortOrder - b.sortOrder);
              const parts = new Map<string, typeof storyChapters>();
              for (const c of storyChapters) {
                const key = c.partTitle || '';
                if (!parts.has(key)) parts.set(key, []);
                parts.get(key)!.push(c);
              }
              return (
                <section key={story.id}>
                  <div className="group flex items-center gap-1 px-1 pb-1"
                    draggable onDragStart={(ev) => { setDragStoryId(story.id); ev.dataTransfer.effectAllowed = 'move'; }}
                    onDragEnd={() => setDragStoryId(null)}
                    onDragOver={(ev) => { if (dragStoryId) ev.preventDefault(); }}
                    onDrop={(ev) => {
                      ev.preventDefault();
                      if (!dragStoryId || dragStoryId === story.id) return;
                      const ids = worldStories.map((s) => s.id);
                      const from = ids.indexOf(dragStoryId); const to = ids.indexOf(story.id);
                      ids.splice(from, 1); ids.splice(to, 0, dragStoryId);
                      void useStore.getState().reorderStories(ids);
                    }}>
                    <BookOpen size={13} strokeWidth={1.5} className="shrink-0 text-[#7C6AAE]" />
                    <span className="min-w-0 flex-1 truncate font-serif text-[15px] font-semibold">{story.title}</span>
                    <span className="rounded-full bg-black/[0.05] px-1.5 text-[10px] font-medium text-neutral-400 dark:bg-white/[0.07]">{storyChapters.length}</span>
                    <button type="button" onClick={() => onNewChapter(story.id)} title="Nuovo capitolo" className="rounded-md p-1 text-neutral-400 opacity-0 transition hover:bg-black/[0.05] group-hover:opacity-100 dark:hover:bg-white/[0.06]"><Plus size={13} strokeWidth={1.5} /></button>
                    <button type="button" onClick={() => onEditStory(story.id)} title="Rinomina storia" className="rounded-md p-1 text-neutral-400 opacity-0 transition hover:bg-black/[0.05] group-hover:opacity-100 dark:hover:bg-white/[0.06]"><Pencil size={12} strokeWidth={1.5} /></button>
                    <button type="button" onClick={() => onDeleteStory(story.id)} title="Elimina storia e capitoli" className="rounded-md p-1 text-neutral-400 opacity-0 transition hover:bg-red-500/10 hover:text-red-500 group-hover:opacity-100"><Trash2 size={12} strokeWidth={1.5} /></button>
                  </div>
                  {Array.from(parts.entries()).map(([part, list]) => (
                    <div key={part || '__none'} className="mb-1">
                      {part && <p className="px-2 pb-1 pt-1.5 font-mono text-[10.5px] uppercase tracking-wider text-neutral-400">{part}</p>}
                      {list.map((c) => {
                        const selected = c.id === selectedChapterId;
                        const wc = wordCount(htmlToText(c.body));
                        return (
                          <div key={c.id} draggable
                            onDragStart={(ev) => { setDragId(c.id); ev.dataTransfer.effectAllowed = 'move'; }}
                            onDragEnd={() => setDragId(null)}
                            onDragOver={(ev) => { if (dragId) ev.preventDefault(); }}
                            onDrop={(ev) => { ev.preventDefault(); handleDropChapter(c.id, story.id); }}
                            className={`cv-auto group flex items-center gap-1.5 rounded-lg px-2 py-[7px] transition ${selected ? 'bg-neutral-800 text-white dark:bg-white dark:text-neutral-900' : 'text-neutral-700 hover:bg-black/[0.04] dark:text-neutral-300 dark:hover:bg-white/[0.05]'} ${dragId === c.id ? 'dragging' : ''}`}>
                            <GripVertical size={12} strokeWidth={1.5} className={`shrink-0 cursor-grab ${selected ? 'text-white/50' : 'text-neutral-300'}`} />
                            <button type="button" onClick={() => onSelectChapter(c.id)} className="min-w-0 flex-1 text-left">
                              <span className="block truncate text-[13.5px] font-medium leading-tight">{c.title}</span>
                              <span className={`block text-[11px] leading-tight ${selected ? 'opacity-70' : 'text-neutral-400'}`}>{c.status} · <span className="tnum">{wc}</span> parole</span>
                            </button>
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${c.status === 'Definitivo' ? 'bg-emerald-500' : c.status === 'Revisione' ? 'bg-violet-400' : c.status === 'Prima stesura' ? 'bg-amber-500' : 'bg-neutral-300'}`} title={c.status} />
                          </div>
                        );
                      })}
                    </div>
                  ))}
                  {storyChapters.length === 0 && <p className="px-2 py-1 text-[12px] italic text-neutral-400">Nessun capitolo</p>}
                </section>
              );
            })}
          </nav>
          <div className="border-t border-[#EAE6DF] px-3 py-2.5 dark:border-[#2C2B28]">
            <button type="button" onClick={onNewStory} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-neutral-800 px-3 py-2 text-[13px] font-medium text-white transition hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200">
              <Plus size={14} strokeWidth={1.5} /> Nuova storia
            </button>
          </div>
        </>
      )}
    </div>
  );
}
