const STEPS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]

/** The next step up or down from `value` (a CSS zoom factor). */
export function stepZoom(value: number, direction: 1 | -1): number {
  if (direction > 0) return STEPS.find((step) => step > value + 0.001) ?? STEPS.at(-1)!
  return [...STEPS].reverse().find((step) => step < value - 0.001) ?? STEPS[0]
}
