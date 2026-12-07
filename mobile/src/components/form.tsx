import { ApiError } from '@pods/api-client';
import { Text, TextInput, View } from 'react-native';
import { useColors } from '../theme';
import { useUi } from './ui';

export const errorMessage = (e: unknown) =>
  e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Could not reach Pods. Check your connection and try again.';
export const fieldErrors = (e: unknown): Record<string, string[]> => (e instanceof ApiError ? (e.fields ?? {}) : {});

export function Field({
  label,
  value,
  onChangeText,
  errors,
  hint,
  ...props
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  errors?: string[];
  hint?: string;
} & Omit<React.ComponentProps<typeof TextInput>, 'value' | 'onChangeText'>) {
  const colors = useColors();
  const s = useUi();
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={colors.muted}
        style={[s.input, props.multiline && { height: 96, paddingTop: 12, textAlignVertical: 'top' }, errors?.length ? { borderColor: colors.emberText } : null]}
        {...props}
      />
      {errors?.length ? (
        <Text style={[s.muted, { color: colors.emberText }]}>{errors.join('. ')}</Text>
      ) : hint ? (
        <Text style={s.muted}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function Notice({ tone = 'error', children }: { tone?: 'error' | 'ok'; children: React.ReactNode }) {
  const colors = useColors();
  const s = useUi();
  return (
    <Text
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      style={[s.body, { color: tone === 'error' ? colors.emberDeep : colors.success, fontFamily: 'Lato_700Bold' }]}
    >
      {children}
    </Text>
  );
}
