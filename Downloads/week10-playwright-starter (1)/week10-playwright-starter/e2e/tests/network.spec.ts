import { test, expect } from '../fixtures';
import { API_URL, STATE, WEB_URL } from '../test-env';

test('E1: a slow API shows "Loading..." first', async ({ page }) => {
  await page.route(`${API_URL}/events`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });

  await page.goto('/');

  const status = page.getByRole('status');
  await expect(status).toHaveText(/loading/i);
  await expect(page.getByRole('link', { name: /git workshop/i })).toBeVisible();
  await expect(status).toBeHidden();
});

test.describe('as a student', () => {
  test.use({ storageState: STATE.student });

  test('E2: the API error of a booking is shown on the page', async ({ page, createEvent }) => {
    const event = await createEvent({ capacity: 5 });

    await page.route(`${API_URL}/events/${event.id}/bookings`, async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }

      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        json: {
          statusCode: 409,
          message: 'Only 1 seat(s) left',
          error: 'Conflict',
        },
      });
    });

    await page.goto(`/events/${event.id}`);

    const seatsInput = page.getByLabel(/seats/i);
    if (await seatsInput.count()) {
      await seatsInput.fill('2');
    }

    const bookButton = page.getByRole('button', { name: /book/i });
    await bookButton.click();

    await expect(page.getByRole('alert')).toContainText(/only 1 seat\(s\) left/i);
    await expect(bookButton).toBeEnabled();
  });
});

test.describe('with an expired token', () => {
  test.use({
    storageState: {
      cookies: [],
      origins: [
        {
          origin: WEB_URL,
          localStorage: [
            {
              name: 'campus-events-token',
              value: 'expired.token.value',
            },
          ],
        },
      ],
    },
  });

  test('E3: the app logs you out instead of breaking', async ({ page }) => {
    await page.route(`${API_URL}/auth/me`, async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        json: {
          statusCode: 401,
          message: 'Unauthorized',
        },
      });
    });

    const meResponsePromise = page.waitForResponse(
      (res) => res.url().startsWith(`${API_URL}/auth/me`) && res.request().method() === 'GET'
    );

    await page.goto('/');

    const meResponse = await meResponsePromise;
    expect(meResponse.status()).toBe(401);

    await expect(page.getByRole('link', { name: /log in/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /git workshop/i })).toBeVisible();

    const token = await page.evaluate(() => localStorage.getItem('campus-events-token'));
    expect(token).toBeNull();
  });
});