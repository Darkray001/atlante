/**
 * Atlante® Entity Detector — Tier 1 (locale, zero API).
 *
 * Motore di rilevamento entità italiano-aware: tokenizzazione Unicode,
 * elisioni/preposizioni articolate, titoli ed epiteti, soppressione dei
 * falsi positivi (inizi di frase/dialogo, maiuscole urlate, codice, URL,
 * span già collegati), scoring tipologico spiegabile su finestra di
 * contesto ±6 token aggregata su tutte le occorrenze, confidenza 0–100
 * con motivazione in italiano, e rilevamento di alias/near-duplicate
 * cross-documento contro l'indice del Mondo attivo.
 */
import type { Entity, EntityType } from '../lib/types';
import { escapeRegExp, htmlToText } from '../lib/utils';
import { STOPWORD_SET as STOP, isAbbreviation } from './italianStopwords';

export interface KnownMention {
  entityId: string; name: string; kind: 'titolo' | 'alias'; count: number; linked: boolean; firstIndex: number;
}
export interface TypeScore { typeId: string; score: number; }
export interface NearDuplicate { entityId: string; entityTitle: string; kind: 'equal' | 'subset' | 'typo'; }
export interface WorldDocText { kind: 'scheda' | 'capitolo'; id: string; text: string; }
export interface NewCandidate {
  name: string;
  count: number;
  guessedTypeId: string | null;
  typeScores: TypeScore[];
  confidence: number;
  reason: string;
  snippet: string;
  firstIndex: number;
  suggestedAlias?: string;
  nearDuplicate?: NearDuplicate;
  worldDocs: number;
  chapterDocs: number;
  ollamaSummary?: string;
}
export interface DetectionResult {
  known: KnownMention[];
  linked: KnownMention[];
  fresh: NewCandidate[];
}

/* ------------------------------------------------------------------ */
/* Vocabolari contestuali (finestra ±6 token ≈ ±110 caratteri)         */
/* ------------------------------------------------------------------ */
const LUOGO_HEADS = ['monte','picco','montagna','valle','fiume','lago','mare','oceano','baia','golfo','isola','arcipelago','città','citta','borgo','villaggio','porto','fortezza','rocca','castello','torre','tempio','foresta','bosco','deserto','regno','ducato','contea','provincia','strada','ponte','locanda','taverna','penisola','promontorio','faro','molo','quartiere','feudo','capitale','cima','colle','pianura','pianure','roccaforte','caverna','rovine'];
const FAZIONE_HEADS = ['ordine','gilda','casata','clan','tribù','consiglio','senato','chiesa','culto','setta','impero','repubblica','lega','compagnia','guardia','legione','flotta','accademia','circolo','corte','alleanza','schiera','armata','esercito','milizia','confraternita','loggia','sindacato','corporazione','famiglia'];
const OGGETTO_HEADS = ['spada','lama','pugnale','arco','scudo','armatura','anello','amuleto','talismano','corona','scettro','chiave','libro','tomo','codice','pergamena','mappa','reliquia','calice','pietra','gemma','pozione','bastone','specchio','medaglione','lancia','elmo','mantello','stendardo'];
const EVENTO_HEADS = ['guerra','battaglia','assedio','rivolta','congiura','trattato','patto','concilio','notte','giorno','eclissi','caduta','incendio','carestia','peste','incoronazione','spedizione','esodo','sconfitta','vittoria','terremoto','tempesta','inondazione','resa','tradimento'];
const CONCETTO_HEADS = ['arte','via','dottrina','legge','rito','rituale','magia','incantesimo','maledizione','benedizione','giuramento','codice','lingua','dialetto','moneta','religione','fede','sistema','tecnologia','profezia','potere','metodo','scienza'];
const HANDLING_VERBS = ['impugnò','impugno','estrasse','indossava','indossò','forgiò','rubò','consegnò','spezzò','teneva in mano','strinse','brandì','brandi','aprì con','chiuse con'];
const TEMPORAL_CUES = ['durante','nell\'anno','ai tempi di','prima di','dopo la','dopo il'];
const DIRECTION_PREPS = ['verso', 'presso', 'oltre', 'fino a', 'proveniente da', 'nelle terre di', 'arrivò a', 'giunse a', 'entrò in', 'vicino a', 'lontano da', 'a nord', 'a sud', 'a est', 'a ovest'];
const SPEECH_VERBS = ['disse','rispose','sussurrò','sussurro','urlò','urlo','chiese','mormorò','mormoro','guardò','guardo','osservò','osservo','sorrise','annuì','annui','gridò','grido','esclamò','si voltò','corse','uccise','tradì','giurò','rise','continuò','aggiunse','domandò','replicò','ammise','confessò','promise','minacciò','avvertì','spiegò','raccontò','sospirò','intervenne','osservò'];
const TITLE_WORDS = new Set(['lord','lady','ser','dama','capitano','generale','maestro','maestra','arcimago','padre','madre','re','regina','principe','principessa','duca','duchessa','conte','contessa','barone','baronessa','inquisitore','priore','custode','guardiano','guardiana','sentinella','messaggero','messaggera','cavaliere','frate','suora','vescovo','cardinale','colonnello','ammiraglio','sindaco','governatore','ambasciatore','consigliere','gran','alta','alto','sig','dott','ing']);
const KINSHIP_RE = /\b(figlio|figlia|fratello|sorella|moglie|marito|nipote)\s+di\s*$/i;

