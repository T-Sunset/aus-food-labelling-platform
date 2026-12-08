import { compareDecimals, divideDecimals, evaluateClaim, illustrateRoutedClaim, multiplyDecimals, plainDecimal } from '@aus-food/engine';
import type {
  AllergenEvidenceSource,
  ClaimConditionItem,
  ClaimEvaluationValue,
  ClaimQuantityView,
  ClaimRoutingInput,
  EngineResult,
  EvaluationInputTrace,
  IllustrativeResult,
  LabelClaim,
} from '@aus-food/domain';
import type { ProductRecord } from '@aus-food/storage';
import { claimRoutingTrace, claimRuleTrace, claimRules } from './rule-data';
import type { ClaimRuleEntry } from './rule-data';
import { nutritionRows, type BaseNutritionId, type NipDraft } from './nip-draft';
import type { LabelDraft } from './label-draft';

export interface ClaimCheck {
  readonly claim: LabelClaim;
  readonly rule: ClaimRuleEntry | undefined;
  readonly official: EngineResult<ClaimEvaluationValue>;
  readonly nutrition?: ClaimNutrition;
  readonly nipInteraction?: ClaimNipInteraction;
  readonly guidance: readonly ClaimGuidance[];
  // Present only while the per-session illustrative preview is on (ADR-006).
  readonly preview?: IllustrativeResult<ClaimEvaluationValue>;
}

export interface ClaimNipInteraction {
  readonly requiredRows: readonly { readonly id: string; readonly label: string; readonly available: boolean }[];
  readonly message: string;
}

export interface ClaimGuidance {
  readonly id: string;
  readonly message: string;
  readonly action: 'claim' | 'product' | 'none';
}

interface ClaimNutrition {
  readonly amount?: ClaimQuantityView;
  readonly explanation: string;
  readonly inputs: readonly EvaluationInputTrace[];
}

const sugarsNutrient = { id: 'sugars', unit: 'g' } as const;
const claimNutrients: Readonly<Record<string, { readonly id: BaseNutritionId | 'dietaryFibre'; readonly unit: string }>> = {
  'claim.low-energy': { id: 'energy', unit: 'kJ' },
  'claim.low-fat': { id: 'fat', unit: 'g' },
  'claim.low-sugars': sugarsNutrient,
  'claim.low-sodium': { id: 'sodium', unit: 'mg' },
  'claim.good-source-dietary-fibre': { id: 'dietaryFibre', unit: 'g' },
  'claim.good-source-protein': { id: 'protein', unit: 'g' },
};

