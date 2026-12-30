# My Gi website

The public website for My Gi. Plain HTML, CSS and JavaScript with no build step.

- `index.html`: home, features and early access, switched by the address (`#home`, `#features`, `#early-access`)
- `styles.css`: shared and phone styles
- `site.js`: menu, page switching and the early access form
- `img/`: logo and app screens from the sample gym

To look at it, run `npx serve apps/website`.

## Early access form

`site.js` posts to `https://coach.my-gi.app/api/early-access` (`apps/coach-web`), which saves to `website_signups` in Supabase and emails us.
To read the list, open `website_signups` in the Supabase table editor.

## Going live

Coach Web answers for my-gi.app and copies this folder in when it builds (`apps/coach-web/next.config.js`), so merging to main updates the site.
New files at the top level need adding there and in `apps/coach-web/src/lib/publicSite.ts`. Files in `img/` don't.

Still to do: add the TestFlight links once Apple approves outside testers.
