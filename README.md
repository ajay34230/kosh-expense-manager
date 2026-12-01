# Native development branch

The launcher opens a native Android expense ledger with separate SQLite storage. Open the preview ledger to use the earlier features or access earlier entries. Migration and backup for native records are pending. See [NATIVE-PLAN.md](NATIVE-PLAN.md) and [PROGRESS.md](PROGRESS.md).

# Kosh · Android preview
Open the folder as an Android Studio project with SDK 35 and JDK 17. Build a debug APK with Gradle 8.9 (gradle assembleDebug). Use your own release signing key for distribution. The supplied preview APK is signed for sideload evaluation.

Native Android hosts a bundled WebView interface; all records are stored in app-private preferences. Android's document picker handles backups and CSV, and its print service handles PDF. Planner alarms are inexact local Android alarms. Android may delay them under power restrictions. The privacy-preserving notification opens the app. The schedule uses local dates and clamps monthly dates to month end. Each rule currently supports monthly recurrence and one lead-time alert per occurrence.

## Handoff
Implemented preview: single cash balance, money entries, family purchase attribution, online seller and platform, food occasion and type, linked loan repayments, manual card payments and SIP contributions, monthly reminders, period summaries, CSV/PDF and JSON backups. No seeded personal records. Browser check in checks/smoke.py exercises real form controls.
Pending: multi-account ledger, comprehensive statement reconciliation, automatic SIP/payment linkage, transaction editing, receipts, budget management, bilingual screens, encryption, additional recurrence patterns, completed-device QA and production migrations. Do not treat this preview as the sole copy of financial records.