function claimNutrition(
  product: ProductRecord,
  nutrient: { readonly id: BaseNutritionId | 'dietaryFibre'; readonly unit: string } | undefined,
  basisType: ClaimRuleEntry['basis'],
  nutrition: NipDraft,
): ClaimNutrition {
  const path = [product.id, product.formulationId];
  const unavailable = (reason: string): ClaimNutrition => ({
    explanation: `Nutrition amount unavailable: ${reason}`,
    inputs: [{ name: 'Claim nutrition calculation', value: reason, sourceId: 'saved Product nutrition', sourceDate: 'not supplied', sourcePath: path }],
  });
  if (!nutrient) return unavailable('This rule is not connected to Product nutrition.');
  const form = product.packDetails?.nutritionFoodForm;
  if (!nutrition.asSoldBasisReady || !form) {
    return unavailable('The saved as-sold nutrition basis, food form, recipe or density needs review.');
  }

  if (product.preparation?.enabled) {
    return unavailable('Prepared and combined-food claim nutrition is not connected to this check.');
  }
  if (product.claimFacts?.foodForm && product.claimFacts.foodForm !== form) {
    return unavailable('The saved claim food form conflicts with the Product nutrition food form.');
  }
  if (!nutrition.finishedNutritionSelected && nutrition.conflictingNutrients.includes(nutrient.id)) {
    return unavailable(`The saved ${nutrient.id} mass and volume nutrition figures need review.`);
  }
  let per100g: string | undefined;
  if (nutrient.id === 'dietaryFibre') {
    if (nutrition.finishedNutritionSelected || nutrition.retentionSelected) {
      const result = nutrition.finishedOptionalNutrients.find((entry) => entry.id === nutrient.id)?.result;
      if (result?.status === 'available' && result.unit === 'g/100g') per100g = result.value;
    } else {
      const result = nutrition.optionalNutrients.find((entry) => entry.id === nutrient.id)?.result;
      if (result?.status === 'calculated' && result.nutrients[0]?.unit === 'g/100g') per100g = result.nutrients[0].value;
    }
  } else {
    per100g = nutrition.asSoldPer100g[nutrient.id];
  }
  if (per100g === undefined) {
    return unavailable(`Reliable ${nutrient.id} nutrition is missing or cannot be calculated from the saved recipe.`);
  }
  let multiplier: string;
  let basis: string;
  if (basisType === 'perServing') {
    if (nutrition.asSoldServingMassGrams === undefined) return unavailable('A usable saved serving size is needed.');
    multiplier = nutrition.asSoldServingMassGrams;
    basis = `per serving (${nutrition.servingSize}; ${nutrition.asSoldServingMassGrams} g)`;
  } else if (form === 'liquid') {
    const density = product.packDetails?.nutritionDensity;
    if (!density) return unavailable('Final food density is needed for per 100 mL.');
    multiplier = density.gramsPerMillilitre;
    basis = `per 100 mL using final food density ${density.gramsPerMillilitre} g/mL`;
  } else {
    multiplier = '1';
    basis = 'per 100 g';
  }
  const scaled = multiplyDecimals(per100g, multiplier);
  const value = plainDecimal(basisType === 'perServing' ? divideDecimals(scaled, '100') : scaled);
  if (compareDecimals(per100g, '0') > 0 && value === '0') {
    return unavailable('The nutrient conversion needs greater calculation precision.');
  }
  const method = nutrition.finishedNutritionSelected || (nutrition.retentionSelected && nutrient.id === 'energy')
    ? 'saved finished-food nutrition'
    : nutrition.retentionSelected ? 'saved recipe nutrition and nutrient retention' : 'saved recipe and ingredient nutrition';
  const explanation = `${nutrient.id}: ${value} ${nutrient.unit} ${basis}, calculated from unrounded ${method}.`;
  const inputs: EvaluationInputTrace[] = [{
    name: 'Claim nutrition calculation', value: explanation, sourceId: method, sourceDate: 'not supplied', sourcePath: path,
  }, {
    name: `${nutrient.id} per 100 g before basis conversion`, value: per100g, unit: `${nutrient.unit}/100g`,
    sourceId: method, sourceDate: 'not supplied', sourcePath: path,
  }];
  if (basisType === 'perServing' && nutrition.asSoldServingMassGrams !== undefined) {
    inputs.push({
      name: 'Saved serving mass', value: nutrition.asSoldServingMassGrams, unit: 'g',
      sourceId: 'saved Product serving', sourceDate: 'not supplied', sourcePath: [product.id],
    });
  }
  const density = product.packDetails?.nutritionDensity;
  if (density && (form === 'liquid' || (basisType === 'perServing' && product.packDetails?.servingUnit === 'mL'))) {
    inputs.push({
      name: 'Final food density', value: density.gramsPerMillilitre, unit: 'g/mL',
      sourceId: density.evidenceReference || 'not supplied', sourceDate: density.sourceDate || 'not supplied', sourcePath: [product.id],
    });
  }
  const sourceLabel = nutritionRows.find((row) => row.id === nutrient.id)?.label.trim() ?? nutrient.id;
  for (const source of nutrition.sources.filter((entry) => entry.nutrient === nutrient.id)) {
    inputs.push({
      name: `${nutrient.id} ingredient nutrition (${source.ingoingMass} g ingoing${source.method ? `; ${source.method}` : ''})`,
      value: source.value, unit: source.unit, sourceId: source.sourceId || 'not supplied',
      sourceDate: source.sourceDate || 'not supplied', sourcePath: [product.id, ...source.sourcePath],
    });
  }
  for (const source of nutrition.finishedSources.filter((entry) => entry.nutrient === sourceLabel)) {
    inputs.push({
      name: `${nutrient.id} finished-food nutrition${source.method ? ` (${source.method})` : ''}`,
      value: source.value, unit: source.unit, sourceId: source.sourceId || 'not supplied',
      sourceDate: source.sourceDate || 'not supplied', sourcePath: path,
    });
  }
  for (const source of nutrition.retentionSources.filter((entry) => entry.nutrient === nutrient.id)) {
    inputs.push({
      name: `${nutrient.id} retention (${source.startingMass} g ingoing; ${source.finishedMass} g finished)`,
      value: source.percentage, unit: '%', sourceId: source.sourceId || 'not supplied',
      sourceDate: source.sourceDate || 'not supplied', sourcePath: path,
    });
  }
  return { amount: { value, unit: nutrient.unit }, explanation, inputs };
}

