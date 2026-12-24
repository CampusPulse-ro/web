/** What the app and the frame that draws a Word document say to each other (`DocxView`, `docxFrame`). */

export type ToFrame =
  | { type: 'draw'; bytes: ArrayBuffer }
  /** A step in, a step out, or back to the fit. */
  | { type: 'zoom'; step: 1 | -1 | 0 }

export type FromFrame =
  /** The frame's script runs. */
  | { type: 'here' }
  | { type: 'drawn' }
  | { type: 'failed' }
  | { type: 'scrolled' }
  /** The pointer went down in it (an open menu closes, the panel comes forward). */
  | { type: 'pressed' }
  /** A link in the document was followed. */
  | { type: 'open'; address: string }
  /** A key that is the app's: F6 to the next panel, Escape, the zoom's. */
  | { type: 'key'; key: string; shiftKey: boolean; ctrlKey: boolean }
  | { type: 'wheel'; deltaY: number; deltaMode: number }
