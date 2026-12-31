# MonsterTheCarWorld launch guide

**Review only.** Use a new private database after the hackathon. No live infrastructure is configured. Never launch from root compose.yaml, which explicitly selects local mode, or from the earlier RC1 archive.

## Decisions for the owner

Choose the region, budget, hosting and DNS provider, public hostname and two authorized people. Confirm data residency, recovery objectives and backup retention. Each person needs a separate password manager entry and authenticator device. Keep credentials, personal details, private keys and codes out of Git, chat, issue trackers and shell history.

## Provisioning order

1. Use a private network for web, gateway, identity, catalogue, inventory and worker. Use encrypted transport between hosts, including an encrypted mesh for the private HTTP service names. The legacy api process is excluded. Route only TLS web traffic to the public edge. Block public database, Redis, diagnostics and backend ports.
2. Select private PostgreSQL 17 with verified TLS, point-in-time recovery and permission for the migrations to create roles. Verify extension and role compatibility in staging. Use a dedicated migrator, run pnpm migrate against the empty target, then provision unique login credentials for studio_identity, studio_inventory, studio_catalogue and studio_worker with the provider's secure console. Never run pnpm seed, pnpm services, setup-admin, enable-owner or local shell provisioning on production. Grant the one-time provisioner only the required initialization rights. Revoke them after use.
3. Use a separate authenticated Redis instance with TLS, persistence and no eviction. Scope worker permissions to the required BullMQ operations. Keep credentials in the provider's secrets manager. Generate independent 32-byte random hex service keys and MFA_KEY. Protect MFA_KEY in encrypted disaster recovery storage. Changing it without re-encrypting factors locks accounts out.
4. In an isolated provisioning job using Node 26.13.1 and the locked dependencies, inject PROVISION_DB with sslmode=verify-full and MFA_KEY. Run node infrastructure/production/bootstrap.mjs once with a bounded private JSON stream on stdin. Use a secret broker, no command-line values or plaintext files. The fields are organization, showroom, owner and recovery. Each person record contains name, email, password (16–128 characters), secret (independent 20 random bytes encoded as 32 uppercase Base32 characters), and otp (current six-digit TOTP, SHA-1, 30 seconds). Provision each device privately first. A trusted broker must assemble both records without disclosing either person's credentials to the other. No broker has been selected or connected. Discard the payload immediately. The transaction records both enrollments and refuses a nonempty database. Keep the emitted PUBLIC_SHOWROOM_ID in identity configuration. Wait for new codes before signing in.
5. Build reviewed images from infrastructure/docker/Dockerfile with SERVICE set separately. Require NODE_ENV=production and leave STUDIO_MODE unset. Never override the startup command or set STUDIO_MODE=local. The preflight is part of Docker startup, not bare node processes. Use read-only filesystems where possible, non-root containers, memory limits and health checks. Keep source maps, inspectors, tracing of payloads, development documentation and verbose logs disabled.

## Runtime settings

| Service | Private configuration |
|---|---|
| Web | Exact HTTPS WEB_ORIGIN, GATEWAY_URL=http://gateway:3100 at build and runtime |
| Gateway | Same WEB_ORIGIN, IDENTITY_URL=http://identity:3101, CATALOGUE_URL=http://catalogue:3102 and INVENTORY_URL=http://inventory:3103 plus corresponding IDENTITY_KEY, CATALOGUE_KEY and INVENTORY_KEY |
| Identity | WEB_ORIGIN, PUBLIC_SHOWROOM_ID, MFA_KEY, SERVICE_KEY matching IDENTITY_KEY and SERVICE_DB |
| Inventory and catalogue | Individual SERVICE_KEY matching gateway and separate SERVICE_DB |
| Worker | SERVICE_DB and authenticated rediss URL in REDIS_URL |

Every SERVICE_DB uses its own studio_<service> login and sslmode=verify-full. Check provider CA trust and connection capacity against existing role limits. Never mount the migrator URL on application services. Identity startup verifies factors and requires two active managers. Keep an offline recovery procedure before revoking a manager. The recovery administrator is a separate active administrator with normal permissions, not a password or MFA reset endpoint.

## Edge and verification

edge.conf is an Nginx http-context template for direct traffic. Replace studio.example and mount trusted certificate files read-only. Automate renewal and test it. Do not trust arbitrary client forwarding headers. Configure authenticated proxy address restoration if adding a CDN. Limits are shared across workers of one edge only. Configure distributed limits and bot controls at the provider before multi-instance operation. Account for shared internal proxy addresses and test realistic customer concurrency. Disable caching for personalized responses and HTML with CSP nonces. Restrict operator access through a provider identity policy compatible with staff and customer login. Do not block customer API routes indiscriminately.

Before accepting traffic, verify real DNS, certificate chain, HTTPS redirect, TLS headers, denied foreign origins, MFA and both admin sessions through /staff, invoice isolation across two customers, uploads, reviews, staff assignment, quote PDFs, billing and delivery. Publish verified business details and licensed media. Disable placeholder content and optional integrations without live credentials. Arrange independent security and load testing. Alert on failed authentication, error rates, queue age, backup failure and certificate expiry without logging credentials.

## Recovery and rollback

Schedule encrypted managed backups and point-in-time recovery, with separate access controls. Test an isolated restore before go-live and periodically thereafter. Verify schema version, owners, row policies, billing totals, media and decryption with the correct key. Record actual recovery time and data loss. Keep delivery paused on restores. A synthetic drill cannot establish production retention or recovery objectives.

If a device is lost, verify the person's identity out of band. Use the independent administrator for continuity. Revoke affected access and sessions, preserve audit evidence and arrange supervised replacement through an authorized operator. Existing last-owner protections can require database operator assistance. Do not bypass MFA. Replace the lost factor and verify two active administrators before restarting identity. Test supervised recovery with the provider before launch. Roll back to the previous reviewed application only if database and queue formats remain compatible. Otherwise restore to a separate target under explicit approval.
