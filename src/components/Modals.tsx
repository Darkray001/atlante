import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X, Plus, Trash2, FolderOpen, Download, Upload, FileJson, FolderDown, Sparkles, Ban, EyeOff,
  Link2, Check, Globe2, Keyboard, Loader2, RefreshCw, Search, CornerDownLeft, BookOpen,
} from 'lucide-react';
import { useStore } from '../store';
import type { Entity, Story, Chapter } from '../lib/types';
import { ENTITY_STATUSES } from '../lib/types';
import { htmlToText, wordCount } from '../lib/utils';
import { TypeIcon, ICON_NAMES } from '../lib/icons';
import { ollamaPing, ollamaListModels, type OllamaSuggestion } from '../lib/ollama';
import { isMac } from '../lib/platform';
import type { NewCandidate, KnownMention } from '../lib/detection';

export function Modal({ title, children, onClose, wide }: { title: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="scroll-contain fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/35 p-4" onMouseDown={onClose}>
      <div className={`pop-in tk-pop my-16 w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} overflow-hidden rounded-xl bg-[var(--sheet)]`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[var(--hairline)] px-5 py-3.5">
          <h2 className="font-serif text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1 text-neutral-400 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"><X size={17} strokeWidth={1.5} /></button>
        </div>
        <div className="max-h-[72vh] overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

const inputCls = 'w-full rounded-lg border border-[var(--hairline)] bg-[var(--sheet)] px-3 py-2 text-sm outline-none transition focus:border-[var(--accent)]';
const labelCls = 'mb-1 block font-mono text-[10.5px] uppercase tracking-wider text-neutral-400';
const btnPrimary = 'inline-flex items-center justify-center gap-1.5 rounded-lg bg-neutral-800 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-neutral-700 disabled:opacity-40 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200';
const btnGhost = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--hairline)] px-3 py-2 text-sm font-medium transition hover:bg-[var(--hover-fill)]';

/* ---------------- Detection popover ---------------- */
export interface PopoverState {
  kind: 'new' | 'known';
  name: string;
  candidate?: NewCandidate;
  mention?: KnownMention;
  entity?: Entity;
}

interface PopoverProps {
  state: PopoverState;
  onClose: () => void;
  onCreate: (name: string, typeId: string, summary: string, aliases: string[]) => void;
  onMergeAlias: (entityId: string, name: string) => void;
  onLinkAll: (entityId: string, name: string) => void;
  onPeek: (entityId: string) => void;
  onIgnoreHere: (name: string) => void;
  onIgnoreWorld: (name: string) => void;
  onEnhanceOllama: (name: string, paragraph: string) => Promise<OllamaSuggestion | null>;
}

export function DetectionPopover(props: PopoverProps) {
  const { state, onClose } = props;
  const activeWorldId = useStore((s) => s.activeWorldId);
  const entities = useStore((s) => s.entities);
  const entityTypes = useStore((s) => s.entityTypes);
  const settings = useStore((s) => s.settings[activeWorldId || '']);
  const worldTypes = useMemo(() => entityTypes.filter((t) => t.worldId === activeWorldId).sort((a, b) => a.sortOrder - b.sortOrder), [entityTypes, activeWorldId]);
  const worldEntities = useMemo(() => entities.filter((e) => e.worldId === activeWorldId), [entities, activeWorldId]);

  const initialType = () => state.candidate?.typeScores?.[0]?.typeId || state.candidate?.guessedTypeId || worldTypes[0]?.id || '';
  const [name, setName] = useState(state.name);
  const [typeId, setTypeId] = useState(initialType);
  const [summary, setSummary] = useState(state.candidate?.ollamaSummary || '');
  const [aliasList, setAliasList] = useState<string[]>(state.candidate?.suggestedAlias ? [state.candidate.suggestedAlias] : []);
  const [mergeTarget, setMergeTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    setName(state.name);
    setTypeId(state.candidate?.typeScores?.[0]?.typeId || state.candidate?.guessedTypeId || worldTypes[0]?.id || '');
    setSummary(state.candidate?.ollamaSummary || '');
    setAliasList(state.candidate?.suggestedAlias ? [state.candidate.suggestedAlias] : []);
    setMergeTarget(''); setNote(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const suggestions = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (!q) return [];
    return worldEntities.filter((e) => e.id !== state.candidate?.nearDuplicate?.entityId && (e.title.toLowerCase().includes(q) || e.aliases.some((a) => a.toLowerCase().includes(q)))).slice(0, 5);
  }, [name, worldEntities]);

  const enhance = async () => {
    setBusy(true); setNote(null);
    const paragraph = state.candidate?.snippet || '';
    const sug = await props.onEnhanceOllama(name, paragraph);
    setBusy(false);
    if (!sug) { setNote('Ollama non raggiungibile: continuo con le regole locali (Tier 1).'); return; }
    if (sug.name) setName(sug.name);
    if (sug.summary) setSummary(sug.summary);
    if (sug.aliases?.length) setAliasList((prev) => Array.from(new Set([...prev, ...sug.aliases])));
    const t = worldTypes.find((x) => x.name.toLowerCase() === sug.suggestedType.toLowerCase());
    if (t) setTypeId(t.id);
    setNote('Arricchimento Ollama applicato: controlla nome, tipo e riassunto prima di creare.');
  };

  const doCreate = () => {
    if (!name.trim() || !typeId) return;
    props.onCreate(name.trim(), typeId, summary, aliasList.filter((a) => a.toLowerCase() !== name.trim().toLowerCase()));
    onClose();
  };
  useEffect(() => {
    if (state.kind !== 'new') return;
    const h = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (/^[1-7]$/.test(e.key)) {
        const ty = worldTypes[Number(e.key) - 1];
        if (ty) { e.preventDefault(); setTypeId(ty.id); }
        return;
      }
      if (e.key === 'Enter') {
        if (tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
        e.preventDefault();
        doCreate();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.kind, name, typeId, summary, aliasList, worldTypes]);

  if (state.kind === 'known' && state.entity) {
    const en = state.entity;
    const ty = worldTypes.find((t) => t.id === en.typeId);
    return (
      <Modal title="Entità già nel Mondo" onClose={onClose}>
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#EAE6DF] bg-white p-4 dark:border-[#2C2B28] dark:bg-[#141413]">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: `${ty?.color || '#888'}1f`, color: ty?.color || '#888' }}><TypeIcon name={ty?.icon || 'FileText'} size={18} /></span>
              <div>
                <p className="font-serif text-lg font-semibold leading-tight">{en.title}</p>
                <p className="text-xs text-neutral-400">{ty?.name} · trovato come “{state.name}”{state.mention ? ` · ${state.mention.count}× in questa pagina` : ''}</p>
              </div>
            </div>
            <dl className="mt-3 space-y-1 text-[13px]">
              {en.infobox.slice(0, 4).map((r) => (
                <div key={r.id} className="flex gap-2"><dt className="w-32 shrink-0 text-neutral-400">{r.key}</dt><dd className="font-medium">{r.value}</dd></div>
              ))}
            </dl>
            <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-neutral-500 dark:text-neutral-400">{htmlToText(en.body).slice(0, 260)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} onClick={() => { props.onLinkAll(en.id, state.name); onClose(); }}><Link2 size={15} strokeWidth={1.5} /> Collega tutte in questa pagina</button>
            <button type="button" className={btnGhost} onClick={() => { props.onPeek(en.id); onClose(); }}>Anteprima rapida</button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button type="button" onClick={() => { props.onIgnoreHere(state.name); onClose(); }} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-neutral-500 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"><EyeOff size={13} strokeWidth={1.5} /> Ignora qui</button>
            <button type="button" onClick={() => { props.onIgnoreWorld(state.name); onClose(); }} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-neutral-500 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"><Ban size={13} strokeWidth={1.5} /> Ignora nel mondo</button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Nuova entità rilevata" onClose={onClose}>
      <div className="space-y-4">
        <div>
          <span className={labelCls}>Nome (modificabile prima della creazione)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls + ' font-serif text-base font-semibold'} autoFocus />
          {state.candidate && <p className="mt-1 text-xs text-neutral-400">Rilevato {state.candidate.count}× · “{state.candidate.snippet}”</p>}
          {state.candidate && (
            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
              <span className={`rounded-full px-2 py-0.5 font-semibold ${state.candidate.confidence >= 65 ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : state.candidate.confidence >= 45 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-black/[0.06] text-neutral-500 dark:bg-white/[0.08]'}`}>{state.candidate.confidence}% di confidenza</span>
              <span className="font-medium text-violet-600 dark:text-violet-300">{state.candidate.reason}</span>
            </p>
          )}
        </div>

        {state.candidate?.nearDuplicate && (() => {
          const ndEntity = worldEntities.find((e) => e.id === state.candidate!.nearDuplicate!.entityId);
          if (!ndEntity) return null;
          return (
            <div className="rounded-xl border border-violet-300/70 bg-violet-500/[0.08] p-3 dark:border-violet-400/40">
              <p className="mb-1 text-xs font-semibold text-violet-800 dark:text-violet-200">Possibile scheda esistente: «{ndEntity.title}»</p>
              <p className="mb-2 text-[12px] leading-relaxed text-violet-700/90 dark:text-violet-300/90">Questo nome somiglia molto a una scheda già nel Mondo. Per evitare duplicati, uniscilo come alias:</p>
              <button type="button" onClick={() => { props.onMergeAlias(ndEntity.id, name.trim()); onClose(); }} className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-[13px] font-medium text-white transition hover:bg-violet-700"><Link2 size={14} strokeWidth={1.5} /> Unisci come alias di {ndEntity.title}</button>
            </div>
          );
        })()}

        {suggestions.length > 0 && (
          <div className="rounded-xl border border-violet-300/60 bg-violet-500/[0.06] p-3 dark:border-violet-400/30">
            <p className="mb-1.5 text-xs font-medium text-violet-700 dark:text-violet-300">Forse è una scheda esistente?</p>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((en) => (
                <button key={en.id} type="button" onClick={() => { props.onMergeAlias(en.id, name.trim()); onClose(); }} className="rounded-full bg-white px-2.5 py-1 text-xs font-medium shadow-sm transition hover:bg-violet-50 dark:bg-[#141413]">
                  Unisci a “{en.title}”
                </button>
              ))}
            </div>
          </div>
        )}

        {state.candidate && state.candidate.typeScores.length > 0 && (
          <div>
            <span className={labelCls}>Tipi più probabili</span>
            <div className="flex flex-wrap gap-1.5">
              {state.candidate.typeScores.slice(0, 2).map((ts) => {
                const tty = worldTypes.find((x) => x.id === ts.typeId);
                if (!tty) return null;
                const sum = state.candidate!.typeScores.reduce((a, s) => a + s.score, 0) || 1;
                const pct = Math.round((ts.score / sum) * 100);
                const active = typeId === ts.typeId;
                return (
                  <button key={ts.typeId} type="button" title={`${tty.name} · ${pct}% di probabilità`} onClick={() => setTypeId(ts.typeId)} aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition ${active ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-1)]' : 'border-[var(--hairline)] text-[var(--ink-2)] hover:bg-[var(--hover-fill)]'}`}>
                    <span className="type-dot" style={{ backgroundColor: tty.color }} />{tty.name}<span className="tnum opacity-70">{pct}%</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <span className={labelCls}>Tipo suggerito</span>
          <div className="flex flex-wrap gap-1.5">
            {worldTypes.map((t) => (
              <button key={t.id} type="button" onClick={() => setTypeId(t.id)} aria-pressed={typeId === t.id}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${typeId === t.id ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-1)]' : 'border-[var(--hairline)] text-[var(--ink-2)] hover:bg-[var(--hover-fill)]'}`}>
                <span className="type-dot" style={{ backgroundColor: t.color }} />{t.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className={labelCls}>Riguardo iniziale (una frase, opzionale)</span>
          <textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={2} className={inputCls + ' resize-none'} placeholder="Es. Torre di guardia che veglia sulla valle…" />
        </div>

        {settings?.ollamaEnabled && (
          <div className="rounded-xl bg-black/[0.03] p-3 dark:bg-white/[0.04]">
            <button type="button" onClick={() => void enhance()} disabled={busy} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-violet-700 disabled:opacity-50 dark:text-violet-300">
              {busy ? <Loader2 size={14} strokeWidth={1.5} className="animate-spin" /> : <Sparkles size={14} strokeWidth={1.5} />} Arricchisci con Ollama (solo questo paragrafo)
            </button>
            {note && <p className="mt-1.5 text-[12px] leading-relaxed text-neutral-500">{note}</p>}
          </div>
        )}

        {aliasList.length > 0 && (
          <div>
            <span className={labelCls}>Alias inclusi alla creazione</span>
            <div className="flex flex-wrap gap-1.5">
              {aliasList.map((a) => (
                <span key={a} className="inline-flex items-center gap-1 rounded-full bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-700 dark:text-violet-300">
                  {a}
                  <button type="button" onClick={() => setAliasList((prev) => prev.filter((x) => x !== a))} className="opacity-60 transition hover:opacity-100"><X size={11} strokeWidth={1.5} /></button>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={!name.trim() || !typeId} onClick={doCreate} className={btnPrimary + ' btn-accent'}><Plus size={15} strokeWidth={1.5} /> Crea scheda <span aria-hidden className="opacity-70">↩</span></button>
          <button type="button" onClick={onClose} className={btnGhost}>Continua a scrivere</button>
          <span className="ml-auto hidden font-mono text-[10.5px] text-neutral-400 sm:block">Invio crea · 1–7 cambia tipo</span>
        </div>

        <div className="border-t border-[#EAE6DF] pt-3 dark:border-[#2C2B28]">
          <span className={labelCls}>Oppure unisci come alias a una scheda esistente</span>
          <div className="flex gap-1.5">
            <select value={mergeTarget} onChange={(e) => setMergeTarget(e.target.value)} className={inputCls}>
              <option value="">Scegli una scheda…</option>
              {worldEntities.map((en) => <option key={en.id} value={en.id}>{en.title}</option>)}
            </select>
            <button type="button" disabled={!mergeTarget} onClick={() => { props.onMergeAlias(mergeTarget, name.trim()); onClose(); }} className={btnGhost + ' shrink-0 disabled:opacity-40'}>Unisci come alias</button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            <button type="button" onClick={() => { props.onIgnoreHere(name.trim()); onClose(); }} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-neutral-500 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"><EyeOff size={13} strokeWidth={1.5} /> Ignora qui</button>
            <button type="button" onClick={() => { props.onIgnoreWorld(name.trim()); onClose(); }} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-neutral-500 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"><Ban size={13} strokeWidth={1.5} /> Ignora nel mondo</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- Settings ---------------- */
interface SettingsProps {
  onClose: () => void;
  onExportZip: () => void;
  onExportBackup: () => void;
  onImportFile: (f: File) => void;
  onLinkFolder: () => void;
  onWriteToFolder: () => void;
  folderSupported: boolean;
  linkedDirName: string | null;
  worldName: string;
}

export function SettingsModal(props: SettingsProps) {
  const activeWorldId = useStore((s) => s.activeWorldId);
  const settings = useStore((s) => s.settings[activeWorldId || '']);
  const updateSettings = useStore((s) => s.updateSettings);
  const importRef = useRef<HTMLInputElement>(null);
  const [ping, setPing] = useState<string | null>(null);
  const [pingBusy, setPingBusy] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [modelsBusy, setModelsBusy] = useState(false);
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const [accent, setAccentLocal] = useState<string>(() => { try { return localStorage.getItem('atlante-accent') || 'ambra'; } catch { return 'ambra'; } });
  const applyAccent = (v: string) => {
    setAccentLocal(v);
    try { localStorage.setItem('atlante-accent', v); } catch { /* noop */ }
    window.dispatchEvent(new CustomEvent('atlante-accent-change', { detail: v }));
  };

  const detectModels = async () => {
    if (!settings) return;
    setModelsBusy(true);
    const found = await ollamaListModels(settings.ollamaEndpoint);
    setModels(found);
    setPingBusy(false);
    setPing(found.length ? `${found.length} modelli trovati su questo Mac.` : 'Nessun modello trovato: controlla che Ollama sia in esecuzione.');
    setModelsBusy(false);
  };

  const test = async () => {
    if (!settings) return;
    setPingBusy(true);
    const ok = await ollamaPing(settings.ollamaEndpoint);
    setPing(ok ? 'Ollama risponde: connessione riuscita.' : 'Ollama non risponde. Atlante continuerà con il rilevamento locale.');
    setPingBusy(false);
  };

  return (
    <Modal title="Impostazioni" onClose={props.onClose} wide>
      <div className="space-y-7">
        <section>
          <h3 className="mb-2 font-serif text-[15px] font-semibold">Dati in questo browser</h3>
          <p className="text-[13px] leading-relaxed text-neutral-500">Tutto vive in IndexedDB (<span className="font-mono text-xs">atlante-db</span>), in locale: nessun limite a mondi, schede, capitoli o spazio. Esporta quando vuoi una copia portabile.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={props.onExportZip} className={btnPrimary}><FolderDown size={15} strokeWidth={1.5} /> Esporta mondo in ZIP (Markdown)</button>
            <button type="button" onClick={props.onExportBackup} className={btnGhost}><FileJson size={15} strokeWidth={1.5} /> Backup completo JSON</button>
            <button type="button" onClick={() => importRef.current?.click()} className={btnGhost}><Upload size={15} strokeWidth={1.5} /> Importa backup JSON</button>
            <input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) props.onImportFile(f); }} />
          </div>
          <p className="mt-2 font-mono text-[11px] text-neutral-400">atlante-&lt;mondo&gt;.zip · atlante-backup.json</p>
          <div className="mt-4 rounded-xl border border-[#EAE6DF] bg-white p-3.5 dark:border-[#2C2B28] dark:bg-[#141413]">
            <p className="flex items-center gap-2 text-[13px] font-medium"><FolderOpen size={15} strokeWidth={1.5} /> Cartella locale collegata</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-neutral-500">
              {props.folderSupported
                ? props.linkedDirName
                  ? `Cartella «${props.linkedDirName}» collegata: puoi scrivere qui il backup completo con un clic.`
                  : 'Il browser supporta l’accesso diretto al disco: collega una cartella per scrivere le copie in locale.'
                : 'Questo browser non supporta la File System Access API: usa Esporta ZIP / Backup JSON.'}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button type="button" onClick={props.onLinkFolder} disabled={!props.folderSupported} className={btnGhost + ' disabled:opacity-40'}><FolderOpen size={14} strokeWidth={1.5} /> Collega cartella locale</button>
              <button type="button" onClick={props.onWriteToFolder} disabled={!props.linkedDirName} className={btnPrimary + ' disabled:opacity-40'}><Download size={14} strokeWidth={1.5} /> Scrivi backup nella cartella</button>
            </div>
          </div>
        </section>

        <section>
          <h3 className="mb-2 font-serif text-[15px] font-semibold">Aspetto</h3>
          <span className={labelCls}>Tema</span>
          <div className="flex rounded-xl bg-black/[0.045] p-1 dark:bg-white/[0.06]" role="group" aria-label="Tema">
            {([['sistema', 'Sistema'], ['light', 'Chiaro'], ['dark', 'Scuro']] as Array<['sistema' | 'light' | 'dark', string]>).map(([v, label]) => (
              <button key={v} type="button" onClick={() => setTheme(v)} aria-pressed={theme === v}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition ${theme === v ? 'bg-white text-neutral-800 shadow-sm dark:bg-[#2A2A27] dark:text-neutral-100' : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="mt-3">
            <span className={labelCls}>Accento</span>
            <select value={accent} onChange={(e) => applyAccent(e.target.value)} className={inputCls} aria-label="Colore accento">
              <option value="grafite">Grafite</option>
              <option value="ambra">Ambra</option>
              <option value="salvia">Salvia</option>
              <option value="ardesia">Ardesia</option>
              <option value="borgogna">Borgogna</option>
            </select>
            <p className="mt-1.5 text-[12px] leading-relaxed text-neutral-400">L’accento tinge selezione, anelli di focus e azioni primarie. «Sistema» segue l’aspetto di macOS (chiaro/scuro automatico).</p>
          </div>
        </section>

        <section>
          <h3 className="mb-2 font-serif text-[15px] font-semibold">Assistente locale Ollama <span className="text-xs font-normal text-neutral-400">(Tier 2, opzionale)</span></h3>
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" checked={!!settings?.ollamaEnabled} onChange={(e) => void updateSettings({ ollamaEnabled: e.target.checked })} className="h-4 w-4 accent-[#7C6AAE]" />
            Attiva l’arricchimento via Ollama durante la creazione delle schede
          </label>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <span className={labelCls}>Endpoint</span>
              <input value={settings?.ollamaEndpoint || ''} onChange={(e) => void updateSettings({ ollamaEndpoint: e.target.value })} placeholder="http://localhost:11434" className={inputCls + ' font-mono text-[13px]'} />
            </div>
            <div>
              <span className={labelCls}>Nome modello</span>
              <input value={settings?.ollamaModel || ''} onChange={(e) => void updateSettings({ ollamaModel: e.target.value })} placeholder="qwen2.5:7b-instruct" list="atlante-ollama-models" className={inputCls + ' font-mono text-[13px]'} />
              <datalist id="atlante-ollama-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
            </div>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <button type="button" onClick={() => void test()} disabled={pingBusy} className={btnGhost}>{pingBusy ? <Loader2 size={14} strokeWidth={1.5} className="animate-spin" /> : <RefreshCw size={14} strokeWidth={1.5} />} Prova connessione</button>
            <button type="button" onClick={() => void detectModels()} disabled={modelsBusy} className={btnGhost}>{modelsBusy ? <Loader2 size={14} strokeWidth={1.5} className="animate-spin" /> : <Sparkles size={14} strokeWidth={1.5} />} Rileva modelli installati</button>
            {ping && <span className="text-[12.5px] text-neutral-500">{ping}</span>}
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-neutral-400">Viene inviato solo il paragrafo intorno a un nome rilevato — mai l’intero libro. Se Ollama è offline, Atlante torna automaticamente al Tier 1 locale. Modelli rapidi consigliati per Mac con 16–24 GB: <span className="font-mono text-[11px]">qwen2.5:7b-instruct</span> (qualità) o <span className="font-mono text-[11px]">llama3.2:3b</span> (velocità); restano caricati 10 minuti per risposte quasi istantanee.</p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-neutral-400">Se il browser blocca le richieste, riavvia Ollama consentendo l’origine di questa pagina: <span className="font-mono text-[11px]">OLLAMA_ORIGINS="*" ollama serve</span> — su macOS anche <span className="font-mono text-[11px]">launchctl setenv OLLAMA_ORIGINS "*"</span> e poi riapri Ollama.</p>
        </section>

        <section>
          <h3 className="mb-2 font-serif text-[15px] font-semibold">Lista ignorati del mondo</h3>
          {settings && settings.ignoredNames.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {settings.ignoredNames.map((n) => (
                <span key={n} className="inline-flex items-center gap-1 rounded-full bg-black/[0.06] px-2.5 py-1 text-xs font-medium dark:bg-white/[0.08]">
                  {n}
                  <button type="button" onClick={() => void updateSettings({ ignoredNames: settings.ignoredNames.filter((x) => x !== n) })} className="opacity-60 transition hover:opacity-100"><X size={11} strokeWidth={1.5} /></button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-neutral-400">Nessun nome ignorato sempre. Usa “Ignora sempre” su un nome rilevato per aggiungerlo qui: non verrà più proposto in questo mondo.</p>
          )}
        </section>
      </div>
    </Modal>
  );
}

/* ---------------- Types manager ---------------- */
const COLOR_PRESETS = ['#7C6AAE', '#4E7A5A', '#B06A3B', '#A64949', '#3E7C8A', '#8A7A3E', '#6B6B6B', '#B05C8A', '#4A6FA5', '#5A8A72'];

export function TypesManagerModal({ onClose }: { onClose: () => void }) {
  const activeWorldId = useStore((s) => s.activeWorldId);
  const entityTypes = useStore((s) => s.entityTypes);
  const entities = useStore((s) => s.entities);
  const createType = useStore((s) => s.createType);
  const updateType = useStore((s) => s.updateType);
  const deleteType = useStore((s) => s.deleteType);
  const types = useMemo(() => entityTypes.filter((t) => t.worldId === activeWorldId).sort((a, b) => a.sortOrder - b.sortOrder), [entityTypes, activeWorldId]);

  const [newName, setNewName] = useState('');
  const [newIcon, setNewIcon] = useState('Sparkles');
  const [newColor, setNewColor] = useState('#7C6AAE');
  const [newFields, setNewFields] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; icon: string; color: string; fieldsText: string }>({ name: '', icon: 'Sparkles', color: '#7C6AAE', fieldsText: '' });

  const create = async () => {
    if (!newName.trim()) return;
    await createType({ name: newName.trim(), icon: newIcon, color: newColor, fields: newFields.split(',').map((s) => s.trim()).filter(Boolean) });
    setNewName(''); setNewFields('');
  };

  return (
    <Modal title="Tipi di entità" onClose={onClose} wide>
      <div className="space-y-5">
        <p className="text-[13px] leading-relaxed text-neutral-500">I tipi organizzano il Mondo e suggeriscono i campi dell’infobox. Puoi crearne di personalizzati, con icona, colore e campi predefiniti.</p>
        <div className="space-y-2">
          {types.map((t) => {
            const count = entities.filter((e) => e.typeId === t.id).length;
            const editing = editId === t.id;
            return (
              <div key={t.id} className="rounded-2xl border border-[#EAE6DF] bg-white p-3.5 dark:border-[#2C2B28] dark:bg-[#141413]">
                {!editing && (
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${t.color}1f`, color: t.color }}><TypeIcon name={t.icon} size={17} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{t.name} {!t.builtin && <span className="ml-1 rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:text-violet-300">personalizzato</span>}</p>
                      <p className="truncate text-xs text-neutral-400">{count} schede{t.fields.length ? ` · Campi: ${t.fields.join(', ')}` : ' · Nessun campo predefinito'}</p>
                    </div>
                    <button type="button" onClick={() => { setEditId(t.id); setDraft({ name: t.name, icon: t.icon, color: t.color, fieldsText: t.fields.join(', ') }); }} className={btnGhost + ' !px-2.5 !py-1.5 text-xs'}>Modifica</button>
                    {!t.builtin && (
                      <button type="button" onClick={() => { if (confirm(`Eliminare il tipo «${t.name}»? Le schede di questo tipo resteranno nel mondo ma senza tipo assegnato finché non ne scegli uno.`)) void deleteType(t.id); }} className="rounded-lg p-2 text-neutral-400 transition hover:bg-red-500/10 hover:text-red-500"><Trash2 size={15} strokeWidth={1.5} /></button>
                    )}
                  </div>
                )}
                {editing && (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div><span className={labelCls}>Nome del tipo</span><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={inputCls} /></div>
                      <div><span className={labelCls}>Campi infobox predefiniti (separati da virgola)</span><input value={draft.fieldsText} onChange={(e) => setDraft({ ...draft, fieldsText: e.target.value })} className={inputCls} placeholder="Ruolo, Fazione, Stato" /></div>
                    </div>
                    <div>
                      <span className={labelCls}>Icona</span>
                      <div className="flex flex-wrap gap-1">
                        {ICON_NAMES.map((n) => (
                          <button key={n} type="button" title={n} onClick={() => setDraft({ ...draft, icon: n })} className={`rounded-lg border p-1.5 transition ${draft.icon === n ? 'border-violet-400 bg-violet-500/10' : 'border-[#EAE6DF] hover:bg-black/[0.04] dark:border-[#2C2B28]'}`}><TypeIcon name={n} size={15} /></button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <span className={labelCls}>Colore</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {COLOR_PRESETS.map((c) => (
                          <button key={c} type="button" onClick={() => setDraft({ ...draft, color: c })} className={`h-6 w-6 rounded-full border-2 transition ${draft.color === c ? 'border-neutral-700 dark:border-white' : 'border-transparent'}`} style={{ backgroundColor: c }} />
                        ))}
                        <input type="color" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-[#EAE6DF] bg-transparent dark:border-[#2C2B28]" />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" className={btnPrimary} onClick={() => { void updateType(t.id, { name: draft.name.trim() || t.name, icon: draft.icon, color: draft.color, fields: draft.fieldsText.split(',').map((s) => s.trim()).filter(Boolean) }); setEditId(null); }}>Salva modifiche</button>
                      <button type="button" className={btnGhost} onClick={() => setEditId(null)}>Annulla</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl border border-dashed border-[#D8D2C4] p-4 dark:border-[#3A382F]">
          <h3 className="mb-3 flex items-center gap-1.5 font-serif text-[15px] font-semibold"><Plus size={15} strokeWidth={1.5} /> Crea un nuovo tipo</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><span className={labelCls}>Nome</span><input value={newName} onChange={(e) => setNewName(e.target.value)} className={inputCls} placeholder="Es. Creature, Divinità, Veicoli…" /></div>
            <div><span className={labelCls}>Campi predefiniti (virgola)</span><input value={newFields} onChange={(e) => setNewFields(e.target.value)} className={inputCls} placeholder="Es. Habitat, Dieta, Pericolosità" /></div>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-4">
            <div>
              <span className={labelCls}>Icona</span>
              <div className="flex max-w-[320px] flex-wrap gap-1">
                {ICON_NAMES.slice(0, 18).map((n) => (
                  <button key={n} type="button" onClick={() => setNewIcon(n)} className={`rounded-lg border p-1.5 transition ${newIcon === n ? 'border-violet-400 bg-violet-500/10' : 'border-[#EAE6DF] dark:border-[#2C2B28]'}`}><TypeIcon name={n} size={15} /></button>
                ))}
              </div>
            </div>
            <div>
              <span className={labelCls}>Colore</span>
              <div className="flex items-center gap-1.5">
                {COLOR_PRESETS.map((c) => (
                  <button key={c} type="button" onClick={() => setNewColor(c)} className={`h-6 w-6 rounded-full border-2 ${newColor === c ? 'border-neutral-700 dark:border-white' : 'border-transparent'}`} style={{ backgroundColor: c }} />
                ))}
              </div>
            </div>
          </div>
          <button type="button" disabled={!newName.trim()} onClick={() => void create()} className={btnPrimary + ' mt-4 disabled:opacity-40'}><Plus size={15} strokeWidth={1.5} /> Crea tipo</button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- Simple title modals ---------------- */
export function TitleModal({ title, label, initial, placeholder, confirmLabel, onSubmit, onClose, extra }: {
  title: string; label: string; initial?: string; placeholder?: string; confirmLabel: string;
  onSubmit: (v: string, extra?: string) => void; onClose: () => void; extra?: { label: string; initial?: string; placeholder?: string };
}) {
  const [v, setV] = useState(initial || '');
  const [ex, setEx] = useState(extra?.initial || '');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(v.trim(), ex.trim()); onClose(); }} className="space-y-3">
        <div><span className={labelCls}>{label}</span><input ref={ref} value={v} onChange={(e) => setV(e.target.value)} className={inputCls} placeholder={placeholder} /></div>
        {extra && <div><span className={labelCls}>{extra.label}</span><input value={ex} onChange={(e) => setEx(e.target.value)} className={inputCls} placeholder={extra.placeholder} /></div>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={btnGhost}>Annulla</button>
          <button type="submit" disabled={!v.trim()} className={btnPrimary + ' disabled:opacity-40'}>{confirmLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

export function NewEntityModal({ onClose, onCreate }: { onClose: () => void; onCreate: (title: string, typeId: string, status: Entity['status']) => void }) {
  const activeWorldId = useStore((s) => s.activeWorldId);
  const entityTypes = useStore((s) => s.entityTypes);
  const types = useMemo(() => entityTypes.filter((t) => t.worldId === activeWorldId).sort((a, b) => a.sortOrder - b.sortOrder), [entityTypes, activeWorldId]);
  const [title, setTitle] = useState('');
  const [typeId, setTypeId] = useState(types[0]?.id || '');
  const [status, setStatus] = useState<Entity['status']>('Bozza');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  useEffect(() => { if (!typeId && types[0]) setTypeId(types[0].id); }, [types, typeId]);
  return (
    <Modal title="Nuova scheda del Mondo" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (title.trim() && typeId) { onCreate(title.trim(), typeId, status); onClose(); } }} className="space-y-3">
        <div><span className={labelCls}>Titolo della scheda</span><input ref={ref} value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls + ' font-serif text-base font-semibold'} placeholder="Es. Torre delle Nebbie" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className={labelCls}>Tipo</span>
            <select value={typeId} onChange={(e) => setTypeId(e.target.value)} className={inputCls}>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div>
            <span className={labelCls}>Stato</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as Entity['status'])} className={inputCls}>
              {ENTITY_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={btnGhost}>Annulla</button>
          <button type="submit" disabled={!title.trim()} className={btnPrimary + ' disabled:opacity-40'}><Plus size={15} strokeWidth={1.5} /> Crea scheda</button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------------- Read whole story ---------------- */
export function ReadWholeModal({ story, chapters, onClose, onOpenChapter }: { story: Story; chapters: Chapter[]; onClose: () => void; onOpenChapter: (id: string) => void }) {
  const total = chapters.reduce((n, c) => n + wordCount(htmlToText(c.body)), 0);
  let lastPart = '';
  return (
    <Modal title={`Leggi storia intera — ${story.title}`} onClose={onClose} wide>
      <p className="-mt-1 mb-5 font-mono text-[11px] text-neutral-400">{chapters.length} capitoli · {total} parole in tutto</p>
      <div className="mx-auto max-w-[68ch] space-y-10">
        {chapters.map((c) => {
          const showPart = c.partTitle && c.partTitle !== lastPart;
          if (c.partTitle) lastPart = c.partTitle;
          return (
            <article key={c.id}>
              {showPart && <h3 className="mb-6 text-center font-mono text-[11px] uppercase tracking-[.25em] text-neutral-400">{c.partTitle}</h3>}
              <button type="button" onClick={() => onOpenChapter(c.id)} className="mb-3 block font-serif text-xl font-semibold hover:underline">{c.title}</button>
              {c.synopsis && <p className="mb-4 text-sm italic text-neutral-500">{c.synopsis}</p>}
              <div className="prose-atlante font-serif text-[1.05rem]" dangerouslySetInnerHTML={{ __html: c.body }} />
              <p className="mt-6 text-center text-sm text-neutral-400">* * *</p>
            </article>
          );
        })}
        {chapters.length === 0 && <p className="py-8 text-center text-sm text-neutral-400">Questa storia non ha ancora capitoli.</p>}
      </div>
    </Modal>
  );
}

/* ---------------- About & shortcuts ---------------- */
export function AboutModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Informazioni" onClose={onClose}>
      <div className="space-y-3 text-[13.5px] leading-relaxed text-neutral-600 dark:text-neutral-300">
        <p className="font-serif text-2xl font-semibold text-neutral-900 dark:text-white">Atlante<sup className="text-sm align-super">®</sup></p>
        <p>Un atlante personale per mondi immaginari e romanzi: enciclopedia delle schede (<strong>Mondo</strong>) e laboratorio di scrittura (<strong>Quill</strong>), con rilevamento intelligente delle entità mentre scrivi.</p>
        <p className="flex items-start gap-2"><Globe2 size={15} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[#7C6AAE]" /> Tutto resta in locale, nel tuo browser (IndexedDB <span className="font-mono text-xs">atlante-db</span>): nessun account, nessun limite, nessun costo. Esporta in ZIP Markdown per Obsidian o in JSON per i backup.</p>
        <p className="flex items-start gap-2"><Sparkles size={15} strokeWidth={1.5} className="mt-0.5 shrink-0 text-amber-500" /> Il rilevamento Tier 1 è interamente locale e istantaneo. L’eventuale Tier 2 usa solo il tuo Ollama su <span className="font-mono text-xs">localhost:11434</span>, se lo attivi nelle Impostazioni.</p>
        <button type="button" className={btnGhost} onClick={onClose}><Check size={14} strokeWidth={1.5} /> Chiudi</button>
      </div>
    </Modal>
  );
}

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const mac = isMac();
  const rows: Array<[string, string]> = [
    [mac ? '⌘K' : 'Ctrl + K', 'Ricerca rapida: schede, capitoli, azioni'],
    [mac ? '⌘⇧F' : 'Ctrl + Maiusc + F', 'Modalità concentrazione (Focus)'],
    [mac ? '⌘1 / ⌘2' : 'Ctrl + 1 / Ctrl + 2', 'Passa subito tra Mondo e Quill'],
    [mac ? '⌘\\' : 'Ctrl + \\', 'Mostra/nascondi il pannello sinistro'],
    [mac ? '⌘⌥\\' : 'Ctrl + Alt + \\', 'Mostra/nascondi il pannello destro (Entità rilevate)'],
    [mac ? '⌥N' : 'Alt + N', 'Vai alla prossima menzione non revisionata'],
    ['Esc', 'Esci dalla Focus o chiudi una finestra'],
    ['/', 'Comandi rapidi per blocchi nel testo'],
    ['@', 'Collega una scheda del Mondo nel testo'],
    ['Ctrl / Cmd + clic', 'Anteprima rapida di una scheda collegata, senza lasciare il capitolo'],
    ['Trascina', 'Riordina schede, capitoli, storie e righe dell’infobox'],
  ];
  return (
    <Modal title="Scorciatoie e gesti" onClose={onClose}>
      <div className="space-y-2.5">
        {rows.map(([k, d]) => (
          <div key={k} className="flex items-center justify-between gap-4 rounded-xl bg-black/[0.03] px-3.5 py-2.5 dark:bg-white/[0.04]">
            <span className="text-[13px] text-neutral-600 dark:text-neutral-300">{d}</span>
            <kbd className="shrink-0 rounded-md border border-[#EAE6DF] bg-white px-2 py-1 font-mono text-[11px] font-medium dark:border-[#2C2B28] dark:bg-[#141413]">{k}</kbd>
          </div>
        ))}
        <p className="flex items-center gap-2 pt-1 text-[12px] text-neutral-400"><Keyboard size={14} strokeWidth={1.5} /> Il salvataggio è automatico e debounced: lo stato «Salvato in locale» compare nella barra superiore.</p>
      </div>
    </Modal>
  );
}

/* ---------------- Command Palette (Ctrl/Cmd+K) ---------------- */
export type PaletteAction = 'new-entity' | 'new-chapter' | 'toggle-theme' | 'toggle-focus' | 'export-zip' | 'export-backup' | 'open-settings' | 'view-scheda' | 'view-indice' | 'view-albero';

export function CommandPalette({ onClose, onJumpEntity, onJumpChapter, onAction }: {
  onClose: () => void;
  onJumpEntity: (id: string) => void;
  onJumpChapter: (id: string) => void;
  onAction: (a: PaletteAction) => void;
}) {
  const activeWorldId = useStore((s) => s.activeWorldId);
  const entities = useStore((s) => s.entities);
  const chapters = useStore((s) => s.chapters);
  const stories = useStore((s) => s.stories);
  const entityTypes = useStore((s) => s.entityTypes);
  const [query, setQuery] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  interface Item { key: string; label: string; sub: string; kind: 'entity' | 'chapter' | 'action'; run: () => void; }
  const items = useMemo<Item[]>(() => {
    const wE = entities.filter((e) => e.worldId === activeWorldId);
    const wC = chapters.filter((c) => c.worldId === activeWorldId);
    const typeOf = (id: string) => entityTypes.find((x) => x.id === id)?.name || '';
    const storyOf = (id: string) => stories.find((s) => s.id === id)?.title || '';
    const list: Item[] = [];
    for (const e of wE) list.push({ key: 'e:' + e.id, label: e.title, sub: `Mondo · ${typeOf(e.typeId)}`, kind: 'entity', run: () => onJumpEntity(e.id) });
    for (const c of wC) list.push({ key: 'c:' + c.id, label: c.title, sub: `Quill · ${storyOf(c.storyId)}`, kind: 'chapter', run: () => onJumpChapter(c.id) });
    const acts: Array<[PaletteAction, string, string]> = [
      ['new-entity', 'Nuova scheda nel Mondo', 'Azione'],
      ['new-chapter', 'Nuovo capitolo', 'Azione'],
      ['view-indice', 'Vista Indice / Tabella', 'Azione'],
      ['view-albero', 'Vista Albero', 'Azione'],
      ['view-scheda', 'Vista Scheda', 'Azione'],
      ['toggle-focus', 'Modalità concentrazione', 'Ctrl/Cmd + Shift + F'],
      ['toggle-theme', 'Tema chiaro / scuro', 'Azione'],
      ['export-zip', 'Esporta mondo in ZIP (Markdown)', 'Azione'],
      ['export-backup', 'Esporta backup completo JSON', 'Azione'],
      ['open-settings', 'Impostazioni', 'Azione'],
    ];
    for (const [a, label, sub] of acts) list.push({ key: 'a:' + a, label, sub, kind: 'action', run: () => onAction(a) });
    return list;
  }, [entities, chapters, stories, entityTypes, activeWorldId, onJumpEntity, onJumpChapter, onAction]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => `${i.label} ${i.sub}`.toLowerCase().includes(q));
  }, [items, query]);
  useEffect(() => { setIdx(0); }, [query]);
  useEffect(() => { if (idx >= filtered.length) setIdx(Math.max(0, filtered.length - 1)); }, [filtered.length, idx]);

  const choose = (i: Item) => { i.run(); onClose(); };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 p-4" onMouseDown={onClose}>
      <div className="pop-in tk-pop mt-24 w-full max-w-xl overflow-hidden rounded-xl bg-[var(--sheet)]" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Ricerca rapida">
        <div className="flex items-center gap-2.5 border-b border-[#EAE6DF] px-4 py-3 dark:border-[#2C2B28]">
          <Search size={17} strokeWidth={1.5} className="shrink-0 text-neutral-400" />
          <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((v) => Math.min(filtered.length - 1, v + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((v) => Math.max(0, v - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); const it = filtered[idx]; if (it) choose(it); }
              else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            }}
            placeholder="Cerca schede, capitoli, azioni…" className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-neutral-400" />
          <kbd className="rounded-md border border-[#EAE6DF] bg-white px-1.5 py-0.5 font-mono text-[10px] text-neutral-400 dark:border-[#2C2B28] dark:bg-[#141413]">Esc</kbd>
        </div>
        <div className="max-h-[46vh] overflow-y-auto p-1.5">
          {filtered.length === 0 && <p className="px-3 py-6 text-center text-sm text-neutral-400">Nessun risultato per “{query}”.</p>}
          {filtered.slice(0, 40).map((it, i) => (
            <button key={it.key} type="button" onMouseEnter={() => setIdx(i)} onClick={() => choose(it)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition ${i === idx ? 'bg-neutral-800 text-white dark:bg-white dark:text-neutral-900' : 'text-neutral-700 dark:text-neutral-300'}`}>
              <span className={i === idx ? 'opacity-70' : 'text-neutral-400'}>{it.kind === 'chapter' ? <BookOpen size={14} strokeWidth={1.5} /> : it.kind === 'entity' ? <Globe2 size={14} strokeWidth={1.5} /> : <CornerDownLeft size={14} strokeWidth={1.5} />}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{it.label}</span>
              <span className={`shrink-0 text-[11px] ${i === idx ? 'opacity-70' : 'text-neutral-400'}`}>{it.sub}</span>
            </button>
          ))}
        </div>
        <p className="border-t border-[#EAE6DF] px-4 py-2 font-mono text-[10.5px] text-neutral-400 dark:border-[#2C2B28]">↑↓ per navigare · Invio per aprire</p>
      </div>
    </div>
  );
}
