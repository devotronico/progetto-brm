// lint-staged applies to each staged file only the closest config. This one
// gets the files of the root and of the workspaces without their own config
// (packages/eslint-config, packages/typescript-config, scripts/): Prettier
// only. ESLint is intentionally not invoked from the root: each workspace with
// code declares its own eslint binary and has its own lint-staged config, and
// the root has no eslint installed, so any root-level `eslint --fix` would fail
// with "Cannot find package". Run eslint per workspace (`pnpm lint` or
// `pnpm --filter <workspace> lint`).
export default {
  '*.{js,mjs,cjs,ts}': ['prettier --write'],
  '*.json': ['prettier --write'],
};
