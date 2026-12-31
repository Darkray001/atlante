/**
 * Shim di compatibilità: il motore di rilevamento vive in src/engine/.
 * I vecchi import da './detection' continuano a funzionare invariati.
 */
export * from '../engine/entityDetector';
