# TSD — Technical Specification Document

> **Documentazione di progetto** — [BRD](./BRD.md) (perché) · [MRD](./MRD.md) (per chi) · [PRD](./PRD.md) (cosa) · [SDD](./SDD.md) (come) · **TSD** (con quali specifiche) · [PRD di `brm-game`](./apps/brm-game/PRD.md) e [PRD di `brm-web`](./apps/brm-web/PRD.md) (dettaglio delle app). Le regole su quando aggiornare ciascun file sono in [`AGENTS.md`](./AGENTS.md).

| Campo                | Valore                                                                                                                                                                        |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Progetto             | `progetto-brm` — monorepo con le app `brm-game` («Miccia Corta») e `brm-web` (la landing page)                                                                                |
| Oggetto              | Versioni, configurazioni, comandi, specifiche di dettaglio, problemi noti                                                                                                     |
| Ultimo aggiornamento | 2026-12-15                                                                                                                                                                    |
| Stato                | Prima stesura, ricavata dal repository dopo la migrazione a monorepo del 2026-12-14; lo stesso giorno aggiunti l'app `brm-web` (§13) e il gioco online di `brm-game` (§12.12) |

## 1. Scopo

Questo documento raccoglie i dati tecnici puntuali del progetto: con quali strumenti è costruito, come sono configurati, quali comandi esistono, quali valori sono in uso, cosa non funziona.

Il perché delle scelte è nel [SDD](./SDD.md). Le regole operative per gli agenti AI (branch, type check e test, gestione delle dipendenze, aggiornamento dei documenti) sono in [`AGENTS.md`](./AGENTS.md) e qui sono solo richiamate. Le regole del gioco descritte a parole sono nel [PRD](./PRD.md) §4: qui ci sono i loro numeri (§12.6).

Salvo indicazione diversa, i percorsi sono relativi alla root del repository; nel §12 sono relativi a `apps/brm-game/`, nel §13 ad `apps/brm-web/`.

## 2. Stack e versioni

Le versioni dichiarate con un intervallo sono riportate come major.minor. La versione esatta installata è in `pnpm-lock.yaml` e si legge con `pnpm list -r --depth 0`.

| Tecnologia                                                                            | Versione               | Dove è dichiarata                                                    |
| ------------------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------- |
| Node.js                                                                               | `>=24.x`               | `engines` di ogni `package.json` tranne `@repo/typescript-config`    |
| pnpm                                                                                  | 12.29.0                | `packageManager`, root                                               |
| Turborepo                                                                             | 2.11                   | root                                                                 |
| Vite (bundler Rolldown)                                                               | 8.4                    | catalog; `apps/brm-game` e `apps/brm-web`                            |
| Vitest                                                                                | 5.1                    | catalog; `apps/brm-game` e `apps/brm-web`                            |
| three.js, `@types/three`                                                              | 0.187, 0.187           | `apps/brm-game`                                                      |
| TypeScript, compilatore `tsc`                                                         | 7.0                    | catalog, voce `@typescript/native`; `apps/brm-game` e `apps/brm-web` |
| TypeScript, API JavaScript                                                            | 6.0                    | catalog, voce `typescript`; root e `packages/eslint-config`          |
| ESLint                                                                                | 10.16                  | catalog; `apps/brm-game`, `apps/brm-web` e `packages/eslint-config`  |
| typescript-eslint, `@eslint/js`                                                       | 8.75, 10.0             | `packages/eslint-config`                                             |
| `eslint-config-prettier`, `eslint-plugin-only-warn`, `eslint-plugin-turbo`, `globals` | 10.2, 1.2, 2.11, 17.15 | `packages/eslint-config`                                             |
| Prettier                                                                              | 3.10                   | root                                                                 |
| Husky, lint-staged, commitlint, validate-branch-name                                  | 9.1, 17.7, 21.3, 1.3   | root                                                                 |
| `@fontsource/fredoka`, `@fontsource/titan-one`                                        | 5.3, 5.3               | catalog; `apps/brm-game` e `apps/brm-web`                            |
| playwright-core                                                                       | 1.66                   | `apps/brm-game`                                                      |
| `ws`, `@types/ws`, `@types/node`                                                      | 8.23, 8.18, 24.19      | `apps/brm-game`                                                      |

Web Audio, WebGL 2, la Gamepad API, il WebSocket del gioco online e, per le sue voci, `getUserMedia` e AudioWorklet sono API del browser: nessuna dipendenza. Anche la codifica delle voci (μ-law) è scritta nel codice (§12.12). `ws` serve solo al relay, che gira in Node (§12.12). La landing page `brm-web` non usa three.js, Web Audio né un framework di interfaccia: oltre ai font ha solo dipendenze di sviluppo, e usa API del browser come Canvas 2D, Web Animations, `IntersectionObserver` e `ResizeObserver` (§13.5).

## 3. Ambiente e avvio

Requisiti: Node.js 24 o successivo e pnpm 12.29.0. pnpm scarica da solo la versione fissata in `packageManager`. Per `apps/brm-game/scripts/shot.mjs`, i flussi in `apps/brm-game/dev/` e gli screenshot della landing page (`pnpm --filter brm-web screens`) serve anche Chrome o Edge installato (§12.11, §13.8).

```bash
pnpm install              # dipendenze e hook git
pnpm dev                  # le due app insieme: gioco sulla 3040, landing page sulla 3041
pnpm dev:brm-game         # http://localhost:3040
pnpm dev:brm-web          # http://localhost:3041
pnpm build                # type check e build di produzione (apps/brm-game/dist, apps/brm-web/dist)
pnpm preview:brm-game     # build, poi vite preview su http://localhost:3040
pnpm preview:brm-web      # build, poi vite preview su http://localhost:3041
pnpm serve:brm-game       # build, poi gioco e relay online da Node su http://localhost:3040
pnpm check-types          # type check di tutti i workspace
pnpm test                 # test Vitest
pnpm lint                 # lint di tutti i workspace
pnpm format               # Prettier su tutto il repository
```

`dev` e `preview` usano la porta 3040 nel gioco e la 3041 nella landing page, sempre con `--strictPort`: se la porta è occupata Vite esce con errore invece di sceglierne un'altra. Nel gioco il relay delle partite online è sulla stessa porta; per giocare da altri computer della rete locale si aggiunge `--host` (`pnpm --filter brm-game dev --host`). `serve:brm-game` usa la 3040 o la porta di `PORT` (§11). I pulsanti «Gioca nel browser» della landing page puntano a `VITE_GAME_URL`: in `dev` il dev server del gioco, `http://localhost:3040/`; nella build, e quindi in `preview`, il gioco pubblicato, `https://brm-game.vercel.app/` (§11). Dopo un `pnpm clean` completo serve `pnpm install`. Le app non generano file di tipi: il type check non dipende da una build precedente.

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
| `lint-staged.config.js`                                              | Task di pre-commit per i file fuori da `apps/brm-game` e `apps/brm-web` (§10.2)                                     |
| `.husky/`                                                            | Hook `pre-commit`, `commit-msg`, `pre-push`; `install.mjs`                                                          |
| `scripts/clean.mjs`                                                  | Script di pulizia (§15)                                                                                             |
| `render.yaml`                                                        | Blueprint di Render: il relay del gioco online come servizio web Docker (§18)                                       |
| `AGENTS.md`, `CLAUDE.md`, `skills-lock.json`, `.agents/`, `.claude/` | Regole e strumenti per agenti AI (§16)                                                                              |
| `.vscode/settings.json`, `.vscode/sessions.json`                     | Impostazioni dell'editor e sessioni di terminale (§16)                                                              |

Non esistono `eslint.config.js` di root né file `.env` alla root.

## 5. Workspace e script

| Workspace                 | Percorso                     | Versione | Tipo                                             | Script                                                                                  |
| ------------------------- | ---------------------------- | -------- | ------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `brm-game`                | `apps/brm-game`              | 0.1.0    | App Vite, con un server Node per il gioco online | `dev`, `build`, `preview`, `serve`, `lint`, `check-types`, `test`, `test:watch`, `shot` |
| `brm-web`                 | `apps/brm-web`               | 0.1.0    | App Vite, client-only, pagina statica            | `dev`, `build`, `preview`, `lint`, `check-types`, `test`, `test:watch`, `screens`       |
| `@repo/eslint-config`     | `packages/eslint-config`     | 0.0.1    | Configurazione                                   | —                                                                                       |
| `@repo/typescript-config` | `packages/typescript-config` | 0.0.1    | Configurazione                                   | —                                                                                       |

Tutti i workspace sono privati. I pacchetti interni si dichiarano con `"workspace:*"`.

Script di `apps/brm-game/package.json`:

| Script        | Comando                                 |
| ------------- | --------------------------------------- |
| `dev`         | `vite --port 3040 --strictPort`         |
| `build`       | `tsc --noEmit && vite build`            |
| `preview`     | `vite preview --port 3040 --strictPort` |
| `serve`       | `node server/start.mjs` (§12.12)        |
| `lint`        | `eslint`                                |
| `check-types` | `tsc --noEmit`                          |
| `test`        | `vitest run`                            |
| `test:watch`  | `vitest`                                |
| `shot`        | `node scripts/shot.mjs` (§12.11)        |

Script di `apps/brm-web/package.json`:

| Script        | Comando                                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `dev`         | `vite --port 3041 --strictPort`                                                                                        |
| `build`       | `tsc --noEmit && vite build`                                                                                           |
| `preview`     | `vite preview --port 3041 --strictPort`                                                                                |
| `lint`        | `eslint`                                                                                                               |
| `check-types` | `tsc --noEmit`                                                                                                         |
| `test`        | `vitest run`                                                                                                           |
| `test:watch`  | `vitest`                                                                                                               |
| `screens`     | `pnpm --filter brm-game shot --url "dev/render-sandbox.html?paused=1" --script ../brm-web/scripts/screens.mjs` (§13.8) |

Script di root:

| Comando                 | Esegue                                | Note                                                           |
| ----------------------- | ------------------------------------- | -------------------------------------------------------------- |
| `pnpm dev`              | `turbo dev`                           | Tutte le app: `brm-game` sulla 3040 e `brm-web` sulla 3041     |
| `pnpm dev:brm-game`     | `turbo run dev --filter=brm-game`     | Porta 3040                                                     |
| `pnpm dev:brm-web`      | `turbo run dev --filter=brm-web`      | Porta 3041                                                     |
| `pnpm build`            | `turbo run build`                     | Tutte le app                                                   |
| `pnpm build:brm-game`   | `turbo run build --filter=brm-game`   |                                                                |
| `pnpm build:brm-web`    | `turbo run build --filter=brm-web`    |                                                                |
| `pnpm preview:brm-game` | `turbo run preview --filter=brm-game` | Esegue prima `build` (§6)                                      |
| `pnpm preview:brm-web`  | `turbo run preview --filter=brm-web`  | Esegue prima `build` (§6)                                      |
| `pnpm serve:brm-game`   | `turbo run serve --filter=brm-game`   | Esegue prima `build` (§6); gioco e relay su una porta (§12.12) |
| `pnpm graph`            | `turbo run build --graph`             | Grafo dei task                                                 |
| `pnpm test`             | `turbo run test`                      |                                                                |
| `pnpm lint`             | `turbo lint`                          |                                                                |
| `pnpm check-types`      | `turbo run check-types`               |                                                                |
| `pnpm format`           | `prettier --write .`                  | Tutto il repository, salvo `.prettierignore`                   |
| `pnpm format:check`     | `prettier --check .`                  | Solo controllo                                                 |
| `pnpm clean` e varianti | `node scripts/clean.mjs`              | §15                                                            |
| `pnpm prepare`          | `node .husky/install.mjs`             | Lanciato da `pnpm install`                                     |
| `pnpm commitlint`       | `commitlint --edit`                   | Usato dall'hook `commit-msg`                                   |
| `pnpm message`          | `echo 'I love JavaScript'`            | Usato dall'hook `pre-commit`                                   |

Ogni script di root che chiama `turbo` ha il suo task in `turbo.json`; `pnpm build`, `pnpm test`, `pnpm lint` e `pnpm check-types` coprono entrambe le app. `test:watch`, `shot` e `screens` non hanno uno script di root: si lanciano con `pnpm --filter <app> <script>`.

## 6. Turborepo

`turbo.json` usa lo schema della versione 2.11.14. La cache remota non è configurata.

- `globalDependencies`: `**/.env.*local`, `.env`
- `globalEnv`, `globalPassThroughEnv`: vuoti

| Task          | Dipende da     | Output in cache | Cache           | Variabili                                         | File d'ambiente tra gli input                                      |
| ------------- | -------------- | --------------- | --------------- | ------------------------------------------------- | ------------------------------------------------------------------ |
| `build`       | `^build`       | `dist/**`       | Sì              | `VERCEL_ENV`                                      | `.env.production.local`, `.env.local`, `.env.production`, `.env`   |
| `dev`         | —              | —               | No, persistente | `VERCEL_ENV`                                      | `.env.development.local`, `.env.local`, `.env.development`, `.env` |
| `preview`     | `build`        | —               | No, persistente | —                                                 | —                                                                  |
| `serve`       | `build`        | —               | No, persistente | `PORT`, `HOST`, `RELAY_ONLY`, in `passThroughEnv` | —                                                                  |
| `test`        | —              | —               | Sì              | `VERCEL_ENV`                                      | `.env.test.local`, `.env.test`, `.env`                             |
| `lint`        | `^lint`        | —               | Sì              | —                                                 | —                                                                  |
| `check-types` | `^check-types` | —               | Sì              | —                                                 | —                                                                  |

I task `build`, `dev` e `test` aggiungono i file d'ambiente agli input predefiniti (`$TURBO_DEFAULT$`). Nel repository c'è uno solo di quei file, `apps/brm-web/.env.production` (§11), che entra negli input di `build` di `brm-web`; le altre voci oggi non hanno effetto.

L'aggiunta di `brm-web` non ha cambiato `turbo.json`: i task sono gli stessi per le due app. `VITE_GAME_URL` (§11) non è dichiarata in `env`, ma entra comunque nella chiave di cache dei task di `brm-web` per la Framework Inference di Turborepo, che per un pacchetto che usa Vite include le variabili `VITE_*` (doc in `node_modules/turbo/docs/crafting-your-repository/using-environment-variables.mdx`, «Framework Inference»). Anche un `apps/brm-web/.env.production` cambia la chiave di cache di `build`, perché è tra i suoi input. Il task `serve` l'ha aggiunto il gioco online e lo ha solo `brm-game`: le sue tre variabili sono in `passThroughEnv`, quindi arrivano al server senza entrare nella chiave di cache (il task non va comunque in cache). `VITE_NET_URL` (§11) entra nella chiave di cache dei task di `brm-game` come `VITE_GAME_URL` in quelli di `brm-web`, per la Framework Inference. `turbo` gestisce in coda ad `AGENTS.md` il blocco `turborepo-agent-rules`; `agentGuidance` non è impostato in `turbo.json`.

## 7. Dipendenze

Le regole complete sono in [`AGENTS.md`](./AGENTS.md), sezione «Dipendenze esterne condivise (catalog pnpm)». In sintesi:

- ogni dipendenza esterna dichiarata in almeno due workspace (root compresa) ha la versione nel `catalog:` di `pnpm-workspace.yaml` e si dichiara con `"catalog:"`; oggi le voci sono `@fontsource/fredoka`, `@fontsource/titan-one`, `@typescript/native`, `eslint`, `typescript`, `vite`, `vitest`. I due font, Vite e Vitest sono entrati nel catalog il 2026-12-14, quando li ha dichiarati anche `brm-web`; `pnpm why -r vite` mostra una sola versione (8.4.2);
- `catalogMode: strict`: `pnpm add` con una versione fuori dal range del catalog fallisce con `ERR_PNPM_CATALOG_VERSION_MISMATCH`;
- le dipendenze di un solo workspace (`turbo` e gli altri strumenti di root; `three`, `@types/three`, `playwright-core`, `ws`, `@types/ws`, `@types/node` in `brm-game`; …) hanno la versione nel loro `package.json`;
- `@types/node` segue la major di Node.js di `engines` (24);
- `@typescript/native` la dichiarano le due app, mai la root (§8.4);
- `@types/three` segue la minor di `three`;
- le dipendenze non sono hoistate a root: i tipi di three.js stanno in `apps/brm-game/node_modules/`, quelli di Vite e Vitest nel `node_modules/` di ciascuna app.

## 8. TypeScript

### 8.1 Preset di `@repo/typescript-config`

| Preset      | Estende     | Opzioni                                                                                                                                                                                                                                                                                                                                              |
| ----------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `base.json` | —           | `target` ES2024, `module` ESNext, `moduleResolution` Bundler, `strict`, `isolatedModules`, `skipLibCheck`, `esModuleInterop`, `forceConsistentCasingInFileNames`, `declaration` e `declarationMap` true, `composite` false, `inlineSources` false, `noUnusedLocals` e `noUnusedParameters` false, `preserveWatchOutput`; `exclude: ["node_modules"]` |
| `vite.json` | `base.json` | `target` ES2022, `lib` ES2023 + DOM + DOM.Iterable, `types: ["vite/client"]`, `verbatimModuleSyntax`, `noEmit`, `declaration` e `declarationMap` false                                                                                                                                                                                               |

### 8.2 `tsconfig.json` dei workspace

