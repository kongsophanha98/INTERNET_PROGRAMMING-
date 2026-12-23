import { test, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { STATE, users } from '../test-env';

test.describe('Login and auth state (logged out)', () => {
  test('C1: empty login form shows validation errors and sends no /auth/ request', async ({ page }) => {
    const authRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/auth/')) {
        authRequests.push(`${req.method()} ${req.url()}`);
      }
    });

    const login = new LoginPage(page);
    await login.goto();
    await page.getByRole('button', { name: /log in|sign in/i }).click();

    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page.getByText('Enter your password.')).toBeVisible();
    expect(authRequests).toEqual([]);
  });

  test('C2: wrong password shows alert and stays on /login', async ({ page }) => {
    const login = new LoginPage(page);
    await login.goto();
    await login.logIn(users.organiser.email, 'WrongPassword!123');

    await expect(page.getByRole('alert')).toContainText('Invalid email or password');
    await expect(page).toHaveURL(/\/login$/);
  });

test('C3: new student registration logs in with name and Log out button', async ({ page }) => {
    const uniqueEmail = `lina.${Date.now()}@example.edu`;
    const studentName = 'Lina Test';

    await page.goto('/login');
    await page.getByText(/create one/i).click();

    await page.getByLabel(/name/i).fill(studentName);
    await page.getByLabel(/email/i).fill(uniqueEmail);
    await page.getByLabel(/password/i).fill('StudentPass!123');
    await page.getByRole('button', { name: /create account/i }).click();

    await expect(page.getByRole('banner')).toContainText(studentName);
    await expect(page.getByRole('button', { name: /log out/i })).toBeVisible();
  });
});

test.describe('Student saved state', () => {
  test.use({ storageState: STATE.student });

  test('C4: student opening /events/new is denied', async ({ page }) => {
    await page.goto('/events/new');

    await expect(page).toHaveURL(/\/\?denied=1$/);
    await expect(page.getByText('Only organisers can create events.')).toBeVisible();
  });

  test('C6: logging out shows Log in and /my-bookings redirects with redirect param', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /log out/i }).click();

    await expect(page.getByRole('link', { name: /log in/i })).toBeVisible();

    await page.goto('/my-bookings');
    await expect(page).toHaveURL(/\/login\?redirect=(%2F|\/)my-bookings$/);
  });
});