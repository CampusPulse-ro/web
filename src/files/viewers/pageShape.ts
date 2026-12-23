/** The shape (width over height) of the files' first pages seen in this tab. */
const shapes = new Map<string, number>()

export const rememberShape = (fileId: string, shape: number) => shapes.set(fileId, shape)

/** A file seen before has its own shape, a new one a sheet of paper's, or a slide's. */
export const shapeOf = (fileId: string, slides: boolean) =>
  shapes.get(fileId) ?? (slides ? 16 / 9 : 210 / 297)