Hanno un `tsconfig.json` le due app, `apps/brm-game` e `apps/brm-web`. Entrambi estendono `@repo/typescript-config/vite.json` e aggiungono `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noImplicitOverride`. Cambiano `include` e, in `brm-game`, `types`: `brm-game` include `src`, `server`, `tests`, `dev`, `vite.config.ts` e aggiunge ai tipi `node`, per il server del gioco online e la configurazione di Vite; `brm-web` include `src`, `tests`, `vite.config.ts` e non ha una cartella `dev/`. `apps/brm-web/scripts/screens.mjs` è JavaScript e resta fuori dal type check.

Opzioni effettive, da `pnpm exec tsc --showConfig` in `apps/brm-game`, identiche in `apps/brm-web` salvo `types`: `target` es2022, `lib` es2023/dom/dom.iterable, `module` esnext, `moduleResolution` bundler, `types` vite/client e node (in `brm-web` solo vite/client), `strict`, `isolatedModules`, `verbatimModuleSyntax`, `skipLibCheck`, `esModuleInterop`, `forceConsistentCasingInFileNames`, `noEmit`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noImplicitOverride`, `preserveConstEnums`; `composite`, `declaration`, `declarationMap`, `inlineSources` false.

Rispetto al `tsconfig.json` del gioco prima della migrazione le opzioni sono le stesse, più alcune ereditate dai preset che non cambiano il risultato: `forceConsistentCasingInFileNames` ed `esModuleInterop`, che il codice già rispettava, e `composite`, `declaration`, `declarationMap`, `inlineSources` a false.

### 8.3 Alias e importazioni

Nessun alias: `paths` non è definito. Il codice importa con percorsi relativi. I pacchetti interni sono usati solo come configurazione: `@repo/typescript-config/vite.json` in `tsconfig.json`, `@repo/eslint-config/vite` in `eslint.config.mjs`.

### 8.4 TypeScript 7 e 6 affiancati

| Dipendenza           | Risolve a                                               | Fornisce                         | Chi la dichiara                 |
| -------------------- | ------------------------------------------------------- | -------------------------------- | ------------------------------- |
| `@typescript/native` | `npm:typescript@^7.0.2` (installata 7.0.2)              | Il comando `tsc`, TypeScript 7   | `apps/brm-game`, `apps/brm-web` |
| `typescript`         | `npm:@typescript/typescript6@^6.0.2` (installata 6.0.2) | L'API JavaScript di TypeScript 6 | root, `packages/eslint-config`  |

- `@typescript/typescript6` è un involucro: il suo `lib/` contiene solo moduli che riesportano `@typescript/old`, cioè `typescript@6.0.3`.
- `pnpm check-types` e lo script `build` eseguono `tsc --noEmit` con TypeScript 7.
- typescript-eslint, in `packages/eslint-config`, usa l'API di TypeScript 6.
- `@typescript/native` la dichiarano le app, che eseguono `tsc`, e mai la root: a root pnpm la userebbe per la peer facoltativa `@typescript/native` di typescript-eslint 8.75, che chiede TypeScript 7.1 o successivo, e segnalerebbe una peer non soddisfatta. È nel catalog perché la dichiarano due workspace, `brm-game` e `brm-web`.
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
| `brm-web`                                        | `apps/brm-web/eslint.config.mjs`: `@repo/eslint-config/vite`, senza regole cambiate (`scripts/screens.mjs` non legge variabili d'ambiente); esclusi `dist/**`, `.shots/**`, `coverage/**`                                                  |
| `@repo/eslint-config`, `@repo/typescript-config` | Nessuna: non hanno script `lint`                                                                                                                                                                                                           |
| root                                             | Nessun `eslint.config.js` e nessun `eslint` installato                                                                                                                                                                                     |

Esito attuale: 0 errori; 4 avvisi in `brm-game` (PN-01), nessuno in `brm-web`.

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

lint-staged applica a ogni file in stage la configurazione più vicina, e non fonde le configurazioni tra loro. Nel repository ce ne sono tre: quella di root e quelle delle due app, identiche.

| File in stage                                                                               | Configurazione usata              | Task                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dentro `apps/brm-game/` o `apps/brm-web/`                                                   | `lint-staged.config.mjs` dell'app | `.ts` e `.tsx` ovunque (`**/*.ts?(x)`): `pnpm tsc -p tsconfig.json --noEmit`, una volta per commit. `.js`, `.mjs`, `.jsx`, `.ts`, `.tsx` nelle sottocartelle (`*/**/…`): `prettier --write`, `eslint --fix`, `eslint`. `.json`, `.css`, `.md`, `.yaml`, `.html` nelle sottocartelle: `prettier --write` |
| Tutti gli altri: root, `packages/eslint-config/`, `packages/typescript-config/`, `scripts/` | `lint-staged.config.js` di root   | `.js`, `.mjs`, `.cjs`, `.ts` e `.json`: `prettier --write`. Nessun ESLint: a root non è installato                                                                                                                                                                                                      |

Conseguenze pratiche:

- un commit che tocca un `.ts` di un'app esegue il type check dell'intera app, oltre a Prettier ed ESLint sui file toccati nelle sottocartelle;
- i pattern che iniziano con `*/**` non trovano i file nella cartella principale di un'app: in `apps/brm-game` `index.html`, `package.json`, `tsconfig.json`, `README.md`, `PRD.md`, `AGENTS.md`, `eslint.config.mjs`, `lint-staged.config.mjs`, in `apps/brm-web` `index.html`, `package.json`, `tsconfig.json`, `PRD.md`, `AGENTS.md`, `eslint.config.mjs`, `lint-staged.config.mjs` non attivano task (PN-08); lì solo i `.ts` (per esempio `vite.config.ts`) attivano il type check, senza Prettier né ESLint;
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

| Variabile                                                                                 | Origine                                                    | Uso                                                                                                                                                       |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VERCEL_ENV`                                                                              | Ambiente di Vercel                                         | Entra nella chiave di cache dei task `build`, `dev`, `test`; letta da `.husky/install.mjs`                                                                |
| `CI`                                                                                      | Ambiente di integrazione continua                          | Letta da `.husky/install.mjs`                                                                                                                             |
| `npm_execpath`                                                                            | Impostata da pnpm                                          | Letta da `scripts/clean.mjs` per richiamare pnpm                                                                                                          |
| `VITE_GAME_URL`                                                                           | Ambiente o file `.env*` di `apps/brm-web`                  | Indirizzo del gioco aperto dai pulsanti «Gioca nel browser» della landing page, letto da `apps/brm-web/vite.config.ts` (sotto e §13.7)                    |
| `VITE_BOT_TOURNAMENT`                                                                     | Impostata a mano                                           | Letta da `apps/brm-game/tests/bot/tournament.test.ts` tramite `import.meta.env`: se presente esegue il torneo tra CPU, altrimenti il test è saltato (§17) |
| `VITE_BOT_ROUNDS`, `VITE_BOT_ROWS`, `VITE_BOT_DIAGNOSE`, `VITE_BOT_DUMP`, `VITE_BOT_TUNE` | Impostate a mano                                           | Opzioni del torneo tra CPU, lette dallo stesso file (`apps/brm-game/tests/bot/tournament.test.ts:7-11`, `:20-33`)                                         |
| `VITE_NET_URL`                                                                            | Ambiente o file `.env*` di `apps/brm-game`                 | Indirizzo del relay delle partite online, letto alla build tramite `import.meta.env` (`apps/brm-game/src/app/index.ts`, sotto)                            |
| `PORT`, `HOST`, `RELAY_ONLY`                                                              | Ambiente del task `serve` o dell'immagine Docker del relay | Porta, indirizzo e modalità «solo relay» del server del gioco, lette da `apps/brm-game/server/main.ts` (sotto)                                            |
| `ARENA`                                                                                   | Impostata a mano                                           | `apps/brm-game/dev/app-flows/real-match.mjs`                                                                                                              |
| `ARENAS`                                                                                  | Impostata a mano                                           | `apps/brm-game/dev/render-flows/real-arenas.mjs`                                                                                                          |
| `PERF_SIZES`, `PERF_QUALITY`, `PERF_ARENA`, `PERF_REPEATS`                                | Impostate a mano                                           | `apps/brm-game/dev/render-flows/perf.mjs`                                                                                                                 |

Il gioco (`apps/brm-game/src/`) legge solo `VITE_NET_URL`. Le variabili dei flussi in `apps/brm-game/dev/` valgono solo quando li si lancia a mano con `apps/brm-game/scripts/shot.mjs` e non sono dichiarate in `turbo.json` (§9.1).

**`VITE_GAME_URL`** (`brm-web`):

- la legge solo `vite.config.ts`, nel plugin `gameUrl()`, da `config.env`: variabile d'ambiente o file `.env*` dell'app. Il JavaScript della pagina non la legge: il valore è scritto in `index.html` al posto di `%GAME_URL%`, nel dev server e nella build, così i collegamenti funzionano anche senza JavaScript;
- vuota o assente vale `http://localhost:3040/`, il dev server del gioco: è il caso del dev server, perché nessun file letto in modalità `development` la imposta;
- nella build di produzione (`vite build`, anche quella di Vercel) vale `https://brm-game.vercel.app/`, da `apps/brm-web/.env.production`; una `VITE_GAME_URL` nell'ambiente ha la precedenza sul file;
- deve essere un URL assoluto (`new URL()`), altrimenti dev server e build si fermano con un errore; il valore è normalizzato e `&` e `"` sono sostituiti dalle loro entità prima di finire negli `href` (dettaglio al §13.7);
- `apps/brm-web/.env.example` la imposta al valore predefinito e rimanda, in italiano, a `.env.production`. Sono gli unici file d'ambiente del repository, e gli unici `.env*` dell'app che git non esclude;
- non è dichiarata in `turbo.json`, ma entra lo stesso nella chiave di cache dei task di `brm-web` (§6).

**Gioco online** (`brm-game`):

- `VITE_NET_URL`: assente o vuota, il gioco cerca il relay accanto alla pagina, `ws://` o `wss://` sullo stesso host, al percorso `net` (`relayUrl` in `src/net/protocol.ts`); con un valore, relativo alla pagina o assoluto (`wss://…`), usa quello. Serve quando il gioco è su un hosting statico e il relay altrove, come in produzione: nel progetto Vercel del gioco vale `wss://<servizio>.onrender.com/net` (§18). È letta alla build: cambiarla richiede una nuova build. Il tipo è dichiarato in `src/env.d.ts`;
- `PORT`: porta del server del gioco, 3040 se assente; `0` sceglie una porta libera; un valore non intero o fuori da 0–65535 ferma il server con un messaggio;
- `HOST`: indirizzo su cui il server ascolta; assente, tutti gli indirizzi del computer, e il server stampa anche gli indirizzi della rete locale;
- `RELAY_ONLY=1`: il server non serve `dist/` ma solo il relay; le altre richieste ricevono 404;
- le ultime tre non le legge il gioco nel browser, e non contano per `dev` e `preview`, che usano la porta di Vite;
- l'immagine Docker del relay (`apps/brm-game/Dockerfile`, §18) fissa `RELAY_ONLY=1`, `HOST=0.0.0.0` e `PORT=10000`, la porta che Render si aspetta, più `NODE_ENV=production`, che il server non legge.

Sono esclusi da git `.env`, `.env.local` e i file `.env.*.local`, `*.local`; dentro ogni app tutti i file `.env*` tranne `.env.example` e, solo in `brm-web`, `.env.production`. Nel repository non esiste alcun file `.env`: ci sono solo `apps/brm-web/.env.example` e `apps/brm-web/.env.production`.

## 12. Specifiche dell'app `brm-game`

I percorsi di questa sezione sono relativi a `apps/brm-game/`. Colori, ruoli tipografici, schermate e testi sono nel [PRD di `brm-game`](./apps/brm-game/PRD.md); i perché delle scelte nel [SDD](./SDD.md) §4.

### 12.1 Pagine e parametri dell'indirizzo

| Pagina                     | Dove                                     | Parametri                                                                                                                                                                                                                                                                        |
| -------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                        | `index.html`, unico ingresso della build | `?debug=1` espone `window.__mc` (§12.11), letto in `src/app/index.ts:100`. `?stanza=CODICE`, il link d'invito: il gioco toglie il parametro dall'indirizzo e, lasciato il titolo, entra in quella stanza (`takeInvite` in `src/app/app.ts`). Il codice non legge altri parametri |
| `/dev/app-sandbox.html`    | `dev/app-sandbox.ts`                     | `fail=renderer`, `fail=audio` o `fail=voice`: la factory di quel modulo lancia, per provare la degradazione (`dev/app-flows/failures.mjs`, `dev/app-flows/voice.mjs`). Le voci sono quelle vere (`createVoiceChat`)                                                              |
| `/dev/render-sandbox.html` | `dev/render-sandbox.ts`                  | `arena`, `theme`, `size`, `seed` (7), `players` (4), `slots`, `quality` (medium), `camera`, `round` (120 s), `insets`, `shake=0`, `paused=1`, `driver=0`, `hud=1`, `nowebgl=1` (`dev/render-sandbox.ts:7-21`)                                                                    |
| `/dev/input-sandbox.html`  | `dev/input-sandbox.html`                 | —                                                                                                                                                                                                                                                                                |

Le tre pagine in `dev/` le serve solo il dev server (`pnpm dev:brm-game`, porta 3040); la build parte da `index.html`.

### 12.2 Metadati della pagina

Da `index.html:2-28`:

| Elemento                    | Valore                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------- |
| `lang`                      | `it`                                                                                          |
| `<title>`                   | Miccia Corta                                                                                  |
| `<meta name="description">` | «Miccia Corta: battaglia pirotecnica in 3D per 2-4 giocatori, sullo stesso schermo o online.» |
| `theme-color`               | `#141b3a`                                                                                     |
| Favicon                     | SVG inline: una carica rossa con fasce crema e miccia, più una stella gialla, su `#141b3a`    |
| Sfondo                      | `#141b3a` inline, prima che carichi il CSS                                                    |
| Radice                      | `<div id="app">`; script `/src/main.ts`                                                       |

### 12.3 Font

| Pacchetto               | Pesi importati     | Variabile CSS    | Pila completa                                        |
| ----------------------- | ------------------ | ---------------- | ---------------------------------------------------- |
| `@fontsource/fredoka`   | 400, 500, 600, 700 | `--font-body`    | `'Fredoka', 'Trebuchet MS', 'Segoe UI', sans-serif`  |
| `@fontsource/titan-one` | 400                | `--font-display` | `'Titan One', 'Fredoka', 'Trebuchet MS', sans-serif` |

- Gli import sono in `src/main.ts:1-5`; le variabili in `src/app/styles/base.css:23-24`. I file dei font arrivano dai pacchetti `@fontsource` e finiscono in `dist/` con la build: sono gli unici asset esterni.
- Pesi in uso: testo 500 (`base.css:52`), titoli display 400 (`:129`, `:151`), pulsanti e righe 600 (`:273`, `:350`), keycap 600 (`:188`), valori e tag 700 (`:387`, `:203`). Il dettaglio dei messaggi di errore usa un font monospace (`screens.css:1046`).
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
| Proprietà impostate a runtime | `--seat`, `--seat-dark`, `--seat-light` dal colore del posto; `--token` dal colore del potenziamento        | `src/app/ui/widgets.ts:9-11`, `src/app/ui/hud.ts:63`, `src/app/ui/howtoScreen.ts:89` |
| Spaziature                    | Nessun token: valori diretti in rem                                                                         | —                                                                                    |
| z-index                       | Nessuno nei CSS; solo l'avviso di perdita del contesto GPU ha `zIndex: '1'` inline                          | `src/render/renderer.ts:73`                                                          |

Convenzione dei nomi delle classi:

- prefisso `mc-`; elementi con `__` (`.mc-sheet__foot`), modificatori con `--` (`.mc-button--primary`);
- stati con `is-`: `is-focused`, `is-disabled`, `is-off`, `is-on`, `is-joining`, `is-cpu`, `is-free`, `is-ready`, `is-won`, `is-bumping`, `is-out`, `is-urgent`, `is-popping`, `is-go`, `is-showing`, `is-draw`, `is-winner`, `is-new`, `is-over-match`, `is-awaiting` (posto che aspetta il controller, senza stili: le frecce dei comandi di un posto, `.mc-seat__controls`, prendono `is-focused` come le righe); per il gioco online `is-remote` (posto di un altro computer), `is-readonly` (opzione che si può solo leggere), `is-error` (messaggio di errore), `is-busy` (collegamento in corso) e `is-host` (stanza vista da chi l'ha creata), questi ultimi due senza stili; per le voci `is-speaking` (posto o scheda dell'HUD di chi si sente: il bollino `.mc-voice` diventa brace e le sue barre ballano), e sul pulsante del microfono `.mc-room__mic` `is-on`, `is-starting`, `is-live` (il microfono acceso sta mandando la voce) e `is-unavailable` (microfono inutilizzabile);
- varianti del timer tramite `data-kind` (`clock`, `finale`, `unlimited`) (`match.css:221-236`);
- il reset dei pulsanti usa `:where()`, a specificità zero (`base.css:79-89`).

Keyframe:

| File        | Keyframe                                                                                                                          | Righe   |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `base.css`  | `mc-fade-in`, `mc-rise-in`, `mc-pop`, `mc-ring`, `mc-breathe`, `mc-spark`, `mc-sway`, `mc-bump`, `mc-voice` (le barre della voce) | 646-706 |
| `match.css` | `mc-urgent`, `mc-count`, `mc-go`, `mc-banner`, `mc-ribbon`, `mc-star`                                                             | 664-745 |

Media query:

- `@media (prefers-reduced-motion: reduce)`: animazioni e transizioni a 0,01 ms e una sola iterazione dentro `.mc-root` (`base.css:708-716`);
- `@media (max-width: 799.98px)`: le card dell'HUD vanno a capo (`match.css:24-28`).

### 12.5 Inventario dei moduli

Il codice del gioco è in `src/`, quello del server Node del gioco online in `server/`. Ingresso: `src/main.ts` importa i font e chiama `startApp(root, { createRenderer, createInputManager, createAudioManager, createVoiceChat, createBot })`; senza `#app` lancia un errore (`src/main.ts:15-18`). I contratti tra i moduli sono in `src/contracts.ts` (descrizione nel [SDD](./SDD.md) §4.3).

| Cartella             | Moduli                                                                                                                                                                                                                                                                                                                            | Scopo                                                                                                                                                                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/`               | `main.ts`, `config.ts`, `contracts.ts`, `env.d.ts`                                                                                                                                                                                                                                                                                | Avvio; costanti delle regole (§12.6); tipi e costanti condivisi (posti, dispositivi, schermate, API di debug); tipo di `VITE_NET_URL` (§11)                                                                                           |
| `src/sim/`           | `types.ts`, `game.ts`, `arenas.ts`, `rng.ts`, `bot.ts`, `bot-forecast.ts`, `bot-search.ts`                                                                                                                                                                                                                                        | Simulazione deterministica: tipi e regole, `stepGame`, arene, generatore mulberry32, avversari CPU (previsione delle esplosioni, ricerca di percorsi nel tempo)                                                                       |
| `src/app/`           | `index.ts`, `app.ts`, `matchFlow.ts`, `match.ts`, `round.ts`, `attract.ts`, `lobby.ts`, `room.ts`, `settings.ts`, `timing.ts`, `strings.ts`, `errors.ts`, `focus.ts`, `silentAudio.ts`, `silentVoice.ts`                                                                                                                          | Shell: avvio e pannello d'errore, schermate, flusso di partita e round (locale e online), partita dimostrativa dietro i menu, sala d'attesa, stanza online, impostazioni, tempi, testi, registro errori, focus, audio muto di riserva |
| `src/app/ui/`        | `dom.ts`, `widgets.ts`, `focusGroup.ts`, `icons.ts`, `keyHints.ts`, `titleScreen.ts`, `menuScreen.ts`, `lobbyScreen.ts`, `seatCards.ts`, `onlineScreen.ts`, `roomScreen.ts`, `miniMap.ts`, `howtoScreen.ts`, `settingsScreen.ts`, `hud.ts`, `stageOverlay.ts`, `pauseOverlay.ts`, `resultPanels.ts`, `toasts.ts`, `errorPanel.ts` | Componenti DOM delle schermate; `seatCards.ts` disegna i posti per sala d'attesa e stanza                                                                                                                                             |
| `src/net/`           | `protocol.ts`, `session.ts`, `voice.ts`                                                                                                                                                                                                                                                                                           | Gioco online: messaggi, codifica dei comandi, regole della stanza, indirizzi; connessione al relay; codifica delle voci (§12.12)                                                                                                      |
| `src/voice/`         | `index.ts`, `dsp.ts`                                                                                                                                                                                                                                                                                                              | Chat vocale del gioco online: microfono e voci degli altri con Web Audio; ricampionamento, frame, porta del parlato e linea del tempo, senza DOM (§12.12)                                                                             |
| `src/app/styles/`    | `index.css`, `base.css`, `screens.css`, `match.css`                                                                                                                                                                                                                                                                               | Fogli di stile (§12.4)                                                                                                                                                                                                                |
| `src/render/`        | `index.ts`, `renderer.ts`                                                                                                                                                                                                                                                                                                         | `createRenderer`, `StageRenderer`: contesto WebGL 2, scena, ciclo `startRound` / `syncTick` / `render`                                                                                                                                |
| `src/render/core/`   | `camera.ts`, `canvas.ts`, `glyphs.ts`, `math.ts`, `model.ts`, `post.ts`, `quality.ts`, `resources.ts`, `seats.ts`                                                                                                                                                                                                                 | Camera, texture da canvas 2D, glifi dei posti, utilità, geometrie fuse, bloom, livelli di qualità, rilascio delle risorse GPU, colori dei posti                                                                                       |
| `src/render/world/`  | `arena.ts`, `festival.ts`, `lighting.ts`, `painters.ts`, `sky.ts`, `themeKit.ts`, `themes/` (`index.ts`, `piazza.ts`, `giardino.ts`, `molo.ts`, `tetti.ts`)                                                                                                                                                                       | Palco, decorazioni della festa, luci, texture procedurali, cielo, temi                                                                                                                                                                |
| `src/render/actors/` | `automaton.ts`, `players.ts`, `charges.ts`, `flames.ts`, `pickups.ts`, `tags.ts`                                                                                                                                                                                                                                                  | Personaggi, cariche, fiamme, potenziamenti, etichette con il nome                                                                                                                                                                     |
| `src/render/fx/`     | `effects.ts`, `sprites.ts`, `debris.ts`, `lights.ts`, `blobs.ts`                                                                                                                                                                                                                                                                  | Particelle, detriti, luci lampo, ombre a disco                                                                                                                                                                                        |
| `src/input/`         | `index.ts`, `schemes.ts`, `gamepad.ts`, `padModels.ts`, `labels.ts`, `directions.ts`, `environment.ts`                                                                                                                                                                                                                            | Input manager, schemi da tastiera, gamepad, modelli riconosciuti, etichette, direzioni, accesso alle API del browser                                                                                                                  |
| `src/audio/`         | `index.ts`, `music.ts`, `sfx.ts`, `synth.ts`                                                                                                                                                                                                                                                                                      | Audio manager, musica, effetti, sintesi                                                                                                                                                                                               |
| `server/`            | `relay.ts`, `attach.ts`, `static.ts`, `main.ts`, `start.mjs`, `hooks.mjs`                                                                                                                                                                                                                                                         | Relay (stanze, orologio dei round, inoltro, controlli), endpoint WebSocket, file statici, server del gioco e suo avvio con Node (§12.12)                                                                                              |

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
- generatore: mulberry32 su un uint32 in `state.rng`, `seedRng(seed) = (floor(seed) ^ 0x9e3779b9) >>> 0` (`src/sim/rng.ts:1-38`); il seme di ogni round è `freshSeed()`, da `Math.random`, salvo un seme passato dall'API di debug (`src/app/match.ts:168-170`).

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

| Costante                                   | Valore                                                                                                                                               | Fonte                                                     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `SLOT_COUNT`                               | 4 posti                                                                                                                                              | `src/contracts.ts:18`                                     |
| `MAX_CPUS`                                 | 3                                                                                                                                                    | `src/app/lobby.ts:35`                                     |
| `AWAITED_PAD`                              | `'pad'`: il dispositivo di un posto che aspetta il suo controller; ce ne possono essere più d'uno, e finché c'è la partita non parte (`awaitingPad`) | `src/contracts.ts:286`                                    |
| `MAX_FRAME_SECONDS`, `MAX_STEPS_PER_FRAME` | 0,25 s, 5 passi per frame                                                                                                                            | `src/app/timing.ts:10-40`                                 |
| Conto alla rovescia                        | 0,7 s di attesa, poi 3, 2, 1 da 0,85 s ciascuno; «VIA!» resta 0,9 s; 3,25 s prima del gioco                                                          | `src/app/timing.ts:94-118`                                |
| Fine round                                 | 1,2 s sul palco, poi il risultato; conferma ignorata per 1 s; avanti da solo dopo 5 s                                                                | `src/app/timing.ts:122-129`                               |
| Fine partita                               | Conferma ignorata per 1 s (`ROUND_END.confirmGuard`)                                                                                                 | `src/app/matchFlow.ts:731-733`, `src/app/timing.ts:126`   |
| Banner del finale                          | 2,6 s                                                                                                                                                | `src/app/timing.ts:132`                                   |
| Timer urgente                              | 10 s o meno                                                                                                                                          | `src/app/timing.ts:150-176`                               |
| `SCREEN_GUARD_SECONDS`                     | 0,25 s: conferma, start e indietro ignorati dopo un cambio di schermata                                                                              | `src/app/timing.ts:136-148`                               |
| `MAX_STARS`                                | 6: oltre, l'HUD mostra un numero                                                                                                                     | `src/app/ui/hud.ts:31`                                    |
| `TOAST_MS`, `MAX_TOASTS`                   | 3200 ms, 3 avvisi; nella sala d'attesa ne sono visibili 2                                                                                            | `src/app/ui/toasts.ts:6-8`, `src/app/styles/base.css:553` |
| Vibrazione al KO                           | Intensità 0,9 per 450 ms sul pad della vittima                                                                                                       | `src/app/matchFlow.ts:183`, `:336`                        |
| `MAX_BROKEN_FRAMES`                        | 3 frame consecutivi con errore → pannello d'errore                                                                                                   | `src/app/app.ts:90-91`                                    |
| `MAX_LOGGED_ERRORS`                        | 50 messaggi                                                                                                                                          | `src/app/errors.ts`                                       |
| Partita dimostrativa                       | 4 CPU (normal, hard, normal, easy), round da 75 s, riparte 3,5 s dopo la fine                                                                        | `src/app/attract.ts:14-19`, `:81-97`                      |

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

Fonte: `src/render/core/quality.ts:21-55`. Predefinito nelle impostazioni `high` (`src/app/settings.ts:31`); il renderer senza opzione usa `medium` (`src/render/renderer.ts:160`).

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

La tabella dei giocatori per chi gioca è in `apps/brm-game/README.md`. Dispositivi: tastiere `kb1`-`kb4` e gamepad `pad0`-`pad3` (`src/contracts.ts:110-114`).

**Tastiera** (`src/input/schemes.ts:22-58`). I tasti sono letti da `KeyboardEvent.code`, cioè per posizione fisica, con qualunque layout.

| id    | Etichetta (`src/input/labels.ts:50`) | Movimento                                              | Azione e conferma        | Solo carica  |
| ----- | ------------------------------------ | ------------------------------------------------------ | ------------------------ | ------------ |
| `kb1` | Tastiera · WASD                      | `KeyW` `KeyA` `KeyS` `KeyD`                            | `Space`                  | —            |
| `kb2` | Tastiera · Frecce                    | `ArrowUp` `ArrowLeft` `ArrowDown` `ArrowRight`         | `Enter`                  | `ShiftRight` |
| `kb3` | Tastiera · IJKL                      | `KeyI` `KeyJ` `KeyK` `KeyL`                            | `KeyM`                   | `KeyN`       |
| `kb4` | Tastiera · Tastierino                | `Numpad8`, `Numpad4`, `Numpad5` o `Numpad2`, `Numpad6` | `Numpad0`, `NumpadEnter` | —            |

- Tasti di menu, attribuiti a `kb1`: indietro `Escape`, `Backspace`; start e pausa `KeyP`, `Pause` (`:51-58`).
- Ctrl destro è escluso: mentre è premuto i tasti degli altri giocatori diventerebbero scorciatoie del browser, come Ctrl+W e Ctrl+N (`:17-21`).
- Microfono del gioco online: `KeyV` (`MIC_KEY`), letto dalla shell e non dall'input manager, solo nella stanza e nella sua partita; ignorato con Ctrl, Alt o Meta, nei campi editabili e in ripetizione (`src/app/app.ts`). Nessuno schema lo usa.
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
- Scelta dei comandi di un posto, in sala d'attesa e nella stanza (`stepSeatDevice`, `src/app/lobby.ts`): il giro è `kb1`, `kb2`, `kb3`, `kb4`, controller, nei due versi e senza fine; gli schemi già sui posti degli altri giocatori dello stesso computer si saltano. Un posto con un pad tiene quel pad nel giro; per gli altri il controller è `AWAITED_PAD`, che il primo pad senza posto prende con il suo tasto azione (`join`, `src/app/lobby.ts` e `src/app/room.ts`). Un posto in attesa non si libera quando cambiano i dispositivi collegati.
- Suggerimenti per la carica (`src/input/labels.ts:57-73`): `A / ✕` (pulsanti standard), `A / B / X / Y` (lettere), `Pulsanti 1–4` (numeri); etichetta del dispositivo `Controller N`, movimento `Levetta / Croce`.
- Controller perso dal browser: il 2026-12-15, su Windows 11 (build 26300) con Chrome 158 e un controller Xbox 360 via USB, dopo uno standby del PC `navigator.getGamepads()` restava vuoto anche premendo i pulsanti o ricollegando il cavo, mentre XInput li riceveva; un Chrome appena avviato vedeva il controller. La pagina non riceve nulla e non può accorgersene: il rimedio, `chrome://restart`, è nel README e nella nota di «Come si gioca» (`src/app/strings.ts:222`). Limite in `apps/brm-game/PRD.md` §10.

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

Fonte: `music.ts:5-7`, `:103-105`; momenti in `src/app/app.ts:340`, `:850` e `src/app/matchFlow.ts:290`, `:312`, `:331`, `:363` (silenzio durante l'introduzione del round e a fine round). 16 battute in due passate (`:110-115`, `:245-254`). Sequencer: anticipo 0,3 s, ciclo ogni 60 ms, dissolvenza incrociata 0,6 s (`:262-264`, `:320-332`). Strumenti: reed (due seghe a ±7 cent, passa-basso 2300 Hz), pluck (triangolare), bell (sinusoide più ottava), basso (triangolare, passa-basso 900 Hz), drum (sweep 120→52 Hz), shaker (rumore passa-alto 6500 Hz) (`:157-199`).

Effetti (`src/audio/sfx.ts`): un suono per 13 dei 16 tipi di `GameEvent` (`:9-124`); `crateDestroyed`, `roundEnding` e `roundOver` non suonano (`src/audio/index.ts:131-134`) e i suoni d'interfaccia `uiMove`, `uiConfirm`, `uiBack`, `join`, `leave`, `ready`, `countdown`, `go`, `pause`, `roundWin`, `draw`, `matchWin` (`:136-194`). `src/audio/synth.ts` fornisce `tone`, `noise`, `arpeggio` e un buffer condiviso di 1 s di rumore xorshift deterministico; lo stesso codice gira su `OfflineAudioContext` (`:1-141`). L'elenco a parole è nel [PRD](./PRD.md) §5.

Le voci del gioco online hanno un `AudioContext` a parte, con il loro canale e il loro limiter (§12.12).

Se la creazione dell'audio fallisce, `createSilentAudio()` prende il suo posto; se una chiamata fallisce dopo, `shieldAudio` registra un `console.warn` e da lì resta muto (`src/app/index.ts:50-63`, `src/app/silentAudio.ts:3-53`).

### 12.9 Impostazioni salvate

| Elemento       | Valore                                                               |
| -------------- | -------------------------------------------------------------------- |
| Chiave         | `localStorage` `miccia-corta.settings.v1` (`src/app/settings.ts:36`) |
| Formato        | JSON con `version: 1`                                                |
| `masterVolume` | 80 (0-100, passo `VOLUME_STEP` 10)                                   |
| `musicVolume`  | 60                                                                   |
| `sfxVolume`    | 90                                                                   |
| `voiceVolume`  | 100: le voci del gioco online, al volume generale per questo         |
| `quality`      | `high` (`low`, `medium`, `high`)                                     |
| `screenShake`  | `true`                                                               |
| Schermo intero | Non salvato                                                          |

Validazione (`src/app/settings.ts:45-104`): un valore non oggetto, JSON non valido o una `version` diversa danno tutti i valori predefiniti; altrimenti ogni campo si corregge da solo (volumi arrotondati al passo e limitati, qualità sconosciuta o scuotimento non booleano → predefinito). Se `localStorage` manca o lancia errori, le impostazioni restano in memoria (`src/app/index.ts:43-49`). Le modifiche si applicano e si salvano subito (`src/app/app.ts:370-377`). `voiceVolume` è arrivato il 2026-12-15 senza cambiare la versione: le impostazioni salvate prima lo ricevono a 100 e tengono gli altri valori.

### 12.10 Configurazione di Vite e Vitest

Un solo file, `vite.config.ts`, con `defineConfig` di `vitest/config`:

| Opzione                       | Valore               | Effetto                                                                                                                                                                                                 |
| ----------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `base`                        | `'./'`               | Percorsi relativi: la build funziona anche da una sottocartella o da un host statico                                                                                                                    |
| `plugins`                     | `relayPlugin()`      | Aggancia il relay del gioco online al dev server e all'anteprima (§12.12); in Vitest, che non ha un server HTTP, non fa nulla. Se il relay non parte, Vite lo scrive nel log e il gioco locale funziona |
| `build.target`                | `'es2022'`           |                                                                                                                                                                                                         |
| `build.chunkSizeWarningLimit` | 1500 (kB)            | Nasconde l'avviso sul pacchetto unico da circa 851 kB (PN-04)                                                                                                                                           |
| `test.include`                | `tests/**/*.test.ts` |                                                                                                                                                                                                         |
| `test.environment`            | `node`               | Test senza DOM né WebGL                                                                                                                                                                                 |

Le cache di Vite e Vitest stanno in `node_modules/.vite`. Output della build: `dist/`, 23 file, con un solo chunk JavaScript (`index-*.js`) e un CSS (`index-*.css`) (§17).

### 12.11 Strumenti di sviluppo e verifica

**API di debug** `window.__mc`, solo con `?debug=1` (`src/app/index.ts:100`, `:159`; tipi in `src/contracts.ts:349-367`):

| Metodo                        | Restituisce o fa                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getScreen()`                 | La schermata corrente (`ScreenId`)                                                                                                                                                                                                                                                                                                                                               |
| `getState()`                  | Lo `GameState` del round, o `null`                                                                                                                                                                                                                                                                                                                                               |
| `getScores()`                 | Round vinti per partecipante, o `null`                                                                                                                                                                                                                                                                                                                                           |
| `startMatch(settings, seed?)` | Salta i menu e avvia una partita; il seme fissa il primo round                                                                                                                                                                                                                                                                                                                   |
| `fastForward(seconds)`        | Simulazione sincrona con le CPU che pensano e gli umani fermi, senza i suoni degli eventi di gioco; salta il conto alla rovescia (suonando il «VIA!»); restituisce i tick eseguiti, 0 se in pausa (`src/app/matchFlow.ts:746-760`)                                                                                                                                               |
| `getErrors()`                 | Il registro degli errori (al più 50)                                                                                                                                                                                                                                                                                                                                             |
| `getOnline()`                 | Il collegamento online: `status` (`connecting`, `open`, `closed`), `peer` (l'id di questo computer nella stanza), `room` (lo stato della stanza), `ping` in ms, `voice` (`mic`: `off`, `starting` o `on`; `transmitting`; `speaking`, gli id dei computer che si sentono; `sent` e `received`, i pacchetti delle voci dall'ingresso nella stanza); `null` fuori dal gioco online |

