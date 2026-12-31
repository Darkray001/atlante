import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sun, Moon, Eye, EyeOff, PanelLeft, PanelRight, Maximize2, Minimize2, Settings as SettingsIcon,
  ChevronDown, Check, Loader2, Plus, Pencil, Trash2, Info, Keyboard, Globe2, Feather, Image as ImageIcon,
  ArrowLeft, ArrowRight, BookOpen, FolderOpen, Sparkles, Search, Monitor, LayoutList, Table2, Network, Waypoints, X,
} from 'lucide-react';
import { useStore } from './store';
import { db } from './lib/db';
import type { Entity, Chapter, MondoView, SortMode, EntityStatus } from './lib/types';
import { ENTITY_STATUSES, CHAPTER_STATUSES } from './lib/types';
import Sidebar, { sortEntities, filterEntities, isStub, type ListFilters } from './components/Sidebar';
import GraphView from './components/GraphView';
import StoriesLibrary from './components/StoriesLibrary';
import Inspector, { type InspectorTab } from './components/Inspector';
import Editor, { type DecoName } from './components/Editor';
import {
  DetectionPopover, SettingsModal, TypesManagerModal, TitleModal, NewEntityModal,
  ReadWholeModal, AboutModal, ShortcutsModal, CommandPalette, type PaletteAction, type PopoverState,
} from './components/Modals';
import {
  guessTypeIdFor, scoreTypesFor, mentionCountFor, backlinksFor, entityNamesFor, type WorldDocText,
  type DetectionResult, type NewCandidate, type KnownMention,
} from './lib/detection';
import { htmlToText, wordCount, linkInHtml, formatDate } from './lib/utils';
import { exportWorldZip, buildBackup, downloadText, parseBackup } from './lib/export';
import { ollamaSuggest, type OllamaSuggestion } from './lib/ollama';
import { enrichCandidates } from './engine/ollamaClient';
import { detectAsync } from './lib/detectionClient';
import { isTauri, onMenuAction } from './lib/tauri';
import { isMac } from './lib/platform';
import { TypeIcon } from './lib/icons';
import { freshWorld } from './lib/seed';

const GRADIENTS = [
  'linear-gradient(120deg,#E9E2D5,#FAF9F6 55%,#DAD2BE)',
  'linear-gradient(120deg,#DCD4EE,#FAF9F6 55%,#C9BFD8)',
  'linear-gradient(120deg,#CFDFD3,#FAF9F6 55%,#A9C6B2)',
  'linear-gradient(120deg,#F0DDC0,#FAF9F6 55%,#E3BE8F)',
  'linear-gradient(120deg,#CBDCE6,#FAF9F6 55%,#9FBCCD)',
];
const STATUS_COLORS: Record<EntityStatus, string> = {
  'Bozza': '#9A958A', 'In corso': '#D9A441', 'Canonico': '#4E7A5A', 'Da rivedere': '#A64949',
};
const CHAPTER_STATUS_COLORS: Record<Chapter['status'], string> = {
  'Scaletta': '#9A958A', 'Prima stesura': '#D9A441', 'Revisione': '#7C6AAE', 'Definitivo': '#4E7A5A',
};

type TitleModalState =
  | { kind: 'world-new' }
  | { kind: 'world-rename' }
  | { kind: 'story-new' }
  | { kind: 'story-edit'; storyId: string; initial: string }
  | { kind: 'chapter-new'; storyId: string; partInitial: string }
  | null;

const initialFilters: ListFilters = { typeId: '', status: '', tag: '', parentId: '', stubOnly: false, query: '' };

function ancestorsOf(e: Entity, all: Entity[]): Entity[] {
  const chain: Entity[] = [];
  let cur = e.parentId ? all.find((x) => x.id === e.parentId) : undefined;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) { seen.add(cur.id); chain.unshift(cur); cur = cur.parentId ? all.find((x) => x.id === cur!.parentId) : undefined; }
  return chain;
}

function readPanelPx(key: string, fallback: number, min: number, max: number): number {
  try {
    const v = parseInt(localStorage.getItem(key) || '', 10);
    return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  } catch { return fallback; }
}

