import Dexie, { type Table } from 'dexie';
import type { World, EntityType, Entity, Story, Chapter, WorldSettings } from './types';

export interface OllamaCacheRow {
  hash: string;
  suggestedType: string;
  summary: string;
  aliases: string[];
  updatedAt: number;
}

class AtlanteDB extends Dexie {
  worlds!: Table<World, string>;
  entityTypes!: Table<EntityType, string>;
  entities!: Table<Entity, string>;
  stories!: Table<Story, string>;
  chapters!: Table<Chapter, string>;
  settings!: Table<WorldSettings, string>;
  ollamaCache!: Table<OllamaCacheRow, string>;
  constructor() {
    super('atlante-db');
    this.version(1).stores({
      worlds: 'id, slug, updatedAt',
      entityTypes: 'id, worldId, sortOrder',
      entities: 'id, worldId, typeId, parentId, status, sortOrder, updatedAt',
      stories: 'id, worldId, sortOrder',
      chapters: 'id, worldId, storyId, sortOrder, updatedAt',
      settings: 'worldId',
    });
    // v2: cache contenuti dei suggerimenti Ollama (hash -> suggestione), additiva.
    this.version(2).stores({
      worlds: 'id, slug, updatedAt',
      entityTypes: 'id, worldId, sortOrder',
      entities: 'id, worldId, typeId, parentId, status, sortOrder, updatedAt',
      stories: 'id, worldId, sortOrder',
      chapters: 'id, worldId, storyId, sortOrder, updatedAt',
      settings: 'worldId',
      ollamaCache: 'hash, updatedAt',
    });
  }
}
export const db = new AtlanteDB();
