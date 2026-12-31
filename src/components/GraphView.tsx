/**
 * Atlante® — Mappa del Mondo (grafo ego).
 *
 * Centro: la scheda selezionata (o quella appena cliccata nel grafo).
 * Connessioni reali: padre/figli, riferimenti infobox in entrambe le direzioni
 * e menzioni reciproche nei corpi. Layout deterministico ad anelli concentrici,
 * linee SVG dietro le pillole; nessun dato inventato, nessun limite nascosto
 * (oltre le 40 più evidenti, nota esplicita in pagina).
 */
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Feather, Waypoints } from 'lucide-react';
import type { Chapter, Entity, EntityType } from '../lib/types';
import { entityNamesFor } from '../lib/detection';
import { escapeRegExp, formatDate, htmlToText, wordCount } from '../lib/utils';

interface Props {
  entities: Entity[];
  chapters: Chapter[];
  types: EntityType[];
  selectedId: string | null;
  onOpenScheda: (id: string) => void;
}

const W = 800;
const H = 560;
const CX = W / 2;
const CY = H / 2;
const RINGS: Array<{ count: number; radius: number }> = [
  { count: 8, radius: 148 },
  { count: 14, radius: 228 },
  { count: 18, radius: 302 },
];
const MAX_NEIGHBORS = RINGS.reduce((a, r) => a + r.count, 0);

function mentionRe(name: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'iu');
}

