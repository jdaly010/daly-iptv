import React, { useEffect } from 'react';
import { BackHandler, Platform, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { store, useApp } from './src/state/store';
import { handleBack } from './src/ui/back';
import { colors } from './src/ui/theme';
import { HomeScreen } from './src/screens/Home';
import { GuideScreen } from './src/screens/Guide';
import { SettingsScreen } from './src/screens/Settings';
import { RecordingsScreen } from './src/screens/Recordings';
import { PlayerScreenView } from './src/screens/Player';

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
    case 'player':
      content = <PlayerScreenView key={JSON.stringify(screen)} screen={screen} />;
      break;
    default:
      content = <HomeScreen />;
  }

  return (
    <SafeAreaProvider style={styles.root}>
      <StatusBar style="light" hidden={screen.name === 'player'} />
      {content}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});
