import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent, Extension, Mark, type Editor as TiptapEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableCell } from '@tiptap/extension-table-cell';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import {
  Bold, Italic, Heading2, Heading3, Quote, List, ListOrdered, Table2, Minus, Image as ImageIcon, AtSign, Lightbulb, Type,
  SpellCheck } from 'lucide-react';
import type { Entity } from '../lib/types';
import { escapeRegExp } from '../lib/utils';

export interface DecoName { name: string; entityId: string | null; kind: 'known' | 'new'; }

const EntityMention = Mark.create({
  name: 'entityMention',
  inclusive: false,
  addAttributes() {
    return {
      entityId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-entity-id'),
        renderHTML: (attrs) => (attrs.entityId ? { 'data-entity-id': attrs.entityId } : {}),
      },
    };
  },
  parseHTML() { return [{ tag: 'span[data-entity-id]' }]; },
  renderHTML({ HTMLAttributes }) { return ['span', { ...HTMLAttributes, class: 'entity-link' }, 0]; },
});

interface DecoStorage { names: DecoName[]; enabled: boolean; onSelect: ((name: string, entityId: string | null) => void) | null; }
const decoKey = new PluginKey('atlante-entity-decorations');

function computeDecos(state: EditorState, storage: DecoStorage): DecorationSet {
  if (!storage.enabled || !storage.names.length) return DecorationSet.empty;
  const decos: Decoration[] = [];
  const sorted = [...storage.names].sort((a, b) => b.name.length - a.name.length);
  state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return true;
    if (node.marks.some((mk) => mk.type.name === 'entityMention' || mk.type.name === 'link')) return true;
    const text = node.text;
    const taken: Array<[number, number]> = [];
    for (const dn of sorted) {
      if (!dn.name || dn.name.length < 2) continue;
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(dn.name)}(?![\\p{L}\\p{N}])`, 'giu');
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        const s = m.index; const e = s + m[0].length;
        if (taken.some(([a, b]) => s < b && a < e)) continue;
        taken.push([s, e]);
        decos.push(Decoration.inline(pos + s, pos + e, {
          class: dn.kind === 'known' ? 'entity-deco-known' : 'entity-deco-new',
          'data-entity-name': dn.name, 'data-entity-id': dn.entityId || '',
          title: dn.kind === 'known' ? 'Scheda esistente — clicca per aprire o collegare' : 'Nuova entità rilevata — clicca per creare la scheda',
        }));
      }
    }
    return true;
  });
  return DecorationSet.create(state.doc, decos);
}

const EntityDecorations = Extension.create<DecoStorage>({
  name: 'entityDecorations',
  addStorage() { return { names: [], enabled: true, onSelect: null } as DecoStorage; },
  addCommands() {
    return {
      refreshEntityDecorations:
        () =>
        ({ tr, dispatch, state }: { tr: Transaction; dispatch: ((tr: Transaction) => void) | undefined; state: EditorState }) => {
          if (dispatch) dispatch(tr.setMeta(decoKey, 'refresh'));
          void state;
          return true;
        },
    } as never;
  },
  addProseMirrorPlugins() {
    const storage = this.storage as DecoStorage;
    return [
      new Plugin({
        key: decoKey,
        state: {
          init: (_cfg, state) => computeDecos(state, storage),
          apply: (tr, old, _oldState, newState) => {
            if (tr.docChanged || tr.getMeta(decoKey) === 'refresh') return computeDecos(newState, storage);
            return old;
          },
        },
        props: {
          decorations(state) { return this.getState(state) || DecorationSet.empty; },
          handleClick(_view, _pos, event) {
            const t = event.target as HTMLElement | null;
            const el = t?.closest?.('.entity-deco-known,.entity-deco-new') as HTMLElement | null;
            if (el && storage.onSelect) {
              storage.onSelect(el.dataset.entityName || el.textContent || '', el.dataset.entityId || null);
              return true;
            }
            return false;
          },
        },
      }),
    ];
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> { entityDecorations: { refreshEntityDecorations: () => ReturnType; }; }
}

interface MenuState { kind: '/' | '@'; query: string; from: number; to: number; }

const SLASH_COMMANDS: Array<{ id: string; label: string; hint: string; icon: React.ReactNode }> = [
  { id: 'h2', label: 'Titolo 2', hint: 'Intestazione grande', icon: <Heading2 size={15} strokeWidth={1.5} /> },
  { id: 'h3', label: 'Titolo 3', hint: 'Intestazione piccola', icon: <Heading3 size={15} strokeWidth={1.5} /> },
  { id: 'p', label: 'Paragrafo', hint: 'Testo normale', icon: <Type size={15} strokeWidth={1.5} /> },
  { id: 'quote', label: 'Citazione', hint: 'Blocco citato', icon: <Quote size={15} strokeWidth={1.5} /> },
  { id: 'callout', label: 'Riquadro nota', hint: 'Riquadro evidenziato', icon: <Lightbulb size={15} strokeWidth={1.5} /> },
  { id: 'bullet', label: 'Elenco puntato', hint: 'Punti elenco', icon: <List size={15} strokeWidth={1.5} /> },
  { id: 'ordered', label: 'Elenco numerato', hint: 'Punti numerati', icon: <ListOrdered size={15} strokeWidth={1.5} /> },
  { id: 'divider', label: 'Divisore di scena', hint: '* * *', icon: <Minus size={15} strokeWidth={1.5} /> },
  { id: 'table', label: 'Tabella', hint: 'Griglia 3×3', icon: <Table2 size={15} strokeWidth={1.5} /> },
  { id: 'image', label: 'Immagine', hint: 'Da file locale', icon: <ImageIcon size={15} strokeWidth={1.5} /> },
  { id: 'mention', label: 'Menziona entità', hint: 'Collega una scheda con @', icon: <AtSign size={15} strokeWidth={1.5} /> },
];

interface Props {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  entities: Entity[];
  decoNames: DecoName[];
  decoEnabled: boolean;
  onDecoClick: (name: string, entityId: string | null) => void;
  onPeek: (entityId: string) => void;
  initialCursor?: number | null;
  onSelectionChange?: (pos: number) => void;
  compact?: boolean;
  fontMode?: 'editoriale' | 'sistema' | 'macchina';
  fontSize?: 'piccolo' | 'medio' | 'grande';
  measure?: 'stretta' | 'bilanciata' | 'ampia';
  onFontPrefsChange?: (patch: Partial<{ fontMode: 'editoriale' | 'sistema' | 'macchina'; fontSize: 'piccolo' | 'medio' | 'grande'; measure: 'stretta' | 'bilanciata' | 'ampia' }>) => void;
  spellcheck?: boolean;
  onToggleSpellcheck?: () => void;
}

export default function Editor({ value, onChange, placeholder, entities, decoNames, decoEnabled, onDecoClick, onPeek, initialCursor, onSelectionChange, compact, spellcheck = true, onToggleSpellcheck, fontMode = 'editoriale', fontSize = 'medio', measure = 'bilanciata', onFontPrefsChange }: Props) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [fontOpen, setFontOpen] = useState(false);
  const lastEmitted = useRef<string>('');
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingPos = useRef<number | null>(null);
  const decoCb = useRef(onDecoClick);
  decoCb.current = onDecoClick;
  const selCb = useRef(onSelectionChange);
  selCb.current = onSelectionChange;
  const initialCursorVal = useRef(initialCursor);
  if (initialCursorVal.current === undefined || initialCursorVal.current === null) initialCursorVal.current = initialCursor ?? null;
  const menuRef = useRef<MenuState | null>(null);
  menuRef.current = menu;

  const detectMenu = useCallback((editor: TiptapEditor) => {
    const { state, view } = editor;
    const $pos = state.selection.$from;
    if ($pos.parent.type.name !== 'paragraph' && $pos.parent.type.name !== 'heading' && $pos.parent.type.name !== 'listItem') { setMenu(null); return; }
    const before = $pos.parent.textBetween(0, $pos.parentOffset, '', ' ');
    const slashIdx = before.lastIndexOf('/');
    const atIdx = before.lastIndexOf('@');
    const idx = Math.max(slashIdx, atIdx);
    if (idx === -1) { setMenu(null); return; }
    const trigger = before[idx];
    const query = before.slice(idx + 1);
    const prevChar = idx === 0 ? '' : before[idx - 1];
    if (idx > 0 && !/\s/.test(prevChar)) { setMenu(null); return; }
    if (trigger === '/' && /[^a-zà-ùA-ZÀ-Ù0-9 ]/.test(query)) { setMenu(null); return; }
    if (trigger === '/' && query.includes(' ')) { setMenu(null); return; }
    const cursorPos = $pos.pos;
    void view;
    setMenu({ kind: trigger as '/' | '@', query, from: cursorPos - query.length - 1, to: cursorPos });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const familyClass = fontMode === 'sistema' ? 'font-sistema' : fontMode === 'macchina' ? 'font-macchina' : 'font-editoriale';
  const sizeClass =
    fontMode === 'sistema'
      ? (fontSize === 'piccolo' ? 'text-[0.9rem]' : fontSize === 'grande' ? 'text-[1.09rem]' : 'text-[0.98rem]')
      : fontMode === 'macchina'
        ? (fontSize === 'piccolo' ? 'text-[0.82rem]' : fontSize === 'grande' ? 'text-[1rem]' : 'text-[0.9rem]')
        : (fontSize === 'piccolo' ? 'text-[1.02rem]' : fontSize === 'grande' ? 'text-[1.26rem]' : 'text-[1.13rem]');

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Placeholder.configure({ placeholder: placeholder || 'Inizia a scrivere…' }),
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: null as unknown as string } }),
      Image.configure({ inline: false }),
      Table.configure({ resizable: true }),
      TableRow, TableHeader, TableCell,
      EntityMention,
      EntityDecorations,
    ],
    content: value || '<p></p>',
    editorProps: {
      handleKeyDown: (_view, event) => {
        if (event.key === 'Escape' && menuRef.current) { setMenu(null); return true; }
        return false;
      },
      attributes: { class: `prose-atlante focus:outline-none ${familyClass} ${sizeClass} ${compact ? '' : 'min-h-[46vh]'} pb-24`, spellcheck: spellcheck ? 'true' : 'false', lang: 'it' },
      handleClick(_view, _pos, event) {
        const t = event.target as HTMLElement | null;
        const el = t?.closest?.('[data-entity-id]') as HTMLElement | null;
        if (el && el.classList.contains('entity-link') && (event.metaKey || event.ctrlKey || event.altKey)) {
          onPeek(el.dataset.entityId as string);
          return true;
        }
        return false;
      },
    },
    onCreate({ editor: ed }) {
      const st = ed.storage.entityDecorations as DecoStorage;
      st.onSelect = (name, id) => decoCb.current(name, id);
      lastEmitted.current = ed.getHTML();
      const pos = initialCursorVal.current;
      if (pos !== null && pos !== undefined && pos > 0) {
        try { ed.commands.focus(Math.min(pos, ed.state.doc.content.size - 1), { scrollIntoView: false }); } catch { /* doc shorter than remembered cursor */ }
      }
    },
    onUpdate({ editor: ed }) {
      const html = ed.getHTML();
      lastEmitted.current = html;
      onChange(html);
      detectMenu(ed);
    },
    onSelectionUpdate({ editor: ed }) { detectMenu(ed); selCb.current?.(ed.state.selection.from); },
  });

  useEffect(() => {
    if (!editor) return;
    editor.view.dom.setAttribute('spellcheck', spellcheck ? 'true' : 'false');
    editor.view.dom.setAttribute('lang', 'it');
  }, [editor, spellcheck]);

  useEffect(() => {
    if (!editor) return;
    const st = editor.storage.entityDecorations as DecoStorage;
    if (st) { st.names = decoNames; st.enabled = decoEnabled; st.onSelect = (n, id) => decoCb.current(n, id); }
    editor.commands.refreshEntityDecorations();
  }, [editor, decoNames, decoEnabled]);

  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    if (value !== current && value !== lastEmitted.current) {
      const from = editor.state.selection.from;
      editor.commands.setContent(value || '<p></p>', false);
      try { editor.chain().focus(Math.min(from, editor.state.doc.content.size - 1)).run(); } catch { /* noop */ }
      lastEmitted.current = editor.getHTML();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, value]);

  const runSlash = (id: string) => {
    if (!editor || !menu) return;
    const chain = editor.chain().focus().deleteRange({ from: menu.from, to: menu.to });
    setMenu(null);
    switch (id) {
      case 'h2': chain.setHeading({ level: 2 }).run(); break;
      case 'h3': chain.setHeading({ level: 3 }).run(); break;
      case 'p': chain.setParagraph().run(); break;
      case 'quote': chain.toggleBlockquote().run(); break;
      case 'callout': chain.insertContent('<blockquote><p><strong>Nota.</strong> </p></blockquote><p></p>').run(); break;
      case 'bullet': chain.toggleBulletList().run(); break;
      case 'ordered': chain.toggleOrderedList().run(); break;
      case 'divider': chain.insertContent('<hr><p></p>').run(); break;
      case 'table': chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); break;
      case 'image': pendingPos.current = menu.from; chain.run(); fileRef.current?.click(); break;
      case 'mention': chain.insertContent('@').run(); break;
      default: chain.run();
    }
    editor.commands.focus('end');
  };

  const insertMention = (e: Entity) => {
    if (!editor || !menu) return;
    editor.chain().focus().deleteRange({ from: menu.from, to: menu.to })
      .insertContent({ type: 'text', text: e.title, marks: [{ type: 'entityMention', attrs: { entityId: e.id } }] })
      .insertContent(' ').run();
    setMenu(null);
  };

  const filteredSlash = SLASH_COMMANDS.filter((c) => !menu?.query || c.label.toLowerCase().includes(menu.query.toLowerCase()));
  const filteredEntities = menu?.kind === '@'
    ? entities.filter((e) => !menu.query || e.title.toLowerCase().includes(menu.query.toLowerCase()) || e.aliases.some((a) => a.toLowerCase().includes(menu.query.toLowerCase()))).slice(0, 8)
    : [];

  const tbBtn = 'flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 transition hover:bg-black/[0.06] hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-neutral-100';

  return (
    <div className="relative" onMouseDown={(e) => { if ((e.target as HTMLElement).closest('.entity-link')) { /* ctrl handled in pm */ } }}>
      <div className="sticky top-2 z-20 mx-auto mb-3 flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-[var(--hairline)] bg-[var(--sheet)] px-1.5 py-1 shadow-md">
        <button type="button" className={tbBtn} title="Grassetto" onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().toggleBold().run(); }}><Bold size={15} strokeWidth={1.5} /></button>
        <button type="button" className={tbBtn} title="Corsivo" onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().toggleItalic().run(); }}><Italic size={15} strokeWidth={1.5} /></button>
        <span className="mx-1 h-4 w-px bg-[#EAE6DF] dark:bg-[#2C2B28]" />
        <button type="button" className={tbBtn} title="Titolo 2" onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().toggleHeading({ level: 2 }).run(); }}><Heading2 size={15} strokeWidth={1.5} /></button>
        <button type="button" className={tbBtn} title="Titolo 3" onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().toggleHeading({ level: 3 }).run(); }}><Heading3 size={15} strokeWidth={1.5} /></button>
        <button type="button" className={tbBtn} title="Citazione" onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().toggleBlockquote().run(); }}><Quote size={15} strokeWidth={1.5} /></button>
        <span className="mx-1 h-4 w-px bg-[#EAE6DF] dark:bg-[#2C2B28]" />
        <button type="button" className={tbBtn} title="Elenco puntato" onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().toggleBulletList().run(); }}><List size={15} strokeWidth={1.5} /></button>
        <button type="button" className={tbBtn} title="Elenco numerato" onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().toggleOrderedList().run(); }}><ListOrdered size={15} strokeWidth={1.5} /></button>
        <button type="button" className={tbBtn} title="Tabella" onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); }}><Table2 size={15} strokeWidth={1.5} /></button>
        <button type="button" className={tbBtn} title="Divisore di scena" onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().insertContent('<hr><p></p>').run(); }}><Minus size={15} strokeWidth={1.5} /></button>
        <button type="button" className={tbBtn} title="Immagine" onMouseDown={(e) => { e.preventDefault(); pendingPos.current = editor?.state.selection.from ?? null; fileRef.current?.click(); }}><ImageIcon size={15} strokeWidth={1.5} /></button>
        <button type="button" className={tbBtn} title="Menziona entità (@)" onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().insertContent('@').run(); }}><AtSign size={15} strokeWidth={1.5} /></button>
        <button type="button" className={tbBtn + (spellcheck ? '' : ' opacity-45')} title={spellcheck ? 'Verifica ortografica attiva (macOS): clic per disattivare' : 'Verifica ortografica disattivata: clic per attivare'} onMouseDown={(e) => { e.preventDefault(); onToggleSpellcheck?.(); }}><SpellCheck size={15} strokeWidth={1.5} /></button>
        <div className="relative">
          <button type="button" className={tbBtn + (fontOpen ? ' bg-black/[0.06] dark:bg-white/[0.08]' : '')} title="Tipografia: famiglia, dimensione e larghezza di lettura" onMouseDown={(e) => { e.preventDefault(); setFontOpen((o) => !o); }}><Type size={15} strokeWidth={1.5} /></button>
          {fontOpen && (
            <>
              <div className="fixed inset-0 z-10" onMouseDown={() => setFontOpen(false)} />
              <div className="tk-pop anim-pop absolute right-0 top-[calc(100%+6px)] z-20 w-72 rounded-2xl bg-[var(--sheet)] p-3 text-neutral-700 dark:text-neutral-200" onMouseDown={(e) => e.stopPropagation()}>
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400"><Type size={12} strokeWidth={1.5} /> Tipografia</p>
                {([
                  ['Famiglia', [['editoriale', 'Editoriale'], ['sistema', 'Sistema'], ['macchina', 'Macchina']] as Array<[string, string]>, fontMode, (v: string) => onFontPrefsChange?.({ fontMode: v as 'editoriale' | 'sistema' | 'macchina' })],
                  ['Dimensione', [['piccolo', 'Piccolo'], ['medio', 'Medio'], ['grande', 'Grande']] as Array<[string, string]>, fontSize, (v: string) => onFontPrefsChange?.({ fontSize: v as 'piccolo' | 'medio' | 'grande' })],
                  ['Larghezza lettura', [['stretta', 'Stretta 62ch'], ['bilanciata', 'Bilanciata 70ch'], ['ampia', 'Ampia 80ch']] as Array<[string, string]>, measure, (v: string) => onFontPrefsChange?.({ measure: v as 'stretta' | 'bilanciata' | 'ampia' })],
                ] as Array<[string, Array<[string, string]>, string, (v: string) => void]>).map(([label, options, current, apply]) => (
                  <div key={label} className="mb-2.5 last:mb-0">
                    <span className="mb-1 block text-[11px] font-medium text-neutral-400">{label}</span>
                    <div className="flex rounded-lg bg-black/[0.045] p-0.5 dark:bg-white/[0.06]">
                      {options.map(([v, labelOpt]) => (
                        <button key={v} type="button" aria-pressed={current === v} onMouseDown={(e) => { e.preventDefault(); apply(v); }}
                          className={`flex-1 rounded-md px-1.5 py-1 text-[11px] font-medium transition ${current === v ? 'bg-white text-neutral-800 shadow-sm dark:bg-[#2A2A27] dark:text-neutral-100' : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'}`}>
                          {labelOpt}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <span className="ml-auto hidden font-mono text-[11px] text-neutral-400 lg:block">/ comandi · @ entità · ⌘/Ctrl+clic per l’anteprima</span>
      </div>

      <EditorContent editor={editor} className="pt-5" />

      {menu && menu.kind === '/' && filteredSlash.length > 0 && (
        <div className="pop-in absolute left-0 top-16 z-30 w-72 overflow-hidden rounded-xl border border-[#EAE6DF] bg-white shadow-xl dark:border-[#2C2B28] dark:bg-[#1C1C1A]">
          <p className="border-b border-[#EAE6DF] px-3.5 py-2 font-mono text-[11px] uppercase tracking-wide text-neutral-400 dark:border-[#2C2B28]">Inserisci blocco</p>
          {filteredSlash.map((c) => (
            <button key={c.id} type="button" onMouseDown={(e) => { e.preventDefault(); runSlash(c.id); }} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-black/[0.04] dark:hover:bg-white/[0.06]">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/[0.05] dark:bg-white/[0.07]">{c.icon}</span>
              <span className="min-w-0"><span className="block text-sm font-medium">{c.label}</span><span className="block text-xs text-neutral-400">{c.hint}</span></span>
            </button>
          ))}
        </div>
      )}
      {menu && menu.kind === '@' && (
        <div className="pop-in absolute left-0 top-16 z-30 w-80 overflow-hidden rounded-xl border border-[#EAE6DF] bg-white shadow-xl dark:border-[#2C2B28] dark:bg-[#1C1C1A]">
          <p className="border-b border-[#EAE6DF] px-3.5 py-2 font-mono text-[11px] uppercase tracking-wide text-neutral-400 dark:border-[#2C2B28]">Collega una scheda del Mondo</p>
          {filteredEntities.length === 0 && <p className="px-3.5 py-3 text-sm text-neutral-400">Nessuna scheda trovata. Crea prima l’entità nel Mondo.</p>}
          {filteredEntities.map((en) => (
            <button key={en.id} type="button" onMouseDown={(e) => { e.preventDefault(); insertMention(en); }} className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-black/[0.04] dark:hover:bg-white/[0.06]">
              <AtSign size={13} strokeWidth={1.5} className="text-neutral-400" />
              <span className="truncate text-sm font-medium">{en.title}</span>
              {en.aliases[0] && <span className="truncate text-xs text-neutral-400">({en.aliases[0]})</span>}
            </button>
          ))}
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(ev) => {
        const f = ev.target.files?.[0]; ev.target.value = '';
        if (!f || !editor) return;
        const r = new FileReader();
        r.onload = () => { editor.chain().focus(pendingPos.current ?? undefined).setImage({ src: String(r.result) }).run(); };
        r.readAsDataURL(f);
      }} />
    </div>
  );
}
