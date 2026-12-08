export { findCircularReferencePath } from './reference-graph.js';

export type FormulationReferenceGraph = ReadonlyMap<string, readonly string[]>;

export type MassUnit = 'mg' | 'g' | 'kg';
export type FoodState =
  | 'asAdded'
  | 'asProcessed'
  | 'asSold'
  | 'asPrepared'
  | 'asReconstituted'
  | 'asDrained';

export type ClassificationAnswer = 'yes' | 'no' | 'unknown' | 'conflicting';

export type ClassificationEvidenceKind =
  | 'supplierSpecification'
  | 'formulationRecord'
  | 'productPackaging'
  | 'productBrief'
  | 'processRecord'
  | 'other';

export interface ProductClassificationEvidence {
  readonly id: string;
  readonly reference: string;
  readonly sourceDate: string;
  readonly kind: ClassificationEvidenceKind;
}

export interface ProductClassificationFact {
  readonly answer: ClassificationAnswer;
  readonly evidence: readonly ProductClassificationEvidence[];
  readonly previousEvidence?: readonly ProductClassificationEvidence[];
}

export interface ProductClassificationProfile {
  readonly intendedUseDescription: string;
  readonly intendedConsumerDescription: string;
  readonly processingDescription: string;
  readonly presentationDescription: string;
  readonly identityEvidence: readonly ProductClassificationEvidence[];
  readonly formulatedCaffeinatedBeverage: {
    readonly flavoured: ProductClassificationFact;
    readonly nonAlcoholic: ProductClassificationFact;
    readonly containsCaffeine: ProductClassificationFact;
    readonly representedForMentalPerformance: ProductClassificationFact;
  };
  readonly foodForInfants: {
    readonly intendedAsNourishmentForInfants: ProductClassificationFact;
    readonly infantFormulaProduct: ProductClassificationFact;
    readonly formulatedMealReplacement: ProductClassificationFact;
    readonly formulatedSupplementaryFood: ProductClassificationFact;
    readonly unprocessedFruitOrVegetables: ProductClassificationFact;
  };
}

export type AdditiveConcentrationUnit =
  | 'mgPerKg'
  | 'gPerKg'
  | 'mgPerL'
  | 'gPerL'
  | 'mgPer100g'
  | 'gPer100g'
  | 'mgPer100mL'
  | 'gPer100mL'
  | 'percentByMass'
  | 'percentByVolume';

export type AdditiveConcentrationBasis =
  | 'asSupplied'
  | 'dryMatter'
  | 'asAdded'
  | 'asPrepared'
  | 'asReconstituted'
  | 'asDrained'
  | 'unknown';

export type AdditiveSourceStatus = 'added' | 'carriedOver' | 'processingAid' | 'unknown';

export type AdditiveSourceEvidenceKind =
  | 'supplierSpecification'
  | 'certificateOfAnalysis'
  | 'formulationRecord'
  | 'productPackaging'
  | 'processRecord'
  | 'other';

export type AdditiveDeclarationRoute =
  | 'schedule7Class'
  | 'noSchedule7Class'
  | 'enzyme'
  | 'flavouring'
  | 'specifiedFlavouringSubstance'
  | 'addedCaffeine'
  | 'unknown';

export type AdditiveDeclarationSubstanceChoice = 'schedule8Name' | 'schedule8CodeNumber';

export interface AdditiveDeclarationSelection {
  readonly route: AdditiveDeclarationRoute;
  readonly schedule7ClassName?: string;
  readonly substanceChoice?: AdditiveDeclarationSubstanceChoice;
  readonly flavouringWording?: 'flavouring' | 'flavour' | 'specificName';
}

export interface AdditiveDeclarationFormatInput {
  readonly route: AdditiveDeclarationRoute;
  readonly additiveName: string;
  readonly codeNumber?: string;
  readonly schedule7ClassName?: string;
  readonly substanceChoice?: AdditiveDeclarationSubstanceChoice;
  readonly flavouringWording?: 'flavouring' | 'flavour' | 'specificName';
}

export interface AdditiveDeclarationCandidateInput extends AdditiveDeclarationFormatInput {
  readonly ingredientId: string;
  readonly sourcePath: readonly string[];
}

export interface AdditiveSourceEvidence {
  readonly id: string;
  readonly reference: string;
  readonly sourceDate: string;
  readonly kind: AdditiveSourceEvidenceKind;
}

export interface AdditiveConcentration {
  readonly value: string;
  readonly unit: AdditiveConcentrationUnit;
  readonly basis: AdditiveConcentrationBasis;
  // The person's own statement that this figure is already converted to this basis
  // (for example "benzoic acid"). The system never converts between bases.
  readonly calculatedAs?: string | undefined;
}

export interface IngredientAdditiveSource {
  readonly id: string;
  readonly additiveName: string;
  readonly codeNumber?: string;
  readonly technologicalPurposes?: readonly string[];
  readonly concentration?: AdditiveConcentration;
  readonly sourceEvidence?: readonly AdditiveSourceEvidence[];
  readonly sourceStatus: AdditiveSourceStatus;
  readonly declarationSelection?: AdditiveDeclarationSelection;
  readonly allergenAssessments?: Readonly<Record<string, AllergenEvidenceStatus>>;
}

export interface ExpandedAdditiveSource {
  readonly ingredientId: string;
  readonly sourcePath: readonly string[];
  readonly source: IngredientAdditiveSource;
}

export interface AdditiveDeclarationCandidate {
  readonly status: 'REVIEW REQUIRED';
  readonly text?: string;
  readonly route: AdditiveDeclarationRoute;
  readonly provision: string;
  readonly sourceIds: readonly string[];
  readonly ingredientId: string;
  readonly sourcePath: readonly string[];
  readonly reason:
    | 'DECLARATION_ROUTE_NOT_SELECTED'
    | 'SCHEDULE_7_CLASS_UNVERIFIED'
    | 'SCHEDULE_8_IDENTITY_UNVERIFIED'
    | 'SCHEDULE_8_CODE_UNAVAILABLE'
    | 'SPECIFIC_NAME_REQUIRED'
    | 'SOURCE_MAPPING_UNVERIFIED';
  readonly explanation: string;
}

