# Wedding Budget Calculator · מתחתנים בראש שקט

A Hebrew-first (RTL) wedding planning web app for couples in Israel:

- **Budget calculator** (`/`) — guests and attendance, meal price with a guaranteed minimum,
  optional **reserves** (pay only for reserve guests who come), gifts with optional **family gifts**,
  editable expenses with undo, a live summary (profit/loss, break-even gift and meal price),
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
    calculator/ calculator UI (EventDetailsForm, ExpensesList, BudgetSummary, WhatIfPanel…)
    tasks/      task planner UI (TaskComposer, TaskList, TaskItem, TaskProgress, TasksHeader)
  pages/        CalculatorPage, TasksPage, NotFoundPage
  styles/       tokens.css, base.css, components.css
```

Storage keys: `wedding-budget:v3` (calculator) and `wedding-budget:tasks:v1` (tasks).
Stored data is versioned and sanitized on load; corrupted data falls back to defaults.
Calculator data saved by earlier versions (`wedding-budget:v2`, then `wedding-budget:v1`) is
migrated once on load. Older keys are never written or deleted, so a rollback still finds them.

## Accounts and sync (optional)

- **Guest mode** is the default and needs no backend: same keys, same migrations as before. Supabase code
  (`src/account/runtime.js`) is loaded with `import()` only for a stored session or an account page.
- **Auth:** e-mail + password (Supabase Auth, PKCE), verified e-mail required, password reset by e-mail.
  One shared login per couple; `wedding_members` is ready for separate partner logins later.
- **Data:** `weddings` (names, photo path), `wedding_members`, `wedding_documents` — the budget and the
  task list as JSONB documents in exactly the browser format, so the existing sanitizers/migrations apply.
  Schema: `supabase/migrations/`.
- **Sync** (`src/data/syncEngine.js`): edits apply locally at once and are cached per user
  (`wedding-budget:account:<user>:<doc>`), surviving reloads; saves are debounced (1.5s, max 5s) and
  conditional on the document revision (`save_wedding_document` RPC, atomic; the server owns revisions).
  A rejected save → fetch and three-way merge (`src/data/merge.js`): non-overlapping changes combine;
  the same field changed on two devices, or delete vs edit, pauses saving and asks the couple
  (conflict dialog) — never a silent winner. Network errors retry with backoff. No realtime: other
  devices' changes are picked up on focus / tab return (revision check only).
- **Signing out** saves first; if that fails, unsaved changes stay cached on the device (or can be
  downloaded) and are saved at the next sign-in. Guest data is never written while signed in.
- **Guest → account import** is opt-in, never overwrites account data by default, keeps a server
  backup on "replace", and is verified by reading back. The browser copy stays as a recovery copy.
- **Backup & restore** (footer, guests and couples): JSON with only the budget and tasks (no e-mail,
  ids or tokens); imported files are size-limited, sanitized, previewed, and a restore point is kept.
- **Photos:** chosen at sign-up (kept in IndexedDB until the first verified sign-in) or in account
  settings; resized to ≤1600px and re-encoded in the browser (no EXIF/GPS); private bucket
  `couple-photos` (2MB, webp/jpeg), per-wedding folder policies, shown via short-lived signed URLs.

### Security

The repository is public, so nothing relies on hidden code. Only the project URL and the
**publishable** key are in the client (both public by design); every table has Row Level Security,
clients cannot insert or delete rows, can update only specific columns of their own wedding, and
cannot forge revisions. Never put a secret key (`sb_secret_…`, `service_role`, DB password) in a
`VITE_*` variable, Vercel or the repository — `npm run check:secrets` checks the bundle and tracked files.
The CSP in `vercel.json` allows `https://*.supabase.co` for API calls and photos (tighten to the exact
project URL once it exists).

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
