# Glass Down

A private, offline BAC estimate and stop-early app for iPhone. Plain HTML, CSS and JavaScript: no build step, no dependencies, no server code.

## Put it on your iPhone
1. Host this folder at any **https** address (GitHub Pages, Netlify and Cloudflare Pages all work). Hosting serves only the app files. Nothing you enter leaves the phone.
2. Open the address in Safari, tap Share, then **Add to Home Screen**.
3. Open it from the home screen icon **once while online**, then do the setup there. Safari and the home screen app keep separate data.
4. Turn on airplane mode and open it once to confirm it works offline.

To start over, use "Reset app" in "Your details", or "Reset" on the "Done for tonight" screen. Deleting the home screen app also deletes the data. Use "Copy my summary" as a backup to read; it cannot be imported.

## Files
- `engine.js`: all formulas and stop rules. No screen or storage code.
- `app.js`, `app.css`: screens. `db.js`: IndexedDB. `sw.js`: offline copy.
- Change `VERSION` in `sw.js` every time you change a file, or phones keep the old copy.

