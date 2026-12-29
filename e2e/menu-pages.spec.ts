import { expect, test } from './support/overflow';

// #352 (project-standards#1314): every menu page fits the screen width, so none scrolls sideways on a phone.
// `test` from support/overflow checks the final page of each test by itself. The `mobile` project (a 375x812 touch
// screen, once features.mobileE2e is on) runs this file too; the desktop project keeps it honest.
const pages = [
  '/',
  '/today',
  '/home/edit',
  '/educations',
  '/timeline',
  '/postings',
  '/applications',
  '/resume',
  '/share',
  '/branding',
  '/company-themes',
  '/dashboard',
  '/level',
  '/settings',
];

for (const path of pages) {
  test(`${path} fits the screen width`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
  });
}

// #545: a new menu item fails here until its page is in the list above. The sidebar is in the page at every width.
test('the list above has every page of the main menu', async ({ page }) => {
  await page.goto('/');
  const links = page.locator('nav[aria-label="Main menu"] a[href]');
  await expect(links.first()).toBeAttached();
  const menu = await links.evaluateAll((all) => all.map((link) => link.getAttribute('href')));
  expect(menu).toContain('/company-themes');
  expect(menu.filter((path) => path === null || !pages.includes(path))).toEqual([]);
});

// #535: the link is shown only once, so it must be readable right after Create link, also on a phone.
test('a new share link is in view, focused and readable', async ({ page }) => {
  const stamp = String(Date.now());
  const branding = await page.request.post('/api/branding-links', {
    data: { platform: 'blog', label: `Blog ${stamp}`, url: 'https://blog.example.com' },
  });
  expect(branding.ok()).toBe(true);
  await page.goto('/share');
  await page.getByLabel(/Name of the link/).fill(`Phone ${stamp}`);
  await page.getByRole('checkbox', { name: `Blog ${stamp}` }).check();
  await page.getByRole('button', { name: 'Create link' }).click();
  const link = page.getByLabel('Share link', { exact: true });
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport();
  expect((await link.boundingBox())?.width).toBeGreaterThan(200);
  await expect(page.getByRole('status').filter({ hasText: 'Link created.' })).toBeAttached();
});
