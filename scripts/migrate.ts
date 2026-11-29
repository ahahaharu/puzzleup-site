// Миграции src/server/db/migrations и начальный статус занятости новых репетиторов из content/
// (docs/data-model.md, `tutor_availability`). В образе – `node migrate.js` (tsup.config.ts):
// контент вшит в бандл при сборке. Локально – через `pnpm db:migrate` (scripts/db-migrate.ts).
// Идемпотентен: деплой запускает его перед каждым стартом (docs/architecture.md, раздел 9).
import { getTutors } from '@/content';
import { EnvError, parseEnv } from '@/lib/env';
import { migrateDb } from '@/server/db/migrate';

// Та же проверка окружения, что у приложения (src/lib/env.ts): в сообщении нет значений.
let url: string | undefined;
try {
  url = parseEnv(process.env).DATABASE_URL;
} catch (error) {
  if (!(error instanceof EnvError)) throw error;
  console.error(error.message);
  process.exit(1);
}
if (url === undefined) {
  console.error('DATABASE_URL is not set: see .env.example, local Postgres – `pnpm db:up`');
  process.exit(1);
}

const seeded = await migrateDb(url, getTutors());
console.log(
  seeded.length > 0 ? `Migrated; availability seeded for ${seeded.join(', ')}` : 'Migrated',
);
