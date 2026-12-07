import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { ExploreIcon, HomeIcon, LibraryIcon, PlusIcon, ProfileIcon } from '@/components/icons';
import { fonts, type Palette, useColors, useStyles } from '@/theme';

/** Bottom tab bar from the Home artboard: Home, Explore, Create (ink tile), Library, Profile. */
export default function TabsLayout() {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: fonts.bold, fontSize: 11 },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, height: 84, paddingTop: 8 },
        sceneStyle: { backgroundColor: colors.ground },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', tabBarIcon: ({ color, focused }) => <HomeIcon color={color} filled={focused} /> }}
      />
      <Tabs.Screen name="explore" options={{ title: 'Explore', tabBarIcon: ({ color }) => <ExploreIcon color={color} /> }} />
      <Tabs.Screen
        name="create"
        options={{
          title: 'Create',
          tabBarLabel: () => null,
          tabBarAccessibilityLabel: 'Create',
          tabBarIcon: () => (
            <View style={styles.create}>
              <PlusIcon color={colors.surface} />
            </View>
          ),
        }}
      />
      <Tabs.Screen name="library" options={{ title: 'Library', tabBarIcon: ({ color }) => <LibraryIcon color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color }) => <ProfileIcon color={color} /> }} />
    </Tabs>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  create: {
    width: 56,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
});
