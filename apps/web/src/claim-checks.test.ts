import { describe, expect, it } from 'vitest';
import type { LabelClaim } from '@aus-food/domain';
import type { FormulationRecord, IngredientRecord, ProductRecord } from '@aus-food/storage';
import { buildClaimChecks } from './claim-checks';
import { buildIngredientRecord, emptyIngredientDraft } from './ingredient-form';
import { makeNipDraft } from './nip-draft';
import { nutritionRecipeSignature } from './product-form';
import { claimRules } from './rule-data';
import { finishedNutritionSnapshot } from './finished-nutrition';
import { makeLabelDraft } from './label-draft';
import { makeConsultantNotes } from './consultant-notes';
import { makeLabelLayout } from './label-layout';
import { initialLabelLayout } from './label-settings';

const stamp = '2026-11-10T00:00:00.000Z';
const draft = emptyIngredientDraft();
Object.assign(draft, { name: 'Ingredient', kind: 'atomic', energyPer100g: '100' });
draft.nutrients = { protein: '1', fat: '2', saturatedFat: '0', carbohydrate: '5', sugars: '5', sodium: '120' };
const baseIngredient = buildIngredientRecord(draft, undefined, () => 'ingredient', stamp);
const ingredient: IngredientRecord = {
  ...baseIngredient,
  nutrientProfile: { ...baseIngredient.nutrientProfile!, values: {
    ...baseIngredient.nutrientProfile!.values,
    dietaryFibre: { value: '8', unit: 'g/100g', sourceId: 'fibre source', sourceDate: '', evidenceType: 'supplier' },
  } },
};
const recipe: FormulationRecord = {
  id: 'recipe', name: 'Recipe', recordType: 'formulation', tags: [], createdAt: stamp, updatedAt: stamp,
  lines: [{ id: 'line', kind: 'ingredient', ingredientId: ingredient.id, quantity: { value: '100', unit: 'g' } }],
};
const product: ProductRecord = {
  id: 'product', name: 'Food', recordType: 'product', formulationId: recipe.id,
  tags: [], createdAt: stamp, updatedAt: stamp, foodState: 'asSold', consumerDirections: 'none',
  packDetails: {
    nutritionFoodForm: 'solid', nutritionRecipeSignature: nutritionRecipeSignature(recipe.id, [recipe], [ingredient]),
    servingSize: '50', servingUnit: 'g',
  },
  claimFacts: {
    foodForm: 'solid', formOfFoodConfirmed: true, servingConfirmed: true,
    prohibitedContexts: { infantFormulaProduct: false, kava: false, alcoholAbove1_15Percent: false },
  },
};
const sugars: LabelClaim = {
  id: 'claim', text: 'Low sugars', classification: 'nutrition_content', classificationConfirmed: true,
  supportedClaimId: 'claim.low-sugars', nutrientAmount: { value: '0', unit: 'g' },
  evidence: { reference: 'old manual source', sourceDate: stamp.slice(0, 10) },
};
function check(
  candidate: ProductRecord = product,
  food: IngredientRecord = ingredient,
  formulation: FormulationRecord = recipe,
  claim: LabelClaim = sugars,
) {
  const label = makeLabelDraft(candidate, [formulation], [food]);
  return buildClaimChecks(candidate, true, [claim], label.nutrition, label)[0]!;
}
function withNutrient(id: 'sugars' | 'fat' | 'sodium' | 'dietaryFibre' | 'protein', value: string): IngredientRecord {
  const existing = ingredient.nutrientProfile!.values[id]!;
  return { ...ingredient, nutrientProfile: { ...ingredient.nutrientProfile!, values: {
    ...ingredient.nutrientProfile!.values, [id]: { ...existing, value },
  } } };
}

