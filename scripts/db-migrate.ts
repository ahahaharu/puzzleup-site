// `pnpm db:migrate`: миграции и начальный статус занятости (scripts/migrate.ts).
import { resolve } from 'node:path';

import { createBuilder } from '@content-collections/core';

// Загрузчик контента читает сгенерированный модуль Content Collections – в свежем клоне его
// ещё нет, поэтому сначала собираем. В образе он уже вшит в `migrate.js`.
await (await createBuilder(resolve('content-collections.ts'))).build();
await import('./migrate');