export type AdditivePermissionFoodState = 'asSold' | 'asPrepared' | 'asReconstituted' | 'asDrained';

export interface AdditivePermissionCatalogRow {
  readonly id: string;
  readonly categoryId: string;
  readonly additiveIdentifiers: readonly string[];
  readonly calculationBasisIds: readonly string[];
  readonly description: string;
  readonly limit: {
    readonly type: 'GMP' | 'maximum';
    readonly printedValue?: string;
    readonly unit: 'not-applicable' | 'mg/kg-default' | 'mg/L';
    readonly reviewStatus: 'draft' | 'reviewed';
  };
  readonly conditions: readonly { readonly type: 'sourceText'; readonly text: string }[];
  readonly aggregationGroup?: string;
  readonly sourceValidation: 'transcribed' | 'table-presentation-unverified';
  readonly sourceIds: readonly string[];
  readonly reviewStatus: 'draft' | 'reviewed';
}

export interface AdditivePermissionCatalogView {
  readonly version: string;
  readonly checkedOn: string;
  readonly status: 'draft' | 'reviewed';
  readonly categories: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly reviewStatus: 'draft' | 'reviewed';
  }[];
  readonly typeGrants: readonly { readonly categoryId: string; readonly description: string }[];
  readonly rows: readonly AdditivePermissionCatalogRow[];
  readonly calculationBases: readonly {
    readonly id: string;
    readonly calculatedAs: string;
  }[];
  readonly purposes: readonly {
    readonly name: string;
    readonly subClasses: readonly string[];
  }[];
}

export interface AdditivePermissionEvaluationInput {
  readonly catalog: AdditivePermissionCatalogView;
  readonly rule: RuleTraceMetadata;
  // Category id the user or reviewer has confirmed; screening candidates are not enough.
  readonly confirmedCategoryId?: string | undefined;
  readonly additiveCodeNumber?: string | undefined;
  readonly technologicalPurpose?: string | undefined;
  readonly foodState?: AdditivePermissionFoodState | undefined;
  readonly sourceStatus: AdditiveSourceStatus;
  readonly gmpConfirmed?: boolean | undefined;
  readonly finalConcentration?: {
    readonly value: string;
    readonly unit: 'mg/kg' | 'mg/L';
    readonly calculatedAs?: string | undefined;
  } | undefined;
  readonly evidence?: { readonly reference: string; readonly sourceDate: string } | undefined;
  // Retained for older callers; missing user-source details do not gate the calculation.
  readonly concentrationProvenanceComplete?: boolean | undefined;
  readonly sourcePath?: readonly string[] | undefined;
}

export type AdditivePermissionReviewReason =
  | 'RULE_BELOW_PROVISION_CONFIDENCE'
  | 'CATALOG_NOT_REVIEWED'
  | 'CATEGORY_NOT_CONFIRMED'
  | 'CATEGORY_NOT_IN_CATALOG'
  | 'ADDITIVE_IDENTITY_MISSING'
  | 'PURPOSE_MISSING'
  | 'PURPOSE_NOT_IN_SCHEDULE_14'
  | 'FOOD_STATE_MISSING'
  | 'SOURCE_STATUS_NOT_ADDED'
  | 'NO_ROW_IDENTIFIED'
  | 'AMBIGUOUS_ROWS'
  | 'ROW_NOT_REVIEWED'
  | 'ROW_SOURCE_UNVERIFIED'
  | 'ROW_CONDITIONS_NOT_EVALUATED'
  | 'ROW_AGGREGATED_LIMIT'
  | 'GMP_NOT_CONFIRMED'
  | 'CONCENTRATION_MISSING'
  | 'EVIDENCE_MISSING'
  | 'UNIT_MISMATCH'
  | 'CALCULATION_BASIS_MISMATCH';

export interface AdditivePermissionEvaluationValue {
  readonly outcome: 'within_limit' | 'exceeds_limit' | 'permitted_at_gmp' | 'review';
  readonly reasons: readonly AdditivePermissionReviewReason[];
  readonly selectedRowId?: string | undefined;
  readonly categoryId?: string | undefined;
  readonly maximum?: { readonly value: string; readonly unit: string } | undefined;
  readonly conditions: readonly string[];
}

export interface MassQuantity {
  readonly value: string;
  readonly unit: MassUnit;
}

export type DirectAdditiveUse = 'added' | 'processingAid' | 'unknown';

export interface IngredientLine {
  readonly id: string;
  readonly kind: 'ingredient';
  readonly ingredientId: string;
  readonly quantity: MassQuantity;
  readonly additiveUse?: DirectAdditiveUse;
}

export interface FormulationLine {
  readonly id: string;
  readonly kind: 'formulation';
  readonly formulationId: string;
  readonly quantity: MassQuantity;
}

export type FormulationComponent = IngredientLine | FormulationLine;

export type UnquantifiedFormulationComponent =
  | { readonly id: string; readonly kind: 'ingredient'; readonly ingredientId: string; readonly additiveUse?: DirectAdditiveUse; readonly unit?: MassUnit }
  | { readonly id: string; readonly kind: 'formulation'; readonly formulationId: string; readonly unit?: MassUnit };

export interface IncompleteRecipeLines {
  readonly unquantifiedLines: readonly UnquantifiedFormulationComponent[];
  readonly lineOrder: readonly string[];
}

export interface SupplierCompositionEvidence {
  readonly coverage: 'partial' | 'complete';
  readonly specification?: { readonly reference: string; readonly sourceDate: string };
  readonly unquantifiedComponents: readonly UnquantifiedFormulationComponent[];
  readonly lineOrder?: readonly string[];
}

export interface Formulation {
  readonly id: string;
  readonly lines: readonly FormulationComponent[];
  readonly supplierComposition?: SupplierCompositionEvidence;
  readonly incompleteRecipeLines?: IncompleteRecipeLines | undefined;
}

export interface ExpandedIngredient {
  readonly ingredientId: string;
  readonly mass: MassQuantity;
  readonly sourcePath: readonly string[];
  readonly additiveUse?: DirectAdditiveUse;
}

