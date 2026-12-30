# Quran guide

The page that teaches the Quran app. It draws with the app's own code from `../app/src`, and its practice app is the real app built with sample data, so nobody's own pages, quizzes or reports are involved.

- `npm run build` installs the app's packages and writes `dist/`. `npx wrangler deploy` puts it on Cloudflare.
- `build.mjs` makes a few exact replacements in the app's code (storage name, backup service). It stops with an error if the app's code no longer has the line it expects.
- `node test/walk.mjs` goes through every demo and every practice lesson at iPhone sizes.
- To pick up app changes, merge the app's branch and build again.
