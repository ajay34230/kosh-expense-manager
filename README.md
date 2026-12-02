# Kosh · Family ledger for Android

Kosh is an offline expense manager for a family. You can record what you spend and earn, track money you lend or borrow, keep card balances and SIPs, plan bills and EMIs with reminders, set monthly budgets, and export reports. Everything stays on the phone.

## What it does

| Area | Features |
|---|---|
| **Home** | Animated cash balance, money spent and invested this month, quick-add buttons, budget progress, upcoming payments, recent activity |
| **Ledger** | Every entry grouped by day, filters (Spending · Income · Loans · Cards · SIP), search, period stepper. Tap an entry to **edit or delete** it |
| **Analysis** | Spending for any day, week, month, quarter, half year, year, financial year or all time, compared with the previous period. Category split chart, budget rings, rankings by person, shop, platform, food occasion, food type and channel. Save as PDF or CSV |
| **Planner** | Buttons for **Reminder, SIP and Card bill**; **several alerts per reminder** (e.g. 1 week, 2 days and on the day); **Save & add another**. **Credit card bill reminders** (statement total + minimum due, paid vs remaining, Pay button; done only when fully paid). **Weekly, monthly or yearly** reminders that run until removed, for a number of payments, or until a date. You can skip or restore single dates, use **Mark paid** to record the payment, and see progress through instalments |
| **Google Drive backup** | Free backups to a private Kosh folder in your own Google Drive. **Back up now**, automatic **daily or weekly** backup with a **reminder** notification if it's missed, a **list of backups** (tap to restore, tick several to delete), and **keeps the newest 15** by default (change it with − / +) |
| **Settings** | Accounts (loans, cards, SIP), **Categories & lists** (add / rename / remove categories, people, food lists, reasons; renaming updates past entries), budgets, reminders, Google Drive and file backups, theme |
| **Filters** | One Filters sheet on Ledger and Analysis: period or exact date, entry type, person, category, shop, platform; active filters show as removable chips |
| **Accounts** | Money to receive, money still owed, card balances, total SIP, open loans, **budgets**, **Auto, Light, Dark, Anime or Fun theme**. Fun is a cartoon sticker style with automatic day/night skies and a different animation for each action: money flies away, coins rain, a PAID stamp, a sprouting plant, hearts and more, and backup and restore |

Entry types (grouped in the form as Spending · Money in · Loans · Savings & cards): Expense, Card purchase, **Money given** (to family, not returned: to whom, why, remarks), Income, Opening cash, Lend, Borrow, Repayment received, Repayment paid, Card bill payment, SIP contribution.

### Motion
Kosh opens with a splash where the logo draws itself. Screens slide in the direction you move between tabs. Lists and cards appear one after another, and money amounts count up. The hero card has a slow moving gradient and a shine. Charts and budget rings fill in, and a ring shakes when you go over budget. Forms open in a bottom sheet with a spring and close with a glide. Buttons show a ripple when tapped, the bottom navigation has a sliding highlight, and the + button pops in. Fields shake when an entry is wrong. Toasts show a tick that draws itself, and the reminder banner has a ringing bell. If you turn on **Remove animations** in Android accessibility settings, Kosh switches these off.

## Project layout

```
src/main/
├── AndroidManifest.xml
├── java/in/kosh/book/
│   ├── Home.java        WebView host + "Device" bridge (storage, files, print, theme)
│   └── Bell.java        Reminder alarms & notifications (mirrors schedule.js)
├── res/drawable/mark.xml  App icon
└── assets/
    ├── index.html       Shell: splash, header, nav, sheet, toast; loads the files below
    ├── css/
    │   ├── theme.css    ALL colours, radii, shadows, timings (light + dark)
    │   ├── layout.css   Components, numbered by section
    │   ├── motion.css   Every animation, plus the reduced-motion switch
    │   └── anime.css    Anime theme scenery
    └── js/              Loaded in this order:
        ├── core.js      Helpers: formatting, dates, icons
        ├── store.js     Data model, saving, upgrades, money maths, periods
        ├── schedule.js  Reminder date rules
        ├── motion.js    Count-up, ripple, sheet open/close, toast, splash
        ├── charts.js    Split bar, ranked bars, budget rings, empty states
        ├── anime.js     Petals, clouds and tap sparkles for the Anime theme
        ├── forms.js     Entry, reminder, budget and restore sheets
        ├── lists.js     Editable lists + "＋ Add new…" fields + suggestions
        ├── cloud.js     Google Drive backup card, backups list, auto backup
        ├── screens.js   One function per tab
        └── app.js       Start-up, render, theme, tap routing (ACTIONS table)
```

### How to change things
- **Colours or feel:** edit `css/theme.css` only.
- **A new button:** add `data-action="my-action"` in the HTML, then add `'my-action': el => …` to `ACTIONS` in `app.js`.
- **A new screen section:** edit the tab's function in `screens.js`.
- **Data changes:** always go through `commit(b => { … })` in `store.js`. It saves first and updates the app only if the save worked.
- **Reminder date rules:** change `schedule.js` **and** `Bell.java` together.

## Data
Records are stored in app-private preferences as JSON (`v: 2`). Backups made with Kosh 0.1 (`v: 1`) are upgraded when you restore them. Amounts are stored in paise (whole numbers). Backup files are not encrypted, so keep them somewhere private.

## Google Drive setup (one time, free)
1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a project, for example "Kosh".
2. Under **APIs & Services → Library**, turn on the **Google Drive API**.
3. Under **Google Auth Platform**, set up the app: choose External, add your email as a **Test user**, and add the scope `.../auth/drive.appdata`.
4. Under **Clients**, create an **Android** client with package name `in.kosh.book` and SHA-1 `73:C6:3A:09:04:17:14:18:54:E7:5A:93:04:CB:A3:4B:44:96:4B:75`. That fingerprint belongs to `keys/debug.keystore`, which every build uses.

You don't need to put a client ID or secret in the code. Google matches the app by package name and SHA-1. While the app is in "Testing", only the test users you add can sign in.

## Releasing on Google Play
- `store/` holds the listing text (English and Hindi), Data safety answers, a 512 px icon, the feature graphic and 1080×1920 screenshots.
- The privacy policy is in `docs/privacy.html`. To publish it, turn on GitHub Pages under Settings → Pages, using branch `main` and folder `/docs`.
- The **signed release bundle (AAB)** builds automatically once two repository secrets exist: `KOSH_KEYSTORE_BASE64` and `KOSH_KEYSTORE_PASSWORD`. The keystore alias must be `kosh`.
- Data safety: no damaged save ever opens as an empty book, because each save keeps the previous copy. Android Auto Backup is also turned on.

## Build
- **GitHub Actions:** every push runs the smoke test and builds a debug APK. You can download it from the run's **Artifacts** section (`Kosh-debug-apk`).
- **Locally:** use Android SDK 35, JDK 17 and Gradle 8.9, then run `gradle assembleDebug`. Use your own signing key for release builds.
- **Test:** run `python3 checks/smoke.py`, which needs Playwright and Chrome. Add `--shots` to save phone-size screenshots to `checks/shots/`.

## Not done yet
Multi-account ledger, statement reconciliation, receipt photos, Hindi screens, encrypting backups with your own password, a separate release key for the Play Store, and testing on real devices. Don't treat Kosh as the only copy of your financial records.
