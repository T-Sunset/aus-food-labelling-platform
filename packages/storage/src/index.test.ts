import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  IngredientAdditiveSource,
  ProductClassificationEvidence,
  ProductClassificationProfile,
} from '@aus-food/domain';
import {
  BackupIntegrityError,
  BackupPassphraseError,
  BackupFormatError,
  openLocalFoodStore,
  RecordValidationError,
  RepositoryConflictError,
  RepositoryCycleError,
  RepositoryNotFoundError,
  RestoreConflictError,
  StorageMarkerWriteError,
  type ApprovedVersionRecord,
  type FormulationRecord,
  type IngredientRecord,
  type LabelDraftRecord,
  type ProductRecord,
} from './index.js';

const stores: { name: string; close: () => void }[] = [];

function usageMarker(initiallyUsed = false) {
  let used = initiallyUsed;
  return {
    wasPreviouslyUsed: () => used,
    markUsed: () => { used = true; },
    clear: () => { used = false; },
    isUsed: () => used,
  };
}

async function openTestStore() {
  const name = `food-test-${crypto.randomUUID()}`;
  const store = await openLocalFoodStore({
    name,
    now: () => '2026-11-09T12:00:00.000Z',
  });
  stores.push({ name, close: store.close });
  return store;
}

afterEach(async () => {
  await Promise.all(stores.splice(0).map(async ({ name, close }) => {
    close();
    await Dexie.delete(name);
  }));
});

const ingredient: IngredientRecord = {
  id: 'ing-1',
  name: 'Oats',
  recordType: 'ingredient',
  kind: 'atomic',
  tags: ['grain'],
  createdAt: '2026-11-09T10:00:00.000Z',
  updatedAt: '2026-11-09T10:00:00.000Z',
};

const formulation: FormulationRecord = {
  id: 'form-1',
  name: 'Oat base',
  recordType: 'formulation',
  lines: [{ id: 'line-1', kind: 'ingredient', ingredientId: ingredient.id, quantity: { value: '100', unit: 'g' } }],
  tags: [],
  createdAt: '2026-11-09T10:00:00.000Z',
  updatedAt: '2026-11-09T10:00:00.000Z',
};

const product: ProductRecord = {
  id: 'product-1',
  name: 'Oat drink',
  recordType: 'product',
  formulationId: formulation.id,
  foodState: 'asSold',
  tags: ['beverage'],
  createdAt: '2026-11-09T10:00:00.000Z',
  updatedAt: '2026-11-09T10:00:00.000Z',
};

const labelDraft: LabelDraftRecord = {
  id: 'label-1', name: 'Oat label', productId: product.id,
  createdAt: '2026-11-09T10:00:00.000Z', updatedAt: '2026-11-09T10:00:00.000Z',
  dependencySignature: 'saved inputs',
  layout: {
    widthMm: 100, heightMm: 150, orientation: 'portrait',
    margins: { topMm: 6, rightMm: 6, bottomMm: 6, leftMm: 6 }, gapMm: 2,
    textSizes: {
      foodName: 3, netQuantity: 2.5, ingredients: 2.5, allergenDeclaration: 2.5,
      preparationDirections: 2.5, nutritionInformation: 2.2, advisoryStatements: 2.5,
    },
  },
};

describe('label drafts', () => {
  it('validates layout and preserves separate drafts and their product association', async () => {
    const store = await openTestStore();
    await expect(store.labels.create(labelDraft)).rejects.toBeInstanceOf(RepositoryNotFoundError);
    await store.products.create(product);
    const first = { ...labelDraft, claims: [{ id: 'claim-1', text: 'Low sugars' }] };
    const second = { ...labelDraft, id: 'label-2', name: 'Second format', claims: [{ id: 'claim-2', text: 'No added sugar' }] };
    await store.labels.create(first);
    await store.labels.create(second);
    await expect(store.labels.update(labelDraft.id, {
      name: labelDraft.name, dependencySignature: labelDraft.dependencySignature,
      layout: { ...labelDraft.layout, widthMm: 200 },
    })).rejects.toThrow(/dimensions, orientation/);
    expect(await store.labels.get(labelDraft.id)).toEqual(first);
    const saved = await store.labels.update(labelDraft.id, {
      name: 'Updated layout', dependencySignature: 'new inputs',
      layout: { ...labelDraft.layout, gapMm: 0 },
    });
    expect(saved).toMatchObject({
      productId: product.id, name: 'Updated layout', dependencySignature: 'new inputs',
      claims: first.claims,
    });
    expect(await store.labels.get('label-2')).toEqual(second);
    expect(await store.labels.list()).toHaveLength(2);
  });

  it.each(['none', 'passphrase'] as const)('restores label drafts in %s backups', async (encryption) => {
    const source = await openTestStore();
    await source.products.create(product);
    const withWording: LabelDraftRecord = { ...labelDraft, additiveWording: [{
      ingredientId: 'ing-1', additiveSourceId: 'source-1',
      selection: { route: 'schedule7Class', schedule7ClassName: 'Preservative', substanceChoice: 'schedule8Name' },
    }], packCopy: {
      supplierName: 'Local Foods Ltd',
      supplierAddress: '1 Market Road\nMelbourne VIC',
      lotIdentification: 'Lot A17',
      dateMarking: 'Best before 12 MAY 2027',
      storageInstructions: 'Keep refrigerated.',
      warningAdvisoryStatements: 'Keep chilled.',
      precautionaryAllergenStatement: 'May contain peanuts.',
      precautionaryAllergenBasis: 'Recorded cross-contact assessment on 2026-01-01.',
    }, claims: [{
      id: 'label-claim-1',
      text: 'Low sugars',
      sourceCandidateKey: '["product","product-1","name","0"]',
      classification: 'nutrition_content',
      classificationConfirmed: true,
      supportedClaimId: 'claim.low-sugars',
      nutrientAmount: { value: '1', unit: 'g' },
      evidence: { reference: 'lab-1', sourceDate: '2026-11-10' },
    }], claimCandidateDecisions: [{
      candidateKey: '["product","product-1","name","0"]',
      text: 'Low sugars',
      location: 'Product name',
      resolution: 'claim',
    }], includeDailyIntake: true };
    await source.labels.create(withWording);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'label test' });
    const target = await openTestStore();
    const passphrase = encryption === 'none' ? undefined : 'label test';
    const inspection = await target.inspectBackup(backup, passphrase);
    expect(inspection.backupCounts.labels).toBe(1);
    await target.restoreBackup(backup, passphrase ? { passphrase } : {});
    expect(await target.labels.get(labelDraft.id)).toEqual(withWording);
  });

  it('rejects malformed or duplicate label additive choices without changing saved labels', async () => {
    const store = await openTestStore();
    await store.products.create(product);
    await store.labels.create(labelDraft);
    const choice = { ingredientId: 'ing-1', additiveSourceId: 'source-1', selection: { route: 'unknown' as const } };
    await expect(store.labels.update(labelDraft.id, {
      name: labelDraft.name, layout: labelDraft.layout, dependencySignature: labelDraft.dependencySignature,
      additiveWording: [choice, choice],
    })).rejects.toThrow(/duplicate/);
    const invalid: LabelDraftRecord = {
      ...labelDraft, id: 'invalid', additiveWording: [{ ...choice, selection: { route: 'unknown' } }],
    };
    Reflect.set(invalid.additiveWording![0]!.selection, 'route', 'invalid');
    await expect(store.labels.create(invalid)).rejects.toThrow(/malformed/);
    await expect(store.labels.create({
      ...labelDraft, id: 'overlong-pack-copy', packCopy: { supplierName: 'x'.repeat(301) },
    })).rejects.toThrow(/supplierName/);
    await expect(store.labels.create({
      ...labelDraft, id: 'overlong-pal-basis', packCopy: { precautionaryAllergenBasis: 'x'.repeat(2001) },
    })).rejects.toThrow(/precautionaryAllergenBasis/);
    await expect(store.labels.create({
      ...labelDraft, id: 'invalid-label-claims', claims: [{ id: 'claim', text: ' ' }],
    })).rejects.toThrow(/Label claims/);
    const invalidDailyIntake = { ...labelDraft, id: 'invalid-daily-intake' };
    Reflect.set(invalidDailyIntake, 'includeDailyIntake', 'yes');
    await expect(store.labels.create(invalidDailyIntake)).rejects.toThrow(/daily-intake choice/);
    expect(await store.labels.get(labelDraft.id)).toEqual(labelDraft);
  });

  it.each([1, 2] as const)('inspects v%s backups without labels and requires confirmation before replacing drafts', async (version) => {
    const source = await openTestStore();
    await source.products.create(product);
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.formatVersion = version;
    envelope.payload.formatVersion = version;
    delete envelope.payload.labels;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const backup = JSON.stringify(envelope);
    const target = await openTestStore();
    await target.products.create(product);
    await target.labels.create(labelDraft);
    const inspection = await target.inspectBackup(backup);
    expect(inspection).toMatchObject({ backupFormatVersion: version, backupCounts: { labels: 0 }, existingCounts: { labels: 1 }, requiresExplicitReplace: true });
    await expect(target.restoreBackup(backup)).rejects.toBeInstanceOf(RestoreConflictError);
    expect(await target.labels.get(labelDraft.id)).toEqual(labelDraft);
    await target.restoreBackup(backup, { replaceExisting: true });
    expect(await target.labels.list()).toEqual([]);
  });

  it('restores a label with a missing product without substituting another product', async () => {
    const source = await openTestStore();
    await source.products.create(product);
    await source.labels.create(labelDraft);
    await source.products.delete(product.id);
    const backup = await source.exportBackup({ encryption: 'none' });
    const target = await openTestStore();
    await target.restoreBackup(backup);
    expect(await target.labels.get(labelDraft.id)).toEqual(labelDraft);
    expect(await target.products.list()).toEqual([]);
    await expect(target.labels.update(labelDraft.id, {
      name: labelDraft.name, layout: labelDraft.layout, dependencySignature: labelDraft.dependencySignature,
    })).rejects.toBeInstanceOf(RepositoryNotFoundError);
  });

  it('rejects invalid label data in a backup without changing the workspace', async () => {
    const source = await openTestStore();
    await source.products.create(product);
    await source.labels.create(labelDraft);
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.payload.labels[0].layout.margins.leftMm = 100;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow();
    expect(await target.labels.list()).toEqual([]);
    expect(await target.products.list()).toEqual([]);
  });
});

function emptyClassificationProfile(): ProductClassificationProfile {
  const unknownFact = () => ({ answer: 'unknown' as const, evidence: [] });
  return {
    intendedUseDescription: '',
    intendedConsumerDescription: '',
    processingDescription: '',
    presentationDescription: '',
    identityEvidence: [],
    formulatedCaffeinatedBeverage: {
      flavoured: unknownFact(),
      nonAlcoholic: unknownFact(),
      containsCaffeine: unknownFact(),
      representedForMentalPerformance: unknownFact(),
    },
    foodForInfants: {
      intendedAsNourishmentForInfants: unknownFact(),
      infantFormulaProduct: unknownFact(),
      formulatedMealReplacement: unknownFact(),
      formulatedSupplementaryFood: unknownFact(),
      unprocessedFruitOrVegetables: unknownFact(),
    },
  };
}

