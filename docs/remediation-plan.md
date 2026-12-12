# Age regulations map – remediation record (issue #1)

Status as of 2026-12-11. Branch `copilot/complete-age-regulations-map-remediation`, PR #2. Nothing here is legal advice, and nothing has been deployed.

## Headline status

| Item | State |
|---|---|
| Legal claims independently verified | **0 of 193**. 182 are `pending` and 11 are `disputed`. |
| Human legal approval | **None**. No regulatory owner is assigned (blocker). |
| Source links retrieved and checked | **None from the authoring environment.** The sandbox had no internet access to legal sources. `scripts/check-sources.js` and CI perform the first real checks. |
| Product classifications | All `pending`. No commercial owner approval. |
| Release / deploy | **Not authorised.** The production smoke test is pending. |

Every legal statement on the site is shown as an *unverified research candidate* from issue #1, with its cited seed source. This meets the "no unsupported confirmed legal claims" requirement because no claim is confirmed. It does **not** satisfy the requirement for substantive verification. That needs a human reviewer with access to the operative texts.

## What changed (by work package)

- **W0 containment.**
  - 41 boilerplate statements were removed and recorded per law under `removed_claims`. These include the 16 duplicated "$5,000 per day" strings and the "potential blocking orders" text.
  - IAL2 was removed for Arizona and Alabama.
  - Status corrections: Arizona was "vetoed" and Oklahoma was "failed"; both are now enacted candidates.
  - The typos "Tennesse", "Antartica" and "MIT ID" were fixed. Legacy `?select=Antartica` still resolves.
  - The validator checks selected boilerplate patterns and typos, not all 41 removed statements. Review `removed_claims` manually to prevent reintroduction.
- **W1 data.**
  - `data/jurisdictions.json` has 254 jurisdictions with ISO 3166 IDs, an explicit `EU` namespace and explicit topology IDs.
  - `data/regulations/<ID>.json` holds one or more law records per jurisdiction.
  - `data/source-register.json` (S001–S077) and `data/products/yoti.json` hold sources and products.
  - JSON schemas are in `data/schema/`.
  - The generated aggregate and manifest are in `data/generated/`. Run `npm run build:data` after any data change.
  - `npm run validate` checks schemas and semantic rules.
- **W2 evidence model.**
  - Each law carries claims (`LAW.cN`) with source IDs, locator, origin and evidence state.
  - It also carries law-level evidence (state, human approval, last substantive review) and the conflicts and removed claims.
  - The `verified` state cannot be set without human approval and a review date (enforced by the validator).
- **W3–W4.** See the register tables below.
- **W5 front end.**
  - One implementation, `index.html` plus `assets/js/*`. `age-regulations.html` is now a redirect that preserves query and hash.
  - Each law is rendered separately: penalties, regulators, citations, dates and provisions, litigation scope, status and evidence.
  - Map colours are sector-aware, with a mixed-status outline, a legend and non-colour labels.
  - There is a searchable and filterable table, and map paths are reachable by keyboard.
  - Load failures are shown visibly, rendering is text-only DOM, and a CSP is applied.
  - D3 and topojson are pinned and the geography files are hosted locally. No tracking was added.
  - Yoti suggestions sit in a separate "commercial – not legal requirements" panel, and all are `pending`.
- **Georgia.** Country `GE` and US state `US-GA` are distinct.
  - `?select=Georgia` keeps its legacy meaning, the US state.
  - `?jurisdiction=GE` and `?jurisdiction=US-GA` were added.
  - `?zoom=NA` and `?zoom=EU` are preserved.
- **W6 tests and CI.**
  - `npm test` runs validation, unit and integration tests. `npm run test:e2e` runs Playwright on desktop and mobile with axe.
  - `.github/workflows/validate.yml` runs on PRs and pushes. `source-monitor.yml` runs a weekly link scan.
- **W7.** See `docs/maintenance.md`, `docs/outstanding-research.md` and `CHANGELOG.md`.

## Owner-directed change: North Carolina PAVE Act (U03)

- The repository owner briefly asked for this record to be removed during PR #2 review, then reversed that decision. **The record is kept.**
- The record is `US-NC-PAVE`, North Carolina's Pornography Age Verification Enforcement Act (PAVE Act).
  - Codified at **N.C. Gen. Stat. §§ 66-500 to 66-501 (Article 51 of Chapter 66)**.
  - Effective **2024-01-01**.
  - Sector: adult content.
  - Candidate remedies: a private action for an injunction, compensatory and punitive damages, and attorney fees.
