# NIMOO · Intelligent Prayer Companion

**Programming for AI · Semester project · AI 3rd 1M**  
Version 0.2.0 · Windows x64 · Group of 5

| Role | Student |
| --- | --- |
| Group leader | Esha Samar |
| Member | Afia Madni |
| Member | Fatima Noor |
| Member | Faiqa Naz |
| Member | Noor Fatima |

## Project summary

A student working on a laptop can lose track of prayer time. Nimoo calculates the schedule for a selected city, displays a small companion beside the taskbar and lets the student log a prayer or request another reminder without leaving their work. The calendar, optional Nafl routines, Taraweeh and Eid schedules keep daily and seasonal plans in one place.

Our AI question is whether the time between a scheduled prayer and its checkmark can help personalize future prompts. Nimoo learns from the user's own checkmarks. A checkmark records when the user interacted with the app. Someone may have prayed much earlier. The model never judges the validity of a prayer or changes the calculated prayer time.

## Run or rebuild

1. Extract the entire ZIP to a short local directory. Quit older copies from the system tray.
2. For the included portable build, open **release/Nimoo.exe**. Keep **release/WebView2Loader.dll** beside it. Install the Microsoft Edge WebView2 Runtime if needed. The included unsigned binary was cross-compiled on Linux for Windows x64. Windows may show a publisher warning.
3. To build your own copy, double-click **Build-Nimoo.bat** in the main Nimoo folder. It checks build tools, requests missing prerequisites, installs locked project dependencies, runs tests, compiles with Tauri and opens **release**. Internet, WinGet, several GB of free space and permission for installer prompts may be needed. Close Nimoo before overwriting its EXE. Use the success message to distinguish a new build from the included one.
4. In Preferences select your city, method and Asr convention. Compare times with your local mosque. Open **Ask Nimoo** in the sidebar under Google Calendar.

## Demonstrate the project

1. Tap the mic once, grant access and wait for **Listening**. Say “Next prayer”. The first use loads the bundled English model. For hands-free replies turn on **Listen automatically at daily reminders**. This starts a test session immediately and then listens during live daily alerts. The Figma preview is separate.
2. With Fajr unmarked, say “I will pray my Fajr in a bit. Give me a reminder in ten minutes.” Check the confirmation and active timer. You can say “Cancel Fajr timer” or press Cancel timer. For a quicker classroom demo, request one minute. Keep Nimoo running and the PC awake.
3. When prompted, say “Fajr prayed”. The Fajr checkmark updates and its pending timer clears. Repeating this command keeps the mark. Click the row on Today to undo a mistake. During a live daily alert the prayer name is optional.
4. Try “How many prayers are left today?”, “When does Asr start?” and “Show my weekly progress”. Type “Maine Fajr parh li” or “Asr das minute baad yaad dilana”. The English speech model works best with English. Try dawn, noon, afternoon prayer, sunset prayer and night prayer if names cause trouble.
5. Enable **Adaptive reminders**. The table shows eligible logs, estimated logging lag, estimated chance of logging over 15 minutes after the scheduled time and the active advance reminder in minutes. Dashes mean more examples are needed. Run the independent experiment below for an immediate demonstration on synthetic data.

### Voice scope and privacy

The mic is off by default. Automatic listening is limited to the opt-in test and daily prayer alerts, including while the window is hidden. Each listening session stops after a final utterance, Stop or 16 seconds of listening. There is a separate setup timeout. There is no always-on wake word. Nearby speech can trigger commands. Use manual mode in a shared space. Audio is processed locally by Vosk in a worker. The app keeps the last transcript in memory and does not save audio. The model can be cached locally.

Speech recognition varies with accents and background noise. Low-confidence results are offered for review. If the name is missing, the app can ask which prayer to use. Type the corrected command in Ask Nimoo and select Send. Check the confirmation before relying on a timer. Commands support a single daily prayer for today and relative timers of 1–180 whole minutes. Quiet hours take priority. A new timer replaces the earlier one for that prayer. Other scheduled prompts after the timer can still occur. Use the calendar for previous days. English and Roman Urdu text support is limited to supported intents.