describe('claim checks from saved nutrition', () => {
  it('uses unrounded sugars at and above the solid threshold instead of a stale manual amount', () => {
    expect(claimRules.every((rule) => rule.reviewStatus === 'draft')).toBe(true);
    const at = check();
    expect(at.nutrition?.amount).toEqual({ value: '5', unit: 'g' });
    expect(at.preview).toMatchObject({ eligible: true, illustrativeStatus: 'PASS' });
    expect(at.official.status).toBe('REVIEW REQUIRED');
    const above = check(product, withNutrient('sugars', '5.0001'));
    expect(above.nutrition?.amount?.value).toBe('5.0001');
    expect(above.preview).toMatchObject({ eligible: true, illustrativeStatus: 'FAIL' });
    const amountTrace = above.official.inputs.find((entry) => entry.name === 'Amount per 100 mL or 100 g');
    expect(amountTrace).toMatchObject({ value: '5.0001', sourceId: 'saved Product nutrition', sourcePath: ['product', 'recipe'] });
    expect(above.official.inputs.some((entry) => entry.name.includes('ingredient nutrition') && entry.sourcePath.includes('ingredient'))).toBe(true);
  });

  describe('no-added-sugar review', () => {
    const noAdded: LabelClaim = {
      id: 'no-added', text: 'No added sugar', classification: 'nutrition_content', classificationConfirmed: true,
    };

    it('uses saved nutrition without assessing thresholds or dates and keeps every condition review-only', () => {
      for (const date of ['2024-10-28', '2027-12-13', '2028-10-29', '2030-10-30']) {
        for (const value of ['0', '10', '10.0001']) {
          const result = check({ ...product, createdAt: `${date}T00:00:00.000Z` }, withNutrient('sugars', value), recipe, noAdded);
          expect(result.nutrition?.amount?.value).toBe(value);
          expect(result.official.status).toBe('REVIEW REQUIRED');
          expect(result.official.value?.outcome).toBe('review');
          expect(result.official.value?.checklist.every((item) => item.status === 'REVIEW')).toBe(true);
          expect(result.preview?.eligible).toBe(false);
          expect(result.nipInteraction?.requiredRows.map((row) => row.id)).toEqual(['sugars', 'dietaryFibre']);
        }
      }
      const liquid = { ...product, packDetails: { ...product.packDetails!, nutritionFoodForm: 'liquid' as const,
        nutritionDensity: { gramsPerMillilitre: '1', evidenceReference: '', sourceDate: '' } },
      claimFacts: { ...product.claimFacts!, foodForm: 'liquid' as const } };
      for (const value of ['7.5', '7.5001']) {
        const result = check(liquid, withNutrient('sugars', value), recipe, noAdded);
        expect(result.nutrition?.amount?.value).toBe(value);
        expect(result.official.status).toBe('REVIEW REQUIRED');
      }
    });

    describe('gluten-free review', () => {
      const glutenFree: LabelClaim = {
        id: 'gluten-free', text: 'Gluten free', classification: 'nutrition_content', classificationConfirmed: true,
      };
      const foodWithAllergens = (id: string, name: string, knownAllergens: string[]): IngredientRecord => {
        const current = emptyIngredientDraft();
        Object.assign(current, { name, kind: 'atomic', knownAllergens, allergensConfirmed: true });
        if (knownAllergens.includes('wheat')) current.wheatGlutenStatus = 'present';
        return buildIngredientRecord(current, undefined, (prefix) => prefix === 'ingredient' ? id : `${id}-${prefix}`, stamp);
      };
      const run = (candidate: ProductRecord, formulations: FormulationRecord[], foods: IngredientRecord[]) => {
        const label = makeLabelDraft(candidate, formulations, foods, [], undefined, false, [glutenFree]);
        return { label, result: buildClaimChecks(candidate, true, [glutenFree], label.nutrition, label)[0]! };
      };

      it('reuses recorded cereal assessments without concluding that the claim is eligible or ineligible', () => {
        for (const allergen of ['wheat', 'oats', 'barley', 'rye']) {
          const food = foodWithAllergens(ingredient.id, 'Recorded ingredient', [allergen]);
          const { result } = run(product, [recipe], [food]);
          expect(result.official.status).toBe('REVIEW REQUIRED');
          expect(result.official.value?.outcome).toBe('review');
          expect(result.official.value?.checklist.every((item) => item.status === 'REVIEW')).toBe(true);
          expect(result.preview?.eligible).toBe(false);
          expect(result.official.value?.checklist.find((item) => item.id === 'gluten-free-composition')?.detail)
            .toContain(`Recorded ingredient: ${allergen} present`);
          expect(result.official.inputs).toContainEqual(expect.objectContaining({
            name: `Recorded ${allergen} allergen assessment (ingredient)`, value: 'present',
            sourcePath: ['recipe', 'line', 'ingredient'],
          }));
          expect(result.nipInteraction).toBeUndefined();
        }
        const { result } = run(product, [recipe], [foodWithAllergens(ingredient.id, 'No listed allergen', [])]);
        expect(result.official.value?.checklist.find((item) => item.id === 'gluten-free-composition')?.detail)
          .toContain('not proof of finished-food gluten status');
        expect(result.official.status).toBe('REVIEW REQUIRED');
      });

      it('retains nested positive, contradictory and incomplete evidence with their paths', () => {
        const mix = { ...foodWithAllergens('mix', 'Premix', []), kind: 'compound' as const, compoundFormulationId: 'inside' };
        const oats = foodWithAllergens('oats', 'Oat ingredient', ['oats']);
        const inside: FormulationRecord = { ...recipe, id: 'inside', name: 'Inside', lines: [],
          incompleteRecipeLines: { unquantifiedLines: [{ id: 'inner', kind: 'ingredient', ingredientId: oats.id }], lineOrder: ['inner'] } };
        const outer: FormulationRecord = { ...recipe,
          lines: [{ id: 'outer', kind: 'ingredient', ingredientId: mix.id, quantity: { value: '100', unit: 'g' } }] };
        const { result } = run(product, [outer, inside], [mix, oats]);
        const composition = result.official.value?.checklist.find((item) => item.id === 'gluten-free-composition');
        expect(composition?.detail).toContain('Premix: oats absent');
        expect(composition?.detail).toContain('Oat ingredient: oats present');
        expect(composition?.detail).toContain('Missing or conflicting composition needs review');
        expect(result.official.inputs).toContainEqual(expect.objectContaining({
          name: 'Recorded oats allergen assessment (ingredient)', value: 'present',
          sourcePath: ['recipe', 'outer', 'mix', 'inside', 'inner', 'oats'],
        }));
        expect(result.official.status).toBe('REVIEW REQUIRED');

        const source = oats.allergenEvidence![0]!;
        const conflicting: IngredientRecord = { ...oats, allergenEvidence: [
          { ...source, assessments: { oats: 'conflict' } },
        ], allergensConfirmed: false };
        const conflictResult = run(product, [outer, inside], [mix, conflicting]).result;
        expect(conflictResult.official.value?.checklist.find((item) => item.id === 'gluten-free-composition')?.detail)
          .toContain('Oat ingredient: oats conflict');
        expect(conflictResult.official.status).toBe('REVIEW REQUIRED');
        const unknown = { ...conflicting, allergenEvidence: [{ ...source, assessments: { oats: 'unknown' as const } }] };
        const unknownResult = run(product, [outer, inside], [mix, unknown]).result;
        expect(unknownResult.official.value?.checklist.find((item) => item.id === 'gluten-free-composition')?.detail)
          .toContain('Oat ingredient: oats unknown');
        expect(unknownResult.official.status).toBe('REVIEW REQUIRED');
        const missingResult = run(product, [outer], [mix]).result;
        expect(missingResult.official.value?.checklist.find((item) => item.id === 'gluten-free-composition')?.detail)
          .toContain('Missing or conflicting composition needs review');
        expect(missingResult.official.status).toBe('REVIEW REQUIRED');
      });

      it('limits the checklist to confirmed matching wording and does not decide product applicability', () => {
        for (const text of [' Gluten-free ', 'FREE FROM GLUTEN', 'Free-from-gluten']) {
          const result = check(product, ingredient, recipe, { ...glutenFree, text });
          expect(result.official.value?.checklist.some((item) => item.id === 'gluten-free-testing')).toBe(true);
          expect(result.preview?.eligible).toBe(false);
        }
        for (const claim of [
          { ...glutenFree, text: 'Low gluten' },
          { ...glutenFree, text: 'Gluten free and dairy free' },
          { ...glutenFree, classificationConfirmed: false },
          { ...glutenFree, classification: 'health' as const },
          { ...glutenFree, supportedClaimId: 'claim.low-sugars' },
          { ...glutenFree, supportedClaimId: 'unknown-rule' },
        ]) {
          expect(check(product, ingredient, recipe, claim).official.value?.checklist
            .some((item) => item.id === 'gluten-free-testing')).toBe(false);
        }
        for (const prohibitedContexts of [
          { infantFormulaProduct: true, kava: false, alcoholAbove1_15Percent: false },
          { infantFormulaProduct: false, kava: true, alcoholAbove1_15Percent: false },
          { infantFormulaProduct: false, kava: false, alcoholAbove1_15Percent: true },
          {},
        ]) {
          const candidate = { ...product, claimFacts: { ...product.claimFacts!, prohibitedContexts } };
          const result = check(candidate, ingredient, recipe, glutenFree);
          expect(result.official.status).toBe('REVIEW REQUIRED');
          expect(result.official.value?.checklist.every((item) => item.status === 'REVIEW')).toBe(true);
        }
        const prepared = { ...product, consumerDirections: 'present' as const,
          preparation: { enabled: true, kind: 'withFood' as const, directions: 'Serve with milk' } };
        expect(check(prepared, ingredient, recipe, glutenFree).official.value?.checklist
          .find((item) => item.id === 'gluten-free-applicability')?.status).toBe('REVIEW');
      });

      it('keeps artwork, report and the original saved claim consistent', () => {
        const food = foodWithAllergens(ingredient.id, 'Recorded wheat', ['wheat']);
        const original = JSON.stringify(glutenFree);
        const { label, result } = run(product, [recipe], [food]);
        const layout = makeLabelLayout(label, initialLabelLayout, undefined, [{
          text: glutenFree.text, reviewMessage: `${result.official.status}: ${result.official.explanation}`,
        }]);
        const notes = makeConsultantNotes(product, [recipe], [food], label, {
          name: 'Test label', saved: false, unsaved: true, dependenciesChanged: false,
          savedLabelChanged: false, unsavedProductChanges: false, claims: [glutenFree], preview: { layout, settings: initialLabelLayout },
        }).flatMap((section) => section.lines).join('\n');
        expect(layout.svg).toContain('Gluten free');
        expect(layout.svg).toContain('REVIEW REQUIRED');
        expect(notes).toContain('Recorded wheat: wheat present');
        expect(notes).toContain('recipe > line > ingredient');
        expect(notes).toContain('Finished-food gluten evidence: REVIEW');
        expect(JSON.stringify(glutenFree)).toBe(original);
      });
    });

    it('does not infer ingredient absence or presence, even in nested or incomplete recipes', () => {
      const nested: FormulationRecord = { ...recipe, id: 'nested', name: 'Premix',
        lines: [{ ...recipe.lines[0]!, id: 'inner' }] };
      const outer: FormulationRecord = { ...recipe,
        lines: [{ id: 'outer', kind: 'formulation', formulationId: nested.id, quantity: { value: '100', unit: 'g' } }] };
      for (const name of ['Honey', 'Flour']) {
        const food = { ...ingredient, name };
        const candidate = { ...product, packDetails: { ...product.packDetails!,
          nutritionRecipeSignature: nutritionRecipeSignature(outer.id, [outer, nested], [food]) } };
        const label = makeLabelDraft(candidate, [outer, nested], [food]);
        const result = buildClaimChecks(candidate, false, [noAdded], label.nutrition, label)[0]!;
        expect(result.official.status).toBe('REVIEW REQUIRED');
        expect(result.official.value?.checklist.find((item) => item.id === 'no-added-composition')?.status).toBe('REVIEW');
        expect(result.official.inputs.some((input) => input.sourcePath.includes('nested'))).toBe(true);
      }
      const incomplete: FormulationRecord = { ...nested, lines: [], incompleteRecipeLines: {
        unquantifiedLines: [{ id: 'inner', kind: 'ingredient', ingredientId: ingredient.id }], lineOrder: ['inner'],
      } };
      const incompleteLabel = makeLabelDraft(product, [outer, incomplete], [ingredient]);
      const incompleteResult = buildClaimChecks(product, false, [noAdded], incompleteLabel.nutrition, incompleteLabel)[0]!;
      expect(incompleteResult.official.status).toBe('REVIEW REQUIRED');
      expect(incompleteResult.nutrition?.amount).toBeUndefined();
      expect(incompleteResult.official.value?.checklist.find((item) => item.id === 'no-added-composition')?.status).toBe('REVIEW');
      const missingValues = { ...ingredient.nutrientProfile!.values };
      delete missingValues.sugars;
      const result = check(product, { ...ingredient, nutrientProfile: { ...ingredient.nutrientProfile!, values: missingValues } }, recipe, noAdded);
      expect(result.nutrition?.amount).toBeUndefined();
      expect(result.guidance.some((item) => item.id === 'nutrition')).toBe(true);
      expect(result.official.value?.checklist.find((item) => item.id === 'no-added-composition')?.detail)
        .toContain('Missing composition does not establish absence');
    });

    it('withholds unavailable nutrition and does not decide applicability', () => {
      const liquid = { ...product, packDetails: { ...product.packDetails!, nutritionFoodForm: 'liquid' as const },
        claimFacts: { ...product.claimFacts!, foodForm: 'liquid' as const } };
      for (const candidate of [
        liquid,
        { ...product, claimFacts: { ...product.claimFacts!, foodForm: 'liquid' as const } },
        { ...product, consumerDirections: 'present' as const,
          preparation: { enabled: true, kind: 'withFood' as const, directions: 'Serve with milk' } },
      ]) {
        const result = check(candidate, ingredient, recipe, noAdded);
        expect(result.nutrition?.amount).toBeUndefined();
        expect(result.official.status).toBe('REVIEW REQUIRED');
      }
      const prohibited = check({ ...product, claimFacts: { ...product.claimFacts!,
        prohibitedContexts: { infantFormulaProduct: true, kava: false, alcoholAbove1_15Percent: false } } },
      ingredient, recipe, noAdded);
      expect(prohibited.official.value?.checklist.every((item) => item.status === 'REVIEW')).toBe(true);
      expect(prohibited.official.status).toBe('REVIEW REQUIRED');
    });

    it('only adds the review checklist for the exact confirmed wording without a different rule', () => {
      expect(check(product, ingredient, recipe, { ...noAdded, text: ' NO-ADDED SUGARS ' }).nutrition?.amount?.value).toBe('5');
      for (const claim of [
        { ...noAdded, text: 'Unsweetened' },
        { ...noAdded, text: 'No added sugar or sweeteners' },
        { ...noAdded, classificationConfirmed: false },
        { ...noAdded, classification: 'health' as const },
        { ...noAdded, supportedClaimId: 'claim.low-sugars' },
        { ...noAdded, supportedClaimId: 'unknown-rule' },
      ]) {
        expect(check(product, ingredient, recipe, claim).official.value?.checklist
          .some((item) => item.id === 'no-added-composition')).toBe(false);
      }
    });

    it('keeps the artwork and report consistent without changing the saved claim', () => {
      const original = JSON.stringify(noAdded);
      const label = makeLabelDraft(product, [recipe], [ingredient], [], undefined, false, [noAdded]);
      const result = buildClaimChecks(product, false, [noAdded], label.nutrition, label)[0]!;
      const layout = makeLabelLayout(label, initialLabelLayout, undefined, [{
        text: noAdded.text, reviewMessage: `${result.official.status}: ${result.official.explanation}`,
      }]);
      const notes = makeConsultantNotes(product, [recipe], [ingredient], label, {
        name: 'Test label', saved: false, unsaved: true, dependenciesChanged: false,
        savedLabelChanged: false, unsavedProductChanges: false, claims: [noAdded], preview: { layout, settings: initialLabelLayout },
      }).flatMap((section) => section.lines).join('\n');
      expect(layout.svg).toContain('No added sugar');
      expect(layout.svg).toContain('REVIEW REQUIRED');
      expect(notes).toContain('Added ingredients and nested composition: REVIEW');
      expect(notes).toContain('Transition dates remain unresolved');
      expect(notes).toContain(result.nutrition!.explanation);
      expect(JSON.stringify(noAdded)).toBe(original);
    });
  });

  it('uses final-food density for liquid thresholds and never falls back to the manual value', () => {
    const liquid: ProductRecord = { ...product, packDetails: {
      ...product.packDetails!, nutritionFoodForm: 'liquid', nutritionDensity: { gramsPerMillilitre: '0.5', evidenceReference: '', sourceDate: '' },
    }, claimFacts: { ...product.claimFacts!, foodForm: 'liquid' } };
    expect(check(liquid).nutrition?.amount).toEqual({ value: '2.5', unit: 'g' });
    expect(check(liquid).preview).toMatchObject({ eligible: true, illustrativeStatus: 'PASS' });
    expect(check(liquid, withNutrient('sugars', '5.0001')).preview).toMatchObject({ eligible: true, illustrativeStatus: 'FAIL' });
    const { nutritionDensity: _density, ...withoutDensity } = liquid.packDetails!;
    expect(_density?.gramsPerMillilitre).toBe('0.5');
    const noDensity = { ...liquid, packDetails: withoutDensity };
    expect(check(noDensity).nutrition?.amount).toBeUndefined();
    expect(check(noDensity).preview?.eligible).toBe(false);
  });

  it('converts an ingredient volume value through both ingredient and final-food density', () => {
    const values = { ...ingredient.nutrientProfile!.values };
    delete values.sugars;
    const volumeIngredient: IngredientRecord = { ...ingredient,
      nutrientProfile: { ...ingredient.nutrientProfile!, values },
      nutritionPer100mL: { sugars: { value: '4', sourceId: 'volume source', sourceDate: '', evidenceType: 'supplier' } },
      ingredientDensity: { gramsPerMillilitre: '2', evidenceReference: 'ingredient density', sourceDate: '' },
    };
    const liquid: ProductRecord = { ...product, packDetails: {
      ...product.packDetails!, nutritionFoodForm: 'liquid',
      nutritionDensity: { gramsPerMillilitre: '0.5', evidenceReference: 'food density', sourceDate: '' },
    }, claimFacts: { ...product.claimFacts!, foodForm: 'liquid' } };
    const result = check(liquid, volumeIngredient);
    expect(result.nutrition?.amount).toEqual({ value: '1', unit: 'g' });
    expect(result.official.inputs.some((entry) => entry.name.includes('ingredient density 2 g/mL') && entry.sourceId === 'volume source')).toBe(true);
    expect(result.official.inputs.some((entry) => entry.name === 'Final food density' && entry.sourceId === 'food density')).toBe(true);
  });

  it('withholds missing, conflicting, stale and unsupported nutrition', () => {
    const values = { ...ingredient.nutrientProfile!.values };
    delete values.sugars;
    const missing = { ...ingredient, nutrientProfile: { ...ingredient.nutrientProfile!, values } };
    const conflict: IngredientRecord = {
      ...ingredient,
      nutritionPer100mL: { sugars: { value: '9', sourceId: '', sourceDate: '', evidenceType: 'supplier' } },
      ingredientDensity: { gramsPerMillilitre: '1', evidenceReference: '', sourceDate: '' },
    };
    const changed = { ...recipe, lines: [...recipe.lines, { ...recipe.lines[0]!, id: 'new-line' }] };
    for (const result of [
      check(product, missing), check(product, conflict), check(product, ingredient, changed),
      check({ ...product, foodState: 'asPrepared' }), check({ ...product, consumerDirections: 'unknown' }),
      check({ ...product, consumerDirections: 'present', preparation: { enabled: true, kind: 'withFood', directions: 'Serve with milk' } }),
      check({ ...product, claimFacts: { ...product.claimFacts!, foodForm: 'liquid' } }),
    ]) {
      expect(result.nutrition?.amount).toBeUndefined();
      expect(result.official.status).toBe('REVIEW REQUIRED');
      expect(result.preview?.eligible).toBe(false);
      expect(result.nutrition?.explanation).toContain('unavailable');
      expect(result.guidance.some((item) => item.action === 'product')).toBe(true);
    }
  });

  it('guides classification and rule-link gaps without asking for another nutrient amount', () => {
    const unclassified = check(product, ingredient, recipe, { ...sugars, classification: undefined, classificationConfirmed: undefined });
    expect(unclassified.guidance).toContainEqual(expect.objectContaining({
      id: 'classification', action: 'claim',
    }));
    const unlinked = check(product, ingredient, recipe, { ...sugars, supportedClaimId: undefined });
    expect(unlinked.guidance).toContainEqual(expect.objectContaining({
      id: 'rule-selection', action: 'claim',
    }));
    expect(unlinked.guidance.some((item) => item.message.includes('nutrient amount'))).toBe(false);
  });

  it.each([
    ['claim.low-energy', 'Low energy', '100', 'kJ'],
    ['claim.low-fat', 'Low fat', '2', 'g'],
    ['claim.low-sodium', 'Low sodium', '120', 'mg'],
    ['claim.good-source-dietary-fibre', 'Good source of dietary fibre', '4', 'g'],
  ])('derives %s on its rule basis', (id, text, value, unit) => {
    const result = check(product, ingredient, recipe, { ...sugars, text, supportedClaimId: id });
    expect(result.nutrition?.amount).toEqual({ value, unit });
    expect(result.preview).toMatchObject({ eligible: true, illustrativeStatus: 'PASS' });
  });

  it('derives the Good source of protein per-serving threshold and keeps the general condition separate', () => {
    const proteinClaim: LabelClaim = {
      ...sugars, text: 'Good source of protein', supportedClaimId: 'claim.good-source-protein',
    };
    const ordinary = { ...product, builderProductType: 'other' as const };
    const belowGeneral = check(ordinary, withNutrient('protein', '9.998'), recipe, proteinClaim);
    expect(belowGeneral.nutrition?.amount).toEqual({ value: '4.999', unit: 'g' });
    expect(belowGeneral.preview).toMatchObject({ eligible: true, illustrativeStatus: 'FAIL' });
    expect(belowGeneral.preview?.trace?.value?.checklist.find((item) => item.id === 'general-condition')?.status).toBe('NOT_MET');

    const atGeneral = check(ordinary, withNutrient('protein', '10'), recipe, proteinClaim);
    expect(atGeneral.nutrition?.amount).toEqual({ value: '5', unit: 'g' });
    expect(atGeneral.preview?.trace?.value?.checklist.find((item) => item.id === 'general-condition')?.status).toBe('MET');
    expect(atGeneral.preview?.trace?.value?.checklist.find((item) => item.id === 'threshold')?.status).toBe('NOT_MET');

    const belowDescriptor = check(ordinary, withNutrient('protein', '19.998'), recipe, proteinClaim);
    expect(belowDescriptor.nutrition?.amount).toEqual({ value: '9.999', unit: 'g' });
    expect(belowDescriptor.preview).toMatchObject({ eligible: true, illustrativeStatus: 'FAIL' });
    const atDescriptor = check(ordinary, withNutrient('protein', '20'), recipe, proteinClaim);
    expect(atDescriptor.nutrition?.amount).toEqual({ value: '10', unit: 'g' });
    expect(atDescriptor.preview).toMatchObject({ eligible: true, illustrativeStatus: 'PASS' });
    expect(atDescriptor.official.status).toBe('REVIEW REQUIRED');
    expect(atDescriptor.nipInteraction?.requiredRows).toEqual([
      { id: 'protein', label: 'Protein', available: true },
    ]);
    const unmatchedWording = check(ordinary, ingredient, recipe, { ...proteinClaim, text: 'Source of protein' });
    expect(unmatchedWording.official.value?.checklist.find((item) => item.id === 'wording')?.status).toBe('REVIEW');
    expect(unmatchedWording.preview?.eligible).toBe(false);
  });

  it('keeps protein review-only with missing values, serving data or infant-specific context', () => {
    const proteinClaim: LabelClaim = {
      ...sugars, text: 'Good source of protein', supportedClaimId: 'claim.good-source-protein',
    };
    const ordinary = { ...product, builderProductType: 'other' as const };
    const values = { ...ingredient.nutrientProfile!.values };
    delete values.protein;
    const missing = check(ordinary, { ...ingredient, nutrientProfile: { ...ingredient.nutrientProfile!, values } }, recipe, proteinClaim);
    expect(missing.nutrition?.amount).toBeUndefined();
    expect(missing.official.status).toBe('REVIEW REQUIRED');
    expect(missing.official.value?.reasons).toContain('AMOUNT_MISSING');
    expect(missing.preview?.eligible).toBe(false);
    expect(missing.nipInteraction?.requiredRows[0]?.available).toBe(false);

    const noServing = { ...ordinary, packDetails: { ...ordinary.packDetails!, servingSize: '' } };
    expect(check(noServing, ingredient, recipe, proteinClaim).nutrition?.amount).toBeUndefined();
    expect(check({ ...ordinary, claimFacts: { ...ordinary.claimFacts!, servingConfirmed: false } }, ingredient, recipe, proteinClaim)
      .preview?.eligible).toBe(false);

    const infant = check({ ...ordinary, builderProductType: 'infantFood' }, ingredient, recipe, proteinClaim);
    const infantCondition = infant.official.value?.checklist.find((item) => item.id === 'infant-protein-condition');
    expect(infant.official.status).toBe('REVIEW REQUIRED');
    expect(infantCondition?.status).toBe('REVIEW');
    expect(infantCondition?.detail).toContain('12% average-energy condition');
    expect(infantCondition?.detail).toContain('greater-than-3 g/100 kJ warning');
    expect(infant.official.value?.reasons).toContain('PROTEIN_INFANT_CONTEXT_UNRESOLVED');
    expect(infant.preview?.eligible).toBe(false);

    const untyped = check(product, ingredient, recipe, proteinClaim);
    expect(untyped.official.value?.checklist.find((item) => item.id === 'protein-product-type')?.status).toBe('REVIEW');
    expect(untyped.preview?.eligible).toBe(false);

    for (const prohibitedContexts of [
      { infantFormulaProduct: true, kava: false, alcoholAbove1_15Percent: false },
      { infantFormulaProduct: false, kava: true, alcoholAbove1_15Percent: false },
      { infantFormulaProduct: false, kava: false, alcoholAbove1_15Percent: true },
    ]) {
      const prohibited = check({ ...ordinary, claimFacts: { ...ordinary.claimFacts!, prohibitedContexts } },
        ingredient, recipe, proteinClaim);
      expect(prohibited.official.value?.reasons).toContain('PROHIBITED_CONTEXT');
      expect(prohibited.preview?.eligible).toBe(false);
    }
  });

  it.each([
    ['claim.low-energy', 'Low energy', ['energy']],
    ['claim.low-fat', 'Low fat', ['fat']],
    ['claim.low-sugars', 'Low sugars', ['sugars', 'dietaryFibre']],
    ['claim.low-sodium', 'Low sodium', ['sodium', 'potassium']],
    ['claim.good-source-dietary-fibre', 'Good source of dietary fibre', ['dietaryFibre']],
  ] as const)('reports NIP rows for %s without changing the saved NIP', (id, text, rows) => {
    const result = check(product, ingredient, recipe, { ...sugars, text, supportedClaimId: id });
    expect(result.nipInteraction?.message).toContain('REVIEW REQUIRED');
    expect(result.nipInteraction?.requiredRows.map((row) => row.id)).toEqual(rows);
    expect(result.nipInteraction?.requiredRows.every((row) => row.available)).toBe(id !== 'claim.low-sodium');
    if (id === 'claim.low-sodium') {
      expect(result.nipInteraction?.requiredRows.find((row) => row.id === 'potassium')?.available).toBe(false);
    }
  });

  it.each([
    ['claim.low-energy', 'Low energy', 'energy', '170', '170.0001'],
    ['claim.low-fat', 'Low fat', 'fat', '3', '3.0001'],
    ['claim.low-sodium', 'Low sodium', 'sodium', '120', '120.0001'],
  ] as const)('compares the unrounded %s boundary', (id, text, nutrient, at, above) => {
    const claim = { ...sugars, text, supportedClaimId: id };
    const foodAt = nutrient === 'energy'
      ? { ...ingredient, energyPer100g: { ...ingredient.energyPer100g!, value: at } }
      : withNutrient(nutrient, at);
    const foodAbove = nutrient === 'energy'
      ? { ...ingredient, energyPer100g: { ...ingredient.energyPer100g!, value: above } }
      : withNutrient(nutrient, above);
    expect(check(product, foodAt, recipe, claim).preview).toMatchObject({ eligible: true, illustrativeStatus: 'PASS' });
    expect(check(product, foodAbove, recipe, claim).preview).toMatchObject({ eligible: true, illustrativeStatus: 'FAIL' });
  });

  it('requires a current serving and complete fibre for the per-serving rule', () => {
    const claim = { ...sugars, text: 'Good source of dietary fibre', supportedClaimId: 'claim.good-source-dietary-fibre' };
    expect(check(product, withNutrient('dietaryFibre', '7.999'), recipe, claim).preview)
      .toMatchObject({ eligible: true, illustrativeStatus: 'FAIL' });
    const atFour = check(product, withNutrient('dietaryFibre', '8'), recipe, claim);
    expect(atFour.nutrition?.amount).toEqual({ value: '4', unit: 'g' });
    expect(atFour.preview).toMatchObject({ eligible: true, illustrativeStatus: 'PASS' });
    expect(atFour.official.status).toBe('REVIEW REQUIRED');
    expect(atFour.official.value?.checklist.find((item) => item.id === 'rule-approved')?.status).toBe('REVIEW');
    const atGeneralOnly = check(product, withNutrient('dietaryFibre', '4'), recipe, claim);
    expect(atGeneralOnly.nutrition?.amount).toEqual({ value: '2', unit: 'g' });
    expect(atGeneralOnly.preview).toMatchObject({ eligible: true, illustrativeStatus: 'FAIL' });
    expect(atGeneralOnly.preview?.trace?.value?.checklist.find((item) => item.id === 'general-condition')?.status).toBe('MET');
    expect(atGeneralOnly.official.status).toBe('REVIEW REQUIRED');
    const justBelow = check(product, withNutrient('dietaryFibre', '7.998'), recipe, claim);
    expect(justBelow.nutrition?.amount).toEqual({ value: '3.999', unit: 'g' });
    expect(justBelow.preview).toMatchObject({ eligible: true, illustrativeStatus: 'FAIL' });
    expect(check({ ...product, packDetails: { ...product.packDetails!, servingSize: '' } }, ingredient, recipe, claim).nutrition?.amount).toBeUndefined();
    const values = { ...ingredient.nutrientProfile!.values };
    delete values.dietaryFibre;
    expect(check(product, { ...ingredient, nutrientProfile: { ...ingredient.nutrientProfile!, values } }, recipe, claim).nutrition?.amount).toBeUndefined();
    const unconfirmedServing = check({ ...product, claimFacts: { ...product.claimFacts!, servingConfirmed: false } }, ingredient, recipe, claim);
    expect(unconfirmedServing.preview?.eligible).toBe(false);
    expect(unconfirmedServing.official.value?.reasons).toContain('SERVING_NOT_CONFIRMED');
    for (const candidate of [
      { ...product, foodState: 'asReconstituted' as const },
      { ...product, preparation: { enabled: true, kind: 'reconstituted' as const, directions: 'Mix with water' } },
      { ...product, draining: { enabled: true, directions: 'Drain before serving', servingGrams: '50',
        sourceType: 'supplier' as const, sourceReference: 'Test source', sourceDate: stamp, values: {} } },
    ]) {
      expect(check(candidate, ingredient, recipe, claim).nutrition?.amount).toBeUndefined();
    }
  });

  it('does not map unreviewed fibre wording or bypass prohibited contexts', () => {
    const sourceWording: LabelClaim = {
      ...sugars, text: 'Source of dietary fibre', supportedClaimId: undefined,
    };
    const unmatched = check(product, ingredient, recipe, sourceWording);
    expect(unmatched.official.status).toBe('REVIEW REQUIRED');
    expect(unmatched.nutrition).toBeUndefined();
    expect(unmatched.guidance.some((item) => item.id === 'rule-selection')).toBe(true);

    const goodSource = { ...sugars, text: 'Good source of dietary fibre', supportedClaimId: 'claim.good-source-dietary-fibre' };
    for (const prohibitedContexts of [
      { infantFormulaProduct: true, kava: false, alcoholAbove1_15Percent: false },
      { infantFormulaProduct: false, kava: true, alcoholAbove1_15Percent: false },
      { infantFormulaProduct: false, kava: false, alcoholAbove1_15Percent: true },
    ]) {
      const result = check({ ...product, claimFacts: { ...product.claimFacts!, prohibitedContexts } }, ingredient, recipe, goodSource);
      expect(result.official.status).toBe('REVIEW REQUIRED');
      expect(result.official.value?.reasons).toContain('PROHIBITED_CONTEXT');
      expect(result.preview?.eligible).toBe(false);
    }
  });

  it('converts liquid servings using density and rejects conflicting fibre bases', () => {
    const claim = { ...sugars, text: 'Good source of dietary fibre', supportedClaimId: 'claim.good-source-dietary-fibre' };
    const liquid: ProductRecord = { ...product, packDetails: {
      ...product.packDetails!, nutritionFoodForm: 'liquid', servingSize: '50', servingUnit: 'mL',
      nutritionDensity: { gramsPerMillilitre: '1.5', evidenceReference: 'density test', sourceDate: '' },
    }, claimFacts: { ...product.claimFacts!, foodForm: 'liquid' } };
    const result = check(liquid, ingredient, recipe, claim);
    expect(result.nutrition?.amount).toEqual({ value: '6', unit: 'g' });
    expect(result.official.inputs).toContainEqual(expect.objectContaining({ name: 'Final food density', sourceId: 'density test', value: '1.5' }));
    const conflict: IngredientRecord = { ...ingredient,
      ingredientDensity: { gramsPerMillilitre: '1', evidenceReference: '', sourceDate: '' },
      additionalNutritionPer100mL: { dietaryFibre: { value: '9', unit: 'g/100mL', sourceId: '', sourceDate: '', evidenceType: 'supplier' } },
    };
    expect(check(liquid, conflict, recipe, claim).nutrition?.amount).toBeUndefined();
  });

  it('normalizes sodium evidence to the rule unit before comparing', () => {
    const sodium = { ...ingredient, nutrientProfile: { ...ingredient.nutrientProfile!, values: {
      ...ingredient.nutrientProfile!.values,
      sodium: { ...ingredient.nutrientProfile!.values.sodium!, value: '0.12', unit: 'g/100g' as const },
    } } };
    const claim = { ...sugars, text: 'Low sodium', supportedClaimId: 'claim.low-sodium' };
    expect(check(product, sodium, recipe, claim).nutrition?.amount).toEqual({ value: '120', unit: 'mg' });
  });

  it('recalculates after a changed recipe is confirmed and otherwise withholds the stale basis', () => {
    const other: IngredientRecord = { ...withNutrient('sugars', '0'), id: 'other', name: 'Other',
      nutrientProfile: { ...withNutrient('sugars', '0').nutrientProfile!, ingredientId: 'other' } };
    const mixed: FormulationRecord = { ...recipe, lines: [
      { ...recipe.lines[0]!, quantity: { value: '50', unit: 'g' } },
      { id: 'other-line', kind: 'ingredient', ingredientId: other.id, quantity: { value: '50', unit: 'g' } },
    ] };
    const foods = [ingredient, other];
    const mixedProduct = { ...product, packDetails: { ...product.packDetails!,
      nutritionRecipeSignature: nutritionRecipeSignature(recipe.id, [mixed], foods) } };
    const evaluate = (candidate: ProductRecord, formulation: FormulationRecord) => {
      const label = makeLabelDraft(candidate, [formulation], foods);
      return buildClaimChecks(candidate, true, [sugars], label.nutrition, label)[0]!;
    };
    expect(evaluate(mixedProduct, mixed).nutrition?.amount?.value).toBe('2.5');
    const changed: FormulationRecord = { ...mixed, lines: [
      { ...mixed.lines[0]!, quantity: { value: '75', unit: 'g' } },
      { ...mixed.lines[1]!, quantity: { value: '25', unit: 'g' } },
    ] };
    expect(evaluate(mixedProduct, changed).nutrition?.amount).toBeUndefined();
    const confirmed = { ...mixedProduct, packDetails: { ...mixedProduct.packDetails!,
      nutritionRecipeSignature: nutritionRecipeSignature(recipe.id, [changed], foods) } };
    expect(evaluate(confirmed, changed).nutrition?.amount?.value).toBe('3.75');
  });

  it('does not require a serving to derive a per-100 amount or infer claim confirmations', () => {
    const noServing = { ...product, packDetails: { ...product.packDetails!, servingSize: '' } };
    expect(check(noServing).nutrition?.amount?.value).toBe('5');
    expect(check({ ...noServing, claimFacts: { ...noServing.claimFacts!, formOfFoodConfirmed: false } }).preview?.eligible).toBe(false);
    expect(check({ ...noServing, claimFacts: { ...noServing.claimFacts!, prohibitedContexts: {} } }).preview?.eligible).toBe(false);
  });

  it('uses the saved Product food form without inventing claim-specific confirmations', () => {
    const withoutClaimForm = { ...product, claimFacts: {
      formOfFoodConfirmed: true, prohibitedContexts: product.claimFacts!.prohibitedContexts,
    } };
    const result = check(withoutClaimForm);
    expect(result.preview).toMatchObject({ eligible: true, illustrativeStatus: 'PASS' });
    expect(result.official.inputs).toContainEqual(expect.objectContaining({
      name: 'Food form', value: 'solid', sourceId: 'saved Product nutrition food form', sourcePath: ['product'],
    }));
    const { claimFacts: _claimFacts, ...unknown } = product;
    expect(_claimFacts).toBeDefined();
    const unconfirmed = check(unknown);
    expect(unconfirmed.nutrition?.amount?.value).toBe('5');
    expect(unconfirmed.preview?.eligible).toBe(false);
    expect(unconfirmed.official.value?.reasons).toContain('EXCLUSIONS_NOT_CONFIRMED');
    expect(unconfirmed.official.value?.reasons).toContain('FORM_OF_FOOD_NOT_CONFIRMED');
    const conflicting = check({ ...product, claimFacts: { ...product.claimFacts!, foodForm: 'liquid' } });
    expect(conflicting.official.value?.reasons).toContain('FOOD_FORM_MISSING');
    expect(conflicting.nutrition?.amount).toBeUndefined();
  });

  it('uses current finished-food and retained nutrition, including fibre, and rejects stale evidence', () => {
    const evidence = { sourceId: 'finished test', sourceDate: '', evidenceType: 'analysis' as const };
    const initial: FormulationRecord = { ...recipe, finishedNutrition: {
      selected: true, nutrientProfile: { ingredientId: recipe.id, values: {
        sugars: { ...evidence, value: '5001', unit: 'mg/100g' },
        dietaryFibre: { ...evidence, value: '8', unit: 'g/100g' },
      } },
    } };
    const finished = { ...initial, finishedNutrition: { ...initial.finishedNutrition!,
      recipeSnapshot: finishedNutritionSnapshot(initial, [initial], [ingredient]) } };
    const finishedProduct = { ...product, packDetails: { ...product.packDetails!,
      nutritionRecipeSignature: nutritionRecipeSignature(recipe.id, [finished], [ingredient]) } };
    const fibre = { ...sugars, text: 'Good source of dietary fibre', supportedClaimId: 'claim.good-source-dietary-fibre' };
    expect(check(finishedProduct, ingredient, finished).nutrition?.amount?.value).toBe('5.001');
    expect(check(finishedProduct, ingredient, finished).official.inputs.some((entry) => entry.sourceId === 'finished test')).toBe(true);
    expect(check(finishedProduct, ingredient, finished, fibre).nutrition?.amount?.value).toBe('4');
    expect(check(finishedProduct, ingredient, finished, fibre).nipInteraction?.requiredRows[0]?.available).toBe(true);
    expect(check(finishedProduct, { ...ingredient, name: 'Changed' }, finished).nutrition?.amount).toBeUndefined();
    expect(check(finishedProduct, { ...ingredient, name: 'Changed' }, finished, fibre).nipInteraction?.requiredRows[0]?.available).toBe(false);
    const finishedWithoutFibre: FormulationRecord = { ...finished, finishedNutrition: {
      ...finished.finishedNutrition!, nutrientProfile: { ingredientId: recipe.id, values: {
        sugars: { ...evidence, value: '5001', unit: 'mg/100g' },
      } },
    } };
    const unavailableFinished = check(finishedProduct, ingredient, finishedWithoutFibre, fibre);
    expect(unavailableFinished.nutrition?.amount).toBeUndefined();
    expect(unavailableFinished.nipInteraction?.requiredRows[0]?.available).toBe(false);

    const initialRetention: FormulationRecord = { ...recipe,
      processMassProfile: { changes: [{ id: 'loss', kind: 'loss', mass: { value: '20', unit: 'g' } }], declaredFinalMass: { value: '80', unit: 'g' } },
      nutrientRetention: { selected: true, factors: {
        sugars: { percentage: '80', sourceId: 'retention test', sourceDate: '' },
        dietaryFibre: { percentage: '80', sourceId: 'retention test', sourceDate: '' },
      } },
    };
    const retained = { ...initialRetention, nutrientRetention: { ...initialRetention.nutrientRetention!,
      recipeSnapshot: finishedNutritionSnapshot(initialRetention, [initialRetention], [ingredient]) } };
    const retainedProduct = { ...product, packDetails: { ...product.packDetails!,
      nutritionRecipeSignature: nutritionRecipeSignature(recipe.id, [retained], [ingredient]) } };
    expect(check(retainedProduct, ingredient, retained).nutrition?.amount?.value).toBe('5');
    const retainedFibre = check(retainedProduct, ingredient, retained, fibre);
    expect(retainedFibre.nutrition?.amount?.value).toBe('4');
    expect(retainedFibre.nipInteraction?.requiredRows[0]?.available).toBe(true);
    expect(retainedFibre.official.inputs.some((entry) => entry.sourceId === 'retention test' && entry.value === '80')).toBe(true);
    const retentionWithoutFibre: FormulationRecord = { ...retained,
      nutrientRetention: { ...retained.nutrientRetention!, factors: {
        sugars: { percentage: '80', sourceId: 'retention test', sourceDate: '' },
      } },
    };
    const unavailableRetention = check(retainedProduct, ingredient, retentionWithoutFibre, fibre);
    expect(unavailableRetention.nutrition?.amount).toBeUndefined();
    expect(unavailableRetention.nipInteraction?.requiredRows[0]?.available).toBe(false);
  });

  it('keeps the fibre amount consistent across the review artwork and consultant report', () => {
    const fibre = { ...sugars, text: 'Good source of dietary fibre', supportedClaimId: 'claim.good-source-dietary-fibre' };
    const label = makeLabelDraft(product, [recipe], [ingredient], [], undefined, false, [fibre]);
    const result = buildClaimChecks(product, false, [fibre], label.nutrition, label)[0]!;
    const layout = makeLabelLayout(label, initialLabelLayout, undefined, [{
      text: fibre.text, reviewMessage: `${result.official.status}: ${result.official.explanation}`,
    }]);
    const notes = makeConsultantNotes(product, [recipe], [ingredient], label, {
      name: 'Fibre label', saved: false, unsaved: true, dependenciesChanged: false,
      savedLabelChanged: false, unsavedProductChanges: false, claims: [fibre], preview: { layout, settings: initialLabelLayout },
    }).flatMap((section) => section.lines).join('\n');
    expect(result.nutrition?.explanation).toContain('dietaryFibre: 4 g per serving');
    expect(result.nipInteraction?.requiredRows[0]).toMatchObject({ id: 'dietaryFibre', available: true });
    expect(result.official.status).toBe('REVIEW REQUIRED');
    expect(layout.svg).toContain('Good source of dietary fibre');
    expect(layout.svg).toContain('REVIEW REQUIRED');
    expect(notes).toContain('dietaryFibre: 4 g per serving');
    expect(notes).toContain('Dietary fibre (data available)');
    expect(notes).toContain('Good source of dietary fibre');
  });

  it('uses the same derived amount and ingredient trace in consultant notes', () => {
    const food = withNutrient('sugars', '5.0001');
    const nutrition = makeNipDraft(product, [recipe], [food]);
    const label = makeLabelDraft(product, [recipe], [food], [], undefined, false, [sugars]);
    const result = buildClaimChecks(product, false, [sugars], nutrition, label)[0]!;
    const notes = makeConsultantNotes(product, [recipe], [food], label, {
      name: 'Test label', saved: false, unsaved: true, dependenciesChanged: false,
      savedLabelChanged: false, unsavedProductChanges: false, claims: [sugars], preview: { error: 'No layout' },
    }).flatMap((section) => section.lines).join('\n');
    expect(notes).toContain(result.nutrition!.explanation);
    expect(notes).toContain('5.0001 g');
    expect(notes).toContain('product > recipe > line > ingredient');
    expect(notes).not.toContain('old manual source');
    expect(notes).toContain('Amount per 100 mL or 100 g: 5.0001 g; source saved Product nutrition');
  });
});