- The owner's statement of the codification and effective date is recorded in the record's evidence notes. Evidence remains `pending` until a substantive review of S041 (the NCLeg Article 51 page) is done.
- The record covers age verification by commercial entities that knowingly and intentionally make material harmful to minors (pornographic content) available online. It applies where that material is more than 33.3% of a website's content.
  - Minimum age 18. Requires reasonable age verification (commercial database, transactional data or government ID) and prohibits retaining identifying information.
  - Exempts news organisations, internet service providers, search engines and cloud providers.
  - Enforced by private civil action only.
  - Enacted by House Bill 8 (Session Law 2023-74).
  - It is kept separate from Article 52 (§ 66-510 et seq.), which covers age and consent of people *depicted* in pornographic images.
- Claims c4–c12 are `independent_research` drafts from the agent's background knowledge, because ncleg.gov was unreachable. The site labels them "agent research draft (not retrieved)". Section locators and plaintiff classes must be checked against S041.
- Unit and integration tests pin the codification, effective date, scope, threshold and remedies. The legacy site had no North Carolina entry.

## Correction register (C01–C22)

All entries are research candidates. A **pending** entry has sources cited but no substantive review. A **disputed** entry has sources that conflict or are clearly insufficient.

| ID | Record(s) | Status shown | Evidence | Open points |
|---|---|---|---|---|
| C01 Arizona | US-AZ-HB2112 | enacted / in force | pending | Who may recover; confirm the chaptered text |
| C02 Oklahoma | US-OK-SB1959 | enacted / in force | pending | Enacted text |
| C03 Mississippi | US-MS-SB2346 | enacted / enforcement unknown | disputed | S004 is the introduced text, not the enacted one; HB 1126 is tracked separately |
| C04 Tennessee | US-TN-PMA | enacted / in force | disputed | Retention and 60-minute reverification claims unverified; stay of 2025-01-13 |
| C05 New York | US-NY-SAFE (social media only) | enacted / not commenced (2027-01-25) | disputed | Not an adult-site law; excluded from the adult-site count |
| C06 Texas | US-TX-HB1181 | enacted / partly enjoined (health warnings) | pending | Obtain the judgment |
| C07 Utah | US-UT-AV, US-UT-SB73 | in force; SB 73 partly enjoined | pending | $2,500 per violation; VPN/location rule injunction; excise tax |
| C08 Louisiana | US-LA-AV | in force | pending | The $5k/day figure is kept as a candidate (allowed exception) |
| C09 Florida | US-FL-501-1737 | in force | pending | Social-media litigation is tracked separately |
| C10 Georgia (US) | US-GA-39-5-5 | in force | pending | IAL2 is not added; S016 is an unofficial mirror |
| C11 Kansas | US-KS-SB394 | in force | pending | AG approval of methods not verified |
| C12 Kentucky | US-KY-HB278 | in force | pending | S018 is a bill text; obtain the enacted text |
| C13 Alabama | US-AL-HB164 | in force | pending | Codification |
| C14 Indiana | US-IN-SB17 | enforcement unknown | pending | S020 is a committee substitute; Section 230 litigation |
| C15 Brazil | BR-L15211 | enforcement unknown | disputed | ANPD guide and dates conflict; Decree 12,880 |
| C16 France | FR-SREN, FR-U15-SOCIAL | in force / unknown | pending | Separate penalty tiers; CJEU C-188/24; constitutional decision |
| C17 Germany | DE-JMSTV, DE-JMSTV-S12 | in force / unknown | disputed | S075 is a Landtag paper, not a consolidated treaty |
| C18 Indonesia | ID-CHILD-PROTECTION | in force | pending | Transition to 2027-03-27 |
| C19 Australia | AU-SMMA, AU-ARM-CODES, AU-DDOC | three separate regimes | disputed (SMMA) | eSafety official pages; digest |
| C20 Poland | PL-DRUK-2697 | proposed | pending | Legislative stage |
| C21 Spain | ES-LO-MINORS-BILL | failed (lapsed) | pending | Other national and EU duties are not inferred |
| C22 Denmark | DK-U15-PROPOSAL | proposed | pending | MitID spelling fixed |

