// Local fallback for the safe-area pattern. Replace with the design-system version when sirloinbh/design-system#117 ships.

/** Padding that keeps a bottom-fixed bar above the home indicator of a notched phone. */
export const SAFE_AREA_BOTTOM = 'pb-[env(safe-area-inset-bottom)]';

/** Side padding that keeps a bar clear of a landscape notch, never less than the page gutter. */
export const SAFE_AREA_X =
  'pr-[max(env(safe-area-inset-right),0.5rem)] pl-[max(env(safe-area-inset-left),0.5rem)]';

/** Height of the bottom tab bar content, without the safe-area inset. The page leaves this much room at the bottom. */
export const BOTTOM_BAR_SPACE = 'h-[calc(4rem+env(safe-area-inset-bottom))]';
