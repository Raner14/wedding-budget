# Wedding Budget Calculator · מתחתנים בראש שקט

A Hebrew-first (RTL) wedding planning web app for couples in Israel:

- **Budget calculator** (`/`) — guests and attendance, meal price with a guaranteed minimum,
  optional **reserves** (pay only for reserve guests who come), gifts with optional **family gifts**,
  editable expenses with undo, **payment & deposit tracking** (how much was already paid to the venue
  and to each vendor), a live summary (profit/loss, break-even gift and meal price, paid / still to pay),
  an outdated-result state for invalid input, and what-if sliders in real shekels (₪1 steps) and
  attendance percent (1% steps), each with a synced numeric field.
- **Wedding task planner** (`/tasks`) — a simple checklist with progress, inline editing,
  completion, delete with undo.

No sign-up required: guests keep everything only in the browser (`localStorage`), exactly as before.
**Optional couple accounts** (Supabase) add cloud sync across devices, the couple's names and a private
couple photo. Accounts are off unless `VITE_ACCOUNTS_ENABLED=true` and a Supabase URL + publishable key are set.
Results are estimates, not financial advice. Prices are assumed to include VAT.

## Stack

- React 19 + Vite (JavaScript), React Router
- Plain CSS with design tokens (`src/styles/tokens.css`)
- Vitest + Testing Library (jsdom), ESLint

## Scripts

```bash
npm install
npm run dev         # local dev server (http://localhost:5173)
npm run test        # unit + UI tests (jsdom; accounts use an in-memory fake Supabase)
npm run test:watch  # watch mode
npm run lint
npm run build       # production build to dist/
npm run preview     # serve the production build (http://localhost:4173)
npm run check:secrets  # fail if a secret could reach dist/ or a tracked file

# Local Supabase (Docker) — accounts development and security tests, never a cloud project
npm run db:start          # start the local stack (prints URL and local demo keys)
npm run db:reset          # re-apply supabase/migrations
npm run test:db           # pgTAP: RLS / storage isolation (supabase/tests)
npm run test:integration  # the app's runtime against the local stack (auth, RLS, storage, conflicts)
npm run test:e2e          # Playwright, desktop + mobile, against a local production build

# Read-only smoke tests against the LIVE site (fresh browser, synthetic data only)
npx playwright test --config e2e-prod/playwright.prod.config.js
node e2e-prod/anon-api.mjs  # anonymous view of the production API: bundle has no secrets, RLS denies
```

To run the site with accounts locally, copy `.env.example` to `.env.local` and fill in the local
"Project URL" and publishable key from `npx supabase status`. E-mails (verification, password reset)
arrive in the local Mailpit inbox at http://127.0.0.1:54324.

## Structure

```
src/
  lib/          pure logic (no React): budget.js, validation.js, budgetState.js,
                budgetStorage.js, taskState.js, taskStorage.js, safeStorage.js, format.js
  components/   shared UI (Hero, SiteNav, SiteFooter, Icon, Botanicals, AnimatedMoney, UndoToast…)
    calculator/ calculator UI (EventDetailsForm, ExpensesList, PaymentField, BudgetSummary, WhatIfPanel…)
    tasks/      task planner UI (TaskComposer, TaskList, TaskItem, TaskProgress, TasksHeader)
  pages/        CalculatorPage, TasksPage, NotFoundPage
  styles/       tokens.css, base.css, components.css
```

Storage keys: `wedding-budget:v4` (calculator) and `wedding-budget:tasks:v1` (tasks).
Stored data is versioned and sanitized on load; corrupted data falls back to defaults.
Calculator data saved by earlier versions (`wedding-budget:v3`, `wedding-budget:v2`, then
`wedding-budget:v1`) is migrated once on load, only when no newer data exists. Older keys are never
written or deleted, so a rollback still finds them (as they were before the upgrade).

### Budget data model (version 4)

```js
{
  version: 4,
  event: { invitedGuests, attendanceRate, mealPrice, minimumMeals, averageGift,
           reserveAvailable, reserveGuests, reserveMealPrice, reserveGift },   // raw strings
  expenses: [{ id, name, amount, paid }],          // amount = total cost, paid = paid so far
  familyGifts: { enabled, items: [{ id, label, amount }] },
  notices: { prepaidReserve },
  payments: { venuePaid },                         // paid to the venue so far
}
```