**Audit of other legacy entries** (`AUDIT` register ref): Arkansas, Idaho, Montana, Nebraska, South Carolina and Virginia, plus Finland and Sweden.
- Boilerplate penalties and blocking-order text were removed.
- Remaining statements are flagged `legacy_site` (unsourced) or cited to S076 where the issue states a fact.
- Sweden: PTS is recorded as the candidate DSA coordinator, and IMY separately. National mandates and EU duties are kept in separate records.

## New US records (U01–U08) and regimes (I01–I06)

| ID | Record(s) | Notes |
|---|---|---|
| U01 Iowa | US-IA-HF864 | disputed: conflicts with the HF 62 tracker |
| U02 Missouri | US-MO-15CSR60-18, US-MO-407-3405 | Rule and statute are separate records |
| U03 North Carolina | US-NC-PAVE | N.C. Gen. Stat. §§ 66-500 to 66-501 (Ch. 66 Art. 51), effective 2024-01-01; see above |
| U04 North Dakota | US-ND-HB1561 | Final laws to be obtained |
| U05 Ohio | US-OH-1349-10 | No private action (candidate) |
| U06 South Dakota | US-SD-HB1053 | Official bill to be obtained |
| U07 West Virginia | US-WV-HB4412 | |
| U08 Wyoming | US-WY-HB43 | Threshold unverified |
| I01 EU | EU-DSA-ART28, guidelines, Rec 2026/1035, KIDS Act proposal | Recommendation and proposal are shown as non-binding / proposed |
| I02 Malaysia | MY-U16-SOCIAL | Official code to be obtained |
| I03 UK | GB-OSA, GB-U16-SOCIAL | Enforcement register to be obtained |
| I04 Italy | IT-AGCOM-AV | disputed: TAR Lazio ruling limits automatic application |
| I05 Ireland | IE-OSC | Penalty basis to be obtained |
| I06 Texas app stores | US-TX-SB2420 | disputed: conflicting stay reports |

**US adult-content count.** The site now shows 27 US states with enacted adult-content age-verification candidates (AL AR AZ FL GA IA ID IN KS KY LA MO MS MT NC ND NE OH OK SC SD TN TX UT VA WV WY). This matches the baseline research figure. New York is excluded because its law covers social media. This is a computed figure, not an invariant, and it is not verified.

## Decisions and deviations

- **No outside knowledge was added, except for North Carolina at the owner's direction.** Elsewhere, dates, amounts and authorities come only from issue #1. Unknown values are `null` and shown as "Unknown" or "Not recorded", never as "none".
- **S076** (the issue itself, authority `internal_research_note`) is cited where the issue states a fact without a seed URL. It is not a legal source.
- **Assessment states.** Jurisdictions without records are `not_assessed`. `no_law_found` is shown only when every tracked sector is `assessed`, and no jurisdiction has that state yet.
- **Malta (MT)** is absent from the 110m world map. It is in the data and the selector list but cannot be clicked on the map.
- **Legacy `?select=Georgia`** resolves to the US state, as the original page did.
- **Changed-source CI check.** The PR introduces the whole register, so the first CI run checks every source. Any 404, 410 or soft 404 found there blocks the check until a replacement is documented, as the policy requires.
- **`pwa.html`, `manifest.json` and `service-worker.js`** are unrelated and were left untouched.

## Release and rollback

1. A named release owner approves the PR, and `Validate` is green. Set it as a required check if repository permissions allow; otherwise this list is the manual merge gate.
2. Merge to `main`. GitHub Pages deploys from `main`.
3. Production smoke test (**pending, not authorised**):
   - Load `/`, `/age-regulations.html?select=Arizona`, `/?jurisdiction=GE`, `/?select=Georgia` and `/?zoom=EU`.
   - Check that there are no console errors besides blocked third-party hosts.
4. Rollback: `git revert` the merge commit and push to `main`, or redeploy the last known-good commit (`c16e37f`). Do not rewrite history.

## Approval blockers

- Regulatory owner: **unassigned**. Needed for every claim to move from pending to verified.
- Commercial owner: **unassigned**. Needed for any product classification other than pending, and to check the New York product, Brazil CPF/age-estimation and Florida partnership statements.
- Engineering owner and release owner: **unassigned**.
