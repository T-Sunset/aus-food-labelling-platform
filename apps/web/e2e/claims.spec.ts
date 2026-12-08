import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { openLabelTab, openProductReview, openSavedLabel, savedLabelOption, seedWorkedExamples } from './helpers';

test('stores independent Label claims without redundant questions', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Load illustrative demo data' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Illustrative demo data loaded locally' }))
    .toBeVisible();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openLabelTab(page, 'Claims');
  await expect(page.getByRole('heading', { name: 'Claims on this Label draft' })).toBeVisible();
  await expect(page.getByText('No claims entered for this Label draft.')).toBeVisible();

  await page.getByRole('button', { name: 'Add a claim' }).click();
  await page.getByLabel('Claim 1 text (exactly as it appears)').fill('Low sugars');
  await page.getByLabel('Claim 1 type (your classification)').selectOption('nutrition_content');
  await page.getByLabel('I confirm the type of claim 1').check();
  await page.getByLabel('Claim 1 supported claim rule').selectOption({ label: 'Low sugars' });
  await expect(page.getByLabel(/Claim 1 amount|Claim 1 evidence|Food form|Is this an infant formula product/)).toHaveCount(0);
  await expect(page.getByText('Facts used by nutrition content claim checks')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save Product claim facts' })).toHaveCount(0);

  const result = page.getByRole('article', { name: 'Claim: Low sugars' });
  await expect(result.getByText('Status: REVIEW REQUIRED')).toBeVisible();
  await expect(result.getByText('Status: PASS')).toHaveCount(0);
  await expect(result.getByText('Status: FAIL')).toHaveCount(0);
  await expect(page.getByText('ILLUSTRATIVE ONLY')).toHaveCount(0);
  await expect(result.getByText(/does not certify legal compliance/)).toBeVisible();
  await expect(result.locator('p').filter({ hasText: /has not confirmed that no prohibited context applies/ })).toBeVisible();
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(accessibility.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);

  await openLabelTab(page, 'Label setup');
  await page.getByLabel('Label name').fill('Low sugars label');
  await page.getByRole('button', { name: 'Save label draft', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Label draft saved on this device' })).toBeVisible();

  await page.getByRole('button', { name: 'New label draft' }).click();
  await page.getByLabel('Label name').fill('Heart label');
  await openLabelTab(page, 'Claims');
  await page.getByRole('button', { name: 'Add a claim' }).click();
  await page.getByLabel('Claim 1 text (exactly as it appears)').fill('Supports heart health');
  await page.getByLabel('Claim 1 type (your classification)').selectOption('health');
  await page.getByLabel('I confirm the type of claim 1').check();
  await page.getByRole('button', { name: 'Save label draft', exact: true }).click();
  await expect(savedLabelOption(page, 'Low sugars label')).toHaveCount(1);
  await expect(savedLabelOption(page, 'Heart label')).toHaveCount(1);

  await openSavedLabel(page, 'Low sugars label');
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveValue('Low sugars');
  await expect(page.getByLabel('Claim 1 supported claim rule')).toHaveValue('claim.low-sugars');
  await openSavedLabel(page, 'Heart label');
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveValue('Supports heart health');
  await expect(page.getByLabel('Claim 1 supported claim rule')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openSavedLabel(page, 'Low sugars label');
  await openLabelTab(page, 'Claims');
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveValue('Low sugars');
  await openSavedLabel(page, 'Heart label');
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveValue('Supports heart health');
});

test('keeps older Product claims inactive until explicitly copied to a Label', async ({ page }) => {
  await page.goto('/');
  await seedWorkedExamples(page);
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await page.getByLabel('Product draft').selectOption({ label: 'Example Citrus Boost' });
  await openLabelTab(page, 'Claims');
  await expect(page.getByText('No claims entered for this Label draft.')).toBeVisible();
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveCount(0);
  await expect(page.getByText(/1 older claim entry is saved on this Product/)).toBeVisible();
  await page.getByRole('button', { name: 'Add copies of existing Product claims to this Label' }).click();
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveValue('Low sugars');
  await expect(page.getByRole('article', { name: 'Claim: Low sugars' }).locator('p')
    .filter({ hasText: /Nutrition amount unavailable/ })).toBeVisible();
  await page.getByRole('button', { name: 'Save label draft', exact: true }).click();
  await expect(savedLabelOption(page, 'Example Citrus Boost label')).toHaveCount(1);
  const before = await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    return harness.readClaimRecords('we-prod-citrus-boost', 'Example Citrus Boost label');
  });
  expect(before.productClaims?.[0]?.nutrientAmount).toEqual({ value: '2.0', unit: 'g' });
  expect(before.labelClaims?.[0]?.evidence).toEqual(before.productClaims?.[0]?.evidence);
  await page.getByLabel('Claim 1 type (your classification)').selectOption('health');
  await expect(page.getByLabel('I confirm the type of claim 1')).not.toBeChecked();
  await page.getByLabel('Claim 1 type (your classification)').selectOption('nutrition_content');
  await expect(page.getByLabel('Claim 1 supported claim rule')).toHaveValue('claim.low-sugars');
  await page.getByLabel('I confirm the type of claim 1').check();
  await page.getByLabel('Claim 1 text (exactly as it appears)').fill(' Low sugar! ');
  await page.getByRole('button', { name: 'Save label draft', exact: true }).click();
  const after = await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    return harness.readClaimRecords('we-prod-citrus-boost', 'Example Citrus Boost label');
  });
  expect(after.productClaims).toEqual(before.productClaims);
  expect(after.claimFacts).toEqual(before.claimFacts);
  expect(after.labelClaims?.[0]).toEqual({ ...before.labelClaims?.[0], text: ' Low sugar! ' });

  await openProductReview(page, 'Example Citrus Boost');
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openSavedLabel(page, 'Example Citrus Boost label');
  await expect(page.getByText(/1 older claim entry is saved on this Product/)).toBeVisible();
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveValue(' Low sugar! ');
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openSavedLabel(page, 'Example Citrus Boost label');
  await openLabelTab(page, 'Claims');
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveValue(' Low sugar! ');
  const reloaded = await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    return harness.readClaimRecords('we-prod-citrus-boost', 'Example Citrus Boost label');
  });
  expect(reloaded).toEqual(after);
});

