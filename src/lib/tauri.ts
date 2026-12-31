/**
 * Ponte Tauri opzionale (wrapper desktop macOS, src-tauri/).
 *
 * `isTauri()` rileva il runtime Tauri v2 (`__TAURI_INTERNALS__`): nel browser
 * (Safari/Chrome) ogni funzione degrada a no-op e l'app usa le API web
 * standard (IndexedDB `atlante-db`, download, File System Access API).
 * L'import di `@tauri-apps/api` è dinamico e avviene solo dentro Tauri,
 * così il bundle web resta leggero e non dipende dal wrapper nativo.
 */
export function isTauri(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return '__TAURI_INTERNALS__' in w || '__TAURI__' in w;
}

export type MenuActionId =
  | 'info'
  | 'nuova-scheda'
  | 'nuovo-capitolo'
  | 'esporta-zip'
  | 'backup-json'
  | 'focus'
  | 'tema'
  | 'sinistra'
  | 'destra';

/**
 * Si iscrive agli eventi del menu nativo macOS (`atlante-menu` emessi da
 * src-tauri). Nel browser ritorna una funzione di cleanup vuota.
 */
export async function onMenuAction(cb: (id: MenuActionId | string) => void): Promise<() => void> {
  if (!isTauri()) return () => { /* browser: nessun menu nativo */ };
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const unlisten = await listen<string>('atlante-menu', (e) => cb(e.payload));
    return () => { void unlisten(); };
  } catch {
    return () => { /* API non disponibile: degrada in silenzio */ };
  }
}
