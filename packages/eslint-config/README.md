# `@repo/eslint-config`

Configurazioni ESLint condivise del monorepo, in formato flat.

| Export   | Nome esportato | Contenuto                                                                                                                                                |
| -------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `./base` | `config`       | Regole consigliate di ESLint e typescript-eslint, `eslint-config-prettier`, `turbo/no-undeclared-env-vars`, `eslint-plugin-only-warn`, `dist/**` escluso |
| `./vite` | `viteConfig`   | `base` più le globali del browser; nei file `.js`, `.mjs`, `.cjs` anche quelle di Node                                                                   |

`eslint-plugin-only-warn` trasforma ogni violazione in un avviso: `eslint` non esce mai con errore per una regola violata.
Uso e dettagli in `TSD.md` §9.1.
