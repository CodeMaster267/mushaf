# Quran guide

The page that teaches the Quran app. It draws with the app's own code from `../app/src`, and its practice app is the real app built with sample data, so nobody's own pages, quizzes or reports are involved.

- The app's own build (`app/build.mjs`) puts it at `/guide/`, sharing the app's data. The link to give people is `/guide`, without the last slash: a browser that still holds an older version of the app can then update itself and show the guide.
- `node build.mjs` writes a complete copy to `dist/`, for testing or for hosting it elsewhere. It needs `npm ci` in `../app` first.
- `build.mjs` makes a few exact replacements in the app's code (storage name, backup service). It stops with an error if the app's code no longer has the line it expects.
- `node test/walk.mjs` goes through every demo and every practice lesson at iPhone sizes.
- To pick up app changes, merge the app's branch and build again.
