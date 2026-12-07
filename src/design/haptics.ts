/**
 * Haptics on the web: `navigator.vibrate` works in Chrome on Android and is silently absent
 * elsewhere. `selection` for choices (a segment, a switch), `success` for "it's on" or "it's done";
 * never on scrolling or switching tabs.
 */
export function haptic(kind: 'selection' | 'success') {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  navigator.vibrate(kind === 'selection' ? 8 : [10, 60, 14])
}