test('uses current saved nutrition for a saved claim and its report', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    await harness.seedClaimNutrition();
  });
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openLabelTab(page, 'Claims');
  await page.getByRole('button', { name: 'Add a claim' }).click();
  await page.getByLabel('Claim 1 text (exactly as it appears)').fill('Low sugars');
  await page.getByLabel('Claim 1 type (your classification)').selectOption('nutrition_content');
  await page.getByLabel('I confirm the type of claim 1').check();
  await page.getByLabel('Claim 1 supported claim rule').selectOption({ label: 'Low sugars' });
  await expect(page.getByLabel(/Claim 1 amount|Claim 1 evidence/)).toHaveCount(0);
  const result = page.getByRole('article', { name: 'Claim: Low sugars' });
  await expect(result.locator('p').filter({ hasText: /sugars: 5 g per 100 g, calculated from unrounded/ })).toBeVisible();
  await result.getByText('Condition checklist, rule and source').click();
  await expect(result.getByText(/claim-product > claim-recipe > claim-line > claim-ingredient/)).toBeVisible();
  await page.getByRole('button', { name: 'Save label draft', exact: true }).click();
  await expect(savedLabelOption(page, 'Claim product label')).toHaveCount(1);
  const saved = await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    return harness.readClaimRecords('claim-product', 'Claim product label');
  });
  expect(saved.labelClaims?.[0]).not.toHaveProperty('nutrientAmount');
  expect(saved.labelClaims?.[0]).not.toHaveProperty('evidence');
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(accessibility.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  const narrowAccessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(narrowAccessibility.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);

  await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    await harness.changeClaimSugars('5.0001');
  });
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openSavedLabel(page, 'Claim product label');
  await openLabelTab(page, 'Claims');
  await expect(page.getByLabel(/Claim 1 amount/)).toHaveCount(0);
  await expect(result.locator('p').filter({ hasText: /sugars: 5\.0001 g per 100 g, calculated from unrounded/ })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download review report' }).click();
  const reportPath = await (await download).path();
  if (!reportPath) throw new Error('Review report was not downloaded.');
  const report = (await readFile(reportPath)).toString('latin1');
  expect(report).toContain('5.0001 g');
  expect(report).toContain('claim-product > claim-recipe > claim-line > claim-ingredient');
  expect(report).toContain('Claim wording is shown exactly as entered');

  await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    await harness.changeClaimSugars(null);
  });
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openSavedLabel(page, 'Claim product label');
  await openLabelTab(page, 'Claims');
  await expect(result.locator('p').filter({ hasText: /Reliable sugars nutrition is missing/ })).toBeVisible();
  await expect(result.getByText('Status: REVIEW REQUIRED')).toBeVisible();
});

