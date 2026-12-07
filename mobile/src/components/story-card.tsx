import { formatMoney, type ReadingPosition, type StoryCard as Card } from '@pods/contracts';
import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '@/lib/api';
import { fonts, type Palette, radius, useStyles } from '../theme';

export const openStory = (s: Pick<Card, 'id' | 'slug'>) => router.push(`/s/${s.slug ?? s.id}`);

/** A story tile: cover colour, title, writer, length, and the reader's progress if any. */
export function StoryCard({ story, progress, width }: { story: Card; progress?: ReadingPosition | null; width?: number }) {
  const styles = useStyles(makeStyles);
  const done = progress ? Math.min(1, (progress.position + 1) / Math.max(1, story.segmentCount)) : 0;
  const meta = progress
    ? progress.completed
      ? 'Finished'
      : `${progress.position + 1} of ${story.segmentCount}`
    : `${story.segmentCount} ${story.segmentCount === 1 ? 'screen' : 'screens'}`;
  const price =
    story.access !== 'free' && story.priceMinor
      ? `${story.access === 'preview' ? 'Preview · ' : ''}${formatMoney(story.priceMinor, story.currency)}`
      : null;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${story.title || 'Untitled'}, by ${story.creator.displayName}, ${meta}${price ? `, ${price}` : ''}`}
      onPress={() => openStory(story)}
      style={({ pressed }) => [{ width, gap: 8 }, pressed && { opacity: 0.85 }]}
    >
      <View style={[styles.cover, { backgroundColor: story.coverColor }]}>
        {story.coverMediaId && <Image source={{ uri: api.mediaUrl(story.coverMediaId) }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
        <View style={styles.shade} />
        {price && (
          <View style={styles.price} importantForAccessibility="no-hide-descendants">
            <Text style={styles.priceText}>{price}</Text>
          </View>
        )}
        <Text numberOfLines={4} style={styles.title}>
          {story.title || 'Untitled'}
        </Text>
        {progress && (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${done * 100}%` }]} />
          </View>
        )}
      </View>
      <View>
        <Text numberOfLines={1} style={styles.creator}>
          {story.creator.displayName}
        </Text>
        <Text numberOfLines={1} style={styles.meta}>
          {meta}
          {story.category ? ` · ${story.category.name}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
  cover: { aspectRatio: 4 / 5, borderRadius: radius.tile, overflow: 'hidden', justifyContent: 'flex-end', padding: 12 },
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, top: '45%', backgroundColor: colors.night, opacity: 0.45 },
  title: { fontFamily: fonts.black, fontSize: 17, lineHeight: 20, color: colors.surface },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: 'rgba(255,255,255,0.25)' },
  price: { position: 'absolute', top: 8, left: 8, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: colors.night },
  priceText: { fontFamily: fonts.bold, fontSize: 11, color: colors.surface },
  fill: { height: 4, backgroundColor: colors.ember },
  creator: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
  meta: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
});
