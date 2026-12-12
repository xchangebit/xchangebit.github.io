# Changelog

## Unreleased (PR #2, issue #1)

- Migrated hardcoded `regulationData` to a modular JSON dataset (`data/`), with schemas, a validator, a generated aggregate and a source register (S001–S077). All claims are `pending` or `disputed`; none is verified.
- Added an unverified claim for national Digital Services Coordinators under the DSA (S077, Articles 49 and 56).
- W0 containment:
  - Removed 41 unsupported boilerplate claims, including the 16 duplicated "$5,000 per day" strings and the blocking-order text.
  - Removed the IAL2 claims for AZ and AL.
  - Corrected the statuses for AZ (HB 2112) and OK (SB 1959).
  - Fixed the "Tennesse", "Antartica" and "MitID" spellings.
- Applied candidate corrections C01–C22 and added the US states U01–U08. See `docs/remediation-plan.md` for source IDs and affected provisions.
- North Carolina:
  - Kept `US-NC-PAVE`, North Carolina's Pornography Age Verification Enforcement Act (PAVE Act), codified at N.C. Gen. Stat. §§ 66-500 to 66-501 (Article 51 of Chapter 66) and effective 2024-01-01. Its source is S041. Evidence is pending.
  - A short-lived removal during review was reverted at the owner's direction.
  - Corrected the record to the age-verification duty for commercial entities making material harmful to minors available online. Added scope, the 33.3% threshold, minimum age 18, methods, the no-retention duty, exemptions, private remedies and the HB 8 / S.L. 2023-74 origin. Distinguished Article 52.
- Claims marked `independent_research` are now labelled "agent research draft (not retrieved)" instead of "issue #1 candidate".
- Added the regimes I01–I06: EU DSA Article 28 and related instruments, Malaysia, the UK, Italy, Ireland, and Texas SB2420.
- Restored Georgia (country, `GE`) as distinct from US-GA. Added the `?jurisdiction=` parameter. Legacy `?select=`, `?zoom=NA` and `?zoom=EU` still work.
- New single front end:
  - Per-law details, sector-aware map, filters and table.
  - Accessibility improvements and local geography files.
  - Separate commercial (Yoti) panel, with every item pending.
  - `age-regulations.html` now redirects to `index.html`.
- Added the tests (unit, integration and Playwright e2e with axe), the CI workflows (`validate.yml`, `source-monitor.yml`) and the documentation.
