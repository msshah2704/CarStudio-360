# Decision | Hold for review

RC2 includes a 27-page Evidence Pack and the post-RC1 security work. Pages 17–20 cover verification and launch limits. Hosted review, rights and release gates remain open. Against the supplied brief. The original final form and definitive eligibility dates remain unavailable. Effort estimates are planning allowances excluding third-party response times.

| Requirement | Status | Evidence | Gap and next action | Priority | Estimate | Blocker |
|---|---|---|---|---|---|---|
| New project within window | Unverified | Dec 18 start in DEVELOPMENT_TIMELINE | Obtain official window and deadline | Critical | 15 min | Yes |
| Identity and attendance | Partial | Private form notes | Confirm account and attendance date | Critical | 10 min | Yes |
| Public source, history, tests and AGENTS | Baseline public | 3 branches, 8 commits | Publish reviewed candidate and check anonymous checkout | Critical | 30 min | Yes for RC |
| Rights and confidentiality | Open | SECURITY_AUDIT | Confirm no employer material, clear or replace assets and inspect captures | Critical | 1–4 h plus replacements | Yes |
| Eight stages and Codex PDF | Local | Evidence Pack and index | Owner review and confirm upload rules | High | 20 min | Review |
| Runnable release or live link | Local only | RELEASE_GUIDE and TEST_REPORT | After approval publish and verify downloadable RC | Critical | 30 min | Yes |
| CI and PR review | Workflow present, no run found | .github/workflows | Consider PR and CI after approval | High | 1 h | No |
| Dependency and license checks | Partial | SECURITY.md | Review licensing and monitor future advisories | Medium | 1–2 h | No additional gate |
| Scheduled jobs and demo video | No submission evidence | Local automation only | Optional walkthrough | Optional | 1 h | No |

The default main snapshot e3247cc trails codex/showroom-feedback a6432b0 by one commit. No observed PRs, published releases or Actions runs at audit. Do not use the main URL as proof of RC availability. Production delivery, accounting and wider device testing are separate roadmap work.