Se l'avvio fallisce resta una versione inerte: `'title'`, `null`, `null`; `startMatch` lancia «The game is not running», `fastForward` restituisce 0, `getOnline` `null` (`src/app/index.ts:80-92`).

**Pagine di prova** (`dev/`):

| Pagina                | Cosa fa                                                                                                                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app-sandbox.html`    | La shell dell'app con renderer su canvas 2D (`dev/fakes/canvasRenderer.ts`, log in `window.__renderLog`), audio muto che registra le chiamate (`dev/fakes/logAudio.ts`, `window.__audioLog`), input e CPU reali (`window.__botLog`) |
| `render-sandbox.html` | Il renderer reale con una simulazione a 60 Hz guidata a caso; parametri al §12.1; espone `window.__sandbox`                                                                                                                         |
| `input-sandbox.html`  | Pagina di prova dell'input manager, usata da `dev/input-flows/smoke.mjs`                                                                                                                                                            |

**`scripts/shot.mjs`**: avvia un proprio server Vite su una porta libera di 127.0.0.1 (HMR e watch spenti, cache in `node_modules/.vite-shot/<porta>`), apre la pagina nel Chrome installato o, in mancanza, in Edge tramite `playwright-core`, cattura screenshot ed errori (`:2-4`, `:54-94`). Il browser ha un microfono finto che fa un bip alcune volte al secondo, concesso a ogni pagina senza chiedere (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`). Si lancia con `pnpm --filter brm-game shot …` o da `apps/brm-game` (regola in `apps/brm-game/AGENTS.md`).

