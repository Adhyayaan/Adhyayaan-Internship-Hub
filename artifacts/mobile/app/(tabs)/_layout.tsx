import { useState } from 'react';
import { Tabs, usePathname } from 'expo-router';
import { Menu } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { NavDrawer } from '../../src/components/nav/NavDrawer';
import { useAuth } from '../../src/lib/auth';
import { ALERTS_ITEM, activeItem, barFor, navFor } from '../../src/lib/nav';
import { ALL_TABS, TAB_FOR_HREF } from '../../src/lib/tabs';
import { colors, fonts, radius } from '../../src/theme';

/** The current tab: a navy pill with a white icon, a soft shadow and a coral dot, so the current page stands out. */
function Pill({ lit, children }: { lit: boolean; children: React.ReactNode }) {
  return (
    <View style={[styles.pill, lit && styles.pillLit]}>
      {children}
      {lit ? <View style={styles.dot} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { width: 64, height: 32, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  pillLit: {
    backgroundColor: colors.primary,
    shadowColor: colors.primary, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
  dot: { position: 'absolute', top: 4, right: 12, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
});

export default function TabsLayout() {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const path = usePathname();
  if (!user) return null;
  const bar = barFor(user);
  const shown = new Map(bar.map((n) => [TAB_FOR_HREF[n.href], n]));
  const drawerItems = [...navFor(user).groups.flatMap((g) => g.items), ALERTS_ITEM];
  const current = activeItem(drawerItems, path)?.href ?? null;
  // More is the drawer's tab: it is lit while a drawer page is open and no bottom-bar item is.
  const moreLit = current !== null && !bar.some((n) => activeItem([n], path));
  const moreColor = moreLit ? colors.primary : colors.mutedForeground;

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.mutedForeground,
          tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.border },
          tabBarLabelStyle: { fontFamily: fonts.bold, fontSize: 11 },
          sceneStyle: { backgroundColor: colors.background },
        }}
      >
        {ALL_TABS.map((name) => {
          if (name === 'more') {
            return (
              <Tabs.Screen
                key={name}
                name="more"
                options={{
                  title: 'More',
                  tabBarIcon: ({ size }) => <Pill lit={moreLit}><Menu color={moreLit ? colors.primaryForeground : moreColor} size={size} strokeWidth={moreLit ? 2.5 : 2} /></Pill>,
                  // Same size and line height as the bar's own labels, so the text is not clipped.
                  tabBarLabel: () => <Text style={{ fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: moreColor }}>More</Text>,
                }}
                // More opens the drawer rather than a page, so the tab itself never takes focus.
                listeners={{ tabPress: (e) => { e.preventDefault(); setMenuOpen(true); } }}
              />
            );
          }
          const item = shown.get(name);
          return (
            <Tabs.Screen
              key={name}
              name={name}
              options={item ? { title: item.label, tabBarIcon: ({ color, size, focused }) => <Pill lit={focused}><item.icon color={focused ? colors.primaryForeground : color} size={size} strokeWidth={focused ? 2.5 : 2} /></Pill> } : { href: null }}
            />
          );
        })}
      </Tabs>
      <NavDrawer open={menuOpen} onClose={() => setMenuOpen(false)} groups={navFor(user).groups} current={current} user={user} />
    </>
  );
}
