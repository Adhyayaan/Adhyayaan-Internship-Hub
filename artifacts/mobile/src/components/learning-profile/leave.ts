import type { MutableRefObject } from 'react';
import { Alert } from 'react-native';
import { profileText as tr, type Lang } from '../../shared';

/** Runs `go` now, or after a confirm while answers are still being saved (the web's window.confirm). */
export function confirmLeave(lang: Lang, pendingRef: MutableRefObject<boolean>, go: () => void) {
  if (!pendingRef.current) { go(); return; }
  Alert.alert(tr(lang, 'title'), tr(lang, 'leaveWarning'), [{ text: tr(lang, 'back'), style: 'cancel' }, { text: tr(lang, 'continue'), onPress: go }]);
}