## AI implementation

| Component | Method | Behavior |
| --- | --- | --- |
| Adaptive reminders | Ridge regression | Estimates the number of minutes to logging. Half the estimate rounded to a five-minute step adds up to 20 minutes of advance notice. The adaptive lead caps at 45 minutes and preserves any higher manual lead. Zero stays off. |
| Delay prediction | Logistic regression | Estimates the probability of a log more than 15 minutes after the scheduled time. The result is an estimate, especially with few examples. |
| Character | Rule-based expert system | Uses quiet hours, completion, snooze, alert phase and a 65% model threshold to select Sleep, Joy, Pout, Call, Wave or Rest from the Figma artwork. |
| NLP | Vosk speech recognition, intent rules, entity extraction and TF-IDF cosine similarity | Extracts prayer names, duration and action. Matches paraphrased questions against labeled examples. Similarity alone cannot write a prayer record. |

The two numerical models use gradient descent with L2 regularization in JavaScript. They share one-hot prayer and weekday features, a weekend indicator and an intercept. Training uses the most recent 300 eligible earlier-day observations. New training examples come from same-day marks made 0–180 minutes after the scheduled time. Undo removes the example. Old untimed records, missing marks and calendar backfills are excluded. At least eight observations overall and three for the target prayer are required. Models are refit locally. No API key, Python service or training upload is required.

### Reproducible classroom evaluation

Run these from the main folder with Node.js 24 or later.

```powershell
npm test
node evaluate.mjs
```

The seeded synthetic experiment uses 280 examples from 56 days for training and 70 examples from the next 14 days for testing. It runs separately from the app and never edits SQLite. In this experiment mean absolute error was 5.53 minutes compared with 8.48 for a constant training-mean baseline. At a 0.5 classification threshold, accuracy was 81.4%, precision 71.1%, recall 93.1% and F1 80.6%. The confusion matrix contained 27 true positives, 30 true negatives, 11 false positives and 2 false negatives. These results illustrate the algorithms on generated patterns. Real-world performance and the benefit of earlier prompts remain unmeasured.

### Source guide

- `src/ai.mjs` contains the two models, character rules, parser and text examples.
- `src/speech.ts` manages microphone sessions, Vosk decoding and transcript checks.
- `src/main.tsx` connects Ask Nimoo, the application state and the SQLite bridge.
- `src/engine.ts` applies learned lead times to the scheduling queue.
- `src/design.tsx`, `src/frames.json` and `public/figma` render the Figma elements.
- `src-tauri/src` contains the Rust desktop, storage, tray and reminder queue.
- `vite.config.mjs` extracts the local Vosk worker and client from the locked npm package during build. The speech model is bundled in `public/voice-en.tar.gz`.

### Validation and remaining checks

The production frontend, scheduler unit test, command tests and Windows cross-build were checked on Linux. Chromium tests used synthesized audio through a virtual microphone. On Windows, verify WebView2 microphone permission, recognition with your own voice, a timed prompt with the dashboard hidden, Stop, tray actions, persistence after exit and the MSVC batch rebuild. A successful compile alone cannot verify Windows device behavior.

## Updating from a previous build


Quit Nimoo from the system tray before replacing the files. If the old instance is stuck, end Nimoo.exe in Task Manager. Extract the new release and run Nimoo.exe from that folder. The app now registers SQLite before it creates either window. It keeps the same database path and schema. Leave your AppData folder in place.

## Figma edition

This version uses the exported Figma layers in src/frames.json. Each layer retains its original node ID and layout. Local SVGs in public/figma come from the original Figma file. src/design.tsx renders them and src/main.tsx supplies the live data and actions. The initial window matches the 1024 × 700 design. Other sizes scale the canvas proportionally.

