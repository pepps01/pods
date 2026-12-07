import type { FollowsRepository } from './follows.repository';

/** In-memory fake for service tests. */
export class InMemoryFollowsRepository implements FollowsRepository {
  readonly pairs = new Set<string>();
  private key = (a: string, b: string) => `${a}>${b}`;

  async follow(f: string, c: string) {
    if (this.pairs.has(this.key(f, c))) return false;
    this.pairs.add(this.key(f, c));
    return true;
  }
  async unfollow(f: string, c: string) {
    return this.pairs.delete(this.key(f, c));
  }
  async isFollowing(f: string, c: string) {
    return this.pairs.has(this.key(f, c));
  }
  async followerCount(c: string) {
    return [...this.pairs].filter((p) => p.endsWith(`>${c}`)).length;
  }
}
