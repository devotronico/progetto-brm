const config = {
  '**/*.ts?(x)': () => 'pnpm tsc -p tsconfig.json --noEmit',
  '*/**/*.{js,mjs,jsx,ts,tsx}': ['prettier --write', 'eslint --fix', 'eslint'],
  '*/**/*.{json,css,md,yaml,html}': ['prettier --write'],
};

export default config;
