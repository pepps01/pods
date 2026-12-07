import { isAdmin, type Actor } from '../../../platform/auth/actor';
import type { Story } from '../models/story.model';

/**
 * Who may see a story: everyone if it is published; otherwise (draft, scheduled, hidden)
 * only its writer and admins. Everyone else should get a plain 404.
 */
export const canReadStory = (actor: Actor | null, s: Pick<Story, 'status' | 'creatorId'>) =>
  s.status === 'published' || (!!actor && (actor.id === s.creatorId || isAdmin(actor)));
