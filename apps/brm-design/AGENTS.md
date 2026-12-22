# brm-design — istruzioni specifiche

Anteprima delle direzioni di design della landing page: la direzione attuale e tre nuove, su ognuna delle tre pagine di `brm-web`. È uno strumento di lavoro: non si pubblica.

- **Regole del monorepo:** `../../AGENTS.md` — è la fonte unica (comandi, architettura, branch, type check e test, documentazione).
- **Specifiche dell'app:** `./PRD.md` — le direzioni con palette, caratteri e movimento, l'anteprima, la composizione delle pagine.
- **Dev server:** `pnpm dev:brm-design` dalla root del monorepo → http://localhost:3042. Una pagina di una direzione si apre anche da sola: `/<direzione>/`, `/<direzione>/giocatori.html`, `/<direzione>/avventura.html`.
- **Testi:** stanno una volta sola in `src/pages/`, copia delle pagine di `brm-web` di prima del redesign. Una direzione sostituisce solo le parti tra i commenti `parte:` e `fine:`, con i file della sua cartella `parti/`; id e link restano quelli (`tests/pages.test.mjs`).
- **Codice condiviso:** campo di prova, schede delle arene, tastiera, disegni e particelle si importano da `brm-web/src/…`; screenshot, sagome degli automi e pezzi del campo vengono da `apps/brm-web/src/assets/` (`screens/`, `cutouts/`) e si rigenerano da lì. Una modifica a quei file si vede anche qui.
- **«Attuale» è congelata:** `src/directions/attuale/` è la copia degli stili di prima del redesign e non segue `brm-web`.
- **«Arena» è la direzione scelta** (22 dicembre 2026) e applicata a `brm-web`: le modifiche al design della landing page si fanno là, questa copia resta come anteprima.
- **Movimento:** ogni effetto rispetta `prefers-reduced-motion`; un disegno su canvas si ferma quando non si muove più nulla.
