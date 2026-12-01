# Kosh native progress

Update this log when a slice changes. Record implementation, observed test results, tools, risks and next task. Dates use Asia/Kolkata.

| Phase | Code | Automated verification | Phone |
|---|---|---|---|
| 01 Native launcher | Implemented on this branch. Original Home activity remains reachable for preview records and tools. | Build workflow added; consult its actual run before claiming a pass. | Pending |
| 02 Expense CRUD | Implemented SQLite create/list/update/delete, positive integer paise, invalid edit handling, confirmed deletion and editor draft preservation across activity recreation. | Two Robolectric tests added for amount validation, stable ID, persistence and delete. Results pending. | Pending |
| 03–24 | Queued in NATIVE-PLAN.md | Pending | Pending |

## 2026-12-01 · Foundation
- Tools used: GitHub connector for source inspection, branching and versioned changes; Android Activity, Views and SQLiteOpenHelper for implementation; JUnit/Robolectric for test cases; GitHub Actions and Gradle for the build recipe.
- Design choice: retained Java and Android Views to reuse the existing Android project. The native ledger is isolated from the preview's JSON until an idempotent migration is verified. Existing reminders continue to open the original preview.
- Known limits: native records have no export yet; use sample entries while evaluating this development build. Current screen lists all expenses and must gain pagination for large histories. Verify edge-to-edge layout, accessibility, rotation and database recovery on-device.
- Next: verify CI; add migration fixtures from the v0.1 format and build phase 03 before exposing a unified total. Preserve preview backup, compare per-type totals, test interrupted import and retry. Continue with accounts and balanced postings.

### CI evidence
Run 46686739907 exposed an obsolete SDK package request; switched to the hosted SDK. Run 46686934131 reached unit-test compilation and exposed a missing AndroidX setting; enabled AndroidX. Run 46687027087 on af7b1e9 encountered HTTP 429 during dependency resolution. No passing test or distributable artifact verified at this checkpoint. Check the [run and retry attempts](https://github.com/ajay34230/kosh-expense-manager/actions/runs/46687027087) for later results.

## 2026-12-02 · Preview expense import
- GitHub Actions retry for the previous foundation commit passed.
- Phase 03 is in progress. The native ledger offers an explicit copy of preview cash expenses. SQLite commits each import batch atomically and records preview IDs, so retrying or deleting a copied row does not duplicate it. Existing v1 native databases gain the import table without rebuilding the expense table.
- The original preview JSON stays available, including loans, card purchases, SIPs, order fields, and reminder exceptions. Native migration of those entities and their links remains open. Preview backups did not carry receipt files.
- Tools used: GitHub connector for source inspection and commit, SQLite schema upgrade and transaction APIs for implementation, Robolectric regression coverage and GitHub Actions for verification.

- Verification: GitHub Actions run [46729251282](https://github.com/ajay34230/kosh-expense-manager/actions/runs/46729251282) passed assembleDebug and testDebugUnitTest, including duplicate prevention and rollback. Phone verification remains pending.

## 2026-12-02 · Accounts, transfers and code review
- Phase 04: native cash/bank accounts, editable opening balances, account archiving, source-account selection on expenses, and add/edit/delete transfers. Payment method remains open. Existing and imported expenses default to Cash. Negative balances are allowed so incomplete history is visible.
- Transfer totals derive from one database row. Updating or deleting it changes both account totals. Added regression coverage for invalid edits, reassignment, deletion and schema upgrade.
- Reviewed native and preview source, manifest, exports, reminders, storage, test and build configuration. Fixed skip counts after due-date edits, long-lead in-app notices, scheduler isolation for malformed series, duplicate IDs in restored previews, and empty exports after activity recreation.
- Open audit findings: native import still covers cash expenses only; preview and native data can diverge after import; old reminder delivery keys can remain after edits; full native archives/backup, pagination, accessibility and on-device checks are pending. Preview export after recreation now fails visibly and can be retried. The preview card flow still relies on a typed card nickname. Replace these preview workflows during the native migration rather than treating them as complete.
- Tools used: GitHub connector, SQLite, Android Views, Robolectric and GitHub Actions.

- Verification: [Android build and unit tests](https://github.com/ajay34230/kosh-expense-manager/actions/runs/46733330010) passed. Chromium smoke checks passed for the preview, including corrected skip counts, oversized reminder input and duplicate backup IDs. [Final reminder fix build](https://github.com/ajay34230/kosh-expense-manager/actions/runs/46733406330). Physical-device testing remains open.

- The final reminder-fix build hit HTTP 429 during dependency resolution. Retry requested. The latest preview JavaScript passed the local Chromium checks above.

- Retry passed for the final reminder fix. GitHub Actions assembled the debug APK, ran the unit tests, and uploaded the APK artifact.

## Native and preview UI redesign
- Native Overview, Accounts and Tools share persistent navigation, warm paper surfaces, serif headings and a green/gold summary. The seven bars show actual daily native spending over the last seven calendar days. Editing an entry recalculates the display. The preview and expense import are under Tools.
- Restyled expense, transfer and account forms, transaction rows, and preview Home, Ledger, Analysis, Planner and More, including loan, SIP and card entry forms. Native and web motion follows platform reduced-motion settings.
- Verification uses Android build and unit tests plus a populated native activity regression test. Physical-device appearance and motion remain to be checked.
