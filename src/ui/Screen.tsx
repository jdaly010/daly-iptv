import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, isTV, s } from './theme';

/** Screen container that keeps content clear of the status bar, notch and gesture bar. */
export function Screen({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const insets = useSafeAreaInsets();
  const pad = isTV ? s(28) : s(12);
  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: colors.bg,
          paddingTop: (isTV ? s(20) : s(8)) + insets.top,
          paddingBottom: (isTV ? s(20) : s(6)) + insets.bottom,
          paddingLeft: pad + insets.left,
          paddingRight: pad + insets.right,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
