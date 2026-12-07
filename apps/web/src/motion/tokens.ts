/** Shared timings for small UI transitions. Scroll motion lives in useHomeScroll. */
export const DURATION = { fast: .2 } as const;
export const EASE = { out: [.16, 1, .3, 1] as const };
export const SPRING = {
  layout: { type: 'spring', stiffness: 320, damping: 30 },
  toggle: { type: 'spring', stiffness: 500, damping: 30 },
} as const;
