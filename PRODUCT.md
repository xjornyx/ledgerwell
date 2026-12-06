# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

Owners of small businesses who do their own books, and the bookkeepers, staff and accountants they invite. They use it at a desk on a computer and on the move on a phone. The first real user is the founder's own company, which pilots Ledgerwell before it is sold to other businesses.

## Product Purpose

Ledgerwell is accounting for small businesses: invoices and quotes, double-entry bookkeeping, banking and reconciliation, payroll, and reports, in one place. It exists so a small business can get paid and keep correct books without an accountant doing the daily work. Success means an owner sends invoices in their own design, gets paid, and hands their accountant reports that balance.

## Positioning

Clients design their own invoice and quote templates (layout, logo, colours, wording, what shows) instead of choosing from fixed designs. Every sale, bill and payment posts as a real double-entry transaction, so a paid invoice is already in the books. Each company's records are sealed off inside the database, and that isolation is attack-tested.

## Operating Context

- Accounts: email and password sign-up with email confirmation, optional two-step codes from an authenticator app, sign out everywhere.
- A person can belong to several businesses, as owner, admin, editor or view-only; changes are recorded in an activity log.
- Work flows from quote to invoice (with deposits and scheduled reminders) to payment, bank import and reconciliation, then reports: profit and loss, balance sheet, cash flow, sales tax, aged receivables and payables, trial balance, 1099 contractor totals.
- Used in the browser, installed as an app on Windows and Mac, and as iPhone and Android apps.

## Capabilities and Constraints

- Stack: React 19, TypeScript and Vite, hash routing, a progressive web app; Capacitor wraps the same UI for iOS and Android.
- Backend: Supabase (Postgres with row-level security forced on every table; writes only through checked database functions). Hosted on GitHub Pages.
- A Content Security Policy allows only the site itself and Supabase: no third-party scripts, fonts or images. Fonts must be self-hosted.
- All user-supplied links pass `safeUrl()`; template colours pass `safeColor()`.
- Not built yet: card payments (Stripe Connect planned), sending email from the app (Resend planned), file storage outside the books record. No offline editing while signed in.

## Brand Commitments

- Name: Ledgerwell.
- Must stay original: never copy the branding, look or wording of Wave or any other accounting product.
- Voice: plain and direct, for business owners rather than accountants; names things the way the owner would.

## Evidence on Hand

- No customers, testimonials, reviews, logos, usage numbers or press yet. Do not invent any.
- No product photographs. The product itself (the live UI) is the only real visual.
- Pricing is not set beyond "free to start, no card needed".
- Security claims must match SECURITY.md and the attack tests in `security/`.

## Product Principles

- Correct books first: nothing that looks convenient may leave entries unbalanced.
- Private by default: only invited people see a company's data; every claim about security must be true and tested.
- The owner's own brand on their documents, not Ledgerwell's.
- The same product on computer and phone; nothing important is desktop-only.

## Accessibility & Inclusion

- Usable by keyboard with visible focus; every control has a name; form labels are visible.
- Respect reduced-motion settings.
- Touch targets at least 44px; inputs at 16px on phones so iOS does not zoom.
