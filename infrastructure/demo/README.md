# Hackathon demo

Use only synthetic records. Run build.sh from the repository root on Render Node 26 with pnpm 10.24.0. Start with node infrastructure/demo/run.mjs and check /ready. The Pages gateway supplies the origin key and client IP. Only the proxy binds externally. The six processes share a host and filesystem, so this layout is limited to the demo. Keep the private demo.json in Render secret files. Never upload the Neon owner connection or test logins. Message delivery is simulated.

## Verification before deployment

Neon migrations through 0016 applied. Provisioned two MFA administrators, an inventory user, a customer and the sample garage. Type checking and 23 unit tests passed. Lint returned 120 informational findings. Hosted smoke tests pending.

## Cloudflare startup recovery

The Pages project serves the contents of infrastructure/demo/pages. Keep ORIGIN_KEY and ORIGIN_URL in the Pages environment. Run node infrastructure/demo/test-edge.mjs before publishing. The worker retries a failed document GET once. Persistent gateway errors return a temporary 503 page that checks Render readiness for up to two minutes and reopens the original URL. Writes are never replayed. Chrome verified recovery after simulated 502s on a 390px viewport. Render can still sleep or experience outages.
