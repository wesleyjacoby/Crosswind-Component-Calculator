# E6B flight computer

A free flight computer for student and private pilots, used on phones and tablets, sometimes in the cockpit.
Plain JavaScript, no build step. For training and planning, not operational use.

## Where things are
- `js/e6b.js`: the maths, pure functions. `tests/e6b.test.mjs` checks it (`npm test`).
- `js/calculators.js`: what each screen asks for and shows. Add a screen here.
- `js/app.js`: builds the pages. `js/pad.js`: the touch number pad. `js/draw.js`: SVG drawings.
- `styles.css`: black, white and grey. Blue means wind, red means take care. Light and dark follow the device.
- `sw.js`: offline copy. Add new files to its list.
- `js/version.js`: the version shown in the footer.

## Rules
- For each release, raise the version in `js/version.js` and `package.json`, or installed copies never update.
- Run `npm test` after changing maths, and add a test for each new calculation.
- Inputs must be quick to use one-handed: large targets, numbers only, results update as you type.
- Check phone (390 px wide), tablet and desktop widths.
- Plain wording. Indent with tabs.

## Run it
Serve the folder (VS Code "Live Server", or `python -m http.server`). Opening index.html directly will not work.

## Later ideas
More airline-pilot extras. Cold correction stays at 4% per 10°C below ISA, not 2.5%.
