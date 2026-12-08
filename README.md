# Australian Food Labelling Platform

A local-first, portfolio-stage web application for modelling Australian food
ingredients, formulations and products, then preparing traceable labelling
drafts for review.

> **Important:** This software assists with food-labelling preparation and
> review. It does not certify compliance, provide legal advice, or replace a
> qualified food-regulatory review. Exported PDFs are incomplete review copies,
> not finished labels for use on food packaging.

## Project overview

Food labels depend on more than text layout. Ingredient composition, supplier
evidence, recipe quantities, food state, allergens, nutrition and regulatory
rules all affect the information that may need to appear on pack. This project
explores how those connected facts can be represented as structured data and
turned into useful, explainable outputs without hiding uncertainty.

The workflow is designed for general Australian food products, not a single
product example:

```text
Ingredient and supplier information
                 ↓
Nested formulations and recipe quantities
                 ↓
Product facts, preparation and nutrition
                 ↓
Versioned draft rules and explainable checks
                 ↓
Label preview, review copy and consultant report
```

The application currently runs in the browser and stores formulation data
locally. Its purpose is to support local product development and technical
review; it is not a public-release or regulatory-acceptance build.

## Current status

**Active work in progress — 26 November 2026.**

- The ingredient/formulation foundation, nutrition and product/label
  workflows and usability streamlining are implemented; CRS1–CRS7 claims
  groundwork, CRS8a/CRS9a no-added-sugar work, CRS8b/CRS9b gluten-free work,
  CRS8c/CRS9c fibre work, CRS8d/CRS9d protein work and CRS10 planning are
  complete. CRS11's end-to-end claims regression gate is also complete.
  No-added-sugar, gluten-free and fibre guidance remain review-only; reviewer
  gates—including a conflicting sugar transition-date interpretation—remain open.
- A draft “Good source of protein” check derives saved nutrition but never
  produces an official claim decision. Other wording, infant-food conditions
  and evidence questions remain review-only.
- Comparative and health claims remain review-only. CRS10 mapped their
  primary-source dependencies and proposed conditional, separately sized
  research and implementation turns; self-substantiation remains out of
  scope.
- The CRS11 engineering regression passed, but does not close reviewer,
  regulatory-acceptance or public-release gates. See the
  [CRS11 regression record](docs/crs11-claims-regression.md) for tested
  scope and known blind spots.
- The shipped regulatory rule data remains draft. Reviewer sign-off, golden
  regulatory fixtures and other release gates remain open.
- Current behavior is deliberately review-oriented where data, evidence,
  source interpretation or approval is incomplete.

See the [implementation plan](docs/implementation-plan.md) for the current
step, acceptance criteria, history and release gates. The
[requirements baseline](docs/requirements.md) defines the product contract;
[reviewer questions](docs/reviewer-questions.md) record matters that require
food-regulatory input.

## What is implemented

The current application includes:

- **Local workspaces** for ingredients, nested formulations, products and
  separate Label drafts.
- **Structured ingredient and supplier data**, including nutrient,
  allergen and additive evidence, with source and date fields where relevant.
- **Recipe and process calculations**, including recursive formulation
  expansion, mass handling, nutrient aggregation and traceable inputs.
- **Product nutrition workflows** for supported as-sold and selected
  food-state paths. Missing, stale, conflicting or unsupported data is
  surfaced for review rather than silently treated as zero.
- **Draft declarations and checks** for ingredients, allergens, additives,
  product names and selected claim types. These remain subject to the
  rule-specific limitations and reviewer gates described in the documentation.
- **Local claim phrase detection and resolution.** The scanner recognises a
  bounded set of phrases in supported text sources; it can miss claims and
  does not inspect images, logos or external artwork. Decisions are
  Label-specific and do not rewrite their original source text.
- **Claim review and rendering.** Selected claim wording appears unchanged in
  the live preview and incomplete PDF review copy, with review warnings.
  Existing claim checks reuse saved Product and recipe nutrition where
  supported; the first five checks and their NIP interactions remain
  review-oriented. Confirmed "no added sugar" wording also receives a
  review-only checklist, not an automated ingredient or compliance decision.
- **Label preview and PDF/report export.** The PDF has explicit incomplete
  review-copy safeguards. A consultant report carries explanations,
  source/rule context and unresolved items.
- **Backup and restore** for locally stored work.

These are implemented software workflows, not a claim that every rule or
product category is supported. Draft checks, demonstrations and illustrative
fixtures must not be interpreted as legal clearance.

## Engineering design

The codebase is a pnpm workspace. The Vue application coordinates data entry,
local persistence and output; reusable domain, calculation, rules and label
packages keep important concerns separate.

```text
apps/web
  Vue user interface and workflow orchestration
      │
      ├── packages/domain   Shared domain types and reference-graph logic
      ├── packages/storage  Local IndexedDB persistence and record validation
      ├── packages/engine   Pure calculations and rule evaluation
      ├── packages/rules    Versioned rule data and validation
      └── packages/label    SVG layout and local PDF generation
```

