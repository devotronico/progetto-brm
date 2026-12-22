# AGENTS.md

Istruzioni per gli agenti AI che lavorano su questo monorepo (`progetto-brm`).

Questo file è la **fonte unica di verità**: `CLAUDE.md` lo importa con `@AGENTS.md`, e ogni app in `apps/` ha un proprio `AGENTS.md` che rimanda qui.

## Versioni degli strumenti — controlla PRIMA di scrivere codice

Vite 8 (bundler Rolldown), Vitest 5, three.js 0.187 e TypeScript 7 sono versioni recenti: API, opzioni e comportamenti possono differire dai tuoi dati di training. Prima di usare un'API controlla la versione installata (`pnpm list -r --depth 0`) e i tipi del pacchetto, che stanno nella cartella dell'app perché le dipendenze non sono hoistate a root: per three.js `apps/brm-game/node_modules/@types/three/`, per Vite e Vitest i `.d.ts` in `apps/brm-game/node_modules/vite/` e `apps/brm-game/node_modules/vitest/`. Rispetta gli avvisi di deprecazione.

## File AGENTS.md per-app

Ogni app in `apps/` ha il proprio `AGENTS.md`, con le istruzioni specifiche dell'app e un rimando a questo file. Oggi nessuno strumento ci scrive blocchi gestiti: il file è interamente manuale.

## Blocco Turborepo in questo file

In coda a questo `AGENTS.md` c'è un blocco delimitato dai commenti HTML `BEGIN`/`END` di `turborepo-agent-rules`, **gestito da `turbo`** (dalla 2.11): lo riscrive prima dei comandi a livello di repo quando rileva un agente. Rimanda ai doc bundled nel pacchetto, che a root esistono (`turbo` è una devDependency di root): `node_modules/turbo/docs/`.

Non modificarlo a mano e tienilo committato, altrimenti la prossima invocazione di `turbo` lascia una modifica non committata. Per disattivarlo: `"agentGuidance": false` in `turbo.json` (il blocco già scritto va poi rimosso a mano).

