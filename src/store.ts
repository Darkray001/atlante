import { create } from 'zustand';
import { db } from './lib/db';
import type { World, EntityType, Entity, Story, Chapter, WorldSettings, ThemeMode } from './lib/types';
import { uid, slugify } from './lib/types';
import { seedAll, freshWorld } from './lib/seed';

interface State {
  loaded: boolean;
  worlds: World[]; activeWorldId: string | null;
  entityTypes: EntityType[]; entities: Entity[]; stories: Story[]; chapters: Chapter[];
  settings: Record<string, WorldSettings>;
  theme: ThemeMode;
  saveStatus: 'saved' | 'saving';
  linkedDirName: string | null;

  load: () => Promise<void>;
  setTheme: (t: ThemeMode) => void;
  setSaveStatus: (s: 'saved' | 'saving') => void;
  setLinkedDirName: (n: string | null) => void;

  createWorld: (name: string) => Promise<World>;
  renameWorld: (id: string, name: string) => Promise<void>;
  deleteWorld: (id: string) => Promise<void>;
  setActiveWorld: (id: string) => void;

  updateType: (id: string, patch: Partial<EntityType>) => Promise<void>;
  createType: (data: Omit<EntityType, 'id' | 'worldId' | 'sortOrder' | 'builtin'>) => Promise<EntityType>;
  deleteType: (id: string) => Promise<void>;

  createEntity: (data: Partial<Entity> & Pick<Entity, 'title' | 'typeId'>) => Promise<Entity>;
  updateEntity: (id: string, patch: Partial<Entity>, opts?: { debounce?: boolean }) => void;
  deleteEntity: (id: string) => Promise<void>;
  moveEntity: (id: string, dir: 1 | -1) => Promise<void>;
  reorderEntities: (orderedIds: string[]) => Promise<void>;

  createStory: (title: string) => Promise<Story>;
  updateStory: (id: string, patch: Partial<Story>) => Promise<void>;
  deleteStory: (id: string) => Promise<void>;
  reorderStories: (orderedIds: string[]) => Promise<void>;

  createChapter: (storyId: string, title?: string) => Promise<Chapter>;
  updateChapter: (id: string, patch: Partial<Chapter>, opts?: { debounce?: boolean }) => void;
  deleteChapter: (id: string) => Promise<void>;
  reorderChapters: (orderedIds: string[]) => Promise<void>;

  updateSettings: (patch: Partial<WorldSettings>) => Promise<void>;
  addIgnoredGlobal: (name: string) => Promise<void>;

  importAll: (payload: { worlds: World[]; entityTypes: EntityType[]; entities: Entity[]; stories: Story[]; chapters: Chapter[]; settings: WorldSettings[] }) => Promise<void>;
}