export default function App() {
  const loaded = useStore((s) => s.loaded);
  const worlds = useStore((s) => s.worlds);
  const activeWorldId = useStore((s) => s.activeWorldId);
  const entityTypesAll = useStore((s) => s.entityTypes);
  const entitiesAll = useStore((s) => s.entities);
  const storiesAll = useStore((s) => s.stories);
  const chaptersAll = useStore((s) => s.chapters);
  const theme = useStore((s) => s.theme);
  const saveStatus = useStore((s) => s.saveStatus);
  const linkedDirName = useStore((s) => s.linkedDirName);
  const load = useStore((s) => s.load);

  const [mode, setMode] = useState<'mondo' | 'quill'>('mondo');
  const [mondoView, setMondoView] = useState<MondoView>('scheda');
  const [sortMode, setSortMode] = useState<SortMode>('manuale');
  const [filters, setFilters] = useState<ListFilters>(initialFilters);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [focusPanel, setFocusPanel] = useState(false);
  const [showDetections, setShowDetections] = useState(true);
  const [peekId, setPeekId] = useState<string | null>(null);
  const [detection, setDetection] = useState<DetectionResult | null>(null);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [newEntityType, setNewEntityType] = useState<string | null>(null);
  const [titleModal, setTitleModal] = useState<TitleModalState>(null);
  const [readWholeStoryId, setReadWholeStoryId] = useState<string | null>(null);
  const [worldMenuOpen, setWorldMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [coverPickerFor, setCoverPickerFor] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sensitivity, setSensitivity] = useState<'essenziale' | 'bilanciato' | 'sensibile'>('bilanciato');
  const [ollamaOverrides, setOllamaOverrides] = useState<Map<string, { typeId?: string; summary?: string; aliases?: string[] }>>(new Map());
  const [spellcheck, setSpellcheck] = useState<boolean>(() => { try { return localStorage.getItem('atlante-spellcheck') !== '0'; } catch { return true; } });
  const [accent, setAccent] = useState<string>(() => { try { return localStorage.getItem('atlante-accent') || 'ambra'; } catch { return 'ambra'; } });
  const [systemDark, setSystemDark] = useState<boolean>(() => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const [crumbDim, setCrumbDim] = useState(false);
  const [canvasAlias, setCanvasAlias] = useState('');
  const [quillView, setQuillView] = useState<'capitolo' | 'biblioteca'>(() => { try { return localStorage.getItem('atlante-quill-view') === 'biblioteca' ? 'biblioteca' : 'capitolo'; } catch { return 'capitolo'; } });
  useEffect(() => { try { localStorage.setItem('atlante-quill-view', quillView); } catch { /* noop */ } }, [quillView]);
  const [leftPx, setLeftPx] = useState<number>(() => readPanelPx('atlante-left-w', 288, 232, 320));
  const [rightPx, setRightPx] = useState<number>(() => readPanelPx('atlante-right-w', 316, 276, 340));
  const [fontMode, setFontMode] = useState<'editoriale' | 'sistema' | 'macchina'>(() => { const v = localStorage.getItem('atlante-font-mode'); return v === 'sistema' || v === 'macchina' ? v : 'editoriale'; });
  const [fontSize, setFontSize] = useState<'piccolo' | 'medio' | 'grande'>(() => { const v = localStorage.getItem('atlante-font-size'); return v === 'piccolo' || v === 'grande' ? v : 'medio'; });
  const [measure, setMeasure] = useState<'stretta' | 'bilanciata' | 'ampia'>(() => { const v = localStorage.getItem('atlante-font-measure'); return v === 'stretta' || v === 'ampia' ? v : 'bilanciata'; });
  const FONT_MEASURES = { stretta: 62, bilanciata: 70, ampia: 80 } as const;
  const handleFontPrefs = useCallback((patch: Partial<{ fontMode: 'editoriale' | 'sistema' | 'macchina'; fontSize: 'piccolo' | 'medio' | 'grande'; measure: 'stretta' | 'bilanciata' | 'ampia' }>) => {
    if (patch.fontMode) { setFontMode(patch.fontMode); try { localStorage.setItem('atlante-font-mode', patch.fontMode); } catch { /* noop */ } }
    if (patch.fontSize) { setFontSize(patch.fontSize); try { localStorage.setItem('atlante-font-size', patch.fontSize); } catch { /* noop */ } }
    if (patch.measure) { setMeasure(patch.measure); try { localStorage.setItem('atlante-font-measure', patch.measure); } catch { /* noop */ } }
  }, []);
  const startPanelDrag = (side: 'left' | 'right') => (down: React.PointerEvent) => {
    down.preventDefault();
    const startX = down.clientX;
    const startW = side === 'left' ? leftPx : rightPx;
    let latest = startW;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      latest = side === 'left' ? Math.min(320, Math.max(232, startW + dx)) : Math.min(340, Math.max(276, startW - dx));
      if (side === 'left') setLeftPx(latest); else setRightPx(latest);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      try { localStorage.setItem(side === 'left' ? 'atlante-left-w' : 'atlante-right-w', String(latest)); } catch { /* noop */ }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const toggleSpellcheck = useCallback(() => {
    setSpellcheck((v) => { const next = !v; try { localStorage.setItem('atlante-spellcheck', next ? '1' : '0'); } catch { /* storage non disponibile */ } return next; });
  }, []);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('dettagli');
  const cursorByDoc = useRef<Map<string, number>>(new Map());
  const displayRef = useRef<DetectionResult | null>(null);
  const docKeyRef = useRef<string>('');
  const triageIdx = useRef<number>(-1);

  const dirHandleRef = useRef<{ name: string; handle: FileSystemDirectoryHandle } | null>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mirrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { if (coverPickerFor) coverInputRef.current?.click(); }, [coverPickerFor]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  }, []);

  useEffect(() => { setInspectorTab(mode === 'quill' ? 'rilevate' : 'dettagli'); }, [mode]);

  useEffect(() => { void load(); }, [load]);
  // Alt+N — triage tastiera: salta alla prossima menzione non revisionata nel documento attivo.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!e.altKey || e.key.toLowerCase() !== 'n') return;
      const target = e.target as HTMLElement | null;
      if (!target?.closest?.('.ProseMirror')) return;
      const det = displayRef.current;
      if (!det || (!det.fresh.length && !det.known.length)) return;
      e.preventDefault();
      const cursor = cursorByDoc.current.get(docKeyRef.current) ?? 0;
      type Item = { at: number; run: () => void };
      const items: Item[] = [
        ...det.fresh.map((c) => ({ at: c.firstIndex, run: () => setPopover({ kind: 'new', name: c.name, candidate: c }) })),
        ...det.known.map((m) => ({
          at: m.firstIndex,
          run: () => {
            const en = useStore.getState().entities.find((x) => x.id === m.entityId);
            if (en) setPopover({ kind: 'known', name: m.name, mention: m, entity: en });
          },
        })),
      ].sort((a, b) => a.at - b.at);
      const next = items.find((i) => i.at > cursor) || items[0];
      triageIdx.current = items.indexOf(next);
      next.run();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const effectiveTheme = theme === 'sistema' ? (systemDark ? 'dark' : 'light') : theme;
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const h = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener?.('change', h);
    return () => mq.removeEventListener?.('change', h);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', effectiveTheme === 'dark');
    document.title = 'Atlante® — Mondo e scrittura';
  }, [effectiveTheme]);
  useEffect(() => { document.documentElement.dataset.accent = accent; }, [accent]);
  useEffect(() => {
    const h = (e: Event) => setAccent((e as CustomEvent<string>).detail || 'ambra');
    window.addEventListener('atlante-accent-change', h);
    return () => window.removeEventListener('atlante-accent-change', h);
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement | null;
      const inField = !!target?.closest?.('input, textarea, select');
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault(); setPaletteOpen((o) => !o);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault(); setFocusMode((f) => !f);
      } else if (mod && e.altKey && e.code === 'Backslash') {
        e.preventDefault(); setRightOpen((o) => !o);
      } else if (mod && e.code === 'Backslash') {
        e.preventDefault(); setLeftOpen((o) => !o);
      } else if (mod && !e.altKey && !inField && e.code === 'Digit1') {
        e.preventDefault(); setMode('mondo'); setMondoView('scheda');
      } else if (mod && !e.altKey && !inField && e.code === 'Digit2') {
        e.preventDefault(); setMode('quill');
      } else if (e.key === 'Escape') setFocusMode(false);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const world = worlds.find((w) => w.id === activeWorldId) || worlds[0] || null;
  const worldEntities = useMemo(() => entitiesAll.filter((e) => e.worldId === (world?.id || '')), [entitiesAll, world?.id]);
  const worldTypes = useMemo(() => entityTypesAll.filter((t) => t.worldId === (world?.id || '')).sort((a, b) => a.sortOrder - b.sortOrder), [entityTypesAll, world?.id]);
  const worldStories = useMemo(() => storiesAll.filter((s) => s.worldId === (world?.id || '')).sort((a, b) => a.sortOrder - b.sortOrder), [storiesAll, world?.id]);
  const worldChapters = useMemo(() => chaptersAll.filter((c) => c.worldId === (world?.id || '')), [chaptersAll, world?.id]);
  const settings = useStore((s) => s.settings[activeWorldId || '']);
  const typeOf = useCallback((id: string) => worldTypes.find((t) => t.id === id), [worldTypes]);

  const mentionCounts = useMemo(() => {
    const bodies = worldChapters.map((c) => c.body);
    const map = new Map<string, number>();
    for (const e of worldEntities) map.set(e.id, mentionCountFor(e, worldEntities, bodies));
    return map;
  }, [worldEntities, worldChapters]);

  const activeEntity = worldEntities.find((e) => e.id === selectedEntityId) || null;
  const activeChapter = worldChapters.find((c) => c.id === selectedChapterId) || null;
  const peekEntity = worldEntities.find((e) => e.id === peekId) || null;


  const pickDefaultEntity = useCallback((list: Entity[]): Entity | undefined => {
    const sorted = sortEntities(list, 'manuale', mentionCounts);
    const personaType = worldTypes.find((x) => x.name.toLowerCase().includes('personagg'));
    return (personaType ? sorted.find((e) => e.typeId === personaType.id) : undefined) || sorted[0];
  }, [mentionCounts, worldTypes]);

  // Initial / world-change selection
  useEffect(() => {
    if (!loaded || !world) return;
    setPeekId(null); setPopover(null); setDetection(null);
    if (!worldEntities.some((e) => e.id === selectedEntityId)) {
      setSelectedEntityId(pickDefaultEntity(worldEntities)?.id || null);
    }
    if (!worldChapters.some((c) => c.id === selectedChapterId)) {
      const first = [...worldChapters].sort((a, b) => a.sortOrder - b.sortOrder)[0];
      setSelectedChapterId(first?.id || null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, activeWorldId]);

  // Keep selections valid after deletions
  useEffect(() => {
    if (!loaded) return;
    if (selectedEntityId && !worldEntities.some((e) => e.id === selectedEntityId)) {
      setSelectedEntityId(pickDefaultEntity(worldEntities)?.id || null);
    }
    if (selectedChapterId && !worldChapters.some((c) => c.id === selectedChapterId)) {
      setSelectedChapterId([...worldChapters].sort((a, b) => a.sortOrder - b.sortOrder)[0]?.id || null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldEntities, worldChapters, loaded]);

  const currentDoc = mode === 'mondo' ? activeEntity : activeChapter;
  const currentBody = currentDoc?.body || '';
  const currentText = useMemo(() => htmlToText(currentBody), [currentBody]);
  const currentDocKey = currentDoc ? `${mode}:${currentDoc.id}` : '';

  // Il breadcrumb centrale si attenua durante la scrittura e torna pieno al passaggio del mouse.
  useEffect(() => {
    setCrumbDim(true);
    const fadeTimer = setTimeout(() => setCrumbDim(false), 2400);
    return () => clearTimeout(fadeTimer);
  }, [currentBody]);

  const ignoredKey = `${(currentDoc?.ignoredNames || []).join('|')}#${(settings?.ignoredNames || []).join('|')}`;
  const entitiesKey = worldEntities.map((e) => `${e.id}:${e.title}:${e.aliases.join(',')}`).join(';');
  const typesKey = worldTypes.map((x) => x.id).join(',');

  // Indice cross-documento leggero: testi piani di tutte le schede/capitoli del mondo,
  // con cache per (id, updatedAt) così il rilevamento resta veloce a ogni battitura.
  const plainCache = useRef<Map<string, { u: number; t: string }>>(new Map());
  const worldDocs = useMemo<WorldDocText[]>(() => {
    const get = (kind: 'scheda' | 'capitolo', id: string, body: string, updatedAt: number) => {
      const k = `${kind}:${id}`;
      const hit = plainCache.current.get(k);
      if (hit && hit.u === updatedAt) return hit.t;
      const text = htmlToText(body);
      plainCache.current.set(k, { u: updatedAt, t: text });
      return text;
    };
    return [
      ...worldEntities.map((e) => ({ kind: 'scheda' as const, id: e.id, text: get('scheda', e.id, e.body, e.updatedAt) })),
      ...worldChapters.map((c) => ({ kind: 'capitolo' as const, id: c.id, text: get('capitolo', c.id, c.body, c.updatedAt) })),
    ];
  }, [worldEntities, worldChapters]);

  // Tier 1 detection, debounced 450ms. Recomputes also when the ignored lists or the
  // entity name registry change (e.g. "Ignora qui" / creating a card while not typing).
  useEffect(() => {
    if (!currentDoc) { setDetection(null); return; }
    const docIgnored = [...(currentDoc.ignoredNames || []), ...((settings?.ignoredNames || []))];
    const html = currentBody;
    const id = currentDoc.id;
    let cancelled = false;
    const t = setTimeout(() => {
      const docsFor = worldDocs.filter((d) => d.id !== id);
      // Solo id/titolo/alias viaggiano verso il Worker (niente corpi HTML): clone leggero.
      const lite = worldEntities.map((e) => ({ id: e.id, title: e.title, aliases: e.aliases })) as unknown as Entity[];
      void detectAsync(html, lite, docIgnored, worldTypes, docsFor)
        .then((res) => { if (!cancelled) setDetection(res); })
        .catch(() => { if (!cancelled) setDetection(null); });
    }, 450);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDocKey, currentBody, ignoredKey, entitiesKey, typesKey, worldDocs]);

  const SENS_THRESHOLDS = { essenziale: 65, bilanciato: 45, sensibile: 25 } as const;
  const displayDetection = useMemo<DetectionResult | null>(() => {
    if (!detection) return null;
    const th = SENS_THRESHOLDS[sensitivity];
    const fresh = detection.fresh
      .filter((c) => c.confidence >= th)
      .map((c) => {
        const ov = ollamaOverrides.get(c.name.toLowerCase());
        if (!ov) return c;
        return {
          ...c,
          guessedTypeId: ov.typeId || c.guessedTypeId,
          typeScores: ov.typeId ? [{ typeId: ov.typeId, score: 100 }, ...c.typeScores.filter((s) => s.typeId !== ov.typeId)] : c.typeScores,
          ollamaSummary: ov.summary || c.ollamaSummary,
        };
      });
    return { ...detection, fresh };
  }, [detection, sensitivity, ollamaOverrides]);

  displayRef.current = displayDetection;
  docKeyRef.current = currentDocKey;

  const decoNames = useMemo<DecoName[]>(() => {
    if (!currentText) return [];
    const lower = currentText.toLowerCase();
    const out: DecoName[] = [];
    const seen = new Set<string>();
    for (const e of worldEntities) {
      for (const n of entityNamesFor(e)) {
        const key = n.toLowerCase();
        if (n.length >= 2 && lower.includes(key) && !seen.has(key)) { seen.add(key); out.push({ name: n, entityId: e.id, kind: 'known' }); }
      }
    }
    if (displayDetection) {
      for (const c of displayDetection.fresh) {
        const key = c.name.toLowerCase();
        if (!seen.has(key)) { seen.add(key); out.push({ name: c.name, entityId: null, kind: 'new' }); }
      }
    }
    return out;
  }, [currentText, worldEntities, displayDetection]);

  /* ---------- doc updates ---------- */
  const updateCurrentDocBody = useCallback((html: string, bodyOverride?: string) => {
    const finalHtml = bodyOverride ?? html;
    if (mode === 'mondo' && activeEntity) useStore.getState().updateEntity(activeEntity.id, { body: finalHtml }, { debounce: true });
    else if (mode === 'quill' && activeChapter) useStore.getState().updateChapter(activeChapter.id, { body: finalHtml }, { debounce: true });
  }, [mode, activeEntity, activeChapter]);

  const applyLinkedHtml = useCallback((html: string) => {
    if (mode === 'mondo' && activeEntity) useStore.getState().updateEntity(activeEntity.id, { body: html });
    else if (mode === 'quill' && activeChapter) useStore.getState().updateChapter(activeChapter.id, { body: html });
  }, [mode, activeEntity, activeChapter]);

  const linkNamesInCurrentDoc = useCallback((entityId: string, names: string[]) => {
    const stNow = useStore.getState();
    let html = (mode === 'mondo'
      ? stNow.entities.find((e) => e.id === activeEntity?.id)?.body
      : stNow.chapters.find((c) => c.id === activeChapter?.id)?.body) ?? currentBody;
    const sorted = [...names].sort((a, b) => b.length - a.length);
    for (const n of sorted) html = linkInHtml(html, n, entityId);
    if (html !== ((mode === 'mondo' ? stNow.entities.find((e) => e.id === activeEntity?.id)?.body : stNow.chapters.find((c) => c.id === activeChapter?.id)?.body) ?? currentBody)) applyLinkedHtml(html);
    return html;
  }, [currentBody, applyLinkedHtml]);

  /* ---------- selection helpers ---------- */
  const selectEntity = (id: string) => {
    if (id.endsWith(':peek')) {
      const real = id.slice(0, -':peek'.length);
      setPeekId(real);
      if (!rightOpen) setRightOpen(true);
      return;
    }
    setSelectedEntityId(id);
    setMode('mondo'); setMondoView('scheda');
    setPeekId(null);
  };
  const selectChapter = (id: string) => {
    setSelectedChapterId(id);
    setMode('quill');
    setQuillView('capitolo');
  };

  /* ---------- detection actions ---------- */
  const openCandidate = (c: NewCandidate) => setPopover({ kind: 'new', name: c.name, candidate: c });
  const openMention = (m: KnownMention) => {
    const en = worldEntities.find((e) => e.id === m.entityId);
    if (!en) return;
    if (detection?.linked.some((x) => x.entityId === m.entityId)) { setPeekId(en.id); if (!rightOpen) setRightOpen(true); return; }
    setPopover({ kind: 'known', name: m.name, mention: m, entity: en });
  };

  const handleDecoClick = (name: string, entityId: string | null) => {
    if (entityId) {
      const en = worldEntities.find((e) => e.id === entityId);
      const m = detection?.known.find((x) => x.entityId === entityId) || detection?.linked.find((x) => x.entityId === entityId);
      if (m && detection?.known.some((x) => x.entityId === entityId)) setPopover({ kind: 'known', name: m.name, mention: m, entity: en });
      else if (en) { setPeekId(en.id); if (!rightOpen) setRightOpen(true); }
      return;
    }
    const cand = displayDetection?.fresh.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (cand) { openCandidate(cand); return; }
    const idx = currentText.toLowerCase().indexOf(name.toLowerCase());
    const guessed = idx >= 0 ? guessTypeIdFor(name, currentText, idx, worldTypes) : null;
    setPopover({
      kind: 'new', name,
      candidate: {
        name, count: 1, guessedTypeId: guessed,
        typeScores: idx >= 0 ? scoreTypesFor(name, currentText, [idx], worldTypes).scores.slice(0, 3) : (guessed ? [{ typeId: guessed, score: 40 }] : []),
        confidence: 50, reason: 'Nome proprio rilevato', worldDocs: 0, chapterDocs: 0,
        snippet: idx >= 0 ? currentText.slice(Math.max(0, idx - 60), idx + name.length + 60) : '', firstIndex: idx,
      },
    });
  };

  const createFromCandidate = async (rawName: string, typeId: string, summaryIn: string, aliasesIn: string[], candidate?: NewCandidate) => {
    const type = worldTypes.find((t) => t.id === typeId);
    const snippet = candidate?.snippet || '';
    const summary = summaryIn || candidate?.ollamaSummary || '';
    const aliases = Array.from(new Set([...aliasesIn, ...(candidate?.suggestedAlias ? [candidate.suggestedAlias] : [])].filter((a) => a && a.toLowerCase() !== rawName.toLowerCase())));
    // Co-occorrenza: se il contesto evidente è un Luogo (capitolo o scheda corrente),
    // pre-compila il campo infobox ref "Luogo attuale"/"Sede" come suggerimento modificabile.
    let coRow: Entity['infobox'][number] | null = null;
    const luogoField = (type?.fields || []).find((f) => /luogo/i.test(f));
    let ctxEntity: Entity | undefined;
    if (mode === 'quill' && activeChapter?.locationEntityId) ctxEntity = worldEntities.find((e) => e.id === activeChapter.locationEntityId);
    else if (mode === 'mondo' && activeEntity && (typeOf(activeEntity.typeId)?.name || '').toLowerCase().includes('luog')) ctxEntity = activeEntity;
    if (ctxEntity && luogoField && typeId !== ctxEntity.typeId) {
      coRow = { id: Math.random().toString(36).slice(2), key: luogoField, value: ctxEntity.title, entityId: ctxEntity.id };
    }
    const bodyParts: string[] = [];
    if (summary) bodyParts.push(`<p>${escapeHtml(summary)}</p>`);
    if (snippet) bodyParts.push(`<p><em>Contesto rilevato:</em> “${escapeHtml(snippet)}”</p>`);
    bodyParts.push('<p></p>');
    const st = useStore.getState();
    const created = await st.createEntity({
      title: rawName, typeId, aliases: aliases.filter((a) => a.toLowerCase() !== rawName.toLowerCase()),
      body: bodyParts.join(''),
      infobox: [
        ...(summary && (!coRow || (type?.fields[0] || 'Riassunto') !== coRow.key) ? [{ id: Math.random().toString(36).slice(2), key: type?.fields[0] || 'Riassunto', value: summary, entityId: null }] : []),
        ...(coRow ? [coRow] : []),
      ],
      status: 'Bozza', tags: ['rilevata'],
    });
    const namesToLink = [rawName, ...aliases];
    linkNamesInCurrentDoc(created.id, namesToLink);
    showToast(`Scheda «${rawName}» creata nel Mondo e collegata in questa pagina.`);
    // Tier 2 background refinement (never blocks writing)
    const s = settings;
    if (s?.ollamaEnabled && snippet) {
      const sug = await ollamaSuggest(s.ollamaEndpoint, s.ollamaModel, snippet, rawName).catch(() => null);
      if (sug) {
        const t2 = worldTypes.find((x) => x.name.toLowerCase() === sug.suggestedType.toLowerCase());
        const cur = useStore.getState().entities.find((e) => e.id === created.id);
        if (cur) {
          const extraAliases = Array.from(new Set([...(cur.aliases || []), ...sug.aliases].filter((a) => a.toLowerCase() !== cur.title.toLowerCase())));
          useStore.getState().updateEntity(created.id, {
            typeId: t2?.id || cur.typeId, aliases: extraAliases,
            infobox: sug.summary && !cur.infobox.length ? [{ id: Math.random().toString(36).slice(2), key: t2?.fields[0] || 'Riassunto', value: sug.summary, entityId: null }] : cur.infobox,
          });
          showToast(`Ollama ha affinato «${rawName}»: tipo e alias aggiornati.`);
        }
      }
    }
    return created;
  };

  const handleCreateFromPopover = (name: string, typeId: string, summary: string, aliases: string[]) => {
    void createFromCandidate(name, typeId, summary, aliases, popover?.candidate);
  };

  const handleBulkCreate = (cs: NewCandidate[]) => {
    void (async () => {
      const stNow = useStore.getState();
      let html = (mode === 'mondo' ? stNow.entities.find((e) => e.id === activeEntity?.id)?.body : stNow.chapters.find((c) => c.id === activeChapter?.id)?.body) ?? currentBody;
      for (const c of cs) {
        if (!c.guessedTypeId) continue;
        const created = await createFromCandidate(c.name, c.guessedTypeId, '', c.suggestedAlias ? [c.suggestedAlias] : [], c);
        // createFromCandidate links using stale currentBody each time; re-link sequentially
        html = linkInHtml(html, c.name, created.id);
      }
      applyLinkedHtml(html);
      showToast(`${cs.length} schede create e collegate.`);
    })();
  };

  const handleMergeAlias = (entityId: string, name: string) => {
    const en = worldEntities.find((e) => e.id === entityId);
    if (!en) return;
    const st = useStore.getState();
    if (name.toLowerCase() !== en.title.toLowerCase() && !en.aliases.some((a) => a.toLowerCase() === name.toLowerCase())) {
      st.updateEntity(entityId, { aliases: [...en.aliases, name] });
    }
    linkNamesInCurrentDoc(entityId, [name, en.title, ...en.aliases]);
    showToast(`«${name}» aggiunto come alias di «${en.title}».`);
  };

  const handleLinkAllKnown = (m: KnownMention) => {
    const en = worldEntities.find((e) => e.id === m.entityId);
    if (!en) return;
    linkNamesInCurrentDoc(en.id, entityNamesFor(en));
    showToast(`Tutte le occorrenze di «${en.title}» sono collegate in questa pagina.`);
  };

  const handleIgnoreHere = (name: string) => {
    const st = useStore.getState();
    if (mode === 'mondo' && activeEntity) {
      if (!activeEntity.ignoredNames.some((n) => n.toLowerCase() === name.toLowerCase()))
        st.updateEntity(activeEntity.id, { ignoredNames: [...activeEntity.ignoredNames, name] });
    } else if (mode === 'quill' && activeChapter) {
      if (!activeChapter.ignoredNames.some((n) => n.toLowerCase() === name.toLowerCase()))
        st.updateChapter(activeChapter.id, { ignoredNames: [...activeChapter.ignoredNames, name] });
    }
    showToast(`«${name}» ignorato in questo documento.`);
  };

  const handleIgnoreWorld = (name: string) => {
    void useStore.getState().addIgnoredGlobal(name);
    showToast(`«${name}» aggiunto alla Lista ignorati del mondo: non verrà più proposto.`);
  };

  const handleEnhanceOllama = async (name: string, paragraph: string): Promise<OllamaSuggestion | null> => {
    const s = settings;
    if (!s?.ollamaEnabled) return null;
    return ollamaSuggest(s.ollamaEndpoint, s.ollamaModel, paragraph, name);
  };

  /* ---------- export / import / folder ---------- */
  const backupPayload = useCallback(() => {
    const st = useStore.getState();
    return {
      app: 'atlante', version: 1, exportedAt: new Date().toISOString(),
      worlds: st.worlds, entityTypes: st.entityTypes, entities: st.entities,
      stories: st.stories, chapters: st.chapters, settings: Object.values(st.settings),
    };
  }, []);

  const handleExportZip = () => { if (world) void exportWorldZip(world, worldTypes, worldEntities, worldStories, worldChapters).then(() => showToast(`ZIP esportato: atlante-${world.slug}.zip`)); };
  const handleExportBackup = () => { downloadText(buildBackup(backupPayload()), 'atlante-backup.json'); showToast('Backup completo salvato: atlante-backup.json'); };

  const handleImportFile = (f: File) => {
    void (async () => {
      try {
        const payload = parseBackup(await f.text());
        if (!confirm('Importare questo backup sostituirà TUTTI i mondi e le schede attuali in questo browser. Continuare?')) return;
        await useStore.getState().importAll(payload);
        setSelectedEntityId(null); setSelectedChapterId(null);
        if (!payload.worlds.length) await useStore.getState().createWorld('Il mio Mondo');
        showToast('Backup importato correttamente.');
      } catch (err) {
        showToast(`Importazione non riuscita: ${err instanceof Error ? err.message : 'file non valido'}`);
      }
    })();
  };

  const folderSupported = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  const handleLinkFolder = () => {
    void (async () => {
      try {
        const handle = await (window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker();
        dirHandleRef.current = { name: handle.name, handle };
        useStore.getState().setLinkedDirName(handle.name);
        showToast(`Cartella «${handle.name}» collegata: le modifiche la aggiorneranno in automatico.`);
      } catch { /* user cancelled */ }
    })();
  };

  const writeBackupToFolder = useCallback(async (): Promise<boolean> => {
    const entry = dirHandleRef.current;
    if (!entry) return false;
    try {
      const fileHandle = await entry.handle.getFileHandle('atlante-backup.json', { create: true });
      const writable = await (fileHandle as unknown as { createWritable: () => Promise<{ write: (d: string) => Promise<void>; close: () => Promise<void> }> }).createWritable();
      await writable.write(buildBackup(backupPayload()));
      await writable.close();
      return true;
    } catch { return false; }
  }, [backupPayload]);

  const handleWriteToFolder = () => { void writeBackupToFolder().then((ok) => showToast(ok ? 'Backup scritto nella cartella collegata.' : 'Impossibile scrivere nella cartella: controlla i permessi.')); };

  // Automatic mirror to linked folder (debounced, best-effort)
  const firstMirror = useRef(true);
  useEffect(() => {
    if (!loaded || !dirHandleRef.current) return;
    if (firstMirror.current) { firstMirror.current = false; return; }
    if (mirrorTimer.current) clearTimeout(mirrorTimer.current);
    mirrorTimer.current = setTimeout(() => { void writeBackupToFolder(); }, 2500);
    return () => { if (mirrorTimer.current) clearTimeout(mirrorTimer.current); };
  }, [entitiesAll, chaptersAll, loaded, writeBackupToFolder]);

  const handleBatchOllama = () => {
    const s = settings;
    const det = displayRef.current;
    if (!s?.ollamaEnabled || !det?.fresh.length) return;
    const targets = det.fresh.slice(0, 10);
    void enrichCandidates(targets.map((c) => ({ name: c.name, snippets: [c.snippet] })), s.ollamaEndpoint, s.ollamaModel)
      .then((map) => {
        const next = new Map(ollamaOverrides);
        let applied = 0;
        for (const [name, sug] of map.entries()) {
          if (!sug) continue;
          const t2 = worldTypes.find((x) => x.name.toLowerCase() === sug.suggestedType.toLowerCase());
          next.set(name.toLowerCase(), { typeId: t2?.id, summary: sug.summary || undefined, aliases: sug.aliases.length ? sug.aliases : undefined });
          applied++;
        }
        setOllamaOverrides(next);
        showToast(applied ? `Ollama ha arricchito ${applied} suggerimenti (tipo e riassunto aggiornati).` : 'Ollama non raggiungibile: restano i suggerimenti locali.');
      })
      .catch(() => showToast('Ollama non raggiungibile: restano i suggerimenti locali.'));
  };

  const cycleTheme = useCallback(() => {
    const st = useStore.getState();
    const order: Array<'sistema' | 'light' | 'dark'> = ['sistema', 'light', 'dark'];
    st.setTheme(order[(order.indexOf(st.theme) + 1) % order.length]);
  }, []);

  // Menu nativo macOS (solo wrapper Tauri; nel browser è un no-op totale).
  const menuActionRef = useRef<(id: string) => void>(() => {});
  menuActionRef.current = (id: string) => {
    switch (id) {
      case 'info': setAboutOpen(true); break;
      case 'nuova-scheda': handlePaletteAction('new-entity'); break;
      case 'nuovo-capitolo': handlePaletteAction('new-chapter'); break;
      case 'esporta-zip': handleExportZip(); break;
      case 'backup-json': handleExportBackup(); break;
      case 'focus': setFocusMode((f) => !f); break;
      case 'tema': cycleTheme(); break;
      case 'sinistra': setLeftOpen((o) => !o); break;
      case 'destra': setRightOpen((o) => !o); break;
    }
  };
  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    let alive = true;
    void onMenuAction((id) => menuActionRef.current(id)).then((u) => { if (alive) unlisten = u; else u(); });
    return () => { alive = false; unlisten?.(); };
  }, []);

  const handlePaletteAction = (a: PaletteAction) => {
    switch (a) {
      case 'new-entity': setNewEntityType(worldTypes[0]?.id || ''); break;
      case 'new-chapter': {
        const firstStory = worldStories[0];
        if (firstStory) setTitleModal({ kind: 'chapter-new', storyId: firstStory.id, partInitial: orderedChaptersForStory(firstStory.id)[0]?.partTitle || '' });
        else setTitleModal({ kind: 'story-new' });
        break;
      }
      case 'toggle-theme': cycleTheme(); break;
      case 'toggle-focus': setFocusMode((f) => !f); break;
      case 'export-zip': handleExportZip(); break;
      case 'export-backup': handleExportBackup(); break;
      case 'open-settings': setSettingsOpen(true); break;
      case 'view-scheda': setMode('mondo'); setMondoView('scheda'); break;
      case 'view-indice': setMode('mondo'); setMondoView('indice'); break;
      case 'view-albero': setMode('mondo'); setMondoView('albero'); break;
    }
  };

  /* ---------- world actions ---------- */
  const handleNewWorldSubmit = (name: string) => { void useStore.getState().createWorld(name).then(() => { setFilters(initialFilters); showToast(`Mondo «${name}» creato.`); }); };
  const handleDeleteWorld = (id: string) => {
    const w = worlds.find((x) => x.id === id);
    if (!w) return;
    if (!confirm(`Eliminare il mondo «${w.name}» con tutte le sue schede, storie e capitoli?`)) return;
    void (async () => {
      const remaining = worlds.filter((x) => x.id !== id);
      await useStore.getState().deleteWorld(id);
      if (!remaining.length) {
        const { world: nw, types, settings: ns } = freshWorld('Il mio Mondo');
        await db.transaction('rw', db.worlds, db.entityTypes, db.settings, async () => { await db.worlds.add(nw); await db.entityTypes.bulkAdd(types); await db.settings.add(ns); });
        await useStore.getState().load();
      }
      showToast('Mondo eliminato.');
    })();
  };

  /* ---------- story / chapter helpers ---------- */
  const orderedChaptersForStory = (storyId: string) => worldChapters.filter((c) => c.storyId === storyId).sort((a, b) => a.sortOrder - b.sortOrder);
  const prevNext = useMemo(() => {
    if (!activeChapter) return { prev: null as Chapter | null, next: null as Chapter | null, list: [] as Chapter[] };
    const list = orderedChaptersForStory(activeChapter.storyId);
    const i = list.findIndex((c) => c.id === activeChapter.id);
    return { prev: list[i - 1] || null, next: list[i + 1] || null, list };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChapter, worldChapters]);

  const filteredForIndex = useMemo(() => sortEntities(filterEntities(worldEntities, filters), sortMode, mentionCounts), [worldEntities, filters, sortMode, mentionCounts]);

  const activeBacklinks = useMemo(() => activeEntity ? backlinksFor(activeEntity, worldEntities, worldChapters) : [], [activeEntity, worldEntities, worldChapters]);

  if (!loaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#FAF9F6] text-[#1F1E1B] dark:bg-[#141413] dark:text-[#ECEAE4]">
        <div className="text-center">
          <p className="font-serif text-3xl font-semibold">Atlante<sup className="text-base align-super">®</sup></p>
          <p className="mt-2 flex items-center gap-2 text-sm text-neutral-400"><Loader2 size={15} strokeWidth={1.5} className="animate-spin" /> Apertura del tuo mondo…</p>
        </div>
      </div>
    );
  }

  const leftW = focusMode ? false : leftOpen;
  const rightW = focusMode ? (focusPanel && rightOpen) : rightOpen;

  const iconBtn = 'flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 transition hover:bg-black/[0.05] hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-white/[0.07] dark:hover:text-neutral-100';
  const iconBtnActive = ' bg-neutral-800 text-white hover:text-white dark:bg-white dark:text-neutral-900 dark:hover:text-neutral-900';

  const crumbs: string[] = (() => {
    if (mode === 'mondo' && activeEntity) return ['Mondo', typeOf(activeEntity.typeId)?.name || 'Scheda', activeEntity.title || 'Scheda'];
    if (mode === 'quill' && activeChapter) {
      const story = worldStories.find((s) => s.id === activeChapter.storyId);
      const ordered = story ? orderedChaptersForStory(story.id) : [];
      const idx = ordered.findIndex((c) => c.id === activeChapter.id);
      return ['Quill', story?.title || 'Storia', idx >= 0 ? `Capitolo ${idx + 1}` : activeChapter.title];
    }
    return [mode === 'mondo' ? 'Mondo' : 'Quill'];
  })();

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--canvas)] text-[var(--ink-1)] transition-colors duration-200">
      {/* Top bar */}
      {!focusMode && (
        <header data-tauri-drag-region="" onPointerMove={() => setCrumbDim(false)} className={`tk-sidebar tk-hairline-b relative z-40 flex shrink-0 items-center gap-2 ${isTauri() ? 'h-[64px] pt-3 pl-[76px] pr-3' : 'h-12 px-3'}`}>
          <button type="button" onClick={() => setAboutOpen(true)} title="Informazioni su Atlante®" className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-black/[0.04] dark:hover:bg-white/[0.05]">
            <svg width="26" height="26" viewBox="0 0 100 100" fill="none" aria-hidden="true">
              <circle cx="50" cy="40" r="26" stroke="currentColor" strokeWidth="5" />
              <ellipse cx="50" cy="40" rx="44" ry="13" stroke="currentColor" strokeWidth="4" />
              <path d="M50 14v52" stroke="currentColor" strokeWidth="3" opacity=".45" />
            </svg>
            <span className="font-serif text-[19px] font-semibold tracking-tight">Atlante<sup className="align-super text-[10px] font-normal">®</sup></span>
          </button>

          {/* World switcher */}
          <div className="relative">
            <button type="button" onClick={() => setWorldMenuOpen(!worldMenuOpen)} className="flex max-w-[240px] items-center gap-1.5 rounded-lg border border-[#EAE6DF] bg-white px-2.5 py-1.5 text-[13px] font-medium transition hover:border-neutral-300 dark:border-[#2C2B28] dark:bg-[#1C1C1A]" title="Cambia mondo" aria-haspopup="menu">
              <Globe2 size={14} strokeWidth={1.5} className="shrink-0 text-[#7C6AAE]" />
              <span className="truncate">{world?.name || 'Nessun mondo'}</span>
              <ChevronDown size={13} strokeWidth={1.5} className="shrink-0 text-neutral-400" />
            </button>
            {worldMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onMouseDown={() => setWorldMenuOpen(false)} />
                <div className="pop-in absolute left-0 top-[calc(100%+6px)] z-20 w-72 overflow-hidden rounded-2xl border border-[#EAE6DF] bg-white shadow-xl dark:border-[#2C2B28] dark:bg-[#1C1C1A]" role="menu">
                  <p className="border-b border-[#EAE6DF] px-3.5 py-2 font-mono text-[10.5px] uppercase tracking-wider text-neutral-400 dark:border-[#2C2B28]">I tuoi mondi</p>
                  <div className="max-h-64 overflow-y-auto p-1.5">
                    {worlds.map((w) => (
                      <div key={w.id} className={`group flex items-center gap-1 rounded-lg px-2 py-1.5 transition ${w.id === world?.id ? 'bg-black/[0.05] dark:bg-white/[0.07]' : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'}`}>
                        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => { useStore.getState().setActiveWorld(w.id); setWorldMenuOpen(false); setFilters(initialFilters); }}>
                          {w.id === world?.id ? <Check size={14} strokeWidth={1.5} className="shrink-0 text-[#7C6AAE]" /> : <span className="w-[14px] shrink-0" />}
                          <span className="truncate text-sm font-medium">{w.name}</span>
                        </button>
                        <button type="button" title="Rinomina mondo" className="rounded-md p-1 text-neutral-400 opacity-0 transition hover:bg-black/[0.06] group-hover:opacity-100" onClick={() => { setWorldMenuOpen(false); setTitleModal({ kind: 'world-rename' }); }}><Pencil size={12} strokeWidth={1.5} /></button>
                        <button type="button" title="Elimina mondo" className="rounded-md p-1 text-neutral-400 opacity-0 transition hover:bg-red-500/10 hover:text-red-500 group-hover:opacity-100" onClick={() => { setWorldMenuOpen(false); handleDeleteWorld(w.id); }}><Trash2 size={12} strokeWidth={1.5} /></button>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-[#EAE6DF] p-1.5 dark:border-[#2C2B28]">
                    <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-medium text-[#7C6AAE] transition hover:bg-violet-500/10" onClick={() => { setWorldMenuOpen(false); setTitleModal({ kind: 'world-new' }); }}>
                      <Plus size={15} strokeWidth={1.5} /> Nuovo mondo
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="ml-1 hidden items-center gap-1.5 text-[12px] text-neutral-400 sm:flex" aria-live="polite">
            {saveStatus === 'saving'
              ? <><Loader2 size={13} strokeWidth={1.5} className="animate-spin" /> Salvataggio…</>
              : <><Check size={13} strokeWidth={1.5} className="text-emerald-600" /> Salvato in locale</>}
            {linkedDirName && <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-black/[0.05] px-2 py-0.5 font-mono text-[10.5px] dark:bg-white/[0.07]" title="Cartella collegata"><FolderOpen size={11} strokeWidth={1.5} /> {linkedDirName}</span>}
          </div>

          <div aria-hidden className={`pointer-events-none absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-1 text-[12px] text-[var(--ink-3)] transition-opacity duration-300 xl:flex ${crumbDim ? 'opacity-25' : 'opacity-90'}`}>
            {crumbs.map((c, i) => (
              <span key={`${c}-${i}`} className="flex items-center gap-1">
                <span className={i === crumbs.length - 1 ? 'tnum font-medium text-[var(--ink-2)]' : 'tnum'}>{c}</span>
                {i < crumbs.length - 1 && <span aria-hidden>›</span>}
              </span>
            ))}
          </div>

          <div className="flex-1" />

          {mode === 'mondo' && (
            <div className="hidden items-center rounded-lg bg-black/[0.045] p-0.5 dark:bg-white/[0.06] md:flex" role="group" aria-label="Vista Mondo">
              {([['scheda', 'Scheda', LayoutList], ['indice', 'Tabella', Table2], ['albero', 'Albero', Network], ['mappa', 'Mappa', Waypoints]] as Array<['scheda' | 'indice' | 'albero' | 'mappa', string, typeof LayoutList]>).map(([v, label, Icon]) => (
                <button key={v} type="button" onClick={() => setMondoView(v)} title={`Vista ${label.toLowerCase()}`} aria-pressed={mondoView === v}
                  className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium transition ${mondoView === v ? 'bg-white text-neutral-800 shadow-sm dark:bg-[#2A2A27] dark:text-neutral-100' : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'}`}>
                  <Icon size={12} strokeWidth={1.5} />{label}
                </button>
              ))}
            </div>
          )}
          <button type="button" onClick={() => setPaletteOpen(true)} title={`Ricerca rapida (${isMac() ? '⌘K' : 'Ctrl+K'})`} className="hidden items-center gap-2 rounded-lg border border-[#EAE6DF] bg-white px-2.5 py-1.5 text-[12.5px] text-neutral-400 transition hover:border-neutral-300 hover:text-neutral-600 dark:border-[#2C2B28] dark:bg-[#1C1C1A] dark:hover:text-neutral-200 md:flex">
            <Search size={13} strokeWidth={1.5} /> <span className="hidden lg:inline">Cerca…</span>
            <kbd className="rounded border border-[var(--hairline)] bg-[var(--canvas)] px-1 font-mono text-[10px]">{isMac() ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
          <button type="button" className={iconBtn + (showDetections ? iconBtnActive : '')} onClick={() => setShowDetections(!showDetections)} title={showDetections ? 'Nascondi le sottolineature delle entità rilevate' : 'Mostra le sottolineature delle entità rilevate'} aria-pressed={showDetections}>
            {showDetections ? <Eye size={16} strokeWidth={1.5} /> : <EyeOff size={16} strokeWidth={1.5} />}
          </button>
          <button type="button" className={iconBtn + (leftOpen ? '' : ' opacity-50')} onClick={() => setLeftOpen(!leftOpen)} title="Mostra/nascondi pannello sinistro"><PanelLeft size={16} strokeWidth={1.5} /></button>
          <button type="button" className={iconBtn + (rightOpen ? '' : ' opacity-50')} onClick={() => setRightOpen(!rightOpen)} title={`Mostra/nascondi pannello destro (${isMac() ? '⌘⌥\\' : 'Ctrl+Alt+\\'})`}><PanelRight size={16} strokeWidth={1.5} /></button>
          <button type="button" className={iconBtn} onClick={() => setFocusMode(true)} title={`Modalità concentrazione (${isMac() ? '⌘⇧F' : 'Ctrl+Maiusc+F'})`}><Maximize2 size={16} strokeWidth={1.5} /></button>
          <button type="button" className={iconBtn} onClick={cycleTheme} title={`Tema: ${theme === 'sistema' ? 'Sistema' : theme === 'light' ? 'Chiaro' : 'Scuro'} — clic per cambiare`}>{theme === 'sistema' ? <Monitor size={16} strokeWidth={1.5} /> : effectiveTheme === 'light' ? <Moon size={16} strokeWidth={1.5} /> : <Sun size={16} strokeWidth={1.5} />}</button>
          <button type="button" className={iconBtn} onClick={() => setShortcutsOpen(true)} title="Scorciatoie"><Keyboard size={16} strokeWidth={1.5} /></button>
          <button type="button" className={iconBtn} onClick={() => setSettingsOpen(true)} title="Impostazioni, export e backup"><SettingsIcon size={16} strokeWidth={1.5} /></button>
          <button type="button" className={iconBtn} onClick={() => setAboutOpen(true)} title="Informazioni su Atlante®"><Info size={16} strokeWidth={1.5} /></button>
        </header>
      )}
      {focusMode && (
        <div className="pointer-events-none absolute right-4 top-4 z-40 flex items-center gap-2">
          <span className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-[#EAE6DF] bg-white/90 px-3 py-1.5 text-[11px] text-neutral-500 shadow-sm backdrop-blur dark:border-[#2C2B28] dark:bg-[#1C1C1A]/90">
            {saveStatus === 'saving' ? <><Loader2 size={12} strokeWidth={1.5} className="animate-spin" /> Salvataggio…</> : <><Check size={12} strokeWidth={1.5} className="text-emerald-600" /> Salvato in locale</>}
          </span>
          <button type="button" className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE6DF] bg-white/90 text-neutral-600 shadow-sm backdrop-blur transition hover:bg-white dark:border-[#2C2B28] dark:bg-[#1C1C1A]/90" onClick={() => setShowDetections(!showDetections)} title={showDetections ? 'Nascondi sottolineature entità' : 'Mostra sottolineature entità'}>{showDetections ? <Eye size={15} strokeWidth={1.5} /> : <EyeOff size={15} strokeWidth={1.5} />}</button>
          <button type="button" className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE6DF] bg-white/90 text-neutral-600 shadow-sm backdrop-blur transition hover:bg-white dark:border-[#2C2B28] dark:bg-[#1C1C1A]/90" onClick={() => setFocusPanel(!focusPanel)} title="Mostra/nascondi pannello destro (entità rilevate)"><PanelRight size={15} strokeWidth={1.5} /></button>
          <button type="button" className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-[#EAE6DF] bg-white/90 text-neutral-600 shadow-sm backdrop-blur transition hover:bg-white dark:border-[#2C2B28] dark:bg-[#1C1C1A]/90" onClick={() => setFocusMode(false)} title="Esci dalla concentrazione (Esc)"><Minimize2 size={15} strokeWidth={1.5} /></button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Left sidebar */}
        {leftW && (
          <aside style={{ width: leftPx }} className="anim-panel-left tk-sidebar relative flex shrink-0 flex-col border-r border-[var(--hairline)]">
            <div role="separator" aria-label="Ridimensiona pannello sinistro" title="Trascina per ridimensionare · doppio clic per ripristinare" onPointerDown={startPanelDrag('left')} onDoubleClick={() => { setLeftPx(288); try { localStorage.setItem('atlante-left-w', '288'); } catch { /* noop */ } }} className="group/split absolute right-0 top-0 z-20 h-full w-[7px] translate-x-1/2 cursor-col-resize touch-none">
              <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-transparent transition group-hover/split:bg-[var(--accent)]" />
            </div>
            <Sidebar
              mode={mode} setMode={setMode}
              mondoView={mondoView} setMondoView={setMondoView}
              sortMode={sortMode} setSortMode={setSortMode}
              filters={filters} setFilters={setFilters}
              selectedEntityId={selectedEntityId} selectedChapterId={selectedChapterId}
              onSelectEntity={(id) => { selectEntity(id); if (!id.endsWith(':peek')) setMondoView('scheda'); }}
              onSelectChapter={selectChapter}
              onNewEntity={(typeId) => setNewEntityType(typeId || worldTypes[0]?.id || '')}
              onNewStory={() => setTitleModal({ kind: 'story-new' })}
              onOpenLibrary={() => setQuillView('biblioteca')} libraryActive={quillView === 'biblioteca'}
              onNewChapter={(storyId) => setTitleModal({ kind: 'chapter-new', storyId, partInitial: orderedChaptersForStory(storyId)[0]?.partTitle || '' })}
              onEditStory={(storyId) => { const s = worldStories.find((x) => x.id === storyId); if (s) setTitleModal({ kind: 'story-edit', storyId, initial: s.title }); }}
              onDeleteStory={(storyId) => { const s = worldStories.find((x) => x.id === storyId); if (s && confirm(`Eliminare la storia «${s.title}» e tutti i suoi capitoli?`)) void useStore.getState().deleteStory(storyId).then(() => showToast('Storia eliminata.')); }}
              onOpenTypeManager={() => setTypesOpen(true)}
              mentionCounts={mentionCounts}
            />
          </aside>
        )}

        {/* Center */}
        <main className="scroll-contain min-w-0 flex-1 overflow-y-auto bg-[#FAF9F6] dark:bg-[#141413]">
          {mode === 'mondo' && mondoView === 'indice' && (
            <div className="mx-auto w-full max-w-6xl px-6 py-8">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="font-serif text-3xl font-semibold">Indice del Mondo</h1>
                  <p className="mt-1 text-sm text-neutral-400">{filteredForIndex.length} schede · modifica stato e tag direttamente nella tabella</p>
                </div>
                <select value={sortMode} onChange={(e) => setSortMode(e.target.value as SortMode)} className="rounded-lg border border-[#EAE6DF] bg-white px-2.5 py-1.5 text-[13px] outline-none dark:border-[#2C2B28] dark:bg-[#1C1C1A]" aria-label="Ordina indice">
                  <option value="manuale">Ordine manuale</option><option value="az">Alfabetico A–Z</option><option value="za">Alfabetico Z–A</option>
                  <option value="modifica">Ultima modifica</option><option value="creazione">Data di creazione</option><option value="menzioni">Numero di menzioni</option><option value="stato">Stato</option>
                </select>
              </div>
              <div className="overflow-hidden rounded-2xl border border-[#EAE6DF] bg-white dark:border-[#2C2B28] dark:bg-[#1C1C1A]">
                <table className="w-full text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#EAE6DF] font-mono text-[10.5px] uppercase tracking-wider text-neutral-400 dark:border-[#2C2B28]">
                      <th className="px-4 py-3 font-medium">Titolo</th><th className="px-3 py-3 font-medium">Tipo</th>
                      <th className="px-3 py-3 font-medium">Stato</th><th className="px-3 py-3 font-medium">Tag</th>
                      <th className="px-3 py-3 text-right font-medium">Menzioni</th><th className="px-4 py-3 text-right font-medium">Modifica</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredForIndex.map((e) => {
                      const ty = typeOf(e.typeId);
                      return (
                        <tr key={e.id} onClick={() => selectEntity(e.id)} className="cv-auto cursor-pointer border-b border-[#EAE6DF]/70 transition last:border-0 hover:bg-black/[0.025] dark:border-[#2C2B28]/70 dark:hover:bg-white/[0.03]">
                          <td className="px-4 py-2.5">
                            <span className="flex items-center gap-2 font-medium"><span style={{ color: ty?.color || '#999' }}><TypeIcon name={ty?.icon || 'FileText'} size={15} /></span><span className="font-serif text-[15px]">{e.title}</span>{isStub(e) && <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300" title="Scheda incompleta">incompleta</span>}</span>
                            {e.aliases[0] && <span className="ml-6 block text-[11.5px] text-neutral-400">{e.aliases.join(' · ')}</span>}
                          </td>
                          <td className="px-3 py-2.5 text-neutral-500">{ty?.name}</td>
                          <td className="px-3 py-2.5" onClick={(ev) => ev.stopPropagation()}>
                            <select value={e.status} onChange={(ev) => useStore.getState().updateEntity(e.id, { status: ev.target.value as EntityStatus })} className="rounded-full border border-[#EAE6DF] bg-transparent px-2 py-1 text-xs font-medium outline-none dark:border-[#2C2B28]" style={{ color: STATUS_COLORS[e.status] }}>
                              {ENTITY_STATUSES.map((s) => <option key={s}>{s}</option>)}
                            </select>
                          </td>
                          <td className="px-3 py-2.5" onClick={(ev) => ev.stopPropagation()}>
                            <input defaultValue={e.tags.join(', ')} key={e.tags.join(',')} onBlur={(ev) => { const v = ev.target.value.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean); if (v.join(',') !== e.tags.join(',')) useStore.getState().updateEntity(e.id, { tags: v }); }} className="w-36 rounded-md bg-transparent px-1.5 py-1 text-xs text-neutral-500 outline-none transition hover:bg-black/[0.04] focus:bg-black/[0.04] dark:hover:bg-white/[0.05]" placeholder="tag, separati da virgola" />
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs text-neutral-400">{mentionCounts.get(e.id) || 0}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right text-xs text-neutral-400">{formatDate(e.updatedAt)}</td>
                        </tr>
                      );
                    })}
                    {filteredForIndex.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-neutral-400">Nessuna scheda corrisponde ai filtri correnti.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {mode === 'mondo' && mondoView === 'albero' && (
            <div className="mx-auto w-full max-w-4xl px-6 py-8">
              <h1 className="font-serif text-3xl font-semibold">Albero del Mondo</h1>
              <p className="mb-6 mt-1 text-sm text-neutral-400">Gerarchia di padri e figli — sedi, territori, casate e famiglie.</p>
              <div className="rounded-2xl border border-[#EAE6DF] bg-white p-4 dark:border-[#2C2B28] dark:bg-[#1C1C1A]">
                <ArchiveTree entities={filteredForIndex} onSelect={(id) => selectEntity(id)} typeOf={typeOf} selectedId={selectedEntityId} />
                {filteredForIndex.length === 0 && <p className="py-6 text-center text-sm text-neutral-400">Nessuna scheda da mostrare.</p>}
              </div>
            </div>
          )}

          {mode === 'mondo' && mondoView === 'mappa' && (
            <GraphView
              entities={worldEntities}
              chapters={worldChapters}
              types={worldTypes}
              selectedId={selectedEntityId}
              onOpenScheda={(id) => selectEntity(id)}
            />
          )}

          {mode === 'mondo' && mondoView === 'scheda' && (
            activeEntity ? (
              <div className="mx-auto w-full px-6 pb-24 pt-6" style={{ maxWidth: `${FONT_MEASURES[measure]}ch` }}>
                {/* Cover */}
                <div className="group relative mb-5 overflow-hidden rounded-2xl" style={coverStyle(activeEntity, typeOf(activeEntity.typeId)?.color)}>
                  <div className="flex h-28 items-end justify-between p-4">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/70 shadow-sm backdrop-blur dark:bg-black/30" style={{ color: typeOf(activeEntity.typeId)?.color }}>
                      <TypeIcon name={typeOf(activeEntity.typeId)?.icon || 'FileText'} size={24} />
                    </span>
                    {!activeEntity.cover && (
                      <div className="flex gap-1.5 opacity-0 transition group-hover:opacity-100">
                        <button type="button" onClick={() => setCoverPickerFor(activeEntity.id)} className="rounded-lg bg-white/85 px-2.5 py-1.5 text-xs font-medium text-neutral-700 shadow-sm backdrop-blur transition hover:bg-white dark:bg-black/50 dark:text-neutral-200"><ImageIcon size={12} strokeWidth={1.5} className="mr-1 inline" /> Copertina</button>
                        <button type="button" onClick={() => cycleGradient(activeEntity)} className="rounded-lg bg-white/85 px-2.5 py-1.5 text-xs font-medium text-neutral-700 shadow-sm backdrop-blur transition hover:bg-white dark:bg-black/50 dark:text-neutral-200">Gradiente</button>
                      </div>
                    )}
                  </div>
                </div>
                {activeEntity.cover && (
                  <div className="mb-2 flex justify-end gap-1.5">
                    <button type="button" onClick={() => setCoverPickerFor(activeEntity.id)} className="rounded-lg px-2 py-1 text-[11px] font-medium text-neutral-400 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]">Cambia copertina</button>
                    <button type="button" onClick={() => cycleGradient(activeEntity)} className="rounded-lg px-2 py-1 text-[11px] font-medium text-neutral-400 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]">Gradiente</button>
                    <button type="button" onClick={() => useStore.getState().updateEntity(activeEntity.id, { cover: null })} className="rounded-lg px-2 py-1 text-[11px] font-medium text-neutral-400 transition hover:bg-black/[0.05] dark:hover:bg-white/[0.06]">Rimuovi</button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hairline)] bg-[var(--hover-fill)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--ink-1)]">
                    <span className="type-dot" style={{ backgroundColor: typeOf(activeEntity.typeId)?.color || '#888' }} />{typeOf(activeEntity.typeId)?.name || 'Scheda'}
                  </span>
                  <select value={activeEntity.status} onChange={(e) => useStore.getState().updateEntity(activeEntity.id, { status: e.target.value as EntityStatus })} className="rounded-full border px-2.5 py-1 text-[11.5px] font-semibold outline-none" style={{ color: STATUS_COLORS[activeEntity.status], borderColor: `${STATUS_COLORS[activeEntity.status]}55`, backgroundColor: `${STATUS_COLORS[activeEntity.status]}14` }} aria-label="Stato scheda">
                    {ENTITY_STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                  {ancestorsOf(activeEntity, worldEntities).map((a) => (
                    <button key={a.id} type="button" onClick={() => selectEntity(a.id)} className="rounded-full bg-black/[0.05] px-2.5 py-1 text-[11.5px] font-medium text-neutral-500 transition hover:bg-black/[0.09] dark:bg-white/[0.07] dark:text-neutral-300">{a.title}</button>
                  ))}
                  {activeEntity.tags.map((tg) => <span key={tg} className="rounded-full bg-black/[0.04] px-2 py-1 text-[11px] text-neutral-400 dark:bg-white/[0.06]">#{tg}</span>)}
                </div>

                <input value={activeEntity.title} onBlur={(e) => { if (!e.target.value.trim()) useStore.getState().updateEntity(activeEntity.id, { title: 'Scheda senza titolo' }); }} onChange={(e) => useStore.getState().updateEntity(activeEntity.id, { title: e.target.value }, { debounce: true })}
                  className="font-display mt-3 w-full bg-transparent text-[2.35rem] font-semibold leading-[1.12] outline-none placeholder:text-[var(--ink-3)]"
                  placeholder="Titolo della scheda" aria-label="Titolo scheda" />

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">Alias</span>
                  {activeEntity.aliases.map((a) => (
                    <span key={a} className="group inline-flex items-center gap-1 rounded-full bg-[var(--hover-fill)] px-2.5 py-1 text-[12px] font-medium italic text-[var(--ink-2)]">
                      <button type="button" onClick={() => setPeekId(activeEntity.id)} title="Alias riconosciuto automaticamente">{a}</button>
                      <button type="button" aria-label={`Rimuovi alias ${a}`} onClick={() => useStore.getState().updateEntity(activeEntity.id, { aliases: activeEntity.aliases.filter((x) => x !== a) })} className="opacity-0 transition hover:opacity-100 group-hover:opacity-60"><X size={11} strokeWidth={1.5} /></button>
                    </span>
                  ))}
                  <form className="inline-flex items-center" onSubmit={(e) => { e.preventDefault(); const v = canvasAlias.trim(); if (v && !activeEntity.aliases.includes(v)) useStore.getState().updateEntity(activeEntity.id, { aliases: [...activeEntity.aliases, v] }); setCanvasAlias(''); }}>
                    <input key={`alias-${activeEntity.id}`} value={canvasAlias} onChange={(e) => setCanvasAlias(e.target.value)} placeholder="+ alias" aria-label="Aggiungi un alias" className="w-20 bg-transparent text-[12.5px] text-[var(--ink-2)] outline-none placeholder:text-[var(--ink-3)]" />
                  </form>
                </div>
                {activeEntity.infobox.some((r) => r.key.trim() || r.value.trim() || r.entityId) && (
                  <div className="tk-card mt-4 overflow-hidden rounded-xl">
                    {activeEntity.infobox.filter((r) => r.key.trim() || r.value.trim() || r.entityId).slice(0, 6).map((r, i) => {
                      const refEntity = r.entityId ? worldEntities.find((en) => en.id === r.entityId) : undefined;
                      return (
                        <div key={r.id} className={`flex items-center gap-3 px-3.5 py-2 ${i > 0 ? 'border-t border-[var(--hairline)]' : ''}`}>
                          <span className="w-32 shrink-0 truncate text-[11.5px] font-medium text-[var(--ink-2)]">{r.key || '—'}</span>
                          {refEntity ? (
                            <button type="button" onClick={() => selectEntity(refEntity.id)} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[var(--hover-fill)] px-2.5 py-1 text-[12px] font-medium text-[var(--ink-1)] transition hover:bg-[var(--active-fill)]">
                              <span className="type-dot" style={{ backgroundColor: typeOf(refEntity.typeId)?.color || '#999' }} />
                              <span className="truncate">{refEntity.title}</span>
                            </button>
                          ) : (
                            <span className="min-w-0 flex-1 truncate text-[13px]">{r.value}</span>
                          )}
                        </div>
                      );
                    })}
                    <div className="flex items-center gap-3 border-t border-[var(--hairline)] px-3.5 py-2">
                      <button type="button" onClick={() => { setInspectorTab('dettagli'); if (!rightOpen) setRightOpen(true); }} className="inline-flex items-center gap-1 text-[12px] font-medium text-neutral-500 transition hover:text-neutral-800 dark:hover:text-neutral-100"><Plus size={12} strokeWidth={1.5} /> Aggiungi proprietà</button>
                      {activeEntity.infobox.filter((r) => r.key.trim() || r.value.trim() || r.entityId).length > 6 && (
                        <button type="button" onClick={() => { setInspectorTab('dettagli'); if (!rightOpen) setRightOpen(true); }} className="text-[12px] font-medium text-neutral-400 transition hover:text-neutral-600">+{activeEntity.infobox.filter((r) => r.key.trim() || r.value.trim() || r.entityId).length - 6} altri campi</button>
                      )}
                      <span className="ml-auto hidden text-[11px] text-neutral-400 sm:block">modifica in Dettagli</span>
                    </div>
                  </div>
                )}
                <p className="mb-2 mt-2 font-mono text-[11px] text-neutral-400"><span className="tnum">{wordCount(htmlToText(activeEntity.body))}</span> parole · aggiornata il {formatDate(activeEntity.updatedAt)} · {typeOf(activeEntity.typeId)?.fields.length ? `campi: ${typeOf(activeEntity.typeId)?.fields.join(', ')}` : ''}</p>

                {htmlToText(activeEntity.body).trim() === '' && (
                  <div className="mb-3 flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">Inizia con</span>
                    <button type="button" onClick={() => { (document.querySelector('.ProseMirror') as HTMLElement | null)?.focus(); }} className="rounded-full border border-[var(--hairline)] bg-[var(--sheet)] px-3 py-1.5 text-[12px] font-medium transition hover:bg-[var(--hover-fill)]">Scrivi la lore</button>
                    <button type="button" onClick={() => setMondoView('mappa')} className="rounded-full border border-[var(--hairline)] bg-[var(--sheet)] px-3 py-1.5 text-[12px] font-medium transition hover:bg-[var(--hover-fill)]">Apri la Mappa</button>
                    <button type="button" onClick={() => { setInspectorTab('dettagli'); if (!rightOpen) setRightOpen(true); }} className="rounded-full border border-[var(--hairline)] bg-[var(--sheet)] px-3 py-1.5 text-[12px] font-medium transition hover:bg-[var(--hover-fill)]">Schede correlate</button>
                  </div>
                )}
                <Editor
                  key={`e:${activeEntity.id}`}
                  value={activeEntity.body}
                  initialCursor={cursorByDoc.current.get(`e:${activeEntity.id}`) ?? null}
                  onSelectionChange={(pos) => { cursorByDoc.current.set(`e:${activeEntity.id}`, pos); }}
                  onChange={(html) => updateCurrentDocBody(html)}
                  placeholder="Scrivi la lore di questa scheda… Usa / per i blocchi e @ per collegare altre schede."
                  entities={worldEntities}
                  decoNames={decoNames} decoEnabled={showDetections} spellcheck={spellcheck} onToggleSpellcheck={toggleSpellcheck} fontMode={fontMode} fontSize={fontSize} measure={measure} onFontPrefsChange={handleFontPrefs}
                  onDecoClick={handleDecoClick}
                  onPeek={(id) => { setPeekId(id); if (!rightOpen) setRightOpen(true); }}
                />

                <section className="mt-10 border-t border-[#EAE6DF] pt-6 dark:border-[#2C2B28]">
                  <h2 className="flex items-center gap-2 font-serif text-xl font-semibold"><Globe2 size={18} strokeWidth={1.5} className="text-[#7C6AAE]" /> Menzioni e Collegamenti</h2>
                  {activeBacklinks.length === 0 ? (
                    <p className="mt-3 text-sm leading-relaxed text-neutral-400">Nessun’altra scheda o capitolo menziona ancora «{activeEntity.title}». Scrivi il nome in un capitolo: apparirà qui e potrai collegarlo con un clic.</p>
                  ) : (
                    <div className="mt-4 space-y-2">
                      {activeBacklinks.map((b) => (
                        <button key={b.kind + b.id} type="button" onClick={() => (b.kind === 'scheda' ? selectEntity(b.id) : selectChapter(b.id))}
                          className="block w-full rounded-2xl border border-[#EAE6DF] bg-white p-4 text-left transition hover:border-violet-300 dark:border-[#2C2B28] dark:bg-[#1C1C1A]">
                          <span className="flex items-center gap-2 text-sm font-medium">
                            {b.kind === 'scheda' ? <Globe2 size={14} strokeWidth={1.5} className="text-[#7C6AAE]" /> : <Feather size={14} strokeWidth={1.5} className="text-[#7C6AAE]" />}
                            {b.label}
                            <span className="ml-auto rounded-full bg-black/[0.05] px-2 py-0.5 text-[10.5px] text-neutral-500 dark:bg-white/[0.07]">{b.kind === 'scheda' ? 'nel Mondo' : 'in Quill'}</span>
                          </span>
                          <span className="mt-1.5 block line-clamp-2 text-[13px] italic leading-relaxed text-neutral-500 dark:text-neutral-400">“{b.snippet}”</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {detection && detection.known.some((m) => m.entityId === activeEntity.id) && (
                    <button type="button" onClick={() => { const m = detection.known.find((x) => x.entityId === activeEntity.id)!; handleLinkAllKnown(m); }}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#7C6AAE] px-3.5 py-2 text-[13px] font-medium text-white transition hover:bg-[#6d5b9e]">
                      <Sparkles size={14} strokeWidth={1.5} /> Collega tutte le menzioni in questa pagina
                    </button>
                  )}
                </section>
              </div>
            ) : (
              <EmptyState
                title="Il Mondo è silenzioso"
                text="Non ci sono schede in questo mondo. Crea la prima scheda — un personaggio, un luogo, una fazione — e Atlante la riconoscerà automaticamente ovunque verrà nominata."
                actionLabel="Crea la prima scheda"
                onAction={() => setNewEntityType(worldTypes[0]?.id || '')}
              />
            )
          )}

          {mode === 'quill' && quillView === 'biblioteca' && (
            <StoriesLibrary
              stories={worldStories}
              chapters={worldChapters}
              onOpenChapter={(id) => selectChapter(id)}
              onNewStory={() => setTitleModal({ kind: 'story-new' })}
              onNewChapter={(storyId) => setTitleModal({ kind: 'chapter-new', storyId, partInitial: orderedChaptersForStory(storyId)[0]?.partTitle || '' })}
            />
          )}

          {mode === 'quill' && quillView === 'capitolo' && (
            activeChapter ? (
              <div className="mx-auto w-full px-6 pb-24 pt-8" style={{ maxWidth: `${FONT_MEASURES[measure]}ch` }}>
                <div className="mb-6 text-center">
                  <p className="flex items-center justify-center gap-1.5 text-[12px] text-neutral-400">
                    <Feather size={13} strokeWidth={1.5} className="text-[#7C6AAE]" />
                    <span className="font-medium text-neutral-500 dark:text-neutral-400">{worldStories.find((s) => s.id === activeChapter.storyId)?.title}</span>
                  </p>
                  <input value={activeChapter.partTitle} onChange={(e) => useStore.getState().updateChapter(activeChapter.id, { partTitle: e.target.value }, { debounce: true })}
                    className="mt-3 w-full bg-transparent text-center font-mono text-[11px] uppercase tracking-[.25em] text-neutral-400 outline-none placeholder:normal-case placeholder:tracking-normal" placeholder="Parte / Atto (opzionale)" aria-label="Parte o atto" />
                  <input value={activeChapter.title} onBlur={(e) => { if (!e.target.value.trim()) useStore.getState().updateChapter(activeChapter.id, { title: 'Capitolo senza titolo' }); }} onChange={(e) => useStore.getState().updateChapter(activeChapter.id, { title: e.target.value }, { debounce: true })}
                    className="mt-1 w-full bg-transparent text-center font-serif text-[2.1rem] font-semibold leading-tight outline-none placeholder:text-neutral-300 dark:placeholder:text-neutral-600"
                    placeholder="Titolo del capitolo" aria-label="Titolo capitolo" />
                  <div aria-hidden className="mx-auto mt-3 flex items-center justify-center gap-2 text-[var(--ink-3)]">
                    <span className="h-px w-10 bg-[var(--hairline)]" />
                    <span className="block h-[5px] w-[5px] rotate-45 bg-[var(--ink-3)]/70" />
                    <span className="h-px w-10 bg-[var(--hairline)]" />
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
                  <select value={activeChapter.status} onChange={(e) => useStore.getState().updateChapter(activeChapter.id, { status: e.target.value as Chapter['status'] })} className="rounded-full border px-2.5 py-1 font-semibold outline-none" style={{ color: CHAPTER_STATUS_COLORS[activeChapter.status], borderColor: `${CHAPTER_STATUS_COLORS[activeChapter.status]}55`, backgroundColor: `${CHAPTER_STATUS_COLORS[activeChapter.status]}14` }} aria-label="Stato capitolo">
                    {CHAPTER_STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                  {activeChapter.povEntityId && (() => { const p = worldEntities.find((e) => e.id === activeChapter.povEntityId); return p ? <button type="button" onClick={() => { setPeekId(p.id); if (!rightOpen) setRightOpen(true); }} className="rounded-full bg-black/[0.05] px-2.5 py-1 font-medium text-neutral-600 transition hover:bg-black/[0.09] dark:bg-white/[0.07] dark:text-neutral-300">POV: {p.title}</button> : null; })()}
                  {activeChapter.locationEntityId && (() => { const l = worldEntities.find((e) => e.id === activeChapter.locationEntityId); return l ? <button type="button" onClick={() => { setPeekId(l.id); if (!rightOpen) setRightOpen(true); }} className="rounded-full bg-black/[0.05] px-2.5 py-1 font-medium text-neutral-600 transition hover:bg-black/[0.09] dark:bg-white/[0.07] dark:text-neutral-300">{l.title}</button> : null; })()}
                  {activeChapter.timeline && <span className="text-neutral-400">{activeChapter.timeline}</span>}
                  <span className="ml-auto font-mono text-[11px] text-neutral-400">{wordCount(htmlToText(activeChapter.body))}{activeChapter.targetWords ? ` / ${activeChapter.targetWords}` : ''} parole</span>
                </div>
                {activeChapter.synopsis && <p className="mt-3 border-l-2 border-[#EAE6DF] pl-3 text-sm italic leading-relaxed text-neutral-500 dark:border-[#2C2B28] dark:text-neutral-400">{activeChapter.synopsis}</p>}

                <Editor
                  key={`c:${activeChapter.id}`}
                  value={activeChapter.body}
                  initialCursor={cursorByDoc.current.get(`c:${activeChapter.id}`) ?? null}
                  onSelectionChange={(pos) => { cursorByDoc.current.set(`c:${activeChapter.id}`, pos); }}
                  onChange={(html) => updateCurrentDocBody(html)}
                  placeholder="Inizia il capitolo… I nomi propri verranno rilevati in automatico: creali come schede dal pannello a destra, senza smettere di scrivere."
                  entities={worldEntities}
                  decoNames={decoNames} decoEnabled={showDetections} spellcheck={spellcheck} onToggleSpellcheck={toggleSpellcheck} fontMode={fontMode} fontSize={fontSize} measure={measure} onFontPrefsChange={handleFontPrefs}
                  onDecoClick={handleDecoClick}
                  onPeek={(id) => { setPeekId(id); if (!rightOpen) setRightOpen(true); }}
                />

                <div className="mt-8 flex items-center justify-between border-t border-[#EAE6DF] pt-5 dark:border-[#2C2B28]">
                  {prevNext.prev
                    ? <button type="button" onClick={() => selectChapter(prevNext.prev!.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE6DF] bg-white px-3 py-2 text-[13px] font-medium transition hover:bg-black/[0.04] dark:border-[#2C2B28] dark:bg-[#1C1C1A]"><ArrowLeft size={14} strokeWidth={1.5} /> {prevNext.prev.title}</button>
                    : <span />}
                  <button type="button" onClick={() => setReadWholeStoryId(activeChapter.storyId)} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#7C6AAE] transition hover:underline"><BookOpen size={14} strokeWidth={1.5} /> Leggi storia intera</button>
                  {prevNext.next
                    ? <button type="button" onClick={() => selectChapter(prevNext.next!.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#EAE6DF] bg-white px-3 py-2 text-[13px] font-medium transition hover:bg-black/[0.04] dark:border-[#2C2B28] dark:bg-[#1C1C1A]">{prevNext.next.title} <ArrowRight size={14} strokeWidth={1.5} /></button>
                    : <span />}
                </div>
              </div>
            ) : (
              <EmptyState
                title="Quill aspetta la prima storia"
                text="Crea una storia, poi i suoi capitoli. Mentre scrivi, Atlante riconosce personaggi e luoghi già presenti nel Mondo — e ti propone nuove schede per i nomi che inventi."
                actionLabel="Crea una storia"
                onAction={() => setTitleModal({ kind: 'story-new' })}
              />
            )
          )}
        </main>

        {/* Right inspector */}
        {rightW && (
          <aside style={{ width: rightPx }} className="anim-panel-right tk-sidebar relative flex shrink-0 flex-col border-l border-[var(--hairline)]">
            <div role="separator" aria-label="Ridimensiona pannello destro" title="Trascina per ridimensionare · doppio clic per ripristinare" onPointerDown={startPanelDrag('right')} onDoubleClick={() => { setRightPx(316); try { localStorage.setItem('atlante-right-w', '316'); } catch { /* noop */ } }} className="group/split absolute left-0 top-0 z-20 h-full w-[7px] -translate-x-1/2 cursor-col-resize touch-none">
              <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-transparent transition group-hover/split:bg-[var(--accent)]" />
            </div>
            <Inspector
              key={currentDocKey || mode}
              mode={mode}
              activeEntity={mode === 'mondo' ? activeEntity : null}
              activeChapter={mode === 'quill' ? activeChapter : null}
              detection={displayDetection}
              peekEntity={peekEntity}
              onPeekClose={() => setPeekId(null)}
              onOpenEntity={(id) => selectEntity(id)}
              onOpenChapter={selectChapter}
              onCandidateClick={openCandidate}
              onKnownClick={openMention}
              onLinkAllKnown={handleLinkAllKnown}
              onBulkCreate={handleBulkCreate}
              onIgnoreHere={handleIgnoreHere}
              onIgnoreWorld={handleIgnoreWorld}
              onReadWhole={() => activeChapter && setReadWholeStoryId(activeChapter.storyId)}
              showDetections={showDetections}
              onToggleDetections={() => setShowDetections(!showDetections)}
              tab={inspectorTab}
              onTabChange={setInspectorTab}
              sensitivity={sensitivity}
              onSensitivityChange={setSensitivity}
              onBatchOllama={handleBatchOllama}
              onMergeAlias={(entityId, name) => handleMergeAlias(entityId, name)}
            />
          </aside>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div className="pop-in fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#EAE6DF] bg-white px-4 py-2.5 text-[13px] font-medium shadow-xl dark:border-[#2C2B28] dark:bg-[#1C1C1A]" role="status" aria-live="polite">
          <Check size={15} strokeWidth={1.5} className="shrink-0 text-emerald-600" />
          <span className="max-w-[70vw]">{toast}</span>
        </div>
      )}

      {/* Hidden cover input */}
      <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={(ev) => {
        const f = ev.target.files?.[0]; ev.target.value = '';
        if (!f || !coverPickerFor) return;
        const r = new FileReader();
        r.onload = () => useStore.getState().updateEntity(coverPickerFor, { cover: String(r.result) });
        r.readAsDataURL(f);
      }} />

      {/* Modals */}
      {popover && (
        <DetectionPopover
          state={popover}
          onClose={() => setPopover(null)}
          onCreate={handleCreateFromPopover}
          onMergeAlias={(entityId, name) => handleMergeAlias(entityId, name)}
          onLinkAll={(entityId, name) => { handleLinkAllKnown({ entityId, name, kind: 'titolo', count: 0, linked: false, firstIndex: 0 }); }}
          onPeek={(id) => { setPeekId(id); if (!rightOpen) setRightOpen(true); }}
          onIgnoreHere={handleIgnoreHere}
          onIgnoreWorld={handleIgnoreWorld}
          onEnhanceOllama={handleEnhanceOllama}
        />
      )}
      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onExportZip={handleExportZip}
          onExportBackup={handleExportBackup}
          onImportFile={handleImportFile}
          onLinkFolder={handleLinkFolder}
          onWriteToFolder={handleWriteToFolder}
          folderSupported={folderSupported}
          linkedDirName={linkedDirName}
          worldName={world?.name || ''}
        />
      )}
      {paletteOpen && (
        <CommandPalette
          onClose={() => setPaletteOpen(false)}
          onJumpEntity={(id) => selectEntity(id)}
          onJumpChapter={(id) => selectChapter(id)}
          onAction={handlePaletteAction}
        />
      )}
      {typesOpen && <TypesManagerModal onClose={() => setTypesOpen(false)} />}
      {aboutOpen && <AboutModal onClose={() => setAboutOpen(false)} />}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
      {newEntityType !== null && (
        <NewEntityModal
          onClose={() => setNewEntityType(null)}
          onCreate={(title, typeId, status) => {
            void useStore.getState().createEntity({ title, typeId, status, body: '<p></p>', infobox: (worldTypes.find((t) => t.id === typeId)?.fields || []).map((f) => ({ id: Math.random().toString(36).slice(2), key: f, value: '', entityId: null })) })
              .then((created) => { setSelectedEntityId(created.id); setMode('mondo'); setMondoView('scheda'); showToast(`Scheda «${title}» creata.`); });
          }}
        />
      )}
      {titleModal?.kind === 'world-new' && (
        <TitleModal title="Nuovo mondo" label="Nome del mondo" placeholder="Es. Le Isole del Salice" confirmLabel="Crea mondo" onClose={() => setTitleModal(null)} onSubmit={(v) => handleNewWorldSubmit(v)} />
      )}
      {titleModal?.kind === 'world-rename' && world && (
        <TitleModal title="Rinomina mondo" label="Nome del mondo" initial={world.name} confirmLabel="Salva" onClose={() => setTitleModal(null)} onSubmit={(v) => { void useStore.getState().renameWorld(world.id, v); setTitleModal(null); }} />
      )}
      {titleModal?.kind === 'story-new' && (
        <TitleModal title="Nuova storia" label="Titolo della storia" placeholder="Es. Cronache di Bruma" confirmLabel="Crea storia" onClose={() => setTitleModal(null)}
          onSubmit={(v) => { void useStore.getState().createStory(v).then((s) => { setMode('quill'); showToast(`Storia «${s.title}» creata: aggiungi il primo capitolo.`); }); }} />
      )}
      {titleModal?.kind === 'story-edit' && (
        <TitleModal title="Rinomina storia" label="Titolo della storia" initial={titleModal.initial} confirmLabel="Salva" onClose={() => setTitleModal(null)}
          onSubmit={(v) => { void useStore.getState().updateStory(titleModal.storyId, { title: v }); }} />
      )}
      {titleModal?.kind === 'chapter-new' && (
        <TitleModal title="Nuovo capitolo" label="Titolo del capitolo" placeholder="Es. Capitolo terzo · La Torre" confirmLabel="Crea capitolo" onClose={() => setTitleModal(null)}
          extra={{ label: 'Parte / Atto (opzionale)', initial: titleModal.partInitial, placeholder: 'Es. Parte prima — La Valle' }}
          onSubmit={(v, extra) => { void useStore.getState().createChapter(titleModal.storyId, v).then((c) => { if (extra) useStore.getState().updateChapter(c.id, { partTitle: extra }); setSelectedChapterId(c.id); setMode('quill'); }); }} />
      )}
      {readWholeStoryId && (() => {
        const s = worldStories.find((x) => x.id === readWholeStoryId);
        if (!s) return null;
        return <ReadWholeModal story={s} chapters={orderedChaptersForStory(s.id)} onClose={() => setReadWholeStoryId(null)} onOpenChapter={(id) => { setReadWholeStoryId(null); selectChapter(id); }} />;
      })()}
    </div>
  );

  function cycleGradient(e: Entity) {
    const cur = e.cover?.startsWith('grad:') ? Number(e.cover.slice(5)) : -1;
    useStore.getState().updateEntity(e.id, { cover: `grad:${(cur + 1) % GRADIENTS.length}` });
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function coverStyle(e: Entity, color?: string): React.CSSProperties {
  if (e.cover?.startsWith('data:')) return { backgroundImage: `url(${e.cover})`, backgroundSize: 'cover', backgroundPosition: 'center' };
  if (e.cover?.startsWith('grad:')) {
    const i = Number(e.cover.slice(5)) || 0;
    return { background: GRADIENTS[i % GRADIENTS.length] };
  }
  return { background: `linear-gradient(120deg, ${color || '#888'}26, transparent 60%), linear-gradient(120deg,#EFEAE0,#FAF9F6)` };
}

function EmptyState({ title, text, actionLabel, onAction }: { title: string; text: string; actionLabel: string; onAction: () => void }) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-6">
      <div className="max-w-md text-center">
        <svg width="72" height="72" viewBox="0 0 100 100" fill="none" className="mx-auto text-neutral-300 dark:text-neutral-600" aria-hidden="true">
          <circle cx="50" cy="40" r="26" stroke="currentColor" strokeWidth="3" />
          <ellipse cx="50" cy="40" rx="44" ry="13" stroke="currentColor" strokeWidth="2.5" />
          <path d="M50 12v56" stroke="currentColor" strokeWidth="2" opacity=".5" />
        </svg>
        <h1 className="mt-4 font-serif text-2xl font-semibold">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-neutral-400">{text}</p>
        <button type="button" onClick={onAction} className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-neutral-800 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-neutral-700 dark:bg-white dark:text-neutral-900">
          <Plus size={15} strokeWidth={1.5} /> {actionLabel}
        </button>
      </div>
    </div>
  );
}

function ArchiveTree({ entities, onSelect, typeOf, selectedId }: { entities: Entity[]; onSelect: (id: string) => void; typeOf: (id: string) => { name: string; icon: string; color: string } | undefined; selectedId: string | null }) {
  const byParent = useMemo(() => {
    const m = new Map<string | null, Entity[]>();
    const ids = new Set(entities.map((e) => e.id));
    for (const e of entities) {
      const key = e.parentId && ids.has(e.parentId) ? e.parentId : null;
      if (!m.has(key)) m.set(key, []);
      m.get(key)!.push(e);
    }
    for (const list of m.values()) list.sort((a, b) => a.title.localeCompare(b.title, 'it'));
    return m;
  }, [entities]);

  const render = (pid: string | null, depth: number, seen: Set<string>): React.ReactNode[] => (byParent.get(pid) || []).flatMap((e): React.ReactNode[] => {
    if (seen.has(e.id)) return [];
    const ty = typeOf(e.typeId);
    const row = (
      <button key={e.id} type="button" onClick={() => onSelect(e.id)} className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-black/[0.04] dark:hover:bg-white/[0.05] ${selectedId === e.id ? 'bg-violet-500/[0.08]' : ''}`} style={{ marginLeft: depth * 22 }}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${ty?.color || '#888'}1f`, color: ty?.color || '#888' }}><TypeIcon name={ty?.icon || 'FileText'} size={15} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-serif text-[15px] font-semibold leading-tight">{e.title}</span>
          <span className="block text-[11px] text-neutral-400">{ty?.name} · {e.status}{e.infobox[0]?.value ? ` · ${e.infobox[0].key}: ${e.infobox[0].value}` : ''}</span>
        </span>
        {isStub(e) && <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">incompleta</span>}
      </button>
    );
    return [row, ...render(e.id, depth + 1, new Set([...seen, e.id]))];
  });
  return <div>{render(null, 0, new Set())}</div>;
}
