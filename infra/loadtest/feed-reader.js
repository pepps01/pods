// k6 load test for the hot read paths (BUILD_PLAN M9: "load test of feed and reader").
//
//   k6 run -e API=http://localhost:4000/api/v1 infra/loadtest/feed-reader.js
//   k6 run -e API=https://api.staging.pods.ng/api/v1 -e PEAK_RPS=600 infra/loadtest/feed-reader.js
//
// PEAK_RPS should be 10x the expected launch traffic. The thresholds are the pass mark.
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Trend } from 'k6/metrics';

const API = __ENV.API || 'http://localhost:4000/api/v1';
const PEAK = Number(__ENV.PEAK_RPS || 200);
const openTime = new Trend('story_open_ms', true);

export const options = {
  scenarios: {
    readers: {
      executor: 'ramping-arrival-rate',
      startRate: Math.ceil(PEAK / 10),
      timeUnit: '1s',
      preAllocatedVUs: Math.ceil(PEAK / 2),
      maxVUs: PEAK * 2,
      stages: [
        { target: PEAK, duration: '2m' },
        { target: PEAK, duration: '5m' },
        { target: 0, duration: '30s' },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{route:feed}': ['p(95)<300'],
    'http_req_duration{route:story}': ['p(95)<250'],
    'http_req_duration{route:segments}': ['p(95)<250'],
    story_open_ms: ['p(95)<600'],
  },
};

/** Stories to read come from the public feed, so the test needs no fixtures. */
export function setup() {
  const res = http.get(`${API}/feed/trending?limit=50`);
  const items = res.status === 200 ? res.json('items') : [];
  if (!items || !items.length) throw new Error('No published stories to read. Seed or publish some first.');
  return { stories: items.map((s) => ({ id: s.id, ref: s.slug || s.id, segments: s.segmentCount })) };
}

export default function ({ stories }) {
  const anon = `k6${__VU}x${__ITER}`;
  group('home', () => {
    const feeds = ['latest', 'trending', 'for-you'];
    const r = http.get(`${API}/feed/${feeds[__ITER % feeds.length]}?limit=20`, { tags: { route: 'feed' } });
    check(r, { 'feed 200': (x) => x.status === 200 });
  });

  const s = stories[Math.floor(Math.random() * stories.length)];
  group('read', () => {
    const t0 = Date.now();
    const story = http.get(`${API}/stories/${s.ref}`, { tags: { route: 'story' } });
    const page = http.get(`${API}/stories/${s.id}/segments?from=0&limit=5`, { tags: { route: 'segments' } });
    openTime.add(Date.now() - t0);
    check(story, { 'story 200': (x) => x.status === 200 });
    check(page, { 'segments 200': (x) => x.status === 200 });

    // Most readers stop early; a few read on (BUILD_PLAN: prefetch 5 ahead).
    let from = 5;
    while (from < s.segments && Math.random() < 0.6) {
      sleep(Math.random() * 2);
      const more = http.get(`${API}/stories/${s.id}/segments?from=${from}&limit=5`, { tags: { route: 'segments' } });
      check(more, { 'more 200': (x) => x.status === 200 });
      from += 5;
    }
    http.post(
      `${API}/analytics/events`,
      JSON.stringify({ anonId: anon, events: [{ event: 'story_open', storyId: s.id }, { event: 'segment_view', storyId: s.id, segmentPosition: 0 }] }),
      { headers: { 'content-type': 'application/json' }, tags: { route: 'analytics' } },
    );
  });
  sleep(Math.random());
}
