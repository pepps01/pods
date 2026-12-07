# Load tests

[k6](https://k6.io) scripts for the hot paths. Not run in CI (they need a full stack and minutes).

- `feed-reader.js`: home feeds, opening stories, paging segments, analytics events.

Run against staging with `PEAK_RPS` at 10x the expected launch traffic; the thresholds in the
script are the pass mark (p95 under 250–300 ms, under 1% errors). Rate limits are per IP, so run
from several machines (or k6 Cloud) or raise the analytics limits on staging while testing.
