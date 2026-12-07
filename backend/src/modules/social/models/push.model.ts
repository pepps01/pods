import { formatMoney } from '@pods/contracts';
import type { NewNotification } from './social.model';

export type PushPlatform = 'ios' | 'android';

export interface PushText {
  title: string;
  body: string;
  /** In-app path opened when the push is tapped. */
  url: string;
}

/** What a push says for each notification. Null = this kind does not push. */
export function pushText(n: NewNotification, who: string | null, story: { title: string; slug: string | null } | null): PushText | null {
  const name = who ?? 'Someone';
  const title = story?.title || 'your story';
  const storyUrl = story?.slug ? `/s/${story.slug}` : '/notifications';
  const money = n.amountMinor ? formatMoney(n.amountMinor) : '';
  switch (n.type) {
    case 'story.published':
      return { title: `New from ${name}`, body: title, url: storyUrl };
    case 'story.liked':
      return { title: 'New like', body: `${name} liked ${title}`, url: storyUrl };
    case 'story.commented':
      return { title: 'New comment', body: `${name} commented on ${title}`, url: storyUrl };
    case 'comment.replied':
      return { title: 'New reply', body: `${name} replied to your comment`, url: storyUrl };
    case 'user.followed':
      return { title: 'New follower', body: `${name} followed you`, url: '/notifications' };
    case 'story.unlocked':
      return { title: 'New sale', body: `${name} unlocked ${title} for ${money}`, url: '/earnings' };
    case 'tip.received':
      return { title: 'You got a tip', body: `${name} tipped you ${money}`, url: '/earnings' };
    case 'withdrawal.paid':
      return { title: 'Withdrawal paid', body: `${money} is on its way to your bank`, url: '/earnings' };
    case 'withdrawal.failed':
      return { title: 'Withdrawal failed', body: `${money} came back to your balance`, url: '/earnings' };
    case 'story.hidden':
      return { title: 'Story hidden', body: `${title} was hidden by moderators`, url: '/notifications' };
    default:
      return null;
  }
}
