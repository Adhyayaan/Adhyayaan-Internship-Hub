import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Bell, ChevronRight, LogOut } from 'lucide-react-native';
import { useAuth, useSignOut } from '../../src/lib/auth';
import { navFor, type NavItem } from '../../src/lib/nav';
import { colors, radius, space, touch } from '../../src/theme';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { PageHeader } from '../../src/ui/bits';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';

function Row({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push(item.href as never)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.rowIcon}><Icon size={18} color={colors.primary} /></View>
      <T variant="label" style={styles.flex}>{item.label}</T>
      <ChevronRight size={18} color={colors.mutedForeground} />
    </Pressable>
  );
}

/** Everything in the role's web sidebar, in its groups, plus notifications and sign out. */
export default function More() {
  const { user } = useAuth();
  const { signOut, isPending } = useSignOut();
  if (!user) return null;
  const { groups } = navFor(user);
  return (
    <Screen>
      <PageHeader kicker="Menu" title={user.name} sub={user.email} />
      {groups.map((g) => (
        <View key={g.title || 'all'} style={styles.group}>
          {g.title ? <T variant="kicker" style={styles.groupTitle}>{g.title}</T> : null}
          <Card style={styles.list}>{g.items.map((n) => <Row key={n.href} item={n} />)}</Card>
        </View>
      ))}
      <Card style={styles.list}><Row item={{ href: '/notifications', label: 'Notifications', icon: Bell }} /></Card>
      <Button variant="outline" icon={LogOut} onPress={signOut} loading={isPending}>Sign out</Button>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: space.sm },
  groupTitle: { color: colors.mutedForeground },
  list: { padding: 0, overflow: 'hidden' },
  row: { minHeight: touch + 8, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowIcon: { width: 32, height: 32, borderRadius: radius.sm, backgroundColor: colors.secondary, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: colors.muted },
});
