# Privacy & legal: internal operating documents

These documents are internal working drafts for the site operator. They are not legal advice, and they
do not guarantee compliance with the Protection of Privacy Law, 5741-1981, or its regulations. Have an
Israeli privacy lawyer review them before relying on them.

The public texts live in the app:

| Page | Source file |
|---|---|
| `/privacy` | `src/pages/legal/PrivacyPage.jsx` |
| `/terms` | `src/pages/legal/TermsPage.jsx` |
| Section 11 notice, sign-up form | `src/pages/legal/PrivacyNotice.jsx` |
| Account page: rights and contact section | `src/pages/auth/AccountPage.jsx` |

All shared facts (controller, contact e-mail, effective date, Supabase region) come from
`src/legal/legalInfo.js`. `src/Legal.test.jsx` fails if any of them is missing or is a placeholder.

## Facts and how each was verified (2026-12-08)

| Fact | Value | Source |
|---|---|---|
| Controller | Ran Erez, private individual | Operator |
| Contact e-mail | weddingbudget23@gmail.com | Operator |
| Supabase region | eu-west-1 (Ireland) | Operator; [Supabase regions](https://supabase.com/docs/guides/platform/regions) |
| Supabase API/DB log retention, Free plan | 1 day | [Supabase logs](https://supabase.com/docs/guides/platform/logs) |
| Daily automatic DB backups | Customer-accessible daily backups are Pro and higher; the project is on Free. The DPA says Supabase "takes daily backups of Customer projects by default", so provider-internal backups may exist; their retention is not documented for Free | [Supabase backups](https://supabase.com/docs/guides/platform/backups), [DPA](https://supabase.com/legal/dpa) |
| What Vercel collects | End-user IP address and location derived from it | [Vercel privacy notice](https://vercel.com/legal/privacy-policy) |
| Where Vercel processes data | The US and other jurisdictions | [Vercel privacy notice](https://vercel.com/legal/privacy-policy) |
| Google Fonts requests | Browser requests fonts.googleapis.com (CSS) and fonts.gstatic.com (font files) on every page load | Code: `src/fonts.js`, `src/main.jsx`; `vercel.json` CSP |
| Account deletion | Removes every file in the wedding's photo folder, then `delete_my_account` (cascade: wedding, members, documents incl. `backup_data`, auth user), then this browser's `account:<uid>:*` caches | Code: `src/account/runtime.js`, `src/account/AccountProvider.jsx` |
| Server backup copy | `backup_data`: one previous version, kept on every import into the account and every restore from a backup file | Code: migration, `save_wedding_document` |
| Photos | Re-encoded in the browser without EXIF/GPS. Private bucket. Signed URLs valid 1 hour. The sign-up photo waits in IndexedDB until the first sign-in and is not uploaded after 7 days | Code: `src/account/photo.js`, `runtime.js`, `pendingPhoto.js` |
| E-mail delivery | Supabase Auth sends system e-mail (sign-up confirmation, password reset, e-mail change) through Custom SMTP at `smtp.gmail.com` (Google Gmail). Google receives the recipient's address, the message and the delivery metadata. Separate from Google Fonts | Operator, Supabase Auth SMTP settings (2026-12-08) |
| Copies of system e-mail | A copy of each message (recipient address, content incl. the verification link) is kept in the sending Gmail account's Sent folder. Not removed by account deletion; removed only manually, on request or under the operator's own routine | Operator saw a sign-up verification e-mail in Sent (2026-12-08) |
| Analytics, ads, trackers, cookies | None | Code search; CSP allows only self, Supabase and Google Fonts |

## Still unverified

- **Supabase Auth audit logs.** Supabase may keep sign-in audit records, which can include IP addresses. How long they are kept, and whether they are removed on account deletion, is not verified. The policy only says provider logs may remain "according to their policies".
- **Financial data.** Budgets and payments may count as "פעילותו הפיננסית" (special sensitivity, section 3). This affects security-level and officer questions, not the registration thresholds. Needs legal review.
- **Google Fonts.** Google's own statement on what it logs for the Fonts API could not be retrieved automatically. The policy states only the technical fact that the browser sends requests to Google.

## Operating procedures

Operating procedures are kept outside the public repository, in the git-ignored `private/` folder.
They cover the database definitions and security procedure, handling access, correction and deletion
requests, and security incidents. They are not committed, and the operator keeps a separate backup of them.
