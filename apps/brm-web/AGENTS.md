# brm-web — istruzioni specifiche

Landing page di «Miccia Corta»: una pagina statica (Vite, TypeScript senza framework) che presenta il gioco, lo fa provare in un campo di prova e porta a giocarlo.

- **Regole del monorepo:** `../../AGENTS.md` — è la fonte unica (comandi, architettura, branch, type check e test, documentazione).
- **Specifiche dell'app:** `./PRD.md` — design system, sezioni, movimento, contenuti copiati dal gioco, screenshot e note di configurazione. A ogni modifica va controllato insieme ai documenti di progetto alla radice (`BRD.md`, `MRD.md`, `PRD.md`, `SDD.md`, `TSD.md`), secondo la sezione «Rules - Aggiornamento documentazione» di `../../AGENTS.md`.
- **Dev server:** `pnpm dev:brm-web` dalla root del monorepo → http://localhost:3041. I pulsanti «Gioca nel browser» portano a `VITE_GAME_URL`: nel dev server il gioco in locale su http://localhost:3040/, nella build il gioco pubblicato su https://brm-game.vercel.app/ (da `.env.production`).
- **Contenuti copiati dal gioco:** regole, potenziamenti, colori dei posti, piante delle arene, icone e ritratti sono copiati da `apps/brm-game`, mai importati (`src/content/game.ts`, `src/ui/art.ts`, `src/arenas/miniMap.ts`). Quando il gioco li cambia vanno aggiornati anche qui: l'elenco delle fonti è in `./PRD.md` §5.
- **Campo di prova:** `src/board/sim.ts` è una simulazione pura che segue le regole di `apps/brm-game/src/sim/game.ts`; si prova con `tests/board-sim.test.ts` (Vitest in ambiente Node, senza DOM). Non usare l'orologio nella simulazione: il tempo arriva da `stepField`.
- **Screenshot del gioco:** le immagini in `src/assets/screens/` vengono dal renderer vero del gioco. Si rigenerano con `pnpm --filter brm-web screens`, che usa `scripts/screens.mjs` con lo strumento di screenshot di `brm-game` (`./PRD.md` §6).
- **Movimento:** un solo momento orchestrato all'apertura (`src/hero/hero.ts`); il resto risponde ai gesti di chi visita. Ogni effetto nuovo deve rispettare `prefers-reduced-motion` (`src/ui/motion.ts` e la regola in fondo a `src/styles/base.css`).
