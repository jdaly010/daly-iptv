// Text that respects the phone's "larger text" setting, but only up to a point,
// so big system fonts can't push the layout off screen.
import React from 'react';
import { Text as RNText, TextInput as RNTextInput, type TextInputProps, type TextProps } from 'react-native';

const MAX_SCALE = 1.15;

export const Text = React.forwardRef<RNText, TextProps>(function Text(props, ref) {
  return <RNText maxFontSizeMultiplier={MAX_SCALE} {...props} ref={ref} />;
});

export const TextInput = React.forwardRef<RNTextInput, TextInputProps>(function TextInput(props, ref) {
  return <RNTextInput maxFontSizeMultiplier={MAX_SCALE} {...props} ref={ref} />;
});
