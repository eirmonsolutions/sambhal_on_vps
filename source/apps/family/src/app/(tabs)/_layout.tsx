import { color, Icon, type IconName } from '@sambhal/app-core';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const TABS: [string, string, IconName][] = [
  ['index', 'Home', 'home'], ['updates', 'Updates', 'newspaper'], ['care', 'Care', 'heart'],
  ['messages', 'Messages', 'chatbubbles'], ['more', 'More', 'menu'],
];

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: color.navy, tabBarInactiveTintColor: color.inkSoft, headerTitleStyle: { color: color.ink }, tabBarLabelStyle: { fontSize: 12, lineHeight: 16 }, tabBarStyle: { height: 62 + bottom, paddingTop: 4, paddingBottom: 6 + bottom } }}>
      {TABS.map(([name, title, icon]) => (
        <Tabs.Screen key={name} name={name} options={{ title, headerShown: name !== 'index', tabBarIcon: ({ color: tint, focused }) => <Icon name={focused ? icon : (`${icon}-outline` as IconName)} tint={String(tint)} /> }} />
      ))}
    </Tabs>
  );
}
