# CRS11: Claims end-to-end regression and scope gate

Status: **Engineering regression completed, 2026-11-26.** This gate does not
provide regulatory acceptance, reviewer sign-off or public-release approval.

Requirements: TEST-004, PACK-005, BKP-001, TRACE-015.

## Scenarios and coverage

The complete browser suite covered fictional baked-food and drink workflows,
claims, label output, offline use, accessibility and persistence:

| Journey | Verified behavior |
| --- | --- |
| [Fictional cakes and cookies](../apps/web/e2e/ingredient-workflows.spec.ts) | Builds nested and direct recipes, reviews a supported draft nutrition claim, checks an incomplete cookie and unknown additive, edits nutrient and recipe data, observes stale label dependencies, reviews calculation traces, exports an incomplete PDF and report, and restores an encrypted backup. Unknown recipe/nutrient data remains unavailable or REVIEW REQUIRED. |
| [Fictional drink](../apps/web/e2e/drink-supplier-entry.spec.ts) | Enters a contrasting formulated caffeinated beverage with compound flavour, reviews NIP values and the separate caffeine check, exports a review report and incomplete PDF, and restores encrypted and unencrypted backups. The caffeine result remains REVIEW REQUIRED because the rule period is stale. |
| [Claim journeys](../apps/web/e2e/claims.spec.ts) | Tests saved-nutrition-derived checks, no-added-sugar and gluten-free review paths, fibre and protein artwork/report consistency, candidate detection in supported text sources, manual resolution, unchanged source wording and saved Label decisions. Unsupported health wording remains unlinked and review-only. |
| [Label and PDF output](../apps/web/e2e/label-builder.spec.ts), [PDF export](../apps/web/e2e/label-export.spec.ts) | Checks live preview, saved labels, review reports, exact-size PDFs, incomplete-output warnings, changed dependencies and missing information. |
| [Offline and backup](../apps/web/e2e/offline-demo.spec.ts) | Exports review material while offline, restores an encrypted backup into a clean browser profile and confirms the development Content Security Policy blocks third-party scripts. |
| [Accessibility](../apps/web/e2e/accessibility.spec.ts) | Runs automated WCAG 2.1 A/AA checks. Label settings also have a narrow-screen keyboard journey in `label-builder.spec.ts`. |

Candidate detection is deliberately bounded to supported text fields. The
scanner warns that it can miss claims and does not inspect images, logos or
external artwork; this is a recorded blind spot, not image/OCR coverage.

## Exact supported scope and boundaries

- The draft catalog contains the first-set nutrition-content checks and the
  exact Good source of protein slice. Protein is derived from saved Product
  nutrition; the infant-food condition blocks an illustrative outcome where
  its applicability is unresolved. The NIP rows and food-state interactions
  remain subject to the individual checks' limitations.
- No-added-sugar and gluten-free journeys retain review guidance and
  unresolved evidence; these are not official determinations.
- Comparative and health claims, NPSC, unreviewed synonyms, self-substantiated
  claims, non-text artwork and claim families without a mapped rule remain
  review-only or unsupported.
- Every shipped claim rule remains draft. Official results are
  `REVIEW REQUIRED`; an illustrative comparison, where shown, is not the
  official result and is not legal clearance.
- Missing, conflicting or stale data does not become zero or PASS. Changed
  recipe dependencies invalidate prior confirmations and are shown in review
  output.
- An exported report or PDF is an incomplete review copy. This regression
  does not establish label completeness, food-category applicability,
  ingredient/allergen correctness, analytical adequacy or print legibility.

## Commands and results

Commands were run through the Windows `pnpm.cmd` shim because PowerShell
script execution policy blocked `pnpm.ps1`.

| Command | Result |
| --- | --- |
| `pnpm.cmd test` | Passed: 54 test files, 667 tests. |
| `pnpm.cmd test:e2e` | Passed: 80 browser tests. |
| `pnpm.cmd typecheck` | Passed. |
| `pnpm.cmd lint` | Passed. |
| `pnpm.cmd validate:rules` | Passed: validated 5 draft release rules and 26 sources; no rules are enabled. |
| `pnpm.cmd build` | Passed, including workspace type-check. Vite reported the existing advisory that the main minified chunk exceeds 500 kB. |
| `git diff --check` | Passed. |

The initial concurrent validation exposed two stale catalog-test expectations
after the protein rule was added and a broad `Protein` label in a browser test
that matched both the nutrient input and the claim selector. The assertions
now reflect the draft protein rule and its unresolved NIP review dependency;
the browser test targets the nutrient input by its full accessible name.
Both browser journeys passed in isolation and the complete 80-test suite
passed. One offline browser test timed out during the initial run while the
full unit, type-check and lint processes were running concurrently; it passed
in isolation and in the subsequent complete browser run without competing
checks.

## Source currency and open gates

This engineering regression did not conduct new regulatory research. The
claim-rule catalog and its cited claim sources record a 2026-11-26 check
date; source freshness and applicability must be rechecked before future rule
data is authored. The rule catalog remains draft and no rule is enabled.

Reviewer questions remain open, including the added-sugar transition
(R5-03), acceptable health-claim evidence and NPSC handling (R5-04), infant
protein wording/calculation (R5-C1-02), comparative reference suitability
(R5-C1-04), exact claim wording (R5-C1-07), and evidence/tolerance and
transition policy (R5-C1-12). Golden regulatory fixtures, qualified
reviewer acceptance, physical print proof and broader release requirements
remain outstanding. See the [reviewer questions](./reviewer-questions.md)
and [implementation plan](./implementation-plan.md).

Passing these tests demonstrates only the recorded engineering behavior on
the tested fixtures. It does not imply universal claim detection, regulatory
compliance or approval for public release.
