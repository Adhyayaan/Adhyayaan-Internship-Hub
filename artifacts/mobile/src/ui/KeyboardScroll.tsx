import { forwardRef } from 'react';
import type { ScrollView } from 'react-native';
import { KeyboardAwareScrollView, useWindowDimensions, type KeyboardAwareScrollViewProps } from 'react-native-keyboard-controller';
import { touch } from '../theme';
import { keyboardGap } from './keyboard';

/** Room under a focused field: one row (a link, a hint or the next field) and a full button. */
const GAP = touch * 3 + 16;

/**
 * The app's scrolling container for anything with a text field. When a field is focused it scrolls so the
 * field, the row under it and a button stay above the keyboard; it follows the caret in multiline fields and
 * adds the keyboard's height at the end so the last button can still be reached. Works the same on Android
 * (edge-to-edge) and iOS, in screens and inside a Modal. `above`: the height of a bar riding on the keyboard
 * (a KeyboardStickyView footer), so the field is kept above that bar too.
 */
export const KeyboardScroll = forwardRef<ScrollView, Omit<KeyboardAwareScrollViewProps, 'bottomOffset'> & { above?: number }>(function KeyboardScroll(
  { above = 0, keyboardShouldPersistTaps = 'handled', ...props },
  ref,
) {
  const { height } = useWindowDimensions();
  return <KeyboardAwareScrollView ref={ref} bottomOffset={keyboardGap(height, GAP, above)} keyboardShouldPersistTaps={keyboardShouldPersistTaps} {...props} />;
});
