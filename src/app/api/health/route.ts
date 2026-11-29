import { connection } from 'next/server';

// Проверка живости для Caddy, Docker и деплоя (docs/architecture.md, раздел 9). Базу не
// трогает: статические страницы работают и без неё, а упавшая база не должна снимать сайт
// с балансировки Caddy. Её проверяет шаг миграций в деплое.

export async function GET() {
  // Без этого ответ собрался бы при сборке и проверял бы только наличие файла.
  await connection();
  return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
