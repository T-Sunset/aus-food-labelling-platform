# Australian Food Labelling Platform

A local-first web application for modelling Australian food ingredients and formulations and preparing traceable label drafts for human review.

## OVERVIEW

Food-labelling work depends on connected information: ingredient composition, supplier data, recipe quantities, food state, allergens, nutrition and regulatory requirements. This project turns those facts into structured records, calculations and review outputs while making uncertainty and missing information visible.

The product is intended to guide Australian food businesses through a general food workflow, not just one product example. Its primary legal focus is Victoria within the Australia New Zealand Food Standards Code. It assists with labelling preparation and technical review; it does not provide legal advice or certify a product, rule result or label.

This is an active, pre-release engineering project. The browser application and many foundational workflows are implemented, but regulatory review, coverage and release gates remain open. See [PROJECT STATUS](#project-status) and the [implementation plan](docs/implementation-plan.md) for the latest recorded progress.

## SCREENSHOTS

### Dashboard
![Dashboard](docs/screenshots/Dashboard.png)
### Ingredients
![Ingredients](docs/screenshots/Ingredients.png)
### Formulations
![Formulations](docs/screenshots/Formulations.png)
### Products
![Products](docs/screenshots/Products.png)
### Labels
![Labels](docs/screenshots/Labels.png)
![DisplayLabel](docs/screenshots/DisplayLabel.png)
### Backup
![Backup](docs/screenshots/Backup.png)

## KEY FEATURES

Implemented workflows include:

- **Local workspaces** for ingredients, nested formulations, products and separate Label drafts.
- **Ingredient and supplier information** for composition, nutrients, allergens, additives and supporting evidence.
- **Recipe modelling** with ingredient quantities, nested formulations, explicit incomplete amounts and supported process/yield details.
- **Traceable calculations** for mass, ingredient percentages, nutrient aggregation, energy and supported food-state paths.
- **Product review** for draft ingredient declarations, allergen information, additive checks, prescribed-name candidates and selected nutrition and claim checks.
- **Label drafting** with pack-copy fields, a configurable layout, live preview, review report and an explicitly incomplete PDF review copy.
- **Claim review** with bounded phrase detection in supported label text, candidate resolution and review warnings. Selected wording is preserved; a text scan cannot establish that all claims have been found.
- **Backup and restore** for local workspaces, including passphrase-encrypted exports.
- **Offline and accessible workflows**, exercised by automated browser and accessibility checks.

These are software capabilities, not a statement that all food types or regulatory requirements are covered. Many regulatory results remain draft, provisional or **REVIEW REQUIRED**.

## ARCHITECTURE

The repository is a pnpm monorepo. The Vue application provides the user workflow and coordinates browser-local persistence and output. Shared TypeScript packages separate domain records, storage, calculations, rule data and label generation.

```text
apps/web (Vue UI and workflow orchestration)
    ├── packages/domain   Shared domain types and reference-graph logic
    ├── packages/storage  Dexie / IndexedDB repositories and backup/restore
    ├── packages/engine   Pure calculations and rule evaluation
    ├── packages/rules    Versioned rule data, schemas and validation
    └── packages/label    SVG layout and browser-side PDF generation
```

`packages/engine` is intentionally pure: it does not access the DOM, network or storage. Rule records carry source, version, effective-date, mapping-confidence and review metadata; evaluations return explanations and traces rather than hiding their inputs. Decimal arithmetic uses explicit helpers backed by Big.js.

There is **no server-side application or API** in the current product. The browser app and shared packages run locally; a future SaaS architecture is planned but has not been built.

## ENVIRONMENT CONFIGURATION

- Node.js **26.13.0** is pinned in `.nvmrc`.
- pnpm **12.16.1** is pinned in the root `package.json` and used by the CI workflow.
- **No `.env` file or application environment variables are currently required.** The app has no API endpoint, cloud account or backend credentials to configure.
- Vite development and preview servers bind to `127.0.0.1:4173` and require that port to be available.
- Ingredient, formulation and product records are stored in the browser profile's IndexedDB database.

## TECHNOLOGY STACK

### Frontend

- TypeScript, Vue 3, Vite and Tailwind CSS
- Dexie over browser IndexedDB for local persistence
- Big.js for decimal arithmetic
- SVG-based label layout, jsPDF and svg2pdf.js for PDF output
- pnpm workspaces for the application and shared packages

### Backend

**Not implemented.** There is no backend service, API, authentication, account system or cloud database in the current application. The domain, storage, engine, rules and label packages are client-side workspace packages, not server services.

## SECURITY DESIGN

- **Local-first data handling:** formulation and supplier records stay in the user's browser profile. No cloud account is needed for current workflows.
- **No telemetry or third-party scripts:** the product must not add analytics, telemetry or logging of formulation content. The Vite development and preview configurations set a self-only script Content Security Policy; an automated test checks that a third-party script is blocked.
- **User-controlled backups:** backups can be encrypted in the browser with a passphrase or explicitly exported unencrypted. The passphrase is not stored or recoverable; protect it and the backup file as sensitive business data.
- **Unknown data stays unknown:** missing or conflicting inputs are not treated as zero, absent or passing. Unsupported or uncertain checks are surfaced for review.
- **Regulatory boundaries:** rules carry provenance and confidence. Draft mappings do not constitute reviewer approval, and results below the required mapping confidence are gated from deterministic failure unless reviewed.

Browser-local storage is not a substitute for a durable backup and may be cleared or evicted by the browser. The current CSP configuration is for Vite development/preview; production hosting and its security configuration are **not implemented**.

## DOMAIN MODEL

- **Ingredient:** an atomic or compound ingredient, with optional supplier specification, composition, nutrient profile, allergen evidence and additive sources.
- **Formulation:** a reusable recipe made from ingredient or formulation lines, with quantities and optional processing, yield or nutrition details. Nested references are checked for cycles.
- **Product:** a food linked to a formulation, with product classification, pack, serving, preparation and food-state details used by supported checks.
- **Label draft:** a Product-specific draft with its own pack copy, layout, additive wording and claims. It records a dependency signature so changes to saved inputs can be flagged.
- **Rule and result:** versioned regulatory data plus an evaluation status, explanation, source and trace. Draft rule data and illustrative outcomes are not regulatory approval.
- **Approved version and review decision:** the storage model supports immutable snapshots and review records. They do not imply that the current product has received external regulatory acceptance.

## WORKFLOW

The current app navigation follows this path:

1. **Ingredients:** create ingredients and enter supported composition, nutrient, allergen and additive information.
2. **Formulations:** build recipes from ingredients and nested formulations, then add quantities and relevant optional process details.
3. **Products:** connect a formulation to a product and enter relevant identity, pack, directions and food-state facts; inspect supported checks and unresolved review items.
4. **Labels:** create a Product-specific draft, edit pack copy and layout, review the live preview and report, and export an incomplete review-copy PDF.
5. **Backup & restore:** export or restore the local workspace.

Missing, conflicting, stale or unsupported inputs remain visible as review work. A completed draft-input checklist is not legal clearance. Label PDFs are review copies, not finished packaging artwork.

## LOCAL DEVELOPMENT SETUP

Install the pinned toolchain and dependencies from the repository root:

```sh
corepack pnpm install
corepack pnpm --filter @aus-food/web dev
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). The app uses local browser storage; clearing browser site data or losing the browser profile can remove records, so keep a separate backup.

## DEPLOYMENT PREPARATION

**Production deployment is not implemented.** The repository contains no production hosting configuration, backend deployment, authentication, billing, remote rule-release channel or cloud sync.

The implementation plan places the SaaS foundation in a later phase. That proposed work includes authentication and entitlements, hosting, an offline-installable app, a remote rule-release channel, and a threat model. The intended boundary is that formulation data must not reach the server. These are future design items, not current capabilities or configured services. Deployment also depends on resolving the project's reviewer, legal, security, accessibility and release gates.

## TESTING

Run the checks from the repository root:

```sh
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm test:e2e
corepack pnpm validate:rules
corepack pnpm build
```

The GitHub Actions workflow runs type-checking, lint, unit tests, browser/accessibility tests, rule-data validation and a workspace build on pushes and pull requests.

### Frontend

- Vitest unit and property-based tests cover application workflows and shared-package behavior.
- Playwright exercises browser journeys, including local persistence, labels, backup/restore and offline behavior.
- Automated accessibility checks and keyboard/narrow-screen scenarios cover selected workflows.

### Backend

**Not applicable: no backend is implemented.** There are no API or server integration tests. Unit tests for the client-side engine, rule, domain, storage and label packages run through the workspace test suite.

## PROJECT STATUS

**Status snapshot:** the implementation plan records progress through **26 November 2026**. It is the basis for this summary; the older status line in `AGENTS.md` still says I6 is in progress and has not been reconciled with the later tracker.

**Completed engineering work:**

- The general ingredient and formulation track **I1-I9** is recorded complete.
- The nutrition, food-state and product/label track **N1-N14 and N12a-N12c** is recorded complete.
- The workflow-clarity and label-content tracks **UXR16-UXR23 and UXS1-UXS13** are recorded complete.
- The claims engineering sequence **CRS1-CRS11** is recorded complete. Its 26 November regression passed 667 unit tests, 80 browser tests, type-checking, lint, draft-rule validation and the workspace build.

**Still open or not released:**

- Reviewer-verified golden fixtures, NIP display policy and physical print-scale acceptance remain open. Phase 1's engineering baseline is not the same as reviewer acceptance or full phase completion.
- Additive and prescribed-name engineering groundwork is present, but deterministic release remains gated on reviewer verification and applicable fixtures.
- Claim checks remain draft/review-oriented; comparative and health claims are review-only. Claims regression completion does not mean public-release readiness.
- SaaS, deployment, account services, cloud sync and later growth work have not started.
- The project is **not a public-release or regulatory-acceptance build**. No percentage-complete estimate is claimed.

See the [implementation plan](docs/implementation-plan.md), [requirements](docs/requirements.md) and [reviewer questions](docs/reviewer-questions.md) for detailed progress, acceptance criteria and outstanding gates.

## KNOWN LIMITATIONS & FUTURE IMPROVEMENTS

- Regulatory rule data and coverage are incomplete and remain draft; a rule-data validation pass is not legal review or approval.
- Missing composition or evidence cannot establish absence. Unsupported, ambiguous or incomplete cases remain review-required rather than being silently passed.
- Claim phrase detection covers a bounded set of supported text inputs. It does not inspect images, logos or external artwork, and a scan with no matches does not prove that no claims are present.
- Nutrition calculations and panel presentation do not cover every food state, exemption, rule interaction or display policy. NIP display and print-scale acceptance still have open reviewer gates.
- Label preview and PDF output support review, not production printing. They do not prove physical legibility, complete mandatory content or legal compliance.
- Browser storage is device/profile-local and can be lost. Backups must be managed by the user; encrypted backup passphrases cannot be recovered.
- Future work includes reviewer sign-off and regulatory fixtures, deliberate expansion of supported rule coverage, further claim research and implementation behind review gates, production deployment preparation, and later SaaS or sync capabilities as approved.

## LICENSE

**No `LICENSE` file is currently included.** The repository does not declare a reuse license; do not assume that its code, documentation or data may be reused.