const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const useStore = create<State>((set, get) => {
  const markSaving = () => set({ saveStatus: 'saving' });
  const markSaved = () => set({ saveStatus: 'saved' });

  const persistEntity = (e: Entity, debounce: boolean) => {
    markSaving();
    const key = `e:${e.id}`;
    const existing = saveTimers.get(key);
    if (existing) clearTimeout(existing);
    // Read the newest in-memory record at fire time: a debounced write can never
    // resurrect an older snapshot over a later edit (e.g. rapid document switching).
    const run = () => {
      saveTimers.delete(key);
      const latest = get().entities.find((x) => x.id === e.id) || e;
      void db.entities.put(latest).then(markSaved).catch(markSaved);
    };
    if (debounce) saveTimers.set(key, setTimeout(run, 400)); else run();
  };
  const persistChapter = (c: Chapter, debounce: boolean) => {
    markSaving();
    const key = `c:${c.id}`;
    const existing = saveTimers.get(key);
    if (existing) clearTimeout(existing);
    const run = () => {
      saveTimers.delete(key);
      const latest = get().chapters.find((x) => x.id === c.id) || c;
      void db.chapters.put(latest).then(markSaved).catch(markSaved);
    };
    if (debounce) saveTimers.set(key, setTimeout(run, 400)); else run();
  };

  return {
    loaded: false, worlds: [], activeWorldId: null, entityTypes: [], entities: [], stories: [], chapters: [],
    settings: {}, theme: ((localStorage.getItem('atlante-theme') as ThemeMode) || 'sistema'),
    saveStatus: 'saved', linkedDirName: null,

    load: async () => {
      let worlds = await db.worlds.toArray();
      if (!worlds.length) {
        const s = seedAll();
        await db.transaction('rw', [db.worlds, db.entityTypes, db.entities, db.stories, db.chapters, db.settings], async () => {
          await db.worlds.add(s.world);
          await db.entityTypes.bulkAdd(s.types);
          await db.entities.bulkAdd(s.entities);
          await db.stories.bulkAdd(s.stories);
          await db.chapters.bulkAdd(s.chapters);
          await db.settings.add(s.settings);
        });
        worlds = [s.world];
      }
      const [types, entities, stories, chapters, settings] = await Promise.all([
        db.entityTypes.toArray(), db.entities.toArray(), db.stories.toArray(), db.chapters.toArray(), db.settings.toArray(),
      ]);
      const active = localStorage.getItem('atlante-active-world');
      const activeId = worlds.some((w) => w.id === active) ? active : worlds[0].id;
      const settingsMap: Record<string, WorldSettings> = {};
      for (const s of settings) settingsMap[s.worldId] = s;
      set({ loaded: true, worlds, activeWorldId: activeId, entityTypes: types, entities, stories, chapters, settings: settingsMap });
    },

    setTheme: (theme) => { localStorage.setItem('atlante-theme', theme); set({ theme }); },
    setSaveStatus: (saveStatus) => set({ saveStatus }),
    setLinkedDirName: (linkedDirName) => set({ linkedDirName }),

    createWorld: async (name) => {
      const { world, types, settings } = freshWorld(name);
      await db.transaction('rw', db.worlds, db.entityTypes, db.settings, async () => {
        await db.worlds.add(world); await db.entityTypes.bulkAdd(types); await db.settings.add(settings);
      });
      set((st) => ({ worlds: [...st.worlds, world], entityTypes: [...st.entityTypes, ...types], settings: { ...st.settings, [world.id]: settings }, activeWorldId: world.id }));
      localStorage.setItem('atlante-active-world', world.id);
      return world;
    },
    renameWorld: async (id, name) => {
      const w = get().worlds.find((x) => x.id === id); if (!w) return;
      const next = { ...w, name, slug: slugify(name), updatedAt: Date.now() };
      await db.worlds.put(next);
      set((st) => ({ worlds: st.worlds.map((x) => (x.id === id ? next : x)) }));
    },
    deleteWorld: async (id) => {
      await db.transaction('rw', [db.worlds, db.entityTypes, db.entities, db.stories, db.chapters, db.settings], async () => {
        await db.worlds.delete(id);
        await db.entityTypes.where('worldId').equals(id).delete();
        await db.entities.where('worldId').equals(id).delete();
        await db.stories.where('worldId').equals(id).delete();
        await db.chapters.where('worldId').equals(id).delete();
        await db.settings.delete(id);
      });
      const worlds = get().worlds.filter((w) => w.id !== id);
      const active = worlds[0]?.id ?? null;
      if (active) localStorage.setItem('atlante-active-world', active);
      set((st) => ({
        worlds, activeWorldId: active,
        entityTypes: st.entityTypes.filter((t) => t.worldId !== id),
        entities: st.entities.filter((e) => e.worldId !== id),
        stories: st.stories.filter((s) => s.worldId !== id),
        chapters: st.chapters.filter((c) => c.worldId !== id),
      }));
    },
    setActiveWorld: (id) => { localStorage.setItem('atlante-active-world', id); set({ activeWorldId: id }); },

    updateType: async (id, patch) => {
      const t = get().entityTypes.find((x) => x.id === id); if (!t) return;
      const next = { ...t, ...patch }; await db.entityTypes.put(next);
      set((st) => ({ entityTypes: st.entityTypes.map((x) => (x.id === id ? next : x)) }));
    },
    createType: async (data) => {
      const wid = get().activeWorldId!; const max = Math.max(-1, ...get().entityTypes.filter((t) => t.worldId === wid).map((t) => t.sortOrder));
      const t: EntityType = { ...data, id: uid(), worldId: wid, sortOrder: max + 1, builtin: false };
      await db.entityTypes.add(t);
      set((st) => ({ entityTypes: [...st.entityTypes, t] }));
      return t;
    },
    deleteType: async (id) => {
      await db.entityTypes.delete(id);
      set((st) => ({ entityTypes: st.entityTypes.filter((t) => t.id !== id) }));
    },

    createEntity: async (data) => {
      const wid = get().activeWorldId!;
      const now = Date.now();
      const siblings = get().entities.filter((e) => e.worldId === wid && e.typeId === data.typeId);
      const e: Entity = {
        id: uid(), worldId: wid, title: data.title, typeId: data.typeId, aliases: data.aliases ?? [], tags: data.tags ?? [],
        status: data.status ?? 'Bozza', parentId: data.parentId ?? null,
        infobox: data.infobox ?? [], body: data.body ?? '<p></p>', ignoredNames: data.ignoredNames ?? [],
        sortOrder: data.sortOrder ?? siblings.length, cover: data.cover ?? null, createdAt: now, updatedAt: now,
      };
      await db.entities.add(e);
      set((st) => ({ entities: [...st.entities, e] }));
      return e;
    },
    updateEntity: (id, patch, opts) => {
      const e = get().entities.find((x) => x.id === id); if (!e) return;
      const safePatch: Partial<Entity> = { ...patch };
      if ('parentId' in safePatch) {
        // Anti-ciclo: mai sé stesso come padre, mai un discendente, mai un id inesistente.
        let pid = safePatch.parentId ?? null;
        if (pid === id) pid = null;
        else if (pid) {
          const byId = new Map(get().entities.map((x) => [x.id, x]));
          if (!byId.has(pid)) pid = null;
          else {
            const seen = new Set<string>();
            let cur: Entity | undefined = byId.get(pid);
            while (cur && !seen.has(cur.id)) {
              if (cur.id === id) { pid = null; break; }
              seen.add(cur.id);
              cur = cur.parentId ? byId.get(cur.parentId) : undefined;
            }
          }
        }
        safePatch.parentId = pid;
      }
      const next = { ...e, ...safePatch, updatedAt: Date.now() };
      set((st) => ({ entities: st.entities.map((x) => (x.id === id ? next : x)) }));
      persistEntity(next, opts?.debounce ?? false);
    },
    deleteEntity: async (id) => {
      await db.entities.delete(id);
      set((st) => ({ entities: st.entities.filter((e) => e.id !== id) }));
    },
    moveEntity: async (id, dir) => {
      const list = [...get().entities].filter((e) => e.worldId === get().activeWorldId).sort((a, b) => a.sortOrder - b.sortOrder);
      const idx = list.findIndex((e) => e.id === id);
      const other = list[idx + dir]; if (!other) return;
      const cur = list[idx];
      const a = { ...cur, sortOrder: other.sortOrder }; const b = { ...other, sortOrder: cur.sortOrder };
      await db.entities.bulkPut([a, b]);
      set((st) => ({ entities: st.entities.map((e) => (e.id === a.id ? a : e.id === b.id ? b : e)) }));
    },
    reorderEntities: async (orderedIds) => {
      const map = new Map(orderedIds.map((id, i) => [id, i]));
      const updated = get().entities.map((e) => (map.has(e.id) ? { ...e, sortOrder: map.get(e.id)! } : e));
      await db.entities.bulkPut(updated.filter((e) => map.has(e.id)));
      set({ entities: updated });
    },

    createStory: async (title) => {
      const wid = get().activeWorldId!; const now = Date.now();
      const s: Story = { id: uid(), worldId: wid, title, sortOrder: get().stories.filter((x) => x.worldId === wid).length, createdAt: now, updatedAt: now };
      await db.stories.add(s); set((st) => ({ stories: [...st.stories, s] })); return s;
    },
    updateStory: async (id, patch) => {
      const s = get().stories.find((x) => x.id === id); if (!s) return;
      const next = { ...s, ...patch }; await db.stories.put(next);
      set((st) => ({ stories: st.stories.map((x) => (x.id === id ? next : x)) }));
    },
    deleteStory: async (id) => {
      await db.transaction('rw', db.stories, db.chapters, async () => { await db.stories.delete(id); await db.chapters.where('storyId').equals(id).delete(); });
      set((st) => ({ stories: st.stories.filter((s) => s.id !== id), chapters: st.chapters.filter((c) => c.storyId !== id) }));
    },
    reorderStories: async (orderedIds) => {
      const map = new Map(orderedIds.map((id, i) => [id, i]));
      const updated = get().stories.map((s) => (map.has(s.id) ? { ...s, sortOrder: map.get(s.id)! } : s));
      await db.stories.bulkPut(updated.filter((s) => map.has(s.id))); set({ stories: updated });
    },

    createChapter: async (storyId, title) => {
      const wid = get().activeWorldId!; const now = Date.now();
      const siblings = get().chapters.filter((c) => c.storyId === storyId);
      const c: Chapter = {
        id: uid(), worldId: wid, storyId, partTitle: siblings[0]?.partTitle || '', title: title || `Capitolo ${siblings.length + 1}`,
        body: '<p></p>', synopsis: '', status: 'Scaletta', povEntityId: null, locationEntityId: null,
        timeline: '', targetWords: 1000, ignoredNames: [], sortOrder: siblings.length, createdAt: now, updatedAt: now,
      };
      await db.chapters.add(c); set((st) => ({ chapters: [...st.chapters, c] })); return c;
    },
    updateChapter: (id, patch, opts) => {
      const c = get().chapters.find((x) => x.id === id); if (!c) return;
      const next = { ...c, ...patch, updatedAt: Date.now() };
      set((st) => ({ chapters: st.chapters.map((x) => (x.id === id ? next : x)) }));
      persistChapter(next, opts?.debounce ?? false);
    },
    deleteChapter: async (id) => {
      await db.chapters.delete(id);
      set((st) => ({ chapters: st.chapters.filter((c) => c.id !== id) }));
    },
    reorderChapters: async (orderedIds) => {
      const map = new Map(orderedIds.map((id, i) => [id, i]));
      const updated = get().chapters.map((c) => (map.has(c.id) ? { ...c, sortOrder: map.get(c.id)! } : c));
      await db.chapters.bulkPut(updated.filter((c) => map.has(c.id))); set({ chapters: updated });
    },

    updateSettings: async (patch) => {
      const wid = get().activeWorldId; if (!wid) return;
      const cur = get().settings[wid] || { worldId: wid, ignoredNames: [], ollamaEnabled: false, ollamaEndpoint: 'http://localhost:11434', ollamaModel: 'qwen2.5:7b-instruct' };
      const next = { ...cur, ...patch, worldId: wid };
      await db.settings.put(next);
      set((st) => ({ settings: { ...st.settings, [wid]: next } }));
    },
    addIgnoredGlobal: async (name) => {
      const wid = get().activeWorldId; if (!wid) return;
      const cur = get().settings[wid];
      if (!cur) return;
      if (cur.ignoredNames.some((n) => n.toLowerCase() === name.toLowerCase())) return;
      await get().updateSettings({ ignoredNames: [...cur.ignoredNames, name] });
    },

    importAll: async (payload) => {
      await db.transaction('rw', [db.worlds, db.entityTypes, db.entities, db.stories, db.chapters, db.settings], async () => {
        await Promise.all([db.worlds.clear(), db.entityTypes.clear(), db.entities.clear(), db.stories.clear(), db.chapters.clear(), db.settings.clear()]);
        if (payload.worlds.length) await db.worlds.bulkAdd(payload.worlds);
        if (payload.entityTypes.length) await db.entityTypes.bulkAdd(payload.entityTypes);
        if (payload.entities.length) await db.entities.bulkAdd(payload.entities);
        if (payload.stories.length) await db.stories.bulkAdd(payload.stories);
        if (payload.chapters.length) await db.chapters.bulkAdd(payload.chapters);
        if (payload.settings.length) await db.settings.bulkAdd(payload.settings);
      });
      const settingsMap: Record<string, WorldSettings> = {};
      for (const s of payload.settings) settingsMap[s.worldId] = s;
      set({
        worlds: payload.worlds, activeWorldId: payload.worlds[0]?.id ?? null,
        entityTypes: payload.entityTypes, entities: payload.entities, stories: payload.stories,
        chapters: payload.chapters, settings: settingsMap,
      });
      if (payload.worlds[0]) localStorage.setItem('atlante-active-world', payload.worlds[0].id);
    },
  };
});