test('keeps no-added-sugar guidance review-only across saving and export', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    await harness.seedClaimNutrition();
  });
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openLabelTab(page, 'Claims');
  await page.getByRole('button', { name: 'Add a claim' }).click();
  await page.getByLabel('Claim 1 text (exactly as it appears)').fill('No added sugar');
  await page.getByLabel('Claim 1 type (your classification)').selectOption('nutrition_content');
  await page.getByLabel('I confirm the type of claim 1').check();
  const result = page.getByRole('article', { name: 'Claim: No added sugar' });
  await expect(result.getByText('Status: REVIEW REQUIRED')).toBeVisible();
  await expect(result).toContainText('sugars: 5 g per 100 g');
  await expect(result).toContainText('No claim conditions have been assessed');
  await result.getByText('Condition checklist, rule and source').click();
  await expect(result).toContainText('Missing composition does not establish absence');
  await expect(result).toContainText('Transition dates remain unresolved');
  await expect(page.getByLabel(/Claim 1 amount|Claim 1 evidence/)).toHaveCount(0);
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(accessibility.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  await page.getByRole('button', { name: 'Save label draft', exact: true }).click();
  const saved = await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    return harness.readClaimRecords('claim-product', 'Claim product label');
  });
  expect(saved.labelClaims?.[0]).toMatchObject({ text: 'No added sugar', classificationConfirmed: true });
  expect(saved.labelClaims?.[0]).not.toHaveProperty('supportedClaimId');
  expect(saved.labelClaims?.[0]).not.toHaveProperty('nutrientAmount');
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openSavedLabel(page, 'Claim product label');
  await openLabelTab(page, 'Claims');
  await expect(result.getByText('Status: REVIEW REQUIRED')).toBeVisible();
  await expect(result).toContainText('sugars: 5 g per 100 g');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download review report' }).click();
  const reportPath = await (await download).path();
  if (!reportPath) throw new Error('Review report was not downloaded.');
  const report = (await readFile(reportPath)).toString('latin1');
  expect(report).toContain('Added ingredients and nested composition: REVIEW');
  expect(report).toContain('Transition dates remain unresolved');
  expect(report).toContain('sugars: 5 g per 100 g');
  expect(report).toContain('No added sugar');
});

