# PaceFlow — Personal Running & Habit Tracker (v0.1)

A fast, modular Progressive Web App (PWA) designed to grow step by step over time.
**v0.1** includes the complete **Running Progress & Streak Module** with a `YYYY-MM-DD` data schema ready for future modules (general workouts, daily habits, sleep, study, etc.).

## What's in v0.1
- **Daily Check-in:** Log **Ran**, **Rest Day** (protects your streak within your weekly allowance), or **Missed / Not Run** for any date.
- **Streak Engine:** Tracks current streak, best streak, weekly target progress, total runs, total distance, and total elevation.
- **Detailed Run Logging:**
  - Distance (`km`)
  - Duration (`min` or `mm:ss` / `hh:mm:ss`)
  - Auto-calculated **Average Speed (`km/h`)** and **Pace (`min/km`)** (with optional manual speed override)
  - Elevation Gain (`m`)
  - Run Type (`Easy`, `Tempo`, `Long Run`, `Intervals`, `Trail`) & Notes
- **Progress Visuals:**
  - 7-day rolling strip (tap any day to view/edit)
  - 30-day consistency heatmap
  - Distance & Speed trend charts (inline SVG — works offline)
- **Cloud-Ready Data Architecture:** Works immediately with `localStorage` offline and includes a clean Firebase Firestore hook in `js/store.js` when you're ready to enable live cloud sync.
- **Portable Data:** Export and import your full log history as JSON anytime.

## Run Locally
In this folder, run a lightweight local server (needed for PWA/service worker features):

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

## Install on Your Phone
1. Deploy this folder free to **Netlify**, **Vercel**, or **GitHub Pages**.
2. Open the URL in Chrome (Android) or Safari (iOS).
3. Tap **Add to Home Screen** to install it as a full-screen app.

## Project Structure
```
Habit-tracker/
├── index.html        # App shell & views
├── styles.css        # Responsive dark/light theme styling
├── manifest.json     # PWA install configuration
├── sw.js             # Offline caching service worker
├── icons/icon.svg    # App icon
└── js/
    ├── store.js      # Data schema (YYYY-MM-DD), localStorage & Firebase hook
    ├── running.js    # Streak logic, stats & pace/speed math
    ├── charts.js     # Inline SVG charts & consistency heatmap
    └── app.js        # UI rendering, modals & event handlers
```

## Next Modules (Planned)
- Enable Firebase Authentication + Firestore sync across phone & laptop
- Add Flexible 6-Day Gym/Workout Module
- Add Custom Daily Habits & Reflection Notes
- Wrap as a standalone Android `.apk` via PWABuilder or Capacitor if desired