| Opzione    | Predefinito   | Effetto                                                                                                                                                                                                      |
| ---------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--url`    | `/`           | Percorso da aprire. In Git Bash va scritto senza lo slash iniziale: MSYS lo riscriverebbe (`:153-157`)                                                                                                       |
| `--out`    | `.shots/shot` | Prefisso dei PNG (`<out>-<nome>.png`)                                                                                                                                                                        |
| `--at`     | `1500`        | Istanti di cattura in ms                                                                                                                                                                                     |
| `--size`   | `1280x720`    | Viewport, `deviceScaleFactor` 1                                                                                                                                                                              |
| `--script` | —             | Modulo con `async (ctx)`; `ctx` = `page`, `shot`, `wait`, `baseUrl`, `log`. `shot(nome, pagina?)` cattura anche un'altra pagina dello stesso browser, con lo stesso prefisso. Se presente, `--at` è ignorato |
| `--eval`   | —             | Espressione valutata nella pagina, risultato in JSON                                                                                                                                                         |
| `--dist`   | —             | Usa `vite preview` sulla build di produzione                                                                                                                                                                 |
| `--gpu`    | `auto`        | `hardware` (`--use-angle=d3d11`), `software` (SwiftShader), `auto` prova prima hardware                                                                                                                      |
| `--quiet`  | —             | Stampa solo il riepilogo                                                                                                                                                                                     |

Uscita: un JSON con `ok`, `url`, `gpu`, `files`, `consoleErrors`, `consoleWarnings`, `pageErrors`, `failedRequests`, `evalResult`. Exit code 1 con errori di pagina, richieste fallite (anche HTTP ≥ 400) o script fallito; gli errori di console da soli non cambiano l'exit code (`:146-151`, `:207-209`). Gli screenshot vanno in `.shots/`, esclusa da git e mai toccata da `pnpm clean`.

**Flussi** (`dev/*-flows/`, da lanciare con `--script`):

| Area           | Flussi                                                                                                                                                                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app-flows`    | `lib` (aiuti comuni), `devices`, `failures`, `full-match`, `joypads`, `menus`, `notices`, `online`, `pad-models`, `qa-journey`, `qa-multiplayer`, `qa-robustness`, `qa-rules`, `qa-screens`, `qa-settings`, `real`, `real-match`, `rounds`, `seat-controls`, `tour`, `voice` |
| `audio-flows`  | `levels` (picco e RMS di ogni suono e traccia, in render offline), `live` (numero di `AudioContext`, sblocco al primo tasto)                                                                                                                                                 |
| `input-flows`  | `smoke` (tasti reali e pad finto)                                                                                                                                                                                                                                            |
| `render-flows` | `lib`, `actors`, `blasts`, `contract`, `events`, `finale`, `framing`, `live`, `m1-parts`, `memory`, `motion`, `no-webgl`, `perf`, `quality`, `readability`, `real-arenas`, `themes`, `truth`                                                                                 |

Lo scopo di ciascun flusso è scritto nelle prime righe del file.

**Test** (Vitest, ambiente `node`, `tests/**/*.test.ts`):

| Area          | File                                                                                                                                                                | Strumenti di prova                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `tests/app`   | `attract`, `errors`, `focus`, `keyHints`, `lobby`, `match`, `room`, `round`, `settings`, `silentAudio`, `silentVoice`, `strings`, `timing`                          | Finti scritti nei test                                                                                                |
| `tests/net`   | `lockstep`, `protocol`, `relay`, `session`, `voice`                                                                                                                 | Socket e orologio finti; `lockstep` avvia il relay vero su un server HTTP locale e gioca una partita fra due sessioni |
| `tests/audio` | `manager`, `music`                                                                                                                                                  | `tests/audio/fakeAudio.ts`: Web Audio finto che rifiuta ciò che un browser rifiuterebbe                               |
| `tests/voice` | `dsp`                                                                                                                                                               | Segnali sintetici: seni, silenzi, rumore costante                                                                     |
| `tests/bot`   | `robustness`, `scenarios`, `smoke`, `tournament`                                                                                                                    | `tests/bot/harness.ts` gioca round interi; `tests/bot/diagnose.ts` analizza le morti                                  |
| `tests/input` | `devices`, `directions`, `environment`, `gamepad`, `keyboard`, `lifecycle`, `menu`, `padModels`                                                                     | `tests/input/harness.ts`: tasti, pad e orologio finti                                                                 |
| `tests/sim`   | `arenas`, `determinism`, `invariants`, `sanity`, `rules-*` (blasts, chains, charges, creation, damage, kick, movement, pickups, round-end, same-tick, sudden-death) | `tests/sim/helpers.ts`                                                                                                |

Un solo blocco saltato: `describe.skipIf(!enabled)('bot tournament')` in `tests/bot/tournament.test.ts:108`, attivo con `VITE_BOT_TOURNAMENT=1 pnpm exec vitest run tests/bot/tournament.test.ts` lanciato in `apps/brm-game` (dura minuti). Nessun `.skip`, `.todo` od `.only` altrove.

### 12.12 Gioco online

Architettura e flusso nel [SDD](./SDD.md) §4.13; requisiti nel [PRD](./PRD.md) RF-28…RF-30, RF-32 e RNF-14.

**Protocollo** (`src/net/protocol.ts`):

| Costante                                                        | Valore                                                                                                                                            | Uso                                                                                                             |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `PROTOCOL_VERSION`                                              | 3 (dalle voci, 2026-12-15; la 2 è della scelta dei comandi dei posti)                                                                             | Il relay rifiuta un computer con un'altra versione (`refused`, `version`)                                       |
| `NET_PATH`                                                      | `net`                                                                                                                                             | Percorso del WebSocket accanto alla pagina; il relay risponde su ogni percorso che finisce con `/net`           |
| `INVITE_PARAM`                                                  | `stanza`                                                                                                                                          | Parametro del link d'invito (§12.1)                                                                             |
| `ROOM_CODE_LENGTH`, `ROOM_CODE_ALPHABET`                        | 4 lettere su 24: A–Z senza I e O                                                                                                                  | Codice della stanza; `normalizeRoomCode` accetta minuscole, spazi e il link intero                              |
| `MAX_MESSAGE_BYTES`                                             | 2048                                                                                                                                              | Messaggio più grande che il relay accetta (`maxPayload` di `ws`)                                                |
| `CHECK_TICKS`                                                   | 120 (2 s)                                                                                                                                         | Ogni quanti tick ogni computer manda l'impronta dello stato                                                     |
| Comando                                                         | Un intero: direzione nei bit 0–2, direzione alternativa nei bit 3–5 (4 = nessuna), carica nel bit 6 (`INPUT_CHARGE`, 64); fermo 36 (`IDLE_INPUT`) | `encodeInput`, `decodeInput`                                                                                    |
| `VOICE_SAMPLE_RATE`, `VOICE_FRAME_SAMPLES` (`src/contracts.ts`) | 16000 Hz; 320 campioni, cioè 20 ms                                                                                                                | Formato delle voci: mono, un frame ogni 20 ms                                                                   |
| `VOICE_FORMAT_MULAW`, `VOICE_PACKET_BYTES`                      | 1; 321 byte                                                                                                                                       | Pacchetto di una voce: il byte del formato e un frame in μ-law G.711, un byte per campione (`src/net/voice.ts`) |
| Pacchetto inoltrato                                             | Lunghezza dell'id del computer (1 byte), id in ASCII (da 1 a 64 caratteri stampabili), pacchetto                                                  | `relayedVoice`, `parseRelayedVoice`; un pacchetto di un altro formato o di un'altra lunghezza è scartato        |

Messaggi, oggetti JSON con un campo `type`, letti da `parseClientMessage` e `parseServerMessage`, che scartano quelli malformati:

| Verso         | Messaggi                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gioco → relay | `create`, `join` (versione, codice), `mic` (microfono acceso o spento), `seat` (dispositivo), `unseat` (posto), `device` (posto, dispositivo), `options`, `start`, `input` (round, giocatore, comando), `check` (round, tick, impronta), `over` (round, tick, vincitore, impronta), `next` (round), `rematch`, `toRoom`, `ping` (id, ultimo ping misurato)                                     |
| Relay → gioco | `welcome` (id del computer, stanza), `refused` (`version`, `noRoom`, `full`, `playing`, `busy`), `room` (con il ping e il microfono di ogni computer), `match` (partecipanti, arena, round da vincere, durata, difficoltà), `round` (numero, seme, giocatori passati alla CPU), `frames` (round, primo tick, comandi per tick), `gone` (giocatori usciti), `ended` (`room` o `desync`), `pong` |

Le voci viaggiano sullo stesso WebSocket come messaggi binari: dal gioco al relay il pacchetto, dal relay agli altri computer della stanza il pacchetto inoltrato.

**Tempi e riproduzione**:

| Parametro                                                | Valore                                                   | Fonte                  |
| -------------------------------------------------------- | -------------------------------------------------------- | ---------------------- |
| Conto alla rovescia del relay (`COUNTDOWN_MS`)           | 3250 ms, come quello sullo schermo                       | `server/relay.ts`      |
| Dalla fine di un round al successivo (`RESULT_MS`)       | 6200 ms: 1,2 s sul palco più 5 s di risultato            | `server/relay.ts`      |
| «Avanti» accettato dopo (`NEXT_GUARD_MS`)                | 2200 ms dalla fine del round                             | `server/relay.ts`      |
| Frame per messaggio, al massimo (`MAX_FRAMES_PER_SEND`)  | 30: dopo uno stallo il relay recupera in più invii       | `server/relay.ts`      |
| Impronte ricordate (`CHECK_MEMORY_TICKS`)                | Quelle degli ultimi 960 tick                             | `server/relay.ts`      |
| Cambio di ping comunicato alla stanza (`PING_NEWS_MS`)   | Da 8 ms in su                                            | `server/relay.ts`      |
| Ping del gioco (`PING_EVERY_MS`)                         | Ogni 2000 ms                                             | `src/net/session.ts`   |
| Riserva di frame (`PLAYOUT.target`)                      | 2 tick, circa 33 ms                                      | `src/app/timing.ts`    |
| Velocità di riproduzione                                 | 1 + (frame in riserva − 2) × 0,05, fra 0,9 e 1,3         | `src/app/timing.ts`    |
| Salto in avanti (`PLAYOUT.jump`, `PLAYOUT.maxSteps`)     | Oltre 30 frame in riserva; al massimo 60 passi per frame | `src/app/timing.ts`    |
| Passi che si sentono (`AUDIBLE_STEPS`)                   | Gli ultimi 3 di un frame che recupera                    | `src/app/matchFlow.ts` |
| Frame contati in coda, al massimo (`MAX_COUNTED_FRAMES`) | 1000                                                     | `src/app/matchFlow.ts` |

**Voci** (`src/voice/`, RF-32; flusso nel [SDD](./SDD.md) §4.13):

| Parametro                  | Valore                                                                                                                                                                                                                                                                                                                                                                                                                   | Fonte                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| Microfono                  | `getUserMedia` con `echoCancellation`, `noiseSuppression` e `autoGainControl`, un canale; chiesto solo quando il giocatore accende il microfono, rilasciato quando lo spegne o esce dalla stanza                                                                                                                                                                                                                         | `src/voice/index.ts`                      |
| Lettura del microfono      | AudioWorklet `miccia-microphone`, caricato da un Blob: consegna i campioni a blocchi di 1024, circa 20 ms                                                                                                                                                                                                                                                                                                                | `src/voice/index.ts`                      |
| Ricampionamento            | Verso i 16 kHz delle voci e, in ascolto, alla frequenza del contesto; con un ingresso sopra i 14 kHz prima due filtri passa-basso di Butterworth a 7 kHz (Q 0,5412 e 1,3066), poi interpolazione lineare                                                                                                                                                                                                                 | `src/voice/dsp.ts` (`RESAMPLE_CUTOFF_HZ`) |
| Porta del parlato (`GATE`) | Si apre sopra −45 dBFS o 12 dB sopra il rumore di fondo, il più alto dei due, per due frame di fila o per uno 12 dB più forte, e manda anche i 2 frame precedenti; resta aperta sopra −55 dBFS o 6 dB sopra il fondo, più 20 frame (400 ms) per le pause fra le parole; mentre suonano le voci degli altri vuole 10 dB in più, così la loro eco dalle casse resta fuori; il fondo sale di 0,1 dB a frame e scende subito | `src/voice/dsp.ts`                        |
| Ascolto (`PLAYBACK`)       | Una voce che riparte aspetta 80 ms; un frame dovuto fra meno di 10 ms la fa ripartire; un frame che suonerebbe oltre 400 ms da adesso si scarta; «sta parlando» dai frame sopra −42 dBFS, e per 150 ms dopo                                                                                                                                                                                                              | `src/voice/dsp.ts`                        |
| Contesto e uscita          | `AudioContext` proprio (`latencyHint: 'interactive'`), creato al primo uso; le voci passano da un canale col volume, che cambia in circa 50 ms, e da un limiter: soglia −12 dB, knee 6 dB, rapporto 12, attacco 3 ms, rilascio 250 ms                                                                                                                                                                                    | `src/voice/index.ts`                      |
| Volume                     | Volume generale × `voiceVolume` (§12.9)                                                                                                                                                                                                                                                                                                                                                                                  | `voiceVolume` in `src/app/settings.ts`    |
| Traffico                   | Circa 16 kB/s per chi parla verso il relay, e altrettanti dal relay verso ogni altro computer della stanza; con quattro computer che parlano insieme il relay riceve circa 65 kB/s e ne manda circa 200 kB/s. Nulla mentre si tace                                                                                                                                                                                       | —                                         |

**Relay e server**:

| Parametro                                                 | Valore                                                                                                                                                                                                                                                                                                                                                          | Fonte                                                               |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Computer per stanza                                       | 4 (`SLOT_COUNT`); al quinto `full`                                                                                                                                                                                                                                                                                                                              | `server/relay.ts`                                                   |
| Cambio di dispositivo (`device`)                          | Solo fuori dalla partita e per i posti del computer che lo chiede; un dispositivo diverso da quello del posto, mai già su un altro posto dello stesso computer (tranne `pad`, che può essere su più posti); un controller solo su un posto che lo aspetta, così di due controller premuti insieme vince il primo                                                | `server/relay.ts`                                                   |
| Stanze aperte (`maxRooms`)                                | 1000; oltre, `busy`                                                                                                                                                                                                                                                                                                                                             | `server/relay.ts`                                                   |
| Codici e semi                                             | `crypto.getRandomValues`                                                                                                                                                                                                                                                                                                                                        | `server/relay.ts`                                                   |
| Controllo dei frame dovuti (`PUMP_MS`)                    | Ogni 4 ms, solo con connessioni aperte                                                                                                                                                                                                                                                                                                                          | `server/attach.ts`                                                  |
| Heartbeat (`HEARTBEAT_MS`)                                | Ping WebSocket ogni 10 s; senza risposta la connessione si chiude                                                                                                                                                                                                                                                                                               | `server/attach.ts`                                                  |
| Messaggi per connessione                                  | Raffica di 600, poi 300 al secondo (`MESSAGE_BURST`, `MESSAGES_PER_SECOND`); oltre, il messaggio è ignorato                                                                                                                                                                                                                                                     | `server/attach.ts`                                                  |
| Voci per connessione                                      | Raffica di 100 pacchetti, poi 60 al secondo (`VOICE_BURST`, `VOICE_PACKETS_PER_SECOND`), a parte dai messaggi: un microfono ne manda 50; oltre, il pacchetto è ignorato                                                                                                                                                                                         | `server/attach.ts`                                                  |
| Voci inoltrate                                            | Solo da un computer in una stanza con almeno un altro computer e con il microfono acceso, anche durante la partita; a tutti gli altri computer della stanza, mai a chi parla                                                                                                                                                                                    | `server/relay.ts`                                                   |
| Voci verso un computer in ritardo (`VOICE_BACKLOG_BYTES`) | Oltre 16 KiB in attesa di invio le voci per quel computer si scartano, così i frame della partita passano prima                                                                                                                                                                                                                                                 | `server/attach.ts`                                                  |
| Dati in attesa di invio (`MAX_BUFFERED_BYTES`)            | 1 MiB; oltre, la connessione si chiude                                                                                                                                                                                                                                                                                                                          | `server/attach.ts`                                                  |
| Compressione dei messaggi                                 | Spenta (`perMessageDeflate: false`)                                                                                                                                                                                                                                                                                                                             | `server/attach.ts`                                                  |
| File statici                                              | Solo `GET` e `HEAD`; percorsi fuori da `dist/` rifiutati; `ETag` debole e `304`; `Cache-Control` `public, max-age=31536000, immutable` per `/assets/`, `no-cache` per il resto; gzip per HTML, JavaScript, CSS, JSON, SVG e testo; `X-Content-Type-Options: nosniff`                                                                                            | `server/static.ts`                                                  |
| Avvio                                                     | `node server/start.mjs`: registra l'hook di `server/hooks.mjs`, che completa con `.ts` gli import senza estensione dei moduli dell'app, e importa `server/main.ts`; Node 24 toglie i tipi da solo                                                                                                                                                               | `server/start.mjs`                                                  |
| Controllo di salute                                       | `GET` e `HEAD` su `/healthz`, anche con parametri: 200 `ok` (senza corpo per `HEAD`), `Cache-Control: no-store`, con o senza `RELAY_ONLY`. È il `healthCheckPath` di Render (§18)                                                                                                                                                                               | `server/main.ts`                                                    |
| Immagine Docker del relay                                 | `node:24-alpine`; pnpm 12.29.0 installa dal lockfile solo le `dependencies` dell'app (`--frozen-lockfile --prod --filter brm-game --ignore-scripts`): `ws`, `three` e i due font; copia `server/` e `src/`, senza build; gira come utente `node`. Contesto della build: la root del monorepo, ridotto da `Dockerfile.dockerignore` ai file che l'immagine copia | `apps/brm-game/Dockerfile`, `apps/brm-game/Dockerfile.dockerignore` |
| Chiusura                                                  | `SIGINT` e `SIGTERM` chiudono connessioni e server; porta occupata: messaggio e uscita con 1                                                                                                                                                                                                                                                                    | `server/main.ts`                                                    |

## 13. Specifiche dell'app `brm-web`

I percorsi di questa sezione sono relativi a `apps/brm-web/`. Palette, tipografia, sezioni, movimento e testi sono nel [PRD di `brm-web`](./apps/brm-web/PRD.md); i requisiti nel [PRD](./PRD.md) §4.2; i perché delle scelte nel [SDD](./SDD.md) §5.

### 13.1 Pagina, sezioni e ancore

Una sola pagina, `index.html`, unico ingresso della build: contiene tutto il testo, leggibile anche senza JavaScript, e carica `/src/main.ts`. Uno script inline nel `<head>` aggiunge la classe `js` a `<html>`: da quella classe dipendono la barra, che senza JavaScript non c'è, e le regole per la pagina senza JavaScript (aiuto e riga di stato del campo nascosti, posti della sala d'attesa senza ritratto). Le schede delle arene dipendono invece dalla classe `is-tabbed`, che aggiunge `src/arenas/tabs.ts`.

| Ancora                                                                                                                                                  | Elemento                                  | Contenuto                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `#inizio`                                                                                                                                               | `header`                                  | Apertura: ghirlanda, logo (`h1`), motto, pulsante «Gioca nel browser», palco del gioco. Destinazione del nome del gioco nella barra                                                                             |
| `#contenuto`                                                                                                                                            | `main`, `tabindex="-1"`                   | Destinazione del collegamento «Vai al contenuto»                                                                                                                                                                |
| `#come-si-gioca`                                                                                                                                        | `section`, titolo `#come-si-gioca-titolo` | Campo di prova (titolo `#campo-titolo`, aiuto `#campo-aiuto`, che lo etichettano e lo descrivono), regole con il riquadro «Finale», legenda dei potenziamenti                                                   |
| `#chi-gioca`                                                                                                                                            | `section`, titolo `#chi-gioca-titolo`     | Sala d'attesa d'esempio, tastiera con i quattro schemi, controller, automi del paese, pausa                                                                                                                     |
| `#online`                                                                                                                                               | `section`, titolo `#online-titolo`        | Gioco online: stanza d'esempio (gruppo «Esempio di stanza» con codice, link d'invito ed elenco «Posti della stanza»), tre passi numerati, nota sul controller                                                   |
| `#arene`                                                                                                                                                | `section`, titolo `#arene-titolo`         | Le sei arene                                                                                                                                                                                                    |
| `#arena-piazza-grande`, `#arena-orto-stretto`, `#arena-molo-lungo`, `#arena-fontana-vecchia`, `#arena-tetti-e-comignoli`, `#arena-parco-delle-lucciole` | `section.arena`                           | Una per arena; con JavaScript diventano i pannelli delle schede. Un collegamento a una di queste ancore apre la sua scheda e la porta in vista, al caricamento e su `hashchange` (`src/arenas/tabs.ts:105-112`) |
| `#gioca`                                                                                                                                                | `section`, titolo `#gioca-titolo`         | Invito finale «Accendi la miccia»                                                                                                                                                                               |

