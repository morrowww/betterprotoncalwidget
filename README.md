# betterprotoncalwidget

A minimal, pitch-dark **iPhone Home Screen widget** for **Proton Calendar** built for [**Scriptable**](https://scriptable.app) — featuring automatic travel timezone shifting, instant tap-to-inspect event details with direct Google Maps pins, 1-tap Proton Calendar app launch, offline flight caching, and **100% native iOS UI (works cleanly with iOS Lockdown Mode ON)**.

<p align="center">
  <img src="assets/preview.png" alt="BetterProtonCalWidget Preview" width="320" />
</p>

---

## Why BetterProtonCalWidget?

- **Minimal, clutter-free layout:** Shows **only dates that actually have events** across a 45-day horizon — multi-day/all-day stays as sleek tinted pills, timed events with clean dots.
- **Smart travel timezone shifting:** Automatically adapts to your iPhone's current timezone as you travel (`EST` → `GMT` → `CET` → `PST` → etc.). Shows an amber original-timezone tag *only* when an event's Proton timezone differs from your phone's timezone.
- **Granular tap targets (Medium & Large widgets):**
  - **Tap any specific event** → opens **that exact event's details** instantly from local cache (full date/time, event timezone, notes, **`Open in Google Maps ↗`** direct pin, **`Open Proton Calendar ↗`**, and **`Scroll All 45 Days`**).
  - **Tap the top date / `Proton ↗` header** → launches the **Proton Calendar** iOS app directly (`protoncalendar://`).
  - **Tap empty space** → opens a **full scrollable 45-day native list** with a **`↻ Sync`** button.
- **100% Native iOS UI (iOS Lockdown Mode compatible):** Uses pure native Scriptable `ListWidget`, `UITable`, and `Alert` with **zero `WebView`** and cached `Intl.DateTimeFormat` formatters so it stays snappy even with JIT disabled.
- **Offline-ready:** Caches both your raw ICS feed and pre-parsed agenda on-device so your schedule works on airplanes with zero signal.

---

## Setup Guide (3 Minutes)

### 1. Install Scriptable on iPhone
Download [**Scriptable**](https://apps.apple.com/app/scriptable/id1405459188) (free) from the iOS App Store.

### 2. Get your Proton Calendar Secret `.ics` Link
1. Open [Proton Calendar](https://calendar.proton.me) in a browser.
2. Go to **Settings → Calendars → My calendars**.
3. Click the **⋯** menu next to your calendar → **Share → Share via link** (read-only).
4. Copy the generated `.ics` URL *(keep this link private — anyone with it can view your calendar)*.

### 3. Add the Script to Scriptable
1. Copy [`BetterProtonCalWidget.js`](BetterProtonCalWidget.js) into **Scriptable** (via AirDrop, iCloud Drive `iCloud Drive/Scriptable/`, or paste into a new script named `BetterProtonCalWidget`).
2. At the very top of `BetterProtonCalWidget.js`, replace `"YOUR_PROTON_CALENDAR_ICS_URL_HERE"` with your copied Proton `.ics` link:
   ```js
   const FEEDS = [
     {
       name: "Main",
       url: "https://calendar.proton.me/api/calendar/v1/url/...",
       color: "#b86bff"
     }
   ];
   ```
   *(You can add multiple calendars with different colors by adding more objects to `FEEDS`.)*
3. Tap the **▶ Play** button at the bottom-right once to fetch and verify your events.

### 4. Add to Your iPhone Home Screen
1. Long-press your iPhone Home Screen → tap **+** (top-left) → search **Scriptable**.
2. Choose the **Medium** or **Large** widget size *(iOS allows per-event tapping on Medium & Large; Small widgets support a single tap target)*.
3. Long-press the new widget → **Edit Widget**:
   - **Script:** `BetterProtonCalWidget`
   - **When Interacting:** `Run Script` *(per-row tap URLs in the script automatically handle opening individual events vs. Proton Calendar vs. the 45-day list)*.

---

## Companion Desktop Suites

- [**morrowdash_min (macOS)**](https://github.com/morrowww/morrowdash_min) — Matching calm minimal desktop suite
- [**morrowdash_max (macOS)**](https://github.com/morrowww/morrowdash_max) — Airplane-dashboard instrumentation suite
- [**morrowdash_linux (Fedora KDE Plasma)**](https://github.com/morrowww/morrowdash_linux) — Native Qt6 desktop suite for Fedora KDE Plasma

## License

[MIT](LICENSE)
