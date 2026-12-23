import { test as setup, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { STATE, users } from '../test-env';

setup('log in as organiser', async ({ page }) => {
  const login = new LoginPage(page);
  await login.goto();
  await login.logIn(users.organiser.email, users.organiser.password);
  await page.context().storageState({ path: STATE.organiser });
});

setup('log in as student', async ({ page }) => {
  const login = new LoginPage(page);
  await login.goto();
  await login.logIn(users.student.email, users.student.password);
  await expect(page.getByRole('button', { name: /log out/i })).toBeVisible();
  await page.context().storageState({ path: STATE.student });
});