export default function GraphView({ entities, chapters, types, selectedId, onOpenScheda }: Props) {
  const typeOf = (id: string) => types.find((t) => t.id === id);
  const plainById = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of entities) m.set(e.id, htmlToText(e.body));
    return m;
  }, [entities]);

  const defaultId = useMemo(
    () => (selectedId && entities.some((e) => e.id === selectedId) ? selectedId : entities.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id || null),
    [selectedId, entities],
  );
  const [centerId, setCenterId] = useState<string | null>(defaultId);
  useEffect(() => { if (defaultId) setCenterId(defaultId); }, [defaultId]);

  const center = entities.find((e) => e.id === centerId) || null;

  const neighbors = useMemo(() => {
    if (!center) return [] as Entity[];
    const ids = new Set<string>();
    const add = (id: string | null | undefined) => { if (id && id !== center.id) ids.add(id); };
    add(center.parentId);
    for (const e of entities) {
      if (e.parentId === center.id) add(e.id);
      for (const r of e.infobox) if (r.entityId === center.id) add(e.id);
    }
    for (const r of center.infobox) add(r.entityId);
    const centerNames = entityNamesFor(center);
    const centerText = plainById.get(center.id) || '';
    for (const e of entities) {
      if (e.id === center.id) continue;
      const text = plainById.get(e.id) || '';
      if (centerNames.some((n) => mentionRe(n).test(text))) { add(e.id); continue; }
      if (entityNamesFor(e).some((n) => mentionRe(n).test(centerText))) add(e.id);
    }
    return entities.filter((e) => ids.has(e.id));
  }, [center, entities, plainById]);

  const positions = useMemo(() => {
    const out: Array<{ entity: Entity; x: number; y: number }> = [];
    let idx = 0;
    for (let ring = 0; ring < RINGS.length && idx < neighbors.length; ring++) {
      const { count, radius } = RINGS[ring];
      const slice = neighbors.slice(idx, idx + count);
      slice.forEach((entity, i) => {
        const angle = -Math.PI / 2 + (i / Math.max(1, slice.length)) * Math.PI * 2 + ring * 0.35;
        out.push({
          entity,
          x: CX + Math.cos(angle) * radius * 1.18,
          y: CY + Math.sin(angle) * radius * 0.82,
        });
      });
      idx += slice.length;
    }
    return out;
  }, [neighbors]);

  const stats = useMemo(() => {
    let words = 0;
    for (const t of plainById.values()) words += wordCount(t);
    for (const c of chapters) words += wordCount(htmlToText(c.body));
    return { words, documents: entities.length + chapters.length };
  }, [plainById, entities, chapters]);

  const recent = useMemo(() => entities.slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6), [entities]);

  if (!entities.length) {
    return (
      <div className="mx-auto w-full max-w-2xl px-6 py-20 text-center">
        <h1 className="font-display text-3xl font-semibold">Mappa del Mondo</h1>
        <p className="mt-2 text-sm leading-relaxed text-neutral-400">Non ci sono ancora schede da collegare. Crea la prima scheda nel Mondo: le sue connessioni appariranno qui come una mappa.</p>
      </div>
    );
  }

  const truncated = neighbors.length > MAX_NEIGHBORS;

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-8">
      <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">Mappa del mondo</p>
          <div className="mt-1.5 flex items-baseline gap-6">
            <span className="flex items-baseline gap-1.5"><Feather size={14} strokeWidth={1.5} className="translate-y-0.5 text-[var(--ink-3)]" /><span className="tnum font-display text-[22px] font-semibold leading-none">{stats.words.toLocaleString('it-IT')}</span><span className="text-xs text-neutral-400">parole</span></span>
            <span className="flex items-baseline gap-1.5"><BookOpen size={14} strokeWidth={1.5} className="translate-y-0.5 text-[var(--ink-3)]" /><span className="tnum font-display text-[22px] font-semibold leading-none">{stats.documents}</span><span className="text-xs text-neutral-400">documenti</span></span>
            <span className="flex items-baseline gap-1.5"><Waypoints size={14} strokeWidth={1.5} className="translate-y-0.5 text-[var(--ink-3)]" /><span className="tnum font-display text-[22px] font-semibold leading-none">{neighbors.length}</span><span className="text-xs text-neutral-400">connessioni{ center ? ` di ${center.title}` : ''}</span></span>
          </div>
        </div>
        <p className="ml-auto hidden max-w-xs text-right text-[12px] leading-relaxed text-neutral-400 lg:block">Clicca una scheda per metterla al centro: padri, figli, riferimenti e menzioni reciproche.</p>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[300px_1fr]">
        {/* Scheda centrale + recenti */}
        <aside className="space-y-4">
          {center && (
            <div className="tk-card anim-fade-up overflow-hidden rounded-xl" key={center.id}>
              <div className="h-16" style={{ background: `linear-gradient(120deg, ${typeOf(center.typeId)?.color || '#888'}cc, ${typeOf(center.typeId)?.color || '#888'}33)` }} aria-hidden />
              <div className="p-4">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: typeOf(center.typeId)?.color }}>
                  <span className="type-dot" style={{ backgroundColor: typeOf(center.typeId)?.color }} />{typeOf(center.typeId)?.name || 'Scheda'} · {center.status}
                </p>
                <h2 className="font-display mt-1 text-xl font-semibold leading-tight">{center.title}</h2>
                {center.infobox.filter((r) => r.key.trim() && (r.value.trim() || r.entityId)).slice(0, 4).map((r) => (
                  <p key={r.id} className="mt-1.5 flex gap-2 text-[12.5px]">
                    <span className="w-24 shrink-0 truncate text-[var(--ink-2)]">{r.key}</span>
                    <span className="min-w-0 truncate font-medium">{r.value}</span>
                  </p>
                ))}
                <button type="button" onClick={() => onOpenScheda(center.id)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--active-fill)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--ink-1)] transition hover:opacity-80">
                  Apri scheda <ArrowRight size={13} strokeWidth={1.5} />
                </button>
              </div>
            </div>
          )}

          <div>
            <h3 className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">Recenti</h3>
            <div className="space-y-0.5">
              {recent.map((e) => (
                <button key={e.id} type="button" onClick={() => setCenterId(e.id)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition ${e.id === center?.id ? 'bg-[var(--active-fill)] font-medium' : 'hover:bg-[var(--hover-fill)]'}`}>
                  <span className="type-dot" style={{ backgroundColor: typeOf(e.typeId)?.color || '#999' }} />
                  <span className="min-w-0 flex-1 truncate">{e.title}</span>
                  <span className="tnum shrink-0 text-[11px] text-neutral-400">{formatDate(e.updatedAt)}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Palco grafo */}
        <div className="tk-card relative min-h-[480px] overflow-hidden rounded-2xl">
          <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
            {positions.map(({ entity, x, y }) => (
              <line key={entity.id} x1={CX} y1={CY} x2={x} y2={y} stroke="var(--ink-3)" strokeOpacity="0.35" strokeWidth="1" />
            ))}
          </svg>
          {center && (
            <div className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `${(CX / W) * 100}%`, top: `${(CY / H) * 100}%` }}>
              <div className="flex items-center gap-2 rounded-full bg-[var(--ink-1)] px-3.5 py-2 text-[var(--canvas)] shadow-md">
                <span className="type-dot" style={{ backgroundColor: typeOf(center.typeId)?.color || '#fff' }} />
                <span className="max-w-[280px] truncate whitespace-nowrap font-serif text-[15px] font-semibold">{center.title}</span>
              </div>
            </div>
          )}
          {positions.map(({ entity, x, y }) => (
            <button key={entity.id} type="button" onClick={() => setCenterId(entity.id)} title={`Centra su ${entity.title}`}
              className="absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--hairline)] bg-[var(--sheet)] px-2.5 py-1.5 text-[12px] font-medium shadow-sm transition hover:shadow-md"
              style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}>
              <span className="type-dot" style={{ backgroundColor: typeOf(entity.typeId)?.color || '#999' }} />
              <span className="max-w-[220px] truncate">{entity.title}</span>
            </button>
          ))}
          {neighbors.length === 0 && center && (
            <p className="absolute inset-x-0 top-[58%] px-6 text-center text-[13px] leading-relaxed text-neutral-400">
              Nessuna connessione ancora per «{center.title}»: collegala nel testo, nell'infobox o come scheda figlia e apparirà qui.
            </p>
          )}
          {truncated && (
            <p className="absolute bottom-3 right-4 text-[11px] text-neutral-400">Mostro le prime {MAX_NEIGHBORS} connessioni — centra un'altra scheda per esplorare le altre.</p>
          )}
        </div>
      </div>
    </div>
  );
}