I marker non vanno mai scritti per intero altrove nel file, nemmeno citandoli: `turbo` aggiorna solo un blocco marcato in modo univoco e, se li trova duplicati, lascia il file com'è e avvisa con `Turborepo's managed markers are malformed or duplicated`.

## Skills disponibili

Installate in `.agents/skills/` (formato agent-agnostic) e mirrorate in `.claude/skills/`. Provenienza e hash in `skills-lock.json`.

| Skill             | Quando usarla                                                                                                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `turborepo`       | `turbo.json`, pipeline, `dependsOn`, cache, `--filter`, package interni                                                                                                                      |
| `frontend-design` | Schermate, HUD e altra UI nuova o da ridisegnare: direzione estetica, palette, tipografia, layout, testi. Prevalgono design system e layout delle schermate di `apps/brm-game/PRD.md` (§3–4) |

## Build & Dev Commands

- `pnpm dev` — start all apps in dev mode (`brm-game` sulla 3040, `brm-web` sulla 3041 e `brm-design` sulla 3042)
- `pnpm dev:brm-game` — dev server di Vite su http://localhost:3040, con il relay del gioco online sulla stessa porta. La porta è fissa (`--strictPort`): se è occupata il comando fallisce invece di sceglierne un'altra. Per giocare online da altri computer della rete locale: `pnpm --filter brm-game dev --host`
- `pnpm dev:brm-web` — dev server della landing page su http://localhost:3041, anche questa fissa (`--strictPort`). I pulsanti «Gioca nel browser» puntano a `VITE_GAME_URL`: in dev http://localhost:3040/, nella build https://brm-game.vercel.app/ (`apps/brm-web/.env.production`)
- `pnpm dev:brm-design` — anteprime delle direzioni di design della landing page su http://localhost:3042 (porta fissa)
- `pnpm build` / `pnpm build:brm-game` / `pnpm build:brm-web` / `pnpm build:brm-design` — type check e build di produzione via Turbo; l'output va in `apps/<app>/dist/`
- `pnpm preview:brm-game` / `pnpm preview:brm-web` / `pnpm preview:brm-design` — esegue la build (o la riprende dalla cache di Turbo) e serve `dist/` sulla porta dell'app (3040, 3041 o 3042)
- `pnpm serve:brm-game` — esegue la build e avvia il server Node del gioco (`apps/brm-game/server/`), che serve `dist/` e il relay delle partite online su http://localhost:3040; `PORT`, `HOST` e `RELAY_ONLY` in `TSD.md` §11
- `pnpm test` — test di tutti i workspace via Turbo (Vitest in ogni app). In watch: `pnpm --filter <app> test:watch`
- `pnpm lint` — lint all packages via Turbo
- `pnpm check-types` — TypeScript type checking (no emit)
- `pnpm format` — Prettier su tutto il repo (esclusioni in `.prettierignore`); `pnpm format:check` controlla senza scrivere
- `pnpm graph` — grafo dei task di build
- `pnpm --filter brm-game shot …` — screenshot e controlli automatici nel browser (`apps/brm-game/scripts/shot.mjs`, opzioni nell'intestazione del file); le immagini finiscono in `apps/brm-game/.shots/`, esclusa da git
- `pnpm --filter brm-web screens` — rigenera con il renderer del gioco gli screenshot usati dalla landing page (`apps/brm-web/src/assets/screens/`, script `apps/brm-web/scripts/screens.mjs`)
- `pnpm --filter brm-web cutouts` — rigenera dai modelli 3D del gioco sagome e pezzi del campo della landing page, usati anche dalle anteprime, e le miniature dei mondi (`apps/brm-web/src/assets/cutouts/` e `tiles/`, script `apps/brm-web/scripts/cutouts.mjs`)
- `pnpm clean` — riporta il monorepo allo stato pre-`pnpm install` (`scripts/clean.mjs`): rimuove tutti i `node_modules`, `.husky/_`, `.turbo`, `dist`, `*.tsbuildinfo`, **`pnpm-lock.yaml`** ed esegue **`pnpm store prune`** (svuota la cache pnpm globale, condivisa con gli altri progetti). Non tocca mai `.shots/`
- `pnpm clean:dry` — elenca cosa verrebbe rimosso, senza cancellare
- `pnpm clean:soft` — come `clean` ma conserva `pnpm-lock.yaml` e lo store globale
- `pnpm clean:build` — solo artefatti di build e cache (`.turbo`, `dist`, `*.tsbuildinfo`)

Dopo un `clean` completo serve `pnpm install`.

## Architecture

**Monorepo** managed by pnpm workspaces + Turborepo.

### Apps (`apps/`)

Ogni app ha il proprio `PRD.md`.

| App            | Porta | Descrizione                                                                                                                                                                                                                                        |
| -------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **brm-game**   | 3040  | «Miccia Corta», gioco d'arena in 3D per 2–4 giocatori, sullo stesso schermo o online. Vite + TypeScript + three.js + Web Audio; per l'online un relay WebSocket in Node, che porta anche le voci dei giocatori                                     |
| **brm-web**    | 3041  | Landing page di «Miccia Corta» con un campo di prova giocabile. Vite + TypeScript senza framework, pagina statica, solo client                                                                                                                     |
| **brm-design** | 3042  | Anteprima delle direzioni di design della landing page: quella di prima del redesign e tre nuove, tra cui «Arena», scelta e applicata a `brm-web`, su ogni pagina di `brm-web`. Solo in locale, non si pubblica. Vite + TypeScript senza framework |

Struttura di `brm-game`:

- `src/sim` — simulazione deterministica a 60 passi al secondo (regole, arene e mappe personalizzate, nemici delle mappe, avversari controllati dal computer)
- `src/render` — scena 3D (three.js)
- `src/input` — tastiere e controller
- `src/audio` — effetti e musiche sintetizzati con Web Audio, senza file audio
- `src/app` — schermate, sala d'attesa, stanza online, editor di mappe e mappe salvate, partita, HUD
- `src/net` — gioco online: protocollo con il relay, connessione WebSocket e codifica delle voci
- `src/voice` — voci del gioco online: microfono e voci degli altri giocatori con Web Audio
- `server/` — relay delle partite online e server Node della build, eseguiti da Node senza passo di build; in produzione il relay gira da solo su Render, nell'immagine di `Dockerfile` (Blueprint `render.yaml` alla root)
- `tests/` — test Vitest in ambiente Node
- `dev/` — pagine di prova dei singoli moduli e flussi per `scripts/shot.mjs`

Struttura di `brm-web`:

- `index.html`, `giocatori.html`, `avventura.html` — tutto il contenuto della pagina principale, di quella dei giocatori («Chi gioca?» e «Gioca online») e di quella dell'Avventura, leggibile anche senza JavaScript; ingressi `src/main.ts`, `src/players.ts` e `src/adventure.ts`
- `src/board` — campo di prova: simulazione pura che segue le regole del gioco (`sim.ts`) e la sua vista nel DOM
- `src/common.ts` — ciò che le tre pagine condividono: font, stili comuni, nome con le casse, casse sui titoli
- `src/hero`, `src/fx` — nome della pagina scritto con le casse su un campo che risponde ai clic e casse sui titoli, su Canvas 2D; particelle del campo di prova
- `src/adventure` — percorso dei dieci mondi con la pedina
- `src/arenas`, `src/players`, `src/ui` — schede delle arene, tastiera dei comandi, disegni e piccoli comportamenti
- `src/content/game.ts` — dati copiati dal gioco (regole, potenziamenti, posti, arene): le due app non condividono codice
- `src/styles` — token del design system della pagina e stili delle sezioni
- `src/assets` — immagini WebP dal gioco: screenshot (`screens/`, da `scripts/screens.mjs`), sagome e pezzi del campo (`cutouts/`) e miniature (`tiles/`, da `scripts/cutouts.mjs`)
- `tests/` — test Vitest della simulazione del campo e delle lettere dei nomi, in ambiente Node

Struttura di `brm-design`:

- `index.html`, `src/shell` — la pagina delle anteprime: scelta di pagina, direzione e vista
- `src/pages` — testi delle tre pagine di `brm-web`, congelati prima del redesign, con le parti sostituibili tra commenti
- `src/directions/<direzione>` — stile, script e parti proprie di ogni direzione (`attuale`, `manifesto`, `luminarie`, `arena`)
- `src/shared` — ciò che le tre direzioni nuove hanno in comune
- `pages/` — composizione delle pagine e plugin di Vite che le serve
- Importa da `brm-web` campo di prova, schede delle arene, tastiera, disegni, particelle e immagini

### Shared Packages (`packages/`)

- **@repo/eslint-config** — Shared ESLint configurations (base, vite)
- **@repo/typescript-config** — Shared TypeScript presets (base, vite)

### Path Aliases

Nessuno: il codice dell'app usa import relativi. I pacchetti interni si importano per nome (`@repo/eslint-config/vite`, `@repo/typescript-config/vite.json`).

### Dipendenze esterne condivise (catalog pnpm)

Ogni dipendenza esterna dichiarata in almeno due workspace (root compresa) ha la versione scritta **una sola volta**, nel `catalog:` di `pnpm-workspace.yaml` (oggi i font `@fontsource/fredoka`, `@fontsource/titan-one` e `@fontsource-variable/rubik`, `@typescript/native`, `eslint`, `typescript`, `vite` e `vitest`: l'elenco è lì). I `package.json` la dichiarano con `"<pacchetto>": "catalog:"`, mai con una versione, e pnpm la risolve a una sola versione per tutto il monorepo.

- **Dipendenza che diventa condivisa** (o nuovo workspace): `"catalog:"` ovunque. Se un altro workspace la dichiarava già con una versione, sposta quella versione nel catalog e converti anche quella dichiarazione.
- **`catalogMode: strict`**: `pnpm add <pacchetto>@<versione>` fuori dal range del catalog fallisce con `ERR_PNPM_CATALOG_VERSION_MISMATCH`; una dipendenza nuova aggiunta con `pnpm add` entra nel catalog, anche se la usa un solo workspace.
- **Aggiornare**: cambia la riga del catalog e lancia `pnpm install`, oppure `pnpm up -r --latest <pacchetto>` passando solo pacchetti del catalog, che aggiorna il catalog e non tocca i `package.json`.
- **Dipendenze di un solo workspace** (fuori dal catalog, es. `turbo`, `three`, `@types/three`, `playwright-core`): versione a mano nel loro `package.json`, poi `pnpm install`. Con `catalogMode: strict`, `pnpm up -r --latest <pacchetto>` le sposta nel catalog e scrive `"catalog:"` nel `package.json`: se succede, rimetti la versione nel `package.json` e togli la riga dal catalog. Per lo stesso motivo non lanciare `pnpm up -r --latest` senza elencare i pacchetti.
- **`@typescript/native` solo nelle app**: la dichiarano le app, mai la root. Nella root, che non esegue `tsc`, pnpm la collegherebbe alla peer facoltativa `@typescript/native` di typescript-eslint, che qui lavora con l'API di TypeScript 6. Quella peer chiede TypeScript 7.1 o successivo: con la 7.0 risultava anche non soddisfatta.
- **`@types/three` segue `three`**: stessa minor, da aggiornare insieme.
- **Verifica**: `pnpm why -r <pacchetto>` deve mostrare una sola versione.

## Code Quality & Git Hooks

**Pre-commit** (lint-staged): ogni file in stage segue la configurazione lint-staged più vicina, senza fusione con le altre. In `apps/brm-game`, `apps/brm-web` e `apps/brm-design` (configurazioni identiche) un commit che tocca file TypeScript esegue il type check dell'app e, sui file toccati nelle sottocartelle, Prettier ed ESLint (solo Prettier per `.json`, `.css`, `.md`, `.yaml`, `.html`). Per tutti gli altri file vale la configurazione di root, che formatta con Prettier i `.js`, `.mjs`, `.cjs`, `.ts` e `.json`. ESLint non viene mai invocato da root (non è installato lì): fuori dal commit gira per workspace con `pnpm lint` o `pnpm --filter <workspace> lint`. Dettaglio file per file e limiti noti in `TSD.md` §10.2.

**Commit messages**: Conventional Commits enforced by commitlint. Max header length: 145 chars. Scope uses app/package name, e.g. `feat(brm-game): add a new arena`; `root` for the monorepo files.

**Pre-push**: `validate-branch-name` — il nome del branch deve rispettare il pattern definito in `package.json` (chiave `validate-branch-name`):

```
^(main|develop|feature|fix|chore){1}(/ai)?(/[-a-zA-Z0-9.]{4,80})?$
```

Nell'hook il segmento `/ai` è **opzionale**, ma per i branch creati da un agente resta **obbligatorio** (vedi le regole di branch management sotto): l'hook è il vincolo tecnico minimo, la regola di progetto è più stretta.

## Tech Stack

- **Runtime**: Node.js >=24.x
- **Package Manager**: pnpm 12.30.1
- **Build e dev server**: Vite 8.4 (Rolldown)
- **Grafica 3D**: three.js 0.187
- **Audio**: Web Audio API, suoni sintetizzati nel codice
- **Gioco online**: relay WebSocket in Node con `ws` 8.23; Node esegue il TypeScript del server togliendo i tipi, senza build. Le voci viaggiano sullo stesso WebSocket: microfono con `getUserMedia` e AudioWorklet, codifica μ-law scritta nel codice, nessuna dipendenza
- **Hosting**: gioco e landing page su Vercel, collegati al repository GitHub; relay del gioco online su Render, immagine Docker `node:24-alpine` (`apps/brm-game/Dockerfile`, `render.yaml`)
- **Test**: Vitest 5.1; screenshot e controlli nel browser con playwright-core 1.66 e il Chrome (o Edge) installato
- **Font**: Fredoka e Titan One nel gioco, Rubik (variabile) nella landing page, da `@fontsource`
- **Landing page** (`brm-web`): le stesse Vite e TypeScript, senza framework; nome e titoli su Canvas 2D, immagini WebP generate dal renderer e dai modelli del gioco
- **Language**: TypeScript strict (compilatore `tsc` 7, API JavaScript 6 per ESLint e VS Code), bundler resolution, target ES2022

## Rules

- When reporting information to me, be extremely concise and sacrifice grammar for the sake of concision.
- Ferma i dev server e le preview che avvii, a fine task: su Windows un processo Vite rimasto acceso blocca i file dell'app (spostamenti, `git mv` e `pnpm clean` falliscono) e tiene occupata la sua porta (3040, 3041 o 3042).

## Rules - Branch Management

Prima di modificare il codice segui questa procedura, così nessuna modifica finisce su `main` e i branch creati da AI restano riconoscibili:

### 1. Chiedi all'utente se deve lavorare su un altro branch

Prima di toccare qualsiasi file, chiedi:

> "Vuoi che lavori su un nuovo branch o posso procedere sul branch corrente?"

### 2. Se l'utente risponde NO (lavora sul branch corrente)

- Verifica su quale branch ti trovi con `git branch --show-current`
- Se il branch corrente è `main`, non procedere. Rispondi:
  > "Non posso modificare il codice direttamente sul branch `main`. Vuoi che crei un nuovo branch?"
- Se il branch corrente NON è `main`: procedi con le modifiche.

### 3. Se l'utente risponde SÌ (crea un nuovo branch)

- Chiedi all'utente il nome desiderato per il branch, oppure proponine uno.
- Il nome del branch deve rispettare questa espressione regolare (più stretta dell'hook: niente `main`, `/ai` obbligatorio):
  ```
  ^(feature|fix|chore|develop)/ai(/[-a-zA-Z0-9.]{4,80})?$
  ```
- Il formato è: `<tipo>/ai/<descrizione>`
  - **Tipo:** `feature`, `fix`, `chore` o `develop` (non usare `main`)
  - **Segmento `/ai`:** obbligatorio (indica che il branch è stato creato da AI)
  - **Descrizione:** opzionale, da 4 a 80 caratteri, solo lettere, numeri, trattini e punti
- Esempi validi:
  - `feature/ai/add-new-arena`
  - `fix/ai/broken-pause-menu`
  - `chore/ai/update-deps`
  - `feature/ai`
- Esempi NON validi:
  - `feature/add-arena` (manca `/ai`)
  - `main/ai/something` (non creare branch da `main` come tipo)
  - `feature/ai/ab` (descrizione troppo corta, minimo 4 caratteri)
- Crea il branch con `git checkout -b <nome-branch>`
- Poi procedi con le modifiche.

### Riepilogo

```
Inizio task
  │
  ▼
