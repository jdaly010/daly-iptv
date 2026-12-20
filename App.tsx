import React, { useEffect } from 'react';
import { BackHandler, Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { store, useApp } from './src/state/store';
import { handleBack } from './src/ui/back';
import { colors } from './src/ui/theme';
import { HomeScreen } from './src/screens/Home';
import { GuideScreen } from './src/screens/Guide';
import { SettingsScreen } from './src/screens/Settings';
import { RecordingsScreen } from './src/screens/Recordings';
import { PlayerScreenView } from './src/screens/Player';
import { SeriesScreen, VodScreen } from './src/screens/Vod';
import { SearchScreen } from './src/screens/Search';
import { BottomNav } from './src/ui/BottomNav';
import { useMobileNav } from './src/ui/nav';

function goBack(): boolean {
  if (handleBack()) return true;
  return store.back();
}

export default function App() {
  const screen = useApp((st) => st.screen);

  useEffect(() => {
    void store.start();
    if (Platform.OS === 'web') {
      const onKey = (e: KeyboardEvent) => {
        const t = e.target as HTMLElement | null;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
        if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'BrowserBack') goBack();
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  }, []);

  let content: React.ReactNode;
  switch (screen.name) {
    case 'guide':
      content = <GuideScreen />;
      break;
    case 'settings':
      content = <SettingsScreen />;
      break;
    case 'recordings':
      content = <RecordingsScreen />;
      break;
    case 'vod':
      content = <VodScreen key={screen.kind} kind={screen.kind} />;
      break;
    case 'search':
      content = <SearchScreen />;
      break;
    case 'series':
      content = <SeriesScreen key={screen.item.id} item={screen.item} />;
      break;
    case 'player':
      content = <PlayerScreenView key={JSON.stringify(screen)} screen={screen} />;
      break;
    default:
      content = <HomeScreen />;
  }

  return (
    <SafeAreaProvider style={styles.root}>
      <StatusBar style="light" hidden={screen.name === 'player'} />
      <Shell showNav={screen.name !== 'player'}>{content}</Shell>
    </SafeAreaProvider>
  );
}

/** Phones get the bottom tab bar; screens above it don't need the bottom safe-area gap. */
function Shell({ showNav, children }: { showNav: boolean; children: React.ReactNode }) {
  const mobileNav = useMobileNav();
  const insets = useSafeAreaInsets();
  if (!(mobileNav && showNav)) return <>{children}</>;
  return (
    <View style={{ flex: 1 }}>
      <SafeAreaInsetsContext.Provider value={{ ...insets, bottom: 0 }}>
        <View style={{ flex: 1 }}>{children}</View>
      </SafeAreaInsetsContext.Provider>
      <BottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});
