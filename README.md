# Squabble Squasher

Settle it with a game. Draft a playful contract, get it signed (or amended), play a quick minigame, and the verdict is final… unless you file an appeal.

An installable web app (PWA) for Android and iPhone, backed by Supabase. No accounts yet: each phone gets a local player ID, and two players pair up with a 6-character room code.

## Features
- Rooms: create a room, share the invite link or code, your partner joins
- Squabble contracts with configurable stakes (winner picks, loser picks, loser does it, veto, custom)
- Sign with your finger, or amend with counter-offers until both sign
- Rock Paper Scissors, best of 3, playable on your own time or live
- Scenes that match the squabble (courtroom, food, chores, entertainment, driving, boxing ring); appeals and verdicts always happen in the courtroom
- A bench of judges by squabble type (I.M. Wright, Matt R. O'Taste, O.R. Derr, I.D. Kare), with the Supreme Gourd hearing appeals. Placeholder art in `judges.js`
- Appeals: 3 per person per month, double or nothing with an extra stake the other side can accept, amend or deny

## Setup
1. **Supabase**: create a project, then open SQL Editor → New query, paste `supabase/schema.sql`, and Run.
2. **config.js**: set `url` (Project URL) and `anonKey` (anon / publishable key) from Project Settings → API. Never put the service_role key here.
3. **GitHub Pages**: Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save. The app appears at `https://<user>.github.io/squabble-squasher/`.
4. On your phone, open the link, then browser menu → Add to Home screen.

## Security note (testing phase)
With no accounts, the database policies let anyone holding the anon key read and write rooms and squabbles. Room codes keep rooms apart, but this isn't private. Tighten the policies when accounts are added.

## Files
- `index.html`, `style.css`, `app.js`: the app
- `judges.js`: the judge cast (names, lines, placeholder drawings)
- `config.js`: Supabase connection
- `sw.js`, `manifest-v2.webmanifest`, `icons/`: install as an app
- `supabase/schema.sql`: database tables, policies, realtime
