import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleProp, StyleSheet, Switch, View, ViewStyle } from 'react-native';
import { Text, TextInput } from './AppText';
import { colors, font, isTV, s } from './theme';

type FocusChildren = React.ReactNode | ((focused: boolean) => React.ReactNode);

export interface FocusableProps {
  onPress?: () => void;
  onLongPress?: () => void;
  onFocus?: () => void;
  selected?: boolean;
  preferred?: boolean; // initial TV focus
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  focusedStyle?: StyleProp<ViewStyle>;
  children: FocusChildren;
}

/** A button-like row that works with TV remotes, touch, mouse and keyboard. */
export function Focusable(props: FocusableProps) {
  const { onPress, onLongPress, onFocus, selected, preferred, disabled, style, focusedStyle, children } = props;
  // track focus ourselves too, so the highlight never depends on one code path
  const [hasFocus, setHasFocus] = useState(false);
  const P = Pressable as any; // tvOS/Android TV props (focused state, hasTVPreferredFocus) aren't in the base typings
  return (
    <P
      onPress={onPress}
      onLongPress={onLongPress}
      onFocus={() => {
        setHasFocus(true);
        onFocus?.();
      }}
      onBlur={() => setHasFocus(false)}
      disabled={disabled}
      hasTVPreferredFocus={preferred}
      delayLongPress={600}
      style={(state: { pressed: boolean; focused?: boolean; hovered?: boolean }) => {
        const f = !!state.focused || hasFocus;
        return [
          styles.base,
          selected && styles.selected,
          (f || state.hovered) && styles.focused,
          f && isTV && styles.tvFocused,
          state.pressed && styles.pressed,
          disabled && { opacity: 0.4 },
          style,
          f && focusedStyle,
        ];
      }}
    >
      {(state: { focused?: boolean }) =>
        typeof children === 'function' ? (children as (f: boolean) => React.ReactNode)(!!state.focused || hasFocus) : children
      }
    </P>
  );
}

