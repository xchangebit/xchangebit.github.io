# Maintenance, ownership and review policy

## Owners

| Role | Owner | Responsibility |
|---|---|---|
| Regulatory | **Unassigned (blocker)** | Substantive review; moving claims from pending to verified; human approval |
| Engineering | **Unassigned (blocker)** | Code, CI, dataset tooling |
| Commercial | **Unassigned (blocker)** | `data/products/yoti.json` classifications and approval |
| Release | **Unassigned (blocker)** | Merge and deploy approval; production smoke test |

## Review cadence

| Cadence | Scope |
|---|---|
| Weekly | Active litigation and upcoming commencement dates; review the source-monitor workflow output |
| Fortnightly | Proposals (for example PL-DRUK-2697, EU-KIDS-ACT, DK-U15-PROPOSAL, GB-U16-SOCIAL) |
| Monthly | Established laws and product mappings |
| Quarterly | `not_assessed` jurisdictions and `docs/outstanding-research.md` |
| Event-triggered | New judgment, enactment, repeal, regulator guidance, or a source failure |

Candidate rechecks, each to be verified before it is scheduled:
- Poland, after the December 2026 Sejm sitting
- New York, 2027-01-25
- Brazil, 2027-03-18
- Utah litigation, 2027-03-19
- Indonesia, 2027-03-27
- UK, 2027-05-26

## Editing data

1. Edit `data/regulations/<jurisdiction-id>.json`, `data/jurisdictions.json` or `data/source-register.json`.
2. Run `npm run build:data` to regenerate `data/generated/`, then `npm run validate`.
3. Run `npm test`. Optionally run `npm run test:e2e`.
4. Add a `CHANGELOG.md` entry naming the source IDs and the affected provisions.

## Evidence workflow

- Every material statement is a claim with `source_ids`, a precise `locator` and an `evidence_state`: `pending`, `verified`, `disputed` or `stale`.
- `verified` requires a substantive review of the operative text and a recorded `human_approval` with a real date. The validator enforces this.
- Use non-identifying references in approval fields, including `approver` and `approved_by`; volunteer identities and approval records remain offline.
- Never fabricate review timestamps.
- Unknown values stay `null`. Unknown is not "none".
- Do not infer that a whole law is enjoined from a limited order. Use provision-level litigation scope.

## Source health

- Run `node scripts/check-sources.js` with `--ids=`, `--changed[=REF]`, `--update-register` or `--fail-on-persistent`.
- `--deadline-ms=N` bounds the entire scan, including replacement checks. If it expires, the checker writes a partial report with `incomplete: true` and unchecked source IDs, then exits unsuccessfully. CI uses a ten-minute deadline to leave time for report upload.
- 404, 410 and soft 404 responses need a registered replacement, recorded via `replaced_by`. Replacement chains must be acyclic and end at a working external source; the checker checks that source even if it was not otherwise selected.
- 403, 429, 5xx responses and timeouts are retried a bounded number of times, then sent to manual review.
- Soft 404s are flagged.
- A 200 response alone does not establish the content.
- A source retrieval failure is not a repeal. Nothing is auto-deleted.
- Record persistent failures as a comment on issue #1.

## Release and rollback

See `docs/remediation-plan.md`. In short: roll back by reverting the merge, or redeploy a known-good commit (baseline `c16e37f`). Never rewrite history.