export interface IngoingIngredientPercentage {
  readonly ingredientId: string;
  readonly mass: MassQuantity;
  readonly percentage: string;
  readonly sourcePath: readonly string[];
}

export interface ProcessMassChange {
  readonly id: string;
  readonly kind: 'addition' | 'gain' | 'loss';
  readonly mass?: MassQuantity;
  readonly description?: string;
  readonly material?: 'water' | 'other';
}

export interface ProcessMassProfile {
  readonly changes: readonly ProcessMassChange[];
  readonly declaredFinalMass?: MassQuantity;
  readonly complete?: boolean;
  readonly entryMethod?: 'finalMass' | 'changes';
}

export type ProcessMassBalance =
  | {
      readonly status: 'review_required';
      readonly reason: 'PROCESS_MASS_PROFILE_MISSING' | 'PROCESS_MASS_PROFILE_INCOMPLETE' | 'PROCESSING_EFFECTS_UNSUPPORTED';
      readonly ingoingMass: MassQuantity;
    }
  | {
      readonly status: 'calculated';
      readonly ingoingMass: MassQuantity;
      readonly finalMass: MassQuantity;
      readonly yieldPercentage: string;
      readonly changes: readonly ProcessMassChange[];
    };

export type AdditiveConcentrationOutputUnit = 'mg/kg' | 'mg/L';

export interface AdditiveDensityEvidence {
  readonly gramsPerMillilitre: string;
  readonly evidenceReference: string;
  readonly sourceDate: string;
}

export type AdditiveConcentrationReviewReason =
  | 'ADDITIVE_CODE_MISSING'
  | 'FOOD_STATE_MISSING'
  | 'PROCESS_MASS_PROFILE_MISSING'
  | 'PROCESS_MASS_PROFILE_INCOMPLETE'
  | 'PROCESSING_EFFECTS_UNSUPPORTED'
  | 'NO_MATCHING_SOURCE'
  | 'SOURCE_IDENTITY_MISSING'
  | 'SOURCE_NOT_ADDED'
  | 'CONCENTRATION_MISSING'
  | 'EVIDENCE_MISSING'
  | 'BASIS_NOT_SUPPORTED'
  | 'CALCULATION_BASIS_CONFLICT'
  | 'COMPOUND_ADDITIVES_NOT_PROPAGATED'
  | 'FORMULATION_AMOUNTS_MISSING'
  | 'ADDITIVE_COVERAGE_INCOMPLETE'
  | 'COMPOUND_ADDITIVE_EVIDENCE_OVERLAP'
  | 'INGREDIENT_DENSITY_MISSING'
  | 'FINAL_DENSITY_MISSING';

export interface AdditiveConcentrationContribution {
  readonly sourceId: string;
  readonly ingredientId: string;
  readonly sourcePath: readonly string[];
  readonly ingredientMass: MassQuantity;
  readonly additiveMilligrams: string;
  readonly calculatedAs?: string | undefined;
  readonly evidenceReference: string;
  readonly evidenceDate: string;
}

export interface AdditiveFinalConcentrationInput {
  readonly additiveCodeNumber?: string | undefined;
  readonly foodState?: AdditivePermissionFoodState | undefined;
  readonly outputUnit: AdditiveConcentrationOutputUnit;
  readonly ingredients: readonly ExpandedIngredient[];
  readonly sourcesByIngredient: ReadonlyMap<string, readonly IngredientAdditiveSource[]>;
  readonly directSourceIdByIngredient?: ReadonlyMap<string, string>;
  readonly processBalance: ProcessMassBalance;
  readonly ingredientDensities?: ReadonlyMap<string, AdditiveDensityEvidence> | undefined;
  readonly finalDensity?: AdditiveDensityEvidence | undefined;
}

export type AdditiveFinalConcentration =
  | {
      readonly status: 'review_required';
      readonly reasons: readonly AdditiveConcentrationReviewReason[];
      readonly detail: readonly string[];
    }
  | {
      readonly status: 'calculated';
      readonly additiveCodeNumber: string;
      readonly foodState: AdditivePermissionFoodState;
      readonly value: string;
      readonly unit: AdditiveConcentrationOutputUnit;
      readonly totalAdditiveMilligrams: string;
      readonly finalMass: MassQuantity;
      readonly yieldPercentage: string;
      readonly finalDensity?: AdditiveDensityEvidence;
      // Set only when every contributing source states the same basis; otherwise absent.
      readonly calculatedAs?: string;
      readonly contributions: readonly AdditiveConcentrationContribution[];
      readonly provenanceWarnings: readonly string[];
    };

export type AdditiveAggregateReviewReason =
  | 'RULE_BELOW_PROVISION_CONFIDENCE'
  | 'PURPOSE_NOT_CONFIRMED'
  | 'COLOUR_CLASS_NOT_CONFIRMED'
  | 'FOOD_KIND_NOT_CONFIRMED'
  | 'LIMIT_MISSING'
  | 'LIMIT_NOT_REVIEWED'
  | 'LIMIT_NOT_POSITIVE'
  | 'GMP_NOT_CONFIRMED'
  | 'CONCENTRATION_MISSING'
  | 'EVIDENCE_MISSING'
  | 'UNIT_MISMATCH'
  | 'CALCULATION_BASIS_MISMATCH';

export interface AdditiveAggregateConcentration {
  readonly value: string;
  readonly unit: AdditiveConcentrationOutputUnit;
  readonly calculatedAs?: string | undefined;
}

export interface AdditiveAggregateMemberBase {
  readonly id: string;
  readonly additiveCodeNumber?: string | undefined;
  readonly concentration?: AdditiveAggregateConcentration | undefined;
  readonly evidence?: { readonly reference: string; readonly sourceDate: string } | undefined;
  // The "calculated as" basis the permission row requires, when it names one.
  readonly requiredCalculatedAs?: string | undefined;
  readonly sourcePath?: readonly string[] | undefined;
}

