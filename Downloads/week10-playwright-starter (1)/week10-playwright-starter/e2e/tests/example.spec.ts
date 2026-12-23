import { test, expect } from '@playwright/test';

test('search and open Welcome Party', async ({ page }) => {
  await page.goto('http://localhost:5174');

  // Fill the search box (adjust label/placeholder if your app uses a different one)
  await page.getByRole('searchbox').fill('Party');
  // Or: await page.getByPlaceholder(/search/i).fill('Party');

  // Target the event card/link by its heading or text rather than #app div
  const welcomeParty = page.getByRole('link', { name: /Welcome Party/i });
  await expect(welcomeParty).toBeVisible();
  await welcomeParty.click();
});