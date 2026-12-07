// Enforces the MVC + Repository layer rules from docs/BUILD_PLAN.md §2.
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

const DATA_ACCESS = ['drizzle-orm', 'drizzle-orm/*', 'pg', '**/db/schema', '**/db/schema/*'];
const HTTP = ['fastify', '@nestjs/platform-fastify'];
const restrict = (patterns, message) => [
  'error',
  { patterns: [{ group: patterns, message }] },
];

export default tseslint.config(
  { ignores: ['dist/**', 'drizzle/**', '*.config.*'] },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    plugins: { boundaries },
    settings: {
      'import/resolver': { node: { extensions: ['.ts', '.js'] } },
      'boundaries/elements': [
        // Folder patterns; the first match wins, so the most specific come first.
        { type: 'controller', pattern: 'src/modules/*/controllers' },
        { type: 'service', pattern: 'src/modules/*/services' },
        { type: 'repository', pattern: 'src/modules/*/repositories' },
        { type: 'model', pattern: 'src/modules/*/models' },
        { type: 'view', pattern: 'src/modules/*/views' },
        { type: 'test', pattern: 'src/modules/*/__tests__' },
        { type: 'wiring', pattern: 'src/modules/*' }, // <name>.module.ts
        { type: 'schema', pattern: 'src/db' },
        { type: 'platform', pattern: 'src/platform' },
        { type: 'entry', pattern: 'src' }, // main.ts, worker.ts, app.module.ts
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            { from: { element: { type: 'controller' } }, allow: { to: { element: { types: ['service', 'view', 'model', 'platform'] } } } },
            { from: { element: { type: 'service' } }, allow: { to: { element: { types: ['service', 'repository', 'model', 'platform'] } } } },
            { from: { element: { type: 'repository' } }, allow: { to: { element: { types: ['repository', 'model', 'schema', 'platform'] } } } },
            { from: { element: { type: 'view' } }, allow: { to: { element: { types: ['model', 'view', 'service'] } } } },
            { from: { element: { type: 'model' } }, allow: { to: { element: { types: ['model'] } } } },
            { from: { element: { type: 'schema' } }, allow: { to: { element: { types: ['schema'] } } } },
            { from: { element: { type: 'platform' } }, allow: { to: { element: { types: ['platform', 'schema'] } } } },
            { from: { element: { types: ['wiring', 'test', 'entry'] } }, allow: { to: { element: { types: ['controller', 'service', 'repository', 'model', 'view', 'wiring', 'platform', 'schema', 'entry'] } } } },
          ],
        },
      ],
    },
  },
  // Data access stays in repositories (and platform/db).
  {
    files: ['src/modules/*/{controllers,views}/**/*.ts'],
    rules: { 'no-restricted-imports': restrict(DATA_ACCESS, 'Only repositories may use Drizzle / SQL.') },
  },
  // Services and models also stay transport-agnostic, so the worker can reuse them.
  {
    files: ['src/modules/*/{services,models}/**/*.ts'],
    rules: {
      'no-restricted-imports': restrict(
        [...DATA_ACCESS, ...HTTP],
        'Services/models: no Drizzle (use a repository) and no HTTP types (that is the controller).',
      ),
    },
  },
  {
    files: ['src/modules/*/repositories/**/*.ts'],
    rules: { 'no-restricted-imports': restrict(HTTP, 'No HTTP types in repositories.') },
  },
);
