import type { PublicProfile, StoryCard as Card } from '@pods/contracts';
import { Avatar } from '@/components/avatar';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FollowButton } from '@/components/follow-button';
import { TipModal } from '@/components/payments';
import { StoryCard } from '@/components/story-card';
import { Button, Card as Box, useUi } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { fonts, useColors } from '@/theme';

/** A writer's public profile: counts, Follow, and their stories. */
export default function ProfileScreen() {
  const colors = useColors();
  const s = useUi();
  const { username } = useLocalSearchParams<{ username: string }>();
  const { user, loading } = useAuth();
  const { width } = useWindowDimensions();
  const [profile, setProfile] = useState<PublicProfile | null | undefined>(undefined);
  const [stories, setStories] = useState<Card[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [tipping, setTipping] = useState(false);
  const [followers, setFollowers] = useState(0);
  const tile = (width - 16 * 2 - 12) / 2;

  useEffect(() => {
    if (loading || !username) return;
    let live = true;
    Promise.all([api.users.profile(username), api.users.stories(username, { limit: 24 })])
      .then(([p, list]) => {
        if (!live) return;
        setProfile(p);
        setFollowers(p.followerCount);
        setStories(list.items);
        setCursor(list.nextCursor);
      })
      .catch(() => live && setProfile(null));
    return () => {
      live = false;
    };
  }, [username, loading]);

  const more = async () => {
    if (!cursor || !username) return;
    const page = await api.users.stories(username, { cursor, limit: 24 }).catch(() => null);
    if (!page) return;
    setStories((cur) => [...cur, ...page.items]);
    setCursor(page.nextCursor);
  };

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 18 }}>
        <Pressable accessibilityRole="button" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10}>
          <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.emberText }}>‹ Back</Text>
        </Pressable>
        {profile === undefined ? (
          <ActivityIndicator color={colors.ember} />
        ) : profile === null ? (
          <Box>
            <Text style={s.body}>This profile is not available.</Text>
          </Box>
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: 8 }}>
              <View style={{ borderWidth: 3, borderColor: colors.ember, borderRadius: 48, padding: 3 }}>
                <Avatar name={profile.displayName} mediaId={profile.avatarMediaId} size={84} />
              </View>
              <Text style={[s.h1, { textAlign: 'center' }]}>{profile.displayName}</Text>
              <Text style={s.muted}>@{profile.username}</Text>
              {profile.bio && <Text style={[s.body, { textAlign: 'center' }]}>{profile.bio}</Text>}
              <Text style={[s.body, { color: colors.ink }]}>
                {profile.storyCount} stories · {followers} {followers === 1 ? 'follower' : 'followers'} · {profile.followingCount} following
              </Text>
              {profile.isCreator && !profile.isSelf && (
                <FollowButton
                  creatorId={profile.id}
                  initial={!!profile.isFollowing}
                  signedIn={!!user}
                  onChange={(_, n) => setFollowers(n)}
                />
              )}
              {profile.isCreator && !profile.isSelf && (
                <Button label="Send a tip" variant="secondary" onPress={() => (user ? setTipping(true) : router.push('/login'))} />
              )}
              {tipping && <TipModal creatorId={profile.id} creatorName={profile.displayName} onClose={() => setTipping(false)} />}
            </View>
            <Text style={[s.label, { fontSize: 16 }]}>Stories</Text>
            {stories.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 18 }}>
                {stories.map((st) => (
                  <StoryCard key={st.id} story={st} width={tile} />
                ))}
              </View>
            ) : (
              <Box>
                <Text style={s.muted}>{profile.isCreator ? 'No published stories right now.' : 'Not published anything yet.'}</Text>
              </Box>
            )}
            {cursor && <Button label="Older stories" variant="secondary" onPress={() => void more()} />}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