- La barra (`nav` «Sezioni») collega `#come-si-gioca`, `#chi-gioca`, `#online` (voce «Online») e `#arene`.
- I tre pulsanti «Gioca nel browser» (barra, apertura, invito finale) hanno `href="%GAME_URL%"`, sostituito da Vite con `VITE_GAME_URL` (§13.7). Lo stesso segnaposto scrive come testo, non come collegamento, il link d'invito della stanza d'esempio: `%GAME_URL%?stanza=KPQR`.
- Agganci per gli script: `data-bar`; `data-hero`, `data-hero-cta`, `data-hero-fx`, `data-hero-flash`, `data-logo`, `data-fuse` con `data-rope` e `data-spark`; `data-field`, `data-field-status`, `data-field-restart`, `data-rules` con `data-rule`; `data-pickup`; `data-seat`, `data-portrait`; `data-icon` (oggi solo `online`); `data-keyboard`, `data-schemes`, `data-scheme`; `data-arenas`, `data-arena`. La tastiera si monta su `.keys`.
- Il codice non legge parametri dell'indirizzo: l'unica parte letta è l'ancora, da `src/arenas/tabs.ts`.

### 13.2 Metadati della pagina

Da `index.html:1-28`:

| Elemento                      | Valore                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lang`                        | `it`                                                                                                                                                         |
| `<title>`                     | Miccia Corta: gioco d'arena in 3D per 2–4 giocatori, sullo stesso schermo o online                                                                           |
| `<meta name="description">`   | «Alla sagra dei botti, automi di latta si sfidano a colpi di mortaretti. Gioco d'arena in 3D per 2–4 giocatori, sullo stesso schermo o online, nel browser.» |
| `theme-color`, `color-scheme` | `#141b3a`, `dark`                                                                                                                                            |
| Open Graph                    | `og:type` website, `og:locale` it_IT, `og:site_name` e `og:title` «Miccia Corta», `og:description` uguale alla descrizione                                   |
| `og:image`, `og:url`          | Assenti: non c'è ancora un indirizzo pubblico (B-12 del [PRD](./PRD.md))                                                                                     |
| Favicon                       | Lo stesso SVG inline del gioco (§12.2), identico byte per byte                                                                                               |
| Script                        | Inline nel `<head>` (classe `js`); modulo `/src/main.ts` in fondo al `body`                                                                                  |

### 13.3 Font

| Pacchetto               | Pesi importati | Variabile CSS    | Pila completa                                        |
| ----------------------- | -------------- | ---------------- | ---------------------------------------------------- |
| `@fontsource/fredoka`   | 500, 600, 700  | `--font-body`    | `'Fredoka', 'Trebuchet MS', 'Segoe UI', sans-serif`  |
| `@fontsource/titan-one` | 400            | `--font-display` | `'Titan One', 'Fredoka', 'Trebuchet MS', sans-serif` |

- Gli import sono in `src/main.ts:1-4`; le variabili in `src/styles/tokens.css:27-28`, con gli stessi valori del gioco. Il gioco importa anche Fredoka 400 (§12.3), la pagina no.
- Pesi in uso: testo 500 (`base.css:22`), titoli display 400, pulsanti e nomi 600, valori e sigle 700; il dettaglio dei ruoli è nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §3.2.
- Nella build ogni sottoinsieme di caratteri ha il suo `woff2` e il suo `woff` (Fredoka: latin e hebrew; Titan One: latin e latin-ext); il CSS li dichiara tutti con `@font-face` e il browser scarica solo quelli che servono al testo della pagina.
- L'apertura aspetta Titan One al massimo 0,9 s prima di partire (§13.6).

### 13.4 Token, classi e animazioni CSS

I fogli sono in `src/styles/` e `src/main.ts` li importa in quest'ordine: `tokens.css`, `base.css`, `hero.css`, `play.css`, `players.css`, `online.css`, `arenas.css`, `closing.css`. `tokens.css` è una copia dei token del gioco (`apps/brm-game/src/app/styles/base.css`, §12.4): colori, font, `--ease-pop`, `--ring`, `--garland`. I ruoli dei colori sono nel [PRD di `brm-game`](./apps/brm-game/PRD.md) §3.1 e, per le aggiunte della pagina, nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §3.1.

Aggiunte della pagina:

| Token                          | Valore                                                                                                                                                                                                                                                               | Fonte                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `--cream-dim`, `--cream-faint` | `rgba(255, 244, 220, 0.8)`, `rgba(255, 244, 220, 0.14)`                                                                                                                                                                                                              | `tokens.css:38-39`                                                                                  |
| Scala del testo                | `--text-xs` 0,875rem, `--text-s` 1rem, `--text-m` 1,125rem (corpo, interlinea 1,55), `--text-l` 1,3125rem, `--text-xl` 1,5rem, `--text-2xl` 1,875rem, `--text-title` `clamp(2.25rem, 1.55rem + 2.9vw, 3.75rem)`, `--text-logo` `clamp(4rem, 1.9rem + 8.6vw, 9.4rem)` | `tokens.css:42-49`, `base.css:21-23`                                                                |
| Radice                         | Nessuna scala su `html`, a differenza del gioco: 1rem è la dimensione del testo del browser, 16 px di norma                                                                                                                                                          | `base.css:9-15`                                                                                     |
| Larghezze e spazi              | `--wrap` 72rem; `--gutter` `clamp(1.25rem, 0.6rem + 2.8vw, 3rem)`, 0,75rem fino a 22,5rem; `--section` `clamp(5rem, 3.2rem + 6vw, 8.5rem)`                                                                                                                           | `tokens.css:51-53`, `:59-63`                                                                        |
| `--bar-height`                 | 4rem; anche `scroll-padding-top: calc(var(--bar-height) + 1rem)`, così i titoli raggiunti da un'ancora restano sotto la barra                                                                                                                                        | `tokens.css:54`, `base.css:12`                                                                      |
| Raggi e ombre a gradino        | Foglio 1,75rem, `0 0.5rem 0 var(--night-deep)` più un'ombra morbida; pulsante 1,1rem (piccolo 0,85rem), `0 var(--lift) 0 var(--ink)` con `--lift` 0,35rem (piccolo 0,25rem)                                                                                          | `base.css:199-260`                                                                                  |
| Durate delle transizioni       | Pulsanti 110 ms; barra 220 ms; regole 250 ms (numero 300 ms); schede delle arene 150 ms; schemi della tastiera 200 ms                                                                                                                                                | `base.css:243`, `hero.css:226-236`, `play.css:356-380`, `arenas.css:144`, `players.css:138`, `:192` |
| Proprietà impostate a runtime  | `--cols`, `--rows` (griglia del campo); `--ms` (durata della fiamma, 500 ms) e `--origin` (punto di partenza dei bracci) dello scoppio; `--seat` del nastro del vincitore; `--seat`, `--seat-dark`, `--seat-light` dei posti; `--at` (punto del lampo sul palco)     | `src/board/view.ts:88-89`, `:253-269`, `:382`, `src/ui/decorate.ts:20-22`, `src/hero/hero.ts:319`   |
| z-index                        | Collegamento «Vai al contenuto» 100; barra 50; strati dell'apertura 0-2; nastro del risultato 3                                                                                                                                                                      | `base.css:76`, `hero.css:214`, `:15-31`, `:83`, `play.css:278`                                      |

Senza JavaScript i colori dei posti della sala d'attesa e della stanza d'esempio vengono da regole per `data-seat`, copiate da `SEATS` (`players.css:13-28`); le icone `data-icon`, vuote, non occupano spazio (`online.css`, `:empty`).

Stanza d'esempio (`online.css`): contorno `--cream-faint` su un velo crema al 3,5%, come la tastiera disegnata; codice in Titan One da `clamp(1.75rem, 1.4rem + 1.4vw, 2.4rem)` con spaziatura 0,3em su un'etichetta color scintilla, come `.mc-room__code` del gioco (`apps/brm-game/src/app/styles/screens.css`); posti della sala d'attesa rimpiccioliti (ritratto 3,3rem, altezza minima 5,4rem); «In rete» in `--ember-ink`, 600. Passi numerati con un contatore CSS su un tondo crema di 2,2rem con la cifra in inchiostro, l'inverso dei numeri delle regole.

Convenzione dei nomi delle classi:

- nessun prefisso (il gioco usa `mc-`); elementi con `__` (`.hero__stage`, `.field__status`), modificatori con `--` (`.button--primary`, `.cell--wall`);
- stati con `is-`: `is-shown` (barra), `is-lighting` (apertura), `is-lit` (regola), `is-burning`, `is-hurry`, `is-waiting`, `is-new`, `is-out`, `is-winner`, `is-refused` (campo), `is-tabbed`, `is-entering` (arene);
- l'ombreggiatura dei pavimenti del campo usa `data-tone`, lo schema puntato della tastiera `data-active` su `.keys`.

Keyframe:

