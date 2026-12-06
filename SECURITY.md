# Ledgerwell security

This file describes how Ledgerwell protects company data, how that is tested, and what still has to happen before it is sold to other companies.

To report a security problem, open a private security advisory in this repository (Security tab → Report a vulnerability). Please do not open a public issue.

## What is protected, and how

| Risk | Protection | Tested by |
|---|---|---|
| Another company reads or changes your books | Every table has row-level security in the database. A user only sees businesses they are a member of, and only the database's own functions can write. | `security/db.security.test.ts` (company isolation) |
| A team member does more than their role allows | Roles (owner, admin, editor, view-only) are checked again inside every database function. Nobody can raise their own role, and a business always keeps at least one owner. | roles tests |
| A stolen password | Passwords need at least 10 characters with upper case, lower case and a number. Two-step verification (authenticator app) can be switched on, and the **database** refuses password-only sessions for those users, so it can't be bypassed by calling the API directly. | two-step tests (unit and browser) |
| Passwords leaking | Ledgerwell never sees or stores passwords. Supabase Auth stores only bcrypt hashes. Ledgerwell never asks for anyone's email password. | – |
| Fake accounts or account probing | Email must be confirmed before first sign-in. Wrong password and unknown email give the same message, and so does "forgot password". Supabase rate-limits sign-in attempts. | login tests |
| Forged or expired login tokens | Tokens are signed by Supabase and expire after 1 hour. Forged and expired tokens are rejected. "Sign out everywhere" revokes refresh tokens. | token tests |
| Two people overwriting each other | Every save carries the version it was based on; a stale save is refused and the user is asked to reload. | version-conflict test |
| Who changed what | Every save and every access change is recorded in an audit log that users can read (owners and admins) but never edit or delete. | audit tests |
| Malicious text (cross-site scripting) | React escapes all text. Links typed by users (payment links, attachments) go through `safeUrl`, which only allows web, email, phone, image and PDF links, never `javascript:`. Colors from saved data must be `#rrggbb`. A Content Security Policy only allows the app's own scripts and connections to the configured Supabase project. | `src/lib/__tests__/security.test.ts`, browser test with a `<img onerror>` customer name |
| SQL injection | The app never builds SQL. All database access goes through parameterised API calls and functions with a fixed `search_path`. | hostile input tests |
| Oversized data (denial of service) | One business's books are capped at 40 MB, and an account at 25 businesses. | size test |
| Company data left on a shared computer | While signed in, books are kept only in memory, not in the browser's storage. Signing out reloads the page and clears them. | browser test |
| Card details | Ledgerwell does not take card numbers. Customers pay on your payment provider's page (Stripe, PayPal…), so card data never reaches our servers. | – |
| Vulnerable libraries or leaked keys | Every push runs `npm audit`, GitHub CodeQL code scanning and gitleaks secret scanning; they also re-run weekly. | `.github/workflows/security.yml` |

The Supabase "anon"/publishable key in the app is public by design. It only identifies the project; the row-level security above is what protects the data. The **service role key** must never be put in the app, in GitHub variables or in this repository.

## Running the tests

```bash
npm test                 # unit tests (no server needed)
npm run db:start         # local Supabase in Docker
npm run test:security    # attack tests against it
```

## Known limits (fine for an internal pilot, to fix before selling)

1. **Whole-book saves.** Each business is saved as one record. If two people edit the same business at the same moment, the second one is asked to reload; nothing is merged. Fine for a small team; per-record saving is needed for larger companies.
2. **Files inside the books.** Logos, receipts and attachments are stored inside that record, which makes saves slower as files pile up. They should move to Supabase Storage (with the same access rules) before selling.
3. **No offline editing while signed in.** If the connection drops, changes are retried for a few minutes. On-device-only mode, without an account, still works offline.
4. **Backups.** The Supabase free plan has no automatic backups. During the pilot, download a backup each week (Settings → Data export & backup). The Pro plan adds daily backups.
5. **Clickjacking header.** GitHub Pages cannot send the `X-Frame-Options` header. Hosting on Cloudflare Pages or Netlify (both free) applies `public/_headers`.
6. **Sign-out timing.** After "Sign out everywhere", an already-issued access token keeps working until it expires, at most 1 hour.

## Before selling to other companies

- An independent penetration test of the live system.
- A privacy policy and terms of service; Supabase's data processing agreement (DPA); choose the Supabase region your clients' laws require.
- The Supabase Pro plan (backups, no pausing) and a custom email domain for login emails.
- Fix known limits 1–2 above.
