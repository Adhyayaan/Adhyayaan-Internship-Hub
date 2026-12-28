import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ChevronRight, LogOut, X } from 'lucide-react-native';
import { useSignOut } from '../../lib/auth';
import { ALERTS_ITEM, type NavGroup, type NavItem } from '../../lib/nav';
import { colors, fonts, radius, space, touch } from '../../theme';
import { T } from '../../ui/Text';

// The More drawer: slides in from the left, opened by the bottom bar's More item. The role's whole navigation
// (its web sidebar groups), the profile, notifications and sign out.
// shortcut: closes by the close button, a backdrop tap or Android back, not by swiping the panel; add a pan gesture if wanted.

// Each group takes one brand colour in turn. ink is for text and icons (AA on the tint); tint is the tile behind an icon.
const PALETTE = [
  { ink: '#2c6d6a', tint: '#e4f2f1' }, // ledger teal
  { ink: '#b8401f', tint: '#fde8e1' }, // coral
  { ink: '#8a5a00', tint: '#fdf1d2' }, // turmeric
  { ink: '#202b6f', tint: '#e6e8f5' }, // navy
] as const;
const DURATION = 240;

export function NavDrawer({ open, onClose, groups, current, user }: {
  open: boolean; onClose: () => void; groups: NavGroup[]; /** href of the page open now, if it is in the drawer */ current: string | null;
  user: { name: string; college: string; email: string };
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { signOut, isPending } = useSignOut();
  const panelWidth = Math.min(width * 0.84, 340);
  const [mounted, setMounted] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) {
      setMounted(true);
      Animated.timing(progress, { toValue: 1, duration: DURATION, useNativeDriver: true }).start();
    } else {
      Animated.timing(progress, { toValue: 0, duration: DURATION - 40, useNativeDriver: true }).start(({ finished }) => { if (finished) setMounted(false); });
    }
  }, [open, progress]);

  const go = (href: string) => { onClose(); router.push(href as never); };
  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View pointerEvents={open ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.scrim, { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={[styles.panel, { width: panelWidth, paddingTop: insets.top, paddingBottom: insets.bottom, transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-panelWidth, 0] }) }] }]}
      >
        <View style={styles.header}>
          <Pressable accessibilityRole="link" accessibilityLabel={`Your profile, ${user.name}`} onPress={() => go('/profile')} style={({ pressed }) => [styles.me, pressed && styles.pressed]}>
            <View style={styles.avatar}><T style={styles.initials}>{initials}</T></View>
            <View style={styles.flex}>
              <T variant="label" numberOfLines={1} style={styles.meName}>{user.name}</T>
              <T variant="small" numberOfLines={1} style={styles.meSub}>{user.college || user.email}</T>
            </View>
          </Pressable>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" hitSlop={8} style={styles.close}>
            <X size={20} color={colors.primaryForeground} />
          </Pressable>
        </View>
        {/* The web's dashboard banner stripe: coral, turmeric and teal. */}
        <View style={styles.stripe}>
          <View style={[styles.stripeSeg, { backgroundColor: colors.accent }]} />
          <View style={[styles.stripeSeg, { backgroundColor: colors.turmeric }]} />
          <View style={[styles.stripeSeg, { backgroundColor: colors.ledger }]} />
        </View>

        <ScrollView contentContainerStyle={[styles.body, { paddingBottom: space.xl }]}>
          {groups.map((g, gi) => {
            const accent = PALETTE[gi % PALETTE.length]!;
            return (
              <View key={g.title || 'all'} style={styles.group}>
                {g.title ? (
                  <View style={styles.groupHead}>
                    <View style={[styles.dot, { backgroundColor: accent.ink }]} />
                    <T variant="label" style={[styles.groupTitle, { color: accent.ink }]}>{g.title}</T>
                  </View>
                ) : null}
                <View style={styles.card}>
                  {g.items.map((n) => <Row key={n.href} item={n} accent={accent} active={n.href === current} onPress={() => go(n.href)} />)}
                </View>
              </View>
            );
          })}
          <View style={styles.group}>
            <View style={styles.card}>
              <Row item={ALERTS_ITEM} accent={PALETTE[1]} active={ALERTS_ITEM.href === current} onPress={() => go(ALERTS_ITEM.href)} />
            </View>
          </View>
          <Pressable
            onPress={() => { onClose(); void signOut(); }}
            disabled={isPending}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
          >
            <LogOut size={18} color={PALETTE[1].ink} />
            <T style={[styles.signOutText, { color: PALETTE[1].ink }]}>{isPending ? 'Signing out…' : 'Sign out'}</T>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

function Row({ item, accent, active, onPress }: { item: NavItem; accent: { ink: string; tint: string }; active: boolean; onPress: () => void }) {
  const Icon = item.icon;
  // The current page: a coloured rail, a tinted row and the label in the group's ink, so it reads without colour alone (aria-selected, the rail).
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityState={{ selected: active }}
      accessibilityLabel={active ? `${item.label}, current page` : item.label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, active && { backgroundColor: accent.tint }, pressed && styles.pressed]}
    >
      <View style={[styles.rail, { backgroundColor: active ? accent.ink : 'transparent' }]} />
      <View style={[styles.tile, { backgroundColor: accent.tint }]}><Icon size={18} color={accent.ink} /></View>
      <T variant="label" numberOfLines={2} style={[styles.flex, active && { color: accent.ink }]}>{item.label}</T>
      {active ? <View style={[styles.here, { backgroundColor: accent.ink }]}><T style={styles.hereText}>Here</T></View> : <ChevronRight size={18} color={colors.mutedForeground} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  scrim: { backgroundColor: '#161b3b' },
  panel: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: colors.background, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 18, shadowOffset: { width: 4, height: 0 }, elevation: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.lg, paddingBottom: space.md, backgroundColor: colors.primary },
  me: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.lg },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.turmeric, alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#111831', fontSize: 17, fontFamily: fonts.black },
  meName: { color: colors.primaryForeground, fontSize: 16 },
  meSub: { color: 'rgba(252,249,243,0.72)' },
  close: { width: touch, height: touch, borderRadius: touch / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(252,249,243,0.12)' },
  stripe: { flexDirection: 'row', height: 5 },
  stripeSeg: { flex: 1 },
  body: { padding: space.lg, gap: space.lg },
  group: { gap: space.sm },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  groupTitle: { fontSize: 13 },
  card: { borderRadius: radius.card, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { minHeight: touch + 10, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.sm, paddingRight: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rail: { alignSelf: 'stretch', width: 4, borderRadius: 2, marginVertical: 8 },
  here: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.full },
  hereText: { color: colors.white, fontFamily: fonts.bold, fontSize: 10, lineHeight: 13 },
  tile: { width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  signOut: { minHeight: touch + 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, borderRadius: radius.lg, backgroundColor: '#fde8e1' },
  signOutText: { fontFamily: fonts.bold, fontSize: 15 },
  pressed: { opacity: 0.85 },
});
