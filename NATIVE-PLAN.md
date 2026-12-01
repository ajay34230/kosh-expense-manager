# Kosh native Android delivery plan

Baseline: v0.1 Android preview on main. Development branch: native-development. Use Android Views and SQLite with Java, minimum API 26. Keep the preview accessible during migration. Keep signing keys and actual household data outside Git. Read this plan plus PROGRESS.md at the start of each slice.

## Delivery queue
Each row is a separately reviewable task. Mark code present, automated verification and phone verification independently in PROGRESS.md.

| ID | Deliverable | Acceptance check |
|---|---|---|
| 01 | Native launcher, empty state and entry list | Launch offline, access preview explicitly, readable with large text |
| 02 | SQLite expense entry, stable ID, integer paise, add/edit/delete | ₹12.50 → ₹10.25 → delete; total and row count reconcile after reopen |
| 03 | Migrate preview JSON and receipts; reconcile before switching | Two runs import once; interruption rolls back; preserve old data |
| 04 | Accounts, cash/bank, payment method, opening balances and transfers | Transfer changes two balances atomically; combined balance unchanged |
| 05 | Income, expenses, refunds, reversals, recurring drafts, validation and change history | Refund once, duplicate save ignored, undo restores both sides |
| 06 | Person/category management, shared household, payer and split beneficiaries | ₹600 + ₹400 equals one ₹1,000 purchase; archive/reassign used references |
| 07 | Orders and food | Store item, seller, platform, location, channel, named beneficiary and purpose. Filter dine-in, delivery, takeaway and fast food independently |
| 08 | Receipt attachments, tags, drafts, search and duplication | Reopen saved draft; replace/remove attachment; clone as a new ID |
| 09 | Loans and opening debt | Record lent/borrowed, person, why, dates, instalments and originating account |
| 10 | Repayment lifecycle | Partial, full, overdue, write-off, edit, reversal; reject overpayment; no principal counted as income or expense |
| 11 | Cards and statements | Stable card ID, limits, dates, billed/unbilled, interest, fees and refunds across cycles |
| 12 | Card payment lifecycle | ₹500 minimum on ₹5,000 leaves ₹4,500 due; edits/reversals repair statement and bank totals |
| 13 | SIP plans and investments | Owner, goal, fund, funding account, frequency, step-up, pause/resume/stop, dated valuation |
| 14 | SIP instalments | Confirm, skip, fail, retry, edit; duplicate confirmation creates one debit |
| 15 | Recurrence engine | Daily to yearly, custom intervals, inclusive end, exact count or forever, leap years, month-end policy |
| 16 | Reminder editor | Default two-day lead; choose time, multiple offsets, quiet hours, end month, snooze, skip/unskip or remove series; preview dates/count |
| 17 | Android delivery and payment linking | Deduplicate on reboot/restore; alert opens correct bill; paid cancels, partial stays due; handle denied permission and OS delays |
| 18 | Shared date filters | Day/week, any selected month, quarter, half-year, calendar/fiscal year, custom range and all time; fair partial-period comparison |
| 19 | Analytics and budgets | Income, cash, categories, family, heatmap, loans, card utilisation, SIP performance, goals, thresholds, forecast and tap-through |
| 20 | Reports and CSV | Printable searchable PDF, Hindi fonts, table headers, period boundaries, privacy options. Totals match filtered ledger. Document CSV import/duplicate handling |
| 21 | Recovery and privacy | Versioned atomic backup/restore with preview, encrypted backup option, receipts, lock/biometrics, redacted alerts/logs, safe delete-all |
| 22 | Design and accessibility | Consistent native navigation, Hindi/English, light/dark, adaptive layout, TalkBack, reduced motion, animated in-app alerts |
| 23 | CRUD and migration audit | Walk create/view/edit/remove or archive/undo for every user-managed entity. Linked totals, exports and reminders must reconcile |
| 24 | Release candidate | Build, lint, unit and migration tests, emulator checks, signed upgrade and real Android phone QA; publish only after gates pass |

## Required end-to-end fixtures
1. Open ₹20,000, card purchase ₹2,000, settle card, lend ₹5,000, recover ₹2,000, contribute ₹3,000 SIP. Expect cash ₹12,000, spending ₹2,000, receivable ₹3,000.
2. Monthly January–June EMI due on 10th, lead two days: six alerts on 8th. Skip March: five ending June. Restore March: six. Pay June early: suppress its pending alert.
3. Edit a bill to a different bank, then reverse it. Check both accounts, card/loan balance, PDF, charts and device alert state.
4. Book ordered food for two beneficiaries. Search by restaurant and platform; splits equal one bill. Verify restored receipt and Hindi PDF.
5. Verify backup/restore after partial repayment, skipped month, rule edit and timezone change. Simulate interruption and duplicate import.

## Review discipline
One slice per changeset where practical. Reuse period, postings and recurrence logic. Record exact validation performed; a source inspection is distinct from a passing build or device test. Keep handoffs to files, checks, decisions and the next open task.
