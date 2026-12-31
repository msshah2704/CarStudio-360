# MonsterTheCarWorld responsive review

Local branch `feat/global-ui-ux-redesign`. The review covers the working tree, including previous local homepage and branding work. No deployment was made.

## Changes and findings

- Shared spacing, fluid type, title treatments, touch sizing and reduced-motion styles now cover public and internal pages.
- The public header, homepage content grids, footer, FAQ, account entry, registration and vehicle controls adapt to narrower screens. The estimate no longer covers controls on mobile.
- About, Contact, Gallery and Reviews have contextual next steps. Contact has labelled actions and the gallery has zoom affordances. Cross-links now wait for page readiness. In the local Chrome run, the initial layout-shift sum fell from 0.223 to 0.018 on About and from 0.267 to 0.018 on Gallery. These are lab observations during navigation, not field performance data.
- Portal navigation collapses on narrow screens. Escape returns focus to the toggle from a menu link. Dashboard headings, metrics, forms, inventory tools and unavailable states share consistent layout rules. Narrow amounts no longer split across lines.
- Staff directory defaults to six columns with all fields available from All columns. Compact staff and customer rows become two- or three-column cards below 801px of available content width. Full tables scroll inside their own region. Filters, sorting and exports remain available.

## Verification

Chrome measured 38 route or section states at 12 viewport sizes each across several local runs. Widths were 320, 375, 390, 480, 667, 768, 844, 1024, 1280, 1440, 1920 and 2560 CSS pixels. Landscape cases included 667×375 and 844×390. The latest measurement per state found no document width overflow or horizontal scroll-width mismatch above 3px in buttons, h1, h2 or summary elements. The decorative front car extends beyond the viewport inside its clipped scene. Screenshots were sampled visually. Measurements alone cannot certify all content, text lengths or interaction states.

- Public and entry states covered Home, About, Contact, Gallery, Reviews, Showroom, selected vehicle, customer login and registration, Admin, Staff, staff access and guest catalogue.
- Admin covered overview, configurator, customers, jobs, tasks, quotes, inbox, billing, reviews, referrals, products, vehicles, employees, staff creation, access, website, branding, settings and password.
- Staff covered configurator, customers, reviews, tasks, inbox and quotes. Separate customer fixtures exercised invoices, feedback, quotation preferences and registered vehicles.
- Chrome and Playwright WebKit exercised populated dashboard fixtures at 14 widths from 320 to 2560, plus the customer flow at 320, 390, 820 and 1440. See tests/showroom-browser.mjs and tests/customer-pages.mjs.
- Production build passed all seven tasks. TypeScript, 23 unit tests, infrastructure and isolation checks passed. Lint exited successfully with 17 warnings and 119 informational findings. All 14 Playwright tests passed on a disposable copy after correcting the test origin and menu readiness. The final tablet-only CSS tweak was rebuilt and retested separately.
- The initial alternate-port harness hit the local admin route guard. Heavy concurrent tests also triggered HTTP 429. A separate run on localhost resolved these cases without changing authorization or rate limits. A touch-emulated 390px smoke check returned HTTP 200 for Home, Demo, Contact and Showroom. Anonymous session probes returned 401 as expected. Some earlier captures logged generic resource errors. The external map was still loading in the Contact preview.

## Open verification

Native SafariDriver continued to report disabled automation or timed out. Playwright Firefox failed profile initialization, and an isolated build timed out during graphics startup. Edge and physical devices were unavailable. WebKit results do not verify native Safari. Full manual accessibility, every modal, every combination of permissions and data, and live provider interactions remain unverified. The audit remains open for these checks. Private role screenshots stay outside Git.

## Homepage motion follow-up

Chrome and WebKit captures at 390, 768 and 1440px covered the ignition reveal, profile, rear view, reverse scrolling and reduced motion. Desktop sampling included the intermediate front and profile handoff. The first pass showed a visible rectangular video matte and two overlapping car angles. The revised composition uses screen blending, feathered edges, matched head-on frames and timed opacity transitions. The source clips have different lighting and framing, so the handoff remains a short dissolve. Homepage navigation, type checking, 23 unit tests and the production build passed. Lint completed with 17 warnings. Infrastructure and isolation were not rerun for this homepage-only follow-up.

## Homepage sound

The homepage attempts one 2.6-second generated V8 cue per visible document load. There is no playback button or delayed click handler. In the embedded browser, a reload produced NotAllowedError and silent system output. Audible autoplay requires browser permission. Type checking and 23 tests passed. Native mobile, Safari, infrastructure and full end-to-end checks were not rerun for this change.

## Homepage colour controls

Removed the three hero swatches and retained the silver finish. Chrome screenshots and tests/light-browser.mjs passed at 320, 390, 820 and 1440px. Type checking passed. Full release suite skipped for this local UI edit.

## Demo release verification

After removal of the swatches, type checking, 23 unit tests, build, infrastructure, isolation and all 14 Playwright tests passed. The browser suite used a disposable local database copy and a local proxy for the expected test origin. Lint completed with 17 warnings and 119 informational findings. The existing hosted demo returned HTTP 502 before this release. No migration is required.

## Public delivery verification

Cloudflare scheduled Worker deployment was denied, so the monitor uses GitHub Actions on the public default branch. The first manual run passed. Offline Chromium testing initially missed a case-sensitive title and then identified a missing vehicle image. After correcting the assertion and including eight imported vehicle images, all seven anonymous views, navigation, mobile width and the guest wheel estimate passed with Render disconnected. Proxy tests covered per-response nonces, session isolation, media ranges, startup recovery and no write retries. No database or Render application changes.

The first live edge release served all seven guest documents, delivered 27 public assets in the navigation check, and passed the guest estimate and jury customer, staff and admin tests. Direct media probes found Pages returning a whole 1.6 MB video for a two-byte request. Added single-range support for the three hero media files and retested the offline browser and range cases. The GitHub workflow was active and its manual run succeeded.