Important boundaries and design choices:

- `packages/engine` is pure: it does not access the DOM, network or storage.
- Rule data is versioned and carries source, effective-date, mapping and
  review metadata. Draft rule data is validated separately from evaluation.
- Decimal calculations use explicit decimal helpers rather than relying on
  binary floating-point for food quantities and nutrient arithmetic.
- The application preserves the distinction between **unknown** and **zero**.
  Missing, conflicting or unsupported inputs remain review-required; an
  incomplete record is not evidence of absence.
- Explanations and traces connect results to the inputs and rules used. A
  threshold match alone does not establish that a claim or label is legally
  acceptable.
- Label drafts are distinct from shared Product data. Selected claim wording
  is rendered for review without being rewritten or approved.

## Technology

- **TypeScript**, **Vue 3**, **Vite** and **Tailwind CSS**
- **pnpm workspaces** for the web app and shared packages
- **Dexie / IndexedDB** for local browser persistence
- **Big.js** for decimal arithmetic
- **jsPDF** and **svg2pdf.js** for browser-side PDF output
- **Vitest** and **fast-check** for unit/property tests
- **Playwright** and axe checks for browser workflows and accessibility
- **TypeScript project builds** and **ESLint** for static validation

## Repository map

```text
apps/
  web/                 Vue application
packages/
  domain/              Shared types and domain primitives
  engine/              Pure calculations and evaluation logic
  label/               SVG layout and PDF output
  rules/               Rule schemas, catalogs and draft rule data
  storage/             Local record models and persistence
docs/
  adr/                 Architecture decision records
  implementation-plan.md
  requirements.md
  reviewer-questions.md
archive/
  legacy-frontend/     Historical prototype; not the active application
```

## Run locally

### Prerequisites

- Node.js **26.13.0**, as pinned in `.nvmrc`
- Corepack and pnpm **12.16.1**, as pinned in the root `package.json`

From the repository root:

```sh
corepack pnpm install
corepack pnpm --filter @aus-food/web dev
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). The development server
binds to localhost and requires the port to be available.

The app's records are stored in the browser profile on this device. Use the
workspace backup feature for important drafts; clearing browser site data or
losing the profile can remove local records.

## Development checks

Run commands from the repository root:

```sh
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm test:e2e
corepack pnpm validate:rules
corepack pnpm build
```

`validate:rules` checks the draft rules and their source references; it does
not approve them. The full test suite is useful before changing shared data
models, calculations or output behavior. For a focused change, run the
relevant test files first and then the broader checks as appropriate.

## Privacy and data handling

The current application is local-first: ingredient, formulation and product
records are stored in browser IndexedDB. No cloud account is required for the
local workflow. Do not add analytics, telemetry, third-party scripts or
logging that exposes formulation content. Review the [privacy and security
requirements](docs/requirements.md) and repository [working
agreements](AGENTS.md) before changing data flows.

Backups are important because browser-local storage is not a substitute for a
separate durable copy. Keep backup files private: they may contain commercially
sensitive recipes and supplier information.

## Limitations and regulatory boundary

- Rule coverage is incomplete and the current rule release is draft.
- Reviewer sign-off and reviewer-verified golden fixtures are outstanding.
- Automated checks only apply to supported inputs and contexts; a
  `REVIEW REQUIRED` result is intentional when the evidence or mapping is not
  sufficient.
- Claim phrase detection is bounded. A scan with no matches does **not** mean
  there are no claims, and artwork or other marketing material is outside the
  current scan.
- Label layout and PDF output support review workflows. They do not prove
  physical print legibility, all mandatory content or legal compliance.
- No first release is assumed to cover every food type or every requirement.

The application must never be described as certifying a product or label.
Users remain responsible for their product and final label and should obtain
qualified advice where needed.

## Roadmap

The approved CRS1-CRS11 claims engineering sequence is complete. No
comparative or pre-approved health-claim implementation is approved by that
completion; those future turns remain conditional on reviewer and product
scope gates. Reviewer acceptance, release-readiness, regulatory coverage
and product-quality gates remain open. For future sequencing and exact exit
criteria, the [implementation plan](docs/implementation-plan.md) is the
source of truth.

## Contributing and project decisions

This is an evolving portfolio project. Before making a change:

1. Read [AGENTS.md](AGENTS.md), the [requirements](docs/requirements.md) and
   the current [implementation plan](docs/implementation-plan.md).
2. Check relevant [architecture decision records](docs/adr/) and
   [reviewer questions](docs/reviewer-questions.md).
3. Keep changes bounded, add focused tests, preserve existing behavior and
   avoid implying regulatory approval.
4. For regulatory behavior, use current authoritative sources and retain
   provenance, effective dates and unresolved questions. Do not invent
   thresholds or treat missing data as absence.

No `LICENSE` file is currently included. Do not assume that this repository
grants permission to reuse its code, documentation or data.