export function Button({
  label,
  onPress,
  preferred,
  kind = 'normal',
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  preferred?: boolean;
  kind?: 'normal' | 'primary' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Focusable
      onPress={onPress}
      preferred={preferred}
      disabled={disabled}
      style={[
        styles.button,
        kind === 'primary' && { backgroundColor: colors.accent },
        kind === 'danger' && { borderColor: colors.live },
        style,
      ]}
    >
      {(f) => <Text style={[styles.buttonText, f && { color: colors.accentText }]}>{label}</Text>}
    </Focusable>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>;
}

export function Logo({ uri, size, name }: { uri: string; size: number; name: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  if (!uri || failed) {
    const initials = name
      .replace(/^[^A-Za-z0-9]*([A-Za-z]{2,4}\s*[:|])?/, '')
      .trim()
      .slice(0, 3)
      .toUpperCase();
    return (
      <View style={[styles.logoBox, { width: size, height: size }]}>
        <Text style={{ color: colors.textDim, fontSize: size * 0.28, fontWeight: '700' }}>{initials}</Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={{ width: size, height: size, borderRadius: 6 }}
      resizeMode="contain"
      onError={() => setFailed(true)}
    />
  );
}

export function ProgressBar({ value, color = colors.accent }: { value: number; color?: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${v * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

export function SectionLabel({ text }: { text: string }) {
  return <Text style={styles.section}>{text}</Text>;
}

export function SettingRow({
  title,
  subtitle,
  onPress,
  preferred,
  right,
  onLongPress,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  preferred?: boolean;
  right?: React.ReactNode;
}) {
  return (
    <Focusable onPress={onPress} onLongPress={onLongPress} preferred={preferred} style={styles.settingRow}>
      {(f) => (
        <>
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingTitle, f && { color: colors.accentText }]} numberOfLines={2}>
              {title}
            </Text>
            {!!subtitle && (
              <Text style={[styles.settingSub, f && { color: '#dfe8f5' }]} numberOfLines={3}>
                {subtitle}
              </Text>
            )}
          </View>
          {right}
        </>
      )}
    </Focusable>
  );
}

export function ToggleRow({
  title,
  subtitle,
  value,
  onChange,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <SettingRow
      title={title}
      subtitle={subtitle}
      onPress={() => onChange(!value)}
      right={
        isTV ? (
          <Text style={{ color: value ? colors.good : colors.textDim, fontSize: font.body, fontWeight: '700' }}>
            {value ? 'ON' : 'OFF'}
          </Text>
        ) : (
          <Switch value={value} onValueChange={onChange} />
        )
      }
    />
  );
}

export function RadioRow({ title, subtitle, checked, onPress }: { title: string; subtitle?: string; checked: boolean; onPress: () => void }) {
  return (
    <SettingRow
      title={title}
      subtitle={subtitle}
      onPress={onPress}
      right={<Text style={{ color: checked ? colors.good : colors.textDim, fontSize: font.heading }}>{checked ? '●' : '○'}</Text>}
    />
  );
}

export function Field({
  label,
  value,
  onChange,
  secure,
  placeholder,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  secure?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <View style={{ marginBottom: s(10) }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        secureTextEntry={secure}
        placeholder={placeholder}
        placeholderTextColor={colors.textDim}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={autoFocus}
        style={styles.input}
      />
    </View>
  );
}

/** Simple full-screen-dimmed dialog that works with remotes and touch. */
export function Dialog({
  visible,
  title,
  onClose,
  children,
  width = 560,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.dim}>
        <View style={[styles.dialog, { width: '92%', maxWidth: s(width) }]}>
          <Text style={styles.dialogTitle} numberOfLines={2}>
            {title}
          </Text>
          <ScrollView style={{ maxHeight: s(520) }} contentContainerStyle={{ paddingBottom: s(4) }}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function TextPrompt({
  visible,
  title,
  label,
  initial,
  onDone,
  onClose,
}: {
  visible: boolean;
  title: string;
  label: string;
  initial: string;
  onDone: (v: string) => void;
  onClose: () => void;
}) {
  const [v, setV] = useState(initial);
  useEffect(() => {
    if (visible) setV(initial);
  }, [visible, initial]);
  return (
    <Dialog visible={visible} title={title} onClose={onClose}>
      <Field label={label} value={v} onChange={setV} autoFocus={!isTV} />
      <Row style={{ justifyContent: 'flex-end', gap: s(8) }}>
        <Button label="Cancel" onPress={onClose} />
        <Button label="Save" kind="primary" onPress={() => onDone(v)} />
      </Row>
    </Dialog>
  );
}

export const styles = StyleSheet.create({
  base: { borderRadius: 8, borderWidth: isTV ? 3 : 2, borderColor: 'transparent' },
  selected: { backgroundColor: colors.selected },
  focused: { backgroundColor: colors.accent, borderColor: '#00e5ff' },
  // TVs are watched from across the room: make the cursor impossible to miss
  tvFocused: {
    borderColor: '#ffffff',
    transform: [{ scale: 1.04 }],
    shadowColor: '#00e5ff',
    shadowOpacity: 0.9,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
    zIndex: 2,
  },
  pressed: { opacity: 0.85 },
  button: {
    paddingHorizontal: s(16),
    paddingVertical: s(9),
    backgroundColor: colors.panelAlt,
    borderColor: colors.border,
    alignItems: 'center',
  },
  buttonText: { color: colors.text, fontSize: font.body, fontWeight: '600' },
  logoBox: { borderRadius: 6, backgroundColor: colors.panelAlt, alignItems: 'center', justifyContent: 'center' },
  barTrack: { height: 3, backgroundColor: colors.border, borderRadius: 2, overflow: 'hidden', marginTop: 4 },
  barFill: { height: 3 },
  section: {
    color: colors.textDim,
    fontSize: font.small,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: s(18),
    marginBottom: s(6),
    marginLeft: s(4),
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: s(14),
    paddingVertical: s(11),
    marginBottom: s(4),
    backgroundColor: colors.panel,
  },
  settingTitle: { color: colors.text, fontSize: font.body, fontWeight: '600' },
  settingSub: { color: colors.textDim, fontSize: font.small, marginTop: 2 },
  fieldLabel: { color: colors.textDim, fontSize: font.small, marginBottom: 4 },
  input: {
    backgroundColor: colors.bg,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: s(12),
    paddingVertical: s(9),
    fontSize: font.body,
  },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center' },
  dialog: { backgroundColor: colors.panel, borderRadius: 14, padding: s(20), borderWidth: 1, borderColor: colors.border },
  dialogTitle: { color: colors.text, fontSize: font.heading, fontWeight: '700', marginBottom: s(14) },
});
