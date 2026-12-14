# TSD — Technical Specification Document

> **Documentazione di progetto** — [BRD](./BRD.md) (perché) · [MRD](./MRD.md) (per chi) · [PRD](./PRD.md) (cosa) · [SDD](./SDD.md) (come) · **TSD** (con quali specifiche) · [PRD di `brm-game`](./apps/brm-game/PRD.md) (dettaglio dell'app). Le regole su quando aggiornare ciascun file sono in [`AGENTS.md`](./AGENTS.md).

| Campo                | Valore                                                                              |
| -------------------- | ----------------------------------------------------------------------------------- |
| Progetto             | `progetto-brm` — monorepo con l'app `brm-game` («Miccia Corta»)                     |
| Oggetto              | Versioni, configurazioni, comandi, specifiche di dettaglio, problemi noti           |
| Ultimo aggiornamento | 2026-12-14                                                                          |
| Stato                | Prima stesura, ricavata dal repository dopo la migrazione a monorepo del 2026-12-14 |

## 1. Scopo

Questo documento raccoglie i dati tecnici puntuali del progetto: con quali strumenti è costruito, come sono configurati, quali comandi esistono, quali valori sono in uso, cosa non funziona.

Il perché delle scelte è nel [SDD](./SDD.md). Le regole operative per gli agenti AI (branch, type check e test, gestione delle dipendenze, aggiornamento dei documenti) sono in [`AGENTS.md`](./AGENTS.md) e qui sono solo richiamate. Le regole del gioco descritte a parole sono nel [PRD](./PRD.md) §4: qui ci sono i loro numeri (§12.6).

Salvo indicazione diversa, i percorsi sono relativi alla root del repository; nel §12 sono relativi a `apps/brm-game/`.

## 2. Stack e versioni

Le versioni dichiarate con un intervallo sono riportate come major.minor. La versione esatta installata è in `pnpm-lock.yaml` e si legge con `pnpm list -r --depth 0`.

| Tecnologia                                                                            | Versione               | Dove è dichiarata                                                      |
| ------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------- |
| Node.js                                                                               | `>=24.x`               | `engines` di ogni `package.json` tranne `@repo/typescript-config`      |
| pnpm                                                                                  | 12.29.0                | `packageManager`, root                                                 |
| Turborepo                                                                             | 2.11                   | root                                                                   |
| Vite (bundler Rolldown)                                                               | 8.4                    | `apps/brm-game`                                                        |
| Vitest                                                                                | 5.1                    | `apps/brm-game`                                                        |
| three.js, `@types/three`                                                              | 0.187, 0.187           | `apps/brm-game`                                                        |
| TypeScript, compilatore `tsc`                                                         | 7.0                    | catalog, voce `@typescript/native`; dichiarata solo da `apps/brm-game` |
| TypeScript, API JavaScript                                                            | 6.0                    | catalog, voce `typescript`; root e `packages/eslint-config`            |
| ESLint                                                                                | 10.16                  | catalog; `apps/brm-game` e `packages/eslint-config`                    |
| typescript-eslint, `@eslint/js`                                                       | 8.75, 10.0             | `packages/eslint-config`                                               |
| `eslint-config-prettier`, `eslint-plugin-only-warn`, `eslint-plugin-turbo`, `globals` | 10.2, 1.2, 2.11, 17.15 | `packages/eslint-config`                                               |
| Prettier                                                                              | 3.10                   | root                                                                   |
| Husky, lint-staged, commitlint, validate-branch-name                                  | 9.1, 17.7, 21.3, 1.3   | root                                                                   |
| `@fontsource/fredoka`, `@fontsource/titan-one`                                        | 5.3, 5.3               | `apps/brm-game`                                                        |
| playwright-core                                                                       | 1.66                   | `apps/brm-game`                                                        |

Web Audio, WebGL 2 e la Gamepad API sono API del browser: nessuna dipendenza.

## 3. Ambiente e avvio

Requisiti: Node.js 24 o successivo e pnpm 12.29.0. pnpm scarica da solo la versione fissata in `packageManager`. Per `apps/brm-game/scripts/shot.mjs` e i flussi in `apps/brm-game/dev/` serve anche Chrome o Edge installato (§12.11).

```bash
pnpm install              # dipendenze e hook git
pnpm dev:brm-game         # http://localhost:3040
pnpm build                # type check e build di produzione (apps/brm-game/dist)
pnpm preview:brm-game     # build, poi vite preview su http://localhost:3040
pnpm check-types          # type check di tutti i workspace
pnpm test                 # test Vitest
pnpm lint                 # lint di tutti i workspace
pnpm format               # Prettier su tutto il repository
```

`dev` e `preview` usano la porta 3040 con `--strictPort`: se la porta è occupata Vite esce con errore invece di sceglierne un'altra. Dopo un `pnpm clean` completo serve `pnpm install`. Il gioco non genera file di tipi: il type check non dipende da una build precedente.

## 4. File di configurazione a root

La struttura delle cartelle è nel [SDD](./SDD.md) §3.

| File                                                                 | Contenuto                                                                                                           |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `package.json`                                                       | Script, strumenti di sviluppo, `packageManager`, `engines`, regola per i nomi dei branch                            |
| `pnpm-workspace.yaml`                                                | Workspace (`apps/*`, `packages/*`), catalog, `catalogMode: strict`                                                  |
| `pnpm-lock.yaml`                                                     | Versioni esatte installate                                                                                          |
| `turbo.json`                                                         | Task di Turborepo (§6)                                                                                              |
| `.npmrc`                                                             | Registry npm, `auto-install-peers = true` (PN-02)                                                                   |
| `.editorconfig`                                                      | UTF-8, fine riga LF, 2 spazi, newline finale, 120 colonne                                                           |
| `.gitattributes`                                                     | `* text=auto eol=lf`; immagini, PDF e font marcati `-text`                                                          |
| `.gitignore`                                                         | `node_modules`, `dist`, `.shots`, `.turbo`, `coverage`, `.vercel`, `.mcp.json`, file `.env` locali, `*.tsbuildinfo` |
| `.prettierrc.json`, `.prettierignore`                                | `singleQuote: true`, `printWidth: 120`; cartelle escluse (§9.2)                                                     |
| `.commitlintrc.json`                                                 | Conventional Commits, intestazione di 145 caratteri al massimo                                                      |
| `lint-staged.config.js`                                              | Task di pre-commit per i file fuori da `apps/brm-game` (§10.2)                                                      |
| `.husky/`                                                            | Hook `pre-commit`, `commit-msg`, `pre-push`; `install.mjs`                                                          |
| `scripts/clean.mjs`                                                  | Script di pulizia (§14)                                                                                             |
| `AGENTS.md`, `CLAUDE.md`, `skills-lock.json`, `.agents/`, `.claude/` | Regole e strumenti per agenti AI (§15)                                                                              |
| `.vscode/settings.json`, `.vscode/sessions.json`                     | Impostazioni dell'editor e sessioni di terminale (§15)                                                              |

Non esistono `eslint.config.js` di root né file `.env`.

## 5. Workspace e script

| Workspace                 | Percorso                     | Versione | Tipo                  | Script                                                                         |
| ------------------------- | ---------------------------- | -------- | --------------------- | ------------------------------------------------------------------------------ |
| `brm-game`                | `apps/brm-game`              | 0.1.0    | App Vite, client-only | `dev`, `build`, `preview`, `lint`, `check-types`, `test`, `test:watch`, `shot` |
| `@repo/eslint-config`     | `packages/eslint-config`     | 0.0.1    | Configurazione        | —                                                                              |
| `@repo/typescript-config` | `packages/typescript-config` | 0.0.1    | Configurazione        | —                                                                              |

Tutti i workspace sono privati. I pacchetti interni si dichiarano con `"workspace:*"`.

Script di `apps/brm-game/package.json`:

| Script        | Comando                                 |
| ------------- | --------------------------------------- |
| `dev`         | `vite --port 3040 --strictPort`         |
| `build`       | `tsc --noEmit && vite build`            |
| `preview`     | `vite preview --port 3040 --strictPort` |
| `lint`        | `eslint`                                |
| `check-types` | `tsc --noEmit`                          |
| `test`        | `vitest run`                            |
| `test:watch`  | `vitest`                                |
| `shot`        | `node scripts/shot.mjs` (§12.11)        |

Script di root:

| Comando                 | Esegue                                | Note                                         |
| ----------------------- | ------------------------------------- | -------------------------------------------- |
| `pnpm dev`              | `turbo dev`                           | Tutte le app: oggi solo `brm-game`           |
| `pnpm dev:brm-game`     | `turbo run dev --filter=brm-game`     | Porta 3040                                   |
| `pnpm build`            | `turbo run build`                     |                                              |
| `pnpm build:brm-game`   | `turbo run build --filter=brm-game`   |                                              |
| `pnpm preview:brm-game` | `turbo run preview --filter=brm-game` | Esegue prima `build` (§6)                    |
| `pnpm graph`            | `turbo run build --graph`             | Grafo dei task                               |
| `pnpm test`             | `turbo run test`                      |                                              |
| `pnpm lint`             | `turbo lint`                          |                                              |
| `pnpm check-types`      | `turbo run check-types`               |                                              |
| `pnpm format`           | `prettier --write .`                  | Tutto il repository, salvo `.prettierignore` |
| `pnpm format:check`     | `prettier --check .`                  | Solo controllo                               |
| `pnpm clean` e varianti | `node scripts/clean.mjs`              | §14                                          |
| `pnpm prepare`          | `node .husky/install.mjs`             | Lanciato da `pnpm install`                   |
| `pnpm commitlint`       | `commitlint --edit`                   | Usato dall'hook `commit-msg`                 |
| `pnpm message`          | `echo 'I love JavaScript'`            | Usato dall'hook `pre-commit`                 |

Ogni script di root che chiama `turbo` ha il suo task in `turbo.json`. `test:watch` e `shot` non hanno uno script di root: si lanciano con `pnpm --filter brm-game <script>`.

## 6. Turborepo

`turbo.json` usa lo schema della versione 2.11.14. La cache remota non è configurata.

- `globalDependencies`: `**/.env.*local`, `.env`
- `globalEnv`, `globalPassThroughEnv`: vuoti

| Task          | Dipende da     | Output in cache | Cache           | Variabili    | File d'ambiente tra gli input                                      |
| ------------- | -------------- | --------------- | --------------- | ------------ | ------------------------------------------------------------------ |
| `build`       | `^build`       | `dist/**`       | Sì              | `VERCEL_ENV` | `.env.production.local`, `.env.local`, `.env.production`, `.env`   |
| `dev`         | —              | —               | No, persistente | `VERCEL_ENV` | `.env.development.local`, `.env.local`, `.env.development`, `.env` |
| `preview`     | `build`        | —               | No, persistente | —            | —                                                                  |
| `test`        | —              | —               | Sì              | `VERCEL_ENV` | `.env.test.local`, `.env.test`, `.env`                             |
| `lint`        | `^lint`        | —               | Sì              | —            | —                                                                  |
| `check-types` | `^check-types` | —               | Sì              | —            | —                                                                  |

I task `build`, `dev` e `test` aggiungono i file d'ambiente agli input predefiniti (`$TURBO_DEFAULT$`). Nel repository non esiste alcun file `.env`: quelle voci oggi non hanno effetto. `turbo` gestisce in coda ad `AGENTS.md` il blocco `turborepo-agent-rules`; `agentGuidance` non è impostato in `turbo.json`.

## 7. Dipendenze

Le regole complete sono in [`AGENTS.md`](./AGENTS.md), sezione «Dipendenze esterne condivise (catalog pnpm)». In sintesi:

- ogni dipendenza esterna dichiarata in almeno due workspace (root compresa) ha la versione nel `catalog:` di `pnpm-workspace.yaml` e si dichiara con `"catalog:"`; oggi le voci sono `@typescript/native`, `eslint`, `typescript`;
- `catalogMode: strict`: `pnpm add` con una versione fuori dal range del catalog fallisce con `ERR_PNPM_CATALOG_VERSION_MISMATCH`;
- le dipendenze di un solo workspace (`turbo`, `three`, `vite`, `vitest`, …) hanno la versione nel loro `package.json`;
- eccezione: `@typescript/native` è nel catalog ma la dichiara solo `brm-game` (§8.4);
- `@types/three` segue la minor di `three`;
- le dipendenze non sono hoistate a root: i tipi di three.js, Vite e Vitest stanno in `apps/brm-game/node_modules/`.

## 8. TypeScript

### 8.1 Preset di `@repo/typescript-config`

| Preset      | Estende     | Opzioni                                                                                                                                                                                                                                                                                                                                              |
| ----------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `base.json` | —           | `target` ES2024, `module` ESNext, `moduleResolution` Bundler, `strict`, `isolatedModules`, `skipLibCheck`, `esModuleInterop`, `forceConsistentCasingInFileNames`, `declaration` e `declarationMap` true, `composite` false, `inlineSources` false, `noUnusedLocals` e `noUnusedParameters` false, `preserveWatchOutput`; `exclude: ["node_modules"]` |
| `vite.json` | `base.json` | `target` ES2022, `lib` ES2023 + DOM + DOM.Iterable, `types: ["vite/client"]`, `verbatimModuleSyntax`, `noEmit`, `declaration` e `declarationMap` false                                                                                                                                                                                               |

### 8.2 `tsconfig.json` dei workspace

Solo `apps/brm-game` ha un `tsconfig.json`. Estende `@repo/typescript-config/vite.json`, aggiunge `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noImplicitOverride` e include `src`, `tests`, `dev`, `vite.config.ts`.

Opzioni effettive, da `pnpm exec tsc --showConfig` in `apps/brm-game`: `target` es2022, `lib` es2023/dom/dom.iterable, `module` esnext, `moduleResolution` bundler, `types` vite/client, `strict`, `isolatedModules`, `verbatimModuleSyntax`, `skipLibCheck`, `esModuleInterop`, `forceConsistentCasingInFileNames`, `noEmit`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noImplicitOverride`, `preserveConstEnums`; `composite`, `declaration`, `declarationMap`, `inlineSources` false.

Rispetto al `tsconfig.json` del gioco prima della migrazione le opzioni sono le stesse, più alcune ereditate dai preset che non cambiano il risultato: `forceConsistentCasingInFileNames` ed `esModuleInterop`, che il codice già rispettava, e `composite`, `declaration`, `declarationMap`, `inlineSources` a false.

### 8.3 Alias e importazioni

Nessun alias: `paths` non è definito. Il codice importa con percorsi relativi. I pacchetti interni sono usati solo come configurazione: `@repo/typescript-config/vite.json` in `tsconfig.json`, `@repo/eslint-config/vite` in `eslint.config.mjs`.

### 8.4 TypeScript 7 e 6 affiancati

| Dipendenza           | Risolve a                                               | Fornisce                         | Chi la dichiara                |
| -------------------- | ------------------------------------------------------- | -------------------------------- | ------------------------------ |
| `@typescript/native` | `npm:typescript@^7.0.2` (installata 7.0.2)              | Il comando `tsc`, TypeScript 7   | `apps/brm-game`                |
| `typescript`         | `npm:@typescript/typescript6@^6.0.2` (installata 6.0.2) | L'API JavaScript di TypeScript 6 | root, `packages/eslint-config` |

- `@typescript/typescript6` è un involucro: il suo `lib/` contiene solo moduli che riesportano `@typescript/old`, cioè `typescript@6.0.3`.
- `pnpm check-types` e lo script `build` eseguono `tsc --noEmit` con TypeScript 7.
- typescript-eslint, in `packages/eslint-config`, usa l'API di TypeScript 6.
- `@typescript/native` non è dichiarata a root: pnpm la userebbe per la peer facoltativa `@typescript/native` di typescript-eslint 8.75, che chiede TypeScript 7.1 o successivo, e segnalerebbe una peer non soddisfatta. Resta nel catalog per le prossime app.
- Vite e Vitest traspilano il TypeScript senza controllare i tipi: per questo lo script `build` esegue prima `tsc --noEmit`. `pnpm test` non controlla i tipi.
- VS Code: `.vscode/settings.json` punta a `node_modules\typescript\lib`, che non contiene `tsserver.js`; l'editor ripiega sul TypeScript incluso (PN-06).

## 9. Lint e formattazione

### 9.1 ESLint

`@repo/eslint-config` esporta due configurazioni in formato flat:

| Export   | Nome esportato | Contenuto                                                                                                                                                                                                                 |
| -------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `./base` | `config`       | Regole consigliate di ESLint e di typescript-eslint, `eslint-config-prettier`, `turbo/no-undeclared-env-vars` come avviso, `eslint-plugin-only-warn`, esclusione di `dist/**`                                             |
| `./vite` | `viteConfig`   | `base`, variabili globali del browser; `@typescript-eslint/no-unused-vars` ignora i nomi che iniziano con `_` (argomenti, variabili, errori catturati); nei file `.js`, `.mjs`, `.cjs` anche le variabili globali di Node |

`eslint-plugin-only-warn` trasforma ogni violazione in un avviso: `eslint` non esce mai con errore per una regola violata.

Chi usa cosa:

| Workspace                                        | Configurazione                                                                                                                                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `brm-game`                                       | `apps/brm-game/eslint.config.mjs`: `@repo/eslint-config/vite`; `turbo/no-undeclared-env-vars` spenta per `dev/**` e `scripts/**`, script lanciati a mano con `node` e non task di Turborepo; esclusi `dist/**`, `.shots/**`, `coverage/**` |
| `@repo/eslint-config`, `@repo/typescript-config` | Nessuna: non hanno script `lint`                                                                                                                                                                                                           |
| root                                             | Nessun `eslint.config.js` e nessun `eslint` installato                                                                                                                                                                                     |

Esito attuale: 0 errori, 4 avvisi (PN-01).

### 9.2 Prettier ed EditorConfig

- `.prettierrc.json`: `singleQuote: true`, `printWidth: 120`. Per il resto valgono le impostazioni predefinite di Prettier 3.10. È lo stile che il codice aveva già: il 2026-12-14 l'intero repository è stato formattato una volta (114 file: spazi, a capo, virgolette).
- `.prettierignore` esclude `.husky`, `.shots`, `.turbo`, `.vscode`, `coverage`, `dist`, `node_modules`, `pnpm-lock.yaml`, `.agents`, `.claude`. Le ultime due contengono skill copiate da repository esterni, da tenere identiche alla sorgente.
- `.editorconfig`: UTF-8, fine riga LF, rientro di 2 spazi, newline finale, 120 colonne.
- `.gitattributes` forza LF anche nel working tree: su questa macchina git ha `core.autocrlf=true` e senza la regola `prettier --check` segnalerebbe file corretti.

## 10. Git: hook, commit, branch

### 10.1 Hook

Li installa Husky tramite lo script `prepare`. `.husky/install.mjs` salta l'installazione se `VERCEL_ENV` vale `production` o `CI` vale `1`.

| Hook         | Esegue                                          |
| ------------ | ----------------------------------------------- |
| `pre-commit` | `pnpm exec lint-staged`, poi `pnpm run message` |
| `commit-msg` | `pnpm run commitlint ${1}`                      |
| `pre-push`   | `pnpm exec validate-branch-name`                |

Nessun hook esegue i test (PN-05).

### 10.2 Cosa fa lint-staged, file per file

lint-staged applica a ogni file in stage la configurazione più vicina, e non fonde le configurazioni tra loro. Nel repository ce ne sono due.

| File in stage                                                                               | Configurazione usata                   | Task                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dentro `apps/brm-game/`                                                                     | `apps/brm-game/lint-staged.config.mjs` | `.ts` e `.tsx` ovunque (`**/*.ts?(x)`): `pnpm tsc -p tsconfig.json --noEmit`, una volta per commit. `.js`, `.mjs`, `.jsx`, `.ts`, `.tsx` nelle sottocartelle (`*/**/…`): `prettier --write`, `eslint --fix`, `eslint`. `.json`, `.css`, `.md`, `.yaml`, `.html` nelle sottocartelle: `prettier --write` |
| Tutti gli altri: root, `packages/eslint-config/`, `packages/typescript-config/`, `scripts/` | `lint-staged.config.js` di root        | `.js`, `.mjs`, `.cjs`, `.ts` e `.json`: `prettier --write`. Nessun ESLint: a root non è installato                                                                                                                                                                                                      |

Conseguenze pratiche:

- un commit che tocca un `.ts` dell'app esegue il type check dell'intera app, oltre a Prettier ed ESLint sui file toccati nelle sottocartelle;
- i pattern che iniziano con `*/**` non trovano i file nella cartella principale dell'app: `apps/brm-game/index.html`, `package.json`, `README.md`, `PRD.md`, `AGENTS.md`, `eslint.config.mjs`, `lint-staged.config.mjs` non attivano task; lì solo i `.ts` (per esempio `vite.config.ts`) attivano il type check, senza Prettier né ESLint;
- i file Markdown e YAML di root, questi documenti compresi, non vengono formattati al commit: si usa `pnpm format`, e `pnpm format:check` per controllare.

### 10.3 Messaggi di commit

Conventional Commits, verificati da commitlint con `@commitlint/config-conventional`; l'intestazione non può superare i 145 caratteri. Lo scope è il nome dell'app o del pacchetto, oppure `root`. Esempi dal repository: `chore(root): import the "miccia-corta" game` (commit `fcb3b8f`), `chore(root): create the "progetto-brm" monorepo` (commit `6287bca`).

### 10.4 Nomi dei branch

L'hook `pre-push` applica questo pattern, definito in `package.json` (chiave `validate-branch-name`, messaggio d'errore «Il nome del branch non è valido»):

```txt
^(main|develop|feature|fix|chore){1}(/ai)?(/[-a-zA-Z0-9.]{4,80})?$
```

Per i branch creati da un agente AI vale la regola più stretta di `AGENTS.md`, con il segmento `/ai` obbligatorio:

```txt
^(feature|fix|chore|develop)/ai(/[-a-zA-Z0-9.]{4,80})?$
```

Branch esistenti: `main` e `chore/ai/create-monorepo`. Nessun remote configurato.

## 11. Variabili d'ambiente

| Variabile                                                                                 | Origine                           | Uso                                                                                                                                                       |
| ----------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VERCEL_ENV`                                                                              | Ambiente di Vercel                | Entra nella chiave di cache dei task `build`, `dev`, `test`; letta da `.husky/install.mjs`                                                                |
| `CI`                                                                                      | Ambiente di integrazione continua | Letta da `.husky/install.mjs`                                                                                                                             |
| `npm_execpath`                                                                            | Impostata da pnpm                 | Letta da `scripts/clean.mjs` per richiamare pnpm                                                                                                          |
| `VITE_BOT_TOURNAMENT`                                                                     | Impostata a mano                  | Letta da `apps/brm-game/tests/bot/tournament.test.ts` tramite `import.meta.env`: se presente esegue il torneo tra CPU, altrimenti il test è saltato (§16) |
| `VITE_BOT_ROUNDS`, `VITE_BOT_ROWS`, `VITE_BOT_DIAGNOSE`, `VITE_BOT_DUMP`, `VITE_BOT_TUNE` | Impostate a mano                  | Opzioni del torneo tra CPU, lette dallo stesso file (`apps/brm-game/tests/bot/tournament.test.ts:7-11`, `:20-33`)                                         |
| `ARENA`                                                                                   | Impostata a mano                  | `apps/brm-game/dev/app-flows/real-match.mjs`                                                                                                              |
| `ARENAS`                                                                                  | Impostata a mano                  | `apps/brm-game/dev/render-flows/real-arenas.mjs`                                                                                                          |
| `PERF_SIZES`, `PERF_QUALITY`, `PERF_ARENA`, `PERF_REPEATS`                                | Impostate a mano                  | `apps/brm-game/dev/render-flows/perf.mjs`                                                                                                                 |

Il gioco (`apps/brm-game/src/`) non legge variabili d'ambiente. Le variabili dei flussi in `apps/brm-game/dev/` valgono solo quando li si lancia a mano con `apps/brm-game/scripts/shot.mjs` e non sono dichiarate in `turbo.json` (§9.1).

Sono esclusi da git `.env`, `.env.local` e i file `.env.*.local`, `*.local`; dentro l'app tutti i file `.env*` tranne `.env.example`. Nel repository non esiste alcun file `.env`.

## 12. Specifiche dell'app `brm-game`

I percorsi di questa sezione sono relativi a `apps/brm-game/`. Colori, ruoli tipografici, schermate e testi sono nel [PRD di `brm-game`](./apps/brm-game/PRD.md); i perché delle scelte nel [SDD](./SDD.md) §4.

### 12.1 Pagine e parametri dell'indirizzo

| Pagina                     | Dove                                     | Parametri                                                                                                                                                                                                     |
| -------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                        | `index.html`, unico ingresso della build | `?debug=1` espone `window.__mc` (§12.11). Il codice non legge altri parametri: l'unico `URLSearchParams` è in `src/app/index.ts:78`                                                                           |
| `/dev/app-sandbox.html`    | `dev/app-sandbox.ts`                     | —                                                                                                                                                                                                             |
| `/dev/render-sandbox.html` | `dev/render-sandbox.ts`                  | `arena`, `theme`, `size`, `seed` (7), `players` (4), `slots`, `quality` (medium), `camera`, `round` (120 s), `insets`, `shake=0`, `paused=1`, `driver=0`, `hud=1`, `nowebgl=1` (`dev/render-sandbox.ts:7-21`) |
| `/dev/input-sandbox.html`  | `dev/input-sandbox.html`                 | —                                                                                                                                                                                                             |

Le tre pagine in `dev/` le serve solo il dev server (`pnpm dev:brm-game`, porta 3040); la build parte da `index.html`.

### 12.2 Metadati della pagina

Da `index.html:2-28`:

| Elemento                    | Valore                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------ |
| `lang`                      | `it`                                                                                       |
| `<title>`                   | Miccia Corta                                                                               |
| `<meta name="description">` | «Miccia Corta: battaglia pirotecnica in 3D per 2-4 giocatori sullo stesso schermo.»        |
| `theme-color`               | `#141b3a`                                                                                  |
| Favicon                     | SVG inline: una carica rossa con fasce crema e miccia, più una stella gialla, su `#141b3a` |
| Sfondo                      | `#141b3a` inline, prima che carichi il CSS                                                 |
| Radice                      | `<div id="app">`; script `/src/main.ts`                                                    |

### 12.3 Font

| Pacchetto               | Pesi importati     | Variabile CSS    | Pila completa                                        |
| ----------------------- | ------------------ | ---------------- | ---------------------------------------------------- |
| `@fontsource/fredoka`   | 400, 500, 600, 700 | `--font-body`    | `'Fredoka', 'Trebuchet MS', 'Segoe UI', sans-serif`  |
| `@fontsource/titan-one` | 400                | `--font-display` | `'Titan One', 'Fredoka', 'Trebuchet MS', sans-serif` |

- Gli import sono in `src/main.ts:1-5`; le variabili in `src/app/styles/base.css:23-24`. I file dei font arrivano dai pacchetti `@fontsource` e finiscono in `dist/` con la build: sono gli unici asset esterni.
- Pesi in uso: testo 500 (`base.css:52`), titoli display 400 (`:129`, `:151`), pulsanti e righe 600 (`:273`, `:350`), keycap 600 (`:188`), valori e tag 700 (`:387`, `:203`). Il dettaglio dei messaggi di errore usa un font monospace (`screens.css:680`).
- Le etichette 3D con il nome sopra i personaggi disegnano su canvas con `'Fredoka', system-ui, sans-serif`, peso 700, e si ridisegnano quando il font arriva (`src/render/actors/tags.ts:34`, `:64`, `:113-114`).

### 12.4 Token, classi e animazioni CSS

I fogli sono `src/app/styles/index.css`, che importa `base.css`, `screens.css`, `match.css`. Le proprietà custom di colore sono nel [PRD di `brm-game`](./apps/brm-game/PRD.md) §3.1.

| Token                         | Valore                                                                                                      | Fonte                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Scala del testo               | `html { font-size: clamp(10px, min(1.25vw, 2.2222vh), 40px) }`: 1rem = 16px a 1280×720                      | `base.css:36-40`                                                                     |
| `--ease-pop`                  | `cubic-bezier(0.2, 1.5, 0.4, 1)`                                                                            | `base.css:25`                                                                        |
| `--garland`                   | SVG inline di una ghirlanda di gagliardetti                                                                 | `base.css:31`                                                                        |
| Raggi                         | Foglio 1,8rem; pulsante 1,15rem; riga 1rem; keycap 0,5em; tag 0,55rem; toast 999px                          | `base.css:223`, `:278`, `:352`, `:194`, `:209`, `:567`                               |
| Ombre a gradino               | Pulsante `0 0.4rem 0 var(--ink)`; foglio `0 0.5rem 0 var(--night-deep)` più un'ombra morbida                | `base.css:279-281`, `:224-226`                                                       |
| Durate                        | Transizioni 110 ms (90 ms sulle frecce); comparsa degli schermi 200 ms; toast 260 ms; anello di focus 1,1 s | `base.css:284-287`, `:108`, `:569`, `:309`                                           |
| Proprietà impostate a runtime | `--seat`, `--seat-dark`, `--seat-light` dal colore del posto; `--token` dal colore del potenziamento        | `src/app/ui/widgets.ts:9-11`, `src/app/ui/hud.ts:59`, `src/app/ui/howtoScreen.ts:89` |
| Spaziature                    | Nessun token: valori diretti in rem                                                                         | —                                                                                    |
| z-index                       | Nessuno nei CSS; solo l'avviso di perdita del contesto GPU ha `zIndex: '1'` inline                          | `src/render/renderer.ts:73`                                                          |

Convenzione dei nomi delle classi:

- prefisso `mc-`; elementi con `__` (`.mc-sheet__foot`), modificatori con `--` (`.mc-button--primary`);
- stati con `is-`: `is-focused`, `is-disabled`, `is-off`, `is-on`, `is-joining`, `is-cpu`, `is-free`, `is-ready`, `is-won`, `is-bumping`, `is-out`, `is-urgent`, `is-popping`, `is-go`, `is-showing`, `is-draw`, `is-winner`, `is-new`, `is-over-match`;
- varianti del timer tramite `data-kind` (`clock`, `finale`, `unlimited`) (`match.css:212-227`);
- il reset dei pulsanti usa `:where()`, a specificità zero (`base.css:79-89`).

Keyframe:

| File        | Keyframe                                                                                        | Righe   |
| ----------- | ----------------------------------------------------------------------------------------------- | ------- |
| `base.css`  | `mc-fade-in`, `mc-rise-in`, `mc-pop`, `mc-ring`, `mc-breathe`, `mc-spark`, `mc-sway`, `mc-bump` | 586-640 |
| `match.css` | `mc-urgent`, `mc-count`, `mc-go`, `mc-banner`, `mc-ribbon`, `mc-star`                           | 647-728 |

Media query:

- `@media (prefers-reduced-motion: reduce)`: animazioni e transizioni a 0,01 ms e una sola iterazione dentro `.mc-root` (`base.css:642-650`);
- `@media (max-width: 799.98px)`: le card dell'HUD vanno a capo (`match.css:24-28`).

### 12.5 Inventario dei moduli

Tutto il codice è in `src/`. Ingresso: `src/main.ts` importa i font e chiama `startApp(root, { createRenderer, createInputManager, createAudioManager, createBot })`; senza `#app` lancia un errore (`src/main.ts:14-17`). I contratti tra i moduli sono in `src/contracts.ts` (descrizione nel [SDD](./SDD.md) §4.3).

| Cartella             | Moduli                                                                                                                                                                                                                                                                        | Scopo                                                                                                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/`               | `main.ts`, `config.ts`, `contracts.ts`                                                                                                                                                                                                                                        | Avvio; costanti delle regole (§12.6); tipi e costanti condivisi (posti, dispositivi, schermate, API di debug)                                                                                        |
| `src/sim/`           | `types.ts`, `game.ts`, `arenas.ts`, `rng.ts`, `bot.ts`, `bot-forecast.ts`, `bot-search.ts`                                                                                                                                                                                    | Simulazione deterministica: tipi e regole, `stepGame`, arene, generatore mulberry32, avversari CPU (previsione delle esplosioni, ricerca di percorsi nel tempo)                                      |
| `src/app/`           | `index.ts`, `app.ts`, `matchFlow.ts`, `match.ts`, `round.ts`, `attract.ts`, `lobby.ts`, `settings.ts`, `timing.ts`, `strings.ts`, `errors.ts`, `focus.ts`, `silentAudio.ts`                                                                                                   | Shell: avvio e pannello d'errore, schermate, flusso di partita e round, partita dimostrativa dietro i menu, sala d'attesa, impostazioni, tempi, testi, registro errori, focus, audio muto di riserva |
| `src/app/ui/`        | `dom.ts`, `widgets.ts`, `focusGroup.ts`, `icons.ts`, `keyHints.ts`, `titleScreen.ts`, `menuScreen.ts`, `lobbyScreen.ts`, `miniMap.ts`, `howtoScreen.ts`, `settingsScreen.ts`, `hud.ts`, `stageOverlay.ts`, `pauseOverlay.ts`, `resultPanels.ts`, `toasts.ts`, `errorPanel.ts` | Componenti DOM delle schermate                                                                                                                                                                       |
| `src/app/styles/`    | `index.css`, `base.css`, `screens.css`, `match.css`                                                                                                                                                                                                                           | Fogli di stile (§12.4)                                                                                                                                                                               |
| `src/render/`        | `index.ts`, `renderer.ts`                                                                                                                                                                                                                                                     | `createRenderer`, `StageRenderer`: contesto WebGL 2, scena, ciclo `startRound` / `syncTick` / `render`                                                                                               |
| `src/render/core/`   | `camera.ts`, `canvas.ts`, `glyphs.ts`, `math.ts`, `model.ts`, `post.ts`, `quality.ts`, `resources.ts`, `seats.ts`                                                                                                                                                             | Camera, texture da canvas 2D, glifi dei posti, utilità, geometrie fuse, bloom, livelli di qualità, rilascio delle risorse GPU, colori dei posti                                                      |
| `src/render/world/`  | `arena.ts`, `festival.ts`, `lighting.ts`, `painters.ts`, `sky.ts`, `themeKit.ts`, `themes/` (`index.ts`, `piazza.ts`, `giardino.ts`, `molo.ts`, `tetti.ts`)                                                                                                                   | Palco, decorazioni della festa, luci, texture procedurali, cielo, temi                                                                                                                               |
| `src/render/actors/` | `automaton.ts`, `players.ts`, `charges.ts`, `flames.ts`, `pickups.ts`, `tags.ts`                                                                                                                                                                                              | Personaggi, cariche, fiamme, potenziamenti, etichette con il nome                                                                                                                                    |
| `src/render/fx/`     | `effects.ts`, `sprites.ts`, `debris.ts`, `lights.ts`, `blobs.ts`                                                                                                                                                                                                              | Particelle, detriti, luci lampo, ombre a disco                                                                                                                                                       |
| `src/input/`         | `index.ts`, `schemes.ts`, `gamepad.ts`, `padModels.ts`, `labels.ts`, `directions.ts`, `environment.ts`                                                                                                                                                                        | Input manager, schemi da tastiera, gamepad, modelli riconosciuti, etichette, direzioni, accesso alle API del browser                                                                                 |
| `src/audio/`         | `index.ts`, `music.ts`, `sfx.ts`, `synth.ts`                                                                                                                                                                                                                                  | Audio manager, musica, effetti, sintesi                                                                                                                                                              |

Il codice non contiene `TODO`, `FIXME`, `HACK` né `XXX`.

### 12.6 Parametri di gioco

Le regole a parole sono nel [PRD](./PRD.md) §4; l'elenco di arene e potenziamenti nel [PRD](./PRD.md) §5. Qui ci sono i valori. Le durate delle regole sono scritte direttamente in tick interi nell'oggetto `SIM` (i secondi sono nei commenti); solo la durata del round, scelta in secondi, diventa tick con `secondsToTicks(s) = round(s × 60)` (`src/config.ts:14`, `src/sim/game.ts:315`).

**Simulazione** (`src/config.ts`):

| Costante                                              | Valore                                                  | Significato                                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `TICK_RATE`, `DT`                                     | 60, 1/60 s                                              | Passi di simulazione al secondo, durata di un passo (`:10-12`)                                                   |
| `SIM.bombFuseTicks`                                   | 144 (2,4 s)                                             | Miccia di una carica; il conteggio non scorre nel tick in cui la si piazza (`src/sim/game.ts:708`)               |
| `SIM.flameTicks`                                      | 30 (0,5 s)                                              | Durata, letale, di una fiamma su una casella; anche la durata di una cassa che brucia                            |
| `SIM.chainTicks`                                      | 5                                                       | Una carica raggiunta da una fiamma esplode al più dopo 5 tick                                                    |
| `SIM.baseSpeed`, `SIM.speedStep`, `SIM.maxSpeedLevel` | 3,6 caselle/s, +0,4 per livello, 5                      | Velocità da 3,6 a 5,6 caselle/s                                                                                  |
| `SIM.startBombs`, `SIM.maxBombs`                      | 1, 8                                                    | Cariche piazzabili insieme                                                                                       |
| `SIM.startRange`, `SIM.maxRange`                      | 2, 9                                                    | Gittata dello scoppio in caselle                                                                                 |
| `SIM.bombSlideSpeed`                                  | 7,5 caselle/s                                           | Velocità di una carica calciata                                                                                  |
| `SIM.shieldInvulnTicks`                               | 72 (1,2 s)                                              | Invulnerabilità dopo che lo scudo assorbe uno scoppio                                                            |
| `SIM.roundEndTicks`                                   | 90 (1,5 s)                                              | Tolleranza tra «al più un sopravvissuto» e la fine del round                                                     |
| `SIM.ringIntervalTicks`                               | 480 (8 s)                                               | Intervallo tra l'avviso di un anello e quello del successivo, durante il finale                                  |
| `SIM.ringWarningTicks`                                | 180 (3 s)                                               | Tempo tra l'avviso e il crollo di un anello                                                                      |
| `SIM.minSafeSize`                                     | 3                                                       | Lato minimo dell'area che non crolla                                                                             |
| `SIM.standoffTicks`                                   | 1200 (20 s)                                             | Dopo il turno dell'ultimo anello, il round finisce in pareggio                                                   |
| `LOOT.crateShare`                                     | 0,42                                                    | Quota delle casse che nascondono un potenziamento: round(casse × 0,42)                                           |
| `LOOT.weights`                                        | bomb 30, range 30, speed 18, kick 8, pierce 6, shield 8 | Ripartizione dei potenziamenti nascosti, a resti maggiori, poi mescolati sulle casse con il generatore del round |
| `MATCH_DEFAULTS.roundsToWin`, `roundsToWinOptions`    | 3; 1, 2, 3, 4, 5                                        | Round da vincere                                                                                                 |
| `MATCH_DEFAULTS.roundSeconds`, `roundSecondsOptions`  | 120; 60, 90, 120, 180, 0                                | Durata del round in secondi; 0 = senza limite, senza finale                                                      |

Formule (`src/sim/game.ts`):

- numero di anelli = max(0, floor((min(colonne − 2, righe − 2) − `minSafeSize`) / 2)) (`:138-141`);
- il finale inizia al tick `roundTicks`; l'anello k riceve l'avviso al tick `roundTicks + k × 480` e crolla 180 tick dopo (`:748-769`);
- pareggio per stallo al tick `roundTicks + anelli × 480 + 1200` (`:779-786`);
- generatore: mulberry32 su un uint32 in `state.rng`, `seedRng(seed) = (floor(seed) ^ 0x9e3779b9) >>> 0` (`src/sim/rng.ts:1-38`); il seme di ogni round è `freshSeed()`, da `Math.random`, salvo un seme passato dall'API di debug (`src/app/match.ts:130-132`).

**Arene** (`src/sim/arenas.ts`; gli anelli sono calcolati con la formula sopra, non scritti nel codice):

| id                     | Tema       | Dimensioni | `crateDensity` | Anelli | Righe   |
| ---------------------- | ---------- | ---------- | -------------- | ------ | ------- |
| `piazza-grande`        | `piazza`   | 15×13      | 0,76           | 4      | 11-34   |
| `orto-stretto`         | `giardino` | 13×11      | 0,72           | 3      | 35-56   |
| `molo-lungo`           | `molo`     | 17×13      | 0,70           | 4      | 57-80   |
| `fontana-vecchia`      | `piazza`   | 15×13      | 0,74           | 4      | 81-104  |
| `tetti-e-comignoli`    | `tetti`    | 15×11      | 0,70           | 3      | 105-126 |
| `parco-delle-lucciole` | `giardino` | 17×13      | 0,68           | 4      | 127-150 |

Caratteri delle mappe: `#` muro, `.` cassa con probabilità `crateDensity`, `-` sempre libero, `+` sempre cassa (nessuna arena lo usa), `1`-`4` partenze; la partenza e le caselle adiacenti non ricevono casse. Dimensione minima 7×7, bordo sempre muro. Arena predefinita e di ripiego per id sconosciuti: la prima.

**Partita e interfaccia**:

| Costante                                   | Valore                                                                                      | Fonte                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `SLOT_COUNT`                               | 4 posti                                                                                     | `src/contracts.ts:16`                                     |
| `MAX_CPUS`                                 | 3                                                                                           | `src/app/lobby.ts:28`                                     |
| `MAX_FRAME_SECONDS`, `MAX_STEPS_PER_FRAME` | 0,25 s, 5 passi per frame                                                                   | `src/app/timing.ts:10-40`                                 |
| Conto alla rovescia                        | 0,7 s di attesa, poi 3, 2, 1 da 0,85 s ciascuno; «VIA!» resta 0,9 s; 3,25 s prima del gioco | `src/app/timing.ts:51-75`                                 |
| Fine round                                 | 1,2 s sul palco, poi il risultato; conferma ignorata per 1 s; avanti da solo dopo 5 s       | `src/app/timing.ts:79-86`                                 |
| Fine partita                               | Conferma ignorata per 1 s (`ROUND_END.confirmGuard`)                                        | `src/app/matchFlow.ts:398-400`, `src/app/timing.ts:83`    |
| Banner del finale                          | 2,6 s                                                                                       | `src/app/timing.ts:89`                                    |
| Timer urgente                              | 10 s o meno                                                                                 | `src/app/timing.ts:107-133`                               |
| `SCREEN_GUARD_SECONDS`                     | 0,25 s: conferma, start e indietro ignorati dopo un cambio di schermata                     | `src/app/timing.ts:93-105`                                |
| `MAX_STARS`                                | 6: oltre, l'HUD mostra un numero                                                            | `src/app/ui/hud.ts:28`                                    |
| `TOAST_MS`, `MAX_TOASTS`                   | 3200 ms, 3 avvisi; nella sala d'attesa ne sono visibili 2                                   | `src/app/ui/toasts.ts:6-8`, `src/app/styles/base.css:553` |
| Vibrazione al KO                           | Intensità 0,9 per 450 ms sul pad della vittima                                              | `src/app/matchFlow.ts:99`, `:223`                         |
| `MAX_BROKEN_FRAMES`                        | 3 frame consecutivi con errore → pannello d'errore                                          | `src/app/app.ts:66-67`                                    |
| `MAX_LOGGED_ERRORS`                        | 50 messaggi                                                                                 | `src/app/errors.ts`                                       |
| Partita dimostrativa                       | 4 CPU (normal, hard, normal, easy), round da 75 s, riparte 3,5 s dopo la fine               | `src/app/attract.ts:14-19`, `:81-97`                      |

**Profili delle CPU** (`src/sim/bot.ts:102-193`):

| Campo                                           | `easy`               | `normal`   | `hard`     |
| ----------------------------------------------- | -------------------- | ---------- | ---------- |
| `thinkEvery` (tick tra due piani)               | 16                   | 8          | 4          |
| `reactionTicks`                                 | 26                   | 8          | 0          |
| `chainBlindness`                                | 0,45                 | 0          | 0          |
| `collapseLead`                                  | 200                  | 300        | 360        |
| `sight` (tick)                                  | 130                  | 420        | 600        |
| `extraCrateValue`                               | 6                    | 35         | 45         |
| `huntValue` / `huntGrowth`                      | 30 / 120             | 25 / 90    | 45 / 120   |
| `squeezeDelay`                                  | 0                    | 20         | 14         |
| `pressureCooldown` / `pressureChance`           | 200 / 0,5            | 100 / 0,8  | 45 / 1     |
| `guardRadius` / `guardNeighbours` / `guardZone` | 3 / no / 0           | 5 / no / 0 | 6 / sì / 3 |
| `rivalLead`                                     | −1 (rivali ignorati) | 8          | 0          |
| `trapProbes` / `trapReach`                      | 2 / 130              | 4 / 420    | 6 / 600    |
| `boldRings`                                     | 99                   | 3          | 3          |
| `opportunist`                                   | no                   | sì         | sì         |
| `dawdleChance` / `dawdleTicks`                  | 0,5 / 80             | 0 / 0      | 0 / 0      |

Altre costanti delle CPU: `KILL` 1000, `CORNER` 300, `PRESSURE` 50, `STILL_TICKS` 90, `CORE_RUSH_TICKS` 25 s prima del finale, `LONG_ROUND_TICKS` 120 s, `REACH_CELLS` 6 (`src/sim/bot.ts:204-229`). `tuneBotProfile` serve solo ai test (`:195-201`).

**Rendering**:

| Livello di qualità | `maxPixelRatio` | Ombre             | `shadowMapSize` | `shadowRadius` | Bloom | `particleScale` | `maxSparks` | `maxSmoke` |
| ------------------ | --------------- | ----------------- | --------------- | -------------- | ----- | --------------- | ----------- | ---------- |
| `low` (Bassa)      | 1               | No, ombre a disco | 0               | 0              | No    | 0,5             | 1400        | 260        |
| `medium` (Media)   | 1,5             | Sì                | 1024            | 2,5            | No    | 1               | 2800        | 520        |
| `high` (Alta)      | 2               | Sì                | 1536            | 4              | Sì    | 1,3             | 3600        | 680        |

Fonte: `src/render/core/quality.ts:21-55`. Predefinito nelle impostazioni `high` (`src/app/settings.ts:28`); il renderer senza opzione usa `medium` (`src/render/renderer.ts:160`).

| Parametro                      | Valore                                                                                                                                                                                                                                                                  | Fonte                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Contesto                       | `webgl2`; alpha false, antialias true, depth true, stencil false, `powerPreference: 'high-performance'`                                                                                                                                                                 | `src/render/renderer.ts:166-172`                                    |
| Renderer                       | `NeutralToneMapping`, `PCFShadowMap`, colore di fondo `0x0d0b1e`, anisotropia min(8, massimo della GPU)                                                                                                                                                                 | `src/render/renderer.ts:180-187`                                    |
| Tempo visivo massimo per frame | 0,1 s                                                                                                                                                                                                                                                                   | `src/render/renderer.ts:37-38`                                      |
| Camera                         | FOV 32°; inclinazione 60° in gioco, 31° nella dimostrazione, 41° nel festeggiamento; orbita 0,078 rad/s (circa 80 s per giro); distanza del festeggiamento 10,5; margine 2,2% del lato corto; transizioni 1,5 s e 2,2 s verso il festeggiamento; piani near/far 0,5/420 | `src/render/core/camera.ts:17-63`                                   |
| Scuotimento                    | Modello a trauma: decadimento 1,7/s, angolo massimo 0,9°, spostamento massimo 0,11, ampiezza ∝ trauma²; `ringWarning` 0,16, `ringCollapsed` 0,5                                                                                                                         | `src/render/core/camera.ts:33-35`, `src/render/renderer.ts:423-428` |
| Movimento ridotto              | `CALM_SHAKE` 0,35, `CALM_FLASH` 0,5                                                                                                                                                                                                                                     | `src/render/renderer.ts:43-45`, `src/render/fx/effects.ts:17`       |
| Pareggio                       | Luci a `DRAW_MOOD` 0,62                                                                                                                                                                                                                                                 | `src/render/renderer.ts:40`                                         |
| Bloom (`GlowPipeline`)         | 5 livelli, soglia 1,05, knee 0,3, intensità 0,55; richiede `EXT_color_buffer_float` o `EXT_color_buffer_half_float`                                                                                                                                                     | `src/render/core/post.ts:24-27`, `:98-101`                          |
| Luci                           | Emisferica; key direzionale (−0,52, 1, 0,6), unica con ombre, bias −0,0006, normalBias 0,035; rim direzionale (0,65, 0,55, −0,8)                                                                                                                                        | `src/render/world/lighting.ts:11-12`, `:33-34`, `:75`               |
| Festa                          | Palo 2,7; campata massima 5,6; passo lampadine 0,52; passo gagliardetti 0,4; opacità 0,86 ± 0,14                                                                                                                                                                        | `src/render/world/festival.ts:33-38`, `:227-230`                    |
| Luci lampo                     | 3 point light senza ombra, sempre in scena a intensità 0                                                                                                                                                                                                                | `src/render/fx/lights.ts:1-8`                                       |

### 12.7 Input: dispositivi e mappature

La tabella dei giocatori per chi gioca è in `apps/brm-game/README.md`. Dispositivi: tastiere `kb1`-`kb4` e gamepad `pad0`-`pad3` (`src/contracts.ts:108-112`).

**Tastiera** (`src/input/schemes.ts:22-58`). I tasti sono letti da `KeyboardEvent.code`, cioè per posizione fisica, con qualunque layout.

| id    | Etichetta (`src/input/labels.ts:50`) | Movimento                                              | Azione e conferma        | Solo carica  |
| ----- | ------------------------------------ | ------------------------------------------------------ | ------------------------ | ------------ |
| `kb1` | Tastiera · WASD                      | `KeyW` `KeyA` `KeyS` `KeyD`                            | `Space`                  | —            |
| `kb2` | Tastiera · Frecce                    | `ArrowUp` `ArrowLeft` `ArrowDown` `ArrowRight`         | `Enter`                  | `ShiftRight` |
| `kb3` | Tastiera · IJKL                      | `KeyI` `KeyJ` `KeyK` `KeyL`                            | `KeyM`                   | `KeyN`       |
| `kb4` | Tastiera · Tastierino                | `Numpad8`, `Numpad4`, `Numpad5` o `Numpad2`, `Numpad6` | `Numpad0`, `NumpadEnter` | —            |

- Tasti di menu, attribuiti a `kb1`: indietro `Escape`, `Backspace`; start e pausa `KeyP`, `Pause` (`:51-58`).
- Ctrl destro è escluso: mentre è premuto i tasti degli altri giocatori diventerebbero scorciatoie del browser, come Ctrl+W e Ctrl+N (`:17-21`).
- Ignorati: tasti con Ctrl, Alt o Meta; tasti premuti in campi editabili; ripetizione automatica del sistema (`src/input/index.ts:98-101`, `:187-190`).
- Nomi mostrati: Spazio, Invio, «Maiusc dx»; su Chromium le lettere seguono il layout reale tramite `navigator.keyboard.getLayoutMap`, altrove quelle US (`src/input/labels.ts:9-28`, `src/input/environment.ts:59-66`).

**Gamepad** (`src/input/gamepad.ts`):

| Layout          | Quando si applica                                    | Conferma e carica | Solo carica | Indietro    | Start | Direzioni                                          | Righe   |
| --------------- | ---------------------------------------------------- | ----------------- | ----------- | ----------- | ----- | -------------------------------------------------- | ------- |
| `STANDARD`      | `mapping === 'standard'`, vendor diverso da Nintendo | 0 (A / ✕)         | 2 (X / ▢)   | 1, 8        | 9     | Croce 12 su, 15 destra, 13 giù, 14 sinistra; stick | 85-99   |
| `NINTENDO`      | `standard` e vendor `057e`                           | 1 (A)             | 2 (Y)       | 0, 8 (B, −) | 9 (+) | Come `STANDARD`                                    | 101-113 |
| `GENERIC`       | mapping non standard                                 | 0, 1, 2, 3        | —           | 8           | 9     | Assi 0/1 o hat                                     | 115-129 |
| `ANDROID_ORDER` | non standard e modello riconosciuto                  | 0, 1, 3, 4        | —           | 10          | 11    | Assi 0/1 o hat                                     | 131-144 |

- Stick: zona morta 0,35, rilascio a 0,28; cambio d'asse quando l'altro è 1,25 volte più forte; diagonale agganciata da 0,5 e rilasciata sotto 0,36 (`:15-24`). La croce ha precedenza sullo stick (`:313-316`).
- Hat dei pad generici: un asse che scorre le 8 direzioni a passi di 2/7; un valore fuori da [−1, 1] sulla griglia è il rilascio (`:26-53`, `:186-202`).
- Vibrazione: `dual-rumble`, al massimo 5000 ms, motore forte = intensità², non lancia mai errori (`:55-56`, `:323-342`).
- I pulsanti senza significato di menu emettono `onOtherPadButton`, usato come «premi un tasto qualsiasi» (`:305`).
- Modelli riconosciuti (`src/input/padModels.ts`): vendor e product letti da `Gamepad.id` nei formati di Chromium («Vendor: xxxx Product: yyyy») e di Firefox e Safari («xxxx-yyyy-») (`:11-22`); Nintendo = vendor `057e` (`:24-25`); ordine Android = tutto il vendor `2dc8` (8BitDo) più una lista ricavata da SDL_GameControllerDB (`:27-95`). Nessuna gestione specifica di Steam Input.
- Suggerimenti per la carica (`src/input/labels.ts:57-73`): `A / ✕` (pulsanti standard), `A / B / X / Y` (lettere), `Pulsanti 1–4` (numeri); etichetta del dispositivo `Controller N`, movimento `Levetta / Croce`.

**Menu e ciclo di vita** (`src/input/index.ts`): ripetizione automatica dopo 350 ms, poi ogni 130 ms (`:33-36`); le azioni da tastiera partono dentro l'evento del tasto, quelle dei pad da `poll()` (`:10-12`); `reset()` richiede di rilasciare e ripremere un comando ancora premuto (`:291-300`); i tasti premuti si dimenticano su `blur`, pagina nascosta e pressione di Meta (`:182-184`, `:218-226`, `:309`); al massimo 4 pad (`:119-124`). Se una permissions policy nega la Gamepad API le tastiere funzionano comunque (`src/input/environment.ts:49-57`).

### 12.8 Audio

Tutto sintetizzato a runtime con Web Audio: nessun file audio (`src/audio/index.ts:2`).

| Elemento                       | Valore                                                                                                                          | Fonte                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Grafo                          | Bus effetti e bus musica (con passa-basso) → master → limiter → uscita                                                          | `src/audio/index.ts:4-5`, `:169-206` |
| Creazione                      | `AudioContext` creato solo da `unlock()`, al primo gesto dell'utente; `latencyHint: 'interactive'`                              | `:7-8`, `:49-62`, `:174`             |
| Limiter                        | threshold −10, knee 8, ratio 12, attack 0,003, release 0,2                                                                      | `:178-183`                           |
| Livelli                        | `MUSIC_LEVEL` 0,7, `SFX_LEVEL` 0,8; in pausa la musica scende a 0,25 volte il suo livello e il passa-basso va da 18000 a 650 Hz | `:16-21`, `:208-217`                 |
| Volumi predefiniti del manager | master 0,8, musica 0,7, effetti 0,9 (l'app imposta i suoi, §12.9)                                                               | `:43`                                |
| Panoramica                     | Dalla colonna dell'evento, ±0,6                                                                                                 | `:83-84`                             |
| Esplosioni simultanee          | Finestra di 0,09 s: suonano più piane                                                                                           | `:22-23`, `src/audio/sfx.ts:23-32`   |

Tracce (`src/audio/music.ts`):

| id       | Metro | Durata di uno step | Step per battuta | Trasposizione | Quando suona                   |
| -------- | ----- | ------------------ | ---------------- | ------------- | ------------------------------ |
| `menu`   | 4/4   | 0,33 s             | 8                | 0             | All'avvio e al ritorno ai menu |
| `battle` | 6/8   | 0,19 s             | 6                | 0             | Dal «VIA!»                     |
| `finale` | 6/8   | 0,158 s            | 6                | +2 semitoni   | Dall'inizio del finale         |

Fonte: `music.ts:5-7`, `:103-105`; momenti in `src/app/app.ts:240`, `:474` e `src/app/matchFlow.ts:187`, `:200`, `:219`, `:249` (silenzio durante l'introduzione del round e a fine round). 16 battute in due passate (`:110-115`, `:245-254`). Sequencer: anticipo 0,3 s, ciclo ogni 60 ms, dissolvenza incrociata 0,6 s (`:262-264`, `:320-332`). Strumenti: reed (due seghe a ±7 cent, passa-basso 2300 Hz), pluck (triangolare), bell (sinusoide più ottava), basso (triangolare, passa-basso 900 Hz), drum (sweep 120→52 Hz), shaker (rumore passa-alto 6500 Hz) (`:157-199`).

Effetti (`src/audio/sfx.ts`): un suono per 13 dei 16 tipi di `GameEvent` (`:9-124`); `crateDestroyed`, `roundEnding` e `roundOver` non suonano (`src/audio/index.ts:131-134`) e i suoni d'interfaccia `uiMove`, `uiConfirm`, `uiBack`, `join`, `leave`, `ready`, `countdown`, `go`, `pause`, `roundWin`, `draw`, `matchWin` (`:136-194`). `src/audio/synth.ts` fornisce `tone`, `noise`, `arpeggio` e un buffer condiviso di 1 s di rumore xorshift deterministico; lo stesso codice gira su `OfflineAudioContext` (`:1-141`). L'elenco a parole è nel [PRD](./PRD.md) §5.

Se la creazione dell'audio fallisce, `createSilentAudio()` prende il suo posto; se una chiamata fallisce dopo, `shieldAudio` registra un `console.warn` e da lì resta muto (`src/app/index.ts:43-56`, `src/app/silentAudio.ts:3-53`).

### 12.9 Impostazioni salvate

| Elemento       | Valore                                                               |
| -------------- | -------------------------------------------------------------------- |
| Chiave         | `localStorage` `miccia-corta.settings.v1` (`src/app/settings.ts:33`) |
| Formato        | JSON con `version: 1`                                                |
| `masterVolume` | 80 (0-100, passo `VOLUME_STEP` 10)                                   |
| `musicVolume`  | 60                                                                   |
| `sfxVolume`    | 90                                                                   |
| `quality`      | `high` (`low`, `medium`, `high`)                                     |
| `screenShake`  | `true`                                                               |
| Schermo intero | Non salvato                                                          |

Validazione (`src/app/settings.ts:42-100`): un valore non oggetto, JSON non valido o una `version` diversa danno tutti i valori predefiniti; altrimenti ogni campo si corregge da solo (volumi arrotondati al passo e limitati, qualità sconosciuta o scuotimento non booleano → predefinito). Se `localStorage` manca o lancia errori, le impostazioni restano in memoria (`src/app/index.ts:36-42`). Le modifiche si applicano e si salvano subito (`src/app/app.ts:255-261`).

### 12.10 Configurazione di Vite e Vitest

Un solo file, `vite.config.ts`, con `defineConfig` di `vitest/config`:

| Opzione                       | Valore               | Effetto                                                                              |
| ----------------------------- | -------------------- | ------------------------------------------------------------------------------------ |
| `base`                        | `'./'`               | Percorsi relativi: la build funziona anche da una sottocartella o da un host statico |
| `build.target`                | `'es2022'`           |                                                                                      |
| `build.chunkSizeWarningLimit` | 1500 (kB)            | Nasconde l'avviso sul pacchetto unico da circa 825 kB (PN-04)                        |
| `test.include`                | `tests/**/*.test.ts` |                                                                                      |
| `test.environment`            | `node`               | Test senza DOM né WebGL                                                              |

Le cache di Vite e Vitest stanno in `node_modules/.vite`. Output della build: `dist/`, 23 file, con un solo chunk JavaScript (`index-*.js`) e un CSS (`index-*.css`) (§16).

### 12.11 Strumenti di sviluppo e verifica

**API di debug** `window.__mc`, solo con `?debug=1` (`src/app/index.ts:78`, `:129`; tipi in `src/contracts.ts:248-264`):

| Metodo                        | Restituisce o fa                                                                                                                                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getScreen()`                 | La schermata corrente (`ScreenId`)                                                                                                                                                                                                 |
| `getState()`                  | Lo `GameState` del round, o `null`                                                                                                                                                                                                 |
| `getScores()`                 | Round vinti per partecipante, o `null`                                                                                                                                                                                             |
| `startMatch(settings, seed?)` | Salta i menu e avvia una partita; il seme fissa il primo round                                                                                                                                                                     |
| `fastForward(seconds)`        | Simulazione sincrona con le CPU che pensano e gli umani fermi, senza i suoni degli eventi di gioco; salta il conto alla rovescia (suonando il «VIA!»); restituisce i tick eseguiti, 0 se in pausa (`src/app/matchFlow.ts:413-427`) |
| `getErrors()`                 | Il registro degli errori (al più 50)                                                                                                                                                                                               |

Se l'avvio fallisce resta una versione inerte: `'title'`, `null`, `null`; `startMatch` lancia «The game is not running», `fastForward` restituisce 0 (`src/app/index.ts:59-70`).

**Pagine di prova** (`dev/`):

| Pagina                | Cosa fa                                                                                                                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app-sandbox.html`    | La shell dell'app con renderer su canvas 2D (`dev/fakes/canvasRenderer.ts`, log in `window.__renderLog`), audio muto che registra le chiamate (`dev/fakes/logAudio.ts`, `window.__audioLog`), input e CPU reali (`window.__botLog`) |
| `render-sandbox.html` | Il renderer reale con una simulazione a 60 Hz guidata a caso; parametri al §12.1; espone `window.__sandbox`                                                                                                                         |
| `input-sandbox.html`  | Pagina di prova dell'input manager, usata da `dev/input-flows/smoke.mjs`                                                                                                                                                            |

**`scripts/shot.mjs`**: avvia un proprio server Vite su una porta libera di 127.0.0.1 (HMR e watch spenti, cache in `node_modules/.vite-shot/<porta>`), apre la pagina nel Chrome installato o, in mancanza, in Edge tramite `playwright-core`, cattura screenshot ed errori (`:2-4`, `:52-89`). Si lancia con `pnpm --filter brm-game shot …` o da `apps/brm-game` (regola in `apps/brm-game/AGENTS.md`).

| Opzione    | Predefinito   | Effetto                                                                                                    |
| ---------- | ------------- | ---------------------------------------------------------------------------------------------------------- |
| `--url`    | `/`           | Percorso da aprire. In Git Bash va scritto senza lo slash iniziale: MSYS lo riscriverebbe (`:148-152`)     |
| `--out`    | `.shots/shot` | Prefisso dei PNG (`<out>-<nome>.png`)                                                                      |
| `--at`     | `1500`        | Istanti di cattura in ms                                                                                   |
| `--size`   | `1280x720`    | Viewport, `deviceScaleFactor` 1                                                                            |
| `--script` | —             | Modulo con `async (ctx)`; `ctx` = `page`, `shot`, `wait`, `baseUrl`, `log`. Se presente, `--at` è ignorato |
| `--eval`   | —             | Espressione valutata nella pagina, risultato in JSON                                                       |
| `--dist`   | —             | Usa `vite preview` sulla build di produzione                                                               |
| `--gpu`    | `auto`        | `hardware` (`--use-angle=d3d11`), `software` (SwiftShader), `auto` prova prima hardware                    |
| `--quiet`  | —             | Stampa solo il riepilogo                                                                                   |

Uscita: un JSON con `ok`, `url`, `gpu`, `files`, `consoleErrors`, `consoleWarnings`, `pageErrors`, `failedRequests`, `evalResult`. Exit code 1 con errori di pagina, richieste fallite (anche HTTP ≥ 400) o script fallito; gli errori di console da soli non cambiano l'exit code (`:141-146`, `:202-204`). Gli screenshot vanno in `.shots/`, esclusa da git e mai toccata da `pnpm clean`.

**Flussi** (`dev/*-flows/`, da lanciare con `--script`):

| Area           | Flussi                                                                                                                                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app-flows`    | `lib` (aiuti comuni), `devices`, `failures`, `full-match`, `joypads`, `menus`, `notices`, `pad-models`, `qa-journey`, `qa-multiplayer`, `qa-robustness`, `qa-rules`, `qa-screens`, `qa-settings`, `real`, `real-match`, `rounds`, `tour` |
| `audio-flows`  | `levels` (picco e RMS di ogni suono e traccia, in render offline), `live` (numero di `AudioContext`, sblocco al primo tasto)                                                                                                             |
| `input-flows`  | `smoke` (tasti reali e pad finto)                                                                                                                                                                                                        |
| `render-flows` | `lib`, `actors`, `blasts`, `contract`, `events`, `finale`, `framing`, `live`, `m1-parts`, `memory`, `motion`, `no-webgl`, `perf`, `quality`, `readability`, `real-arenas`, `themes`, `truth`                                             |

Lo scopo di ciascun flusso è scritto nelle prime righe del file.

**Test** (Vitest, ambiente `node`, `tests/**/*.test.ts`):

| Area          | File                                                                                                                                                                | Strumenti di prova                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `tests/app`   | `attract`, `errors`, `focus`, `keyHints`, `lobby`, `match`, `round`, `settings`, `silentAudio`, `strings`, `timing`                                                 | Finti scritti nei test                                                                  |
| `tests/audio` | `manager`, `music`                                                                                                                                                  | `tests/audio/fakeAudio.ts`: Web Audio finto che rifiuta ciò che un browser rifiuterebbe |
| `tests/bot`   | `robustness`, `scenarios`, `smoke`, `tournament`                                                                                                                    | `tests/bot/harness.ts` gioca round interi; `tests/bot/diagnose.ts` analizza le morti    |
| `tests/input` | `devices`, `directions`, `environment`, `gamepad`, `keyboard`, `lifecycle`, `menu`, `padModels`                                                                     | `tests/input/harness.ts`: tasti, pad e orologio finti                                   |
| `tests/sim`   | `arenas`, `determinism`, `invariants`, `sanity`, `rules-*` (blasts, chains, charges, creation, damage, kick, movement, pickups, round-end, same-tick, sudden-death) | `tests/sim/helpers.ts`                                                                  |

Un solo blocco saltato: `describe.skipIf(!enabled)('bot tournament')` in `tests/bot/tournament.test.ts:108`, attivo con `VITE_BOT_TOURNAMENT=1 pnpm exec vitest run tests/bot/tournament.test.ts` lanciato in `apps/brm-game` (dura minuti). Nessun `.skip`, `.todo` od `.only` altrove.

## 13. Pacchetti condivisi

| Pacchetto                 | Export                                                | Usato da                                     | Dettaglio                                              |
| ------------------------- | ----------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------ |
| `@repo/eslint-config`     | `./base` (`config`), `./vite` (`viteConfig`)          | `apps/brm-game/eslint.config.mjs` (`./vite`) | §9.1; note d'uso in `packages/eslint-config/README.md` |
| `@repo/typescript-config` | `base.json`, `vite.json` (file JSON, senza `exports`) | `apps/brm-game/tsconfig.json` (`vite.json`)  | §8.1                                                   |

Entrambi sono sorgenti di configurazione: nessuna build, nessuno script, nessun test. `@repo/typescript-config` non dichiara dipendenze né `engines`; il suo `package.json` contiene `license: MIT` e `publishConfig.access: public`, senza effetto perché il pacchetto è privato. Non esiste ancora un pacchetto di codice condiviso: tutto il codice del gioco è in `apps/brm-game/src/`.

## 14. Script di pulizia

`scripts/clean.mjs` riporta il repository allo stato che precede `pnpm install`. Usa solo le API di Node.js, così funziona anche senza `node_modules`.

| Comando            | Opzioni                    | Rimuove                                                                                                        |
| ------------------ | -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `pnpm clean`       | —                          | `node_modules`, `.husky/_`, `.turbo`, `dist`, `*.tsbuildinfo`, `pnpm-lock.yaml`; poi esegue `pnpm store prune` |
| `pnpm clean:dry`   | `--dry-run` (o `-n`)       | Niente: elenca i percorsi                                                                                      |
| `pnpm clean:soft`  | `--keep-lock --keep-store` | Come `clean`, ma conserva `pnpm-lock.yaml` e lo store globale di pnpm                                          |
| —                  | `--deps`                   | Solo `node_modules` e `.husky/_`; non tocca lockfile e store                                                   |
| `pnpm clean:build` | `--build`                  | Solo `.turbo`, `dist`, `*.tsbuildinfo`; non tocca lockfile e store                                             |
| —                  | `-h`, `--help`             | Niente: stampa l'aiuto                                                                                         |

- Guardia: lo script si ferma senza cancellare nulla se il `package.json` della root (la cartella che contiene `scripts/`) non ha `name` `progetto-brm` o se manca `pnpm-workspace.yaml` (`scripts/clean.mjs:97`). Ogni percorso da rimuovere deve stare dentro la root.
- Un'opzione sconosciuta stampa l'aiuto ed esce con codice 1.
- Non attraversa `.git` né i collegamenti simbolici, quindi non segue le junction `@repo/*` verso `packages/`.
- `.shots`, gli screenshot di `scripts/shot.mjs`, non è mai toccata.
- `pnpm store prune` agisce sullo store globale di pnpm, condiviso con altri progetti della macchina. Se il prune esce con un codice diverso da 0 lo script lo ritenta una volta (su Windows lo shim `pnpm.cmd` esce con 1 anche quando il prune ha fatto il lavoro), poi riscarica la copia di pnpm fissata in `packageManager`, che il prune rimuove (`scripts/clean.mjs:166-211`). Un prune fallito produce un avviso, non un errore.
- Le rimozioni fallite, di solito per file aperti da un dev server o dall'editor, sono elencate ed escono con codice 1.

## 15. Strumenti per agenti AI ed editor

| Elemento                             | Contenuto                                                                                                                                                                                                                                                         |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`                          | Regole per gli agenti: fonte unica. In coda ha il blocco `turborepo-agent-rules`, gestito da `turbo`                                                                                                                                                              |
| `CLAUDE.md`                          | Importa `AGENTS.md` (`@AGENTS.md`)                                                                                                                                                                                                                                |
| `apps/brm-game/AGENTS.md`            | Istruzioni specifiche dell'app e rimando ad `AGENTS.md`; interamente manuale, nessun blocco gestito                                                                                                                                                               |
| `.agents/skills/`, `.claude/skills/` | Due skill, copiate senza modifiche: `turborepo` da `vercel/turborepo`; `frontend-design` da `anthropics/skills` (ultima modifica upstream: commit `41bbe19`, 2026-09-03), con la sua licenza Apache 2.0 in `LICENSE.txt`                                          |
| `skills-lock.json`                   | Sorgente, percorso di `SKILL.md` e hash di ogni skill. L'hash di `frontend-design` è quello che la CLI `skills` 1.5 calcola su un clone del repository: SHA-256 di percorso e contenuto di ogni file, con fine riga LF                                            |
| `.claude/settings.json`              | Variabile `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`; plugin `frontend-design@claude-plugins-official` attivo (PN-09)                                                                                                                                                 |
| `.vscode/settings.json`              | `js/ts.tsdk.path` = `node_modules\typescript\lib` (PN-06); colori di Peacock da `#ff5a3c`, il rosso della carica nella favicon; `folder-path-color`: A1 `apps/brm-game`, P1 `packages/eslint-config`, P2 `packages/typescript-config`; opzioni di Terminal Keeper |
| `.vscode/sessions.json`              | Sessioni di terminale di Terminal Keeper, in cinque gruppi: `default`, `root` (installazione, aggiornamenti, pnpm e turbo), `clean` (le quattro varianti di §14), `git` (utente e remote), `BRM-GAME` (dev, build, preview, test, check-types, lint, shot)        |
| `.gitignore`                         | Esclude `.mcp.json` e `.vercel`                                                                                                                                                                                                                                   |

## 16. Stato delle verifiche

Rilevato il 2026-12-14 su Windows 11, Node.js 24.16.0, pnpm 12.29.0, prima e dopo la migrazione a monorepo.

| Verifica                | Comando                                                                                                       | Esito                                                                                                                                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prima della migrazione  | type check, test, `vite build` del pacchetto `miccia-corta`                                                   | Type check verde. Test: 39 file superati più 1 saltato (40); 898 test superati più 8 saltati (906). Build: `index-*.js` 825,02 kB (gzip 228,07 kB), `index-*.css` 66,04 kB, 23 file in `dist`                                                                                                                                    |
| Installazione           | `pnpm install`, `pnpm peers check`                                                                            | Verde; nessun problema di peer                                                                                                                                                                                                                                                                                                   |
| Type check              | `pnpm check-types`                                                                                            | Verde, `tsc` 7.0.2, circa 1 s                                                                                                                                                                                                                                                                                                    |
| Test                    | `pnpm test`                                                                                                   | Stessi numeri di prima della migrazione                                                                                                                                                                                                                                                                                          |
| Lint                    | `pnpm lint`                                                                                                   | 0 errori, 4 avvisi (PN-01)                                                                                                                                                                                                                                                                                                       |
| Build                   | `pnpm build`                                                                                                  | Verde; la seconda esecuzione è tutta dalla cache di Turborepo («FULL TURBO»)                                                                                                                                                                                                                                                     |
| Equivalenza della build | Confronto di `dist` con l'originale                                                                           | Prima della formattazione: 23 file su 23 identici byte per byte. Dopo il passaggio di Prettier: 22 su 23; cambia solo `dist/index.html`, perché Prettier ha mandato a capo il tag `<meta name="description">`. Al commit `6287bca` la build è identica a quella precedente il commit (23 su 23) e i test danno gli stessi numeri |
| Dev server              | `pnpm dev:brm-game`                                                                                           | Vite pronto su http://localhost:3040; `/`, `/src/main.ts`, `/dev/app-sandbox.html`, `/dev/render-sandbox.html`, `/dev/input-sandbox.html` rispondono 200                                                                                                                                                                         |
| Anteprima               | `pnpm preview:brm-game`                                                                                       | Build dalla cache di Turborepo; pagina e asset rispondono 200 sulla porta 3040                                                                                                                                                                                                                                                   |
| Flussi nel browser      | `apps/brm-game/scripts/shot.mjs` con `dev/input-flows/smoke.mjs` e con `dev/app-flows/real.mjs` su `?debug=1` | Verdi. `real.mjs`: 7 screenshot (title, menu, lobby, countdown, playing, later, paused), 0 errori di console, 0 errori di pagina, 0 richieste fallite, GPU hardware                                                                                                                                                              |
| Pulizia                 | `pnpm clean:dry`                                                                                              | Elencati 8 percorsi: `.husky/_`, `.turbo`, `apps/brm-game/.turbo`, `apps/brm-game/dist`, `apps/brm-game/node_modules`, `node_modules`, `packages/eslint-config/node_modules`, `pnpm-lock.yaml`. `.shots` non compare; un'opzione sconosciuta esce con 1                                                                          |
| Formattazione           | `pnpm format:check`                                                                                           | Verde                                                                                                                                                                                                                                                                                                                            |
| Hook                    | Commit `6287bca`                                                                                              | Superati: lint-staged (tsc, Prettier, ESLint) e commitlint                                                                                                                                                                                                                                                                       |

Il torneo tra CPU (`tests/bot/tournament.test.ts`) non è stato eseguito: parte solo con `VITE_BOT_TOURNAMENT` (§12.11). Non esiste un'integrazione continua (PN-05).

## 17. Rilascio

Il repository non contiene la configurazione del rilascio: nessun `vercel.json`, nessuna cartella `.vercel`, nessun workflow in `.github/`, nessun remote git. Il remote previsto è annotato nella sessione «Git add origin» di `.vscode/sessions.json`.

Ciò che il codice permette di dire:

- `pnpm build` produce `apps/brm-game/dist/`, un sito statico: `index.html`, un JavaScript, un CSS e i file dei font;
- i percorsi sono relativi (`base: './'`), quindi il sito funziona da qualunque cartella di un host statico, senza server applicativo;
- il gioco non richiede variabili d'ambiente né servizi esterni;
- serve un browser con WebGL 2; senza, compare il pannello d'errore ([PRD di `brm-game`](./apps/brm-game/PRD.md) §4).

Mancano: la scelta dell'host, un remote, un'integrazione continua che esegua type check, test e build prima del rilascio.

## 18. Problemi noti e debito tecnico

Ogni voce è stata verificata sul codice o sull'output dei comandi alla data del documento. Gli ID non vengono riusati: quando un problema è risolto la voce si toglie e il suo numero resta libero.

### 18.1 Difetti visibili nel gioco

Nessuno noto alla data del documento.

### 18.2 Comandi e configurazione

| ID    | Problema                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Dove                                       |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| PN-02 | `.npmrc` contiene `auto-install-peers = true`, ma con pnpm 12 `pnpm config get auto-install-peers` restituisce `undefined`: molto probabilmente la riga è ignorata, perché le versioni recenti di pnpm leggono da `.npmrc` solo registry e autenticazione. Nessun effetto pratico: il valore predefinito di pnpm è già `true`. Correzione: togliere la riga, o spostarla in `pnpm-workspace.yaml` come `autoInstallPeers: true`                                                                             | `.npmrc:2`                                 |
| PN-04 | La build produce un solo chunk JavaScript di circa 825 kB (228 kB gzip) con three.js dentro; `build.chunkSizeWarningLimit: 1500` impedisce a Vite di segnalarlo                                                                                                                                                                                                                                                                                                                                             | `apps/brm-game/vite.config.ts:8`           |
| PN-05 | Nessuna integrazione continua: controllano in automatico solo gli hook git, e il `pre-commit` non esegue i test                                                                                                                                                                                                                                                                                                                                                                                             | `.husky/`; nessuna cartella `.github/`     |
| PN-06 | `js/ts.tsdk.path` punta a `node_modules\typescript\lib`, ma `node_modules/typescript` è `@typescript/typescript6`: il suo `lib/` contiene solo moduli che riesportano `@typescript/old` (`typescript@6.0.3`) e nessun `tsserver.js`. VS Code 1.150 (verificato nell'estensione `typescript-language-features`) cerca `tsserver.js` in quella cartella, non lo trova, considera non valida la versione del workspace e usa il TypeScript incluso, oggi 6.0.3: stessa versione, quindi per ora nessun effetto | `.vscode/settings.json:2`                  |
| PN-08 | I file nella cartella principale di `apps/brm-game` che non sono `.ts` non attivano alcun task al commit: i pattern `*/**/…` di `apps/brm-game/lint-staged.config.mjs` trovano solo file nelle sottocartelle, e la configurazione di root non si applica dentro l'app. `index.html`, `package.json`, `README.md`, `PRD.md`, `AGENTS.md`, `eslint.config.mjs`, `lint-staged.config.mjs` vanno formattati con `pnpm format`                                                                                   | `apps/brm-game/lint-staged.config.mjs:3-4` |
| PN-09 | `.claude/settings.json` attiva il plugin `frontend-design@claude-plugins-official`, che contiene la stessa skill `frontend-design` copiata nel progetto (`SKILL.md` identica al 2026-12-14). Su questa macchina il plugin è installato solo per un altro progetto e qui non si carica; dove lo si installa anche per questo progetto, Claude Code carica la skill due volte, `frontend-design` dalla copia e `frontend-design:frontend-design` dal plugin. Correzione: tenere una sola delle due fonti      | `.claude/settings.json:6`                  |

### 18.3 File e codice da ripulire

| ID    | Problema                                                                                                                                                                                         | Dove                                                                                                                    |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| PN-01 | `pnpm lint` dà 4 avvisi `@typescript-eslint/no-unused-vars` nei flussi di sviluppo: il parametro `log` non usato, `assert` importato e non usato, `GLYPH_TOP` e `TAG_TOP` dichiarate e non usate | `apps/brm-game/dev/app-flows/qa-settings.mjs:41`, `dev/app-flows/tour.mjs:9`, `dev/render-flows/framing.mjs:37` e `:38` |
| PN-03 | L'intestazione di `scripts/shot.mjs` porta come esempio `scripts/flows/my-flow.mjs`, ma i flussi stanno in `dev/*-flows/`                                                                        | `apps/brm-game/scripts/shot.mjs:7`                                                                                      |
| PN-07 | `T.common.on` («Attivo») e `T.common.off` («Spento») non sono usati da nessun file: la schermata delle impostazioni usa Sì/No                                                                    | `apps/brm-game/src/app/strings.ts:29-30`                                                                                |
