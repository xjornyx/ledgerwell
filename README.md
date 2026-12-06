# Ledgerwell

Small-business accounting that runs on your PC and your phone: invoicing, estimates, bills, receipts, bookkeeping, payroll and financial reports.
It is an original app with its own name and design. It covers the same everyday jobs as popular small-business accounting tools.

By default, all data is stored **on the device** (in the browser's IndexedDB storage) and nothing is sent to a server.
Use **Settings → Data export & backup** to download a backup file and to move your books between devices.


## Accounts, teams and security

Ledgerwell can run with **accounts in the cloud** (free Supabase project): logins with email verification, password reset, two-step verification, teams with roles, and an audit log. Each company's data is isolated in the database. See **[GO-LIVE.md](GO-LIVE.md)** to switch it on and **[SECURITY.md](SECURITY.md)** for how it is protected and tested.

Without that setup, everything stays on each device, as before.

## Features

| Area | What you can do |
|---|---|
| Dashboard | Cash-flow and profit-and-loss charts, money owed to you and by you, account balances, expense breakdown, net income compared with last year, a to-do list |
| Sales & Payments | Estimates (convert to invoice); invoices (draft → approve → send → record payments, reminders, void, duplicate, print/PDF, CSV export); recurring invoices that are created automatically; customer statements; customers; products & services |
| Purchases | Bills with partial payments; receipts (phone camera capture, post to books); vendors; products |
| Accounting | Transactions (income, expense, transfers, sales tax included in the amount, bulk categorize/review); bank CSV import with duplicate detection and category guessing; journal entries; reconciliation; chart of accounts with opening balances |
| Payroll | Employees (hourly or salaried), payroll runs with withholding, deductions and employer taxes, pay stubs, payroll history |
| Reports | Profit & Loss, Balance Sheet, Cash Flow, Sales Tax, Income by Customer, Aged Receivables, Purchases by Vendor, Aged Payables, Account Balances, Trial Balance, Account Transactions (General Ledger). Every report exports to CSV and prints to PDF |
| Settings | Business profile, sales taxes, invoice look (logo, color, template), currency, fiscal year, numbering, several businesses, backup/restore |

The books use double-entry accounting. Every invoice, payment, bill, transaction, journal entry and payroll run posts balanced debits and credits.
Automated tests check that these always balance (`npm test`).

> Payroll uses simple flat percentages that you set for each employee. It does **not** calculate government tax tables or file taxes.
> Bank connections are made by importing a CSV statement exported from your bank.

## Run it on your PC

Requires [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints (usually http://localhost:5173). The first time it opens, a demo business with sample data is created.
To start your real books, go to **Settings → Businesses → Create business**.

To build an optimized version and serve it:

```bash
npm run build
```

```bash
npm run preview
```

## Use it on your phone

**Option A – quick test over Wi-Fi.** With the PC and phone on the same network, run:

```bash
npm run phone
```

Then open the `Network:` address it prints (for example `http://192.168.1.20:5173`) in the phone's browser.
Data on the phone is stored separately from the PC. Use backup/restore to copy it between them.

**Option B – install it like an app (PWA).** Host the `dist/` folder on any HTTPS static host, for example Netlify, Vercel, Cloudflare Pages or GitHub Pages.
Open it on the phone, then choose **Add to Home Screen** (iPhone, from Safari's Share menu) or **Install app** (Android Chrome). It works offline.

**Option C – real Android / iOS app (Capacitor).** Android needs Android Studio. iOS needs a Mac with Xcode.

```bash
npm run android:init
```

```bash
npm run android:open
```

That opens the project in Android Studio, where you can run it on a device or build an APK. For iPhone and iPad, see **[IOS.md](IOS.md)**: install from Safari (no Mac needed), or open the ready-made `ios/` Xcode project with `npm run ios:open`.

## Development

- `npm test` – runs the accounting tests
- Code: `src/lib` (data model, storage, ledger and reports), `src/pages` (screens), `src/components` (shared UI)
