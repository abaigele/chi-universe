# CHI Universe

**You are a planet. The talks you attend become your moons.**

CHI Universe is an entry to the [ACM CHI 2027 Digital Experience Competition](https://chidigitalexperience.org/). It turns the conference programme into a pixel-art sky. Sessions drift past as asteroids, the ones you attend become moons, and the moons you share with other people give you a reason to start a conversation.

Live app: https://YOUR-GITHUB-USERNAME.github.io/chi-universe/

![CHI Universe icon](assets/icon-512.png)

## How it works

- **Sky.** Sessions that are live or start within 45 minutes drift through the sky. Live sessions have a green ring. Keynotes are bright stars.
- **Save.** Tap a session to see its room, papers and abstracts. Save it and it orbits your planet on a tether.
- **Check in.** While a session is live, tap "I'm here". It turns into a moon coloured by topic.
- **Miss.** If a saved session ends before you check in, the tether snaps and it falls into the black hole. Tap the black hole to find the papers.
- **Comets.** In each time block, two sessions in small rooms or on topics few others cover that hour are comets. Attending one leaves an icy moon and a glowing crater.
- **Unlocks.** Three moons earn rings. Each person you meet adds city lights.
- **Meet.** Two people scan each other's QR code. Each phone compares the sessions both attended, and the shared session becomes a star both planets orbit.
- **Your planet.** Eight body types (rocky, gas giant, ice, lava, oblate, contact binary, dwarf, tidally locked) and seven colourways. You can save a picture of your universe as a PNG.

## Privacy

There is no server, no account and no analytics. All state is kept in the browser's `localStorage`. A meeting code contains only the nickname you chose (optional), your planet's body and colour, and the numeric IDs of sessions you attended. Codes travel from one screen to another phone's camera. Camera frames are decoded on the device and never stored. The app loads no third-party resources; the pixel font is bundled.

## Accessibility

- The List view supports search across sessions, papers and authors, and offers every action the sky offers (save, check in, open papers) as standard HTML controls.
- Every object in the sky is also listed as a button below the canvas ("In the sky now", "Orbiting you"), so the sky works with a keyboard and a screen reader.
- The canvas has a text description that updates with the clock.
- Reduce motion stops the drift and shortens animations. It follows the system setting and can be switched in My planet.
- State is never shown by colour alone: live, comet, saved and missed are also marked by shape (ring, tail, tether) and by text labels.
- Body text uses the system font at 16px. The pixel font is used only for headings and inside the sky.
- Tabs follow the ARIA tabs pattern with arrow-key navigation. Focus is always visible.
- Checked with axe-core (WCAG 2.1 AA and best-practice rules) on all four views, with no violations.

## Run it locally

The app is plain HTML, CSS and JavaScript with no build step. Browsers block loading the data file from `file://`, so serve the folder:

```bash
cd chi-universe
python3 -m http.server 8000
# open http://localhost:8000
```

The camera only works on `https://` or `localhost`.

## Programme data

`data/chi2026.json` is built from the official feed with `tools/build-data.mjs`:

```bash
# download https://chidigitalexperience.org/data/chi2026/latest.json to raw/chi2026.json
node tools/build-data.mjs raw/chi2026.json data/chi2026.json
```

The script keeps what the app needs (sessions, rooms, times, papers with authors, abstracts and DOI links, breaks), infers a topic for each session from its title and paper titles, and marks comets.

**Switching to CHI 2027 (April 2027):** build `data/chi2027.json` from `https://chidigitalexperience.org/data/chi2027/latest.json`, then in `js/core.js` set `dataUrl: "data/chi2027.json"` and `replay: false`. The clock then follows real time. Polling `version.json` for live changes during the conference is the next step on the roadmap.

## Project structure

```
index.html            page and views
css/style.css         styles
js/pixel.js           pixel renderer: palette, dithering, font, planets
js/core.js            data loading, venue-time clock, on-device state, meeting codes
js/sky.js             sky simulation, animations, hit testing
js/app.js             interface: tabs, cards, list, planet, meet, poster
js/vendor/            qrcode-generator (MIT) and jsQR (Apache 2.0)
data/chi2026.json     compact programme (CC BY-NC-SA 4.0)
tools/build-data.mjs  feed to compact data
assets/               icons and the Press Start 2P font (OFL)
```

## Licences

- Code: MIT, see `LICENSE`.
- Programme data in `data/`: © ACM CHI, licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The derived file keeps that licence.
- qrcode-generator © Kazuhiko Arase, MIT. jsQR © Cosmo Wolfe, Apache 2.0. See `js/vendor/LICENSES.txt`.
- Press Start 2P font © The Press Start 2P Project Authors, SIL Open Font License 1.1. See `assets/fonts/OFL.txt`.

## Team

- [Name] — [Affiliation]
- [Name] — [Affiliation]
- [Name] — [Affiliation]
- [Name] — [Affiliation]
