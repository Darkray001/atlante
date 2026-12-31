import JSZip from 'jszip';
import type { World, EntityType, Entity, Story, Chapter, WorldSettings } from './types';
import { slugify, uid } from './types';
import { htmlToMarkdown, yamlScalar } from './utils';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface BackupPayload {
  app: string; version: number; exportedAt: string;
  worlds: World[]; entityTypes: EntityType[]; entities: Entity[]; stories: Story[]; chapters: Chapter[]; settings: WorldSettings[];
}

export function buildBackup(data: BackupPayload): string {
  return JSON.stringify(data, null, 2);
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}
export function downloadText(text: string, filename: string, type = 'application/json') {
  download(new Blob([text], { type }), filename);
}

function frontmatter(e: Entity, typeName: string, parentTitle?: string): string {
  const lines: string[] = ['---'];
  lines.push(`title: ${yamlScalar(e.title)}`);
  lines.push(`type: ${yamlScalar(typeName)}`);
  lines.push(`atlante_type: ${yamlScalar(typeName)}`);
  if (e.aliases.length) lines.push(`aliases: [${e.aliases.map((a) => yamlScalar(a)).join(', ')}]`);
  if (e.tags.length) lines.push(`tags: [${e.tags.map((t) => yamlScalar(t)).join(', ')}]`);
  lines.push(`status: ${yamlScalar(e.status)}`);
  if (parentTitle) lines.push(`parent: ${yamlScalar(parentTitle)}`);
  if (e.infobox.length) {
    lines.push('infobox:');
    for (const r of e.infobox) lines.push(`  ${yamlScalar(r.key)}: ${yamlScalar(r.value || '')}`);
  }
  lines.push(`created: ${new Date(e.createdAt).toISOString().slice(0, 10)}`);
  lines.push(`updated: ${new Date(e.updatedAt).toISOString().slice(0, 10)}`);
  lines.push('---');
  return lines.join('\n');
}

export async function exportWorldZip(world: World, types: EntityType[], entities: Entity[], stories: Story[], chapters: Chapter[]): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder(`atlante-${world.slug}`) ?? zip;
  const byId = new Map(entities.map((e) => [e.id, e]));
  const typeById = new Map(types.map((t) => [t.id, t]));
  const used = new Map<string, number>();
  const uniq = (base: string) => {
    const n = (used.get(base) || 0) + 1; used.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
  for (const e of [...entities].sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, 'it'))) {
    const typeName = typeById.get(e.typeId)?.name || 'Schede';
    const folder = root.folder(slugify(typeName)) ?? root;
    const fname = uniq(slugify(e.title) || 'scheda') + '.md';
    const parentTitle = e.parentId ? byId.get(e.parentId)?.title : undefined;
    const md = `# ${e.title}\n\n${frontmatter(e, typeName, parentTitle)}\n\n${htmlToMarkdown(e.body)}`;
    folder.file(fname, md);
  }
  const storyFolder = root.folder('Storie') ?? root;
  for (const s of [...stories].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const sf = storyFolder.folder(slugify(s.title)) ?? storyFolder;
    for (const c of chapters.filter((x) => x.storyId === s.id).sort((a, b) => a.sortOrder - b.sortOrder)) {
      const fname = uniq(slugify(c.title) || 'capitolo') + '.md';
      const head = ['---', `title: ${yamlScalar(c.title)}`, `story: ${yamlScalar(s.title)}`, `part: ${yamlScalar(c.partTitle || '')}`, `status: ${yamlScalar(c.status)}`, `timeline: ${yamlScalar(c.timeline || '')}`, '---'].join('\n');
      sf.file(fname, `# ${c.title}\n\n${head}\n\n${htmlToMarkdown(c.body)}`);
    }
  }
  // Indice
  const index = [`# ${world.name}`, '', '## Indice delle schede', ''];
  for (const t of types) {
    const list = entities.filter((e) => e.typeId === t.id);
    if (!list.length) continue;
    index.push(`### ${t.name}`, '');
    for (const e of list.sort((a, b) => a.title.localeCompare(b.title, 'it'))) index.push(`- [[${e.title}]] — ${e.status}`);
    index.push('');
  }
  root.file('Indice.md', index.join('\n'));
  const blob = await zip.generateAsync({ type: 'blob' });
  download(blob, `atlante-${world.slug}.zip`);
}

const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const numOr = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
function dedupe<T extends { id: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((x) => { if (!x.id || seen.has(x.id)) return false; seen.add(x.id); return true; });
}
const ENTITY_STATUS_SET = new Set(['Bozza', 'In corso', 'Canonico', 'Da rivedere']);
const CHAPTER_STATUS_SET = new Set(['Scaletta', 'Prima stesura', 'Revisione', 'Definitivo']);

