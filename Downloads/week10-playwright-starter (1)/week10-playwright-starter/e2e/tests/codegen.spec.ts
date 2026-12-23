import { test, expect } from '@playwright/test';

test('search and open Welcome Party', async ({ page }) => {
  await page.goto('/');

  const searchInput = page.getByRole('searchbox'); // or getByPlaceholder(/search/i) if needed
  await searchInput.fill('party');

  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(1);

  await cards.first().getByRole('link', { name: /Welcome Party/i }).click();

  await expect(page.getByRole('heading', { name: /Welcome Party/i })).toBeVisible();
  await expect(page.getByText('Student Hall')).toBeVisible();
});