test('keeps gluten-free review and recorded evidence consistent through backup', async ({ page, browser }) => {
  await page.addInitScript(() => {
    const blobs = new Map<string, Promise<string>>();
    Object.defineProperty(window, '__testClaimBlobs', { value: blobs });
    const createUrl = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = createUrl(blob);
      if (blob instanceof Blob && blob.type === 'image/svg+xml') blobs.set(url, blob.text());
      return url;
    };
  });
  await page.goto('/');
  await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    await harness.seedClaimNutrition(true);
  });
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openLabelTab(page, 'Claims');
  await page.getByRole('button', { name: 'Add a claim' }).click();
  await page.getByLabel('Claim 1 text (exactly as it appears)').fill('Gluten free');
  await page.getByLabel('Claim 1 type (your classification)').selectOption('nutrition_content');
  await page.getByLabel('I confirm the type of claim 1').check();
  const result = page.getByRole('article', { name: 'Claim: Gluten free' });
  await expect(result.getByText('Status: REVIEW REQUIRED')).toBeVisible();
  await expect(result).toContainText('No claim conditions have been assessed');
  await result.getByText('Condition checklist, rule and source').click();
  await expect(result).toContainText('Claim ingredient: wheat present');
  await expect(result).toContainText('not proof of finished-food gluten status');
  await expect(page.getByLabel(/Claim 1 amount|Claim 1 evidence/)).toHaveCount(0);
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(accessibility.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  const svg = await page.getByRole('img', { name: 'Draft label layout for consultant review' })
    .evaluate(async (img: HTMLImageElement) =>
      (window as Window & { __testClaimBlobs: Map<string, Promise<string>> }).__testClaimBlobs.get(img.src));
  expect(svg).toContain('Gluten free');
  expect(svg).toContain('REVIEW REQUIRED');

  await page.getByRole('button', { name: 'Save label draft', exact: true }).click();
  const saved = await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    return harness.readClaimRecords('claim-product', 'Claim product label');
  });
  expect(saved.labelClaims?.[0]).toMatchObject({ text: 'Gluten free', classificationConfirmed: true });
  expect(saved.labelClaims?.[0]).not.toHaveProperty('supportedClaimId');
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openSavedLabel(page, 'Claim product label');
  await openLabelTab(page, 'Claims');
  await result.getByText('Condition checklist, rule and source').click();
  await expect(result).toContainText('Claim ingredient: wheat present');
  const reportDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download review report' }).click();
  const reportPath = await (await reportDownload).path();
  if (!reportPath) throw new Error('Review report was not downloaded.');
  const report = (await readFile(reportPath)).toString('latin1');
  expect(report).toContain('Gluten free');
  expect(report).toContain('Saved allergen assessments to review: Claim ingredient: wheat');
  expect(report).toContain('Recorded wheat allergen assessment');
  expect(report).toContain('claim-recipe > claim-line > claim-ingredient');

  await page.getByRole('button', { name: 'Backup & restore' }).click();
  const backupDownload = page.waitForEvent('download');
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Download unencrypted backup' }).click();
  const backupPath = await (await backupDownload).path();
  if (!backupPath) throw new Error('Backup was not downloaded.');
  const restored = await browser.newContext();
  try {
    const target = await restored.newPage();
    await target.goto('/');
    await target.getByRole('button', { name: 'Backup & restore' }).click();
    await target.getByLabel('Workspace backup file').setInputFiles(backupPath);
    await target.getByRole('button', { name: 'Inspect backup' }).click();
    target.once('dialog', (dialog) => void dialog.accept());
    await target.getByRole('button', { name: 'Confirm restore to this device' }).click();
    await expect(target.getByRole('status').filter({ hasText: 'Workspace restored from the verified backup' })).toBeVisible();
    await target.getByRole('button', { name: 'Labels', exact: true }).click();
    await openSavedLabel(target, 'Claim product label');
    await openLabelTab(target, 'Claims');
    const restoredResult = target.getByRole('article', { name: 'Claim: Gluten free' });
    await expect(restoredResult.getByText('Status: REVIEW REQUIRED')).toBeVisible();
    await restoredResult.getByText('Condition checklist, rule and source').click();
    await expect(restoredResult).toContainText('Claim ingredient: wheat present');
    const restoredSaved = await target.evaluate(async () => {
      const harness = await import('/e2e/claim-nutrition-harness.ts');
      return harness.readClaimRecords('claim-product', 'Claim product label');
    });
    expect(restoredSaved).toEqual(saved);
  } finally {
    await restored.close();
  }
});

