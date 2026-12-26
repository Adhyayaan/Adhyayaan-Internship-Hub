import { Tabs } from 'expo-router';
import { Menu } from 'lucide-react-native';
import { useAuth } from '../../src/lib/auth';
import { navFor } from '../../src/lib/nav';
import { ALL_TABS, TAB_FOR_HREF } from '../../src/lib/tabs';
import { colors, fonts } from '../../src/theme';

export default function TabsLayout() {
  const { user } = useAuth();
  if (!user) return null;
  const first = navFor(user).items.slice(0, 4);
  const shown = new Map(first.map((n) => [TAB_FOR_HREF[n.href], n]));

  return (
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
          return <Tabs.Screen key={name} name="more" options={{ title: 'More', tabBarIcon: ({ color, size }) => <Menu color={color} size={size} /> }} />;
        }
        const item = shown.get(name);
        return (
          <Tabs.Screen
            key={name}
            name={name}
            options={item ? { title: item.label, tabBarIcon: ({ color, size }) => <item.icon color={color} size={size} /> } : { href: null }}
          />
        );
      })}
    </Tabs>
  );
}