export interface AdditiveMixtureMember extends AdditiveAggregateMemberBase {
  // Person-confirmed: does this additive perform the evaluated technological purpose in this food?
  readonly performsPurpose?: boolean | undefined;
  readonly gmpConfirmed?: boolean | undefined;
  readonly limit?:
    | { readonly type: 'GMP' }
    | { readonly type: 'maximum'; readonly value: string; readonly unit: AdditiveConcentrationOutputUnit }
    | undefined;
  readonly limitReviewed?: boolean | undefined;
  readonly rowId?: string | undefined;
}

export interface AdditiveColourMember extends AdditiveAggregateMemberBase {
  // Person-confirmed: is this a colouring permitted to a maximum level (not GMP) in this food?
  readonly colourPermittedToMaximumLevel?: boolean | undefined;
}

export interface AdditiveMixtureEvaluationInput {
  readonly rule: RuleTraceMetadata;
  readonly technologicalPurpose: string;
  readonly members: readonly AdditiveMixtureMember[];
}

export interface AdditiveColourLimit {
  readonly value: string;
  readonly unit: AdditiveConcentrationOutputUnit;
}

export interface AdditiveColourAggregateInput {
  readonly rule: RuleTraceMetadata;
  // Person-confirmed: a beverage uses the beverage limit; any other food uses the other-food limit.
  readonly foodKind?: 'beverage' | 'otherFood' | undefined;
  // Supplied from versioned rule data, not hard-coded in the engine.
  readonly limits: { readonly beverage: AdditiveColourLimit; readonly otherFood: AdditiveColourLimit };
  readonly members: readonly AdditiveColourMember[];
}

export interface AdditiveAggregateContributor {
  readonly id: string;
  readonly additiveCodeNumber?: string;
  readonly rowId?: string;
  readonly concentration: string;
  readonly unit: AdditiveConcentrationOutputUnit;
  readonly maximum?: string;
  readonly proportion?: string;
}

export interface AdditiveAggregateEvaluationValue {
  readonly outcome: 'within_limit' | 'exceeds_limit' | 'review' | 'not_applicable';
  readonly reasons: readonly { readonly memberId?: string; readonly reason: AdditiveAggregateReviewReason }[];
  readonly contributors: readonly AdditiveAggregateContributor[];
  readonly excluded: readonly { readonly id: string; readonly why: string }[];
  // Mixture: sum of proportions (display value, rounded). Colour: total in the limit unit.
  readonly total?: string;
  readonly limit?: string;
  readonly unit?: AdditiveConcentrationOutputUnit;
}

export type AdditivePresencePathReason =
  | 'RULE_BELOW_PROVISION_CONFIDENCE'
  | 'SOURCE_STATUS_UNKNOWN'
  | 'INFANT_FORMULA_NOT_CONFIRMED'
  | 'INFANT_FORMULA_EXCLUDED'
  | 'NOT_CONFIRMED_PERMITTED_ADDITIVE'
  | 'CONCENTRATION_MISSING'
  | 'EVIDENCE_MISSING'
  | 'CEILING_MISSING'
  | 'CEILING_BASIS_NOT_CONFIRMED'
  | 'UNIT_MISMATCH'
  | 'PROCESSING_AID_CONDITIONS_UNCONFIRMED'
  | 'PROCESSING_AID_PERMISSION_NOT_MAPPED';

export interface AdditivePresencePathInput {
  readonly rule: RuleTraceMetadata;
  readonly sourceStatus: AdditiveSourceStatus;
  readonly additiveCodeNumber?: string | undefined;
  // Person-confirmed: is the food an infant formula product? Carry-over is not available for one.
  readonly infantFormulaProduct?: boolean | undefined;
  // Person-confirmed: is the substance permitted for use as a food additive (see the permission catalog)?
  readonly permittedAsFoodAdditive?: boolean | undefined;
  readonly finalConcentration?: { readonly value: string; readonly unit: AdditiveConcentrationOutputUnit } | undefined;
  // Level the raw material or ingredient would introduce under proper technological conditions and GMP.
  readonly carryOverCeiling?: {
    readonly value: string;
    readonly unit: AdditiveConcentrationOutputUnit;
    readonly basisConfirmed?: boolean | undefined;
  } | undefined;
  readonly evidence?: { readonly reference: string; readonly sourceDate: string } | undefined;
  readonly processingAidFacts?: {
    readonly usedDuringProcessing?: boolean | undefined;
    readonly performsPurposeInFinalFood?: boolean | undefined;
    readonly identifiedInDefinitionList?: boolean | undefined;
  } | undefined;
  readonly sourcePath?: readonly string[] | undefined;
}

export interface AdditivePresencePathValue {
  readonly path: 'added' | 'carryOver' | 'processingAid' | 'unknown';
  readonly outcome: 'within_carry_over_level' | 'exceeds_carry_over_level' | 'review' | 'not_applicable';
  readonly reasons: readonly AdditivePresencePathReason[];
  readonly checklist?: readonly { readonly condition: string; readonly state: 'confirmed' | 'not met' | 'not confirmed' }[];
}

export type PrescribedNameCohortId = 'formulated_caffeinated_beverage' | 'food_for_infants';

export interface PrescribedNameRuleView {
  readonly id: string;
  readonly cohort: PrescribedNameCohortId;
  readonly kind: 'prescribed_name' | 'name_linked_requirement' | 'no_prescribed_name_identified';
  readonly provision: string;
  readonly mappingConfidence: MappingConfidence;
  readonly labelTextTerms: readonly string[];
  readonly ingredientTerms: readonly string[];
  readonly triggerSummary: string;
  readonly exclusions: readonly string[];
  readonly requiredFacts: readonly string[];
  readonly requirement: string;
  readonly reviewStatus: 'draft' | 'reviewed';
}

export type PrescribedNameCandidateReason =
  | 'COHORT_NOT_CONFIRMED'
  | 'COHORT_UNSUPPORTED'
  | 'NO_RULES_FOR_COHORT'
  | 'NO_TERM_MATCH'
  | 'RULES_DRAFT';

export interface PrescribedNameCandidateInput {
  readonly rule: RuleTraceMetadata;
  readonly catalogRules: readonly PrescribedNameRuleView[];
  // Person-confirmed cohorts only. A proposed name never infers a cohort.
  readonly confirmedCohorts?: readonly string[] | undefined;
  readonly proposedName?: string | undefined;
  readonly labelTexts?: readonly string[] | undefined;
  readonly ingredientNames?: readonly string[] | undefined;
  readonly sourcePath?: readonly string[] | undefined;
}