test('derives Good source of fibre from saved nutrition for artwork and review report', async ({ page }) => {
  await page.addInitScript(() => {
    const blobs = new Map<string, Promise<string>>();
    Object.defineProperty(window, '__testFibreBlobs', { value: blobs });
    const createUrl = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = createUrl(blob);
      if (blob instanceof Blob && blob.type === 'image/svg+xml') blobs.set(url, blob.text());
      return url;
    };
  });
  await page.goto('/');
  await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    await harness.seedClaimNutrition(false, true);
  });
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openLabelTab(page, 'Claims');
  await page.getByRole('button', { name: 'Add a claim' }).click();
  await page.getByLabel('Claim 1 text (exactly as it appears)').fill('Good source of dietary fibre');
  await page.getByLabel('Claim 1 type (your classification)').selectOption('nutrition_content');
  await page.getByLabel('I confirm the type of claim 1').check();
  await page.getByLabel('Claim 1 supported claim rule').selectOption({ label: 'Good source of dietary fibre' });
  const result = page.getByRole('article', { name: 'Claim: Good source of dietary fibre' });
  await expect(result.getByText('Status: REVIEW REQUIRED')).toBeVisible();
  await expect(result).toContainText('dietaryFibre: 4 g per serving');
  await expect(result).toContainText('Claim-related NIP review required');
  await result.getByText('Condition checklist, rule and source').click();
  await expect(result).toContainText('The claim rule is draft and has not been approved');
  await expect(result).toContainText('Amount is at least 4 g');
  await expect(page.getByLabel(/Claim 1 amount|Claim 1 evidence/)).toHaveCount(0);
  const preview = page.getByRole('img', { name: 'Draft label layout for consultant review' });
  const svg = await preview.evaluate(async (img: HTMLImageElement) =>
    (window as Window & { __testFibreBlobs: Map<string, Promise<string>> }).__testFibreBlobs.get(img.src));
  expect(svg).toContain('Good source of dietary fibre');
  expect(svg).toContain('REVIEW REQUIRED');

  await page.getByRole('button', { name: 'Save label draft', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openSavedLabel(page, 'Claim product label');
  await openLabelTab(page, 'Claims');
  const savedResult = page.getByRole('article', { name: 'Claim: Good source of dietary fibre' });
  await expect(savedResult).toContainText('dietaryFibre: 4 g per serving');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download review report' }).click();
  const reportPath = await (await download).path();
  if (!reportPath) throw new Error('Review report was not downloaded.');
  const report = (await readFile(reportPath)).toString('latin1');
  expect(report).toContain('Good source of dietary fibre');
  expect(report).toContain('dietaryFibre: 4 g per serving');
  expect(report).toContain('Claim-related NIP review required: Dietary fibre');
  expect(report).toContain('data available');
  expect(report).toContain('REVIEW REQUIRED');
});

