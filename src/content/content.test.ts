import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { validateContent } from './check';
import { readContent } from './raw';

// Настоящий `content/` (собирает tests/setup/content.ts).
describe('content/', () => {
  const { raw } = readContent();
  const photoExists = (fileName: string) => existsSync(resolve('public/tutors', fileName));
  const screenshotExists = (fileName: string) => existsSync(resolve('public/reviews', fileName));

  it('passes the regular check', () => {
    expect(validateContent(raw, { photoExists, screenshotExists }).issues).toEqual([]);
  });

  // С релиза 0.1.0 заглушек нет: новая заглушка в контенте не должна попасть на production.
  it('passes the strict check', () => {
    expect(validateContent(raw, { strict: true, photoExists, screenshotExists }).issues).toEqual(
      [],
    );
  });

  // Content Collections молча выбрасывает файл с битым YAML – репетитор не должен пропасть.
  it('loads every tutor file', () => {
    const files = readdirSync('content/tutors').filter((name) => name.endsWith('.mdx'));
    expect(raw.tutors.map((source) => source.file).sort()).toEqual(
      files.map((name) => `content/tutors/${name}`).sort(),
    );
  });
});