export interface PrescribedNameCandidateMatch {
  readonly ruleId: string;
  readonly cohort: PrescribedNameCohortId;
  readonly kind: PrescribedNameRuleView['kind'];
  readonly provision: string;
  readonly mappingConfidence: MappingConfidence;
  readonly matchedTerms: readonly string[];
  readonly triggerSummary: string;
  readonly requirement: string;
  readonly requiredFacts: readonly string[];
  readonly exclusions: readonly string[];
  readonly needsCompositionCheck: boolean;
}

export interface PrescribedNameCandidateValue {
  readonly outcome: 'candidates' | 'no_rule_identified' | 'review';
  readonly reasons: readonly PrescribedNameCandidateReason[];
  readonly candidates: readonly PrescribedNameCandidateMatch[];
  readonly noPrescribedNameStatements: readonly { readonly ruleId: string; readonly provision: string; readonly triggerSummary: string }[];
}

export type InfantSweetenedReason =
  | 'COHORT_NOT_CONFIRMED'
  | 'RULE_NOT_APPROVED'
  | 'RULE_BELOW_PROVISION_CONFIDENCE'
  | 'SUGARS_MISSING'
  | 'SUGARS_BASIS_NOT_CONFIRMED'
  | 'EVIDENCE_MISSING'
  | 'NAME_MISSING';

export interface InfantSweetenedWordInput {
  readonly rule: RuleTraceMetadata;
  // True only when the catalog rule has reviewStatus 'reviewed'.
  readonly ruleApproved: boolean;
  readonly confirmedCohorts?: readonly string[] | undefined;
  // Total monosaccharides and disaccharides from added sugars, honey and native bee honey, g/100 g.
  readonly addedSugarsPer100g?: string | undefined;
  readonly sugarsBasisConfirmed?: boolean | undefined;
  readonly evidence?: { readonly reference: string; readonly sourceDate: string } | undefined;
  readonly proposedName?: string | undefined;
  readonly sourcePath?: readonly string[] | undefined;
}

export interface InfantSweetenedWordValue {
  readonly outcome: 'word_required_present' | 'word_required_missing' | 'word_not_required' | 'review';
  readonly thresholdPer100g: '4';
  readonly exceedsThreshold?: boolean;
  readonly wordInName?: boolean;
  readonly reasons: readonly InfantSweetenedReason[];
}

// Person-entered facts for the additive and prescribed-name checks. Nothing here is inferred.
export interface ProductAdditiveNameInputs {
  readonly confirmedCohorts: readonly PrescribedNameCohortId[];
  readonly additiveCategoryId?: string | undefined;
  readonly outputUnit?: AdditiveConcentrationOutputUnit | undefined;
  readonly noProcessMassChangeConfirmed?: boolean | undefined;
  readonly finalDensity?: AdditiveDensityEvidence | undefined;
  readonly gmpConfirmed?: boolean | undefined;
  readonly addedSugarsPer100g?: string | undefined;
  readonly sugarsBasisConfirmed?: boolean | undefined;
  readonly evidence?: { readonly reference: string; readonly sourceDate: string } | undefined;
}

// CLAIM-006. A person's own classification of a claim. 'not_code_regulated' covers claims such
// as 'natural' that the Code does not regulate (CLAIM-005). Nothing classifies claim text for them.
export type ClaimClassification =
  | 'nutrition_content'
  | 'comparative'
  | 'health'
  | 'not_code_regulated';

// A claim exactly as the person typed it. `classification` is absent until a person sets it, and
// `supportedClaimId` (a claim-rule id, added in C4) may only accompany a nutrition content claim.
export interface LabelClaim {
  readonly id: string;
  readonly text: string;
  // Links a claim check to one detected occurrence without taking ownership of its source text.
  readonly sourceCandidateKey?: string | undefined;
  readonly classification?: ClaimClassification | undefined;
  readonly classificationConfirmed?: boolean | undefined;
  readonly supportedClaimId?: string | undefined;
  // Entered figure for the linked rule's nutrient, in the rule's unit.
  readonly nutrientAmount?: ClaimQuantityView | undefined;
  readonly evidence?: { readonly reference: string; readonly sourceDate: string } | undefined;
}

export type ClaimCandidateResolution = 'claim' | 'not_claim' | 'unsure';

export interface LabelClaimCandidateDecision {
  readonly candidateKey: string;
  readonly text: string;
  readonly location: string;
  readonly resolution: ClaimCandidateResolution;
}

// Product-level claims are retained for existing records; new claims belong to a Label draft.
export type ProductClaim = LabelClaim;

// Product-level facts shared by every claim on a product. Nothing here is inferred.
export interface ProductClaimFacts {
  readonly foodForm?: 'liquid' | 'solid' | undefined;
  readonly formOfFoodConfirmed?: boolean | undefined;
  readonly servingConfirmed?: boolean | undefined;
  readonly prohibitedContexts?: ClaimProhibitedContexts | undefined;
}

export interface ClaimQuantityView {
  readonly value: string;
  readonly unit: string;
}

// The parts of a claim rule record (packages/rules ClaimRule) the evaluator reads.
export interface ClaimRuleView {
  readonly id: string;
  readonly claimName: string;
  readonly descriptor: string;
  readonly permittedWording: readonly string[];
  readonly comparison: 'atMost' | 'atLeast';
  readonly basis: 'per100ByFoodForm' | 'perServing';
  readonly limits: {
    readonly liquid?: ClaimQuantityView;
    readonly solid?: ClaimQuantityView;
    readonly perServing?: ClaimQuantityView;
  };
  readonly generalCondition?: { readonly text: string; readonly minimumPerServing: ClaimQuantityView };
  readonly provision: string;
}

