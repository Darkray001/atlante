/**
 * Client di rilevamento con Web Worker e fallback sincrono.
 *
 * Se `Worker` esiste (browser moderni, inclusa WKWebView di Tauri) il Tier 1
 * gira in `src/workers/entityWorker.ts` e il main thread resta libero per la
 * digitazione; le risposte portano un `requestId` crescente così il
 * chiamante può ignorare i risultati obsoleti (cancellazione cooperativa).
 * Dove `Worker` manca (test Node, ambienti limitati) si ricade sulla stessa
 * analisi pura in modo sincrono: risultati identici, solo sul thread corrente.
 */
import type { Entity, EntityType } from './types';
import {
  analyzePlainText, htmlToPlainTextFast, scanTextFromHtml,
  type DetectionResult, type WorldDocText,
} from '../engine/entityDetector';

export type { DetectionResult, WorldDocText };

/** Fallback sincrono: stessa pipeline del Worker, senza DOM. */
export function syncDetect(
  html: string,
  entities: Entity[],
  ignoredNames: string[],
  types: EntityType[],
  worldDocs: WorldDocText[] = [],
): DetectionResult {
  const text = htmlToPlainTextFast(html);
  return analyzePlainText(text, scanTextFromHtml(html), html, entities, ignoredNames, types, worldDocs);
}

type Args = [string, Entity[], string[], EntityType[], WorldDocText[]];
interface Pending { resolve: (r: DetectionResult) => void; args: Args; }

let worker: Worker | null | undefined;
const pending = new Map<number, Pending>();
let seq = 0;

function ensureWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    if (typeof Worker === 'undefined') { worker = null; return null; }
    const w = new Worker(new URL('../workers/entityWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ requestId: number; result: DetectionResult }>) => {
      const p = pending.get(e.data.requestId);
      if (p) { pending.delete(e.data.requestId); p.resolve(e.data.result); }
    };
    w.onerror = () => {
      // Mai lasciare il chiamante appeso: risolvi tutto in sincrono.
      worker = null;
      try { w.terminate(); } catch { /* già chiuso */ }
      for (const [id, p] of Array.from(pending.entries())) {
        pending.delete(id);
        try { p.resolve(syncDetect(...p.args)); } catch { p.resolve({ known: [], linked: [], fresh: [] }); }
      }
    };
    worker = w;
  } catch {
    worker = null;
  }
  return worker;
}

/** True se il rilevamento sta girando nel Worker dedicato. */
export function detectionWorkerActive(): boolean {
  return ensureWorker() !== null;
}

export function detectAsync(
  html: string,
  entities: Entity[],
  ignoredNames: string[],
  types: EntityType[],
  worldDocs: WorldDocText[] = [],
): Promise<DetectionResult> {
  const w = ensureWorker();
  if (!w) return Promise.resolve(syncDetect(html, entities, ignoredNames, types, worldDocs));
  const requestId = ++seq;
  return new Promise((resolve) => {
    pending.set(requestId, { resolve, args: [html, entities, ignoredNames, types, worldDocs] });
    try {
      w.postMessage({ requestId, html, entities, ignoredNames, types, worldDocs });
    } catch {
      pending.delete(requestId);
      resolve(syncDetect(html, entities, ignoredNames, types, worldDocs));
    }
  });
}