Press F2 for the interactive Figma sample. Press Escape to return to the live application. The sample contains fictional prayer records, example times and a simulated Google connection. It cannot change your local data. Preview reminder opens the sample desktop. Use the jump controls at top left. The live Windows companion uses the same character and bubble elements above the real taskbar. Left-click the tray icon to see the designed menu. Right-click for native controls including Quit. Click the greeting to edit your name.

Use the Calendar day log to see extra entries. Click a value in Preferences or the routine editor to edit it. Input dialogs extend the Figma design where controls need a real picker. The Google Calendar page in live mode uses event drafts only. Windows controls, text rasterization and display scaling can vary from Figma.

## First launch

1. Open Preferences and choose your city, prayer calculation method and Asr convention. The initial example uses Bhakkar, Karachi and Hanafi. Check the calculated times against your mosque and adjust individual offsets in minutes.
2. Use Preview reminder to step through gestures without changing your prayer log. A normal reminder comes 10 minutes early, at prayer time and 10 minutes later if unmarked. Set either interval to zero to disable that phase. Snooze delays the next prompt by five minutes. Quiet hours use the selected city's clock.
3. Click a prayer to mark it or undo it. Select past dates in Calendar to backfill. Extra prayers have a separate count. Create a routine with a time, selected days and optional intention. After logging, use Calendar to remove an incorrect extra entry. Deleting a routine retains prior entries.
4. Enter the first and last local evenings of Ramadan and the Taraweeh time. Choose the two Eid dates and times manually. Clear a date to disable it. Update dates each year.
5. Click Nimoo to open the dashboard. Closing the main window leaves the app running in the system tray. Right-click the tray icon for Preferences, preview, visibility or Quit. Start with Windows is optional. Disable it before moving or deleting the executable.

## Data and preview limits

Prayer times and logs work offline. Local data, including optional purposes, is stored in an unencrypted SQLite database under %APPDATA%\app.nimoo.prayers\nimoo.sqlite. Quit before making a backup. Google Calendar opens individual event drafts in the default browser. Save each event there. No background sync, Google account connection or busy checks. No intentions are sent. The Google button requires internet.

The companion sits above the primary screen taskbar. One prompt is shown at a time. A running, awake PC is needed for reminders. Older alerts expire after two minutes. Check reminders after resuming from sleep. Animation uses local SVG and CSS. The Windows executable was cross-compiled on Linux. Native tray behavior, chime, startup, Windows display scaling and sleep/wake still need Windows testing.

## Double-click build on Windows x64

Extract the entire source ZIP to a short local path such as C:\Projects\Nimoo. Open Build-Nimoo.bat alongside package.json. Use a normal user account and approve any required installation prompts. The script uses WinGet to request missing Node.js LTS (24+), Microsoft C++ Build Tools with a Windows SDK, and Rustup. It installs the Rust MSVC toolchain, refreshes node_modules with npm ci, runs the prayer tests, builds the locked Rust dependencies and opens the release folder on success.

Run release\Nimoo.exe. Keep any adjacent loader DLL with it. This produces a portable release without an installer. WebView2 Runtime is required to run it. If WinGet is missing, update Microsoft App Installer or install the tools listed below yourself. An existing Visual Studio installation may need the Desktop development with C++ workload added via Modify. Restart if requested, then rerun the batch file. Quit Nimoo from the tray before rebuilding.

## Manual build from the source ZIP

Use Windows x64 with Node.js 24, Rust stable MSVC, Microsoft C++ build tools with the Windows SDK and WebView2. Open PowerShell in the extracted source directory containing package.json.

```powershell
npm ci
npm test
npm run tauri dev
```

For a release, close the dev session and run npm run tauri build. Look in src-tauri/target/release for the executable and bundle/nsis for the installer. npm run dev alone opens a browser development server with independent localStorage and no native integration. Run cargo test inside src-tauri to check the native queue.

The calculation and city modules are adapted from the provided Echo Island prayer reminder. The source includes the dependency lockfiles. The desktop app uses Tauri 2, Rust, React, TypeScript, SQLite, Lucide and Nunito.
