# Development timeline

Git author dates in the recorded local offset. Commit descriptions are summarized. Outcomes describe available evidence, not a CI run on each SHA. The human and Codex columns summarize collaboration, not line authorship.

| Date in 2026 | Commit | Work | Mrunal | Codex | Evidence |
|---|---|---|---|---|---|
| Dec 18 | 9fdc2fd | Initial repository | Product scope | Architecture discussion | M0 proposal and root commit |
| Dec 18 | 19d4510 | M1 foundation | Approved scope | Identity and setup | M1 verification notes |
| Dec 19 | 49d0896 | M2 catalogue | Fitment needs | Catalogue and opening stock | M2 checks |
| Dec 19 | 7c3a176 | M2.5 isolation | Architecture approval | Failure boundaries and rollback | Isolation suite |
| Dec 19 | 0694719 | Vehicle and admin modules | Iterative review | Multi-file implementation | M2.5 portal notes |
| Dec 21 | c560cb5 | Branding, previews, staff and billing | UI and workflow feedback | Feature build and QA | Browser and invoice scripts |
| Dec 23 | e3247cc | Integrated state, “final update” | Requested integration | Integration assistance | Default branch snapshot. No per-commit CI record |
| Dec 27 | a6432b0 | Feedback workflows and customer redesign | Showroom visit, design approval, push instruction | Implementation, debugging, QA and Git | M2.6 and TEST_REPORT.md |

M0, M1 and M2 are approved per AGENTS.md. M2.5 architecture was approved. The M2.6 label denotes local follow-up documentation, without inferring formal acceptance. The visit date was not recorded here. No backdating or history edits.

## Counting rules

At the audited baseline, git rev-list --all --count and git rev-list --count HEAD both yielded 8. git ls-files counted 210 tracked files. Under apps, packages, tests and infrastructure, 150 paths ending in .ts, .tsx, .css, .mjs, .js, .sql, .prisma or .sh outside generated directories yielded 28,940 newline characters with wc -l. Includes comments, tests and blank lines. 24 files under tests are not 24 test cases. Database migration directories numbered 0001–0016. Local candidate additions are excluded.

GitHub reported a public repository created at 06:51:05 UTC on December 18. The first commit is recorded at 12:21:07 IST. The primary session segment begins at 06:08:46 UTC on the same date. These establish dates for the observed work only. The official challenge window must be confirmed.

[Baseline](https://github.com/msshah2704/CarStudio-360/commit/a6432b03ec042e059680322c5d1d90847380d5ba) · [Repository](https://github.com/msshah2704/CarStudio-360)

## Local RC2 follow-up

After a6432b0, Mrunal requested security hardening and selected a clean production database with an independent recovery administrator. Codex updated gateway and browser controls, dependencies, launch checks, MFA provisioning and verification. The local suite passed 13 browser and 23 unit tests. See TEST_REPORT.md. This work has no new commit, deployment or hosted CI result.