/** Coerce an untrusted/legacy backup into complete records so the UI never meets undefined fields. */
export function parseBackup(text: string): BackupPayload {
  const data = JSON.parse(text) as BackupPayload;
  if (!data || !Array.isArray(data.worlds)) throw new Error('File non valido: manca la struttura Atlante®.');
  const now = Date.now();
  const worlds: World[] = dedupe((data.worlds || []).map((w) => {
    const name = String(w?.name || 'Mondo importato');
    return {
      id: String(w?.id || uid()), name, slug: String(w?.slug || slugify(name)),
      createdAt: numOr(w?.createdAt, now), updatedAt: numOr(w?.updatedAt, now),
    };
  }));
  const entityTypes: EntityType[] = dedupe((data.entityTypes || []).map((x, i) => ({
    id: String(x?.id || uid()), worldId: String(x?.worldId || worlds[0]?.id || ''),
    name: String(x?.name || 'Tipo'), icon: String(x?.icon || 'FileText'), color: String(x?.color || '#888888'),
    fields: strArr(x?.fields), builtin: !!x?.builtin, sortOrder: numOr(x?.sortOrder, i),
  })));
  const entities: Entity[] = dedupe((data.entities || []).map((e, i) => ({
    id: String(e?.id || uid()), worldId: String(e?.worldId || worlds[0]?.id || ''), typeId: String(e?.typeId || ''),
    title: String(e?.title || 'Senza titolo'), aliases: strArr(e?.aliases), tags: strArr(e?.tags),
    status: (ENTITY_STATUS_SET.has(String(e?.status)) ? e.status : 'Bozza') as Entity['status'],
    parentId: e?.parentId ? String(e.parentId) : null,
    infobox: (Array.isArray(e?.infobox) ? e.infobox : []).map((r) => ({
      id: String(r?.id || uid()), key: String(r?.key || ''), value: String(r?.value || ''),
      entityId: r?.entityId ? String(r.entityId) : null,
    })),
    body: String(e?.body || ''), ignoredNames: strArr(e?.ignoredNames),
    sortOrder: numOr(e?.sortOrder, i), cover: e?.cover ? String(e.cover) : null,
    createdAt: numOr(e?.createdAt, now), updatedAt: numOr(e?.updatedAt, now),
  })));
  const stories: Story[] = dedupe((data.stories || []).map((s, i) => ({
    id: String(s?.id || uid()), worldId: String(s?.worldId || worlds[0]?.id || ''),
    title: String(s?.title || 'Storia senza titolo'), sortOrder: numOr(s?.sortOrder, i),
    createdAt: numOr(s?.createdAt, now), updatedAt: numOr(s?.updatedAt, now),
  })));
  const chapters: Chapter[] = dedupe((data.chapters || []).map((c, i) => ({
    id: String(c?.id || uid()), worldId: String(c?.worldId || worlds[0]?.id || ''), storyId: String(c?.storyId || ''),
    partTitle: String(c?.partTitle || ''), title: String(c?.title || 'Capitolo senza titolo'),
    body: String(c?.body || ''), synopsis: String(c?.synopsis || ''),
    status: (CHAPTER_STATUS_SET.has(String(c?.status)) ? c.status : 'Scaletta') as Chapter['status'],
    povEntityId: c?.povEntityId ? String(c.povEntityId) : null,
    locationEntityId: c?.locationEntityId ? String(c.locationEntityId) : null,
    timeline: String(c?.timeline || ''), targetWords: numOr(c?.targetWords, 0),
    ignoredNames: strArr(c?.ignoredNames), sortOrder: numOr(c?.sortOrder, i),
    createdAt: numOr(c?.createdAt, now), updatedAt: numOr(c?.updatedAt, now),
  })));
  const seenSettings = new Set<string>();
  const settings: WorldSettings[] = (data.settings || []).filter((s) => {
    const id = String(s?.worldId || '');
    if (!id || seenSettings.has(id)) return false;
    seenSettings.add(id);
    return true;
  }).map((s) => ({
    worldId: String(s.worldId), ignoredNames: strArr(s?.ignoredNames),
    ollamaEnabled: !!s?.ollamaEnabled, ollamaEndpoint: String(s?.ollamaEndpoint || 'http://localhost:11434'),
    ollamaModel: String(s?.ollamaModel || 'llama3.1'),
  }));
  return {
    app: 'atlante', version: data.version || 1, exportedAt: data.exportedAt || new Date().toISOString(),
    worlds, entityTypes, entities, stories, chapters, settings,
  };
}
