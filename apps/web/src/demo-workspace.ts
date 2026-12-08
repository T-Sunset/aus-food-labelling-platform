import type { AllergenEvidenceSource, IngredientNutrientProfile, NutrientEvidence } from '@aus-food/domain';
import type {
  FormulationRecord,
  IngredientRecord,
  LabelDraftRecord,
  LocalFoodStore,
  ProductRecord,
} from '@aus-food/storage';
import { labelDependencySignature } from './label-dependencies.js';
import { initialLabelLayout } from './label-settings.js';
import { nutritionRecipeSignature } from './product-form.js';

const demoCreatedAt = '2026-01-01T00:00:00.000Z';
const demoDataSource = 'Fictional demo values (not supplier evidence)';

function demoNutrient(value: string, unit: NutrientEvidence['unit']): NutrientEvidence {
  return {
    value,
    unit,
    sourceId: demoDataSource,
    sourceDate: '',
    evidenceType: 'user',
  };
}

function demoCookieIngredient(
  id: string,
  name: string,
  energy: string,
  values: {
    readonly protein: string;
    readonly fat: string;
    readonly saturatedFat: string;
    readonly carbohydrate: string;
    readonly sugars: string;
    readonly sodium: string;
  },
  assessments: AllergenEvidenceSource['assessments'],
  wheatGlutenStatus?: 'present',
): IngredientRecord {
  const allergenEvidence: AllergenEvidenceSource = {
    id: `${id}-allergen-evidence`,
    subjectId: id,
    kind: 'ingredient',
    sourceId: demoDataSource,
    sourceDate: '',
    sourceType: 'user',
    sourcePath: [id],
    assessments,
  };
  const nutritionProfile: IngredientNutrientProfile = {
    ingredientId: id,
    values: {
      protein: demoNutrient(values.protein, 'g/100g'),
      fat: demoNutrient(values.fat, 'g/100g'),
      saturatedFat: demoNutrient(values.saturatedFat, 'g/100g'),
      carbohydrate: demoNutrient(values.carbohydrate, 'g/100g'),
      sugars: demoNutrient(values.sugars, 'g/100g'),
      sodium: demoNutrient(values.sodium, 'mg/100g'),
    },
  };

  return {
    id,
    name,
    recordType: 'ingredient',
    kind: 'atomic',
    tags: ['illustrative-demo'],
    createdAt: demoCreatedAt,
    updatedAt: demoCreatedAt,
    nutrientProfile: nutritionProfile,
    nutritionEntrySource: {
      sourceType: 'user',
      sourceId: demoDataSource,
      sourceDate: '',
    },
    energyPer100g: {
      value: energy,
      sourceId: demoDataSource,
      sourceDate: '',
      evidenceType: 'user',
    },
    allergenEvidence: [allergenEvidence],
    allergensConfirmed: true,
    allergenCoverage: {
      sourceType: 'user',
      sourceId: demoDataSource,
      sourceDate: '',
      assessments,
      ...(wheatGlutenStatus ? { wheatGlutenStatus } : {}),
    },
    ...(wheatGlutenStatus ? { wheatGlutenStatus } : {}),
    additivesConfirmed: true,
    additiveCoverage: {
      sourceType: 'user',
      sourceId: demoDataSource,
      sourceDate: '',
      sourcesSnapshot: '[]',
    },
  };
}

