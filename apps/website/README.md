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

## Before my-gi.app switches to this site

- Add the TestFlight links once Apple approves outside testers.
- Remove the `noindex` tag and the preview note in `index.html`.
- Point my-gi.app here and keep `/privacy` working (`apps/coach-web/src/lib/publicSite.ts`).
