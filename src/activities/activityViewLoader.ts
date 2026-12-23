type View = typeof import('./ActivityView')

let loaded: View | null = null

/** The activity view's chunk (`ActivityViewLazy.tsx`), also warmed with the pages. */
export const activityViewLoader = () => import('./ActivityView').then((view) => (loaded = view))

/** The view once its chunk is here: drawn at once then, without a frame of its loading state. */
export const activityViewNow = () => loaded?.ActivityView