function classificationEvidence(id: string): ProductClassificationEvidence {
  return {
    id,
    reference: `supplier file ${id}`,
    sourceDate: '2026-11-09',
    kind: 'supplierSpecification',
  };
}

const reviewResult = {
  title: 'Ingredient evidence review',
  whatWasChecked: 'Evidence was recorded for the ingredient.',
  rule: {
    id: 'draft.evidence',
    name: 'Draft evidence rule',
    instrument: 'Australia New Zealand Food Standards Code',
    provision: '1.2.4-2',
    sourceUrl: 'https://www.legislation.gov.au/example',
    jurisdiction: 'Australia and New Zealand',
    effectiveFrom: '2026-11-09',
    version: '0.1.0-draft',
    mappingConfidence: 'Provision',
  },
  inputs: [{
    name: 'ingredient',
    value: 'Oats',
    sourceId: 'supplier-record-1',
    sourceDate: '2026-11-09',
    sourcePath: ['ing-1'],
  }],
  explanation: 'A human review is required.',
  status: 'REVIEW REQUIRED',
  applicationMode: 'CANDIDATE',
  nonCertificationStatement: 'This result assists review and does not certify legal compliance.',
} as const;

describe('workspace clearing', () => {
  it('clears drafts, labels, version history and recovery points, then resets the usage marker', async () => {
    const name = `food-clear-${crypto.randomUUID()}`;
    const legacy = new Dexie(name);
    legacy.version(1).stores({
      ingredients: 'id, name, supplierName, kind, updatedAt, *tags',
      formulations: 'id, name, updatedAt, *tags',
      products: 'id, name, formulationId, updatedAt, *tags',
      approvedVersions: 'id, &[recordType+recordId+version]',
    });
    await legacy.open();
    await legacy.table('ingredients').add(ingredient);
    legacy.close();

    const marker = usageMarker();
    const store = await openLocalFoodStore({ name, usageMarker: marker });
    stores.push({ name, close: store.close });
    await store.formulations.create(formulation);
    await store.products.create(product);
    await store.labels.create(labelDraft);
    await store.approvedVersions.approveDraft('ingredient', ingredient.id, {
      reviewDecisionId: 'clear-decision',
      reviewerId: 'reviewer-1',
      rationale: 'Workspace clearing test.',
      results: [reviewResult],
    });
    expect(await store.recoveryPoints.list()).not.toHaveLength(0);

    const result = await store.clearWorkspace();

    expect(result.usageMarkerCleared).toBe(true);
    expect(await store.ingredients.list()).toEqual([]);
    expect(await store.formulations.list()).toEqual([]);
    expect(await store.products.list()).toEqual([]);
    expect(await store.labels.list()).toEqual([]);
    expect(await store.approvedVersions.list('ingredient', ingredient.id)).toEqual([]);
    expect(await store.recoveryPoints.list()).toEqual([]);
    expect(marker.isUsed()).toBe(false);
    const backup = JSON.parse(await store.exportBackup({ encryption: 'none' })) as {
      payload: Record<string, unknown>;
    };
    expect(backup.payload).toMatchObject({
      ingredients: [],
      formulations: [],
      products: [],
      labels: [],
      approvedVersions: [],
      reviewDecisions: [],
    });

    store.close();
    const reopened = await openLocalFoodStore({ name, usageMarker: marker });
    stores.push({ name, close: reopened.close });
    expect(reopened.workspaceWasPreviouslyUsed).toBe(false);
  });
});

function approvedVersion(
  snapshot: IngredientRecord | FormulationRecord | ProductRecord,
  version = 1,
): ApprovedVersionRecord {
  const id = `${snapshot.recordType}:${snapshot.id}:${version}`;
  return {
    id,
    recordType: snapshot.recordType,
    recordId: snapshot.id,
    version,
    approvedAt: '2026-11-09T11:00:00.000Z',
    approvedBy: 'reviewer-1',
    reviewDecision: {
      id: `decision:${id}`,
      versionId: id,
      decision: 'approved',
      reviewerId: 'reviewer-1',
      decidedAt: '2026-11-09T11:00:00.000Z',
      rationale: 'Reviewed for this test.',
    },
    results: [],
    snapshot,
  };
}