const sugarsClaimNipRows = [
  { id: 'sugars', label: 'Sugars' },
  { id: 'dietaryFibre', label: 'Dietary fibre' },
] as const;
const claimNipRows: Readonly<Record<string, readonly { readonly id: string; readonly label: string }[]>> = {
  'claim.low-energy': [{ id: 'energy', label: 'Energy' }],
  'claim.low-fat': [{ id: 'fat', label: 'Fat, total' }],
  'claim.low-sugars': sugarsClaimNipRows,
  'claim.low-sodium': [
    { id: 'sodium', label: 'Sodium' },
    { id: 'potassium', label: 'Potassium' },
  ],
  'claim.good-source-dietary-fibre': [{ id: 'dietaryFibre', label: 'Dietary fibre' }],
  'claim.good-source-protein': [{ id: 'protein', label: 'Protein' }],
};

function claimNipInteraction(
  rows: readonly { readonly id: string; readonly label: string }[] | undefined,
  nutrition: NipDraft,
): ClaimNipInteraction | undefined {
  if (!rows) return undefined;
  const available = (id: string): boolean => {
    if (!nutrition.asSoldBasisReady) return false;
    if (id in nutrition.asSoldPer100g) return nutrition.asSoldPer100g[id as keyof typeof nutrition.asSoldPer100g] !== undefined;
    if (nutrition.finishedNutritionSelected || nutrition.retentionSelected) {
      return nutrition.finishedOptionalNutrients.some((entry) => entry.id === id
        && entry.result.status === 'available'
        && entry.result.unit === 'g/100g');
    }
    return nutrition.optionalNutrients.some((entry) => entry.id === id
      && entry.result.status === 'calculated'
      && entry.result.nutrients.some((nutrient) => nutrient.unit === 'g/100g'));
  };
  return {
    requiredRows: rows.map((row) => ({ ...row, available: available(row.id) })),
    message: 'Claim-related NIP rows and applicable presentation remain REVIEW REQUIRED until the product-specific NIP pathway is reviewed.',
  };
}

export const CLAIM_LIMITATIONS: readonly string[] = [
  'Draft checks cover only six specific nutrition content claims: low energy, low fat, low sugars, low sodium, good source of dietary fibre and good source of protein. Every claim rule remains unapproved.',
  'No-added-sugar wording has a review-only checklist; ingredient composition, processing and transition eligibility are not assessed.',
  'Gluten-free wording has a review-only checklist; allergen records do not establish finished-food gluten status or claim eligibility.',
  'Other protein wordings and pathways remain review-only. Infant-food protein conditions and the separate protein warning are not evaluated.',
  'Comparative, health, other "no added", "free", saturated fat, carbohydrate and unregulated-wording claims are review-only.',
  'Claim-related nutrition panel rows and accompanying statements remain REVIEW REQUIRED; available data does not establish that the panel is complete.',
  'Claim wording is shown exactly as entered on available review artwork and in the consultant report; it is not legal clearance.',
];

function isNoAddedSugarReview(claim: LabelClaim): boolean {
  return claim.classification === 'nutrition_content'
    && claim.classificationConfirmed === true
    && claim.supportedClaimId === undefined
    && /^no[\s-]+added[\s-]+sugars?$/iu.test(claim.text.trim());
}

function isGlutenFreeReview(claim: LabelClaim): boolean {
  return claim.classification === 'nutrition_content'
    && claim.classificationConfirmed === true
    && claim.supportedClaimId === undefined
    && /^(?:gluten[\s-]+free|free[\s-]+from[\s-]+gluten)$/iu.test(claim.text.trim());
}