All amounts are stored as typed (whole shekels, e.g. `"13,000"`); `''` means 0. Version 4 only added
`expenses[].paid` and `payments.venuePaid`. A version-3 budget (local, cloud, backup or restore point)
is migrated by keeping every value and setting all payments to `''` — nothing paid yet. The version bump
is deliberate: an older copy of the site (an open tab from before the release, or a rollback) treats a
version-4 document as "newer" and leaves it untouched instead of silently dropping the payments.

## Payment & deposit tracking

Each obligation has a cumulative **"already paid"** amount — not a list of transactions:

- **Vendors:** every expense row has a **"שולם עד כה (₪)"** field under its cost. After another payment,
  update it to the new cumulative total (photographer ₪13,000, paid ₪3,000 → ₪10,000 left; after
  another ₪2,000, enter ₪5,000).
- **Venue:** the automatic "אולם ומנות" row has **"שולם לאולם עד כה (₪)"**. The venue cost itself is still
  calculated from guests, attendance, minimum meals, meal price and reserve guests, unchanged.
- Empty = 0, deposits are optional, 0 is valid, amounts are whole shekels. Negative or non-numeric input
  gets a Hebrew error. A **new** entry above the obligation's current cost is refused with a message
  (leaving the field restores the recorded amount).

The summary's **"מצב התשלומים"** section shows:

| | |
|---|---|
| **עלות החתונה הכוללת** | total wedding cost — the same total as before (venue + expenses) |
| **כבר שולם** | `venuePaid + Σ expense.paid` |
| **נותר לשלם** | `Σ max(0, cost − paid)` per obligation (venue and each expense) |
| **שולם ביתר** | `Σ max(0, paid − cost)` — shown only when non-zero, with a warning |

plus a progress bar (share of the cost already covered). Without overpayments,
`remaining = total cost − total paid` exactly; in general `remaining − overpaid = total cost − total paid`.

**Deposits are not expenses.** A payment is cash already paid toward a cost that is already counted,
so recording one never changes the total cost, gift income, projected profit/loss, break-even gift or
meal price, reserve or minimum-meal calculations, or family gifts. Each payment belongs to exactly one
obligation, so nothing is counted twice — even when an expense row is named like the venue, its
payment is separate from the venue payment. All of this lives in the pure layer
(`calculatePayments` / `paymentStatus` in `src/lib/budget.js`; entry cap in `src/lib/validation.js`).

**Costs that drop after a payment** (e.g. fewer guests: the venue goes from ₪140,000 to ₪15,000 with
₪20,000 recorded) never reduce, clamp or delete the recorded payment. The row and the summary show
the overpayment explicitly (remaining ₪0, overpaid ₪5,000). An overpayment to one vendor does not
reduce what is still owed to another.

Out of scope for this release: installment schedules, due dates, receipts/invoices and transaction history.

## Accounts and sync (optional)

- **Guest mode** is the default and needs no backend: same keys, same migrations as before. Supabase code
  (`src/account/runtime.js`) is loaded with `import()` only for a stored session or an account page.
- **Auth:** e-mail + password (Supabase Auth, PKCE), verified e-mail required, password reset by e-mail.
  One shared login per couple; `wedding_members` is ready for separate partner logins later.
- **Data:** `weddings` (names, photo path), `wedding_members`, `wedding_documents` — the budget and the
  task list as JSONB documents in exactly the browser format, so the existing sanitizers/migrations apply.
  Schema: `supabase/migrations/`. Payments live inside the existing budget document (`schema_version` 4) —
  no new tables, columns or permissions; RLS isolation is unchanged.
- **Sync** (`src/data/syncEngine.js`): edits apply locally at once and are cached per user
  (`wedding-budget:account:<user>:<doc>`), surviving reloads; saves are debounced (1.5s, max 5s) and
  conditional on the document revision (`save_wedding_document` RPC, atomic; the server owns revisions).
  A rejected save → fetch and three-way merge (`src/data/merge.js`): non-overlapping changes combine;
  the same field changed on two devices, or delete vs edit, pauses saving and asks the couple
  (conflict dialog) — never a silent winner. Payments merge per obligation: payments recorded on
  different vendors (or the venue) on two devices are combined; the same payment changed differently
  on both is a conflict (`expenses:<id>.paid`, `payments.venuePaid`). Network errors retry with backoff. No realtime: other
  devices' changes are picked up on focus / tab return (revision check only).
