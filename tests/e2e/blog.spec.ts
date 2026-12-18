import { test, expect } from './fixtures';

for (const timezoneId of ['America/Los_Angeles', 'Asia/Tokyo']) {
  test.describe(`blog dates in ${timezoneId}`, () => {
    test.use({ timezoneId });

    test('keeps server dates after hydration without rendering warnings', async ({ page }) => {
      const renderingErrors: string[] = [];
      const hydrationPattern = /hydration|hydrated|server rendered|React error #418/i;
      page.on('pageerror', error => {
        if (hydrationPattern.test(error.message)) renderingErrors.push(error.message);
      });
      page.on('console', message => {
        if (message.type() === 'error' && hydrationPattern.test(message.text())) {
          renderingErrors.push(message.text());
        }
      });
      // A successful React event confirms hydration finished, without requiring
      // clipboard permissions or writing to the test machine's clipboard.
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText: async () => {} },
        });
      });

      for (const path of ['/blog', '/blog/this-week-in-weather-2026-11-16']) {
        const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
        expect(response?.ok()).toBe(true);
        const html = await response!.text();
        const serverDates = Array.from(
          html.matchAll(/<span>([A-Z]+ \d{1,2}, \d{4})<\/span>/g),
          match => match[1],
        );
        expect(serverDates.length).toBeGreaterThan(0);

        await expect(async () => {
          await page.getByRole('button', { name: 'Copy link', exact: true }).first().click();
          await expect(page.getByRole('button', { name: 'Copied', exact: true }).first())
            .toBeVisible({ timeout: 1000 });
        }).toPass({ timeout: 15000 });

        const clientDates = (await page.locator('main span').allTextContents())
          .filter(text => /^[A-Z]+ \d{1,2}, \d{4}$/.test(text));
        expect(clientDates).toEqual(serverDates);
        if (path !== '/blog') expect(clientDates).toContain('NOVEMBER 16, 2026');
        expect(renderingErrors).toEqual([]);
      }
    });
  });
}

test('weekly blog renders topic-aligned imagery without generated placeholders', async ({ page }) => {
  await page.goto('/blog/this-week-in-weather-2026-06-14', { waitUntil: 'domcontentloaded' });

  const article = page.locator('article');
  await expect(
    article.getByRole('heading', {
      level: 1,
      name: /This Week in Weather — June 14, 2026: 205 Tornado Warnings/i,
    }),
  ).toBeVisible({ timeout: 30000 });
  await expect(article.getByText(/headline number is 205 tornado warnings/i)).toBeVisible();
  await expect(article.getByAltText(/mesocyclone structure within a supercell/i)).toBeVisible();
  await expect(article.getByAltText(/normal, reverse, and strike-slip fault motion/i)).toBeVisible();
  await expect(article.getByAltText(/GOES-16 mid-level water vapor/i)).toBeVisible();

  await expect(article.getByText(/Current Sun in 193/i)).toHaveCount(0);
  await expect(article.getByText(/Cracked soil from prolonged drought/i)).toHaveCount(0);
  await expect(article.getByText(/Cray-1 supercomputer/i)).toHaveCount(0);
  await expect(article.getByAltText(/500 hPa geopotential height analysis/i)).toHaveCount(0);
  await expect(article.getByAltText(/surface analysis chart for June 19/i)).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`archive links update posts and metadata at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/blog', { waitUntil: 'domcontentloaded' });
    const pagination = page.getByRole('navigation', { name: 'Blog pagination' });
    const firstPost = page.locator('main a[href^="/blog/"]').first();
    const originalHref = await firstPost.getAttribute('href');
    if (!originalHref) throw new Error('Missing first archive post on page one');

    await pagination.getByRole('link', { name: '2', exact: true }).click();
    await expect(page).toHaveURL(/\/blog\?page=2$/);
    await expect(pagination.locator('[aria-current="page"]')).toHaveText('2');
    await expect(firstPost).toHaveAttribute('href', /^\/blog\//);
    await expect(firstPost).not.toHaveAttribute('href', originalHref);
    await expect(page).toHaveTitle(/Weather Blog — Page 2/);

    await page.getByRole('link', { name: 'SUNDAY DISPATCHES', exact: true }).click();
    await expect(page).toHaveURL(/\/blog\?cadence=sunday$/);
    await expect(page).toHaveTitle(/Sunday Dispatches — Weather Blog/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
  });
}

test('preserves archive SEO across default, paginated and filtered requests', async ({ request }) => {
  for (const [path, canonical, robots] of [
    ['/blog?utm_source=test', '/blog', 'index, follow'],
    ['/blog?page=2', '/blog?page=2', 'index, follow'],
    ['/blog?q=storm', '/blog', 'noindex, follow'],
    ['/blog?q=storm%0Awarning', '/blog', 'noindex, follow'],
    ['/news', '/news', 'index, follow'],
    ['/news?category=severe', '/news', 'index, follow'],
  ]) {
    const response = await request.get(path, { headers: { 'User-Agent': 'Googlebot' } });
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain(`rel="canonical" href="https://www.16bitweather.co${canonical}"`);
    expect(html).toContain(`name="robots" content="${robots}"`);
    if (path.startsWith('/blog')) expect(html).toContain('application/rss+xml');
    if (path.startsWith('/news')) expect(html).toContain('data-testid="news-seo-content"');
    if (robots === 'index, follow') expect(html).toContain('application/ld+json');
  }
});

test('rejects an empty archive page instead of serving page one', async ({ request }) => {
  const response = await request.get('/blog?page=', { headers: { 'User-Agent': 'Googlebot' } });
  expect(response.status()).toBe(404);
});

test('redirects direct visits to internal views back to their public URLs', async ({ request }) => {
  for (const path of ['/blog', '/news']) {
    const response = await request.get(`${path}/view/query?q=storm`, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    const destination = new URL(response.headers().location, response.url());
    expect(destination.pathname + destination.search).toBe(`${path}?q=storm`);
  }
});

test('keeps CSP on public indexes and guest links', async ({ request }) => {
  for (const path of ['/blog', '/news', '/alerts/manage']) {
    const response = await request.get(path);
    const headers = response.headers();
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    if (path === '/alerts/manage') expect(headers['referrer-policy']).toBe('no-referrer');
  }
});
