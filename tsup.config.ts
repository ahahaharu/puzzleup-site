import { defineConfig } from 'tsup';

// Сборка воркера и служебных команд в `dist/` (docs/architecture.md, раздел 9): в образе они
// лежат рядом со standalone-выводом Next, у которого нет полного node_modules, pnpm и tsx,
// поэтому зависимости и контент вшиваются в каждый бандл. На сервере – `node <имя>.js`.
export default defineConfig({
  entry: {
    worker: 'worker/index.ts',
    migrate: 'scripts/migrate.ts',
    revalidate: 'scripts/cache-revalidate.ts',
    'set-webhook': 'scripts/bot-set-webhook.ts',
    'sheets-setup': 'scripts/sheets-setup.ts',
  },
  outDir: 'dist',
  format: 'esm',
  platform: 'node',
  target: 'node26',
  bundle: true,
  noExternal: [/.*/],
  // Необязательный нативный драйвер pg: без него pg работает на чистом JS.
  external: ['pg-native'],
  splitting: false,
  sourcemap: true,
  clean: true,
  // CJS-зависимости (pg) вызывают `require` встроенных модулей – в ESM-бандле его нет.
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  esbuildOptions(options) {
    // Как у Next для серверного кода: `server-only` становится пустым модулем.
    options.conditions = ['react-server'];
  },
});
