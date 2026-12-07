import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { api } from '../lib/api';
import { fonts, useColors } from '../theme';

/** Follow / Following toggle; updates at once and rolls back on failure. Visitors go to sign-in. */
export function FollowButton({
  creatorId,
  initial,
  signedIn,
  tone = 'light',
  compact,
  onChange,
}: {
  creatorId: string;
  initial: boolean;
  signedIn: boolean;
  tone?: 'light' | 'dark';
  compact?: boolean;
  onChange?: (following: boolean, followerCount: number) => void;
}) {
  const colors = useColors();
  const [following, setFollowing] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const toggle = async () => {
    if (!signedIn) return router.push('/login');
    const next = !following;
    setFollowing(next);
    setBusy(true);
    setFailed(false);
    try {
      const res = next ? await api.users.follow(creatorId) : await api.users.unfollow(creatorId);
      setFollowing(res.following);
      onChange?.(res.following, res.followerCount);
    } catch {
      setFollowing(!next);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const filled = !following;
  const bg = filled ? (tone === 'dark' ? colors.surface : colors.ink) : 'transparent';
  const fg = filled ? (tone === 'dark' ? colors.ink : colors.surface) : tone === 'dark' ? colors.surface : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: following, busy }}
      onPress={() => void toggle()}
      disabled={busy}
      hitSlop={6}
      style={({ pressed }) => ({
        height: compact ? 34 : 44,
        paddingHorizontal: compact ? 14 : 20,
        borderRadius: 22,
        justifyContent: 'center',
        backgroundColor: bg,
        borderWidth: filled ? 0 : 1,
        borderColor: tone === 'dark' ? 'rgba(255,255,255,0.45)' : colors.lineStrong,
        opacity: busy ? 0.6 : pressed ? 0.85 : 1,
      })}
    >
      <Text style={{ fontFamily: fonts.bold, fontSize: compact ? 12 : 14, color: fg }}>
        {failed ? 'Try again' : following ? 'Following' : 'Follow'}
      </Text>
    </Pressable>
  );
}
