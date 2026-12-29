import { forwardRef, type Ref } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { KeyboardAwareScrollView, useWindowDimensions, type KeyboardAwareScrollViewProps, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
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
export const KeyboardScroll = forwardRef<ScrollViewInstance, Omit<KeyboardAwareScrollViewProps, 'bottomOffset'> & { above?: number }>(function KeyboardScroll(
  { above = 0, keyboardShouldPersistTaps = 'handled', ...props },
  ref,
) {
  const { height } = useWindowDimensions();
  // Its ref is a ScrollView instance plus assureFocusedInputVisible, so callers that only scroll can hold it as a ScrollViewInstance.
  return <KeyboardAwareScrollView ref={ref as Ref<KeyboardAwareScrollViewRef>} bottomOffset={keyboardGap(height, GAP, above)} keyboardShouldPersistTaps={keyboardShouldPersistTaps} {...props} />;
});
