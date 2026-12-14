# Flight Worker build

From the repository root, use Node 24 with the dependencies from `npm ci --ignore-scripts`. The browser and the flight service have separate outputs.

```sh
npm run build
npm run build:flight
node --test verification/build.test.mjs
FLIGHT_BUNDLE=1 npm run preview -- --host 127.0.0.1
```

The preview runs the bundled service in Node on loopback. For a release, use `.flight-worker/worker.mjs` as the complete ES module Worker. Keep it outside `dist/`. No filesystem, Node compatibility flag, public file fetch or JPL binding is needed at runtime. Supply the signing secret and rate limiter separately. The build checks the bundle against a project budget of 3 MB compressed.

## Orbital data

The build verifies the SHA-256 of [the game's JPL table](../ASSETS.md), then copies complete coefficient records from two calendar years before the build year through five years after. The parser, interpolation, solver, and the original dates for blending long-range approximations stay the same. An out-of-range calculation fails verification. The browser retains the complete table.

Rebuild annually and whenever the flight model or data changes. To reproduce a specific year, run `npm run build:flight -- 2026`. This covers samples from January 2024 through December 2031 UTC, including the sample after each requested instant for interpolation. Ensure that the range covers the entire proposed flight before issuing tickets. A build that would run beyond the source table fails.

The tests compare the bundled planner with the complete table for all nine destinations from Earth at three times, including a Neptune transfer at 0.1% of light speed. They also check that unsupported dates are rejected and the Worker imports as a standalone module. They do not measure Cloudflare CPU time.