export type ClaimReason =
  | 'RULE_NOT_APPROVED'
  | 'RULE_BELOW_PROVISION_CONFIDENCE'
  | 'CLAIM_NOT_LINKED_TO_RULE'
  | 'CLASSIFICATION_NOT_CONFIRMED'
  | 'CLASSIFICATION_NOT_NUTRITION_CONTENT'
  | 'WORDING_NOT_PERMITTED'
  | 'EXCLUSIONS_NOT_CONFIRMED'
  | 'FOOD_FORM_MISSING'
  | 'FORM_OF_FOOD_NOT_CONFIRMED'
  | 'SERVING_NOT_CONFIRMED'
  | 'AMOUNT_MISSING'
  | 'UNIT_MISMATCH'
  | 'EVIDENCE_MISSING'
  | 'PROHIBITED_CONTEXT'
  | 'PROTEIN_INFANT_CONTEXT_UNRESOLVED'
  | 'COMPARATIVE_REVIEW_ONLY'
  | 'HEALTH_REVIEW_ONLY'
  | 'NOT_CODE_REGULATED_NOT_ASSESSED'
  | 'NUTRITION_CLAIM_UNSUPPORTED';

export type ClaimConditionStatus = 'MET' | 'NOT_MET' | 'REVIEW' | 'NOT_APPLICABLE';

export interface ClaimConditionItem {
  readonly id: string;
  readonly label: string;
  readonly status: ClaimConditionStatus;
  readonly detail: string;
  readonly reason?: ClaimReason;
}

export interface ClaimEvaluationInput {
  readonly rule: RuleTraceMetadata;
  // True only when the claim rule has reviewStatus 'reviewed'.
  readonly ruleApproved: boolean;
  readonly claimRule: ClaimRuleView;
  readonly claim: LabelClaim;
  // Person-confirmed: liquid or solid food (Schedule 4 conditions differ). Never inferred.
  readonly foodForm?: 'liquid' | 'solid' | undefined;
  // Person-confirmed: the figures are for the form of the food required by Standard 1.2.7-7.
  readonly formOfFoodConfirmed?: boolean | undefined;
  // Person-confirmed serving size, needed for per-serving conditions.
  readonly servingConfirmed?: boolean | undefined;
  // Average amount per 100 mL/100 g, or per serving, matching the rule basis.
  readonly nutrientAmount?: { readonly value: string; readonly unit: string } | undefined;
  readonly evidence?: { readonly reference: string; readonly sourceDate: string } | undefined;
  // Person-confirmed: no prohibited context (for example infant formula, kava, alcohol) applies.
  readonly exclusionsConfirmedNotApplicable?: boolean | undefined;
  readonly sourcePath?: readonly string[] | undefined;
}

// Person answers to the contexts in Standard 1.2.7-4. true means the context applies;
// undefined means not yet answered, which is never treated as "does not apply".
export interface ClaimProhibitedContexts {
  readonly infantFormulaProduct?: boolean | undefined;
  readonly kava?: boolean | undefined;
  readonly alcoholAbove1_15Percent?: boolean | undefined;
}

// Input for routing any claim. `claimRule` is absent when no supported rule exists for the claim.
export type ClaimRoutingInput = Omit<
  ClaimEvaluationInput,
  'claimRule' | 'exclusionsConfirmedNotApplicable'
> & {
  readonly claimRule?: ClaimRuleView | undefined;
  readonly prohibitedContexts?: ClaimProhibitedContexts | undefined;
};

export interface ClaimEvaluationValue {
  readonly outcome: 'conditions_met' | 'condition_not_met' | 'review';
  readonly claimText: string;
  readonly checklist: readonly ClaimConditionItem[];
  readonly blockingConditionIds: readonly string[];
  readonly reasons: readonly ClaimReason[];
}

export const optionalNutrientIds = [
  'availableCarbohydrate', 'unavailableCarbohydrate', 'dietaryFibre', 'organicAcids',
  'alcohol', 'polyols', 'erythritol', 'glycerol', 'dAllulose', 'isomalt', 'lactitol',
  'maltitol', 'mannitol', 'polydextrose', 'sorbitol', 'dTagatose', 'xylitol',
] as const;
export type OptionalNutrientId = (typeof optionalNutrientIds)[number];

export const additionalNutrientIds = [
  ...optionalNutrientIds,
  'transFat', 'monounsaturatedFat', 'polyunsaturatedFat', 'cholesterol', 'potassium',
  'lactose', 'galactose', 'omega3', 'omega6', 'omega9', 'alphaLinolenicAcid',
  'docosahexaenoicAcid', 'eicosapentaenoicAcid', 'phytosterols', 'phytostanols',
  'phytosterolEsters', 'phytostanolEsters', 'totalPlantSterolEquivalents',
  'water', 'ash', 'starch', 'availableSugars', 'availableOligosaccharides', 'glycogen',
  'maltodextrins', 'caffeine', 'taurine', 'glucuronolactone', 'inositol',
  'vitaminA', 'thiamin', 'riboflavin', 'niacin', 'folate', 'vitaminB6', 'vitaminB12',
  'biotin', 'pantothenicAcid', 'vitaminC', 'vitaminD', 'vitaminE', 'vitaminK',
  'calcium', 'chromium', 'copper', 'iodine', 'iron', 'magnesium', 'manganese',
  'molybdenum', 'phosphorus', 'selenium', 'zinc',
] as const;
export type AdditionalNutrientId = (typeof additionalNutrientIds)[number];
export const nutrientIds = [
  'protein', 'fat', 'saturatedFat', 'carbohydrate', 'sugars', 'sodium',
  ...additionalNutrientIds,
] as const;
export type NutrientId = (typeof nutrientIds)[number];

export type NutrientUnit = 'g/100g' | 'mg/100g' | 'ug/100g';
export type VolumeNutrientUnit = 'g/100mL' | 'mg/100mL' | 'ug/100mL';

export const requiredNutrientExpressions: Readonly<Partial<Record<NutrientId, string>>> = {
  vitaminA: 'retinolEquivalents',
  niacin: 'niacinExcludingTryptophan',
  vitaminB6: 'pyridoxine',
  vitaminB12: 'cyanocobalamin',
  vitaminC: 'ascorbicAndDehydroascorbicAcid',
  vitaminD: 'cholecalciferol',
  vitaminE: 'alphaTocopherolEquivalents',
  vitaminK: 'phylloquinone',
};