function glutenDeclarationEvidence(draft: Pick<LabelDraft, 'allergenEvidence' | 'declarationInputs'>): {
  readonly detail: string;
  readonly inputs: readonly EvaluationInputTrace[];
} {
  const ids = ['wheat', 'barley', 'oats', 'rye'] as const;
  const pathsRelated = (left: readonly string[], right: readonly string[]) =>
    left.every((part, index) => right[index] === part) || right.every((part, index) => left[index] === part);
  const entries = draft.allergenEvidence.flatMap((source: AllergenEvidenceSource) =>
    ids.flatMap((id) => {
      const status = source.assessments[id];
      const conflictingEvidence = status === 'absent' && draft.allergenEvidence.some((other) =>
        other.assessments[id] !== undefined && other.assessments[id] !== 'absent'
        && pathsRelated(source.sourcePath, other.sourcePath));
      return status && (status !== 'absent' || conflictingEvidence) ? [{ source, id, status }] : [];
    }));
  const inputs = entries.map(({ source, id, status }): EvaluationInputTrace => ({
    name: `Recorded ${id} allergen assessment (${source.kind})`,
    value: status,
    sourceId: source.sourceId || 'not supplied',
    sourceDate: source.sourceDate || 'not supplied',
    sourcePath: source.sourcePath,
  }));
  const details = entries.map(({ source, id, status }) => {
    const ingredient = draft.declarationInputs
      .filter((entry) => entry.sourcePath.length <= source.sourcePath.length
        && entry.sourcePath.every((part, index) => source.sourcePath[index] === part))
      .sort((left, right) => right.sourcePath.length - left.sourcePath.length)[0];
    return `${ingredient?.name ?? 'Recorded source'}: ${id} ${status}`;
  });
  return {
    detail: `${details.length ? `Saved allergen assessments to review: ${[...new Set(details)].join('; ')}.`
      : 'No relevant allergen assessments requiring attention were recorded.'} These are declaration-related records, not proof of finished-food gluten status or of the presence or absence of oats or malted cereals. Missing or conflicting composition needs review.`,
    inputs,
  };
}

function proteinInfantContextReview(product: ProductRecord, rule: ClaimRuleEntry | undefined): ClaimConditionItem | undefined {
  if (rule?.id !== 'claim.good-source-protein') return undefined;
  if (product.builderProductType === 'infantFood') {
    return {
      id: 'infant-protein-condition',
      label: 'Infant-food protein conditions',
      status: 'REVIEW',
      detail: 'The selected Food for infants workflow does not confirm legal category. Standard 2.9.2-8(2) adds a 12% average-energy condition for a claim that food is a source of protein, but its application to Good Source, calculation basis and evidence remain unresolved. The separate greater-than-3 g/100 kJ warning is not evaluated.',
      reason: 'PROTEIN_INFANT_CONTEXT_UNRESOLVED',
    };
  }
  if (product.builderProductType === undefined) {
    return {
      id: 'protein-product-type',
      label: 'Product type is confirmed',
      status: 'REVIEW',
      detail: 'The Product type is not selected, so whether the infant-food protein condition applies is unknown. Confirm the Product type before interpreting this protein claim.',
      reason: 'PROTEIN_INFANT_CONTEXT_UNRESOLVED',
    };
  }
  return undefined;
}

function requireClaimReviewCondition(
  result: EngineResult<ClaimEvaluationValue>,
  condition: ClaimConditionItem,
): EngineResult<ClaimEvaluationValue> {
  if (result.value === undefined) return result;
  const reasons = condition.reason === undefined || result.value.reasons.includes(condition.reason)
    ? result.value.reasons
    : [...result.value.reasons, condition.reason];
  return {
    ...result,
    status: 'REVIEW REQUIRED',
    applicationMode: 'UNDETERMINABLE',
    explanation: `${result.explanation} ${condition.detail}`,
    value: {
      ...result.value,
      outcome: 'review',
      checklist: [...result.value.checklist, condition],
      blockingConditionIds: [...result.value.blockingConditionIds, condition.id],
      reasons,
    },
  };
}

