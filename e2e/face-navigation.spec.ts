import { expect, test, type Page } from '@playwright/test';
import type { AuthUser } from '@absensi/contracts';

const guru: AuthUser = {
  id: '50000000-0000-4000-8000-000000000001', nip: 'ui-fixture', fullName: 'Guru UI Fixture',
  role: 'USER', isActive: true, mustChangePassword: false,
};

async function fixtureAPIs(page: Page, role: AuthUser['role'] = 'USER', enabled = true) {
  await page.route('**/api/**', async route => {
    expect(route.request().method()).toBe('GET');
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/face/capabilities') {
      if (process.env['E2E_FACE_NAV_BASE_URL'] && enabled) {
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        expect(await response.json()).toEqual({ enrollmentEnabled: true });
        await route.fulfill({ response });
      } else await route.fulfill({ json: { enrollmentEnabled: enabled } });
      return;
    }
    // Synthetic one-pixel image; no person's photograph is requested.
    if (path === `/api/admin/teachers/${guru.id}/face-photo`) {
      await route.fulfill({ contentType: 'image/png', body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5R8AAAAASUVORK5CYII=', 'base64') });
      return;
    }
    const body = path === '/api/auth/me' ? { user: { ...guru, role } }
      : path === '/api/face/enrollment/status' ? { status: 'NOT_ENROLLED', modelVersion: null, mode: 'SIMPLE_LOCAL' }
      : path === '/api/admin/teachers' ? {
        data: [{ ...guru, whatsappNumber: null, gender: 'MALE', temporaryPasswordExpiresAt: null,
          createdAt: '2026-10-12T00:00:00.000Z', updatedAt: '2026-10-12T00:00:00.000Z' }],
        pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
      } : null;
    expect(body, `Unhandled fixture ${path}`).not.toBeNull();
    await route.fulfill({ json: body });
  });
}

test('Guru can open enrollment from profile on the deployed hostname', async ({ page }, testInfo) => {
  await fixtureAPIs(page);
  await page.goto('/profile');
  await expect(page.getByRole('link', { name: 'Pendaftaran wajah', exact: true })).toBeVisible();
  if (process.env['E2E_FACE_NAV_BASE_URL']) {
    await page.screenshot({ path: `.cache/vps-access/evidence/face-navigation-${testInfo.project.name}.png`, fullPage: true });
  }
  await page.getByRole('link', { name: 'Pendaftaran wajah', exact: true }).click();
  await expect(page).toHaveURL(/\/guru\/face-enrollment$/);
  await expect(page.getByLabel('Konfirmasi password')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const role of ['SUPER_ADMIN', 'SECURITY_GUARD'] as const) {
  test(`${role} has no enrollment link in profile`, async ({ page }) => {
    await fixtureAPIs(page, role);
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Profil saya' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Pendaftaran wajah', exact: true })).toHaveCount(0);
  });
}

test('a disabled backend feature stays hidden', async ({ page }) => {
  await fixtureAPIs(page, 'USER', false);
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Profil saya' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pendaftaran wajah', exact: true })).toHaveCount(0);
});

test('admin gets reenrollment and private photo controls on the deployed hostname', async ({ page }) => {
  await fixtureAPIs(page, 'SUPER_ADMIN');
  await page.goto('/admin/teachers');
  await expect(page.getByRole('button', { name: 'Izinkan daftar wajah ulang', exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ubah', exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole('dialog').getByRole('img', { name: `Foto pendaftaran wajah ${guru.fullName}` })).toBeVisible();
});