export type NutrientEvidenceType =
  | 'supplier'
  | 'analysis'
  | 'database'
  | 'calculated'
  | 'productLabel'
  | 'user';

export interface NutrientEvidence {
  readonly value: string;
  readonly unit: NutrientUnit;
  readonly sourceId: string;
  readonly sourceDate: string;
  readonly evidenceType: NutrientEvidenceType;
  readonly method?: string;
  readonly expression?: string;
}

export type VolumeNutrientEvidence = Omit<NutrientEvidence, 'unit'> & {
  readonly unit: VolumeNutrientUnit;
};

export interface IngredientNutrientProfile {
  readonly ingredientId: string;
  readonly values: Partial<Record<NutrientId, NutrientEvidence>>;
}

export interface IngredientNutrientInput {
  readonly ingredient: ExpandedIngredient;
  readonly profile?: IngredientNutrientProfile;
}

export interface NutrientContributionSource {
  readonly sourcePath: readonly string[];
  readonly sourceId: string;
  readonly sourceDate: string;
  readonly evidenceType: NutrientEvidenceType;
  readonly method?: string;
  readonly expression?: string;
}

export interface AggregatedNutrient {
  readonly nutrient: NutrientId;
  readonly value: string;
  readonly unit: NutrientUnit;
  readonly sources: readonly NutrientContributionSource[];
}

export type NutrientAggregationResult =
  | {
      readonly status: 'review_required';
      readonly reason: 'MISSING_NUTRIENT_EVIDENCE';
      readonly missing: readonly {
        readonly ingredientId: string;
        readonly sourcePath: readonly string[];
        readonly nutrient: NutrientId;
      }[];
    }
  | {
      readonly status: 'review_required';
      readonly reason: 'INCOMPATIBLE_NUTRIENT_EXPRESSION';
      readonly missing: readonly {
        readonly ingredientId: string;
        readonly sourcePath: readonly string[];
        readonly nutrient: NutrientId;
        readonly expectedExpression: string;
        readonly actualExpression?: string;
      }[];
    }
  | {
      readonly status: 'review_required';
      readonly reason: 'INSUFFICIENT_NUTRIENT_PRECISION';
      readonly missing: readonly {
        readonly ingredientId: string;
        readonly sourcePath: readonly string[];
        readonly nutrient: NutrientId;
      }[];
    }
  | {
      readonly status: 'calculated';
      readonly basis: 'ingoing';
      readonly totalMass: MassQuantity;
      readonly nutrients: readonly AggregatedNutrient[];
    };

export type EnergyComponentCategory =
  | 'alcohol'
  | 'availableCarbohydrate'
  | 'unavailableCarbohydrate'
  | 'fat'
  | 'protein'
  | 'dAllulose'
  | 'erythritol'
  | 'glycerol'
  | 'isomalt'
  | 'lactitol'
  | 'maltitol'
  | 'mannitol'
  | 'organicAcids'
  | 'polydextrose'
  | 'sorbitol'
  | 'dTagatose'
  | 'xylitol';

export interface EnergyFactor {
  readonly value: string;
  readonly unit: 'kJ/g';
  readonly clause: 'S11-2(2)' | 'S11-2(3)';
}

export interface EnergyFactorSet {
  readonly id: string;
  readonly compilation: string;
  readonly effectiveDate: string;
  readonly sourceUrl: string;
  readonly factors: Partial<Record<EnergyComponentCategory, EnergyFactor>>;
}

export interface EnergyComponentInput {
  readonly id: string;
  readonly category?: EnergyComponentCategory;
  readonly mappingStatus: 'resolved' | 'review_required';
  readonly quantity?: string;
  readonly unit: NutrientUnit;
  readonly source?: NutrientContributionSource;
}

export type EnergyReviewReason =
  | 'MISSING_FACTOR_SET'
  | 'INCOMPLETE_COMPONENT_DATA'
  | 'NO_COMPONENTS'
  | 'MISSING_FOOD_STATE'
  | 'UNCLASSIFIED_COMPONENT'
  | 'MISSING_COMPONENT_QUANTITY'
  | 'MISSING_COMPONENT_SOURCE'
  | 'COMPONENT_MAPPING_REVIEW'
  | 'MISSING_ENERGY_FACTOR';

export type Schedule11EnergyResult =
  | {
      readonly status: 'review_required';
      readonly reasons: readonly {
        readonly code: EnergyReviewReason;
        readonly componentId?: string;
        readonly category?: EnergyComponentCategory;
      }[];
    }
  | {
      readonly status: 'calculated';
      readonly foodState: FoodState;
      readonly energyKjPer100g: string;
      readonly rule: {
        readonly id: string;
        readonly compilation: string;
        readonly effectiveDate: string;
        readonly sourceUrl: string;
        readonly clause: 'S11-2(1)';
      };
      readonly contributions: readonly {
        readonly componentId: string;
        readonly category: EnergyComponentCategory;
        readonly quantity: string;
        readonly factor: EnergyFactor;
        readonly contributionKjPer100g: string;
        readonly source: NutrientContributionSource;
      }[];
    };

export type ResultStatus =
  | 'PASS'
  | 'FAIL'
  | 'WARNING'
  | 'REVIEW REQUIRED'
  | 'INFORMATIONAL';

export type ApplicationMode =
  | 'APPLIED'
  | 'CANDIDATE'
  | 'CONTEXT'
  | 'UNDETERMINABLE';

export type MappingConfidence =
  | 'Provision'
  | 'Standard'
  | 'Instrument'
  | 'Guidance-only'
  | 'Unmapped';

export interface RuleTraceMetadata {
  readonly id: string;
  readonly name: string;
  readonly instrument: string;
  readonly provision: string;
  readonly sourceUrl: string;
  readonly jurisdiction: string;
  readonly effectiveFrom: string;
  readonly effectiveTo?: string;
  readonly version: string;
  readonly mappingConfidence: MappingConfidence;
}

export interface EvaluationInputTrace {
  readonly name: string;
  readonly value: string;
  readonly unit?: string;
  readonly sourceId: string;
  readonly sourceDate: string;
  readonly sourcePath: readonly string[];
}

