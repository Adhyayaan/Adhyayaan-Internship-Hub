/**
 * The space kept between a focused field and the top of the keyboard: the wanted `gap` plus any bar riding
 * on the keyboard (`above`), but the gap never takes more than a third of the room a typical keyboard leaves,
 * so on a short screen the field itself is not pushed up under the status bar.
 * shortcut: estimates the keyboard (45% of the window, at most 330) instead of measuring it, because changing
 * the offset while the keyboard animates makes KeyboardAwareScrollView scroll twice; revisit if that is fixed.
 */
export function keyboardGap(windowHeight: number, gap: number, above = 0) {
  const room = windowHeight - Math.min(windowHeight * 0.45, 330) - above;
  return above + Math.max(0, Math.min(gap, room / 3));
}