export async function seedIllustrativeDemo(store: LocalFoodStore): Promise<void> {
  const [ingredients, formulations, products, labels] = await Promise.all([
    store.ingredients.list(),
    store.formulations.list(),
    store.products.list(),
    store.labels.list(),
  ]);
  if (ingredients.length + formulations.length + products.length + labels.length > 0) {
    throw new Error('Illustrative demo data can only be loaded into an empty workspace.');
  }
  const demoProductIds = ['demo-product', 'demo-product-butter-cookie'];
  const savedDemoVersions = await Promise.all(
    demoProductIds.map((id) => store.approvedVersions.list('product', id)),
  );
  if (savedDemoVersions.some((versions) => versions.length > 0)) {
    throw new Error('Illustrative demo identifiers are already used by a saved product version.');
  }

  const cookieIngredients: IngredientRecord[] = [
    demoCookieIngredient(
      'demo-ingredient-butter-cookie-flour',
      'Wheat flour',
      '1450',
      { protein: '10.3', fat: '1', saturatedFat: '0.2', carbohydrate: '76', sugars: '2', sodium: '3' },
      { wheat: 'present' },
      'present',
    ),
    demoCookieIngredient(
      'demo-ingredient-butter-cookie-butter',
      'Butter',
      '3030',
      { protein: '0.7', fat: '82', saturatedFat: '51', carbohydrate: '0.6', sugars: '0.6', sodium: '700' },
      { milk: 'present' },
    ),
    demoCookieIngredient(
      'demo-ingredient-butter-cookie-sugar',
      'Sugar',
      '1700',
      { protein: '0', fat: '0', saturatedFat: '0', carbohydrate: '100', sugars: '100', sodium: '0' },
      {},
    ),
  ];
  const demoIngredients: IngredientRecord[] = [
    {
      id: 'demo-ingredient-base',
      name: 'Illustrative base',
      recordType: 'ingredient',
      kind: 'atomic',
      tags: ['illustrative-demo'],
      createdAt: demoCreatedAt,
      updatedAt: demoCreatedAt,
    },
    {
      id: 'demo-ingredient-carrier',
      name: 'Illustrative carrier',
      recordType: 'ingredient',
      kind: 'atomic',
      tags: ['illustrative-demo'],
      createdAt: demoCreatedAt,
      updatedAt: demoCreatedAt,
    },
    ...cookieIngredients,
  ];
  const demoFormulation: FormulationRecord = {
    id: 'demo-formulation-base',
    name: 'Illustrative formulation',
    recordType: 'formulation',
    lines: [
      {
        id: 'demo-line-base',
        kind: 'ingredient',
        ingredientId: 'demo-ingredient-base',
        quantity: { value: '40', unit: 'g' },
      },
      {
        id: 'demo-line-carrier',
        kind: 'ingredient',
        ingredientId: 'demo-ingredient-carrier',
        quantity: { value: '60', unit: 'g' },
      },
    ],
    tags: ['illustrative-demo'],
    createdAt: demoCreatedAt,
    updatedAt: demoCreatedAt,
  };
  const cookieFormulation: FormulationRecord = {
    id: 'demo-formulation-butter-cookie',
    name: 'Butter cookie recipe',
    recordType: 'formulation',
    lines: [
      {
        id: 'demo-line-cookie-flour',
        kind: 'ingredient',
        ingredientId: 'demo-ingredient-butter-cookie-flour',
        quantity: { value: '50', unit: 'g' },
      },
      {
        id: 'demo-line-cookie-butter',
        kind: 'ingredient',
        ingredientId: 'demo-ingredient-butter-cookie-butter',
        quantity: { value: '30', unit: 'g' },
      },
      {
        id: 'demo-line-cookie-sugar',
        kind: 'ingredient',
        ingredientId: 'demo-ingredient-butter-cookie-sugar',
        quantity: { value: '20', unit: 'g' },
      },
    ],
    tags: ['illustrative-demo'],
    createdAt: demoCreatedAt,
    updatedAt: demoCreatedAt,
  };
  const demoProduct: ProductRecord = {
    id: 'demo-product',
    name: 'Illustrative demo product',
    recordType: 'product',
    formulationId: demoFormulation.id,
    foodState: 'asSold',
    tags: ['illustrative-demo'],
    createdAt: demoCreatedAt,
    updatedAt: demoCreatedAt,
  };
  const cookiePackDetails: NonNullable<ProductRecord['packDetails']> = {
    servingSize: '25',
    servingUnit: 'g',
    servingsPerPack: '4',
    netQuantity: '100',
    netUnit: 'g',
    nutritionFoodForm: 'solid',
  };
  const cookieProductBase: ProductRecord = {
    id: 'demo-product-butter-cookie',
    name: 'Illustrative butter cookies',
    recordType: 'product',
    formulationId: cookieFormulation.id,
    foodState: 'asSold',
    builderProductType: 'other',
    consumerDirections: 'none',
    packDetails: cookiePackDetails,
    tags: ['illustrative-demo'],
    createdAt: demoCreatedAt,
    updatedAt: demoCreatedAt,
  };
  const cookieProduct: ProductRecord = {
    ...cookieProductBase,
    packDetails: {
      ...cookiePackDetails,
      nutritionRecipeSignature: nutritionRecipeSignature(
        cookieFormulation.id,
        [demoFormulation, cookieFormulation],
        demoIngredients,
      ),
    },
  };
  const cookieLabel: LabelDraftRecord = {
    id: 'demo-label-butter-cookie',
    name: 'Illustrative butter cookie pack',
    productId: cookieProduct.id,
    createdAt: demoCreatedAt,
    updatedAt: demoCreatedAt,
    dependencySignature: labelDependencySignature(
      cookieProduct,
      [demoFormulation, cookieFormulation],
      demoIngredients,
    ),
    layout: initialLabelLayout,
    includeDailyIntake: true,
  };

  const createdIngredients: string[] = [];
  const createdFormulations: string[] = [];
  const createdProducts: string[] = [];
  try {
    for (const ingredient of demoIngredients) {
      await store.ingredients.create(ingredient);
      createdIngredients.push(ingredient.id);
    }
    for (const formulation of [demoFormulation, cookieFormulation]) {
      await store.formulations.create(formulation);
      createdFormulations.push(formulation.id);
    }
    for (const product of [demoProduct, cookieProduct]) {
      await store.products.create(product);
      createdProducts.push(product.id);
    }
    await store.labels.create(cookieLabel);
  } catch (error) {
    const cleanupErrors: unknown[] = [];
    for (const productId of createdProducts.reverse()) {
      try {
        await store.products.delete(productId);
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    }
    for (const formulationId of createdFormulations.reverse()) {
      try {
        await store.formulations.delete(formulationId);
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    }
    for (const ingredientId of createdIngredients.reverse()) {
      try {
        await store.ingredients.delete(ingredientId);
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError);
      }
    }
    if (cleanupErrors.length > 0) {
      throw new AggregateError(
        cleanupErrors,
        'Loading illustrative demo data failed and cleanup was incomplete.',
        { cause: error },
      );
    }
    throw error;
  }
}
