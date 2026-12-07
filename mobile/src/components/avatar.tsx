import { Image, Text, View } from 'react-native';
import { api } from '@/lib/api';
import { fonts, useColors } from '../theme';

/** Photo if there is one, initials otherwise. */
export function Avatar({ name, mediaId, size = 60, uri }: { name: string; mediaId: string | null; size?: number; uri?: string | null }) {
  const colors = useColors();
  const src = uri ?? (mediaId ? api.mediaUrl(mediaId) : null);
  if (src) {
    return <Image source={{ uri: src }} accessibilityIgnoresInvertColors style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.line }} />;
  }
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#2F5D50', alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ fontFamily: fonts.bold, fontSize: size / 3, color: colors.surface }}>{initials}</Text>
    </View>
  );
}
