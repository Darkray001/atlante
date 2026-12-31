/**
 * Atlante® — Biblioteca storie (Quill).
 *
 * Griglia editoriale delle storie del mondo: ricerca testuale, filtri reali
 * sugli stati dei capitoli (Tutte / In scrittura / Complete) e ordinamenti
 * calcolati sui dati veri (aggiornamento, titolo, parole). Le cover sono
 * tasselli tipografici generati dal titolo (nessun asset inventato):
 * cliccare una card apre il primo capitolo (o ne crea uno se manca).
 */
import { useMemo, useState } from 'react';
import { BookOpen, Feather, Plus, Search } from 'lucide-react';
import type { Chapter, Story } from '../lib/types';
import { formatDate, htmlToText, wordCount } from '../lib/utils';

interface Props {
  stories: Story[];
  chapters: Chapter[];
  onOpenChapter: (chapterId: string) => void;
  onNewStory: () => void;
  onNewChapter: (storyId: string) => void;
}

type FilterTab = 'tutte' | 'scrittura' | 'complete';
type SortMode = 'recenti' | 'titolo' | 'parole';

const COVER_GRADIENTS = [
  'linear-gradient(150deg,#3E4A3D,#1C211B)',
  'linear-gradient(150deg,#5A4632,#2A211A)',
  'linear-gradient(150deg,#33454E,#1A2429)',
  'linear-gradient(150deg,#54423E,#29201D)',
  'linear-gradient(150deg,#3F3A52,#201D29)',
  'linear-gradient(150deg,#4E3A2A,#261B12)',
];

function gradientFor(title: string): string {
  let h = 0;
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) >>> 0;
  return COVER_GRADIENTS[h % COVER_GRADIENTS.length];
}

