# Flight Works Performance Dashboard

The projected scoreboard and Time Keeper input for **Just Plane Business**, a paper-plane flow game that teaches the Kanban Method.

## Use it

Hosted at https://mpimenta.github.io/just-plane-business/ . Works on one computer with no setup, or as a **live session** where each factory's Time Keeper logs times from a phone.

- **Round clock**: pick Round 0–4, Start / Pause / Reset; full-screen STOP at the end of a round.
- **Rounds** (v0.3): 0 Induction · 1 Maximum Productivity · 2 Continuous Quality Improvement™ (retro, audit of Round 1, inspection) · Reveal · 3 Pull · 4 Improve the System.
- **Scoreboard**: one row per factory. From Round 2 it shows **Built** (reached inspection) next to Delivered. Rounds 1–3 use factory words; from Round 3 (the reveal) it switches to Kanban terms and adds flow efficiency, Little's Law, a cumulative flow diagram and a cycle-time scatter.
- **Time Keeper**: pick the factory and round, type or paste the sheet (`7 0:52 2:10 1`), or stamp "Started now" / "Done now" while the clock runs.
- **Compare rounds**, **Rounds** (rules and quality checks) and **Setup** (factory names, round lengths, copy/load session data).

- **Live sessions** (facilitator signs in with Google): start a session, show the join screen (QR + 4-letter code), close it, export CSV/JSON, and compare Round 1 vs Round 3 across past sessions.
- **Phone Time Keeper**: open the page with `#join`, type the code, pick the factory; big *Started now* / *Plane N done* / *Rejected* buttons on the facilitator's clock.

Data: on one computer it stays in the browser (`localStorage`). Live sessions are stored in Firebase Firestore; no participant names, only factory names. Access is set by `firestore.rules` (facilitator accounts listed there; a phone writes only its own factory and only while the session is live).

## Files

- `index.html` — the dashboard. `firebase-config.js` — Firebase settings (`null` = one computer only).
- `cloud.js` — Firebase layer, built from `src/cloud-src.js` with esbuild (Firebase JS SDK + qrcode-generator; licences at the end of the file):
  `npm i firebase qrcode-generator esbuild && npx esbuild src/cloud-src.js --bundle --minify --format=iife --target=es2020 --legal-comments=eof --outfile=cloud.js`
- `firestore.rules` — paste into Firestore → Rules with the facilitator e-mail(s) in `isFacilitator()`.

## Roadmap

1. ~~Host the current dashboard (static site).~~
2. ~~Central storage with live updates (Firebase Firestore).~~
3. ~~Time Keeper phone view with a session join code.~~
4. ~~Sessions list, history and export.~~
5. Dry run.
