# Autopilot timing

Start in a stable Solar System orbit and choose a destination on the cockpit map. Press **Enter** to see the timing status in the flight computer. The game can run without a timing service. Installed worlds and manual flight use local simulation. Replacing a route in flight, taking over or resetting clears the current ticket. A new departure from a stable orbit can be timed again.

## What a receipt means

A receipt confirms that enough server time has passed for **one specified orbit-to-orbit transfer**. The service validates the geometry of the supplied starting orbit and uses the same flight planner, JPL positions, speed ceiling, pass, departure sequence and braking model as the game. Only a current simulation instant within ten seconds of the server is accepted for route geometry. The wait begins at the later of the server's issue time and that instant. The service rounds the full computed duration up to the next millisecond.

A receipt does not identify a pilot or prove how they reached the starting orbit. The service has no player accounts, authoritative save history or database. Tickets can be copied and multiple routes can be timed concurrently. A ticket can mature even if the pilot interrupts the journey. The ordinary game discards the interrupted ticket. For competitive progress, a future service would need to own the starting state and active trip per pilot, enforce cancellations and credit each trip only once. An analytics arrival counts an observed transition, independently of verification.

## Requests and recovery

Requests are same-origin JSON POSTs smaller than or equal to 4 KiB. Responses are private and uncached. The usual cost is one initial time sample and two requests per flight. Reloading, reconnecting, clock discontinuities and recovery add checks. There is no continuous telemetry from this service.

| Endpoint | Purpose |
| --- | --- |
| `/_flight/time` | Samples the server's UTC clock. The browser advances from that sample using a monotonic timer. |
| `/_flight/depart` | Accepts departure orbit, simulation instant, weather epoch, destination, orbit level, optional pass and speed limit. Recomputes the route and signs a unique ticket. |
| `/_flight/arrive` | Checks the signed ticket. Returns the deadline until it matures, then returns a repeatable signed receipt for the same trip ID. |
| `/_flight/verify` | Checks the receipt signature, purpose and deadline, returning its route and ID. Only accept the returned fields as verified. |

The browser saves the current ticket and receipt alongside the existing flight. The service rechecks the ticket on reload. Closing before a departure ticket arrives leaves a local flight. If a timed save reopens during an outage, it resumes from its last snapshot until the next successful clock sample catches up. After arrival the game can keep flying with verification pending. A lost service connection, expired deployment or malformed ticket cannot create a verified result.

## Run locally

Use Node 24 and the [build instructions](BUILD.md). Vite dev and preview provide the service only on loopback, with an in-memory random key and no throttling. Restarting Vite invalidates local tickets. Vite does not contact the public timing service. The bundled preview exercises the standalone module with a smaller copy of the same orbital data.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run build:flight
FLIGHT_BUNDLE=1 npm run preview -- --host 127.0.0.1 --port 4621 --strictPort
```

From another terminal in the same checkout, with the Playwright browsers installed, run the following. The scripts use isolated browser profiles and real elapsed time. The clock change is limited to one Chromium test page.

```sh
node tools/verification/browser.mjs http://127.0.0.1:4621
node tools/verification/resume.mjs http://127.0.0.1:4621
WEBKIT=1 node tools/verification/resume.mjs http://127.0.0.1:4621
```

An optional check uses local Cloudflare workerd through Miniflare. The isolated installation stays outside the web output and the main dependency tree.

```sh
npm install --prefix .flight-worker/runtime --ignore-scripts --no-audit --no-fund miniflare@5.20261208.1
node tools/verification/runtime.mjs
```

## Production setup

Use a separate module Worker for `interastra.online/_flight/*` alongside the existing static site and analytics route. Use the single file `.flight-worker/worker.mjs` with compatibility date 2026-12-01. Keep the Worker and its configuration out of `dist/`. Use the following bindings.

| Name | Configuration |
| --- | --- |
| `FLIGHT_SECRET` | A [Worker secret](https://developers.cloudflare.com/workers/configuration/secrets/) containing 32 random bytes encoded as 64 hex characters. Keep it stable across releases. Rotation invalidates all current tickets and receipts. |
| `RATE` | A separate [rate limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). The local runtime check uses namespace 945028 and 60 checks per 60 seconds. Use an unused namespace. |

The limiter uses the connecting address as a transient key. Its counts apply per Cloudflare location. Avoid logging request bodies, tickets and receipts. Keep the service independent of analytics and preserve existing privacy choices.

Deploy the Worker before the web build. Check a full trip, an interruption and a reload. Measure CPU on the actual plan for complex departures before relying on free-tier capacity. To roll back, restore the prior static release and remove the flight route. The earlier game ignores the additional save field. Rebuild the Worker annually and after changing the simulation or orbital data.