export default function StoriesLibrary({ stories, chapters, onOpenChapter, onNewStory, onNewChapter }: Props) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<FilterTab>('tutte');
  const [sort, setSort] = useState<SortMode>('recenti');

  const meta = useMemo(() => {
    const wordsByChapter = new Map<string, number>();
    for (const c of chapters) wordsByChapter.set(c.id, wordCount(htmlToText(c.body)));
    const m = new Map<string, { chapters: Chapter[]; words: number; updatedAt: number; complete: boolean }>();
    for (const s of stories) {
      const list = chapters.filter((c) => c.storyId === s.id).sort((a, b) => a.sortOrder - b.sortOrder);
      m.set(s.id, {
        chapters: list,
        words: list.reduce((a, c) => a + (wordsByChapter.get(c.id) || 0), 0),
        updatedAt: Math.max(s.updatedAt, ...list.map((c) => c.updatedAt), 0),
        complete: list.length > 0 && list.every((c) => c.status === 'Definitivo'),
      });
    }
    return m;
  }, [stories, chapters]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = stories.filter((s) => {
      if (q && !s.title.toLowerCase().includes(q)) return false;
      const mm = meta.get(s.id);
      if (!mm) return false;
      if (tab === 'complete' && !mm.complete) return false;
      if (tab === 'scrittura' && mm.complete) return false;
      return true;
    });
    list.sort((a, b) => {
      if (sort === 'titolo') return a.title.localeCompare(b.title, 'it');
      if (sort === 'parole') return (meta.get(b.id)?.words || 0) - (meta.get(a.id)?.words || 0);
      return (meta.get(b.id)?.updatedAt || 0) - (meta.get(a.id)?.updatedAt || 0);
    });
    return list;
  }, [stories, meta, query, tab, sort]);

  const openStory = (storyId: string) => {
    const first = meta.get(storyId)?.chapters[0];
    if (first) onOpenChapter(first.id);
    else onNewChapter(storyId);
  };

  const tabs: Array<[FilterTab, string]> = [['tutte', 'Tutte'], ['scrittura', 'In scrittura'], ['complete', 'Complete']];
  const countFor = (t: FilterTab) => stories.filter((s) => {
    const mm = meta.get(s.id);
    if (!mm) return false;
    return t === 'tutte' ? true : t === 'complete' ? mm.complete : !mm.complete;
  }).length;

  return (
    <div className="mx-auto w-full max-w-5xl px-6 py-10">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[32px] font-semibold leading-tight">Le mie storie</h1>
          <p className="mt-1 text-sm text-neutral-400">Libri e capitoli di questo mondo, con le lore già collegate dal Mondo.</p>
        </div>
        <button type="button" onClick={onNewStory} className="btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition hover:brightness-110">
          <Plus size={16} strokeWidth={1.5} /> Nuova storia
        </button>
      </div>

      <div className="relative mt-6">
        <Search size={15} strokeWidth={1.5} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Trova una storia…" aria-label="Cerca una storia"
          className="w-full rounded-2xl border border-[var(--hairline)] bg-[var(--sheet)] py-3 pl-10 pr-4 text-[15px] outline-none transition placeholder:text-[var(--ink-3)] focus:border-[var(--accent)]" />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-full bg-[var(--hover-fill)] p-0.5" role="group" aria-label="Filtra storie">
          {tabs.map(([v, label]) => (
            <button key={v} type="button" onClick={() => setTab(v)} aria-pressed={tab === v}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium transition ${tab === v ? 'bg-[var(--sheet)] text-[var(--ink-1)] shadow-sm' : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'}`}>
              {label}<span className="tnum text-[11px] opacity-60">{countFor(v)}</span>
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-[12.5px] text-neutral-500">
          Ordina
          <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} className="rounded-lg border border-[var(--hairline)] bg-[var(--sheet)] px-2 py-1.5 text-[12.5px] font-medium outline-none" aria-label="Ordina storie">
            <option value="recenti">Più recenti modificate</option>
            <option value="titolo">Titolo A–Z</option>
            <option value="parole">Più parole</option>
          </select>
        </label>
      </div>

      {visible.length === 0 ? (
        <div className="mt-16 text-center">
          <BookOpen size={28} strokeWidth={1.25} className="mx-auto text-neutral-300 dark:text-neutral-600" />
          <p className="mt-3 text-sm leading-relaxed text-neutral-400">
            {stories.length === 0
              ? 'Non ci sono ancora storie in questo mondo.'
              : 'Nessuna storia corrisponde a ricerca e filtri.'}
          </p>
          {stories.length === 0 && (
            <button type="button" onClick={onNewStory} className="btn-accent mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition hover:brightness-110">
              <Plus size={15} strokeWidth={1.5} /> Nuova storia
            </button>
          )}
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-3 xl:grid-cols-4">
          {visible.map((story) => {
            const mm = meta.get(story.id)!;
            return (
              <button key={story.id} type="button" onClick={() => openStory(story.id)} className="cv-auto group text-left" title={mm.chapters.length ? `Apri ${story.title}` : `Crea il primo capitolo di ${story.title}`}>
                <span className="relative block aspect-[3/4] overflow-hidden rounded-xl border border-[var(--hairline)] shadow-sm transition duration-200 group-hover:-translate-y-0.5 group-hover:shadow-md" style={{ background: gradientFor(story.title) }}>
                  <span aria-hidden className="absolute inset-y-0 left-2.5 w-px bg-white/15" />
                  <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center">
                    <span className="font-editoriale text-[44px] font-semibold leading-none text-white/85">{(story.title.trim()[0] || '?').toUpperCase()}</span>
                    <span className="font-editoriale line-clamp-2 text-[13px] uppercase tracking-[.18em] text-white/70">{story.title}</span>
                  </span>
                  <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/30 px-2 py-0.5 text-[10.5px] font-medium text-white/90 backdrop-blur-sm">
                    <Feather size={10} strokeWidth={1.5} /> {mm.chapters.length} {mm.chapters.length === 1 ? 'capitolo' : 'capitoli'}
                  </span>
                </span>
                <span className="mt-2.5 block truncate font-serif text-[16px] font-semibold leading-tight group-hover:underline">{story.title}</span>
                <span className="tnum mt-0.5 block text-[12px] text-neutral-400">
                  {mm.words.toLocaleString('it-IT')} parole · modificata il {formatDate(mm.updatedAt)}
                  {mm.complete ? ' · completa' : ''}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
