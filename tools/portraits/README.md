# Rebuild the Creator gallery

Run these commands from the repository root with Node.js 24, npm, FFmpeg and a WebGL 2 capable Mac. Use an empty output directory. The gallery on the site is already built.

```sh
npm ci
npx playwright install chromium
npm run build
out=$(mktemp -d)
node tools/portraits/build.mjs "$out/portraits"
node tools/portraits/build.mjs "$out/comparisons" --compare
node tools/portraits/clips.mjs "$out/clips"
mkdir "$out/flights"
for file in "$out"/clips/*.webm; do
  ffmpeg -i "$file" -map 0:v:0 -c:v copy "$out/flights/${file##*/}"
done
```

The renderer checks the packaged worlds and renders their bodies without the ship. The reference times and views are in `settings.json`. The pairs use `creator/comparisons.json` to vary one parameter in memory. The browser records each flight in a separate disposable profile. Only the simulator canvas goes into the video. FFmpeg adds the duration and seek index. Timing and image bytes can vary with browser version and GPU.

Inspect the outputs before copying the individual portrait folders, comparison frames and remuxed videos into their corresponding `public/` directories. Keep `portraits/index.json` in the temporary directory as a record of the render. Run `npm test` and rebuild. See [asset credits](../../ASSETS.md).
