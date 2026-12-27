# Feature audit | RC2

“Fully implemented and tested” covers the named demonstration path. It does not claim full production coverage. “Partial tests” means implemented but partially tested. No percentage of commercial readiness is inferred.

| Feature | Status | Evidence and limits |
|---|---|---|
| Guest vehicle selection, quantity and reset | Fully implemented and tested | tests/portal.spec.ts checks prices and fit restrictions |
| WebGL wheel, swatches, motion fallback | Fully implemented and tested | light-browser.mjs tests interaction and module failure. No GPU benchmarks |
| 360 preview and split comparison | Fully implemented and tested | spin-browser.mjs across eight examples and two roles, light-browser.mjs for popup state |
| Login, MFA, CSRF, invitations, revocation | Partial tests | access.spec.ts and isolation.mjs cover specific denials, not a security certification |
| About, Gallery, Contact and Reviews | Partial tests | customer-pages.mjs, mocked map and public content |
| Account, vehicle and customer directory | Partial tests | customer-pages, showroom-browser and scoped API tests |
| Billing, invoices and payments | Partial tests | invoice-browser, isolation, concurrent overpayment guard. No fiscal certification |
| Completed job review ownership and moderation | Fully implemented and tested | reviews-db.mjs and reviews-browser.mjs. Upload security needs independent assessment |
| Inventory and stock approvals | Partial tests | catalogue.test.ts, infra, isolation, portal tests |
| Admin, staff access and employee records | Partial tests | role restrictions and browser scenarios, synthetic records |
| Jobs, lead, assignees and individual tasks | Partial tests | 0015 and 0016, showroom DB and browser fixtures |
| CMS and branding | Partial tests | SiteEditor, branding.tsx, invoice-browser and home-browser |
| Referrals and commissions | Partial tests | showroom-db.ts, operations.test.ts. Registers payments without settling funds |
| In-app notifications, optional events | Partial tests | alerts.ts and inbox fixtures. Failed optional inserts can lose notices |
| Quotation PDF, sharing and consent | Partial tests | showroom.tsx, document-pdf.ts, showroom-db.ts |
| Customer customization notifications | Partially implemented | Opt-in quotation sharing, no verified production delivery on every configuration change |
| Worker queue, service degradation | Partial tests | infra and isolation. Shared database remains a common failure point |
| External delivery | Partially implemented | Simulation and manual WhatsApp drafts. Optional Mailpit not verified |
| Full statutory accounting, HR and payroll | Planned | M0 scope includes financial and HR ambitions. Roles and basic fields exist |
| Precision 3D meshes for every variant | Not implemented | No representation of the sample wheel as a sold product |
| Browser and gateway security | Partial tests | security.spec.ts covers CSP, origin, session and malformed body checks |
| Two-admin initialization and recovery | Partial tests | clean-launch.mjs verifies initial sign-ins and replay denial. Live recovery procedure outstanding |
| Container preflight and TLS edge | Partial tests | Local configuration tests and Nginx syntax only |
| PostgreSQL restore | Partial tests | Isolated local archive drill. Managed backup scheduling pending |
| Public release and submission | Blocked | Owner approval and verified release URL required |
