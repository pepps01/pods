import { StoryStats } from '@pods/contracts';
import type { StoryStatsResult } from '../services/analytics.service';

export const toStoryStatsView = (s: StoryStatsResult): StoryStats =>
  StoryStats.parse({
    storyId: s.story.id,
    opens: s.opens,
    readers: s.readers,
    completions: s.completions,
    paywallViews: s.paywallViews,
    unlocks: s.unlocks,
    likes: s.story.likesCount,
    comments: s.story.commentsCount,
    readsCount: s.story.readsCount,
    reached: s.reached,
    daily: s.daily,
  });
