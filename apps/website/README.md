# My Gi website

The public website for My Gi. Plain HTML, CSS and JavaScript with no build step.

- `index.html`: home, features and early access, switched by the address (`#home`, `#features`, `#early-access`)
- `styles.css`: shared and phone styles
- `site.js`: menu, page switching and the early access form
- `img/`: logo and app screens from the sample gym

To look at it, run `npx serve apps/website`.

## Before it goes live

- Save early access sign-ups. The form doesn't send anything yet, and the page says so.
- Add the TestFlight links once Apple approves outside testers.
- Remove the `noindex` tag and the preview note in `index.html`.
- Point my-gi.app here and keep `/privacy` working (`apps/coach-web/src/lib/publicSite.ts`).
- Add `apps/website/**` to `paths-ignore` in `.github/workflows/testflight.yml`, or merging this starts a Member app build.
