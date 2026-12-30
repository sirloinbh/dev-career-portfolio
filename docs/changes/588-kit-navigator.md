# 588. Keep the real browser object in the share test

- Why: The shared kit 1.12.0 reads `navigator.onLine`. The share test replaces `navigator` with a copy, on which jsdom refuses that read.
- The test adds only `share` and `clipboard` to the real object and removes them afterwards.
