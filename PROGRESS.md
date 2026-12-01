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
