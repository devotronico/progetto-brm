# brm-game — istruzioni specifiche

«Miccia Corta»: gioco d'arena in 3D per 2–4 giocatori sullo stesso schermo, tutto nel browser (Vite, TypeScript, three.js, Web Audio).

- **Regole del monorepo:** `../../AGENTS.md` — è la fonte unica (comandi, architettura, branch, type check e test, documentazione).
- **Specifiche dell'app:** `./PRD.md` — design system, schermate, comandi e note di configurazione. A ogni modifica va controllato insieme ai documenti di progetto alla radice (`BRD.md`, `MRD.md`, `PRD.md`, `SDD.md`, `TSD.md`), secondo la sezione «Rules - Aggiornamento documentazione» di `../../AGENTS.md`.
- **Dev server:** `pnpm dev:brm-game` dalla root del monorepo → http://localhost:3040. Con `?debug=1` nell'indirizzo il gioco espone `window.__mc` (schermata corrente, stato, punteggi, avvio diretto di una partita, avanzamento veloce, errori), usato dai flussi automatici.
- **Pagine di prova:** `dev/app-sandbox.html`, `dev/render-sandbox.html` e `dev/input-sandbox.html`, servite dallo stesso dev server (es. http://localhost:3040/dev/render-sandbox.html).
- **Screenshot e flussi nel browser:** `pnpm --filter brm-game shot --url <percorso> --script dev/<area>-flows/<flusso>.mjs --out .shots/<area>/<nome>`; le opzioni sono nell'intestazione di `scripts/shot.mjs`. I percorsi sono relativi a `apps/brm-game` e alcuni flussi scrivono in `.shots/` rispetto alla cartella corrente: lanciali così, o da `apps/brm-game`, mai dalla root con `node`. Lo script avvia e chiude da solo un proprio server Vite su una porta libera e usa il Chrome (o Edge) installato.
- **Simulazione deterministica:** `src/sim` avanza a passi fissi di 1/60 s e ogni round parte da un seme; avversari e rendering derivano i loro numeri casuali da quel seme, così un round si può rigiocare identico. Non usare l'orologio o `Math.random` nella simulazione.
- **Niente file esterni:** grafica e suoni sono generati nel codice; gli unici asset sono i font di `@fontsource`, importati in `src/main.ts`.
- **Test:** `tests/**/*.test.ts`, eseguiti da Vitest in ambiente Node, senza DOM né WebGL.
- **Lint:** gli avvisi sono solo avvisi (`eslint-plugin-only-warn`); in `dev/` e `scripts/` la regola `turbo/no-undeclared-env-vars` è spenta perché quegli script si lanciano a mano e non sono task di Turbo.
