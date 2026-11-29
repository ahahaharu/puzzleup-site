import { ImageResponse } from 'next/og';

import { PUZZLE_PIECE_PATH } from '@/components/ui/PuzzlePiece';
import { ogColors } from '@/features/seo/og/assets';

// Иконка для iOS и Safari: деталь логотипа на бумаге. Прозрачный фон iOS залил бы чёрным,
// углы скругляет сама система. Вкладке браузера – icon.svg рядом (ADR-075).

export const contentType = 'image/png';
export const size = { width: 180, height: 180 };

export default function AppleIcon() {
  const colors = ogColors();
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: colors.paper,
      }}
    >
      {/* Та же обрезка по контуру детали, что у icon.svg. */}
      <svg width="120" height="120" viewBox="19 1 100 100">
        <path d={PUZZLE_PIECE_PATH} fill={colors.accent} />
      </svg>
    </div>,
    size,
  );
}
