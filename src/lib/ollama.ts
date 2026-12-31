/** Shim di compatibilità: il client Ollama vive in src/engine/ollamaClient.ts. */
export { ollamaSuggest, ollamaPing, ollamaListModels, enrichCandidates, type OllamaSuggestion } from '../engine/ollamaClient';
