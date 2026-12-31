/**
 * Atlante® Ollama client — Tier 2 opzionale, solo locale.
 *
 * Invia al massimo 2 snippet compatti per candidato (mai l'intero libro),
 * valida la risposta JSON rigorosa e mette in cache i risultati per hash
 * del contenuto (memoria + IndexedDB): i paragrafi invariati non vengono
 * mai ri-interrogati. Offline => null, e il Tier 1 resta la fonte di verità.
 */
import { db } from '../lib/db';

export interface OllamaSuggestion { name: string; suggestedType: string; summary: string; aliases: string[]; }

const memoryCache = new Map<string, OllamaSuggestion>();

export function hashContent(s: string): string {
  let h1 = 5381; let h2 = 52711;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = ((h1 << 5) + h1 + c) | 0;
    h2 = ((h2 << 5) + h2 + c) | 0;
  }
  return `${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}-${s.length}`;
}

function cacheKey(endpoint: string, model: string, name: string, snippets: string[]): string {
  return hashContent(`${endpoint}|${model}|${name.toLowerCase()}|${snippets.join('\n')}`);
}

async function cacheGet(key: string): Promise<OllamaSuggestion | null> {
  const hit = memoryCache.get(key);
  if (hit) return hit;
  try {
    const row = await db.ollamaCache.get(key);
    if (row) {
      const sug: OllamaSuggestion = { name: '', suggestedType: row.suggestedType, summary: row.summary, aliases: row.aliases };
      memoryCache.set(key, sug);
      return sug;
    }
  } catch { /* IndexedDB non disponibile: solo memoria */ }
  return null;
}

async function cacheSet(key: string, sug: OllamaSuggestion): Promise<void> {
  memoryCache.set(key, sug);
  try {
    await db.ollamaCache.put({ hash: key, suggestedType: sug.suggestedType, summary: sug.summary, aliases: sug.aliases, updatedAt: Date.now() });
  } catch { /* best-effort */ }
}

/** Suggerimento singolo per un paragrafo. Ritorna null se Ollama è irraggiungibile o la risposta non è valida. */
export async function ollamaSuggest(endpoint: string, model: string, paragraph: string, candidateName: string): Promise<OllamaSuggestion | null> {
  const base = endpoint.replace(/\/$/, '');
  const prompt = `Sei un assistente per worldbuilding in italiano. Analizza SOLO questo paragrafo e il nome candidato "${candidateName}". Rispondi ESCLUSIVAMENTE con JSON valido, senza testo extra, in questa forma esatta: {"name": string, "suggestedType": string, "summary": string, "aliases": string[]}. suggestedType deve essere uno tra: Personaggi, Luoghi, Fazioni, Eventi, Oggetti, Concetti e Sistemi, Note libere. summary: una sola frase di lore (max 25 parole). aliases: nomi alternativi plausibili già presenti nel testo, o [].
Paragrafo: """\n${paragraph.slice(0, 1200)}\n"""`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(`${base}/api/generate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      // Tuning Apple Silicon (Metal, memoria unificata): il modello resta
      // caricato 10 minuti (keep_alive) così le classificazioni in scrittura
      // sono quasi istantanee; format json + num_predict stretto = output
      // breve e prevedibile, senza thrashing della memoria unificata.
      body: JSON.stringify({ model, prompt, stream: false, format: 'json', keep_alive: '10m', options: { temperature: 0.1, num_predict: 180 } }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json() as { response?: string };
    const raw = data.response || '';
    const start = raw.indexOf('{'); const end = raw.lastIndexOf('}');
    if (start === -1 || end === -1) return null;
    const parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<OllamaSuggestion>;
    if (!parsed.name || !parsed.suggestedType) return null;
    if (typeof parsed.name !== 'string' || typeof parsed.suggestedType !== 'string') return null;
    return {
      name: parsed.name, suggestedType: parsed.suggestedType,
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      aliases: Array.isArray(parsed.aliases) ? parsed.aliases.filter((a) => typeof a === 'string') : [],
    };
  } catch { return null; } finally { clearTimeout(timer); }
}

export interface EnrichCandidateInput { name: string; snippets: string[]; }

/**
 * Arricchimento batch: massimo 2 snippet per candidato, cache per hash del
 * contenuto. Ritorna una mappa nome -> suggerimento (null se non disponibile).
 */
export async function enrichCandidates(
  candidates: EnrichCandidateInput[],
  endpoint: string,
  model: string,
): Promise<Map<string, OllamaSuggestion | null>> {
  const out = new Map<string, OllamaSuggestion | null>();
  for (const cand of candidates) {
    const snippets = cand.snippets.slice(0, 2).filter(Boolean);
    if (!snippets.length) { out.set(cand.name, null); continue; }
    const key = cacheKey(endpoint, model, cand.name, snippets);
    const cached = await cacheGet(key);
    if (cached) {
      out.set(cand.name, { ...cached, name: cand.name });
      continue;
    }
    const sug = await ollamaSuggest(endpoint, model, snippets.join('\n'), cand.name);
    if (sug) await cacheSet(key, sug);
    out.set(cand.name, sug);
  }
  return out;
}

/** Elenca i modelli installati su Ollama (GET /api/tags). [] se non raggiungibile. */
export async function ollamaListModels(endpoint: string): Promise<string[]> {
  try {
    const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/tags`, { method: 'GET' });
    if (!res.ok) return [];
    const data = await res.json() as { models?: Array<{ name?: string }> };
    return (data.models || []).map((m) => m.name || '').filter(Boolean);
  } catch { return []; }
}

export async function ollamaPing(endpoint: string): Promise<boolean> {
  try {
    const res = await fetch(`${endpoint.replace(/\/$/, '')}/api/tags`, { method: 'GET' });
    return res.ok;
  } catch { return false; }
}
