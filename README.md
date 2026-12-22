# progetto-brm

Monorepo pnpm + Turborepo di **Miccia Corta**, gioco d'arena in 3D per 2–4 giocatori sullo stesso schermo che gira nel browser, e della sua landing page.

## Avvio

Servono Node.js 24 o superiore e pnpm; la versione del monorepo (campo `packageManager` di `package.json`) la scarica pnpm da solo.

```bash
pnpm install          # dipendenze e hook git
pnpm dev              # tutte le app insieme
pnpm dev:brm-game     # gioco in sviluppo su http://localhost:3040
pnpm dev:brm-web      # landing page in sviluppo su http://localhost:3041
pnpm dev:brm-design   # anteprime delle direzioni di design su http://localhost:3042
pnpm build            # build di produzione in apps/<app>/dist/
pnpm check-types      # type check
pnpm test             # test
pnpm lint             # lint
```

L'elenco completo dei comandi è in [`AGENTS.md`](./AGENTS.md), sezione «Build & Dev Commands».

## Struttura

| Percorso                     | Contenuto                                                                                 |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| `apps/brm-game`              | Il gioco: Vite, TypeScript, three.js, Web Audio                                           |
| `apps/brm-web`               | La landing page del gioco, con un campo di prova giocabile: Vite e TypeScript             |
| `apps/brm-design`            | Anteprime delle direzioni di design della landing page, solo in locale: Vite e TypeScript |
| `packages/eslint-config`     | Configurazioni ESLint condivise (`@repo/eslint-config`)                                   |
| `packages/typescript-config` | Preset TypeScript condivisi (`@repo/typescript-config`)                                   |
| `scripts/clean.mjs`          | Pulizia del monorepo (`pnpm clean`, `clean:dry`, `clean:build`)                           |

Come si gioca: [`apps/brm-game/README.md`](./apps/brm-game/README.md).

## Documentazione

| File                                                 | Domanda                            |
| ---------------------------------------------------- | ---------------------------------- |
| [`BRD.md`](./BRD.md)                                 | Perché esiste il progetto?         |
| [`MRD.md`](./MRD.md)                                 | Per chi, e in quale mercato?       |
| [`PRD.md`](./PRD.md)                                 | Cosa deve fare il prodotto?        |
| [`SDD.md`](./SDD.md)                                 | Com'è progettato?                  |
| [`TSD.md`](./TSD.md)                                 | Con quali specifiche è costruito?  |
| [`apps/brm-game/PRD.md`](./apps/brm-game/PRD.md)     | Com'è fatta l'app del gioco?       |
| [`apps/brm-web/PRD.md`](./apps/brm-web/PRD.md)       | Com'è fatta la landing page?       |
| [`apps/brm-design/PRD.md`](./apps/brm-design/PRD.md) | Com'è fatta l'app delle anteprime? |

Le regole per chi lavora sul repository, persone e agenti AI, sono in [`AGENTS.md`](./AGENTS.md).
