# Squabble Squasher

Settle it with a game. Draft a playful contract, get it signed (or amended), play a quick minigame, and the verdict is final… unless you file an appeal.

An installable web app (PWA) for Android and iPhone, backed by Supabase. Players sign up with email and password, then connect through an invite link to start a rivalry (one head-to-head per person you play with).

## Features
- Accounts: email + password sign-up, password reset
- Rivalries: invite someone with a link or code; each rivalry keeps its own squabbles, record and appeals
- Practice mode: squabble against Bailiff Bob, a local bot, without inviting anyone (stays on the device)
- Households: one invite link for a family or roommates (up to 8), "Everybody plays" group cases (last place gets squashed), household standings and titles, 1-on-1 challenges without invites, and a Practice House with bots

Households need `supabase/households.sql` run once after `schema.sql`.
- Squabble contracts with configurable stakes (winner picks, loser picks, loser does it, veto, custom)
- Sign with your finger, or amend with counter-offers until both sign
- Three games, best of 3, playable on your own time or live: Rock Paper Scissors, Quick Draw (fastest reaction after DRAW!), Stop the Bar (stop the slider closest to center)
- Scenes that match the squabble (courtroom, food, chores, entertainment, driving, boxing ring); appeals and verdicts always happen in the courtroom
- A bench of judges by squabble type (I.M. Wright, Matt R. O'Taste, O.R. Derr, I.D. Kare), with the Supreme Gourd hearing appeals. Placeholder art in `judges.js`
- Appeals: 3 per person per month, double or nothing with an extra stake the other side can accept, amend or deny

## Setup
1. **Supabase**: create a project, then open SQL Editor → New query, paste `supabase/schema.sql`, and Run.
2. **config.js**: set `url` (Project URL) and `anonKey` (anon / publishable key) from Project Settings → API. Never put the service_role key here.
3. **GitHub Pages**: Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save. The app appears at `https://<user>.github.io/squabble-squasher/`.
4. On your phone, open the link, then browser menu → Add to Home screen.

## Supabase auth settings
- Authentication → URL Configuration: Site URL `https://<user>.github.io/squabble-squasher/` (also add it under Redirect URLs)
- Authentication → Sign In / Providers → Email: enabled. Turn "Confirm email" off for easy testing; turn it back on (with a custom SMTP sender) before launch.

## Security
Row Level Security limits every table to signed-in users, and squabbles to the two players in that rivalry. Invites are accepted through a database function so nobody can join someone else's rivalry directly.

## Files
- `index.html`, `style.css`, `app.js`: the app
- `judges.js`: the judge cast (names, lines, placeholder drawings)
- `config.js`: Supabase connection
- `sw.js`, `manifest-v3.webmanifest`, `icons/`: install as an app
- `supabase/schema.sql`: database tables, policies, realtime
