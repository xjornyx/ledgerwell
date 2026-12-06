# Going live for your company's pilot

**Status:** steps 1–4 are done. The project is `qmjxhubahfephnggaqwt` (US West). Its database tables, access rules and login settings are set up, and every build connects to it through `.env.production`. What's left is step 5 (adding your staff) and the pilot checklist.

To set up another project from scratch, follow every step. All of it is free.

## 1. Create the Supabase project (5 minutes)

1. Go to <https://supabase.com>, sign up, and click **New project**.
2. Name it `ledgerwell`. Click **Generate a password** for the database and save it in a password manager; you won't need it day to day. Choose the **region** closest to your company.
3. Wait until the project is ready.

## 2. Create the database tables (2 minutes)

1. In the project, open **SQL Editor** → **New query**.
2. Open `supabase/migrations/20261206000000_accounts.sql` from this repository on GitHub, copy all of it, paste it in, and click **Run**. It should say *Success*.
3. Do the same with `supabase/migrations/20261206000100_require_mfa.sql`.

## 3. Login settings (3 minutes)

In **Authentication**:

- **Sign In / Providers → Email**: turn on *Confirm email* and *Secure password change*.
- **Sign In / Providers → Password requirements** (or **Policies**): minimum length **10**; require **lowercase, uppercase letters and digits**.
- **Multi-Factor → Authenticator app (TOTP)**: make sure it is **enabled**.
- **URL Configuration**:
  - Site URL: `https://xjornyx.github.io/ledgerwell/`
  - Redirect URLs: add `https://xjornyx.github.io/ledgerwell/`

## 4. Connect the app (2 minutes)

1. In Supabase, open **Project Settings → API** (or **Connect**). Copy the **Project URL**, and the **publishable** key (older projects call it the *anon public* key).
   Do **not** copy the `service_role` / secret key anywhere.
2. Put both in `.env.production` in this repository (`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`), then commit and push. The website, iPhone and Android builds pick them up automatically.

Open <https://xjornyx.github.io/ledgerwell/>. You should now see **Sign in / Create an account**.

## 5. Adding your staff

**Easiest for the pilot (no email setup):** in Supabase go to **Authentication → Users → Add user → Create new user**, enter their email and a temporary password, and tick **Auto Confirm User**. Then, in Ledgerwell, go to **Settings → Team & access** and give them a role. Ask them to change their password (**Settings → Login & security**) and turn on two-step verification.

**Self sign-up and "Forgot password" emails** need an email sender. Supabase's built-in sender only mails members of your Supabase team, a few per hour. To let anyone sign up, set up a free sender under **Project Settings → Authentication → SMTP**:

- **Resend** (free, 3,000 emails/month) needs a domain you own, e.g. `yourcompany.com`, or
- your company's Google Workspace / Microsoft 365 mailbox, using an *app password* created for this purpose. It is stored only in Supabase's settings, never in Ledgerwell.

## 6. Phone and computer apps

- **iPhone / iPad**: open the site in Safari → Share → **Add to Home Screen**.
- **Android**: open the site in Chrome → menu → **Install app**. Or install the test app: Actions tab → **Android build** → latest run → download **ledgerwell-android-test**, unzip it, and open the `.apk` on the phone (allow "install unknown apps" when asked).
- **Windows / Mac**: open the site in Chrome or Edge → the install icon in the address bar → **Install**. It then opens in its own window like a desktop app.

## 7. Pilot checklist

Run through this with your team and note anything odd:

- [ ] Everyone can sign in; wrong passwords are refused.
- [ ] Two-step verification is on for everyone who sees payroll or bank details.
- [ ] Each person has the right role; a view-only person cannot change anything.
- [ ] Create your real invoice and quote templates (**Settings → Invoice & quote templates**) and send a test invoice to yourself.
- [ ] Enter one week of real transactions; check the reports against your current system.
- [ ] Two people open the same business on two devices; a change made on one appears on the other after reloading.
- [ ] Download a backup (**Settings → Data export & backup**) every Friday.
- [ ] Remove a test user and confirm they can no longer see anything.

Supabase's free plan pauses a project after 7 days without any use. Open the app at least once a week during the pilot, or the first visit after a pause takes a minute to wake it up.
