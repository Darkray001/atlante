/**
 * Atlante® Entity Worker — Tier 1 in un Web Worker dedicato.
 *
 * Riceve HTML + proiezioni leggere delle entità (id/titolo/alias) + tipi +
 * indice cross-documento già in testo piano, esegue l'analisi pura
 * (analyzePlainText) fuori dal main thread e risponde con lo stesso
 * `requestId`: il chiamante scarta le risposte obsolete, così la digitazione
 * in Tiptap non viene mai bloccata, anche su capitoli lunghi e Mondi grandi.
 * Nessun DOM disponibile qui: solo funzioni string-based del motore.
 */
import { analyzePlainText, htmlToPlainTextFast, scanTextFromHtml, type DetectionResult, type WorldDocText } from '../engine/entityDetector';
import type { Entity, EntityType } from '../lib/types';

export interface EntityWorkerRequest {
  requestId: number;
  html: string;
  entities: Entity[];
  ignoredNames: string[];
  types: EntityType[];
  worldDocs: WorldDocText[];
}
export interface EntityWorkerResponse {
  requestId: number;
  result: DetectionResult;
}

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<EntityWorkerRequest>) => void) | null;
  postMessage: (m: EntityWorkerResponse) => void;
};

ctx.onmessage = (e) => {
  const { requestId, html, entities, ignoredNames, types, worldDocs } = e.data;
  const text = htmlToPlainTextFast(html);
  const scanText = scanTextFromHtml(html);
  const result = analyzePlainText(text, scanText, html, entities, ignoredNames, types, worldDocs);
  ctx.postMessage({ requestId, result });
};