export interface ProvisionalCaffeineRule {
  readonly trace: RuleTraceMetadata;
  readonly reviewStatus: 'draft' | 'reviewed';
  readonly checkedOn: string;
  readonly minimumMgPerL: string;
  readonly maximumMgPerL: string;
  readonly transition: {
    readonly starts: string;
    readonly ends: string;
    readonly sourceUrl: string;
    readonly note: string;
  };
}

export interface ProvisionalCaffeineInput {
  readonly rule: ProvisionalCaffeineRule;
  readonly evaluationDate: string;
  readonly classification: {
    readonly beverage: ProductClassificationFact;
    readonly flavoured: ProductClassificationFact;
    readonly nonAlcoholic: ProductClassificationFact;
    readonly containsCaffeine: ProductClassificationFact;
    readonly mentalPerformancePurpose: ProductClassificationFact;
  };
  readonly concentration?: {
    readonly value?: string;
    readonly unit: 'mg/L';
    readonly foodState: 'readyToDrinkAsSold' | 'other' | 'unknown';
    readonly completeness: 'complete' | 'unknown' | 'conflicting';
    readonly evidence: readonly EvaluationInputTrace[];
    readonly issues?: readonly string[];
  };
}

export interface ProvisionalCaffeineResult {
  readonly status: 'WITHIN RANGE' | 'OUTSIDE RANGE' | 'NOT APPLICABLE' | 'REVIEW REQUIRED';
  readonly resultBasis: 'provisional' | 'unresolved';
  readonly ruleReviewStatus: ProvisionalCaffeineRule['reviewStatus'];
  readonly rule: RuleTraceMetadata;
  readonly evaluationDate: string;
  readonly inputs: readonly EvaluationInputTrace[];
  readonly explanation: string;
  readonly limitations: readonly string[];
  readonly nonCertificationStatement: 'This result assists review and does not certify legal compliance.';
}

interface EngineResultBase<T> {
  readonly title: string;
  readonly whatWasChecked: string;
  readonly rule: RuleTraceMetadata;
  readonly inputs: readonly EvaluationInputTrace[];
  readonly explanation: string;
  readonly suggestedAction?: string;
  readonly value?: T;
  readonly nonCertificationStatement: 'This result assists review and does not certify legal compliance.';
}

export type EngineResult<T> = EngineResultBase<T> & (
  | {
      readonly status: 'PASS' | 'FAIL' | 'WARNING' | 'REVIEW REQUIRED';
      readonly applicationMode: 'APPLIED';
    }
  | {
      readonly status: 'REVIEW REQUIRED';
      readonly applicationMode: 'CANDIDATE' | 'UNDETERMINABLE';
    }
  | {
      readonly status: 'INFORMATIONAL';
      readonly applicationMode: 'CONTEXT';
    }
);

export type EngineStatus = EngineResult<unknown>['status'];

// On-screen review material only (ADR-006). Deliberately has no `status` field and is not an
// EngineResult, so a preview cannot be passed where an official result is expected.
export interface IllustrativeResult<T> {
  readonly officialStatus: EngineStatus;
  readonly eligible: boolean;
  readonly illustrativeStatus?: 'PASS' | 'FAIL' | 'WARNING';
  readonly liftedGates: readonly string[];
  readonly blockedBy: readonly string[];
  readonly note: string;
  readonly trace?: EngineResult<T>;
  readonly statement: string;
}

export type AllergenEvidenceStatus =
  | 'present'
  | 'absent'
  | 'unknown'
  | 'exemption_review'
  | 'conflict';

export type AllergenSourceKind =
  | 'ingredient'
  | 'additive'
  | 'carrier'
  | 'processingAid';

export interface AllergenEvidenceSource {
  readonly id: string;
  readonly subjectId: string;
  readonly kind: AllergenSourceKind;
  readonly sourceId: string;
  readonly sourceDate: string;
  readonly sourceType?: NutrientEvidenceType;
  readonly sourcePath: readonly string[];
  readonly assessments: Readonly<Record<string, AllergenEvidenceStatus>>;
}

export interface AllergenVocabularyEntry {
  readonly id: string;
  readonly ingredientListName: string;
  readonly summaryName: string;
  readonly evaluation?: 'presence' | 'condition-dependent' | 'final-food-concentration';
  readonly conditionNote?: string;
  readonly requiresFinalFoodEvaluation?: boolean;
}

export interface PropagatedAllergen {
  readonly id: string;
  readonly ingredientListName: string;
  readonly summaryName: string;
  readonly sourcePaths: readonly (readonly string[])[];
}

export type AllergenPropagationResult =
  | {
      readonly status: 'review_required';
      readonly reason: 'INCOMPLETE_ALLERGEN_EVIDENCE';
      readonly allergens: readonly PropagatedAllergen[];
      readonly unresolved: readonly {
        readonly sourceId?: string;
        readonly allergenId: string;
        readonly status: AllergenEvidenceStatus | 'missing' | 'final_food_evaluation';
        readonly sourcePath?: readonly string[];
      }[];
    }
  | {
      readonly status: 'propagated';
      readonly allergens: readonly PropagatedAllergen[];
    };

export interface IngredientDeclarationNode {
  readonly ingredientId: string;
  readonly displayName: string;
  readonly nameSourceId: string;
  readonly mass: MassQuantity;
  readonly sourcePath: readonly string[];
  readonly kind: 'atomic' | 'compound';
  readonly compositionStatus: 'complete' | 'review_required' | 'not_applicable';
  readonly children: readonly IngredientDeclarationNode[];
}

export interface OrderedIngredientDeclarationNode extends IngredientDeclarationNode {
  readonly children: readonly OrderedIngredientDeclarationNode[];
}

export type IngredientDeclarationResult =
  | {
      readonly status: 'review_required';
      readonly basis: 'ingoing';
      readonly ingredients: readonly OrderedIngredientDeclarationNode[];
      readonly unresolvedPaths: readonly (readonly string[])[];
    }
  | {
      readonly status: 'ordered';
      readonly basis: 'ingoing';
      readonly ingredients: readonly OrderedIngredientDeclarationNode[];
    };
