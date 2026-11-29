import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { PUZZLE_PIECE_PATH } from '@/components/ui/PuzzlePiece';
import { parseThemeColors } from '@/lib/theme-tokens';

// icon.svg – статический файл: Next отдаёт его как есть. Тест следит, чтобы он не разошёлся
// с логотипом и токеном accent, если их поменяют (ADR-075).

const icon = readFileSync('src/app/icon.svg', 'utf8');
const accent = parseThemeColors(readFileSync('src/styles/globals.css', 'utf8')).find(
  (color) => color.name === 'accent',
)?.value;

describe('icon.svg', () => {
  it('is the logo puzzle piece', () => {
    expect(icon).toContain(`d="${PUZZLE_PIECE_PATH}"`);
  });

  it('uses the accent token', () => {
    expect(accent).toBeDefined();
    expect(icon.toLowerCase()).toContain(`fill="${accent?.toLowerCase()}"`);
  });
});
