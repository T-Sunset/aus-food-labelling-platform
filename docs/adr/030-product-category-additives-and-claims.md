# ADR 030: Product category, additive and claim guidance

Status: **Implemented, 2026-11-18**.
Requirements: ADD-009, NAME-001, CLAIM-006, DATA-003, TRACE-008.

## Context

The existing specialist questions and technical check results were prominent
even for ordinary foods. Users need to understand what is recorded and what
the application cannot check, without losing previously entered information or
turning a product description into a regulatory determination.

## Decision

- Offer the existing general-food route first, with examples and an explicit
  statement that product-specific requirements may still need review. The
  specialised questionnaires appear only when their respective route is chosen.
  Keep the existing saved type values and all classification answers; changing
  routes does not confirm a legal category or erase earlier answers.
- Show additives recorded in the saved recipe, including compound ingredients,
  before the optional advanced additive and prescribed-name checks. Explain
  that the list may be incomplete, that it does not establish permission, and
  that label wording is chosen in Labels. Existing confirmations, inputs,
  results and the opt-in additive illustrative preview remain accessible in the
  advanced section. The preview does not change official results.
- Explain claims with examples and show the entry fields before facts relevant
  to nutrition content claims. Keep claim text, existing inputs and official
  results. Technical details remain expandable, and unsaved changes are
  distinguished from saved results. Remove the Claims illustrative control and
  hypothetical results, including when the additive preview is enabled.

## Consequences

General foods do not acquire a more specific saved category or an automatic
prescribed-name or additive-permission determination. The available specialist
checks remain draft and incomplete; unknown information is not treated as
absence. Claim checks remain review-only where required, and claims are not
yet added to the label. This change does not approve any rules or certify a
label.

## 2026-11-19 owner direction

[ADR 034](./034-practical-workflow-progressive-disclosure.md) supersedes the
Product-level placement of claim statements. The intended model stores
claims per Label draft and evaluates them against the associated Product
facts. Product/category additive and prescribed-name checks remain in Product
Review; label-specific additive wording remains in Labels. Existing claim
entries must be handled explicitly during implementation.

## 2026-11-23 UXS1 owner decision

The Product Additives and Names section and its navigation will be removed.
Existing facts and supported checks remain; unresolved technical findings
belong in separate review/report, with concise notices for applicable active
checks. Label-specific additive wording remains on Label. See
[ADR 034](./034-practical-workflow-progressive-disclosure.md#2026-11-23-uxs1-owner-decision).
UXS5 implements this presentation change; no rule is approved.

## 2026-11-23 UXS5 implementation

The Product section and navigation are removed. Saved specialist inputs are
preserved but are not editable in the Product interface. Technical review
shows the existing draft results, source details, limitations and opt-in
illustrative preview; unresolved findings link to that review. The
provisional caffeine check has a concise notice with expandable details.
Separate review reports and per-Label additive wording remain available.

## 2026-11-25 CRS9a implementation

Until the no-added-sugar evidence and transition gates are resolved, confirmed
nutrition-content claims consisting of "no added sugar" or "no added sugars"
(case, whitespace and hyphen variations) receive a review-only checklist.
The Label and report reuse saved sugars nutrition and the claim-related NIP
review without asking for the same nutrient again. The checklist does not
assess ingredient identity, nested composition, processing, applicability,
wording equivalence or transition dates. Other wording is not mapped to this
checklist; selecting a different rule does not silently change it. This adds
no approved rule, pass/fail outcome or saved-data field.

## 2026-11-25 CRS9b implementation

Confirmed nutrition-content claims with the exact "gluten free" or "free
from gluten" wording (case, whitespace and hyphen variations), and no
selected rule, receive a review-only checklist. It reuses relevant saved
allergen-declaration assessments and their recipe paths as review leads,
including relevant conflicting records. These assessments do not establish
finished-food gluten status, complete composition, cross-contact, or the
presence or absence of oats or malted cereals. The checklist does not
evaluate testing, applicability, food form, NIP requirements or wording
equivalence. No additional entry question, saved-data field, approved rule
or pass/fail result is introduced. Other wording and selected rules retain
their existing routing.

## 2026-11-26 CRS9c implementation

The existing exact Good source of dietary fibre draft check remains
unapproved and produces REVIEW REQUIRED officially. Its saved per-serving
calculation continues to cover only a current supported as-sold basis;
missing, stale, conflicting and unsupported food-state data remain
unavailable. The claim-related fibre row now reports available only when the
current selected ingredient, finished-food or retention basis supplies a
valid fibre value. This does not complete or approve the NIP pathway.
Unreviewed "source of fibre" wording is not linked automatically. No new
entry field, saved-data structure, rule activation or deterministic result
was introduced.

## 2026-11-26 CRS9d implementation

Added a draft-only Good source of protein rule for the exact wording
“Good source of protein,” using saved Product nutrition to derive the
per-serving quantity. The comparison records the 5 g general condition and
10 g descriptor threshold separately. Candidate detection links only that
exact wording; other protein expressions remain unlinked or review-only.

The official result remains REVIEW REQUIRED. A missing Product type or the
Food for infants workflow adds a blocking review condition and withholds an
illustrative threshold result. The application does not calculate the
infant-specific 12% condition or the separate protein warning. A visible
Protein row means source data is available for review; it does not resolve
NIP format or completeness. Evidence adequacy, wording, serving basis and
infant-condition interpretation remain open. No rule was activated and no
legal acceptance is implied.
