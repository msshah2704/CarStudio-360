# Optional notifications for MonsterTheCarWorld

The approved shared demo exception below covers only assignment Web Push. Use a separate client environment and synthetic recipients until delivery tests pass. The notification worker runs in the existing service. No additional hosted worker, billing plan, or scheduled polling service is required.

## Cost controls

- Leave billing disconnected. Use a dedicated [Resend Free](https://resend.com/docs/knowledge-base/account-quotas-and-limits) account, [Cloudflare Workers Free](https://developers.cloudflare.com/email-service/get-started/send-emails/) and [Firebase Spark](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans). Decline upgrades, trials requiring payment details, paid delivery channels and automatic overages. If a provider requires billing, skip that channel.
- Customer email reserves one slot per attempt in PostgreSQL before contacting Resend. All branches sharing this database use the same 90 per UTC day budget, up to 2,790 per UTC month. Keep a single database per provider account. The limit cannot see other senders, inbound mail, database restores or account plan changes. After restoring a backup, pause delivery until quota usage is reconciled.
- Team email goes only to the explicit Cloudflare verified destination list. Check the list against Cloudflare before activation and whenever staff change. SMS and automatic WhatsApp remain simulated. The manual WhatsApp link opens a draft only. Quotation delivery stays in test mode.
- Provider pricing and infrastructure usage can change. Recheck terms before activation and after plan or domain changes. Disable external sends by removing ALERT_POLICY from the worker and restarting it. Keep notifications and free-alerts enabled on identity for inbox access. Failed or over-budget sends never switch to a paid channel.

## Configuration

Apply migrations 0017 and 0018 in order after reviewing grants and tenant isolation. Keep secrets in the host secret store. Never put service account keys, push tokens or email credentials into browser configuration or logs.

1. Add notifications and free-alerts to SHOWROOM_FEATURES on identity and worker. Add email or push to both only when the corresponding providers are ready. Preserve unrelated flags. No channel is preselected for a user.
2. Set worker ALERT_ORG and ALERT_BRANCH to the approved client UUIDs. Leave DEMO_HOST unset only on the independent client deployment. Set ALERT_POLICY to free-only after review. Legacy queue rows remain simulations.
3. Verify the sender domain before enabling email. Set worker ALERT_FROM. Configure RESEND_API_KEY for customer alerts. Configure CF_EMAIL_ACCOUNT, CF_EMAIL_TOKEN with Email Sending permission and CF_VERIFIED_EMAILS as a comma-separated verified list for team alerts.
4. Use only Firebase Cloud Messaging. Supply FCM_SERVICE_ACCOUNT as JSON in the worker secret store with permission to send messages. Build the web client with public NEXT_PUBLIC_FIREBASE_API_KEY, NEXT_PUBLIC_FIREBASE_APP_ID, NEXT_PUBLIC_FIREBASE_PROJECT_ID, NEXT_PUBLIC_FIREBASE_SENDER_ID and NEXT_PUBLIC_FIREBASE_VAPID_KEY for the same project. Serve /alerts-sw.js as JavaScript over HTTPS. Each staff member can opt in separately on each browser. Sign out on shared devices. Changing domains requires a new permission grant.
5. Test each channel with consenting test accounts. Verify receipt, sign-out, opt-out, stale messages, failed sends and quota exhaustion. Accepted indicates provider acceptance only. The browser must support push and grant permission. Browser and email alerts identify the event without names, passwords, billing amounts or vehicle information. Sign in for details.

## Branch settings

From **Admin → Notification settings**, select **Device alerts for assigned work** and save. Leave the three email switches off for device and website alerts only. The separate email switches cover new accounts (a welcome to the new account), completed tasks (branch administrators), and assignments (the selected staff member). Team email requires Cloudflare verification. Website inbox entries remain available when delivery switches are off.

Staff sign in and open **Notifications → Enable on this device** once per browser. On iPhone and iPad, install the site on the Home Screen first and open it from there. Signing out removes that session's device. Turning off delivery in admin settings cancels pending messages and preserves registered devices for future use. A notification already handed to a provider cannot be recalled. Browser support, network access and device settings affect delivery. If the staff member missed an alert, they can check the website inbox.

## Shared demo verification, 2027-01-01

The shared Render service enables the website inbox with DEMO_HOST set to render. External delivery stays disabled even when testing delivery settings. Migrations 0017 and 0018 are required before starting this release.

Prisma validation, type checking, 33 unit tests, seven build targets, infrastructure, isolation, showroom database and edge checks passed. Lint completed with warnings. The standard browser suite stopped because port 3100 was occupied. Six focused notification and security browser tests passed against the production build on port 3325. These checks do not establish real email or device delivery.

## Shared demo assignment Web Push update

The owner approved real assignment and reassignment alerts for opted-in staff on MonsterTheCarWorld. Both URLs share a globally unique showroom ID. The worker checks that ID, the scoped organization and recipient lookup, the current policy and the registered device. Email, SMS and WhatsApp stay disabled for external delivery. No additional provider account is needed. The Render launcher derives a dedicated stable VAPID key using HKDF with the branch and a fixed context. Rotation of the identity secret requires browser resubscription.

Use Settings to enable device alerts only. On each test staff device, open Notifications and enable the device. Leave the session signed in and close the tab. Assign synthetic work from another account. The demo worker polls every 15 seconds and processes one queued item per poll. Turn off the assignment switch to stop new sends.

Prisma checks, lint with warnings, type checking, 35 tests, seven builds, infrastructure, isolation, disposable database assignment checks and six focused browser checks passed. Standard browser suite blocked by port 3100. The simulated closed-tab receiver passed. Chrome automation timed out registering a real subscription. Verify physical device receipt separately.
