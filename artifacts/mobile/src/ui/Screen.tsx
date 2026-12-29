import type { ReactNode, Ref } from 'react';
import { RefreshControl, StyleSheet, View, type ScrollView, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '../theme';
import { KeyboardScroll } from './KeyboardScroll';

/**
 * A page: warm background, safe-area padding, and scrolling that keeps a focused field above the keyboard.
 * `onRefresh` adds pull-to-refresh.
 * `scroll={false}` for screens that manage their own list (FlatList).
 */
export function Screen({
  children, onRefresh, refreshing = false, scroll = true, edges = ['top'], scrollRef,
}: {
  children: ReactNode;
  scrollRef?: Ref<ScrollViewInstance>;
  onRefresh?: () => void;
  refreshing?: boolean;
  scroll?: boolean;
  edges?: ('top' | 'bottom')[];
}) {
  return (
    <SafeAreaView style={styles.safe} edges={edges}>
      {scroll ? (
        <KeyboardScroll
          ref={scrollRef}
          contentContainerStyle={styles.content}
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}
        >
          {children}
        </KeyboardScroll>
      ) : (
        <View style={styles.fill}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, paddingBottom: space.xxl * 2, gap: space.lg },
  fill: { flex: 1 },
});
