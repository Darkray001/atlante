/**
 * Rilevamento piattaforma per scorciatoie native.
 * Su macOS il modificatore primario è ⌘ (Cmd); altrove Ctrl.
 * Le etichette mostrano i glifi autentici (⌘ ⌥ ⇧ ↩) solo quando serve.
 */
export function isMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || '';
  return /mac/i.test(platform) || /Macintosh|Mac OS X/.test(ua);
}

/** Glifo del modificatore primario per la piattaforma corrente. */
export const MOD_GLYPH = isMac() ? '⌘' : 'Ctrl';

/** Etichetta scorciatoia: versione macOS con glifi, fallback Windows/Linux. */
export function shortcutLabel(mac: string, other: string): string {
  return isMac() ? mac : other;
}
