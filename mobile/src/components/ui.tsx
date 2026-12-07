import { Pressable, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native';
import { fonts, type Palette, radius, useColors, useStyles } from '../theme';

export function Wordmark({ size = 30 }: { size?: number }) {
  const colors = useColors();
  const s = useUi();
  return (
    <Text accessibilityRole="header" accessibilityLabel="Pods" style={[s.wordmark, { fontSize: size }]}>
      pods<Text style={{ color: colors.ember }}>.</Text>
    </Text>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ember';
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const s = useUi();
  const v = variants(useColors())[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [s.button, v.box, { opacity: disabled ? 0.6 : pressed ? 0.85 : 1 }, style]}
    >
      <Text style={[s.buttonText, v.text]}>{label}</Text>
    </Pressable>
  );
}

const variants = (colors: Palette): Record<'primary' | 'secondary' | 'ember', { box: ViewStyle; text: TextStyle }> => ({
  primary: { box: { backgroundColor: colors.ink }, text: { color: colors.surface } },
  secondary: { box: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.lineStrong }, text: { color: colors.ink } },
  // Ember stays bright in dark mode, so its text stays dark.
  ember: { box: { backgroundColor: colors.ember }, text: { color: colors.night } },
});

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const s = useUi();
  return <View style={[s.card, style]}>{children}</View>;
}

export function ComingSoon({ title, milestone, body }: { title: string; milestone: string; body: string }) {
  const s = useUi();
  return (
    <View style={{ gap: 16 }}>
      <Text style={s.h1}>{title}</Text>
      <Card>
        <Text style={s.body}>{body}</Text>
        <Text style={s.eyebrow}>Arrives in {milestone}</Text>
      </Card>
    </View>
  );
}

const makeUi = (colors: Palette) =>
  StyleSheet.create({
  wordmark: { fontFamily: fonts.black, color: colors.ink, letterSpacing: -0.9 },
  h1: { fontFamily: fonts.black, fontSize: 30, color: colors.ink, letterSpacing: -0.6 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 23, color: colors.body },
  muted: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.emberText,
    marginTop: 12,
  },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: 18 },
  button: { height: 48, borderRadius: 24, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts.bold, fontSize: 15 },
  input: {
    height: 48,
    borderRadius: radius.tile,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.ink,
  },
  label: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
  screen: { flex: 1, backgroundColor: colors.ground },
});

/** Shared text, card and input styles for the current light/dark mode. */
export const useUi = () => useStyles(makeUi);
