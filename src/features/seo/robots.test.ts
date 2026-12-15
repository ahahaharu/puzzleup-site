import { describe, expect, it } from 'vitest';

import { robotsTxt } from './robots';

describe('robotsTxt', () => {
  it('allows the site, hides the API, cleans form and UTM params and names the sitemap', () => {
    expect(robotsTxt('https://example.by')).toBe(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        'Clean-param: entry&subject&goal&grade',
        'Clean-param: utm_source&utm_medium&utm_campaign&utm_term&utm_content',
        '',
        'Sitemap: https://example.by/sitemap.xml',
        '',
      ].join('\n'),
    );
  });
});