export function findClaimRule(claim: LabelClaim): ClaimRuleEntry | undefined {
  return claim.supportedClaimId === undefined
    ? undefined
    : claimRules.find((rule) => rule.id === claim.supportedClaimId);
}

export function buildClaimChecks(
  product: ProductRecord,
  illustrative: boolean,
  claims: readonly LabelClaim[],
  nutrition: NipDraft,
  allergenDraft: Pick<LabelDraft, 'allergenEvidence' | 'declarationInputs'>,
): readonly ClaimCheck[] {
  const facts = product.claimFacts;
  const savedForm = product.packDetails?.nutritionFoodForm;
  const foodForm = facts?.foodForm && facts.foodForm !== savedForm ? undefined : savedForm;
  return claims.map((claim): ClaimCheck => {
    const rule = findClaimRule(claim);
    const noAddedReview = isNoAddedSugarReview(claim);
    const glutenFreeReview = isGlutenFreeReview(claim);
    const proteinContextReview = proteinInfantContextReview(product, rule);
    const derived = rule
      ? claimNutrition(product, claimNutrients[rule.id], rule.basis, nutrition)
      : noAddedReview ? claimNutrition(product, sugarsNutrient, 'per100ByFoodForm', nutrition) : undefined;
    const input: ClaimRoutingInput = {
      rule: rule ? claimRuleTrace(rule) : claimRoutingTrace(),
      ruleApproved: rule?.reviewStatus === 'reviewed',
      claimRule: rule,
      claim,
      foodForm,
      formOfFoodConfirmed: facts?.formOfFoodConfirmed,
      servingConfirmed: facts?.servingConfirmed,
      nutrientAmount: derived?.amount,
      prohibitedContexts: facts?.prohibitedContexts,
      sourcePath: [product.id, claim.id],
    };
    const evaluated = evaluateClaim(input);
    const traced = derived ? {
      ...evaluated,
      inputs: [
        ...evaluated.inputs.map((entry) => entry.name.startsWith('Amount per ')
          ? { ...entry, sourceId: 'saved Product nutrition', sourceDate: 'not supplied', sourcePath: [product.id, product.formulationId] }
          : entry.name === 'Food form'
            ? { ...entry, sourceId: 'saved Product nutrition food form', sourceDate: 'not supplied', sourcePath: [product.id] }
            : entry.name === 'Claim text (as entered)'
              ? { ...entry, sourceId: 'Label claim', sourceDate: 'not supplied' }
          : entry),
        ...derived.inputs,
      ],
    } : evaluated;
    const glutenEvidence = glutenFreeReview ? glutenDeclarationEvidence(allergenDraft) : undefined;
    const reviewedOfficial = noAddedReview && traced.value ? {
      ...traced,
      whatWasChecked: `Review information for the claim "${claim.text}"; no no-added-sugar rule has been evaluated.`,
      explanation: 'No-added-sugar claims require review of composition, processing, food form and transition eligibility. No claim conditions have been assessed.',
      value: {
        ...traced.value,
        checklist: [
          ...traced.value.checklist,
          { id: 'no-added-composition', label: 'Added ingredients and nested composition', status: 'REVIEW' as const,
            detail: 'Review whether the food itself or any added ingredient, including ingredients in compound ingredients, is an added sugar. Missing composition does not establish absence.' },
          { id: 'no-added-sugars', label: 'Sugars concentration and applicable food form', status: 'REVIEW' as const,
            detail: derived?.explanation ?? 'Saved sugars nutrition is unavailable; the applicable form and concentration need review.' },
          { id: 'no-added-processing', label: 'Production and carbohydrate hydrolysis', status: 'REVIEW' as const,
            detail: 'Review production and the hydrolysis condition, including whether its concentration exception applies.' },
          { id: 'no-added-applicability', label: 'Wording, restrictions and transition', status: 'REVIEW' as const,
            detail: 'Review exact wording, product context and which Code version applies. Transition dates remain unresolved.' },
        ],
        blockingConditionIds: [...traced.value.blockingConditionIds, 'no-added-composition', 'no-added-sugars',
          'no-added-processing', 'no-added-applicability'],
      },
    } : glutenFreeReview && traced.value && glutenEvidence ? {
      ...traced,
      whatWasChecked: `Review information for the claim "${claim.text}"; no gluten-free rule has been evaluated.`,
      explanation: 'Gluten-free claims need review of finished-food evidence, ingredients, cross-contact, wording and product context. No claim conditions have been assessed.',
      inputs: [...traced.inputs, ...glutenEvidence.inputs],
      value: {
        ...traced.value,
        checklist: [
          ...traced.value.checklist,
          { id: 'gluten-free-testing', label: 'Finished-food gluten evidence', status: 'REVIEW' as const,
            detail: 'Review suitable testing and sampling evidence. A non-detect result alone does not establish that all conditions are met.' },
          { id: 'gluten-free-composition', label: 'Ingredients and nested composition', status: 'REVIEW' as const,
            detail: glutenEvidence.detail },
          { id: 'gluten-free-cross-contact', label: 'Cross-contact and allergen declarations', status: 'REVIEW' as const,
            detail: 'Review cross-contact and independently required declarations. A blank precautionary statement or declaration exemption does not establish absence.' },
          { id: 'gluten-free-applicability', label: 'Wording, food form and nutrition panel', status: 'REVIEW' as const,
            detail: 'Review wording, product restrictions, applicable food form and nutrition panel requirements, including any relevant beverage exception.' },
        ],
        blockingConditionIds: [...traced.value.blockingConditionIds, 'gluten-free-testing', 'gluten-free-composition',
          'gluten-free-cross-contact', 'gluten-free-applicability'],
      },
    } : traced;
    const official = proteinContextReview
      ? requireClaimReviewCondition(reviewedOfficial, proteinContextReview)
      : reviewedOfficial;
    const reasons = new Set<string>(official.value?.reasons ?? []);
    const guidance: ClaimGuidance[] = [];
    if (!claim.classification || claim.classificationConfirmed !== true) {
      guidance.push({
        id: 'classification',
        message: 'Confirm the claim type here before relying on this check.',
        action: 'claim',
      });
    } else if (claim.classification !== 'nutrition_content') {
      guidance.push({
        id: 'unsupported-family',
        message: 'This claim family is review-only in the current release; no extra nutrition facts are requested.',
        action: 'none',
      });
    }
    if (reasons.has('CLAIM_NOT_LINKED_TO_RULE')) {
      guidance.push({
        id: 'rule-link',
        message: 'Select the existing supported rule that matches this wording, if one applies.',
        action: 'claim',
      });
    }
    if (claim.classification === 'nutrition_content' && !rule && !noAddedReview && !glutenFreeReview) {
      guidance.push({
        id: 'rule-selection',
        message: 'Select an existing supported rule if this wording belongs to one; otherwise leave it review-only.',
        action: 'claim',
      });
    }
    if (reasons.has('WORDING_NOT_PERMITTED')) {
      guidance.push({
        id: 'wording',
        message: 'Review the exact wording with a qualified reviewer; the system will not rewrite it.',
        action: 'claim',
      });
    }
    if ((rule || noAddedReview) && derived?.amount === undefined) {
      guidance.push({
        id: 'nutrition',
        message: 'Review the saved Product nutrition, serving, food-state and recipe inputs. No nutrient amount is re-entered here.',
        action: 'product',
      });
    }
    if (['FORM_OF_FOOD_NOT_CONFIRMED', 'FOOD_FORM_MISSING', 'SERVING_NOT_CONFIRMED', 'EXCLUSIONS_NOT_CONFIRMED',
      'PROTEIN_INFANT_CONTEXT_UNRESOLVED']
      .some((reason) => reasons.has(reason))) {
      guidance.push({
        id: 'product-facts',
        message: 'Review the relevant saved Product pack, serving, food-state and classification inputs.',
        action: 'product',
      });
    }
    const nipInteraction = rule
      ? claimNipInteraction(claimNipRows[rule.id], nutrition)
      : noAddedReview ? claimNipInteraction(sugarsClaimNipRows, nutrition) : undefined;
    const result = {
      claim,
      rule,
      official,
      guidance,
      ...(nipInteraction ? { nipInteraction } : {}),
      ...(derived ? { nutrition: derived } : {}),
    };
    return illustrative
      ? { ...result, preview: illustrateRoutedClaim(official, input) }
      : result;
  });
}
