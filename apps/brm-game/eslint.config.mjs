import { viteConfig } from '@repo/eslint-config/vite';

/** @type {import("eslint").Linter.Config[]} */
export default [
  ...viteConfig,
  {
    // Launched by hand with `node` (scripts/shot.mjs and the flows in dev/),
    // never by a turbo task: their environment variables do not affect the
    // cache and do not belong in turbo.json.
    files: ['dev/**', 'scripts/**'],
    rules: {
      'turbo/no-undeclared-env-vars': 'off',
    },
  },
  {
    ignores: ['dist/**', '.shots/**', 'coverage/**'],
  },
];
