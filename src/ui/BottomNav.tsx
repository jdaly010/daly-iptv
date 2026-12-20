import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store, useApp } from '../state/store';
import { Text } from './AppText';
import { colors, font, s } from './theme';

type Tab = { key: string; label: string; icon: keyof typeof Ionicons.glyphMap; go: () => void; active: boolean };

/** Televizo-style tab bar along the bottom of phone screens. */
export function BottomNav() {
  const screen = useApp((st) => st.screen);
  useApp((st) => st.groups);
  const insets = useSafeAreaInsets();
  const vod = store.vodAvailable();
  const name = screen.name;
  const tabs: Tab[] = [
    { key: 'live', label: 'Live TV', icon: 'tv-outline', go: () => store.goHome(), active: name === 'home' },
    { key: 'guide', label: 'Guide', icon: 'calendar-outline', go: () => store.goTo({ name: 'guide' }), active: name === 'guide' },
  ];
  if (vod) {
    tabs.push(
      { key: 'movies', label: 'Movies', icon: 'film-outline', go: () => store.goTo({ name: 'vod', kind: 'movie' }), active: name === 'vod' && screen.kind === 'movie' },
      { key: 'shows', label: 'Shows', icon: 'albums-outline', go: () => store.goTo({ name: 'vod', kind: 'series' }), active: (name === 'vod' && screen.kind === 'series') || name === 'series' },
    );
  }
  tabs.push(
    { key: 'search', label: 'Search', icon: 'search-outline', go: () => store.goTo({ name: 'search' }), active: name === 'search' },
    { key: 'more', label: 'More', icon: 'settings-outline', go: () => store.goTo({ name: 'settings' }), active: name === 'settings' || name === 'recordings' },
  );
  return (
    <View style={[nv.bar, { paddingBottom: Math.max(insets.bottom, s(4)), paddingLeft: insets.left, paddingRight: insets.right }]}>
      {tabs.map((t) => (
        <Pressable key={t.key} onPress={t.go} style={nv.tab} accessibilityRole="button" accessibilityLabel={t.label}>
          <Ionicons name={t.icon} size={s(22)} color={t.active ? colors.accent : colors.textDim} />
          <Text style={[nv.label, t.active && { color: colors.text }]} numberOfLines={1}>
            {t.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const nv = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: colors.panel, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: s(6) },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: s(2) },
  label: { color: colors.textDim, fontSize: font.tiny, marginTop: 2, fontWeight: '600' },
});
