# Security

Report potential vulnerabilities privately to the repository owner. Use GitHub private vulnerability reporting if available. Do not post credentials, real records, invitation codes, screenshots of customer data or reproduction material in a public issue.

Treat the demonstration as local only. Keep the database, Redis and service ports private. Generate separate random secrets on every installation. Store them outside version control. Never publish .env files other than the placeholder example, .local, seed credentials, backups, access logs or raw Codex records.

If exposure is suspected, revoke affected sessions and tokens, rotate the affected database and service credentials in coordination with the owner, review audit records and plan any history cleanup separately. Preserve backups and plan MFA key recovery before replacing encryption keys. Never overwrite a live installation with demo settings.

Require server-side authorization on every read and write, including media. Review organization, branch, principal, resource ownership and permission together. Use audited transactions, test denial paths and remove sensitive values from diagnostics. See [audit boundaries](docs/submission/SECURITY_AUDIT.md).