describe('local draft repositories', () => {
  it.each(['none', 'passphrase'] as const)('restores incomplete recipe lines from %s backups', async (encryption) => {
    const source = await openTestStore();
    const incomplete: FormulationRecord = {
      ...formulation, incompleteRecipeLines: {
        unquantifiedLines: [{ id: 'unknown', kind: 'ingredient', ingredientId: 'other', unit: 'kg', additiveUse: 'unknown' }],
        lineOrder: ['unknown', 'line-1'],
      },
    };
    await source.formulations.create(incomplete);
    const invalid = structuredClone(incomplete.incompleteRecipeLines!);
    Reflect.set(invalid.unquantifiedLines[0]!, 'unit', 'L');
    await expect(source.formulations.update(incomplete.id, { incompleteRecipeLines: invalid })).rejects.toBeInstanceOf(RecordValidationError);
    await expect(source.formulations.update(incomplete.id, {
      incompleteRecipeLines: { ...incomplete.incompleteRecipeLines!, lineOrder: ['line-1', 'line-1'] },
    })).rejects.toBeInstanceOf(RecordValidationError);
    await expect(source.formulations.update(incomplete.id, {
      incompleteRecipeLines: {
        unquantifiedLines: [{ id: 'unknown', kind: 'formulation', formulationId: incomplete.id }],
        lineOrder: ['unknown', 'line-1'],
      },
    })).rejects.toBeInstanceOf(RepositoryCycleError);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect(await target.formulations.get(incomplete.id)).toEqual(incomplete);
  });

  it('rejects a restored cycle through an unknown recipe amount', async () => {
    const source = await openTestStore();
    await source.formulations.create({
      ...formulation, incompleteRecipeLines: {
        unquantifiedLines: [{ id: 'unknown', kind: 'ingredient', ingredientId: 'other' }],
        lineOrder: ['line-1', 'unknown'],
      },
    });
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.payload.formulations[0].incompleteRecipeLines.unquantifiedLines[0] = {
      id: 'unknown', kind: 'formulation', formulationId: formulation.id,
    };
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(/circular/);
    expect(await target.formulations.list()).toEqual([]);
  });

  it('reports the full compound cycle and rolls back edits and restores', async () => {
    const source = await openTestStore();
    const first = { ...formulation, id: 'a', name: 'Cake' };
    const second: FormulationRecord = {
      ...formulation, id: 'b', name: 'Sauce recipe', lines: [],
      incompleteRecipeLines: {
        unquantifiedLines: [{ id: 'nested', kind: 'formulation', formulationId: first.id }],
        lineOrder: ['nested'],
      },
    };
    const compound: IngredientRecord = {
      ...ingredient, id: 'b', name: 'Sauce', kind: 'compound', compoundFormulationId: second.id,
    };
    await source.formulations.create(first);
    await source.formulations.create(second);
    await source.ingredients.create(compound);
    const incompleteRecipeLines = {
      unquantifiedLines: [{ id: 'blend', kind: 'ingredient' as const, ingredientId: compound.id }],
      lineOrder: ['line-1', 'blend'],
    };
    const path = 'Recipe "Cake" -> Ingredient "Sauce" -> Recipe "Sauce recipe" -> Recipe "Cake"';
    await expect(source.formulations.update(first.id, { incompleteRecipeLines }))
      .rejects.toThrow(path);
    expect(await source.formulations.get(first.id)).toEqual(first);

    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.payload.formulations.find((record: FormulationRecord) => record.id === first.id).incompleteRecipeLines = incompleteRecipeLines;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await target.ingredients.create(ingredient);
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(path);
    expect(await target.ingredients.list()).toEqual([ingredient]);
    expect(await target.formulations.list()).toEqual([]);
  });
  it.each(['none', 'passphrase'] as const)('saves per-use additive details through %s backups', async (encryption) => {
    const source = await openTestStore();
    const direct: IngredientRecord = {
      ...ingredient, id: 'direct', name: 'Example additive', directAdditiveSourceId: 'direct-source',
      additiveSources: [{ id: 'direct-source', additiveName: 'Example additive', sourceStatus: 'unknown' }],
    };
    await source.ingredients.create(direct);
    const record: FormulationRecord = {
      ...formulation,
      lines: [{ id: 'one', kind: 'ingredient', ingredientId: direct.id, quantity: { value: '5', unit: 'g' }, additiveUse: 'added' }],
      supplierComposition: {
        coverage: 'partial',
        unquantifiedComponents: [{ id: 'two', kind: 'ingredient', ingredientId: direct.id, additiveUse: 'processingAid' }],
      },
    };
    await source.formulations.create(record);
    const invalid = structuredClone(record);
    Reflect.set(invalid.lines[0]!, 'additiveUse', 'carriedOver');
    await expect(source.formulations.update(record.id, { lines: invalid.lines })).rejects.toBeInstanceOf(RecordValidationError);
    const invalidComponent = structuredClone(record.supplierComposition!);
    Reflect.set(invalidComponent.unquantifiedComponents![0]!, 'additiveUse', 'carriedOver');
    await expect(source.formulations.update(record.id, { supplierComposition: invalidComponent })).rejects.toBeInstanceOf(RecordValidationError);
    const wrongKind = { id: 'nested', kind: 'formulation' as const, formulationId: 'other', quantity: { value: '1', unit: 'g' as const }, additiveUse: 'added' };
    await expect(source.formulations.update(record.id, { lines: [wrongKind] })).rejects.toBeInstanceOf(RecordValidationError);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'test-passphrase' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'test-passphrase' });
    expect(await target.formulations.get(record.id)).toEqual(record);
  });
  it.each(['none', 'passphrase'] as const)('validates and round-trips processing details in %s backups', async (encryption) => {
    const source = await openTestStore();
    const processed: FormulationRecord = {
      ...formulation,
      processMassProfile: {
        changes: [{ id: 'loss', kind: 'loss', mass: { value: '20', unit: 'g' } }],
        declaredFinalMass: { value: '80', unit: 'g' },
      },
    };
    await source.formulations.create(processed);
    await expect(source.formulations.update(processed.id, {
      processMassProfile: { changes: [{ id: 'invalid', kind: 'loss', mass: { value: '0', unit: 'g' } }] },
    })).rejects.toBeInstanceOf(RecordValidationError);
    const incomplete: FormulationRecord = {
      ...formulation, id: 'incomplete-process',
      processMassProfile: {
        entryMethod: 'changes', complete: false,
        changes: [{ id: 'unknown-loss', kind: 'loss', description: 'Baking', material: 'water' }],
        declaredFinalMass: { value: '80', unit: 'g' },
      },
    };
    await source.formulations.create(incomplete);
    await expect(source.formulations.update(incomplete.id, {
      processMassProfile: { ...incomplete.processMassProfile!, complete: true },
    })).rejects.toBeInstanceOf(RecordValidationError);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'test-passphrase' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'test-passphrase' });
    expect(await target.formulations.get(processed.id)).toEqual(processed);
    expect(await target.formulations.get(incomplete.id)).toEqual(incomplete);
  });
  it.each(['none', 'passphrase'] as const)('validates and restores finished nutrition in %s backups', async (encryption) => {
    const source = await openTestStore();
    const record: FormulationRecord = {
      ...formulation, finishedNutrition: {
        selected: true, recipeSnapshot: 'recipe snapshot',
        energyPer100g: { value: '200', sourceId: 'Lab', sourceDate: '2026-01-01', evidenceType: 'analysis' },
        nutrientProfile: { ingredientId: formulation.id, values: {
          vitaminA: { value: '5', unit: 'ug/100g', sourceId: 'Lab', sourceDate: '2026-01-01', evidenceType: 'analysis', expression: 'retinolEquivalents' },
        } },
      },
    };
    await source.formulations.create(record);
    await expect(source.formulations.update(record.id, {
      finishedNutrition: { ...record.finishedNutrition!, nutrientProfile: { ingredientId: 'wrong', values: {} } },
    })).rejects.toBeInstanceOf(RecordValidationError);
    await expect(source.formulations.update(record.id, {
      finishedNutrition: { ...record.finishedNutrition!, energyPer100g: { value: '-1', sourceId: 'Lab', sourceDate: '2026-01-01' } },
    })).rejects.toBeInstanceOf(RecordValidationError);
    await source.approvedVersions.create(approvedVersion(record));
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'test-passphrase' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'test-passphrase' });
    expect(await target.formulations.get(record.id)).toEqual(record);
    expect((await target.approvedVersions.get(approvedVersion(record).id))?.snapshot).toEqual(record);
  });
  it.each(['none', 'passphrase'] as const)('validates and restores nutrient retention in %s backups', async (encryption) => {
    const source = await openTestStore();
    const record: FormulationRecord = {
      ...formulation, nutrientRetention: { selected: true, recipeSnapshot: 'recipe snapshot', factors: {
        protein: { percentage: '80', sourceId: 'Evidence', sourceDate: '2026-01-01' },
        vitaminC: { percentage: '', sourceId: '', sourceDate: '' },
      } },
    };
    await source.formulations.create(record);
    await expect(source.formulations.update(record.id, { nutrientRetention: {
      ...record.nutrientRetention!, factors: { protein: { percentage: '100.1', sourceId: 'Evidence', sourceDate: '2026-01-01' } },
    } })).rejects.toBeInstanceOf(RecordValidationError);
    await expect(source.formulations.update(record.id, { nutrientRetention: {
      ...record.nutrientRetention!, factors: { protein: { percentage: '100.00000000000000001', sourceId: 'Evidence', sourceDate: '2026-01-01' } },
    } })).rejects.toBeInstanceOf(RecordValidationError);
    await expect(source.formulations.update(record.id, { nutrientRetention: {
      ...record.nutrientRetention!, factors: { protein: { percentage: '50', sourceId: 'Evidence', sourceDate: '2026-02-31' } },
    } })).rejects.toBeInstanceOf(RecordValidationError);
    await expect(source.formulations.update(record.id, { finishedNutrition: { selected: true } }))
      .rejects.toBeInstanceOf(RecordValidationError);
    await source.approvedVersions.create(approvedVersion(record));
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'test-passphrase' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'test-passphrase' });
    expect(await target.formulations.get(record.id)).toEqual(record);
    expect((await target.approvedVersions.get(approvedVersion(record).id))?.snapshot).toEqual(record);
  });
  it.each(['none', 'passphrase'] as const)('validates and restores preparation details in %s backups', async (encryption) => {
    const source = await openTestStore();
    const record: ProductRecord = { ...product, preparation: {
      enabled: true, kind: 'reconstituted', directions: 'Mix with water',
      productAmount: { value: '25', unit: 'g' }, addedIngredientId: ingredient.id,
      addedAmount: { value: '75', unit: 'mL' }, preparedServing: { value: '100', unit: 'g' },
      preparedDensity: { gramsPerMillilitre: '1', evidenceReference: '', sourceDate: '' },
      mixingConfirmed: true, confirmationSnapshot: 'preparation snapshot',
    } };
    await source.products.create(record);
    await expect(source.products.update(record.id, { preparation: {
      ...record.preparation!, addedAmount: { value: '0', unit: 'g' },
    } })).rejects.toBeInstanceOf(RecordValidationError);
    await expect(source.products.update(record.id, { preparation: {
      ...record.preparation!, preparedDensity: { gramsPerMillilitre: '1', evidenceReference: '', sourceDate: '2026-02-31' },
    } })).rejects.toBeInstanceOf(RecordValidationError);
    await source.approvedVersions.create(approvedVersion(record));
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'test-passphrase' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'test-passphrase' });
    expect(await target.products.get(record.id)).toEqual(record);
    expect((await target.approvedVersions.get(approvedVersion(record).id))?.snapshot).toEqual(record);
  });
  it.each(['none', 'passphrase'] as const)('validates and restores drained nutrition in %s backups', async (encryption) => {
    const source = await openTestStore();
    const record: ProductRecord = { ...product, draining: {
      enabled: true, directions: 'Drain before eating.', servingGrams: '40',
      sourceType: 'analysis', sourceReference: 'Drained analysis', sourceDate: '2026-01-01',
      values: { protein: '12', sodium: '0' }, confirmationSnapshot: 'drained snapshot',
    } };
    await source.products.create(record);
    await expect(source.products.update(record.id, { draining: {
      ...record.draining!, values: { protein: '-1' },
    } })).rejects.toBeInstanceOf(RecordValidationError);
    await expect(source.products.update(record.id, { draining: {
      ...record.draining!, servingGrams: '0',
    } })).rejects.toBeInstanceOf(RecordValidationError);
    await source.approvedVersions.create(approvedVersion(record));
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'test-passphrase' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'test-passphrase' });
    expect(await target.products.get(record.id)).toEqual(record);
    expect((await target.approvedVersions.get(approvedVersion(record).id))?.snapshot).toEqual(record);
  });
  it.each(['none', 'passphrase'] as const)('validates and restores consumer directions in %s backups', async (encryption) => {
    const source = await openTestStore();
    const record: ProductRecord = { ...product, consumerDirections: 'present', otherConsumerDirections: true,
      otherConsumerDirectionsText: 'Warm before serving.' };
    await source.products.create(record);
    await expect(source.products.update(record.id, { consumerDirections: 'invalid' as NonNullable<ProductRecord['consumerDirections']> }))
      .rejects.toBeInstanceOf(RecordValidationError);
    await expect(source.products.update(record.id, { otherConsumerDirectionsText: 'x'.repeat(1001) }))
      .rejects.toBeInstanceOf(RecordValidationError);
    await source.approvedVersions.create(approvedVersion(record));
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'test-passphrase' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'test-passphrase' });
    expect(await target.products.get(record.id)).toEqual(record);
    expect((await target.approvedVersions.get(approvedVersion(record).id))?.snapshot).toEqual(record);
  });
  it('rejects consumer directions disguised as a version 1 backup', async () => {
    const source = await openTestStore();
    await source.products.create({ ...product, consumerDirections: 'none' });
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.formatVersion = 1;
    envelope.payload.formatVersion = 1;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(/Version 1 backups cannot contain preparation or draining/);
    expect(await target.products.list()).toEqual([]);
  });
  it('rejects drained evidence disguised as a version 1 backup', async () => {
    const source = await openTestStore();
    await source.products.create({ ...product, draining: { enabled: true, values: { protein: '12' } } });
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.formatVersion = 1;
    envelope.payload.formatVersion = 1;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(/Version 1 backups cannot contain preparation or draining/);
    expect(await target.products.list()).toEqual([]);
  });
  it('creates, reads, lists, updates and deletes ingredient, formulation and product records', async () => {
    const store = await openTestStore();
    await store.ingredients.create(ingredient);
    await store.formulations.create(formulation);
    await store.products.create(product);

    expect(await store.ingredients.get(ingredient.id)).toEqual(ingredient);
    expect(await store.formulations.list()).toEqual([formulation]);
    expect(await store.products.list()).toEqual([product]);

    const updated = await store.ingredients.update(ingredient.id, { name: 'Rolled oats' });
    expect(updated).toMatchObject({
      ...ingredient,
      name: 'Rolled oats',
      updatedAt: '2026-11-09T12:00:00.000Z',
    });
    expect(await store.ingredients.get(ingredient.id)).toEqual(updated);

    await store.products.delete(product.id);
    expect(await store.products.get(product.id)).toBeUndefined();
    await expect(store.products.delete(product.id)).rejects.toBeInstanceOf(RepositoryNotFoundError);
  });

  it('rejects duplicate IDs, missing updates and invalid records', async () => {
    const store = await openTestStore();
    await store.ingredients.create(ingredient);
    await expect(store.ingredients.create(ingredient)).rejects.toBeInstanceOf(RepositoryConflictError);
    await expect(store.ingredients.update('missing', { name: 'Not found' }))
      .rejects.toBeInstanceOf(RepositoryNotFoundError);
    await expect(store.ingredients.create({
      ...ingredient,
      id: 'ing-invalid',
      tags: ['duplicate', 'duplicate'],
    })).rejects.toBeInstanceOf(RecordValidationError);
    await expect(store.ingredients.update(ingredient.id, {
      kind: 'atomic',
      compoundFormulationId: 'form-1',
    })).rejects.toBeInstanceOf(RecordValidationError);
  });

  it('stores additive source identity, status, concentration and dated evidence with the ingredient path', async () => {
    const source: IngredientAdditiveSource = {
    id: 'additive-source-1',
    additiveName: 'Example preservative',
    codeNumber: '999',
    technologicalPurposes: ['preservation'],
    concentration: {
      value: '12',
      unit: 'mgPerKg',
      basis: 'asSupplied',
    },
    sourceEvidence: [{
      id: 'additive-evidence-1',
      reference: 'Supplier specification, section 4',
      sourceDate: '2026-11-09',
      kind: 'supplierSpecification',
    }],
    sourceStatus: 'carriedOver',
    allergenAssessments: { milk: 'present' },
    declarationSelection: {
      route: 'schedule7Class',
      schedule7ClassName: 'Example source class',
      substanceChoice: 'schedule8Name',
    },
    };
    const ingredientWithAdditive: IngredientRecord = {
    ...ingredient,
    additiveSources: [source, {
      id: 'additive-source-2',
      additiveName: 'Unspecified additive',
      sourceStatus: 'unknown',
    }],
    };
    const store = await openTestStore();
    await store.ingredients.create(ingredientWithAdditive);

    expect(await store.ingredients.get(ingredient.id)).toEqual(ingredientWithAdditive);

    const backup = await store.exportBackup({ encryption: 'none' });
    const restored = await openTestStore();
    await restored.restoreBackup(backup);
    expect(await restored.ingredients.get(ingredient.id)).toEqual(ingredientWithAdditive);
  });

  it('rejects malformed additive concentration and evidence while allowing missing source details', async () => {
    const store = await openTestStore();
    await expect(store.ingredients.create({
    ...ingredient,
    id: 'ing-zero-additive',
    additiveSources: [{
      id: 'additive-source-zero',
      additiveName: 'Example preservative',
      sourceStatus: 'unknown',
      concentration: { value: '0', unit: 'mgPerKg', basis: 'unknown' },
    }],
    })).rejects.toBeInstanceOf(RecordValidationError);

    await expect(store.ingredients.create({
    ...ingredient,
    id: 'ing-invalid-additive-evidence',
    additiveSources: [{
      id: 'additive-source-invalid-evidence',
      additiveName: 'Example preservative',
      sourceStatus: 'added',
      sourceEvidence: [{
        id: 'invalid-evidence',
        reference: 'Supplier specification',
        sourceDate: 'not-a-date',
        kind: 'supplierSpecification',
      }],
    }],
    })).rejects.toBeInstanceOf(RecordValidationError);

    await expect(store.ingredients.create({
    ...ingredient,
    id: 'ing-additive-allergen-without-evidence',
    additiveSources: [{
      id: 'additive-source-no-allergen-evidence',
      additiveName: 'Example preservative',
      sourceStatus: 'unknown',
      allergenAssessments: { milk: 'present' },
    }],
    })).resolves.toBeUndefined();
    expect(await store.ingredients.get('ing-additive-allergen-without-evidence')).toMatchObject({
      additiveSources: [{ allergenAssessments: { milk: 'present' } }],
    });

    const incomplete: IngredientRecord = {
    ...ingredient,
    id: 'ing-incomplete-additive',
    additiveSources: [{
      id: 'additive-source-incomplete',
      additiveName: 'Unspecified additive',
      sourceStatus: 'unknown',
    }],
    };
    await store.ingredients.create(incomplete);
    expect(await store.ingredients.get(incomplete.id)).toEqual(incomplete);
  });

  it('stores dated classification facts and their source references with a product draft', async () => {
    const store = await openTestStore();
    const profile = emptyClassificationProfile();
    const productWithClassification: ProductRecord = {
      ...product,
      classificationProfile: {
        ...profile,
        intendedUseDescription: 'Presented as a flavoured beverage',
        formulatedCaffeinatedBeverage: {
          ...profile.formulatedCaffeinatedBeverage,
          flavoured: {
            answer: 'yes',
            evidence: [classificationEvidence('flavour-spec')],
          },
        },
      },
    };

    await store.products.create(productWithClassification);

    expect(await store.products.get(product.id)).toEqual(productWithClassification);
  });

  it('stores and validates person-entered additive and name inputs on a product', async () => {
    const store = await openTestStore();
    const withInputs: ProductRecord = {
      ...product,
      additiveNameInputs: {
        confirmedCohorts: ['food_for_infants'],
        additiveCategoryId: 'category-13-2',
        outputUnit: 'mg/kg',
        noProcessMassChangeConfirmed: true,
        gmpConfirmed: false,
        addedSugarsPer100g: '4.5',
        sugarsBasisConfirmed: true,
        evidence: { reference: 'calc sheet', sourceDate: '2026-11-10' },
        finalDensity: { gramsPerMillilitre: '1.03', evidenceReference: 'lab note', sourceDate: '2026-11-10' },
      },
    };
    await store.products.create(withInputs);
    expect(await store.products.get(product.id)).toEqual(withInputs);
    const unsourcedDensity = { gramsPerMillilitre: '1.03', evidenceReference: '', sourceDate: '' };
    await store.products.update(product.id, { additiveNameInputs: {
      ...withInputs.additiveNameInputs!, finalDensity: unsourcedDensity,
    } });
    expect((await store.products.get(product.id))?.additiveNameInputs?.finalDensity).toEqual(unsourcedDensity);

    const invalid: Record<string, unknown>[] = [
      { confirmedCohorts: ['bread'] },
      { confirmedCohorts: ['food_for_infants', 'food_for_infants'] },
      { confirmedCohorts: [], addedSugarsPer100g: '-1' },
      { confirmedCohorts: [], addedSugarsPer100g: 'abc' },
      { confirmedCohorts: [], outputUnit: 'g/kg' },
      { confirmedCohorts: [], evidence: { reference: 'x', sourceDate: 'tomorrow' } },
      { confirmedCohorts: [], finalDensity: { gramsPerMillilitre: '0', evidenceReference: 'x', sourceDate: '2026-11-10' } },
      { confirmedCohorts: [], gmpConfirmed: 'yes' },
    ];
    for (const additiveNameInputs of invalid) {
      await expect(
        store.products.update(product.id, { additiveNameInputs } as never),
      ).rejects.toBeInstanceOf(RecordValidationError);
    }
  });

  it('stores claims exactly as entered and never classifies them automatically (CLAIM-006)', async () => {
    const store = await openTestStore();
    const withClaims: ProductRecord = {
      ...product,
      claims: [
        { id: 'c1', text: '  LOW sugars!  ' },
        {
          id: 'c2',
          text: 'Low in fat',
          classification: 'nutrition_content',
          classificationConfirmed: true,
          supportedClaimId: 'low-fat',
        },
        { id: 'c3', text: '100% natural', classification: 'not_code_regulated', classificationConfirmed: true },
      ],
    };
    await store.products.create(withClaims);
    const saved = await store.products.get(product.id);
    expect(saved).toEqual(withClaims);
    expect(saved && 'claims' in saved ? saved.claims?.[0]?.classification : 'x').toBeUndefined();

    const invalid: unknown[] = [
      'low fat',
      [{ id: 'a', text: '' }],
      [{ id: 'a', text: '   ' }],
      [{ id: '', text: 'x' }],
      [{ id: 'a', text: 'x' }, { id: 'a', text: 'y' }],
      [{ id: 'a', text: 'x', classification: 'tasty' }],
      [{ id: 'a', text: 'x', classificationConfirmed: 'yes' }],
      [{ id: 'a', text: 'x', classificationConfirmed: true }],
      [{ id: 'a', text: 'x', supportedClaimId: 'low-fat' }],
      [{ id: 'a', text: 'x', classification: 'health', supportedClaimId: 'low-fat' }],
      [{ id: 'a', text: 'x', classification: 'nutrition_content', supportedClaimId: '' }],
    ];
    for (const claims of invalid) {
      await expect(store.products.update(product.id, { claims } as never)).rejects.toBeInstanceOf(
        RecordValidationError,
      );
    }
  });

  it('stores claim figures and product claim facts, and rejects malformed ones', async () => {
    const store = await openTestStore();
    const full: ProductRecord = {
      ...product,
      claims: [
        {
          id: 'c1',
          text: 'Low sugars',
          classification: 'nutrition_content',
          classificationConfirmed: true,
          supportedClaimId: 'claim.low-sugars',
          nutrientAmount: { value: '0', unit: 'g' },
          evidence: { reference: 'lab-1', sourceDate: '2026-11-10' },
        },
      ],
      claimFacts: {
        foodForm: 'liquid',
        formOfFoodConfirmed: true,
        prohibitedContexts: { infantFormulaProduct: false, kava: false, alcoholAbove1_15Percent: false },
      },
    };
    await store.products.create(full);
    expect(await store.products.get(product.id)).toEqual(full);

    const badClaims: unknown[] = [
      [{ id: 'a', text: 'x', nutrientAmount: { value: '-1', unit: 'g' } }],
      [{ id: 'a', text: 'x', nutrientAmount: { value: '', unit: 'g' } }],
      [{ id: 'a', text: 'x', nutrientAmount: { value: '1', unit: '' } }],
      [{ id: 'a', text: 'x', evidence: { reference: 'r', sourceDate: 'yesterday' } }],
    ];
    for (const claims of badClaims) {
      await expect(store.products.update(product.id, { claims } as never)).rejects.toBeInstanceOf(
        RecordValidationError,
      );
    }
    const badFacts: unknown[] = [
      'liquid',
      { foodForm: 'gas' },
      { formOfFoodConfirmed: 'yes' },
      { prohibitedContexts: 'none' },
      { prohibitedContexts: { kava: 'no' } },
    ];
    for (const claimFacts of badFacts) {
      await expect(store.products.update(product.id, { claimFacts } as never)).rejects.toBeInstanceOf(
        RecordValidationError,
      );
    }
  });

  it('stores pack details and rejects malformed ones', async () => {
    const store = await openTestStore();
    const packDetails = { servingSize: '250', servingUnit: 'mL' as const, servingsPerPack: '2', netQuantity: '500', netUnit: 'mL' as const };
    await store.products.create({ ...product, packDetails, builderProductType: 'other' });
    expect((await store.products.get(product.id))?.packDetails).toEqual(packDetails);
    expect((await store.products.get(product.id))?.builderProductType).toBe('other');

    const bad: unknown[] = [
      'big',
      { servingSize: '0' },
      { servingSize: '-1' },
      { servingsPerPack: 'two' },
      { netQuantity: 500 },
      { netUnit: 'kg' },
      { servingUnit: 'kg' },
      { nutritionFoodForm: 'unknown' },
      { nutritionRecipeSignature: '' },
      { nutritionDensity: { gramsPerMillilitre: '0', evidenceReference: 'test', sourceDate: '2026-01-01' } },
      { nutritionDensity: { gramsPerMillilitre: '1', evidenceReference: '', sourceDate: '2026-02-31' } },
      { nutritionDensity: { gramsPerMillilitre: '1', evidenceReference: 'test', sourceDate: 'yesterday' } },
    ];
    for (const value of bad) {
      await expect(store.products.update(product.id, { packDetails: value } as never)).rejects.toBeInstanceOf(
        RecordValidationError,
      );
    }
    const unsourcedDensity = { gramsPerMillilitre: '1', evidenceReference: '', sourceDate: '' };
    await store.products.update(product.id, { packDetails: { nutritionDensity: unsourcedDensity } });
    expect((await store.products.get(product.id))?.packDetails?.nutritionDensity).toEqual(unsourcedDensity);
    await expect(store.products.update(product.id, { builderProductType: 'unknown' } as never))
      .rejects.toBeInstanceOf(RecordValidationError);
  });

  it('validates explicit ingredient coverage confirmations', async () => {
    const store = await openTestStore();
    await store.ingredients.create({ ...ingredient, allergensConfirmed: true, additivesConfirmed: false });
    expect(await store.ingredients.get(ingredient.id)).toMatchObject({
      allergensConfirmed: true, additivesConfirmed: false,
    });

    await expect(store.ingredients.update(ingredient.id, { allergensConfirmed: 'yes' } as never))
      .rejects.toBeInstanceOf(RecordValidationError);
    await expect(store.ingredients.update(ingredient.id, { additivesConfirmed: 'yes' } as never))
      .rejects.toBeInstanceOf(RecordValidationError);
    await expect(store.ingredients.update(ingredient.id, {
      coverageSpecification: { reference: 'spec', sourceDate: 'yesterday' },
    } as never)).rejects.toBeInstanceOf(RecordValidationError);
  });

  it('stores supplier energy and rejects incomplete or malformed evidence', async () => {
    const store = await openTestStore();
    const energyPer100g = { value: '100', sourceId: 'spec', sourceDate: '2026-01-01' };
    await store.ingredients.create({ ...ingredient, energyPer100g });
    expect((await store.ingredients.get(ingredient.id))?.energyPer100g).toEqual(energyPer100g);
    for (const bad of [
      { ...energyPer100g, value: '-1' },
      { ...energyPer100g, sourceDate: 'yesterday' },
    ]) {
      await expect(store.ingredients.update(ingredient.id, { energyPer100g: bad })).rejects.toBeInstanceOf(RecordValidationError);
    }
  });
});

