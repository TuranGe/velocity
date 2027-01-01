export const MODES = ['focus', 'short-break', 'long-break', 'custom'];

// Breaks are recorded and listed as well, but only this is focus time: it makes up the
// totals, streaks and rankings. The site has the same rule in frontend/src/lib/utils/modes.js.
export const IS_FOCUS = "mode IN ('focus','custom')";
