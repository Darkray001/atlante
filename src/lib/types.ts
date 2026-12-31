export type EntityStatus = 'Bozza' | 'In corso' | 'Canonico' | 'Da rivedere';
export type ChapterStatus = 'Scaletta' | 'Prima stesura' | 'Revisione' | 'Definitivo';
export type SortMode = 'manuale' | 'az' | 'za' | 'modifica' | 'creazione' | 'menzioni' | 'stato';
export type MondoView = 'scheda' | 'indice' | 'albero' | 'mappa';
export type ThemeMode = 'light' | 'dark' | 'sistema';

export interface World { id: string; name: string; slug: string; createdAt: number; updatedAt: number; }
export interface EntityType { id: string; worldId: string; name: string; icon: string; color: string; fields: string[]; builtin: boolean; sortOrder: number; }
export interface InfoboxRow { id: string; key: string; value: string; entityId: string | null; }
export interface Entity {
  id: string; worldId: string; typeId: string; title: string; aliases: string[]; tags: string[];
  status: EntityStatus; parentId: string | null; infobox: InfoboxRow[]; body: string;
  ignoredNames: string[]; sortOrder: number; cover: string | null; createdAt: number; updatedAt: number;
}
export interface Story { id: string; worldId: string; title: string; sortOrder: number; createdAt: number; updatedAt: number; }
export interface Chapter {
  id: string; worldId: string; storyId: string; partTitle: string; title: string; body: string;
  synopsis: string; status: ChapterStatus; povEntityId: string | null; locationEntityId: string | null;
  timeline: string; targetWords: number; ignoredNames: string[]; sortOrder: number; createdAt: number; updatedAt: number;
}
export interface WorldSettings {
  worldId: string; ignoredNames: string[]; ollamaEnabled: boolean; ollamaEndpoint: string; ollamaModel: string;
}
export const ENTITY_STATUSES: EntityStatus[] = ['Bozza', 'In corso', 'Canonico', 'Da rivedere'];
export const CHAPTER_STATUSES: ChapterStatus[] = ['Scaletta', 'Prima stesura', 'Revisione', 'Definitivo'];
export const uid = (): string => {
  const c = (globalThis as unknown as { crypto?: Crypto }).crypto;
  if (c && 'randomUUID' in c) return c.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};
export const slugify = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mondo';
