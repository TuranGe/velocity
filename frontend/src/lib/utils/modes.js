/** Whether time in this mode is focus time, as in backend/modes.js. Breaks are not. */
export function isFocus(mode) {
  return mode === 'focus' || mode === 'custom';
}
