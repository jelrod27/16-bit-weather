import { test, expect } from './fixtures';
import { setupStableApp, setupMockAuth, stubSupabaseProfile, isRemotePreviewTarget } from '../fixtures/utils';

// Skip profile tests against deployed previews — server-side auth runs before client mocks apply
const skipAuthTests = isRemotePreviewTarget();

test.describe('Profile Settings', () => {
  test.skip(skipAuthTests, 'Auth mocking not supported against deployed preview URLs');

  test.beforeEach(async ({ page }) => {
    await setupStableApp(page);
    await setupMockAuth(page);

    await stubSupabaseProfile(page, {
      id: '00000000-0000-0000-0000-000000000000',
      username: 'testuser',
      full_name: 'Test User',
      default_location: 'New York, NY',
      email: 'test@example.com'
    });
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('profile-edit-button')).toBeVisible();
  });

  test('shows the signed-in profile and opens editable fields', async ({ page }) => {
    await expect(page).toHaveURL(/\/profile/);
    const username = page.getByPlaceholder('Enter username');
    await expect(username).toBeDisabled();
    await page.getByTestId('profile-edit-button').click();
    await username.fill('updateduser');
    await page.getByPlaceholder('Enter full name').fill('Updated Name');
    await expect(username).toHaveValue('updateduser');
    await expect(page.getByRole('button', { name: /Save changes/i })).toBeEnabled();
  });

  test('confirms a successful save and stays on the profile', async ({ page }) => {
    await page.getByTestId('profile-edit-button').click();
    await page.getByPlaceholder('Enter username').fill('saveduser');
    await page.getByRole('button', { name: /Save changes/i }).click();
    await expect(page.getByText('Profile updated successfully.', { exact: true })).toBeVisible();
    await expect(page.getByTestId('profile-edit-button')).toBeVisible();
    await expect(page).toHaveURL(/\/profile/);
  });
});
