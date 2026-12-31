# Atlante®

**Atlante®** è un’applicazione web *local-first* per il worldbuilding e la scrittura di fiction: enciclopedia delle schede (**Mondo**) e laboratorio narrativo (**Quill**) in un unico workspace calmo, senza account, senza limiti e senza backend.

Tutto vive nel browser, in IndexedDB (`atlante-db`), con salvataggio automatico e indicatore «Salvato in locale».

## Avvio

```bash
npm install
npm run dev     # sviluppo su http://localhost:5173
npm run build   # build di produzione in dist/
```

## Mondo e Quill

- **Mondo** — schede di Personaggi, Luoghi, Fazioni, Eventi, Oggetti, Concetti e Sistemi e Note libere (più tipi personalizzati con icona, colore e campi infobox propri). Ogni scheda ha alias, tag, stato, scheda padre, infobox riordinabile con campi collegabili ad altre schede, copertina e corpo in rich text con comandi `/` e menzioni `@`.
- **Quill** — Storie → Parti/Atti → Capitoli, riordinabili per trascinamento, con POV, luogo, timeline, stato, sinossi, conteggio parole e obiettivo di sessione. «Leggi storia intera» mostra il manoscritto completo.
- Viste **Scheda**, **Indice/Tabella** (con modifica inline di stato e tag) e **Albero** gerarchico; ordinamento manuale, alfabetico, per modifica/creazione/menzioni/stato; filtri per tipo, stato, tag, padre e «schede incomplete».

## Rilevamento intelligente delle entità

- **Tier 1 (locale, debounced 450 ms)** — riconosce titoli e alias esistenti (corrispondenza più lunga prima, sottolineatura punteggiata) e propone nuovi nomi propri come *Seraphine di Valcora* o *Torre delle Nebbie* (sottolineatura ondulata ambra), con filtro antirumore per inizio frase, stopword italiane e **Lista ignorati** del mondo. L’euristica indovina il tipo dal contesto (*monte/fiume/porto* → Luoghi, *ordine/gilda/casata* → Fazioni, *spada/anello/reliquia* → Oggetti, *guerra/assedio/trattato* → Eventi, verbi di dialogo → Personaggi).
- Dal pannello **Entità rilevate** o dal popover nel testo: *Crea scheda*, *Unisci come alias*, *Collega tutte*, *Ignora qui*, *Ignora sempre*, creazione multipla delle selezionate. Il cursore resta nel documento: non perdi il punto in cui stavi scrivendo.
- **Tier 2 (opzionale)** — nelle Impostazioni puoi attivare il connettore Ollama locale (`http://localhost:11434`, modello configurabile): viene inviato solo il paragrafo intorno al nome per rifinire tipo, alias e riassunto. Se Ollama è offline, si torna automaticamente al Tier 1.

## Esportazione

- **ZIP Markdown** `atlante-<mondo>.zip` con frontmatter YAML (compatibile Obsidian/Chronicler) e indice.
- **Backup JSON** completo `atlante-backup.json`, con importazione e ripristino.
- Nei browser con File System Access API, il pulsante **«Collega cartella locale»** (Impostazioni) scrive il backup direttamente su disco a ogni modifica.

## macOS (Apple Silicon, nativo `aarch64`)

Atlante può girare anche come app desktop nativa su Mac con chip Apple Silicon, tramite un wrapper **Tauri v2** (`src-tauri/`, WKWebView leggero, nessun Electron): titolo in overlay dietro i semafori nativi, menu macOS (Atlante® · File · Modifica · Vista · Finestra) collegato alle azioni reali, e stessa interfaccia web in Safari/Chrome senza alcuna modifica (rilevamento automatico `isTauri()`, degrado elegante alle API del browser).

Per costruire il `.dmg` sul tuo Mac (M4 o altro Apple Silicon):

```bash
rustup target add aarch64-apple-darwin
npm install
npm run build:mac   # produce .app e .dmg in src-tauri/target/aarch64-apple-darwin/release/bundle/
npm run dev:mac     # in alternativa: sviluppo con ricarica live
```

`npm run build` (web) resta indipendente da Rust e continua a funzionare ovunque.

## Aspetto (chiari/scuro/sistema, accenti, tipografia)

Interfaccia in stile "SwiftUI incontra editoriale caldo": materiali vibranti solo sulle rails laterali, hairline, conteggi tabulari, pannelli ridimensionabili trascinando il bordo. In **Impostazioni → Aspetto** scegli il tema (**Sistema** segue macOS, **Chiaro**, **Scuro**) e l'**accento** (Grafite, Ambra, Salvia, Ardesia, Borgogna). Nella toolbar dell'editor (icona **Aa**) cambi la tipografia di lettura — Editoriale (New York/Newsreader), Sistema (SF Pro), Macchina da scrivere (SF Mono) — con dimensioni Piccolo/Medio/Grande e larghezza Stretta 62ch · Bilanciata 70ch · Ampia 80ch.

## Scorciatoie

- `⌘K` — ricerca rapida · `⌘⇧F` — modalità concentrazione · `⌘1/⌘2` — Mondo/Quill · `⌘\` e `⌘⌥\` — pannelli laterali · `⌥N` — prossima menzione non revisionata (su Windows/Linux: Ctrl al posto di ⌘)
- `/` — blocchi rapidi · `@` — collega una scheda · `Ctrl/Cmd + clic` su un collegamento — anteprima rapida senza lasciare il capitolo

Al primo avvio viene creato il mondo dimostrativo *Il Regno di Bruma*, con schede collegate, una storia in due capitoli e nomi «da inventare» pronti da rilevare mentre scrivi.
