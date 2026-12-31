# Hackathon demo

Use only synthetic records. Run build.sh from the repository root on Render Node 26 with pnpm 10.24.0. Start with node infrastructure/demo/run.mjs and check /ready. The Pages gateway supplies the origin key and client IP. Only the proxy binds externally. The six processes share a host and filesystem, so this layout is limited to the demo. Keep the private demo.json in Render secret files. Never upload the Neon owner connection or test logins. Message delivery is simulated.

## Verification before deployment

Neon migrations through 0016 applied. Provisioned two MFA administrators, an inventory user, a customer and the sample garage. Type checking and 23 unit tests passed. Lint returned 120 informational findings. Hosted smoke tests pending.

## Cloudflare startup recovery

The Pages project serves the contents of infrastructure/demo/pages. Keep ORIGIN_KEY and ORIGIN_URL in the Pages environment. Run node infrastructure/demo/test-edge.mjs before publishing. The worker retries a failed document GET once. Persistent gateway errors return a temporary 503 page that checks Render readiness for up to two minutes and reopens the original URL. Writes are never replayed. Chrome verified recovery after simulated 502s on a 390px viewport. Render can still sleep or experience outages.

## Public frontend and availability monitor

For a release, deploy the matching Render app first. Run `node infrastructure/demo/build-pages.mjs` at the repository root, then `node infrastructure/demo/test-edge.mjs` and `node infrastructure/demo/test-offline.mjs <output-directory>`. Deploy only that generated directory with Wrangler Pages to carstudio-360 on the Pages production branch main. Publishing the source folder alone omits the frontend. Rebuild after brand changes or public app updates. No cookies or secrets are used during capture. Generated files belong under ignored .local.

Cloudflare supplies the anonymous home, about, contact, gallery, reviews, showroom and demo documents with fresh security nonces, plus public assets. Logged-in pages, private routes, CMS and review reads and submissions use Render. Offline testing covers the seven guest views and sample vehicle configuration. Live records require the backend.

The default GitHub branch runs demo-availability.yml on a standard public runner every ten minutes. Check the Actions history for failures. The monitor checks the public homepage and the gateway's disabled owner setup flag without credentials. Schedules may run late or pause due to inactivity. Keep the repository public for free standard runner usage or disable the schedule before switching to private.