describe('immutable approved versions', () => {
  it('stores independent, read-only snapshots and supports distinct version history', async () => {
    const store = await openTestStore();
    await store.ingredients.create(ingredient);
    const snapshot = await store.ingredients.get(ingredient.id);
    if (snapshot === undefined) {
      throw new Error('Expected the ingredient draft to exist');
    }
    const first = approvedVersion(snapshot);
    await store.approvedVersions.create(first);

    await store.ingredients.update(ingredient.id, { name: 'Updated oats' });
    expect((await store.approvedVersions.get(first.id))?.snapshot.name).toBe('Oats');
    const readVersion = await store.approvedVersions.get(first.id);
    if (readVersion === undefined) {
      throw new Error('Expected the approved version to exist');
    }
    Object.assign(readVersion.snapshot, { name: 'Changed only in memory' });
    expect((await store.approvedVersions.get(first.id))?.snapshot.name).toBe('Oats');

    const updatedDraft = await store.ingredients.get(ingredient.id);
    if (updatedDraft === undefined) {
      throw new Error('Expected the ingredient draft to exist');
    }
    const second = approvedVersion(updatedDraft, 2);
    await store.approvedVersions.create(second);
    expect(await store.approvedVersions.list('ingredient', ingredient.id)).toHaveLength(2);
  });

  it('rejects overwriting approved versions and mismatched or invalid snapshots', async () => {
    const store = await openTestStore();
    await store.ingredients.create(ingredient);
    const version = approvedVersion(ingredient);
    await store.approvedVersions.create(version);
    await expect(store.approvedVersions.create(version)).rejects.toBeInstanceOf(RepositoryConflictError);
    const duplicateDecisionVersion = approvedVersion(ingredient, 2);
    await expect(store.approvedVersions.create({
      ...duplicateDecisionVersion,
      reviewDecision: {
        ...version.reviewDecision,
        versionId: duplicateDecisionVersion.id,
      },
    })).rejects.toBeInstanceOf(RepositoryConflictError);
    await expect(store.approvedVersions.create({
      ...version,
      id: 'wrong-snapshot',
      recordId: 'different-id',
    })).rejects.toBeInstanceOf(RecordValidationError);
    await expect(store.approvedVersions.create({
      ...version,
      id: 'invalid-version',
      version: 0,
    })).rejects.toBeInstanceOf(RecordValidationError);
  });
});

