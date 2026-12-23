import { test, expect } from '@playwright/test';

test.describe('Browse events (logged out)', () => {
  test('B1: Category select set to Sport shows only Football Friday', async ({ page }) => {
    await page.goto('/');

    const categorySelect = page.getByRole('combobox');
    await categorySelect.selectOption('sport');

    const cards = page.getByRole('article');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Football Friday');
  });

  test('B2: Search with no match shows empty message and no cards', async ({ page }) => {
    await page.goto('/');

    const searchInput = page.getByRole('searchbox');
    await searchInput.fill('zzzz-no-such-event-999');

    await expect(page.getByText('No events match your search.')).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(0);
  });

  test('B3: Football Friday (full) shows full notice and no Log in to book link', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('link', { name: /Football Friday/i }).click();

    await expect(page.getByRole('heading', { name: /Football Friday/i })).toBeVisible();
    await expect(page.getByText('This event is full.')).toBeVisible();
    await expect(page.getByRole('link', { name: /Log in to book/i })).toBeHidden();
  });

  test('B4: Unknown URL and missing event ID show not-found messages', async ({ page }) => {
    await page.goto('/does-not-exist-xyz');
    await expect(page.getByText(/Page not found/i)).toBeVisible();

    await page.goto('/events/99999');
    await expect(page.getByText('Event 99999 not found')).toBeVisible();
  });
});