| File         | Keyframe e durata                                                                                                                                                                                                                                                                                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `base.css`   | `ring` (anello di focus dei pulsanti, 1,1 s, infinito), `pop` (nuovi elementi del campo, 0,38 s)                                                                                                                                                                                                                                                                                    |
| `hero.css`   | `sizzle` (scintilla del logo, 0,36 s a scatti, infinito; anche la scintilla dei mortaretti, 0,3 s)                                                                                                                                                                                                                                                                                  |
| `play.css`   | `flicker` (casse in fiamme, 150 ms), `throb` (mortaretto acceso, 0,5 s; 0,18 s negli ultimi 48 tick), `beckon` (anello del mortaretto da accendere, 1,5 s), `knocked` (automa KO, 0,45 s), `hop` (vincitore, 0,55 s per 3 volte), `refuse` (mossa rifiutata, 0,42 s), `blast-across`, `blast-along`, `blast-core` (scoppio, `var(--ms)`), `ribbon-in` (nastro del risultato, 0,5 s) |
| `arenas.css` | `shot-in` (screenshot dell'arena scelta, 360 ms)                                                                                                                                                                                                                                                                                                                                    |

Con la Web Animations API, da TypeScript: scossone del campo 260 ms (`src/board/view.ts:231-245`), lampo sul palco 900 ms e sobbalzo del logo 420 ms (`src/hero/hero.ts:319-335`).

Media query:

| Condizione                                 | Effetto                                                                                                                                                                                                                                         | Dove                                                                             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `(max-width: 22.5rem)`                     | `--gutter` 0,75rem e margine interno del foglio del campo 0,5rem: caselle larghe almeno 24 px anche a 320 px                                                                                                                                    | `tokens.css:59-63`, `play.css:598-603`                                           |
| `(max-width: 25rem)`                       | La barra nasconde il nome del gioco e tiene solo «Gioca nel browser»                                                                                                                                                                            | `hero.css:284-288`                                                               |
| `(max-width: 40rem)`                       | Palco quadrato (`stage-square.webp`); riga di stato del campo alta almeno 5,8em; nome e frase dell'arena in colonna                                                                                                                             | `index.html` (`<source media>`), `play.css:606-611`, `arenas.css:98-106`         |
| `(max-width: 48rem)`                       | Tastiera disegnata nascosta: restano gli schemi scritti                                                                                                                                                                                         | `players.css:219-223`                                                            |
| `(max-width: 52rem)`, `(min-width: 52rem)` | Fino a 52rem collegamenti della barra nascosti; da 52rem, senza schede, ogni arena ha screenshot e testo affiancati                                                                                                                             | `hero.css:273-281`, `arenas.css:15-20`                                           |
| `(min-width: 62rem)`                       | Campo di prova (31rem) e regole affiancati; schede delle arene in una colonna di 15,5rem a sinistra, verticali; stanza d'esempio e passi del gioco online affiancati (1,5fr e 1fr), che sotto stanno uno sopra l'altro, larghi al massimo 42rem | `play.css:11-16`, `arenas.css:71-77`, `:118-125`, `online.css:10-26`             |
| `@container room (max-width: 27rem)`       | Posti della stanza d'esempio uno sotto l'altro invece che due per due; il contenitore è la stanza (`container: room / inline-size`)                                                                                                             | `online.css:138-142`                                                             |
| `(hover: none) and (pointer: coarse)`      | Mostra la nota sugli schermi touch nell'apertura                                                                                                                                                                                                | `hero.css:74-78`                                                                 |
| `(hover: hover)`                           | Anello sulla casella libera sotto il puntatore; l'anello del focus ha la precedenza                                                                                                                                                             | `play.css:93-100`                                                                |
| `(prefers-reduced-motion: reduce)`         | Animazioni a 0,01 ms e una sola iterazione, transizioni istantanee, niente scorrimento morbido; fiamme, anello del mortaretto da accendere e rifiuto restano visibili, fermi (`animation: none`)                                                | `base.css:298-310`, `play.css:574-587`                                           |
| `(forced-colors: active)`                  | `.field__frame` tiene la sua palette (`forced-color-adjust: none`); la scheda scelta prende `Highlight` e `HighlightText`                                                                                                                       | `play.css:590-595`, `arenas.css:162-169`                                         |
| `print`                                    | Niente collegamento «Vai al contenuto», barra, strati degli effetti, riga di stato e «Ricomincia», striscia delle schede; tutte le arene una sotto l'altra                                                                                      | `base.css:313-317`, `hero.css:291-297`, `play.css:613-617`, `arenas.css:197-209` |

### 13.5 Inventario dei moduli

Ingresso: `src/main.ts` importa i font e i fogli di stile, poi monta in ordine apertura, barra, campo di prova, icone della legenda, colori e ritratti dei posti, icone `data-icon`, tastiera e schede delle arene; ogni parte si salta in silenzio se il suo elemento non c'è (`src/main.ts:57-75`). Il campo riceve tre callback: `say` scrive la riga di stato, `rule` accende per 1600 ms (`RULE_GLOW`) la regola corrispondente con `is-lit`, `started` mostra «Ricomincia». La composizione è descritta nel [SDD](./SDD.md) §5.2. Nessun modulo importa da `apps/brm-game`.

| Cartella              | Moduli                                         | Scopo                                                                                                                                                                                                                                                                                                                                           |
| --------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/`                | `main.ts`                                      | Avvio e composizione                                                                                                                                                                                                                                                                                                                            |
| `src/content/`        | `game.ts`                                      | Dati copiati dal gioco: `TICK_RATE`, `RULES`, `PICKUP_KINDS`, `LOOT`, `PICKUPS`, `SEATS`, `ARENAS`, `findArena`. Fonti nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §5                                                                                                                                                                         |
| `src/board/`          | `sim.ts`, `bot.ts`, `practice.ts`, `view.ts`   | Simulazione pura del campo di prova, senza DOM né orologio (`createField`, `placeCharge`, `stepField`, `isBusy`, `lootQuota`); avversari del computer (`botMove`, `dangerMap`); pianta, densità, primo seme e posto del visitatore; vista nel DOM: griglia, automi che camminano, effetti, tastiera e pad touch, messaggi, nastro del risultato |
| `src/hero/`           | `hero.ts`                                      | Apertura: miccia lunga che brucia, fuochi d'artificio, lampo, sobbalzo del logo                                                                                                                                                                                                                                                                 |
| `src/fx/`             | `particles.ts`                                 | Particelle su Canvas 2D (forme `glow`, `streak`, `chip`; gravità, attrito, scie); ciclo `requestAnimationFrame` che si ferma quando non ci sono particelle; ridimensionamento con `ResizeObserver` e al cambio di `devicePixelRatio`                                                                                                            |
| `src/arenas/`         | `miniMap.ts`, `tabs.ts`                        | Mini mappe SVG delle arene (copiate dal gioco); schede ARIA delle arene                                                                                                                                                                                                                                                                         |
| `src/players/`        | `keyboard.ts`                                  | Tastiera italiana ISO in SVG con i quattro schemi; puntando uno schema gli altri si attenuano                                                                                                                                                                                                                                                   |
| `src/ui/`             | `art.ts`, `bar.ts`, `decorate.ts`, `motion.ts` | SVG copiati dal gioco (icone dei potenziamenti, icona «In rete», ritratti degli automi, cassa, mortaretto con miccia); barra in alto con `IntersectionObserver` sul pulsante dell'apertura; colori e ritratti dei posti, icone della legenda, icone `data-icon` (`decorateIcons`); `reducedMotion()`                                            |
| `src/styles/`         | otto fogli                                     | §13.4                                                                                                                                                                                                                                                                                                                                           |
| `src/assets/screens/` | otto WebP                                      | §13.8                                                                                                                                                                                                                                                                                                                                           |
| `tests/`              | `board-sim.test.ts`                            | 38 test Vitest della simulazione del campo e dei suoi avversari (§13.7)                                                                                                                                                                                                                                                                         |
| `scripts/`            | `screens.mjs`                                  | Rigenera gli screenshot (§13.8)                                                                                                                                                                                                                                                                                                                 |

Il codice non contiene `TODO`, `FIXME`, `HACK` né `XXX`.

### 13.6 Parametri del campo di prova e dell'apertura

**Regole copiate dal gioco** (`src/content/game.ts`, valori del §12.6):

| Costante                                        | Valore                                                  | Significato                                                                 |
| ----------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------- |
| `TICK_RATE`                                     | 60                                                      | Passi al secondo                                                            |
| `RULES.fuseTicks`                               | 144 (2,4 s)                                             | Miccia                                                                      |
| `RULES.flameTicks`                              | 30 (0,5 s)                                              | Durata di una fiamma e di una cassa che brucia                              |
| `RULES.chainTicks`                              | 5                                                       | Ritardo di una carica raggiunta da una fiamma; una carica spenta si accende |
| `RULES.range`                                   | 2                                                       | Gittata, come a inizio round nel gioco                                      |
| `RULES.roundEndTicks`                           | 90 (1,5 s)                                              | Tolleranza prima della fine del round                                       |
| `RULES.baseSpeed`, `speedStep`, `maxSpeedLevel` | 3,6 caselle/s, +0,4 per livello, 5 livelli              | Velocità di camminata e Molla carica                                        |
| `RULES.startBombs`, `maxBombs`                  | 1, 8                                                    | Mortaretti sul campo per automa, all'inizio e al massimo                    |
| `RULES.maxRange`                                | 9                                                       | Gittata massima con Polvere extra                                           |
| `RULES.shieldInvulnTicks`                       | 72 (1,2 s)                                              | Invulnerabilità dopo che lo scudo ha preso uno scoppio                      |
| `LOOT.crateShare`                               | 0,42                                                    | Quota delle casse con un potenziamento                                      |
| `LOOT.weights`                                  | bomb 30, range 30, speed 18, kick 8, pierce 6, shield 8 | Ripartizione a resti maggiori                                               |

**Campo** (`src/board/practice.ts`, `src/board/sim.ts`, `src/board/view.ts`):

| Costante o parametro | Valore                                                                                                                                                                                                                                                                                                                                                                                                                                        | Fonte                           |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `PRACTICE_LAYOUT`    | 11 × 11 con la notazione delle arene del gioco (§12.6), più una lettera minuscola per una cassa che nasconde quel potenziamento (`r` = Polvere extra, al centro). Automi negli angoli (`1` Rosso in alto a sinistra, `3` Giallo in alto a destra, `4` Verde in basso a sinistra, `2` Blu in basso a destra)                                                                                                                                   | `practice.ts:9-21`              |
| `PLAYER_SEAT`        | 0: il visitatore guida Rosso, gli altri tre sono del computer                                                                                                                                                                                                                                                                                                                                                                                 | `practice.ts:30`                |
| `PRACTICE_DENSITY`   | 0,5 (le arene del gioco vanno da 0,68 a 0,76)                                                                                                                                                                                                                                                                                                                                                                                                 | `practice.ts:24`                |
| `FIRST_SEED`         | 7; ogni nuovo round e ogni «Ricomincia» usano il seme successivo                                                                                                                                                                                                                                                                                                                                                                              | `practice.ts:27`, `view.ts:483` |
| Generatore           | mulberry32 con `(floor(seed) ^ 0x9e3779b9) >>> 0`, come `seedRng` del gioco; i tipi dei potenziamenti, nel loro ordine fisso, vanno alle casse in ordine mescolato: stessa pianta, densità e seme danno le stesse casse e gli stessi potenziamenti del gioco                                                                                                                                                                                  | `sim.ts:159`, `:211-270`        |
| Movimento            | Da casella a casella, `speedOf` = (3,6 + 0,4 × livello) / 60 caselle per tick; l'automa sta sulla casella più vicina (`standingCell`); ci si ferma o si torna indietro a metà, una svolta riporta al centro più vicino; muri, casse (anche in fiamme) e mortaretti bloccano, tranne il proprio finché non ci si scende (`passThrough`); gli automi non si scontrano. Gli automi del computer si fermano a ogni centro di casella per decidere | `sim.ts:330`, `:364-392`        |
| Mortaretti           | Uno per automa all'inizio, sulla casella dove sta; ogni carica ha gittata e punta di ferro di chi la piazza. Un mortaretto in più, Polvere extra, Molla carica, Punta di ferro e Scudo di latta funzionano come nel gioco; il Calcione si raccoglie ma non fa nulla                                                                                                                                                                           | `sim.ts:399-447`                |
| Avversari            | Mappa del pericolo con le catene (`dangerMap`); fuga verso la casella sicura più vicina; mortaretto solo con via di fuga, saltato con probabilità 0,35 (`HESITATE`); pausa di 12–40 tick con probabilità 0,12 (`IDLE_CHANCE`); ricerca fino a 14 caselle (`HORIZON`)                                                                                                                                                                          | `bot.ts:34-41`, `:54-160`       |
| Comandi              | WASD (per `code`, vale su ogni layout) e frecce; Spazio e Invio piazzano, senza ripetizione; Alt, Meta e Ctrl lasciano passare il tasto al browser; pad touch con `(hover: none) and (pointer: coarse)`, tasti tenuti con la cattura del puntatore                                                                                                                                                                                            | `view.ts:65-82`, `:678-740`     |
| Fine del round       | Quando restano al più min(1, automi − 1) automi, o appena l'automa del visitatore è fuori, dopo `roundEndTicks`; con il round finito (`over`) `isBusy()` è falso                                                                                                                                                                                                                                                                              | `sim.ts:609-628`, `:634-643`    |
| Passo                | 1/60 s, guidato da `requestAnimationFrame`; buco massimo recuperato tra due frame `MAX_GAP` 0,1 s; il ciclo parte alla prima mossa e si ferma a fine round o con il campo fuori dallo schermo                                                                                                                                                                                                                                                 | `view.ts:30-32`, `:651`         |
| `RESET_DELAY`        | 3200 ms tra il risultato e il nuovo round                                                                                                                                                                                                                                                                                                                                                                                                     | `view.ts:34`                    |
| `HURRY_TICKS`        | 48 (0,8 s): sotto questa soglia la miccia trema più in fretta (`is-hurry`)                                                                                                                                                                                                                                                                                                                                                                    | `view.ts:37`                    |
| Scossone             | 260 ms, ampiezza 2,5 px per unità di forza                                                                                                                                                                                                                                                                                                                                                                                                    | `view.ts:314-328`               |
| Particelle           | Per scoppio 16 strisce; 7 braci quando una cassa prende fuoco, 12 schegge quando è distrutta; sbuffo di 10 particelle per un potenziamento distrutto, di 8 per uno raccolto, di 12 per uno scudo perso, di 14 per un automa KO; niente particelle con movimento ridotto                                                                                                                                                                       | `view.ts:330-444`               |
| Rifiuto              | Classe `is-refused` per 450 ms                                                                                                                                                                                                                                                                                                                                                                                                                | `view.ts:446-454`               |

**Apertura** (`src/hero/hero.ts`, `src/fx/particles.ts`):

| Costante o parametro | Valore                                                                                                                      | Fonte                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Condizioni           | Parte solo se il logo è in vista al caricamento e dopo l'attesa del font, e se non è chiesto meno movimento; una volta sola | `hero.ts:108-115`                       |
| Attesa del font      | Titan One, al massimo 900 ms                                                                                                | `hero.ts:100-111`                       |
| `BURN_DELAY`         | 450 ms tra la comparsa della miccia lunga e la partenza della scintilla                                                     | `hero.ts:28`                            |
| `BURN_SPEED`         | 560 px/s, con la durata limitata tra `BURN_MIN` 1,1 s e `BURN_MAX` 2,1 s                                                    | `hero.ts:24-26`                         |
| `ROCKET_CLIMB`       | 0,62 s: i razzi partono con questo anticipo sull'arrivo della scintilla al logo                                             | `hero.ts:30`                            |
| Razzi                | 5, o 3 se l'apertura è larga meno di 640 px; uno ogni 240 ms; nei colori dei quattro posti                                  | `hero.ts:222-245`                       |
| Scoppio di un razzo  | 78 particelle (56 sotto i 640 px) più 18 di brillantini bianchi                                                             | `hero.ts:281-310`                       |
| Lampo e sobbalzo     | Lampo caldo sul palco 900 ms; sobbalzo del logo 420 ms con `--ease-pop`, al primo scoppio                                   | `hero.ts:319-335`                       |
| Particelle           | Passo massimo 1/30 s; rapporto di pixel del canvas al massimo 1,5 nell'apertura (2, il predefinito, nel campo di prova)     | `particles.ts:43`, `:56`, `hero.ts:174` |

### 13.7 Configurazione di Vite e Vitest

Un solo file, `vite.config.ts`, con `defineConfig` di `vitest/config`:

| Opzione            | Valore               | Effetto                                                                         |
| ------------------ | -------------------- | ------------------------------------------------------------------------------- |
| `base`             | `'./'`               | Percorsi relativi, come nel gioco: la build funziona anche da una sottocartella |
| `plugins`          | `gameUrl()`          | Scrive `VITE_GAME_URL` al posto di ogni `%GAME_URL%` di `index.html` (sotto)    |
| `build.target`     | `'es2022'`           |                                                                                 |
| `test.include`     | `tests/**/*.test.ts` |                                                                                 |
| `test.environment` | `node`               | Si prova solo la simulazione del campo, che non tocca il DOM                    |

Il plugin `gameUrl()` (nome `brm-web:game-url`) legge `VITE_GAME_URL` da `config.env` in `configResolved`: variabile d'ambiente o file `.env*` dell'app. Vuota o assente, vale `http://localhost:3040/` (in produzione la imposta `.env.production`, §11); altrimenti deve essere un URL assoluto (`new URL()`), o dev server e build si fermano con l'errore `VITE_GAME_URL is not an absolute URL`. In `transformIndexHtml` scrive il valore normalizzato (`href`) con `&` e `"` sostituiti da `&amp;` e `&quot;`, passando una funzione a `replaceAll`, così sequenze come `$&` nell'indirizzo non diventano modelli di sostituzione. Vale nel dev server e nella build; il JavaScript della pagina non legge la variabile.

Porte: `dev` e `preview` usano la 3041 con `--strictPort` (§5). Non c'è `chunkSizeWarningLimit`: il JavaScript è di circa 39 kB. Le cache di Vite e Vitest stanno in `node_modules/.vite`. Output della build: `dist/`, 27 file: `index.html`, un JavaScript (`index-*.js`), un CSS (`index-*.css`), 16 file di font e gli 8 screenshot; tutti tranne `index.html` hanno l'hash nel nome.

Test (`tests/board-sim.test.ts`, 26): parità con il gioco di casse e potenziamenti (Orto Stretto, seme 2026), lettura della pianta, caselle sempre libere, determinismo, quota e ripartizione dei potenziamenti, bracci dello scoppio, tempi della miccia e delle fiamme, muri, casse che bruciano e lasciano il potenziamento, cassa in fiamme non riaccesa, potenziamento distrutto, tempi della catena, mortaretto da accendere acceso da una fiamma, rifiuti, limite di tre mortaretti (anche per quello da accendere), vincitore, pareggio, tolleranza di fine round, `isBusy()` falso a round finito. Nessun `.skip`, `.todo` od `.only`.

### 13.8 Screenshot e verifiche

**Screenshot del gioco** (`src/assets/screens/`). Pesi in kB da 1000 byte, come li riporta Vite:

| File                                                                                                                                                                            | Pixel       | Peso       | Uso                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `stage-wide.webp`                                                                                                                                                               | 2400 × 1000 | 328 kB     | Palco dell'apertura da 40rem in su: Piazza Grande con la camera orbitante della schermata del titolo; `fetchpriority="high"` |
| `stage-square.webp`                                                                                                                                                             | 1200 × 1200 | 205 kB     | Palco dell'apertura sotto i 40rem (`<source media="(max-width: 40rem)">`), lo stesso momento più vicino                      |
| `arena-piazza-grande.webp`, `arena-orto-stretto.webp`, `arena-molo-lungo.webp`, `arena-fontana-vecchia.webp`, `arena-tetti-e-comignoli.webp`, `arena-parco-delle-lucciole.webp` | 1600 × 900  | 173–208 kB | Una per arena, con la camera di gioco; `loading="lazy"`                                                                      |

In tutto circa 1,68 MB; le sei immagini delle arene si caricano solo quando servono, perché è visibile solo la scheda scelta.

Come nascono le immagini (renderer vero del gioco, round con seme fisso, momento dopo uno scoppio, copia PNG in `apps/brm-game/.shots/landing/`) è descritto nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §6. Dettagli tecnici: `scripts/screens.mjs` gira come `--script` di `apps/brm-game/scripts/shot.mjs` (§12.11) e pilota `apps/brm-game/dev/render-sandbox.html` con l'API `window.__sandbox`; durante il round gli automi sono invulnerabili e tornano vulnerabili nell'ultimo tick, gli scudi sono tolti perché la bolla non copra l'automa; il fotogramma, disegnato al doppio, è ridotto e codificato nella pagina con `toDataURL('image/webp')`, qualità 0,82 (0,86 per i due palchi, 0,78 per Parco delle Lucciole). Su un'altra GPU i pixel possono variare di poco. Lo script dipende da campi privati del renderer (PN-10).

| Cosa              | Comando                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tutte, circa 40 s | `pnpm --filter brm-web screens`                                                                                                                               |
| Solo alcune       | Da `apps/brm-game`: `node scripts/shot.mjs --url "dev/render-sandbox.html?paused=1&only=stage-wide,arena-molo-lungo" --script ../brm-web/scripts/screens.mjs` |

Ogni esecuzione lascia una cartella di cache in `apps/brm-game/node_modules/.vite-shot/` (PN-11).

**Pesi della build** (`pnpm build:brm-web`, 2026-12-15): `dist/index.html` 25,6 kB; JavaScript 46,8 kB (17,1 kB gzip secondo Vite); CSS 58,5 kB (26,6 kB gzip), in gran parte le regole `@font-face` di tutti i sottoinsiemi dei font; i file dei font, `woff2` e `woff` per sottoinsieme; gli 8 WebP.

**Verifiche nel browser**, fatte a mano il 2026-12-14 con screenshot in Chrome:

| Cosa           | Dettaglio                                                                                                                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Larghezze      | 320, 360, 375, 390 e 414 px come schermi touch (390 × 844 a 2×), 1024 × 768, 1440 × 900                                                                                                                                      |
| Modalità       | Movimento ridotto, colori forzati, stampa, senza JavaScript, apertura da un collegamento a un'arena                                                                                                                          |
| Parti guardate | Miccia che brucia e fuochi dell'apertura; campo di prova (camminata con tastiera e pad touch, avversari, scoppio, casse, potenziamenti, KO, nastro del risultato); tastiera puntata; schede delle arene con mouse e tastiera |
| Esito          | Nessun errore né avviso di console                                                                                                                                                                                           |
| Non fatto      | Test automatici della pagina nel browser (ha test solo la simulazione del campo), analisi con axe o Lighthouse, prove in Firefox e Safari (B-15 del [PRD](./PRD.md))                                                         |

Il 2026-12-15 la sezione «Gioca online», con apertura, barra e invito finale che ne parlano, è stata guardata allo stesso modo, in sviluppo e sulla build di produzione: larghezze 320, 375, 768, 992, 1280 e 1440 px; senza JavaScript, colori forzati e stampa. Nessun errore di console né scorrimento orizzontale; il link d'invito della build (`https://brm-game.vercel.app/?stanza=KPQR`) va a capo a 320 px; i quattro collegamenti della barra entrano da 860 px, sotto i 52rem la barra li nasconde come prima.

## 14. Pacchetti condivisi

| Pacchetto                 | Export                                                | Usato da                                                                        | Dettaglio                                              |
| ------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `@repo/eslint-config`     | `./base` (`config`), `./vite` (`viteConfig`)          | `apps/brm-game/eslint.config.mjs` e `apps/brm-web/eslint.config.mjs` (`./vite`) | §9.1; note d'uso in `packages/eslint-config/README.md` |
| `@repo/typescript-config` | `base.json`, `vite.json` (file JSON, senza `exports`) | `apps/brm-game/tsconfig.json` e `apps/brm-web/tsconfig.json` (`vite.json`)      | §8.1                                                   |

Entrambi sono sorgenti di configurazione: nessuna build, nessuno script, nessun test. `@repo/typescript-config` non dichiara dipendenze né `engines`; il suo `package.json` contiene `license: MIT` e `publishConfig.access: public`, senza effetto perché il pacchetto è privato. Non esiste un pacchetto di codice condiviso: il codice del gioco è in `apps/brm-game/src/`, quello della landing page in `apps/brm-web/src/`, e le due app non si importano a vicenda (i dati del gioco che servono alla pagina sono copiati, §13.5; il perché nel [SDD](./SDD.md) §7.1).

## 15. Script di pulizia

`scripts/clean.mjs` riporta il repository allo stato che precede `pnpm install`. Usa solo le API di Node.js, così funziona anche senza `node_modules`. Cerca le cartelle e i file da rimuovere percorrendo tutto il repository, senza un elenco di app: copre quindi anche `apps/brm-web` (`node_modules`, `.turbo`, `dist`) senza modifiche allo script.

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
- `.shots`, gli screenshot di `scripts/shot.mjs`, non è mai toccata; gli screenshot della landing page in `apps/brm-web/src/assets/screens/` sono sorgenti e non sono tra i percorsi rimossi.
- `pnpm store prune` agisce sullo store globale di pnpm, condiviso con altri progetti della macchina. Se il prune esce con un codice diverso da 0 lo script lo ritenta una volta (su Windows lo shim `pnpm.cmd` esce con 1 anche quando il prune ha fatto il lavoro), poi riscarica la copia di pnpm fissata in `packageManager`, che il prune rimuove (`scripts/clean.mjs:166-211`). Un prune fallito produce un avviso, non un errore.
- Le rimozioni fallite, di solito per file aperti da un dev server o dall'editor, sono elencate ed escono con codice 1.

## 16. Strumenti per agenti AI ed editor

| Elemento                                            | Contenuto                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`                                         | Regole per gli agenti: fonte unica. In coda ha il blocco `turborepo-agent-rules`, gestito da `turbo`                                                                                                                                                                                                                                                                                                                                          |
| `CLAUDE.md`                                         | Importa `AGENTS.md` (`@AGENTS.md`)                                                                                                                                                                                                                                                                                                                                                                                                            |
| `apps/brm-game/AGENTS.md`, `apps/brm-web/AGENTS.md` | Istruzioni specifiche di ciascuna app e rimando ad `AGENTS.md`; interamente manuali, nessun blocco gestito                                                                                                                                                                                                                                                                                                                                    |
| `.agents/skills/`, `.claude/skills/`                | Due skill, copiate senza modifiche: `turborepo` da `vercel/turborepo`; `frontend-design` da `anthropics/skills` (ultima modifica upstream: commit `41bbe19`, 2026-09-03), con la sua licenza Apache 2.0 in `LICENSE.txt`                                                                                                                                                                                                                      |
| `skills-lock.json`                                  | Sorgente, percorso di `SKILL.md` e hash di ogni skill. L'hash di `frontend-design` è quello che la CLI `skills` 1.5 calcola su un clone del repository: SHA-256 di percorso e contenuto di ogni file, con fine riga LF                                                                                                                                                                                                                        |
| `.claude/settings.json`                             | Variabile `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE=1`; plugin `frontend-design@claude-plugins-official` attivo (PN-09)                                                                                                                                                                                                                                                                                                                             |
| `.vscode/settings.json`                             | `js/ts.tsdk.path` = `node_modules\typescript\lib` (PN-06); colori di Peacock da `#ff5a3c`, il rosso della carica nella favicon; `folder-path-color`: A1 `apps/brm-game`, A2 `apps/brm-web` (giallo), P1 `packages/eslint-config`, P2 `packages/typescript-config`; opzioni di Terminal Keeper                                                                                                                                                 |
| `.vscode/sessions.json`                             | Sessioni di terminale di Terminal Keeper, in sei gruppi: `default` (tra gli altri, i dev server delle due app), `root` (installazione, aggiornamenti, pnpm e turbo), `clean` (le quattro varianti di §15), `git` (utente e remote), `BRM-GAME` (dev, build, preview, test, check-types, lint, shot), `BRM-WEB` (dev, build, preview, test, check-types, lint, screens, cartella dell'app; terminali in ciano, quelli di `BRM-GAME` in giallo) |
| `.gitignore`                                        | Esclude `.mcp.json` e `.vercel`                                                                                                                                                                                                                                                                                                                                                                                                               |

## 17. Stato delle verifiche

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

Dopo l'aggiunta di `brm-web`, sempre il 2026-12-14:

| Verifica      | Comando                                     | Esito                                                                                                                                                                                                |
| ------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Installazione | `pnpm install`, `pnpm why -r vite`          | `pnpm-lock.yaml` aggiornato con le nuove voci del catalog e il workspace `brm-web`; Vite risolto a una sola versione, 8.4.2                                                                          |
| Type check    | `pnpm check-types`                          | Verde in `brm-game` e `brm-web`                                                                                                                                                                      |
| Test          | `pnpm test`                                 | `brm-web`: 1 file, 38 test superati. `brm-game`: invariato, 39 file superati più 1 saltato, 898 test superati più 8 saltati                                                                          |
| Lint          | `pnpm lint`                                 | `brm-web`: 0 problemi. `brm-game`: 0 errori, i 4 avvisi preesistenti (PN-01)                                                                                                                         |
| Build         | `pnpm build:brm-web`                        | Verde; pesi dei file in §13.8                                                                                                                                                                        |
| Formattazione | `pnpm exec prettier --check` sui file nuovi | Verde                                                                                                                                                                                                |
| Nel browser   | Screenshot della pagina controllati a mano  | Nessun errore né avviso di console; larghezze, modalità e casi provati in §13.8                                                                                                                      |
| Non eseguito  | —                                           | Nessun test automatico della pagina nel browser (solo la simulazione del campo di prova ha test), nessuna analisi con axe o Lighthouse, nessuna prova in Firefox o Safari (B-15 del [PRD](./PRD.md)) |

Dopo il gioco online, sempre il 2026-12-14:

| Verifica             | Comando                                                                                                                                                               | Esito                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type check           | `pnpm check-types`                                                                                                                                                    | Verde in `brm-game`, compreso `server/`, e in `brm-web`                                                                                                                                                                                                                                                                                                                                                   |
| Test                 | `pnpm test`                                                                                                                                                           | `brm-game`: 44 file superati più 1 saltato (45); 950 test superati più 8 saltati (958). I nuovi sono in `tests/net/` (protocollo, relay, sessione, due computer in lockstep su WebSocket veri) e in `tests/app/room.test.ts`. `brm-web`: invariato, 38 test                                                                                                                                               |
| Lint                 | `pnpm lint`                                                                                                                                                           | 0 errori, i 4 avvisi preesistenti (PN-01)                                                                                                                                                                                                                                                                                                                                                                 |
| Build                | `pnpm build:brm-game`                                                                                                                                                 | Verde: 23 file in `dist`; `index-*.js` 851,29 kB (gzip 236,54 kB), `index-*.css` 69,08 kB (gzip 31,56 kB)                                                                                                                                                                                                                                                                                                 |
| Server del gioco     | `node server/start.mjs` con `PORT=0`, poi anche con `RELAY_ONLY=1`                                                                                                    | Pagina 200 compressa e `no-cache`; asset `immutable` e 304 con l'`ETag`; 404 per un file mancante e per un percorso fuori da `dist/`; 405 per `POST`. Il relay crea una stanza, fa entrare un secondo computer anche da `/sub/folder/net`, rifiuta un'altra versione del protocollo e gli upgrade su altri percorsi. Con `RELAY_ONLY` la pagina dà 404 e il relay risponde. Chiusura pulita con `SIGTERM` |
| Server via Turborepo | `pnpm serve:brm-game` con `PORT=3047`                                                                                                                                 | Turborepo esegue la build e poi `node server/start.mjs`, che stampa anche gli indirizzi della rete locale; pagina 200 e il relay su `/net` crea una stanza                                                                                                                                                                                                                                                |
| Relay in Vite        | `vite` e `vite preview` su una porta libera                                                                                                                           | Pagina 200; il relay su `/net` crea una stanza                                                                                                                                                                                                                                                                                                                                                            |
| Flussi nel browser   | `apps/brm-game/scripts/shot.mjs` con i 18 flussi di `dev/app-flows/`, compreso `online.mjs` (due pagine giocano la stessa partita attraverso il relay del dev server) | Tutti verdi. Dopo la formattazione del codice rieseguiti `online`, `full-match`, `rounds`, `dev/input-flows/smoke.mjs` e `dev/render-flows/contract.mjs`: verdi                                                                                                                                                                                                                                           |
| Formattazione        | `pnpm format:check`                                                                                                                                                   | Verde                                                                                                                                                                                                                                                                                                                                                                                                     |
| Non eseguito         | —                                                                                                                                                                     | Nessuna partita fra computer diversi su una rete vera, né con ritardo o perdita di pacchetti simulati (i flussi aprono più pagine sullo stesso computer); nessuna prova in Firefox o Safari                                                                                                                                                                                                               |

Dopo la configurazione del relay per Render, il 2026-12-15, con Node.js 24.16.0 e Docker Desktop 29.10.1:

| Verifica                 | Comando                                                                                                                                | Esito                                                                                                                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type check               | `pnpm check-types`                                                                                                                     | Verde                                                                                                                                                                                                                                     |
| Test                     | `pnpm test`                                                                                                                            | Invariati: `brm-game` 44 file superati più 1 saltato (45), 950 test superati più 8 saltati; `brm-web` 1 file, 38 test                                                                                                                     |
| Lint                     | `pnpm lint`                                                                                                                            | 0 errori, i 4 avvisi preesistenti (PN-01)                                                                                                                                                                                                 |
| Formattazione            | `pnpm format:check`                                                                                                                    | Verde                                                                                                                                                                                                                                     |
| Dipendenze di produzione | `pnpm install --frozen-lockfile --prod --filter brm-game --ignore-scripts` su una cartella con i soli manifest, `.npmrc` e il lockfile | 4 pacchetti (`ws`, `three` e i due font), 24 MB: gli altri workspace non servono                                                                                                                                                          |
| Relay senza Docker       | `node server/start.mjs` con `RELAY_ONLY=1` in quella cartella, più `server/` e `src/`                                                  | `/healthz` 200 con `no-store`, anche in `HEAD`; pagina 404; stanza creata, anche da un percorso in una sottocartella; versione diversa rifiutata; upgrade su altri percorsi rifiutati; chiusura con `SIGTERM`                             |
| Immagine                 | `docker build -f apps/brm-game/Dockerfile .`                                                                                           | Verde: 276 MB, Node 24.24.0, utente `node`; in `apps/brm-game` solo `node_modules`, `package.json`, `server/` e `src/`                                                                                                                    |
| Contesto della build     | Build di prova che copia tutto il contesto, con lo stesso `Dockerfile.dockerignore`                                                    | Arrivano solo i file elencati, 1,2 MB, senza `node_modules`                                                                                                                                                                               |
| Relay nel container      | `docker run -p 10010:10000`, poi uno script che parla col relay via WebSocket                                                          | `/healthz` 200, 404 fuori dal relay; stanza creata, codice scritto in minuscolo accettato, versione diversa rifiutata; partita fra due computer: primo frame dopo 3239 ms, poi 62 tick nel secondo successivo; uscita comunicata (`gone`) |
| Flusso nel browser       | `apps/brm-game/scripts/shot.mjs` con `dev/app-flows/online.mjs` e `VITE_NET_URL=ws://127.0.0.1:10010/net`                              | Verde in 24 s, nessun errore; a container fermo lo stesso flusso fallisce (`ERR_CONNECTION_REFUSED`): le pagine usavano il relay del container                                                                                            |
| Non eseguito             | —                                                                                                                                      | Nessun servizio vero su Render: Blueprint, controllo di salute, `wss://` dietro HTTPS e risveglio del piano gratuito non sono provati; nessuna partita fra computer diversi                                                               |

Dopo la scelta dei comandi dei posti, il 2026-12-15, con Node.js 24.16.0 e Chrome 159:

| Verifica           | Comando                                                                                                                                                               | Esito                                                                                                                                                                                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type check         | `pnpm check-types`                                                                                                                                                    | Verde in `brm-game`, compreso `server/`, e in `brm-web`                                                                                                                                                                                                                                             |
| Test               | `pnpm test`                                                                                                                                                           | `brm-game`: 44 file superati più 1 saltato (45), 967 test superati più 8 saltati; i 17 nuovi provano la riga dei comandi, il giro dei dispositivi, il posto in attesa del controller e il messaggio `device` in sala d'attesa, stanza, protocollo e relay. `brm-web`: invariato, 38 test            |
| Lint               | `pnpm lint`                                                                                                                                                           | 0 errori, i 4 avvisi preesistenti (PN-01)                                                                                                                                                                                                                                                           |
| Formattazione      | `pnpm format:check`                                                                                                                                                   | Verde                                                                                                                                                                                                                                                                                               |
| Flussi nel browser | `apps/brm-game/scripts/shot.mjs` con i 19 flussi di `dev/app-flows/`, compreso il nuovo `seat-controls.mjs`, e `tour.mjs` a 1024×600, 1280×720, 1920×1080 e 2560×1080 | Tutti verdi, nessun errore di console. `qa-multiplayer`, `qa-screens` e `tour` aggiornati per la riga dei comandi, che il cursore attraversa sotto il posto di un giocatore. «Tastiera · Tastierino», il nome più lungo, lascia fra le frecce del posto almeno 6 px per lato da 800×600 a 2560×1080 |
| Non eseguito       | —                                                                                                                                                                     | Nessuna prova con controller veri né fra computer diversi: i controller sono finti (`installFakePads`) e la stanza ha due pagine dello stesso browser                                                                                                                                               |

Dopo le voci del gioco online, il 2026-12-15, con Node.js 24.16.0 e Chrome 159:

| Verifica           | Comando                                                                                                                                                       | Esito                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Type check         | `pnpm check-types`                                                                                                                                            | Verde in `brm-game`, compreso `server/`, e in `brm-web`                                                                                                                                                                                                                                                                                                                              |
| Test               | `pnpm test`                                                                                                                                                   | `brm-game`: 47 file superati più 1 saltato (48), 999 test superati più 8 saltati; i 32 nuovi provano la codifica μ-law e i pacchetti delle voci, ricampionamento, porta del parlato e ascolto (`tests/voice/dsp.test.ts`), il messaggio `mic` e l'inoltro delle voci nel relay, invio e ricezione nella sessione, la chat vocale muta e `voiceVolume`. `brm-web`: invariato, 38 test |
| Lint               | `pnpm lint`                                                                                                                                                   | 0 errori, i 4 avvisi preesistenti (PN-01)                                                                                                                                                                                                                                                                                                                                            |
| Build              | `pnpm build:brm-game`                                                                                                                                         | Verde: `index-*.js` 870,26 kB (gzip 242,99 kB), `index-*.css` 72,49 kB (gzip 32,06 kB)                                                                                                                                                                                                                                                                                               |
| Formattazione      | `pnpm format:check`                                                                                                                                           | Verde                                                                                                                                                                                                                                                                                                                                                                                |
| Relay con Node     | `node server/start.mjs` con `RELAY_ONLY=1`, poi uno script con due client WebSocket                                                                           | `/healthz` 200; versione 2 rifiutata; prima del `mic` nessuna voce inoltrata; dopo, l'altro computer vede il microfono acceso e riceve 10 pacchetti su 10, identici, con l'id `p1` davanti (324 byte); chi parla non riceve la propria voce; un pacchetto di 100 byte è scartato; di 400 pacchetti mandati di colpo ne passano 100                                                   |
| Flussi nel browser | `apps/brm-game/scripts/shot.mjs` con i 20 flussi di `dev/app-flows/`, compreso il nuovo `voice.mjs`, e `tour.mjs` a 1024×600, 1280×720, 1920×1080 e 2560×1080 | Tutti verdi, nessun errore di console. `voice.mjs` verde anche a 800×600, 1024×600, 1920×1080 e 2560×1080: il microfono finto di Chrome passa da una pagina all'altra, nella stanza e in partita. `menus`, `qa-settings` e `rounds` aggiornati per la riga «Voci» delle impostazioni, `online` per la voce del microfono nella pausa                                                 |
| Non eseguito       | —                                                                                                                                                             | Nessuna prova con un microfono vero, con altoparlanti veri (eco) né fra computer diversi: la voce è il bip del microfono finto, fra due pagine dello stesso browser; nessuna prova in Firefox o Safari; nessun relay su Render (B-16)                                                                                                                                                |

Il torneo tra CPU (`tests/bot/tournament.test.ts`) non è stato eseguito: parte solo con `VITE_BOT_TOURNAMENT` (§12.11). Non esiste un'integrazione continua (PN-05).

## 18. Rilascio

Gioco e landing page sono pubblicati su Vercel. Per il relay del gioco online il repository contiene la configurazione di Render, ma il servizio non è ancora creato: fino ad allora, in produzione, «Gioca online» non trova il relay. Il repository è su GitHub (remote `origin`, `devotronico/progetto-brm`), da cui Vercel e Render prendono il codice. La configurazione di Vercel sta nelle impostazioni dei progetti, non nel repository (nessun `vercel.json`, nessuna cartella `.vercel`); quella di Render è in `render.yaml`. Non c'è un workflow in `.github/` (PN-05).

| Parte                                            | Dove                                                                         | Configurazione                                                                                                                                                                                                    |
| ------------------------------------------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gioco (`apps/brm-game`)                          | Progetto Vercel `progetto-brm-game`: https://brm-game.vercel.app             | Cartella `apps/brm-game`, preset Vite, che esegue lo script `build` dell'app (`tsc --noEmit && vite build`), Node 26.x; produzione da `main`, anteprime dagli altri branch. Manca `VITE_NET_URL` (passaggi sotto) |
| Landing page (`apps/brm-web`)                    | Progetto Vercel `brm-web`: https://brm-web.vercel.app                        | Come il gioco, con la cartella `apps/brm-web`. I pulsanti «Gioca nel browser» puntano a https://brm-game.vercel.app/, da `apps/brm-web/.env.production` (§11)                                                     |
| Relay del gioco online (`apps/brm-game/server/`) | Servizio web Docker `miccia-corta-relay` su Render, a Francoforte; da creare | `render.yaml` alla root, immagine da `apps/brm-game/Dockerfile` (§12.12). Perché non su Vercel: DD-63 del [SDD](./SDD.md)                                                                                         |

**Il servizio su Render** (`render.yaml`):

| Chiave                                       | Valore                                                                                                                                                                                          | Perché                                                                                                                                                                                                                                   |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `runtime`, `dockerfilePath`, `dockerContext` | `docker`, `./apps/brm-game/Dockerfile`, `.`                                                                                                                                                     | L'immagine si costruisce dalla root del monorepo, che ha lockfile e manifest                                                                                                                                                             |
| `branch`, `region`                           | `main`, `frankfurt`                                                                                                                                                                             | Si pubblica ciò che arriva su `main`; Francoforte è la regione più vicina ai giocatori italiani                                                                                                                                          |
| `plan`                                       | `free`                                                                                                                                                                                          | Nessun costo. Il servizio si ferma dopo 15 minuti senza traffico, riparte alla richiesta successiva in circa un minuto e può essere riavviato in qualunque momento, chiudendo le stanze aperte. Sempre acceso: `0.5c-512mb`, a pagamento |
| `numInstances`                               | 1                                                                                                                                                                                               | Le stanze stanno nella memoria di un solo processo                                                                                                                                                                                       |
| `healthCheckPath`                            | `/healthz`                                                                                                                                                                                      | Render considera pronto il servizio quando risponde 200 (§12.12)                                                                                                                                                                         |
| `autoDeployTrigger`, `buildFilter.paths`     | `commit`; `Dockerfile`, `Dockerfile.dockerignore`, `package.json`, `server/**` e `src/**` dell'app; `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc` e `render.yaml` alla root | Un nuovo rilascio a ogni commit su `main` che cambia qualcosa dell'immagine                                                                                                                                                              |

Per accendere il gioco online in produzione, una volta sola:

1. portare `render.yaml` e `apps/brm-game/Dockerfile` su `main`;
2. su Render, **New › Blueprint**: collegare il repository GitHub e scegliere `main`; Render legge `render.yaml` e crea `miccia-corta-relay`;
3. annotare l'indirizzo del servizio, `https://<servizio>.onrender.com` (Render aggiunge un suffisso se il nome è già preso), e controllare che `/healthz` risponda `ok`;
4. su Vercel, nel progetto `progetto-brm-game`, impostare `VITE_NET_URL` a `wss://<servizio>.onrender.com/net` per Production (e per Preview, se si vuole l'online nelle anteprime), poi ripubblicare: la variabile è letta alla build (§11);
5. provare da https://brm-game.vercel.app: **Gioca online › Crea una stanza** su un computer, il codice e **Entra** su un altro.

Prova in locale dell'immagine, con Docker, dalla root del monorepo:

```bash
docker build -f apps/brm-game/Dockerfile -t miccia-corta-relay .
docker run --rm -p 10000:10000 miccia-corta-relay                 # relay su ws://localhost:10000/net
VITE_NET_URL=ws://localhost:10000/net pnpm --filter brm-game dev  # il gioco usa il relay del container
```

Limiti del rilascio:

- gioco e relay si pubblicano separatamente: per qualche minuto dopo un push possono avere versioni diverse, e se cambia `PROTOCOL_VERSION` il relay rifiuta i computer con l'altra versione finché non ricaricano la pagina. È successo l'ultima volta con le voci (versione 3, 2026-12-15);
- un nuovo rilascio del relay chiude le stanze aperte: Render ferma il processo vecchio con `SIGTERM`;
- un solo processo: per avere più istanze le stanze andrebbero tenute fuori dalla memoria ([SDD](./SDD.md) §12).

Ciò che il codice permette di dire:

- `pnpm build` produce due siti statici: `apps/brm-game/dist/` (`index.html`, un JavaScript, un CSS e i file dei font) e `apps/brm-web/dist/` (`index.html`, un JavaScript, un CSS, i file dei font e gli otto screenshot WebP, §13.8);
- in entrambe le app i percorsi sono relativi (`base: './'`), quindi ogni sito funziona da qualunque cartella di un host statico, senza server applicativo;
- il gioco locale non richiede variabili d'ambiente né servizi esterni; il gioco online richiede il relay, un processo Node che accetti WebSocket: `pnpm serve:brm-game` (o `node server/start.mjs` dopo la build) serve gioco e relay sulla stessa porta, oppure solo il relay con `RELAY_ONLY=1`, e allora il gioco va costruito con `VITE_NET_URL` (§11, §12.12). Un hosting solo statico o di funzioni serverless non basta per il relay; dietro HTTPS il gioco usa `wss://` da solo; il microfono del gioco online (RF-32) funziona solo su una pagina sicura, HTTPS o `localhost`: un computer della rete locale che apre il dev server con `--host` gioca online e sente gli altri, ma non può accendere il microfono, e lo vede scritto;
- serve un browser con WebGL 2; senza, compare il pannello d'errore ([PRD di `brm-game`](./apps/brm-game/PRD.md) §4);
- la landing page prende, al momento della build, l'indirizzo pubblico del gioco da `VITE_GAME_URL`, impostata in `apps/brm-web/.env.production` (§11). L'indirizzo è scritto nell'HTML, quindi cambiarlo richiede di aggiornare il file e una nuova build;
- alla landing page mancano `og:image` e `og:url`, che dipendono dal suo indirizzo pubblico (§13.2).

Mancano: i domini; un'integrazione continua che esegua test e lint prima del rilascio (Vercel esegue solo la build, che comprende il type check, e Render solo la build dell'immagine); il servizio su Render con `VITE_NET_URL` nel progetto del gioco. Le voci aperte sono B-12 (landing page) e B-16 (gioco online) del [PRD](./PRD.md).

## 19. Problemi noti e debito tecnico

Ogni voce è stata verificata sul codice o sull'output dei comandi alla data del documento. Gli ID non vengono riusati: quando un problema è risolto la voce si toglie e il suo numero resta libero.

### 19.1 Difetti visibili nel gioco e nella landing page

Nessuno noto alla data del documento, né nel gioco né nella landing page. I limiti della landing page che dipendono da scelte o da lavoro non ancora fatto (contenuti copiati dal gioco, `og:image` e `og:url` mancanti, indirizzo del gioco) sono nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §11.

### 19.2 Comandi e configurazione

| ID    | Problema                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Dove                                                                                  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| PN-02 | `.npmrc` contiene `auto-install-peers = true`, ma con pnpm 12 `pnpm config get auto-install-peers` restituisce `undefined`: molto probabilmente la riga è ignorata, perché le versioni recenti di pnpm leggono da `.npmrc` solo registry e autenticazione. Nessun effetto pratico: il valore predefinito di pnpm è già `true`. Correzione: togliere la riga, o spostarla in `pnpm-workspace.yaml` come `autoInstallPeers: true`                                                                                                                                                                                                                                                                                                              | `.npmrc:2`                                                                            |
| PN-04 | La build del gioco (`brm-game`) produce un solo chunk JavaScript di circa 851 kB (237 kB gzip) con three.js dentro; `build.chunkSizeWarningLimit: 1500` impedisce a Vite di segnalarlo. Non riguarda `brm-web`, il cui JavaScript è di circa 39 kB (§13.8)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `apps/brm-game/vite.config.ts:40`                                                     |
| PN-05 | Nessuna integrazione continua: controllano in automatico solo gli hook git, e il `pre-commit` non esegue i test                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `.husky/`; nessuna cartella `.github/`                                                |
| PN-06 | `js/ts.tsdk.path` punta a `node_modules\typescript\lib`, ma `node_modules/typescript` è `@typescript/typescript6`: il suo `lib/` contiene solo moduli che riesportano `@typescript/old` (`typescript@6.0.3`) e nessun `tsserver.js`. VS Code 1.150 (verificato nell'estensione `typescript-language-features`) cerca `tsserver.js` in quella cartella, non lo trova, considera non valida la versione del workspace e usa il TypeScript incluso, oggi 6.0.3: stessa versione, quindi per ora nessun effetto                                                                                                                                                                                                                                  | `.vscode/settings.json:2`                                                             |
| PN-08 | I file nella cartella principale di `apps/brm-game` e di `apps/brm-web` che non sono `.ts` non attivano alcun task al commit: i pattern `*/**/…` del `lint-staged.config.mjs` di ciascuna app (le due configurazioni sono identiche) trovano solo file nelle sottocartelle, e la configurazione di root non si applica dentro le app. In `brm-game` `index.html`, `package.json`, `tsconfig.json`, `README.md`, `PRD.md`, `AGENTS.md`, `eslint.config.mjs`, `lint-staged.config.mjs`; in `brm-web` `index.html`, `package.json`, `tsconfig.json`, `PRD.md`, `AGENTS.md`, `eslint.config.mjs`, `lint-staged.config.mjs`. Vanno formattati con `pnpm format`. In entrambe `vite.config.ts` attiva solo il type check, senza Prettier né ESLint | `apps/brm-game/lint-staged.config.mjs:3-4`, `apps/brm-web/lint-staged.config.mjs:3-4` |
| PN-09 | `.claude/settings.json` attiva il plugin `frontend-design@claude-plugins-official`, che contiene la stessa skill `frontend-design` copiata nel progetto (`SKILL.md` identica al 2026-12-14). Su questa macchina il plugin è installato solo per un altro progetto e qui non si carica; dove lo si installa anche per questo progetto, Claude Code carica la skill due volte, `frontend-design` dalla copia e `frontend-design:frontend-design` dal plugin. Correzione: tenere una sola delle due fonti                                                                                                                                                                                                                                       | `.claude/settings.json:6`                                                             |
| PN-11 | `apps/brm-game/scripts/shot.mjs` dà a ogni esecuzione una cache di Vite propria, in `apps/brm-game/node_modules/.vite-shot/<porta>`, e non la cancella mai: a ogni lancio, compresi quelli di `pnpm --filter brm-web screens`, resta una cartella in più. Comportamento precedente alla landing page, notato generando i suoi screenshot. Le cartelle spariscono con `node_modules` (`pnpm clean`, `pnpm clean:soft`)                                                                                                                                                                                                                                                                                                                        | `apps/brm-game/scripts/shot.mjs:126`                                                  |

### 19.3 File e codice da ripulire

| ID    | Problema                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Dove                                                                                                                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| PN-01 | `pnpm lint` dà 4 avvisi `@typescript-eslint/no-unused-vars` nei flussi di sviluppo: il parametro `log` non usato, `assert` importato e non usato, `GLYPH_TOP` e `TAG_TOP` dichiarate e non usate                                                                                                                                                                                                                                                                                                                                    | `apps/brm-game/dev/app-flows/qa-settings.mjs:41`, `dev/app-flows/tour.mjs:9`, `dev/render-flows/framing.mjs:37` e `:38` |
| PN-03 | L'intestazione di `scripts/shot.mjs` porta come esempio `scripts/flows/my-flow.mjs`, ma i flussi stanno in `dev/*-flows/`                                                                                                                                                                                                                                                                                                                                                                                                           | `apps/brm-game/scripts/shot.mjs:7`                                                                                      |
| PN-10 | `scripts/screens.mjs` di `brm-web` imposta la camera degli screenshot attraverso campi del renderer del gioco che TypeScript dichiara privati: `renderer.rig` e `rig.orbit` (`apps/brm-game/src/render/renderer.ts:121`, `src/render/core/camera.ts:80`), da cui passa anche `rig.camera.zoom`. Lo script è JavaScript e nessun type check lo segnala, ma se cambia il codice della camera del gioco lo script può smettere di funzionare o produrre inquadrature diverse. Correzione tracciata dalla voce B-14 del [PRD](./PRD.md) | `apps/brm-web/scripts/screens.mjs:124-127`                                                                              |
