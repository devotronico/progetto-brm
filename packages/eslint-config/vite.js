import globals from 'globals';
import { config as baseConfig } from './base.js';

/**
 * ESLint configuration for Vite apps that run in the browser (e.g. brm-game).
 *
 * In TypeScript files typescript-eslint turns `no-undef` off: the compiler
 * checks globals there. Plain JavaScript files (Node scripts, Playwright flows
 * that hand code to the page through `page.evaluate`) need the globals of both
 * environments instead.
 *
 * @type {import("eslint").Linter.Config[]}
 * */
export const viteConfig = [
  ...baseConfig,
  {
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      // Same convention as `noUnusedParameters` in TypeScript: a leading
      // underscore marks a name that is unused on purpose.
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
];
