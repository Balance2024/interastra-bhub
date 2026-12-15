# Moon Rally · Earthlight Circuit and Moonshot

[Enter Interastra](https://interastra.online/). In the cockpit press **N**, choose the Moon and engage autopilot. In lunar orbit select **Moon games** from the cockpit or exterior view. Choose **Moon Rally** or **Moonshot**. Each opens in its own tab. The full site requires a saved Solar System flight in lunar orbit for all modes. Leaving orbit locks the game. The game never writes the flight save.

Race one 5.23 km lap through the lunar highlands. The grid rolls off the timing stripe into a right-left approach. The first ramp launches the field over Earthlight Drop. Sweep around the north rim, thread the Esses, cross the basin at Relay Leap and turn past the dishes. The last banked right brings you back under the same gantry.

**Race** starts with three computer drivers. **Time trial** gives you the circuit to yourself and saves a personal best locally. **Jump practice** starts a few seconds before Earthlight Drop. Choose **Long jump** for the separate solo distance challenge. All modes run locally.

| Driver | Number | Paint |
| --- | --- | --- |
| You | 07 | Ivory and orange |
| Jim Lovell | 13 | Blue |
| Neil Armstrong | 11 | Violet |
| Buzz Aldrin | 12 | Lime |

The names identify fictional computer drivers. They react at different rates, choose passing lines and give each other space in the air. The rematch seed varies starting slots, reaction patterns and pace. Live position shows the gap to the nearest rival ahead, or to the first pursuer when you lead.

## Moonshot at Kepler Rim

Pick a path through a 1.2 km approach, launch over the basin and try to beat your longest jump. The rover accelerates automatically. The ground camera faces the ramp while you steer.

- Steer with **A/D** or **←/→**. Tap **S** or **↓** to brake. Watch for striped crater rims and the yellow posts next to each boulder. The blue ramp still has obstacles.
- Hold **Space** to fire the jets. The tank holds **3.6 seconds** in total. Release the key to save some thrust for later. The last part of the climb is a good time to use it. You can steer in flight and change the jet angle with **W/S**.
- On touchscreens use the steering arrows with one thumb and **Boost** with the other. On a standard controller use the left stick and left shoulder button.
- A hit costs speed and one hull segment. The third hit ends the attempt. A high-speed head-on collision with a rock can wreck the rover in one hit. Press **R** or tap **Retry** after a crash to tackle that same layout. Starting from the menu, restarting mid-run or jumping again after landing selects a different one.
- Use **3×** or **Shift** after emptying the tank to speed up the middle of a long flight. It returns to normal before landing. **Esc** pauses. **P** replays a finished jump. The best distance is saved in this browser and marked on the ground.
- The approach has 34 rocks and 14 craters. Four independently mirrored sections give 16 layouts. Each is fixed before you drive, and replays use the same field. A test driver with quarter-second steering decisions reached the ramp without a hit on all 16. Reaching the ramp on the same line without the jets is possible too.
- The ramp rises 157.95 m over its final 320 m. Takeoff velocity comes from the climb. Moonshot uses arcade gravity of 4.65 m/s² for a playable flight time. The 120 Hz simulation scores horizontal distance from the lip to first ground contact, excluding the rollout. It uses the same rover, materials and flight backdrop as the circuit with twin jets and a larger apparent Earth.

## Driving the circuit

- **Click Race** for auto throttle. Use **A/D** or **←/→** to steer toward the amber diamond. Ease off when it turns white. Hold **W** or **↑** from the menu for a manual start. Driving or braking on the ground takes over from auto throttle. **S** or **↓** brakes.
- **Drift** by steering through a bend. Hold **Shift** for a deeper slide. Once the meter says **Ready**, release Shift or straighten up to get a boost. Keep clear of the rail to keep the charge. A light scrape costs speed. A hard impact can wreck the rover.
- **Turbo** fires once per race. Tap **Space**, click or tap **Turbo**, or press **X** on a standard controller. The whole 2.4-second charge burns in one go. Drift boosts are separate. Each rival gets the same jets and picks a passing opportunity. Blue plumes show who has fired.
- **Watch the landing marks.** The first jump ends at 837 m and the second at 462 m. The double orange line and matching distance boards mark the limit. Turbo carries over the lip and can also fire in the air. If you launch too fast you can overshoot.
- **Rejoin** automatically after a miss. Land past the limit, land wide, or drive outside the course and the other rovers keep racing during a three-second countdown. You rejoin rolling in a free lane with 1.5 seconds of collision protection. Keep holding Drive to accelerate as you return, or release it during the countdown to coast. An unused charge stays available. A spent one stays spent.
- **Pass** by following close behind another rover to build speed, then pulling out alongside. Bumping wheels can move both vehicles off line. Try saving a drift boost for the exit.
- **Fly** with A/D to adjust your landing lane. Pitch assist can take care of the angle. If you want to adjust it, release the accelerator after takeoff and tap W to lift the nose or S to lower it. T toggles pitch assistance. With assistance off, counter your pitch inputs to stop the spin.
- **Retry** with R. An in-bounds wreck tumbles to a stop and stays there while the others race. Press Esc to pause, M to mute, F for fullscreen if available, I for a solo trial, J for the big jump and P to replay the main jump or leave the replay.
- **Touch** uses held steering and Drift buttons. Drive and Brake become Up and Down in the air. On a standard **controller**, use the left stick or D-pad, left shoulder for the drift, right and left triggers for drive and brake, right shoulder for pitch assistance, A to race or resume, X for turbo while driving or replay at the result, Y to retry, B to go back and Menu to pause.

The ground camera is aligned with the course ahead. The wheels and body can steer and slide across the view. Both jumps keep the airborne sweep. The replay slows down at landing. Reduced motion suppresses the orbit.

## Run locally

Use Node.js 24 or newer. In a fresh checkout run `npm ci --ignore-scripts` in the repository root. With dependencies installed, use the adjacent Mac launcher or run the following commands in this repository.

```sh
node tools/rally/build.mjs
node tools/rally/local.mjs --server-only
```

Open [the local game](http://127.0.0.1:4681/moon-rally/) and leave the server open. The launcher reuses this preview. To rebuild from source pass `--build` or rerun the build command. The standalone output is in `../artifacts/moon-rally/playable`. Only this standalone loopback build allows direct play without a flight. It includes the [race](http://127.0.0.1:4681/moon-rally/), [long jump](http://127.0.0.1:4681/moon-rally/?moonshot) and [original sprint](http://127.0.0.1:4681/moon-rally/?sprint).

To test the full flight integration use `npm run dev -- --host 127.0.0.1 --port 4680 --strictPort` and start at [flight](http://127.0.0.1:4680/). Run `node tools/rally/orbit.mjs local chromium 4680` for a separate browser profile with simulated arrival time. This covers blocked links, both games, keyboard and mobile controls, reload and departure.

## Simulation

- The circuit measures 5,227 m along the closed horizontal centreline. The reference sprint measured 1,045.3 m over its original profile. The finish time is interpolated within a 120 Hz tick as the chassis centre crosses the line. The next 30 seconds are available to time the rest of the field.
- This is intentionally arcade handling. Steering changes the direction of travel with some help from the bend. The body's slip angle, wheel countersteer, suspension travel and tire marks respond to the slide. A charged release adds motor power. A slipstream raises the available top speed for a close follower.
- The two launch ramps give speed assistance. A hot turbo carries the actual extra speed off the lip. Airborne thrust follows the rover's pitch under constant 2.6 m/s² game gravity. Air steering can shift the landing lane. In the standard solo run the first ramp is 65.5 m high, the rover rises another 78 m, reaches about 216 m of clearance and travels roughly 666 m horizontally. The earlier straight test gave 21 m of rise and 46 m of clearance. Launch speed, traffic and terrain can change the figures.
- Drivers use the same vehicle dynamics. Each bot chooses throttle, brake, drift, steering and turbo timing. Its desired pace changes with its gap to the player. Contact uses rounded proxies for wheels, sills, cab and bumpers. Rails reflect lateral velocity and scrub speed. Strong sideways motion under turbo can clear a low rail. Six open shoulders on the outside of bends have guide posts. Scenery outside the rails is visual. Hard landings and severe rail impacts disengage the drive and hand the rover to the full tumbling rigid body. The slower wreck dynamics use the sprint's lunar gravity and extra impact damping.
- The recorded inputs and seed rebuild the same traffic for replay. The clock and race positions are local to one session. Solo records and the sound preference persist in the browser. There is no change to flight saves, navigation, live ephemerides or ship time.
- The [original sprint](http://127.0.0.1:4681/moon-rally/?sprint) keeps its 1.62 m/s² lunar model with wheel forces, reaction torque, fixed ground heading and adjustable launch speed. It has a separate solo record. Use 94–98 km/h at takeoff and aim for about −13° at landing there.

## Reproduce checks

```sh
node --test tests/rally*.test.mjs
node tools/rally/circuit-check.mjs turbo/baseline
node tools/rally/turbo-check.mjs
node tools/rally/field-check.mjs
npm test
npm run build -- --outDir ../artifacts/moon-rally/turbo/integrated
```

The browser checks use Playwright Chromium and WebKit with the standalone server running. Choose a new label to keep earlier evidence. Reports and screenshots go to `../artifacts/moon-rally/<label>/`.

```sh
node tools/rally/turbo.mjs turbo/keyboard chromium 4681 1440x900 keys
node tools/rally/turbo.mjs turbo/portrait chromium 4681 390x844 touch
node tools/rally/turbo.mjs turbo/landscape webkit 4681 844x390 touch
node tools/rally/turbo.mjs turbo/controller chromium 4681 1280x800 pad
node tools/rally/ride.mjs turbo/live chromium 4681 1600x900 recovery
node tools/rally/moonshot.mjs moonshot/keys chromium 4681 1440x900 keys
node tools/rally/moonshot.mjs moonshot/touch chromium 4681 390x844 touch
node tools/rally/moonshot.mjs moonshot/webkit webkit 4681 844x390 touch
node tools/rally/ride.mjs moonshot/run chromium 4681 1600x900 moonshot
node tools/rally/video-check.mjs moonshot/run moonshot
node tools/rally/circuit.mjs desktop chromium 4681 1440x900 keys
node tools/rally/circuit.mjs touch webkit 4681 844x390 touch
node tools/rally/circuit.mjs time-trial chromium 4681 1440x900 solo
node tools/rally/layout.mjs sizes chromium 4681
node tools/rally/layout.mjs sizes-apple webkit 4681
node tools/rally/pad.mjs controller 4681
node tools/rally/drift.mjs multi-touch 4681
node tools/rally/trial.mjs sprint chromium 4681 1440x900 keys
node tools/rally/ride.mjs full-lap chromium 4681 1440x900 circuit
node tools/rally/video-check.mjs full-lap circuit
```

The ride check measures real-time animation callbacks and the generated audio, and records the canvas without the interface on browsers that support MP4 encoding. To skip recording use `range` in place of `moonshot` or `loop` in place of `circuit` as the last argument to `ride.mjs`. The other browser checks advance the display clock while preserving every physics tick. Touch input and the standard controller are simulated. Physical hardware feel needs a hands-on test.

## Sources

The rover, track, dishes, materials, effects, wordmark and synthesized sounds were made in code for this project. The game shares the existing Interastra surface-grain generator and several local Earth maps. See [the site's full asset credits and licences](../public/credits.txt).

- Earth surface from [NASA Earth Observatory, Blue Marble Next Generation, December 2004](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/). The local overview has been reprojected and is lit in the shader. [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) apply.
- Cloud and night maps from [Solar System Scope](https://www.solarsystemscope.com/textures/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The local textures are resized, recompressed and composited with simulated illumination.
- Three.js and its geometry helpers use the MIT licence. The standalone build copies the notice in `credits.txt`. The procedurally generated star field does not load the HYG catalogue.