export function entityNamesFor(e: Entity): string[] {
  const names = [e.title, ...e.aliases].map((s) => s.trim()).filter(Boolean);
  return Array.from(new Set(names));
}

function snippetAround(text: string, idx: number, len: number): string {
  const start = Math.max(0, idx - 70);
  const end = Math.min(text.length, idx + len + 70);
  let s = text.slice(start, end).replace(/\s+/g, ' ').trim();
  if (start > 0) s = '…' + s;
  if (end < text.length) s = s + '…';
  return s;
}
function paragraphAround(text: string, idx: number): string {
  const start = Math.max(text.lastIndexOf('\n', idx - 1), 0);
  let end = text.indexOf('\n', idx);
  if (end === -1) end = text.length;
  const s = text.slice(start, end).trim();
  return s.length > 420 ? text.slice(Math.max(0, idx - 180), idx + 220).trim() : s;
}
export function paragraphAt(text: string, idx: number): string { return paragraphAround(text, idx); }

/**
 * Classifica l'inizio di un'occorrenza:
 * - 'start'   vero confine di frase/periodo (o inizio testo / paragrafo)
 * - 'dialogue' subito dopo un'apertura di dialogo (— – « " “)
 * - 'mid'     altrove nel discorso
 * Le abbreviazioni (Sig., Dott., Cap., ecc., p.es.) NON sono confini.
 */
