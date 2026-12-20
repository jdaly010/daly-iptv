import { Platform, useWindowDimensions } from 'react-native';
import { isTV } from './theme';

/** Phones and tablets get a bottom tab bar (like Televizo); TVs and PCs use the top buttons. */
export function useMobileNav(): boolean {
  const { width } = useWindowDimensions();
  return !isTV && Platform.OS !== 'web' && width < 1000;
}