Chiedi: "Nuovo branch o branch corrente?"
  │
  ├─ NO (branch corrente)
  │    │
  │    ├─ È `main`? → BLOCCA, chiedi di creare un branch
  │    └─ Non è `main`? → Procedi
  │
  └─ SÌ (nuovo branch)
       │
       ├─ Chiedi/proponi nome (regex: ^(feature|fix|chore|develop)/ai(/[-a-zA-Z0-9.]{4,80})?$)
       ├─ git checkout -b <nome>
       └─ Procedi
```

## Rules - TypeScript Type Checking e test

Dopo ogni modifica al codice esegui `pnpm check-types`, senza chiedere conferma. Se la modifica tocca `src/` o `tests/` di un'app, esegui anche `pnpm test`.

- Se type check e test passano: il task può considerarsi completato.
- Se il type check fallisce: correggi tutti gli errori di tipizzazione e riesegui `pnpm check-types` fino a quando non passa senza errori.
- Se un test fallisce: correggi il codice, o il test se è il test a essere superato da un cambiamento voluto, e riesegui `pnpm test`.
- Un task con errori di tipo o test rossi irrisolti non è completato.

## Rules - Aggiornamento documentazione

La documentazione di progetto sta in sei file. Ognuno risponde a una domanda diversa: un'informazione si scrive nel file di competenza e gli altri la richiamano.

| File                | Domanda                           | Contenuto                                                                   |
| ------------------- | --------------------------------- | --------------------------------------------------------------------------- |
| `BRD.md`            | Perché esiste il progetto?        | Obiettivi di business, stakeholder, ambito, KPI, vincoli, rischi            |
| `MRD.md`            | Per chi, e in quale mercato?      | Segmenti, bisogni, posizionamento, alternative, canali                      |
| `PRD.md`            | Cosa deve fare il prodotto?       | Requisiti funzionali e non funzionali, contenuti, backlog                   |
| `SDD.md`            | Com'è progettato?                 | Architettura, componenti, flussi, decisioni di design                       |
| `TSD.md`            | Con quali specifiche è costruito? | Versioni, configurazioni, comandi, parametri di gioco, token, problemi noti |
| `apps/<app>/PRD.md` | Com'è fatta la singola app?       | Design system, schermate e layout, note di configurazione dell'app          |

A ogni modifica del progetto (codice, configurazione, dipendenze, contenuti del gioco, regole di processo) controlla in quali di questi file va documentata e aggiornali, senza chiedere conferma. Il controllo va fatto sempre, anche quando l'esito è che nessun file va aggiornato.

### Dove va documentata una modifica

| Modifica                                                                                                                                   | File da aggiornare                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schermata, regola di gioco, arena, potenziamento, comando, opzione o funzionalità aggiunta, rimossa, attivata o disattivata                | `PRD.md` (requisiti), `apps/<app>/PRD.md`, `SDD.md` (composizione), `TSD.md` (parametri, inventario dei moduli)                                                                                      |
| Contenuti del gioco: testi, personaggi, arene, musiche ed effetti sonori                                                                   | `PRD.md` (contenuti); anche `MRD.md` se cambiano offerta, destinatari o posizionamento                                                                                                               |
| Design system: palette, tipografia, layout delle schermate, animazioni dell'interfaccia                                                    | `apps/<app>/PRD.md`, `TSD.md` (token e classi)                                                                                                                                                       |
| Obiettivi, ambito, priorità, KPI, vincoli, rischi                                                                                          | `BRD.md`; `PRD.md` se cambiano i requisiti                                                                                                                                                           |
| Architettura: nuova app o pacchetto, confini tra simulazione, rendering, input, audio e interfaccia, flusso dei dati, integrazioni esterne | `SDD.md`, `TSD.md`, sezione Architecture di questo file; `PRD.md` se cambia il comportamento                                                                                                         |
| Dipendenze: aggiunta, rimozione, cambio di major o minor di una tecnologia dello stack                                                     | `TSD.md`, sezione Tech Stack di questo file; `SDD.md` se cambia una decisione di design                                                                                                              |
| Configurazione e tooling: `turbo.json`, `tsconfig`, ESLint, Prettier, hook git, script, variabili d'ambiente                               | `TSD.md`; `SDD.md` se cambia una decisione di design                                                                                                                                                 |
| Prestazioni, browser e controller supportati, metadati della pagina, accessibilità                                                         | `PRD.md` (requisiti), `TSD.md` (valori)                                                                                                                                                              |
| Hosting, dominio, CI/CD, rilascio                                                                                                          | `SDD.md` (deployment), `TSD.md` (rilascio); `BRD.md` se cambiano costi o vincoli                                                                                                                     |
| Correzione di un problema noto o chiusura di un punto aperto                                                                               | Togli la voce dai problemi noti di `TSD.md` e dai punti aperti degli altri file; una decisione va registrata nella sezione «Decisioni» di `BRD.md`, `MRD.md` o `PRD.md`. Gli ID tolti non si riusano |
| Refactoring interno o modifica cosmetica che non cambia comportamento, interfacce né configurazione                                        | Nessuno                                                                                                                                                                                              |

### Procedura

1. Completa il task e verifica type check e test
2. Scorri la tabella qui sopra e identifica quali file e quali sezioni sono impattati dalle modifiche
3. Aggiorna **solo** le sezioni rilevanti, mantenendo lo stesso formato e stile del documento, e porta alla data del giorno il campo "Ultimo aggiornamento" dei file che lo hanno
4. Non riscrivere sezioni non toccate dalle modifiche
5. Se la modifica introduce un concetto completamente nuovo non coperto da nessuna sezione esistente, aggiungi una nuova sezione nel file e nel punto più appropriati
6. Nel report finale indica quali file di documentazione hai aggiornato, oppure che nessuno era impattato

### Cosa NON aggiornare

- Non documentare modifiche puramente cosmetiche o di refactoring interno che non cambiano l'interfaccia pubblica
- Non ripetere la stessa informazione in più file: scrivila in quello di competenza e richiamala dagli altri
- Non riportare le patch delle dipendenze: in `TSD.md` le versioni dichiarate con un intervallo sono indicate come major.minor

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
