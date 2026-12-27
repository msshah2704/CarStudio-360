# Security and privacy review | Local candidate

**Disposition — conditional.** The repository was already public at audit time. No visibility change, new push or external submission was performed. Do not distribute the candidate until the owner clears assets, contributions and final form details.

## RC2 changes

[Launch review](../LAUNCH_SECURITY.md) records role checks, API limits, admin authentication, browser policy, package upgrades and test limitations. [Production preparation](../../infrastructure/production/README.md) describes the clean database and independent MFA process. The local demo remains separate. Configuration checks cannot verify the eventual host or device enrollment.

## Inspection

A local git rev-list --objects --all enumeration and cat-file pass covered 341 unique text blobs, 13 binary objects and 8 commit messages reachable in local refs at baseline. Checked filenames and text for common private keys, provider tokens, JWT-shaped data, long hex strings, credential-bearing database URLs, quoted password assignments, phone-like sequences, registration formats, email domains and local paths. Also reviewed feature flags, secret generation, permissions, worker behavior, synthetic fixtures and captured screens. No raw credentials or original conversation logs are included.

| Finding | Assessment and action |
|---|---|
| .env.example | Placeholder connection strings only. Generator replaces local passwords and MFA key |
| packages/db/provision.sh and runtime.sql | Password matches refer to runtime variable substitution. Keep shell tracing off |
| Generated Three.js bundle | Numeric sequence match in generated code. No identified customer phone |
| Historical README, M0 and M2.5 | Machine-local paths disclose workstation identifiers. Normalize in release copy. Old Git objects retain paths |
| Git metadata | Author contact metadata remains in public history. Verify intended visibility separately. No history rewrite |
| Private files | Local environments, .env.seed, .local and test databases are outside the archive allowlist. Only .env.example was found tracked as an environment file |
| Secret patterns | No confirmed live key or production credential found by these patterns. This does not certify absence |
| Staff and customer privacy | Synthetic QA accounts and stock screens only. No live database export. Review screenshots again before distribution |
| Ownership | Developer intends commercial use. Employer rights and asset redistribution permission are unconfirmed |

## Asset register

- apps/web/public/generated/wheel.js bundles Three.js. Preserve three-LICENSE.txt and review dependency notices.
- apps/web/public/light-study.webp is generated concept artwork from the design workflow. Retain creation and input provenance privately. Confirm public and commercial permissions.
- apps/web/public/garage.png, hero.png, sheet.png and upgrades.png require source records, rights and model-brand review.
- apps/web/public/spins contains Altroz, Baleno, Creta, Fortuner, Innova Hycross, Scorpio-N, Thar and Venue sheets. M2.5 records generated previews. Validate every source and any input photographs. Replace uncertain assets with owned or licensed alternatives.
- Screenshots reproduce the above visual content. Clearance applies to the PDF as well as the source. No project-wide open-source license has been added. Public visibility does not settle reuse rights.

## Limits and remediation

Pattern review is not a forensic scan. It excludes external forks, unreachable objects, private third-party systems, binary OCR and proof of authorship. No commercial entitlement can be inferred from a file name. No independent dependency or penetration certification. Offer a dedicated secret scanner, dependency review, private reporting channel and commercial launch review before wider exposure. If any real credential is identified, revoke or rotate it promptly, review usage, notify the owner privately and obtain authorization for any history remediation. Keep the primary database, private registration details, logs, MFA material and raw session files out of every public artifact.
