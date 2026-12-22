# Glass Down

A small web app for iPhone that estimates your blood alcohol level (BAC) and helps you stop drinking early.

**Open it:** https://boke11.github.io/glass-down/

It works offline. There are no accounts, no tracking and no server: everything you enter stays on your phone.

> **Every number is an estimate, and your real level can be higher.** The app is roughly tuned to an average person, and people differ a lot. Never use it to decide whether you can drive. It is not a medical device.

## What it does

- Shows your level now, and the peak still to come if you drink nothing more.
- Shows roughly when the estimate is back to 0. It can be later, and it is not a time to drive.
- Checks each drink **before** it is added, and warns or stops you if it takes you too far.
- Lets you choose the size and strength of every drink, and remembers your last choice.
- Shows your own sober message and a ride-home button when it is time to stop.
- Asks about drinks you may have forgotten when you reopen it after 45 minutes.
- Has a morning check-in, a count of dry days, and a summary you can copy for a doctor.

## Stop levels

The levels are compared with the estimated peak, including the drink you are about to have.

| Peak, after eating | Peak, not eaten or not sure | What happens |
|---|---|---|
| 0.06% | 0.04% | A nudge to switch to water |
| 0.10% | 0.08% | Hard stop |
| 0.14% | 0.14% | Danger: blackout likely |
| 0.16% | 0.16% | Big stop |

Once a stop is on, it stays on until the next night. A night ends when the estimate is back to 0 **and** 12 hours have passed since the last drink. After two nights past the hard stop or with a memory gap, the stricter levels always apply.

## Install on iPhone

1. Open the link above in Safari, tap **Share**, then **Add to Home Screen**.
2. Open it from the new icon while online, and do the setup there. Safari and the home screen app keep separate data.
3. Turn on airplane mode and open it once more to check that it works offline.

The app cannot alert you while it is closed, so set iPhone alarms before you go out.

To get a new version, open the app while online, close it fully, then open it again.

## Your data

- It is stored only on your phone, in the browser's own storage (IndexedDB).
- **Reset app** in "Your details" deletes everything. So does deleting the home screen app.
- **Clear** on the "Done for tonight" screen is for testing: it removes only the current night, including its stop.
- "Copy my summary" gives you a text copy to keep. It cannot be loaded back in.

## How the estimate works

1. **Alcohol:** ml × strength × 0.789 gives grams.
2. **Body water:** estimated from weight, height, age and sex.
3. **Absorption:** each kind of drink is absorbed at its own speed, slower if you have eaten.
4. **Clearing:** 0.010% per hour, a slow rate chosen on purpose.

Beer, wine and spirits use different factors, because the same amount of alcohol gives a higher peak in spirits than in beer ([Mitchell et al., 2014](https://pmc.ncbi.nlm.nih.gov/articles/PMC4112772)).

## Files

Plain HTML, CSS and JavaScript, with nothing to build or install.

| File | What is in it |
|---|---|
| `engine.js` | All formulas and stop rules |
| `app.js`, `app.css` | Screens and looks |
| `db.js` | Saving on the phone |
| `sw.js` | Offline copy. Change `VERSION` here whenever a file changes, or phones keep the old copy. |

To run it on a computer, serve the folder and open http://localhost:8080:

```bash
python3 -m http.server 8080
```

The emergency page calls **103**. Change it in `app.js` if your country uses another number.

## If you need help

If you drink most days, or get shaky, sweaty or sick without alcohol, see a doctor before cutting down. Sudden withdrawal can be dangerous.