describe('transactional approval', () => {
  it('writes the version snapshot and review decision atomically', async () => {
    const store = await openTestStore();
    await store.ingredients.create(ingredient);
    const approved = await store.approvedVersions.approveDraft('ingredient', ingredient.id, {
      reviewDecisionId: 'decision-1',
      reviewerId: 'reviewer-1',
      rationale: 'Reviewed ingredient evidence.',
      results: [reviewResult],
    });
    expect(approved).toMatchObject({
      version: 1,
      snapshot: ingredient,
      results: [reviewResult],
      reviewDecision: {
        id: 'decision-1',
        versionId: approved.id,
        decision: 'approved',
      },
    });

    await expect(store.approvedVersions.approveDraft('ingredient', ingredient.id, {
      reviewDecisionId: 'decision-1',
      reviewerId: 'reviewer-1',
      rationale: 'Duplicate decision id forces transaction abort.',
    })).rejects.toBeInstanceOf(RepositoryConflictError);
    expect(await store.approvedVersions.list('ingredient', ingredient.id)).toHaveLength(1);
    expect(await store.recoveryPoints.list()).toHaveLength(0);
  });
});

describe('schema migrations and recovery points', () => {
  it('preserves a pre-migration snapshot and marks legacy decisions as unverified', async () => {
    const name = `food-legacy-${crypto.randomUUID()}`;
    const legacy = new Dexie(name);
    legacy.version(1).stores({
      ingredients: 'id, name, supplierName, kind, updatedAt, *tags',
      formulations: 'id, name, updatedAt, *tags',
      products: 'id, name, formulationId, updatedAt, *tags',
      approvedVersions: 'id, &[recordType+recordId+version]',
    });
    await legacy.open();
    await legacy.table('ingredients').add(ingredient);
    await legacy.table('approvedVersions').add({
      id: 'ingredient:ing-1:1',
      recordType: 'ingredient',
      recordId: 'ing-1',
      version: 1,
      approvedAt: '2026-11-09T11:00:00.000Z',
      approvedBy: 'reviewer-1',
      snapshot: ingredient,
    });
    legacy.close();

    const marker = usageMarker();
    const store = await openLocalFoodStore({ name, usageMarker: marker });
    stores.push({ name, close: store.close });
    const recoveryPoints = await store.recoveryPoints.list();
    expect(recoveryPoints.find((point) => point.id === 'migration-1-2')?.records.ingredients).toEqual([ingredient]);
    expect(recoveryPoints.find((point) => point.id === 'migration-3-4')?.records.reviewDecisions).toHaveLength(1);
    expect((await store.approvedVersions.get('ingredient:ing-1:1'))?.reviewDecision.decision)
      .toBe('legacy_unverified');
    expect(marker.isUsed()).toBe(true);
  });

  it('rolls back a failed upgrade and retains the original schema and records', async () => {
    const name = `food-legacy-broken-${crypto.randomUUID()}`;
    const legacy = new Dexie(name);
    legacy.version(1).stores({
      ingredients: 'id, name, supplierName, kind, updatedAt, *tags',
      formulations: 'id, name, updatedAt, *tags',
      products: 'id, name, formulationId, updatedAt, *tags',
      approvedVersions: 'id, &[recordType+recordId+version]',
    });
    await legacy.open();
    await legacy.table('ingredients').add(ingredient);
    await legacy.table('approvedVersions').add({
      id: 'broken-version',
      recordType: 'ingredient',
      recordId: 'ing-1',
      version: 1,
      approvedAt: 'not-a-date',
      approvedBy: 'reviewer-1',
      snapshot: ingredient,
    });
    legacy.close();

    await expect(openLocalFoodStore({ name })).rejects.toThrow('legacy approved version');
    const stillLegacy = new Dexie(name);
    stillLegacy.version(1).stores({
      ingredients: 'id, name, supplierName, kind, updatedAt, *tags',
      formulations: 'id, name, updatedAt, *tags',
      products: 'id, name, formulationId, updatedAt, *tags',
      approvedVersions: 'id, &[recordType+recordId+version]',
    });
    await stillLegacy.open();
    expect(await stillLegacy.table('ingredients').get(ingredient.id)).toEqual(ingredient);
    expect((await stillLegacy.table('approvedVersions').get('broken-version'))?.approvedAt).toBe('not-a-date');
    stillLegacy.close();
    await Dexie.delete(name);
  });
});

