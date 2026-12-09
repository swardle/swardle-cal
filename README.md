# Travel Scheduler — Google Calendar Edition (Zero Backend)

A zero-build, pure-frontend travel calendar inspired by your wife's Travel Scheduler design, backed **directly by Google Calendar** (no Firebase, no database, no server routes, no secret keys).

## Highlights

- **One-click YVR / SFO / Tokyo timezone switcher** in the top bar (plus keyboard shortcuts `1` / `2` / `3` and `+` to add 40+ other cities).
- **BC Permanent DST safeguard:** Automatically pins **YVR (`America/Vancouver`)** to fixed **UTC−7 (`Etc/GMT+7`)** from November 1, 2026 onward, so YVR stays 1 hour ahead of **SFO (`America/Los_Angeles`, UTC−8 in winter)** even on phones or browsers with stale `tzdata`.
- **All 4 views:** Month (multi-day bars, flag chips, drag-and-drop rescheduling, wheel/swipe navigation), Week, Day, and List (boarding-pass cards + day-shift callouts).
- **Direct Google Calendar sync:** Reads & writes directly to your **Travel – Japan** calendar via Google Identity Services + Calendar API v3. Per-event timezone flags and colors are stored in `extendedProperties.shared.travelZone` so they stay intact across everyone's devices (including all-day/multi-day stays).
- **Sharing & Read-Only permissions:** Managed entirely in Google Calendar's native sharing settings—viewers automatically get a clean read-only UI.

---

## Run Locally Right Now

```bash
cd /storage/emulated/10/Documents/calendar/travel-calendar
python3 -m http.server 8080
```

Then open `http://localhost:8080` in Chrome. It starts in **Demo Preview** mode so you can immediately test timezone switching, all 4 views, drag-and-drop, and modals.

---

## One-Time Google Cloud Setup (~3 minutes)

Because this app uses **Google Identity Services (OAuth 2.0 in the browser)**, you only need a public **OAuth 2.0 Web Client ID**—there is **no client secret** to protect.

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create (or select) a project.
2. Go to **APIs & Services → Library**, search for **Google Calendar API**, and click **Enable**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External**, give the app a name (e.g. *Travel Scheduler*), and keep the publishing status in **Testing**.
   - Under **Test users**, add your Gmail address, your wife's Gmail, and anyone else you want to share the app with (up to **100 users**—no Google verification required).
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID → Web application**:
   - Under **Authorized JavaScript origins**, add:
     - `http://localhost:8080` (for local testing)
     - Your deployed URL (e.g. `https://your-trip.vercel.app` or `https://youruser.github.io`)
   - Copy the generated **Client ID** (`xxxx.apps.googleusercontent.com`).
5. Paste the Client ID into the app's **Connect Google** dialog (or hardcode it in `config.js` before deploying), click **Sign in with Google**, and it will automatically locate your **Travel – Japan** calendar!

---

## Deploy (Zero Build Step)

This folder is plain HTML, CSS, and ES Modules—no `npm install` or build step required:

- **Vercel:** Push `travel-calendar/` to a GitHub repo and import it in Vercel (Framework Preset: **Other**, Build Command: *empty*, Output Directory: `.`).
- **GitHub Pages:** Push to GitHub and enable **Settings → Pages → Deploy from branch**.
- **Sharing:** Share your **Travel – Japan** calendar in Google Calendar with specific people (*See all event details* for view-only, or *Make changes to events* for editors), add their Gmail to OAuth Test Users, and send them your app URL!