- **Signing out** saves first; if that fails, unsaved changes stay cached on the device (or can be
  downloaded) and are saved at the next sign-in. Guest data is never written while signed in.
- **Guest → account import** is opt-in, never overwrites account data by default, keeps a server
  backup on "replace", and is verified by reading back. The browser copy stays as a recovery copy.
- **Backup & restore** (footer, guests and couples): JSON with only the budget and tasks (no e-mail,
  ids or tokens); imported files are size-limited, sanitized, previewed, and a restore point is kept.
  Backup format version 2 includes venue and vendor payments and restores them exactly (never added
  twice). Version-1 backups (budgets without payments) still import, with every payment at 0.
- **Photos:** chosen at sign-up (kept in IndexedDB until the first verified sign-in) or in account
  settings; resized to ≤1600px and re-encoded in the browser (no EXIF/GPS); private bucket
  `couple-photos` (2MB, webp/jpeg), per-wedding folder policies, shown via short-lived signed URLs.

### Security

The repository is public, so nothing relies on hidden code. Only the project URL and the
**publishable** key are in the client (both public by design); every table has Row Level Security,
clients cannot insert or delete rows, can update only specific columns of their own wedding, and
cannot forge revisions. Never put a secret key (`sb_secret_…`, `service_role`, DB password) in a
`VITE_*` variable, Vercel or the repository — `npm run check:secrets` checks the bundle and tracked files.
The CSP in `vercel.json` allows only the production Supabase project (API calls and signed photo URLs).

## Calculation model (summary)

- Base guests = round(invited × attendance %). Regular meals billed = max(base guests, guaranteed minimum).
- **Reserves**: reserve guests come in addition to the base estimate (never more than the reserve
  places). Only reserve guests who come are paid for: they first fill guaranteed meals that are paid
  but unused (never charged twice); only the rest is billed at the reserve meal price. No reserve
  guests → no reserve cost and no reserve gifts. Empty reserve meal price / gift (under "advanced
  settings") = same as the regular meal price / average gift.
- **Family gifts** (when enabled) are fixed income on top of guest gifts — they must not also be part
  of the average guest gift. Scenario sliders change neither reserve guests nor family gifts.
- **Scenarios** use absolute values (meal price and average gift in ₪, attendance in %). An explicit
  reserve meal price / reserve gift moves by the same percentage as its base (base 0 → same ₪ difference).
- Break-even gift = the minimum whole-shekel *average gift* that breaks even; break-even meal price =
  the maximum whole-shekel *regular* meal price that breaks even (reserve meals follow it unless overridden).
- **Payments** are tracked separately from the projection (see "Payment & deposit tracking") and never
  change any of the values above. Scenario sliders do not change payments.
- **Migration of prepaid reserve meals** (v1 "reserve meals", v2 "prepaid" model): places and guests are
  kept, and a one-time notice shows what the prepaid meals used to cost. One click adds the exact
  difference as an expense ("מנות רזרבה ששולמו מראש"), restoring the previous balance exactly.

## Design reference

`design-preview/index.html` (calculator) and `design-preview/tasks.html` (task planner) are the
approved, self-contained visual prototypes. They are references only and are not imported by the app.

## Personal photo

- `design-preview/images/couple.png` — the original, full-resolution photo. **Never committed**
  (ignored in `.gitignore`).
- `public/images/couple-640.jpg`, `couple-1280.jpg`, `couple-1672.jpg` — optimized copies used by
  the app, **tracked and published** (publication approved). Re-encoded from the original, so they
  carry no EXIF/GPS/XMP metadata. Source formats (PNG/HEIC/TIFF/RAW) in `public/images/` are ignored
  as a safeguard.

If the photos are missing, the app shows a decorative placeholder instead.

## Deployment

`vercel.json` rewrites every path to `index.html` so direct URLs such as `/tasks` work.

`vercel.json` also sets security headers (CSP, `X-Frame-Options`, `nosniff`, referrer and
permissions policies) and long-term caching for the hashed files in `/assets`.