describe('versioned workspace backups', () => {
  it.each(['none', 'passphrase'] as const)('preserves unsourced answers and optional source details in %s backups', async (encryption) => {
    const source = await openTestStore();
    const profile = emptyClassificationProfile();
    const savedProduct: ProductRecord = {
      ...product,
      classificationProfile: {
        ...profile,
        formulatedCaffeinatedBeverage: {
          ...profile.formulatedCaffeinatedBeverage,
          flavoured: { answer: 'yes', evidence: [], previousEvidence: [classificationEvidence('old-answer')] },
          nonAlcoholic: { answer: 'conflicting', evidence: [] },
          containsCaffeine: { answer: 'yes', evidence: [{ ...classificationEvidence('existing'), sourceDate: '' }] },
        },
      },
      additiveNameInputs: { confirmedCohorts: [], evidence: { reference: 'Calculation', sourceDate: '' } },
      claims: [{ id: 'claim-1', text: 'Low sugars', evidence: { reference: '', sourceDate: '2026-11-10' } }],
    };
    const savedFormulation: FormulationRecord = {
      ...formulation,
      supplierComposition: { coverage: 'complete', specification: { reference: 'Supplier', sourceDate: '' }, unquantifiedComponents: [] },
    };
    await source.ingredients.create(ingredient);
    await source.formulations.create(savedFormulation);
    await source.products.create(savedProduct);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect(await target.products.get(product.id)).toEqual(savedProduct);
    expect(await target.formulations.get(formulation.id)).toEqual(savedFormulation);
    await expect(source.products.update(product.id, {
      additiveNameInputs: { confirmedCohorts: [], evidence: { reference: '', sourceDate: '2026-02-30' } },
    })).rejects.toBeInstanceOf(RecordValidationError);
  });

  it.each(['none', 'passphrase'] as const)('round-trips expanded nutrient evidence and approved snapshots in %s backups', async (encryption) => {
    const source = await openTestStore();
    const item: IngredientRecord = {
      ...ingredient,
      nutrientProfile: { ingredientId: ingredient.id, values: {
        vitaminA: { value: '0', unit: 'ug/100g', sourceId: 'Lab', sourceDate: '2026-01-01', evidenceType: 'analysis', expression: 'retinolEquivalents', method: 'Analysis' },
        calcium: { value: '0.01', unit: 'g/100g', sourceId: '', sourceDate: '', evidenceType: 'user' },
      } },
      additionalNutritionPer100mL: {
        vitaminB12: { value: '0.25', unit: 'ug/100mL', sourceId: 'Supplier', sourceDate: '2026-01-01', evidenceType: 'supplier', expression: 'cyanocobalamin' },
      },
    };
    await source.ingredients.create(item);
    await source.approvedVersions.create(approvedVersion(item));
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect(await target.ingredients.get(item.id)).toEqual(item);
    expect((await target.approvedVersions.get(approvedVersion(item).id))?.snapshot).toEqual(item);
    expect((await target.ingredients.get(item.id))?.nutrientProfile?.values.iodine).toBeUndefined();
  });

  it('rejects invalid nutrient identities, quantities, units and sources on save', async () => {
    const store = await openTestStore();
    const evidence = { value: '1', unit: 'ug/100g', sourceId: '', sourceDate: '', evidenceType: 'user' };
    for (const [key, value] of [
      ['unknownNutrient', evidence],
      ['vitaminA', { ...evidence, value: '-1' }],
      ['vitaminA', { ...evidence, unit: 'ug/100mL' }],
      ['vitaminA', { ...evidence, sourceDate: 'tomorrow' }],
      ['vitaminA', { ...evidence, expression: '' }],
    ]) {
      const invalid = JSON.parse(JSON.stringify({ ...ingredient, nutrientProfile: {
        ingredientId: ingredient.id, values: { [key as string]: value },
      } }));
      await expect(store.ingredients.create(invalid)).rejects.toThrow(/Nutrient profile needs/);
    }
  });

  it('rejects an invalid expanded nutrient in a backup without restoring partial data', async () => {
    const source = await openTestStore();
    await source.ingredients.create({
      ...ingredient,
      nutrientProfile: { ingredientId: ingredient.id, values: {
        vitaminA: { value: '1', unit: 'ug/100g', sourceId: '', sourceDate: '', evidenceType: 'user' },
      } },
    });
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.payload.ingredients[0].nutrientProfile.values.vitaminA.unit = 'ug/100mL';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(/Nutrient profile needs/);
    expect(await target.ingredients.list()).toEqual([]);
  });
  it.each(['none', 'passphrase'] as const)('round-trips incomplete sources in %s backups', async (encryption) => {
    const source = await openTestStore();
    const record: IngredientRecord = {
      ...ingredient,
      nutritionEntrySource: { sourceType: 'user', sourceId: 'Package', sourceDate: '' },
      ingredientDensity: { gramsPerMillilitre: '1', evidenceReference: '', sourceDate: '' },
      allergensConfirmed: true,
      allergenEvidence: [{
        id: 'allergen', subjectId: ingredient.id, kind: 'ingredient', sourceId: '',
        sourceDate: '', sourceType: 'user', sourcePath: [ingredient.id], assessments: { milk: 'present' },
      }],
      allergenCoverage: { sourceType: 'user', sourceId: '', sourceDate: '', assessments: { milk: 'present' } },
      additivesConfirmed: true,
      additiveCoverage: { sourceType: 'user', sourceId: '', sourceDate: '', sourcesSnapshot: '[]' },
    };
    await source.ingredients.create(record);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect(await target.ingredients.get(record.id)).toEqual(record);
  });

  it.each(['none', 'passphrase'] as const)('preserves direct additive identity in %s backups', async (encryption) => {
    const source = await openTestStore();
    const item: IngredientRecord = {
      ...ingredient,
      directAdditiveSourceId: 'direct',
      additiveSources: [{ id: 'direct', additiveName: ingredient.name, codeNumber: '999', sourceStatus: 'unknown' }],
      additivesConfirmed: true,
      additiveCoverage: {
        sourceType: 'user', sourceId: 'Recipe', sourceDate: '2026-01-01',
        sourcesSnapshot: JSON.stringify([{ id: 'direct', additiveName: ingredient.name, codeNumber: '999', sourceStatus: 'unknown' }]),
      },
    };
    await source.ingredients.create(item);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect(await target.ingredients.get(item.id)).toEqual(item);
  });
  it('rejects direct additive links that do not match the ingredient', async () => {
    const store = await openTestStore();
    await expect(store.ingredients.create({
      ...ingredient, directAdditiveSourceId: 'missing',
      additiveSources: [{ id: 'direct', additiveName: ingredient.name, sourceStatus: 'unknown' }],
    })).rejects.toThrow(/direct additive/);
    await expect(store.ingredients.create({
      ...ingredient, directAdditiveSourceId: 'direct',
      additiveSources: [{ id: 'direct', additiveName: 'Different name', sourceStatus: 'unknown' }],
    })).rejects.toThrow(/direct additive/);
  });
  it.each(['none', 'passphrase'] as const)('preserves extra per-volume nutrients in %s backups', async (encryption) => {
    const source = await openTestStore();
    const item: IngredientRecord = {
      ...ingredient,
      additionalNutritionPer100mL: {
        dietaryFibre: { value: '0', unit: 'mg/100mL', sourceId: 'Database', sourceDate: '2026-01-01', evidenceType: 'database' },
      },
    };
    await source.ingredients.create(item);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect((await target.ingredients.get(item.id))?.additionalNutritionPer100mL).toEqual(item.additionalNutritionPer100mL);
  });
  it('rejects invalid extra per-volume nutrients without a common nutrient profile', async () => {
    const store = await openTestStore();
    await expect(store.ingredients.create({
      ...ingredient,
      additionalNutritionPer100mL: {
        dietaryFibre: { value: '-1', unit: 'g/100mL', sourceId: 'Database', sourceDate: '2026-01-01', evidenceType: 'database' },
      },
    })).rejects.toThrow(/Additional per-100 mL nutrition/);
  });
  it('rejects extra per-volume nutrients disguised as a version 1 backup', async () => {
    const source = await openTestStore();
    await source.ingredients.create({
      ...ingredient,
      additionalNutritionPer100mL: {
        dietaryFibre: { value: '1', unit: 'g/100mL', sourceId: 'Database', sourceDate: '2026-01-01', evidenceType: 'database' },
      },
    });
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.formatVersion = 1;
    envelope.payload.formatVersion = 1;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(/Version 1 backups cannot contain version 2 ingredient evidence/);
    expect(await target.ingredients.list()).toEqual([]);
  });
  it.each(['none', 'passphrase'] as const)('preserves general sources and ingredient density in %s backups', async (encryption) => {
    const source = await openTestStore();
    const item: IngredientRecord = {
      ...ingredient,
      nutritionEntrySource: { sourceType: 'database', sourceId: 'Database', sourceDate: '2026-01-01' },
      ingredientDensity: { gramsPerMillilitre: '1.25', evidenceReference: 'Measurement', sourceDate: '2026-01-01' },
      allergenEvidence: [{
        id: 'allergen', kind: 'ingredient', subjectId: ingredient.id, sourcePath: [ingredient.id],
        sourceType: 'productLabel', sourceId: 'Label', sourceDate: '2026-01-01', assessments: { wheat: 'present' },
      }],
      allergensConfirmed: true,
      allergenCoverage: { sourceType: 'productLabel', sourceId: 'Label', sourceDate: '2026-01-01', assessments: { wheat: 'present' } },
    };
    await source.ingredients.create(item);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect(await target.ingredients.get(item.id)).toEqual(item);
  });
  it('rejects invalid ingredient density', async () => {
    const store = await openTestStore();
    await expect(store.ingredients.create({
      ...ingredient,
      ingredientDensity: { gramsPerMillilitre: '0', evidenceReference: 'Measurement', sourceDate: '2026-01-01' },
    })).rejects.toThrow(/Ingredient density/);
    await expect(store.ingredients.create({
      ...ingredient,
      nutritionEntrySource: { sourceType: 'database', sourceId: 'Database', sourceDate: '2026-02-31' },
    })).rejects.toThrow(/Nutrition source/);
  });
  it('rejects general source data disguised as a version 1 backup', async () => {
    const source = await openTestStore();
    await source.ingredients.create({
      ...ingredient,
      nutritionEntrySource: { sourceType: 'database', sourceId: 'Database', sourceDate: '2026-01-01' },
    });
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.formatVersion = 1;
    envelope.payload.formatVersion = 1;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(/Version 1 backups cannot contain version 2 ingredient evidence/);
    expect(await target.ingredients.list()).toEqual([]);
  });
  it('preserves additional statements when an earlier-style editor updates the known supplier facts', async () => {
    const store = await openTestStore();
    const statement = { status: 'absent' as const, specification: { reference: 'SPEC', sourceDate: '2026-01-01' } };
    await store.ingredients.create({ ...ingredient, otherSchedule28Statements: [statement] });
    await store.ingredients.update(ingredient.id, {
      name: 'Edited ingredient',
      supplierFacts: { fruitJuice: [statement] },
    });
    expect((await store.ingredients.get(ingredient.id))?.otherSchedule28Statements).toEqual([statement]);
  });
  it.each(['none', 'passphrase'] as const)('preserves sourced supplier statements in %s backups', async (encryption) => {
    const source = await openTestStore();
    const item: IngredientRecord = {
      ...ingredient,
      supplierFacts: {
        fruitJuice: [
          { status: 'absent', specification: { reference: 'OLD', sourceDate: '2026-01-01' } },
          { status: 'present', specification: { reference: 'NEW', sourceDate: '2026-02-01' } },
        ],
        addedVitamins: [{ status: 'absent', specification: { reference: 'NEW', sourceDate: '2026-02-01' } }],
      },
      otherSchedule28Statements: [
        { status: 'absent', specification: { reference: 'OLD', sourceDate: '2026-01-01' } },
        { status: 'present', specification: { reference: 'NEW', sourceDate: '2026-02-01' } },
      ],
    };
    await source.ingredients.create(item);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect((await target.ingredients.get(item.id))?.supplierFacts).toEqual(item.supplierFacts);
    expect((await target.ingredients.get(item.id))?.otherSchedule28Statements).toEqual(item.otherSchedule28Statements);
  });
  it('rejects invalid supplier facts instead of treating them as absent', async () => {
    const store = await openTestStore();
    await expect(store.ingredients.create({
      ...ingredient,
      supplierFacts: { fruitJuice: [{ status: 'absent', specification: { reference: 'SPEC', sourceDate: '2026-02-30' } }] },
    })).rejects.toThrow(/Supplier facts/);
    await expect(store.ingredients.create({ ...ingredient, supplierFacts: { addedTaurine: [] } }))
      .rejects.toThrow(/Supplier facts/);
    await expect(store.ingredients.create({ ...ingredient, otherSchedule28Statements: [] }))
      .rejects.toThrow(/Other Schedule 28 statements/);
    await expect(store.ingredients.create({
      ...ingredient,
      otherSchedule28Statements: [{ status: 'absent', specification: { reference: 'SPEC', sourceDate: '2026-02-30' } }],
    })).rejects.toThrow(/Other Schedule 28 statements/);
  });
  it('rejects supplier facts disguised as a version 1 backup', async () => {
    const source = await openTestStore();
    await source.ingredients.create({
      ...ingredient,
      supplierFacts: { fruitJuice: [{ status: 'absent', specification: { reference: 'SPEC', sourceDate: '2026-01-01' } }] },
    });
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.formatVersion = 1;
    envelope.payload.formatVersion = 1;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(/Version 1 backups cannot contain version 2 ingredient evidence/);
    expect(await target.ingredients.list()).toEqual([]);
  });
  it('rejects other Schedule 28 statements disguised as a version 1 backup', async () => {
    const source = await openTestStore();
    await source.ingredients.create({
      ...ingredient,
      otherSchedule28Statements: [{ status: 'absent', specification: { reference: 'SPEC', sourceDate: '2026-01-01' } }],
    });
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.formatVersion = 1;
    envelope.payload.formatVersion = 1;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
    envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(/Version 1 backups cannot contain version 2 ingredient evidence/);
    expect(await target.ingredients.list()).toEqual([]);
  });
  it.each(['none', 'passphrase'] as const)('round-trips partial composition in %s backups', async (encryption) => {
    const source = await openTestStore();
    const partial: FormulationRecord = {
      ...formulation,
      supplierComposition: {
        coverage: 'partial',
        specification: { reference: 'BLEND-SPEC', sourceDate: '2026-01-01' },
        unquantifiedComponents: [{ id: 'unknown', kind: 'ingredient', ingredientId: 'other' }],
      },
    };
    await source.formulations.create(partial);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect(await target.formulations.get(partial.id)).toEqual(partial);
  });
  it.each(['none', 'passphrase'] as const)('saves and restores an unsourced component list with %s encryption and rejects cycles', async (encryption) => {
    const store = await openTestStore();
    const compound: IngredientRecord = {
      ...ingredient, id: 'blend', name: 'Blend', kind: 'compound', compoundFormulationId: 'blend-form',
      compoundNutritionBasis: 'components',
    };
    const composition: FormulationRecord = {
      ...formulation, id: 'blend-form', lines: [],
      supplierComposition: {
        coverage: 'complete',
        unquantifiedComponents: [{ id: 'unknown', kind: 'ingredient', ingredientId: ingredient.id }],
      },
    };
    await store.ingredients.create(ingredient);
    await store.saveIngredientWithComposition(compound, composition, true);
    expect(await store.formulations.get(composition.id)).toEqual(composition);
    const backup = await store.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const restored = await openTestStore();
    await restored.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect(await restored.formulations.get(composition.id)).toEqual(composition);
    expect(await restored.ingredients.get(compound.id)).toEqual(compound);
    const updatedComposition: FormulationRecord = {
      ...composition, id: 'blend-form-updated',
      lines: [{ id: 'known', kind: 'ingredient', ingredientId: ingredient.id, quantity: { value: '10', unit: 'g' } }],
      supplierComposition: { coverage: 'complete', unquantifiedComponents: [] },
    };
    const updated = { ...compound, compoundFormulationId: updatedComposition.id };
    await store.saveIngredientWithComposition(updated, updatedComposition, false);
    expect(await store.formulations.get(composition.id)).toEqual(composition);
    expect(await store.ingredients.get(compound.id)).toEqual(updated);
    const cycle = { ...composition, id: 'cycle-form', supplierComposition: {
      coverage: 'partial' as const,
      unquantifiedComponents: [{ id: 'cycle', kind: 'ingredient' as const, ingredientId: 'blend' }],
    } };
    await expect(store.saveIngredientWithComposition({ ...compound, compoundFormulationId: cycle.id }, cycle, false))
      .rejects.toBeInstanceOf(RepositoryCycleError);
    expect(await store.formulations.get(cycle.id)).toBeUndefined();
    expect(await store.ingredients.get(compound.id)).toEqual(updated);
  });
  it('rejects invalid complete composition and cycles through unquantified components', async () => {
    const store = await openTestStore();
    const evidence = {
      coverage: 'partial' as const,
      specification: { reference: 'BLEND', sourceDate: '2026-01-01' },
      unquantifiedComponents: [{ id: 'unknown', kind: 'formulation' as const, formulationId: formulation.id }],
    };
    await expect(store.formulations.create({ ...formulation, supplierComposition: evidence }))
      .rejects.toBeInstanceOf(RepositoryCycleError);
    await store.formulations.create(formulation);
    await expect(store.formulations.update(formulation.id, { supplierComposition: evidence }))
      .rejects.toBeInstanceOf(RepositoryCycleError);
    expect(await store.formulations.get(formulation.id)).toEqual(formulation);
    await expect(store.formulations.update(formulation.id, {
      lines: [], supplierComposition: { coverage: 'complete', unquantifiedComponents: [] },
    })).rejects.toThrow(/complete compositions/);
  });
  it('rejects imported partial composition cycles and v1 composition fields', async () => {
    const source = await openTestStore();
    const partial: FormulationRecord = {
      ...formulation,
      supplierComposition: {
        coverage: 'partial',
        specification: { reference: 'BLEND', sourceDate: '2026-01-01' },
        unquantifiedComponents: [{ id: 'unknown', kind: 'ingredient', ingredientId: 'other' }],
        lineOrder: ['line-1', 'unknown'],
      },
    };
    await source.formulations.create(partial);
    const target = await openTestStore();
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    const checksum = async () => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope.payload)));
      envelope.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    };
    envelope.payload.formulations[0].supplierComposition.unquantifiedComponents[0] = {
      id: 'unknown', kind: 'formulation', formulationId: partial.id,
    };
    await checksum();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(/circular/);
    expect(await target.formulations.list()).toEqual([]);
    envelope.formatVersion = 1;
    envelope.payload.formatVersion = 1;
    await checksum();
    await expect(target.restoreBackup(JSON.stringify(envelope))).rejects.toThrow(/Version 1 backups cannot contain version 2 supplier composition/);
  });
  it('reports a marker failure after copying while retaining the copied data', async () => {
    const previousName = `food-test-${crypto.randomUUID()}`;
    const currentName = `food-test-${crypto.randomUUID()}`;
    const previous = await openLocalFoodStore({ name: previousName });
    await previous.ingredients.create(ingredient);
    const current = await openLocalFoodStore({
      name: currentName, previousName,
      usageMarker: {
        wasPreviouslyUsed: () => false,
        markUsed: () => { throw new Error('marker unavailable'); },
        clear: () => {},
      },
    });
    stores.push({ name: previousName, close: previous.close }, { name: currentName, close: current.close });
    await expect(current.copyPreviousWorkspace()).rejects.toBeInstanceOf(StorageMarkerWriteError);
    expect(await current.ingredients.get(ingredient.id)).toEqual(ingredient);
    expect(await previous.ingredients.get(ingredient.id)).toEqual(ingredient);
    await expect(current.copyPreviousWorkspace()).rejects.toThrow('current workspace is not empty');
  });
  it('copies a previous workspace without overwriting or syncing either workspace', async () => {
    const previousName = `food-test-${crypto.randomUUID()}`;
    const currentName = `food-test-${crypto.randomUUID()}`;
    const previous = await openLocalFoodStore({ name: previousName });
    const current = await openLocalFoodStore({ name: currentName, previousName });
    stores.push({ name: previousName, close: previous.close }, { name: currentName, close: current.close });
    await previous.ingredients.create(ingredient);
    await previous.formulations.create(formulation);
    await previous.products.create(product);
    await previous.labels.create(labelDraft);
    await previous.approvedVersions.approveDraft('ingredient', ingredient.id, {
      reviewDecisionId: 'copy-decision', reviewerId: 'reviewer', rationale: 'Fixture review', results: [reviewResult],
    });
    const raw = new Dexie(previousName);
    await raw.open();
    const recovery = {
      id: 'recovery-fixture', fromVersion: 1, toVersion: 2, createdAt: '2026-01-01T00:00:00.000Z',
      records: { ingredients: [ingredient], formulations: [], products: [], approvedVersions: [] },
    };
    await raw.table('recoveryPoints').add(recovery);
    raw.close();
    const counts = await current.copyPreviousWorkspace();
    expect(counts).toMatchObject({ ingredients: 1, formulations: 1, products: 1, labels: 1, approvedVersions: 1, reviewDecisions: 1 });
    expect(await current.labels.get(labelDraft.id)).toEqual(labelDraft);
    expect(await current.ingredients.get(ingredient.id)).toEqual(ingredient);
    expect(await current.approvedVersions.list('ingredient', ingredient.id)).toEqual(
      await previous.approvedVersions.list('ingredient', ingredient.id),
    );
    expect(await current.recoveryPoints.list()).toEqual([recovery]);
    await previous.ingredients.update(ingredient.id, { name: 'Old copy edited' });
    expect((await current.ingredients.get(ingredient.id))?.name).toBe('Oats');
    await expect(current.copyPreviousWorkspace()).rejects.toThrow('current workspace is not empty');
    expect((await current.ingredients.get(ingredient.id))?.name).toBe('Oats');
  });
  it('upgrades a version 2 workspace without inventing evidence', async () => {
    const name = `food-test-${crypto.randomUUID()}`;
    const legacy = new Dexie(name);
    legacy.version(1).stores({
      ingredients: 'id, name, supplierName, kind, updatedAt, *tags',
      formulations: 'id, name, updatedAt, *tags',
      products: 'id, name, formulationId, updatedAt, *tags',
      approvedVersions: 'id, &[recordType+recordId+version]',
    });
    legacy.version(2).stores({
      reviewDecisions: 'id, versionId, reviewerId, decidedAt',
      recoveryPoints: 'id, createdAt',
    });
    await legacy.open();
    await legacy.table('ingredients').add(ingredient);
    legacy.close();
    const upgraded = await openLocalFoodStore({ name });
    expect(await upgraded.ingredients.get(ingredient.id)).toEqual(ingredient);
    upgraded.close();
    await Dexie.delete(name);
  });
  it('imports a version 1 backup without inventing caffeine evidence', async () => {
    const source = await openTestStore();
    await source.ingredients.create(ingredient);
    const envelope = JSON.parse(await source.exportBackup({ encryption: 'none' }));
    envelope.formatVersion = 1;
    envelope.payload.formatVersion = 1;
    const bytes = new TextEncoder().encode(JSON.stringify(envelope.payload));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    envelope.sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const target = await openTestStore();
    await target.restoreBackup(JSON.stringify(envelope));
    expect(await target.ingredients.get(ingredient.id)).toEqual(ingredient);
  });
  it.each(['none', 'passphrase'] as const)('round-trips sourced caffeine in %s backups', async (encryption) => {
    const source = await openTestStore();
    const item: IngredientRecord = {
      ...ingredient,
      caffeineEvidence: {
        status: 'present', amount: '0.5', unit: 'mg/100mL',
        specification: { reference: 'SPEC', sourceDate: '2026-01-01' },
      },
      ingredientIdentity: {
        vocabularyVersion: 'demo-ingredients-1', code: 'unrecognised',
        specification: { reference: 'SPEC', sourceDate: '2026-01-01' },
      },
      nutritionPer100mL: { energy: { value: '0', sourceId: 'SPEC', sourceDate: '2026-01-01' } },
    };
    await source.ingredients.create(item);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    expect(JSON.parse(backup).formatVersion).toBe(3);
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect(await target.ingredients.get(item.id)).toEqual(item);
  });

  it('round-trips explicitly recorded caffeine data without source references', async () => {
    const source = await openTestStore();
    const item: IngredientRecord = {
      ...ingredient,
      caffeineEvidence: {
        status: 'present',
        amount: '0.5',
        unit: 'mg/100mL',
        specification: { reference: '', sourceDate: '' },
      },
    };
    const conflicting: IngredientRecord = {
      ...ingredient,
      id: 'ingredient-conflicting-caffeine',
      name: 'Conflicting caffeine',
      caffeineEvidence: {
        status: 'conflicting',
        specification: { reference: '', sourceDate: '' },
      },
    };
    await source.ingredients.create(item);
    await source.ingredients.create(conflicting);
    const backup = await source.exportBackup({ encryption: 'none' });
    const target = await openTestStore();
    await target.restoreBackup(backup);
    expect(await target.ingredients.get(item.id)).toEqual(item);
    expect(await target.ingredients.get(conflicting.id)).toEqual(conflicting);
  });

  it('rejects invalid caffeine data rather than treating it as absent', async () => {
    const store = await openTestStore();
    await expect(store.ingredients.create({
      ...ingredient,
      caffeineEvidence: {
        status: 'present', amount: '0', unit: 'g/100g',
        specification: { reference: 'SPEC', sourceDate: '2026-01-01' },
      },
    })).rejects.toThrow(/Caffeine evidence/);
    await expect(store.ingredients.create({
      ...ingredient,
      caffeineEvidence: {
        status: 'absent',
        specification: { reference: '', sourceDate: '2026-02-30' },
      },
    })).rejects.toThrow(/Caffeine evidence/);
  });
  it('validates identity and volume nutrition independently of caffeine evidence', async () => {
    const store = await openTestStore();
    await expect(store.ingredients.create({
      ...ingredient,
      ingredientIdentity: {
        vocabularyVersion: 'demo-ingredients-1', code: 'water',
        specification: { reference: '', sourceDate: '2026-01-01' },
      },
    })).rejects.toThrow(/Ingredient identity/);
    await expect(store.ingredients.create({
      ...ingredient,
      nutritionPer100mL: { energy: { value: '-1', sourceId: 'SPEC', sourceDate: '2026-01-01' } },
    })).rejects.toThrow(/Per-100 mL nutrition/);
  });
  it.each(['none', 'passphrase'] as const)('preserves both caffeine conflict sources in %s backups', async (encryption) => {
    const source = await openTestStore();
    const item: IngredientRecord = {
      ...ingredient,
      caffeineEvidence: {
        status: 'conflicting',
        specification: { reference: 'SPEC-2', sourceDate: '2026-02-01' },
        statements: [
          { status: 'present', amount: '10', unit: 'mg/100mL', specification: { reference: 'SPEC-1', sourceDate: '2026-01-01' } },
          { status: 'absent', specification: { reference: 'SPEC-2', sourceDate: '2026-02-01' } },
        ],
        decisions: [{ choice: 'statement2', reason: 'Supplier confirmed the newer specification.', recordedAt: '2026-02-02T00:00:00.000Z' }],
      },
    };
    await source.ingredients.create(item);
    const backup = await source.exportBackup(encryption === 'none'
      ? { encryption: 'none' } : { encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await target.restoreBackup(backup, encryption === 'none' ? {} : { passphrase: 'secret' });
    expect(await target.ingredients.get(item.id)).toEqual(item);
  });
  it('rejects malformed or incomplete caffeine conflict statements', async () => {
    const store = await openTestStore();
    await expect(store.ingredients.create({
      ...ingredient,
      caffeineEvidence: {
        status: 'conflicting', specification: { reference: 'SPEC', sourceDate: '2026-01-01' },
        statements: [
          { status: 'present', amount: '101', unit: 'g/100g', specification: { reference: 'A', sourceDate: '2026-01-01' } },
          { status: 'absent', specification: { reference: 'B', sourceDate: '2026-01-01' } },
        ],
      },
    })).rejects.toThrow(/Each caffeine statement/);
    await expect(store.ingredients.create({
      ...ingredient,
      caffeineEvidence: {
        status: 'conflicting', specification: { reference: 'SPEC', sourceDate: '2026-01-01' },
        statements: [
          { status: 'absent', specification: { reference: 'A', sourceDate: '2026-02-30' } },
          { status: 'absent', specification: { reference: 'B', sourceDate: '2026-01-01' } },
        ],
      },
    })).rejects.toThrow(/Each caffeine statement/);
  });
  it('rejects caffeine decisions without supporting statements or an explanation', async () => {
    const store = await openTestStore();
    await expect(store.ingredients.create({
      ...ingredient,
      caffeineEvidence: {
        status: 'conflicting', specification: { reference: 'SPEC', sourceDate: '2026-01-01' },
        decisions: [{ choice: 'statement1', reason: '', recordedAt: '2026-01-01T00:00:00.000Z' }],
      },
    })).rejects.toThrow(/conflict decisions/);
  });
  it('round-trips nutrition energy, food basis and density evidence', async () => {
    const source = await openTestStore();
    const ingredientWithEnergy: IngredientRecord = {
      ...ingredient, energyPer100g: { value: '170', sourceId: 'spec', sourceDate: '2026-01-01' },
    };
    const productWithNutrition: ProductRecord = {
      ...product, packDetails: {
        nutritionFoodForm: 'liquid',
        nutritionRecipeSignature: 'recipe-snapshot',
        nutritionDensity: { gramsPerMillilitre: '1.2', evidenceReference: 'density test', sourceDate: '2026-01-01' },
      },
    };
    await source.ingredients.create(ingredientWithEnergy);
    await source.formulations.create(formulation);
    await source.products.create(productWithNutrition);
    const backup = await source.exportBackup({ encryption: 'none' });
    const target = await openTestStore();
    await target.restoreBackup(backup);
    expect(await target.ingredients.get(ingredient.id)).toEqual(ingredientWithEnergy);
    expect(await target.products.get(product.id)).toEqual(productWithNutrition);
  });

  it('exports encrypted by passphrase and restores all records on an empty profile', async () => {
    const source = await openTestStore();
    await source.ingredients.create(ingredient);
    await source.formulations.create(formulation);
    await source.products.create(product);
    await source.approvedVersions.approveDraft('ingredient', ingredient.id, {
      reviewDecisionId: 'backup-decision',
      reviewerId: 'reviewer-1',
      rationale: 'Backup fixture approval.',
      results: [reviewResult],
    });
    const backup = await source.exportBackup({
      encryption: 'passphrase',
      passphrase: 'correct horse battery staple',
    });
    expect(backup).not.toContain('Oats');
    expect(backup).not.toContain('reviewer-1');

    const target = await openTestStore();
    const inspection = await target.inspectBackup(backup, 'correct horse battery staple');
    expect(inspection).toMatchObject({
      backupCounts: { ingredients: 1, formulations: 1, products: 1, approvedVersions: 1 },
      requiresExplicitReplace: false,
    });
    await target.restoreBackup(backup, { passphrase: 'correct horse battery staple' });
    expect(await target.ingredients.list()).toEqual([ingredient]);
    expect(await target.formulations.list()).toEqual([formulation]);
    expect(await target.products.list()).toEqual([product]);
    expect(await target.approvedVersions.list('ingredient', ingredient.id)).toMatchObject([
      { results: [reviewResult] },
    ]);
  });

  it('requires a valid passphrase and rejects corrupted or unsupported backups', async () => {
    const source = await openTestStore();
    await source.ingredients.create(ingredient);
    const encrypted = await source.exportBackup({ encryption: 'passphrase', passphrase: 'secret' });
    const target = await openTestStore();
    await expect(target.inspectBackup(encrypted)).rejects.toBeInstanceOf(BackupPassphraseError);
    await expect(target.inspectBackup(encrypted, 'wrong')).rejects.toBeInstanceOf(BackupPassphraseError);

    const plaintext = await source.exportBackup({ encryption: 'none' });
    const changed = JSON.parse(plaintext) as {
      payload: { ingredients: { name: string }[] };
    };
    changed.payload.ingredients[0]!.name = 'Tampered';
    await expect(target.inspectBackup(JSON.stringify(changed))).rejects.toBeInstanceOf(BackupIntegrityError);
    await expect(target.inspectBackup('{"format":"unknown","formatVersion":1}'))
      .rejects.toBeInstanceOf(BackupFormatError);
  });

  it('exposes plaintext export warning and requires explicit replacement rather than merging', async () => {
    const source = await openTestStore();
    await source.ingredients.create(ingredient);
    await source.formulations.create(formulation);
    await source.products.create(product);
    const plaintext = await source.exportBackup({ encryption: 'none' });
    expect(JSON.parse(plaintext)).toMatchObject({
      encrypted: false,
      warning: expect.stringContaining('unencrypted'),
    });

    const target = await openTestStore();
    await target.ingredients.create({ ...ingredient, id: 'existing', name: 'Existing record' });
    const inspection = await target.inspectBackup(plaintext);
    expect(inspection.requiresExplicitReplace).toBe(true);
    expect(inspection.conflictingRecordIds).toEqual([]);
    await expect(target.restoreBackup(plaintext)).rejects.toBeInstanceOf(RestoreConflictError);

    await target.restoreBackup(plaintext, { replaceExisting: true });
    expect(await target.ingredients.list()).toEqual([ingredient]);
  });

  it('round-trips incomplete draft references without inventing related records', async () => {
    const source = await openTestStore();
    const partialProduct: ProductRecord = {
      ...product,
      id: 'partial-product',
      formulationId: 'formulation-to-be-added-later',
    };
    await source.products.create(partialProduct);
    const backup = await source.exportBackup({ encryption: 'none' });

    const target = await openTestStore();
    await target.restoreBackup(backup);
    expect(await target.products.list()).toEqual([partialProduct]);
    expect(await target.formulations.list()).toEqual([]);
  });

  it('rejects circular formulation references in imported data', async () => {
    const store = await openTestStore();
    await store.ingredients.create(ingredient);
    const first = {
      ...formulation,
      lines: [{ id: 'loop', kind: 'formulation' as const, formulationId: 'form-1', quantity: { value: '1', unit: 'g' as const } }],
    };
    await expect(store.formulations.create(first)).rejects.toBeInstanceOf(RepositoryCycleError);
    await store.formulations.create(formulation);
    await expect(store.formulations.update(formulation.id, { lines: first.lines }))
      .rejects.toBeInstanceOf(RepositoryCycleError);
    expect(await store.formulations.get(formulation.id)).toEqual(formulation);

    const plaintext = await store.exportBackup({ encryption: 'none' });
    const tampered = JSON.parse(plaintext) as {
      payload: { formulations: FormulationRecord[] };
      sha256: string;
    };
    tampered.payload = {
      ...tampered.payload,
      formulations: tampered.payload.formulations.map((record) => ({ ...record, lines: first.lines })),
    };
    const bytes = new TextEncoder().encode(JSON.stringify(tampered.payload));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    tampered.sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    await expect(store.inspectBackup(JSON.stringify(tampered))).rejects.toBeInstanceOf(BackupFormatError);
  });
});

describe('storage durability and cleared-store detection', () => {
  it('detects an empty database using a non-sensitive external usage marker', async () => {
    const name = `food-marker-${crypto.randomUUID()}`;
    const marker = usageMarker();
    const first = await openLocalFoodStore({ name, usageMarker: marker });
    await first.ingredients.create(ingredient);
    first.close();
    await Dexie.delete(name);

    const reopened = await openLocalFoodStore({ name, usageMarker: marker });
    stores.push({ name, close: reopened.close });
    expect(reopened.workspaceUsageMarkerAvailable).toBe(true);
    expect(reopened.workspaceWasPreviouslyUsed).toBe(true);
    expect(await reopened.ingredients.list()).toEqual([]);
  });

  it('reports whether the browser supports and grants durable storage', async () => {
    const store = await openTestStore();
    const status = await store.requestDurableStorage();
    expect(typeof status.supported).toBe('boolean');
    if (!status.supported) {
      expect(status.granted).toBe(false);
    }
  });
});