test('derives Good source of protein from saved nutrition and keeps the review state in artwork and report', async ({ page }) => {
  await page.addInitScript(() => {
    const blobs = new Map<string, Promise<string>>();
    Object.defineProperty(window, '__testProteinBlobs', { value: blobs });
    const createUrl = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = createUrl(blob);
      if (blob instanceof Blob && blob.type === 'image/svg+xml') blobs.set(url, blob.text());
      return url;
    };
  });
  await page.goto('/');
  await page.evaluate(async () => {
    const harness = await import('/e2e/claim-nutrition-harness.ts');
    await harness.seedClaimNutrition(false, false, '20', 'other');
  });
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openLabelTab(page, 'Claims');
  await page.getByRole('button', { name: 'Add a claim' }).click();
  await page.getByLabel('Claim 1 text (exactly as it appears)').fill('Good source of protein');
  await page.getByLabel('Claim 1 type (your classification)').selectOption('nutrition_content');
  await page.getByLabel('I confirm the type of claim 1').check();
  await page.getByLabel('Claim 1 supported claim rule').selectOption({ label: 'Good source of protein' });
  const result = page.getByRole('article', { name: 'Claim: Good source of protein' });
  await expect(result.getByText('Status: REVIEW REQUIRED')).toBeVisible();
  await expect(result).toContainText('protein: 10 g per serving');
  await expect(result).toContainText('Claim-related NIP review required');
  await result.getByText('Condition checklist, rule and source').click();
  await expect(result).toContainText('The claim rule is draft and has not been approved');
  await expect(result).toContainText('Amount is at least 10 g');
  await expect(result).toContainText('at least 5 g of protein');
  await expect(page.getByLabel(/Claim 1 amount|Claim 1 evidence/)).toHaveCount(0);
  const preview = page.getByRole('img', { name: 'Draft label layout for consultant review' });
  const svg = await preview.evaluate(async (img: HTMLImageElement) =>
    (window as Window & { __testProteinBlobs: Map<string, Promise<string>> }).__testProteinBlobs.get(img.src));
  expect(svg).toContain('Good source of protein');
  expect(svg).toContain('REVIEW REQUIRED');

  await page.getByRole('button', { name: 'Save label draft', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openSavedLabel(page, 'Claim product label');
  await openLabelTab(page, 'Claims');
  const savedResult = page.getByRole('article', { name: 'Claim: Good source of protein' });
  await expect(savedResult).toContainText('protein: 10 g per serving');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download review report' }).click();
  const reportPath = await (await download).path();
  if (!reportPath) throw new Error('Review report was not downloaded.');
  const report = (await readFile(reportPath)).toString('latin1');
  expect(report).toContain('Good source of protein');
  expect(report).toContain('protein: 10 g per serving');
  expect(report).toContain('Claim-related NIP review required: Protein');
  expect(report).toContain('REVIEW REQUIRED');
});

test('finds possible claims locally without changing label text or claiming complete coverage', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Load illustrative demo data' }).click();
  await page.getByRole('button', { name: 'Products', exact: true }).click();
  await page.getByRole('button', { name: 'Edit product Illustrative demo product' }).click();
  await page.getByLabel('Product name *').fill('LOW-SUGAR cake');
  await page.getByRole('button', { name: 'Save product draft' }).click();
  await page.getByRole('button', { name: 'Ingredients', exact: true }).click();
  await page.getByRole('button', { name: 'Edit ingredient Illustrative base' }).click();
  await page.getByLabel('Ingredient name *').fill('Gluten-free flour');
  await page.getByRole('button', { name: 'Save ingredient draft' }).click();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openLabelTab(page, 'Claims');
  const candidates = page.getByRole('region', { name: 'Possible claims in your label text' });
  await expect(candidates).toContainText('LOW-SUGAR');
  await expect(candidates).toContainText('Product name. Shown in the current preview.');
  await expect(candidates).toContainText('Gluten-free');
  await expect(candidates).toContainText('Ingredient: Illustrative formulation > Gluten-free flour');
  await expect(candidates).toContainText('can miss claims');
  await expect(candidates).toContainText('external artwork');

  await openLabelTab(page, 'Pack details');
  await page.getByLabel('Storage instructions').fill('Keep this low sugar food cool.');
  await page.getByLabel('Warning or advisory text (one statement per line)').fill('LOW sugar; gluten-free.');
  await openLabelTab(page, 'Claims');
  await expect(candidates.getByRole('listitem').filter({ hasText: 'Storage instructions' }))
    .toContainText('Shown in the current preview.');
  await expect(candidates.getByRole('listitem').filter({ hasText: 'Warning or advisory text' })).toHaveCount(2);
  await candidates.getByRole('listitem').filter({ hasText: 'Storage instructions' })
    .getByRole('button', { name: 'Review source' }).click();
  await expect(page.getByLabel('Storage instructions')).toBeFocused();
  await page.getByLabel('Storage instructions').fill('Keep cool.');
  await page.getByLabel('Precautionary allergen statement (optional)').fill('No added sugar');
  await openLabelTab(page, 'Claims');
  await expect(candidates.getByRole('listitem').filter({ hasText: 'Storage instructions' })).toHaveCount(0);
  await expect(candidates.getByRole('listitem').filter({ hasText: 'Precautionary allergen statement' }))
    .toContainText('Not shown in the current preview.');
  await expect(candidates.getByRole('listitem').filter({ hasText: 'Product name' }))
    .toContainText('Not shown in the current preview.');

  await openLabelTab(page, 'Pack details');
  await page.getByLabel('Basis for the precautionary allergen statement').fill('Example assessment');
  await openLabelTab(page, 'Claims');
  await page.getByRole('button', { name: 'Add a claim' }).click();
  await page.getByLabel('Claim 1 text (exactly as it appears)').fill('Low sugar');
  await expect(candidates.getByRole('listitem').filter({ hasText: 'Claim 1' }))
    .toContainText('Not shown in the current preview.');
  await candidates.getByRole('listitem').filter({ hasText: 'Claim 1' })
    .getByRole('button', { name: 'Review source' }).click();
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toBeFocused();
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveValue('Low sugar');
  await page.context().setOffline(true);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download review report' }).click();
  const reportPath = await (await downloading).path();
  if (!reportPath) throw new Error('Review report was not downloaded.');
  const report = (await readFile(reportPath)).toString('latin1');
  expect(report).toContain('Possible claim: "LOW-SUGAR"; Product name; shown in the current preview.');
  expect(report).toContain('can miss claims');
  await page.setViewportSize({ width: 390, height: 844 });
  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(accessibility.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
});

test('resolves a detected occurrence without rewriting its source and persists the Label decision', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Load illustrative demo data' }).click();
  await page.getByRole('button', { name: 'Products', exact: true }).click();
  await page.getByRole('button', { name: 'Edit product Illustrative demo product' }).click();
  await page.getByLabel('Product name *').fill('LOW-SUGAR cake');
  await page.getByRole('button', { name: 'Save product draft' }).click();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openLabelTab(page, 'Claims');

  const candidate = page.getByRole('listitem').filter({ hasText: 'Product name' });
  await candidate.getByRole('button', { name: 'Treat as a claim' }).click();
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveValue('LOW-SUGAR');
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveAttribute('readonly', '');
  await expect(page.getByLabel('Claim 1 type (your classification)')).toHaveValue('nutrition_content');
  await expect(page.getByLabel('Claim 1 supported claim rule')).toHaveValue('claim.low-sugars');
  await expect(candidate).toContainText('treated as a claim');
  await expect(page.getByText('What to review next', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Review Product inputs' }).first().click();
  await expect(page.getByRole('button', { name: 'Save product draft' })).toBeVisible();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openLabelTab(page, 'Claims');

  await openLabelTab(page, 'Label setup');
  await page.getByLabel('Label name').fill('Resolved claim label');
  await page.getByRole('button', { name: 'Save label draft', exact: true }).click();
  await expect(savedLabelOption(page, 'Resolved claim label')).toHaveCount(1);
  await page.reload();
  await page.getByRole('button', { name: 'Labels', exact: true }).click();
  await openSavedLabel(page, 'Resolved claim label');
  await openLabelTab(page, 'Claims');
  const reloadedCandidate = page.getByRole('listitem').filter({ hasText: 'Product name' });
  await expect(reloadedCandidate).toContainText('treated as a claim');
  await expect(page.getByLabel('Claim 1 text (exactly as it appears)')).toHaveValue('LOW-SUGAR');
  await expect(page.getByLabel('Product draft')).toHaveValue('demo-product');
});
