# E6B flight computer

A free flight computer for student and private pilots: wind, altitude and airspeed, time and fuel,
climb and descent, navigation, conversions, weight and balance, timers. Works offline.

For training and planning. Not for operational use.

## Run it

No build step. Serve the folder with any static server, for example `python3 -m http.server`.

## Release

GitHub Pages serves the `main` branch. Before merging into it, raise the version in `js/version.js` and `package.json`.
Installed copies download the new version in the background and then offer to reload.

## Test

`npm test` checks the calculations in `js/e6b.js`, including worked examples from the Sporty's E6B user guide.

## Font

Atkinson Hyperlegible Next, under the SIL Open Font License (`fonts/OFL.txt`).
