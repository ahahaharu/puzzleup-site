import { expect, test } from '@playwright/test';

test('home page responds and shows the site disclosure', async ({ page }) => {
  const response = await page.goto('/');

  expect(response?.status()).toBe(200);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  // Раскрытие в подвале входит в реквизиты (ADR-041): обе фразы есть, между ними – ФИО и УНП.
  const footer = page.getByRole('contentinfo');
  await expect(footer).toContainText(/PuzzleUp – общий сайт .+ репетиторов\./);
  await expect(footer).toContainText('Не является организацией, юридическим лицом или ИП.');
});

// Проверка живости для Caddy, Docker и деплоя: отвечает на каждый запрос, а не из кэша сборки.
test('health check responds without caching', async ({ request }) => {
  const response = await request.get('/api/health');

  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  expect(await response.json()).toEqual({ status: 'ok' });
});
