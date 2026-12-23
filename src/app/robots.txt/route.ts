import { getSite } from '@/content';
import { robotsTxt } from '@/features/seo/robots';

// Статический ответ: данных запроса нет, файл собирается при сборке (ADR-082).
export function GET() {
  return new Response(robotsTxt(getSite().url), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