export function startKind(text: string, idx: number): 'start' | 'dialogue' | 'mid' {
  let i = idx - 1;
  // Salta spazi, newline e virgolette di chiusura/apertura ripetutamente
  for (;;) {
    while (i >= 0 && /[\s«»"“”‘’']/.test(text[i]) && text[i] !== '\n') i--;
    if (i < 0) return 'start';
    const ch = text[i];
    if (ch === '\n') return 'start';
    if (ch === '—' || ch === '–') return 'dialogue';
    if (/[.!?…]/.test(ch)) {
      if (ch === '.') {
        // Parola prima del punto: abbreviazione o iniziale singola => non è un confine
        let j = i - 1;
        while (j >= 0 && /[\p{L}]/u.test(text[j])) j--;
        const word = text.slice(j + 1, i).toLowerCase();
        // Caso "p.es.": la parola effettiva è l'ultima componente
        if (isAbbreviation(word) || word.length === 1) { i = j; continue; }
        // "es." come seconda parte di p.es.: controlla il token precedente
        if (word === 'es') { i = j; continue; }
      }
      return 'start';
    }
    return 'mid';
  }
}
function isSentenceStart(text: string, idx: number): boolean {
  return startKind(text, idx) !== 'mid';
}

/* ------------------------------------------------------------------ */
/* Normalizzazione, alias suggeriti, near-duplicate                    */
/* ------------------------------------------------------------------ */
export function stripAccents(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
function nameTokens(s: string): string[] {
  return stripAccents(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
function coreTokens(s: string): string[] {
  const articles = new Set(['il','lo','la','i','gli','le','un','uno','una']);
  return nameTokens(s).filter((w) => !TITLE_WORDS.has(w) && !articles.has(w));
}
export function levenshtein(a: string, b: string): number {
  const m = a.length; const n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Alias breve suggerito per titoli onorifici ed epiteti. */
export function suggestedAliasFor(name: string): string | undefined {
  const toks = name.split(/\s+/).filter(Boolean);
  if (toks.length < 2) return undefined;
  const first = toks[0].toLowerCase().replace(/[.,]$/g, '');
  // Titolo + nome: "Capitano Varek" -> alias "Varek"; "Arcimago Solen" -> "Solen"
  if (TITLE_WORDS.has(first)) {
    const rest = toks.slice(1).join(' ');
    if (rest && !TITLE_WORDS.has(rest.split(/\s+/)[0].toLowerCase())) return rest;
    return undefined;
  }
  // Epiteto con articolo: "Varek il Grigio", "Seren la Cieca" -> alias = primo token
  if (toks.length >= 3 && ['il', 'lo', 'la'].includes(toks[1].toLowerCase())) return toks[0];
  // Epiteto con "Senza…": "Aldo Senzacorona" -> alias "Aldo"
  if (/^senza/i.test(toks[1])) return toks[0];
  return undefined;
}

export function findNearDuplicate(name: string, entities: Entity[]): NearDuplicate | undefined {
  const candCore = coreTokens(name);
  if (!candCore.length) return undefined;
  const candSet = new Set(candCore);
  let best: NearDuplicate | undefined;
  let bestRank = 99;
  const consider = (entity: Entity, kind: NearDuplicate['kind']) => {
    const rank = kind === 'equal' ? 0 : kind === 'subset' ? 1 : 2;
    if (rank < bestRank) { bestRank = rank; best = { entityId: entity.id, entityTitle: entity.title, kind }; }
  };
  for (const e of entities) {
    for (const en of entityNamesFor(e)) {
      const entCore = coreTokens(en);
      if (!entCore.length) continue;
      const entSet = new Set(entCore);
      const equal = candCore.length === entCore.length && candCore.every((w, i) => w === entCore[i]);
      if (equal) { consider(e, 'equal'); continue; }
      const subset = candCore.every((w) => entSet.has(w)) || entCore.every((w) => candSet.has(w));
      if (subset && candCore.some((w) => entSet.has(w))) { consider(e, 'subset'); continue; }
      // Typo: stessa lunghezza in token, ogni coppia entro Levenshtein ≤ 2 (token ≥ 5)
      if (candCore.length === entCore.length) {
        let ok = true; let anyTypo = false;
        for (let i = 0; i < candCore.length; i++) {
          const a = candCore[i]; const b = entCore[i];
          if (a === b) continue;
          if (a.length >= 5 && b.length >= 5 && levenshtein(a, b) <= 2) { anyTypo = true; continue; }
          ok = false; break;
        }
        if (ok && anyTypo) { consider(e, 'typo'); continue; }
      }
      // Typo su singolo token "testa" (Morvenn vs Morvèn nel nome composto)
      if (candCore.length >= 1 && entCore.length >= 1) {
        const a = candCore[0]; const b = entCore.find((w) => w.length >= 5 && a.length >= 5 && levenshtein(a, w) <= 2 && a !== w);
        if (b) consider(e, 'typo');
      }
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Known mentions (titoli/alias esistenti, match più lungo prima)      */
/* ------------------------------------------------------------------ */
export function findKnownMentions(text: string, html: string, entities: Entity[]): KnownMention[] {
  if (!text.trim()) return [];
  interface Cand { name: string; entityId: string; kind: 'titolo' | 'alias'; re: RegExp; }
  const cands: Cand[] = [];
  for (const e of entities) {
    if (e.title.trim()) cands.push({ name: e.title.trim(), entityId: e.id, kind: 'titolo', re: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(e.title.trim())}(?![\\p{L}\\p{N}])`, 'giu') });
    for (const a of e.aliases) {
      if (!a.trim() || a.trim().length < 2) continue;
      cands.push({ name: a.trim(), entityId: e.id, kind: 'alias', re: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(a.trim())}(?![\\p{L}\\p{N}])`, 'giu') });
    }
  }
  cands.sort((x, y) => y.name.length - x.name.length);
  const occupied: Array<[number, number]> = [];
  const byEntity = new Map<string, KnownMention>();
  for (const c of cands) {
    c.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    let count = 0; let first = -1;
    while ((m = c.re.exec(text))) {
      const s = m.index; const e2 = s + m[0].length;
      if (occupied.some(([a, b]) => s < b && a < e2)) continue;
      occupied.push([s, e2]); count++; if (first === -1) first = s;
    }
    if (!count) continue;
    // Collegato solo se OGNI occorrenza di QUESTO nome è in uno span per l'entità
    const spanRe = new RegExp(`<span[^>]*data-entity-id="${c.entityId}"[^>]*>${escapeRegExp(c.name)}</span>`, 'gi');
    const linkedCount = (html.match(spanRe) || []).length;
    const fullyLinked = count > 0 && linkedCount >= count;
    const prev = byEntity.get(c.entityId);
    if (!prev) {
      byEntity.set(c.entityId, { entityId: c.entityId, name: c.name, kind: c.kind, count, linked: fullyLinked, firstIndex: first });
    } else {
      prev.count += count;
      prev.linked = prev.linked && fullyLinked;
      if (c.kind === 'titolo') { prev.name = c.name; prev.kind = 'titolo'; }
      if (first !== -1 && (prev.firstIndex === -1 || first < prev.firstIndex)) prev.firstIndex = first;
    }
  }
  return Array.from(byEntity.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'it'));
}

/* ------------------------------------------------------------------ */
/* Scoring tipologico spiegabile (finestra ±6 token, aggregata)        */
/* ------------------------------------------------------------------ */
interface ScoreFlags { dialogueAdjacency: boolean; geoHead: boolean; titlePattern: boolean; topScore: number; }

export function scoreTypesFor(name: string, text: string, occIdxs: number[], types: EntityType[]): { scores: TypeScore[]; flags: ScoreFlags } {
  const flags: ScoreFlags = { dialogueAdjacency: false, geoHead: false, titlePattern: false, topScore: 0 };
  if (!types.length) return { scores: [], flags };
  const pick = (keys: string[]): EntityType | undefined => types.find((t) => keys.some((k) => t.name.toLowerCase().includes(k)));
  const luoghi = pick(['luogh']);
  const fazioni = pick(['fazion']);
  const oggetti = pick(['oggett']);
  const eventi = pick(['event']);
  const personaggi = pick(['personagg']);
  const concetti = pick(['concett', 'sistemi']);
  const note = pick(['note']);

  const nameWords = stripAccents(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const rawWords = name.toLowerCase().split(/[\s'’]+/).filter(Boolean);
  const has = (arr: string[]) => arr.some((w) => nameWords.includes(stripAccents(w)));
  const points = new Map<string, number>();
  const add = (t: EntityType | undefined, pts: number) => { if (t) points.set(t.id, (points.get(t.id) || 0) + pts); };

  // Segnali forti nel nome stesso
  flags.geoHead = has(LUOGO_HEADS);
  if (flags.geoHead) add(luoghi, 40);
  if (has(FAZIONE_HEADS) && !flags.geoHead) add(fazioni, 40);
  if (has(OGGETTO_HEADS)) add(oggetti, 40);
  if (has(EVENTO_HEADS) && !flags.geoHead) add(eventi, 36);
  if (has(CONCETTO_HEADS) && !flags.geoHead && !has(FAZIONE_HEADS)) add(concetti, 34);
  flags.titlePattern = rawWords.some((w) => TITLE_WORDS.has(w)) || suggestedAliasFor(name) !== undefined;
  if (flags.titlePattern && !flags.geoHead) add(personaggi, 26);

  // Finestre di contesto ±6 token (≈110 caratteri) attorno a OGNI occorrenza
  const wordIn = (win: string, w: string) => new RegExp(`\\b${escapeRegExp(w)}\\b`, 'i').test(win);
  for (const idx of occIdxs) {
    const before = text.slice(Math.max(0, idx - 110), idx);
    const after = text.slice(idx + name.length, idx + name.length + 110);
    const win = `${before} ${after}`.toLowerCase();
    const nearAfter = after.slice(0, 48).toLowerCase();
    const nearBefore = before.slice(-48).toLowerCase();

    // Luoghi: preposizioni direzionali + head nouns nel contesto
    if (DIRECTION_PREPS.some((p) => win.includes(p))) add(luoghi, 8);
    add(luoghi, Math.min(12, LUOGO_HEADS.filter((w) => wordIn(win, w)).length * 6));
    // Fazioni / Oggetti / Eventi / Concetti: keyword nel contesto
    add(fazioni, Math.min(16, FAZIONE_HEADS.filter((w) => wordIn(win, w)).length * 6));
    add(oggetti, Math.min(14, OGGETTO_HEADS.filter((w) => wordIn(win, w)).length * 6));
    if (HANDLING_VERBS.some((v) => win.includes(v))) add(oggetti, 12);
    add(eventi, Math.min(14, EVENTO_HEADS.filter((w) => wordIn(win, w)).length * 6));
    if (TEMPORAL_CUES.some((c) => win.includes(c)) || /\b(durante la|durante il|nel giorno della|il giorno della|nell'anno|ai tempi di)\b/.test(win)) add(eventi, 10);
    add(concetti, Math.min(14, CONCETTO_HEADS.filter((w) => wordIn(win, w)).length * 6));
    // Personaggi: verbi di parola/percezione/agenzia entro ~3 token, parentela
    const speechNear = SPEECH_VERBS.some((v) => new RegExp(`\\b${escapeRegExp(v)}\\b`, 'i').test(nearAfter) || new RegExp(`\\b${escapeRegExp(v)}\\b\\s*$`, 'i').test(nearBefore.trimEnd() + ' '));
    if (speechNear) { add(personaggi, 16); flags.dialogueAdjacency = true; }
    if (/["“«]\s*$/.test(before) && SPEECH_VERBS.some((v) => wordIn(before, v))) { add(personaggi, 16); flags.dialogueAdjacency = true; }
    if (KINSHIP_RE.test(before.trimEnd())) add(personaggi, 18);
  }
  if (!points.size) {
    if (personaggi && nameWords.length <= 4) points.set(personaggi.id, 10);
    else if (note) points.set(note.id, 10);
    else if (types[0]) points.set(types[0].id, 10);
  }
  const scores = Array.from(points.entries())
    .map(([typeId, score]) => ({ typeId, score }))
    .sort((a, b) => b.score - a.score);
  flags.topScore = scores[0]?.score || 0;
  return { scores, flags };
}

export function guessTypeIdFor(name: string, text: string, idx: number, types: EntityType[]): string | null {
  if (!types.length) return null;
  const re = new RegExp(`(?<![\\p{L}])${escapeRegExp(name)}(?![\\p{L}])`, 'giu');
  const idxs: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) idxs.push(m.index);
  if (!idxs.length) idxs.push(idx);
  return scoreTypesFor(name, text, idxs, types).scores[0]?.typeId || types[0].id;
}

/* ------------------------------------------------------------------ */
/* Scanner di nomi propri (token-based, elisioni-aware)                */
/* ------------------------------------------------------------------ */
const CONN = new Set(['di','del','della','dei','degli','delle','da','dal','dalla','dai','dagli','dalle','de','la','il','lo','i','gli','le','a','al','alla','in','nel','nella','e','ed','d\'','d’']);
const LEADING_DROP = new Set(['il','lo','la','i','gli','le','un','uno','una','verso','presso','da','di','a','nel','nella','nei','nelle','nello','sul','sulla','sui','sulle','sullo','sugli','dal','dalla','dalle','dallo','dagli','dai','al','alla','alle','allo','agli','con','senza','per','tra','fra','in','su','e','ed','ma','poi','dopo','quando','allora','ora','qui','come','mentre','dove','infine','quindi','adesso','presto','subito','davvero','certo','anche','ancora','già','gia','non','sì','si','no','forse','tuttavia','eppure','domani','oggi','ieri','vicino','lontano','accanto','davanti','dietro','sopra','sotto','dentro','fuori','lungo','durante','secondo','contro','oltre','finalmente','improvvisamente','intanto','sig','dott','cap','ing','prof','avv']);
const VERBISH_SET = new Set(['giunsero','videro','dissero','vide','vidi','guardò','guardo','giunse','arrivò','arrivo','entrò','uscì','salì','scese','andò','venne','vennero','corse','disse','rispose','sussurrò','urlò','gridò','sorrise','annuì','osservò','chiese','mormorò','descrisse','parlò','stava','era','erano','fu','furono','sembrava','sembravano','rimase','partì','tornò','tornarono','attraversò','attraversarono','guardava','guardavano','osservava','studiava','cercava','aspettava','volse','rise','tacque','cessò','iniziò','continuò']);
const ELISION_PREFIX_RE = /^(dell|dello|della|delle|del|nell|nella|nelle|nello|all|alla|alle|allo|sull|sulla|sulle|sullo|dall|dalla|dalle|dallo|l)['’]/i;
const ROMAN_RE = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/i;
export function isRomanNumeral(token: string): boolean {
  const t = token.toUpperCase();
  return t.length >= 1 && t.length <= 7 && /^[IVXLCDM]+$/.test(t) && ROMAN_RE.test(t);
}

interface Occ { name: string; idx: number; atStart: boolean; }
interface Tok { text: string; idx: number; end: number; cap: boolean; comboOffset: number; }

export interface DetectOptions {
  displayText?: string;
  worldDocs?: WorldDocText[];
}

export function detectNewCandidates(text: string, entities: Entity[], ignored: Set<string>, types: EntityType[], opts: DetectOptions = {}): NewCandidate[] {
  if (!text.trim()) return [];
  const displayText = opts.displayText || text;
  const knownNames = new Set<string>();
  for (const e of entities) for (const n of entityNamesFor(e)) knownNames.add(n.toLowerCase());

  const wordRe = /[\p{L}][\p{L}\p{M}'’-]*/gu;
  const tokens: Tok[] = [];
  let wm: RegExpExecArray | null;
  while ((wm = wordRe.exec(text))) {
    const raw = wm[0];
    const combo = raw.match(/^[a-zà-öø-ÿ]+['’]([A-ZÀ-ÖØ-Þ].*)$/u);
    let cap = /^\p{Lu}/u.test(raw) || !!combo;
    const aposIdx = raw.search(/['’]/);
    if (aposIdx > 0) { const post = raw[aposIdx + 1]; if (post && /\p{Ll}/u.test(post)) cap = false; }
    tokens.push({ text: raw, idx: wm.index, end: wm.index + raw.length, cap, comboOffset: combo ? raw.length - combo[1].length : 0 });
  }
  const singleGap = (from: number, to: number) => /^ +$/.test(text.slice(from, to));
  const dispFirst = (tok: Tok) => (tok.comboOffset > 0 ? tok.text.slice(tok.comboOffset) : tok.text);

  const occByName = new Map<string, Occ[]>();
  const displayByKey = new Map<string, string>();
  let ti = 0;
  while (ti < tokens.length) {
    const t0 = tokens[ti];
    if (!t0.cap) { ti++; continue; }
    const parts: string[] = [dispFirst(t0)];
    let idx = t0.idx + t0.comboOffset;
    let end = t0.end;
    let j = ti + 1;
    while (j < tokens.length) {
      const nt = tokens[j];
      if (!singleGap(end, nt.idx)) break;
      if (nt.cap) {
        if (nt.comboOffset > 2) {
          // Elisione preposizionale lunga (dell'Ordine, all'Isola, nell'Abisso):
          // continua il nome solo se il token precedente non è un titolo
          // ("Gran Custode dell'Ordine…" spezza; "Torre dell'Abisso" resta unito).
          const lastWord = (parts[parts.length - 1] || '').toLowerCase();
          if (TITLE_WORDS.has(lastWord)) break;
          parts.push(nt.text); end = nt.end; j++; continue;
        }
        parts.push(nt.text); end = nt.end; j++; continue;
      }
      if (CONN.has(nt.text.toLowerCase())) {
        const nx = tokens[j + 1];
        if (nx && nx.cap && singleGap(nt.end, nx.idx)) { parts.push(nt.text, dispFirst(nx)); end = nx.end; j += 2; continue; }
      }
      break;
    }
    ti = j;
    let name = parts.join(' ');
    // Strip iterativo: elisioni iniziali + parole di apertura (articoli/preposizioni/discorso)
    // Nota: "Vide Seraphine…" a inizio frase incolla il verbo al nome: se il primo token è un
    // verbo comune (forma esplicita o desinenza verbale tipica), lo si scarta.
    const verbish = (w: string) => VERBISH_SET.has(w) || /ò$/.test(w) || /arono$/.test(w) || /erono$/.test(w) || /irono$/.test(w) || /avano$/.test(w) || /ava$/.test(w);
    for (let guard = 0; guard < 6; guard++) {
      const ws0 = name.split(/\s+/);
      if (ws0.length > 1 && isSentenceStart(text, idx) && verbish(ws0[0].toLowerCase().replace(/[.,;:!?"]/g, ''))) {
        idx += ws0[0].length + 1;
        name = ws0.slice(1).join(' ');
        continue;
      }
      const el = name.match(ELISION_PREFIX_RE);
      if (el) { const cut = el[0].length; name = name.slice(cut); idx += cut; continue; }
      const ws = name.split(/\s+/);
      if (ws.length > 1 && LEADING_DROP.has(ws[0].toLowerCase().replace(/[.,;:!?"“«]/g, ''))) {
        idx += ws[0].length + 1;
        name = ws.slice(1).join(' ');
        continue;
      }
      break;
    }
    name = name.replace(/\s+(di|del|della|dei|degli|delle|da|dal|dalla|de|e|ed|a|al|alla|in|nel|nella)$/i, '').trim().replace(/['’]$/, '').trim();
    if (name.length < 2) continue;
    const key = name.toLowerCase();
    if (knownNames.has(key) || knownNames.has(`il ${key}`) || knownNames.has(`la ${key}`) || knownNames.has(`lo ${key}`)) continue;
    const occ: Occ = { name, idx, atStart: isSentenceStart(text, idx) };
    if (!occByName.has(key)) { occByName.set(key, []); displayByKey.set(key, name); }
    occByName.get(key)!.push(occ);
  }

  const worldDocs = opts.worldDocs || [];
  const out: NewCandidate[] = [];
  for (const [key, occs] of occByName.entries()) {
    const name = displayByKey.get(key) || occs[0].name;
    const words = name.split(/[\s'’]+/).filter(Boolean);
    const lowerWords = words.map((w) => w.toLowerCase().replace(/[.,;:!?"]/g, ''));
    // Numeri romani da soli (I, II, IV…) non sono entità
    if (lowerWords.length === 1 && isRomanNumeral(words[0])) continue;
    // Parole urlate (ALL-CAPS) escluse, salvo acronimi brevi ripetuti
    const hasLower = /\p{Ll}/u.test(name);
    if (!hasLower) {
      const acronymLike = words.length === 1 && words[0].length >= 2 && words[0].length <= 5 && occs.length >= 2;
      if (!acronymLike) continue;
    }
    if (lowerWords.length === 1) {
      const w = lowerWords[0];
      if (STOP.has(w) || isAbbreviation(w)) continue;
    }
    if (STOP.has(key)) continue;
    if (ignored.has(key)) continue;
    if (lowerWords.every((w) => STOP.has(w))) continue;
    // Solo a inizio frase/dialogo e una sola volta: rumore di prosa
    const allStart = occs.every((o) => o.atStart);
    if (allStart && occs.length < 2 && words.length === 1) continue;
    const firstWord = lowerWords[0];
    if (STOP.has(firstWord) && lowerWords.length === 1) continue;
    if (['e', 'ma', 'poi', 'quando', 'mentre', 'dopo', 'prima', 'allora', 'ora', 'qui'].includes(firstWord) && occs.length < 2) continue;

    const first = occs[0];
    const occIdxs = occs.map((o) => o.idx);
    const { scores, flags } = scoreTypesFor(name, displayText, occIdxs, types);
    const guessedTypeId = scores[0]?.typeId || guessTypeIdFor(name, displayText, first.idx, types);
    const nearDuplicate = findNearDuplicate(name, entities);
    const suggestedAlias = suggestedAliasFor(name);

    // Conteggi cross-documento (indice leggero del Mondo attivo)
    const nameRe = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'iu');
    let worldDocsHits = 0; let chapterDocsHits = 0;
    for (const d of worldDocs) {
      if (nameRe.test(d.text)) { worldDocsHits++; if (d.kind === 'capitolo') chapterDocsHits++; }
    }

    // Confidenza deterministica 0–100
    let confidence = 0;
    confidence += occs.length >= 3 ? 26 : occs.length === 2 ? 18 : 12;
    if (!allStart) confidence += 14;
    confidence += Math.min(20, worldDocsHits * 8) + (chapterDocsHits > 0 ? 4 : 0);
    if (words.length >= 2) confidence += 8;
    if (flags.titlePattern) confidence += 8;
    if (flags.topScore >= 30) confidence += 12; else if (flags.topScore >= 15) confidence += 6;
    if (nearDuplicate) confidence += 6;
    if (lowerWords.length === 1 && STOP.has(lowerWords[0])) confidence -= 20;
    if (allStart && occs.length >= 2) confidence -= 8;
    confidence = Math.max(6, Math.min(98, Math.round(confidence)));

    // Motivazione in italiano (badge spiegabile)
    let reason: string;
    if (nearDuplicate) reason = `Possibile alias di ${nearDuplicate.entityTitle}`;
    else if (worldDocsHits >= 2 && occs.length >= 2) reason = `Citato ${occs.length} volte in ${worldDocsHits} documenti del mondo`;
    else if (flags.dialogueAdjacency) reason = 'Vicino a un verbo di dialogo';
    else if (flags.geoHead) reason = 'Contiene indicatore geografico';
    else if (flags.titlePattern) reason = 'Titolo o epiteto nel nome';
    else if (worldDocsHits === 1) reason = `Citato anche in ${chapterDocsHits ? 'un capitolo' : 'una scheda'} del mondo`;
    else reason = `Nome proprio citato ${occs.length} ${occs.length === 1 ? 'volta' : 'volte'} in questa pagina`;

    out.push({
      name, count: occs.length, firstIndex: first.idx,
      guessedTypeId, typeScores: scores.slice(0, 3),
      confidence, reason,
      snippet: snippetAround(displayText, first.idx, name.length),
      suggestedAlias, nearDuplicate,
      worldDocs: worldDocsHits, chapterDocs: chapterDocsHits,
    });
  }
  const filtered = out.filter((c) => !out.some((o) => o !== c && o.name.toLowerCase().includes(c.name.toLowerCase()) && o.count >= c.count));
  return filtered.sort((a, b) => b.confidence - a.confidence || b.count - a.count || a.firstIndex - b.firstIndex);
}

/* ------------------------------------------------------------------ */
/* Analisi documento: esclude codice, URL e span già collegati         */
/* ------------------------------------------------------------------ */
function blankNonProse(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('code, pre, [data-entity-id]').forEach((el) => {
    const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      if (n.nodeValue) n.nodeValue = n.nodeValue.replace(/[^\n]/g, ' ');
    }
  });
  return doc.body.innerHTML;
}

/**
 * Analisi pura su testi già estratti (nessun DOM): è il percorso usato dal
 * Web Worker e dal fallback sincrono. `text` è il testo visualizzato,
 * `scanText` quello con codice/URL/span collegati oscurati a parità di offset.
 */
export function analyzePlainText(
  text: string,
  scanText: string,
  html: string,
  entities: Entity[],
  ignoredNames: string[],
  types: EntityType[],
  worldDocs: WorldDocText[] = [],
): DetectionResult {
  const ignored = new Set(ignoredNames.map((s) => s.toLowerCase()));
  const allKnown = findKnownMentions(text, html, entities);
  const known = allKnown.filter((k) => !k.linked && !ignored.has(k.name.toLowerCase()));
  const linked = allKnown.filter((k) => k.linked);
  const fresh = detectNewCandidates(scanText, entities, ignored, types, { displayText: text, worldDocs });
  return { known, linked, fresh };
}

export function analyzeDocument(
  html: string,
  entities: Entity[],
  ignoredNames: string[],
  types: EntityType[],
  worldDocs: WorldDocText[] = [],
): DetectionResult {
  const text = htmlToText(html);
  // Testo per i nuovi candidati: codice/URL/span collegati oscurati a parità di offset
  const scanText = htmlToText(blankNonProse(html)).replace(/https?:\/\/\S+|www\.\S+/g, (m) => ' '.repeat(m.length));
  return analyzePlainText(text, scanText, html, entities, ignoredNames, types, worldDocs);
}

/* ------------------------------------------------------------------ */
/* Estrazione testo senza DOM (Web Worker): equivalenti string-based   */
/* ------------------------------------------------------------------ */
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', quot: '"', apos: "'", nbsp: '\u00A0', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', deg: '°', copy: '©', reg: '®', trade: '™',
  agrave: 'à', aacute: 'á', egrave: 'è', eacute: 'é', igrave: 'ì', ograve: 'ò', ugrave: 'ù',
};
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g, (m, body: string) => {
    if (body[0] === '#') {
      const cp = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : m;
    }
    const v = NAMED_ENTITIES[body.toLowerCase()];
    return v !== undefined ? v : m;
  });
}

/**
 * HTML -> testo con sole operazioni su stringa (funziona nei Worker, dove
 * DOMParser non esiste). Replica la semantica di htmlToText: newline a fine
 * blocco/br, entità decodificate, collapse dei newline multipli.
 */
export function htmlToPlainTextFast(html: string): string {
  if (!html) return '';
  let s = html.replace(/&lt;/gi, '\uE000').replace(/&gt;/gi, '\uE001');
  s = decodeEntities(s);
  s = s
    .replace(/<br\b[^>]*>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  s = s.replace(/\uE000/g, '<').replace(/\uE001/g, '>');
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Oscura il contenuto di <code>, <pre> e span con data-entity-id sostituendo
 * i caratteri non-tag con spazi, PRESERVANDO la lunghezza della stringa:
 * gli offset dei nomi fuori dalle zone oscure restano validi.
 */
export function blankNonProseMarkup(html: string): string {
  if (!html) return html;
  const regionRe = /<(code|pre)\b[^>]*>[\s\S]*?<\/\1>|<span\b[^>]*\bdata-entity-id\s*=[^>]*>[\s\S]*?<\/span>/gi;
  const blankInner = (chunk: string) => {
    let out = ''; let inTag = false;
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];
      if (ch === '<') inTag = true;
      if (inTag) { out += ch; if (ch === '>') inTag = false; continue; }
      out += ch === '\n' ? '\n' : ' ';
    }
    return out;
  };
  return html.replace(regionRe, (m) => blankInner(m));
}

/** Testo di scansione "fast": non-prose oscurato + URL oscurati, offset-preservante. */
export function scanTextFromHtml(html: string): string {
  return htmlToPlainTextFast(blankNonProseMarkup(html)).replace(/https?:\/\/\S+|www\.\S+/g, (m) => ' '.repeat(m.length));
}

export function mentionCountFor(entity: Entity, allEntities: Entity[], chapterBodies: string[]): number {
  const names = entityNamesFor(entity);
  let total = 0;
  const countIn = (text: string) => {
    for (const n of names) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(n)}(?![\\p{L}\\p{N}])`, 'giu');
      const mm = text.match(re);
      if (mm) total += mm.length;
    }
  };
  for (const e of allEntities) { if (e.id !== entity.id) countIn(htmlToText(e.body)); }
  for (const b of chapterBodies) countIn(htmlToText(b));
  return total;
}

export function backlinksFor(entity: Entity, allEntities: Entity[], chapters: Array<{ id: string; title: string; body: string }>): Array<{ kind: 'scheda' | 'capitolo'; id: string; label: string; snippet: string; name: string }> {
  const names = entityNamesFor(entity);
  const out: Array<{ kind: 'scheda' | 'capitolo'; id: string; label: string; snippet: string; name: string }> = [];
  const scan = (kind: 'scheda' | 'capitolo', id: string, label: string, html: string) => {
    const text = htmlToText(html);
    for (const n of names) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(n)}(?![\\p{L}\\p{N}])`, 'iu');
      const mm = re.exec(text);
      if (mm) { out.push({ kind, id, label, snippet: snippetAround(text, mm.index, mm[0].length), name: mm[0] }); break; }
    }
  };
  for (const e of allEntities) if (e.id !== entity.id) scan('scheda', e.id, e.title, e.body);
  for (const c of chapters) scan('capitolo', c.id, c.title, c.body);
  return out;
}
