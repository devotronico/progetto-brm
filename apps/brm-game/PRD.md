# PRD — `brm-game`

> **Documentazione di progetto** — [BRD](../../BRD.md) (perché) · [MRD](../../MRD.md) (per chi) · [PRD](../../PRD.md) (cosa) · [SDD](../../SDD.md) (come) · [TSD](../../TSD.md) (con quali specifiche) · **PRD di `brm-game`** e [PRD di `brm-web`](../brm-web/PRD.md) (dettaglio delle app). Le regole su quando aggiornare ciascun file sono in [`AGENTS.md`](../../AGENTS.md).

| Campo                | Valore                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| Progetto             | `progetto-brm` — monorepo con le app `brm-game` («Miccia Corta») e `brm-web` (la landing page) |
| Oggetto              | Design system, schermate, comandi, audio, testi e configurazione dell'app `brm-game`           |
| Ultimo aggiornamento | 2026-12-15                                                                                     |
| Stato                | Prima stesura, ricavata dal codice                                                             |

I percorsi sono relativi a `apps/brm-game/`. Funzioni, contenuti e backlog del prodotto sono nel [PRD](../../PRD.md); qui non si ripetono.

## 1. Che cos'è

`brm-game` è «Miccia Corta», un gioco d'arena in 3D originale per 2–4 giocatori, sullo stesso schermo o in rete: alla sagra dei botti, automi di latta a molla si sfidano a colpi di mortaretti, e vince l'ultimo in piedi (`README.md`). Regole, arene, personaggi, grafica e musiche sono stati creati per il progetto. Gira tutto nel browser, scritto in TypeScript con three.js e Web Audio, senza file audio, immagini o modelli esterni; gli unici file esterni al codice sono i font ([TSD](../../TSD.md) §12.3). Le partite online passano da un piccolo server Node dell'app, il relay di `server/`, che inoltra i comandi e tiene il tempo ([SDD](../../SDD.md) §4.13).

Fino al 2026-12-14 era il pacchetto autonomo `miccia-corta`; da quella data è l'app `brm-game` del monorepo, con il titolo invariato.

## 2. Come si usa

I comandi si lanciano dalla root del monorepo (`README.md`).

| Comando                 | Cosa fa                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm dev:brm-game`     | Gioco in sviluppo su `http://localhost:3040`                                             |
| `pnpm build:brm-game`   | Versione statica in `apps/brm-game/dist/`                                                |
| `pnpm preview:brm-game` | Build, poi `dist/` servita su `http://localhost:3040`                                    |
| `pnpm serve:brm-game`   | Build, poi gioco e relay delle partite online serviti da Node su `http://localhost:3040` |

In `dev` e `preview` il relay è già attivo sulla stessa porta del gioco. Per provare l'online da più computer della stessa rete: `pnpm --filter brm-game dev --host`, poi l'indirizzo di rete che Vite stampa. Porta, indirizzo e modalità del server sono nel [TSD](../../TSD.md) §11.

| Pagina                     | Contenuto                                                                                                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                        | Il gioco (`index.html`). Con `?debug=1` espone l'interfaccia di debug ([PRD](../../PRD.md), RF-20); con `?stanza=CODICE`, il link d'invito, entra in quella stanza al primo tasto (RF-28) |
| `/dev/app-sandbox.html`    | La shell dell'app con renderer 2D e audio finti, solo in sviluppo                                                                                                                         |
| `/dev/render-sandbox.html` | La scena 3D con una simulazione guidata a caso, solo in sviluppo                                                                                                                          |
| `/dev/input-sandbox.html`  | Pagina di prova dell'input, solo in sviluppo                                                                                                                                              |

I parametri delle pagine sono nel [TSD](../../TSD.md) §12.1; gli strumenti di verifica nel [TSD](../../TSD.md) §12.11.

## 3. Design system

L'interfaccia è una festa di paese di sera: fogli color carta e pulsanti con ombre a gradino su un fondo blu notte, colori caldi di brace e scintilla per ciò che è attivo. Gli stili sono in `src/app/styles/` (`index.css` importa `base.css`, `screens.css`, `match.css`). Gli altri token CSS (font, curve, raggi, ombre, durate), la convenzione delle classi e le animazioni sono nel [TSD](../../TSD.md) §12.4.

### 3.1 Palette

Proprietà custom definite in `src/app/styles/base.css` (righe 3-28). I rapporti di contrasto sono quelli annotati nel file.

| Proprietà      | Valore                                            | Ruolo                                                                      |
| -------------- | ------------------------------------------------- | -------------------------------------------------------------------------- |
| `--night`      | `#141b3a`                                         | Sfondo della pagina; anche `theme-color` e sfondo iniziale in `index.html` |
| `--night-2`    | `#232c5c`                                         | Centro del gradiente radiale della radice e del pannello di errore         |
| `--night-deep` | `#0c1128`                                         | Bordo del gradiente, ombre                                                 |
| `--cream`      | `#fff4dc`                                         | Testo su sfondo notte                                                      |
| `--paper`      | `#f7e7c3`                                         | Fondo dei fogli e dei pulsanti                                             |
| `--paper-edge` | `#e3cc9a`                                         | Corda della miccia nel logo                                                |
| `--ink`        | `#2a1f3d`                                         | Testo e bordi sulla carta                                                  |
| `--ink-soft`   | `#574870`                                         | Testo secondario: 5:1 sulla carta più scura                                |
| `--ink-deep`   | `#140e1f`                                         | Testo sul colore di un posto: 4,5:1 sul rosso                              |
| `--ember`      | `#ff7a2f`                                         | Pulsante primario, anello di focus sulla carta                             |
| `--ember-deep` | `#d9541a`                                         | Ombre del testo, indicatori attivi                                         |
| `--ember-ink`  | `#b23d0c`                                         | Testo color brace sulla carta: 4,6:1                                       |
| `--spark`      | `#ffd23f`                                         | Focus e anello su sfondo notte, parola inferiore del logo                  |
| `--spark-deep` | `#e2a106`                                         | Variante scura di `--spark`                                                |
| `--danger`     | `#e5484d`                                         | Pericolo                                                                   |
| `--ring`       | `var(--spark)`; dentro `.mc-sheet` `var(--ember)` | Colore dell'anello di focus                                                |

Proprietà impostate a runtime: `--seat`, `--seat-dark`, `--seat-light` dal colore del posto (`src/app/ui/widgets.ts`); `--token` dal colore del potenziamento (`src/app/ui/hud.ts`, `src/app/ui/howtoScreen.ts`). Colori letterali ricorrenti: velo degli overlay `rgba(12,17,40,0.74)` e gradiente del pulsante di pericolo da `#d4383d` a `#b3292e` (`base.css`).

**Colori dei posti** (`src/contracts.ts`, righe 33-37). Valgono per l'interfaccia e, convertiti, per la scena 3D (`src/render/core/seats.ts`).

| Posto | Nome   | Colore    | Scuro     | Chiaro    |
| ----- | ------ | --------- | --------- | --------- |
| 0     | Rosso  | `#f0503c` | `#8f2415` | `#ffb3a6` |
| 1     | Blu    | `#3d8bff` | `#173f8f` | `#b5d4ff` |
| 2     | Giallo | `#ffc531` | `#96690a` | `#ffe9a8` |
| 3     | Verde  | `#3ecf7a` | `#12703a` | `#b6f2cf` |

I colori della scena 3D (cielo, luci, materiali, decorazioni) sono definiti per tema in `src/render/world/themes/` e nei moduli degli attori (§3.4).

### 3.2 Tipografia

Due famiglie: Titan One per i titoli, Fredoka per tutto il resto (`--font-display`, `--font-body` in `base.css`). Pacchetti, pesi caricati e famiglie di riserva sono nel [TSD](../../TSD.md) §12.3.

| Ruolo                                    | Famiglia                        | Peso |
| ---------------------------------------- | ------------------------------- | ---- |
| Logo e titoli delle schermate            | Titan One                       | 400  |
| Testo corrente                           | Fredoka                         | 500  |
| Pulsanti, righe delle opzioni, tasti     | Fredoka                         | 600  |
| Valori e sigle dei giocatori             | Fredoka                         | 700  |
| Etichette con il nome nella scena 3D     | Fredoka                         | 700  |
| Dettaglio tecnico nel pannello di errore | Carattere monospace del sistema | —    |

Il testo scala con la finestra: la dimensione di base dipende dalla larghezza e dall'altezza del viewport, con un minimo e un massimo ([TSD](../../TSD.md) §12.4). Le etichette nella scena si ridisegnano quando il font web è arrivato (`src/render/actors/tags.ts`).

### 3.3 Principi visivi

- **Carta su notte.** I contenuti stanno su fogli color carta con bordo d'inchiostro, sopra la scena 3D o un velo blu notte; pulsanti e fogli hanno un'ombra piena «a gradino» verso il basso.
- **Il caldo indica l'azione.** Brace per il pulsante primario e il focus sulla carta, scintilla per il focus sul fondo notte; l'anello di focus pulsa ed è sempre visibile.
- **Il colore del posto identifica il giocatore** ovunque: schede dell'HUD, posti della sala d'attesa, automi, etichette. Un glifo per posto (triangolo, quadrato, cerchio, croce) lo distingue anche senza il colore (`src/render/core/glyphs.ts`).
- **Movimento breve ed elastico.** Comparse a scatto, stelle e nastri animati; con la preferenza per meno movimento le animazioni si azzerano e scuotimento e lampi della scena si riducono (`base.css`, `src/render/renderer.ts`).
- **Niente immagini.** Logo, ghirlanda, mini mappe e icone sono SVG o CSS nel codice; le texture della scena sono disegnate con Canvas 2D (`src/render/world/painters.ts`).

### 3.4 Mondo 3D: arene, temi, personaggi

Gli elenchi di arene, temi, potenziamenti e automi sono nel [PRD](../../PRD.md) §5; l'architettura del renderer nel [SDD](../../SDD.md) §4.6.

- **Palco.** L'arena è un palco galleggiante sotto un cielo serale a gradiente con poche stelle; sotto si vede un villaggio dall'alto, con finestre accese e foschia, oppure il mare (`src/render/world/sky.ts`).
- **Temi.** Un tema decide cielo, luci, pavimento, muri, casse, materiali, colori dei detriti e delle decorazioni, e i dintorni del palco (`src/render/world/themeKit.ts`, `src/render/world/themes/`).
- **Festa.** Pali con fili di lampadine, ghirlande di gagliardetti e lanterne di carta corrono sui lati sinistro, lontano e destro; il lato verso la camera resta libero, così niente copre il campo. Le luci hanno un alone visibile anche senza bagliore e «respirano» (`src/render/world/festival.ts`).
- **Luci.** Luce d'ambiente cielo/terra, luce principale calda da davanti a sinistra (l'unica con ombre) e controluce colorata da dietro (`src/render/world/lighting.ts`).
- **Automi.** Stesso corpo di latta nel colore del posto, faccia scura, acciaio e ottone, chiave di carica; cambia il copricapo. Camminano, oscillano da fermi, sbattono le palpebre, si schiacciano, cadono e ballano alla vittoria; lo scudo è una bolla azzurra (`src/render/actors/automaton.ts`, `src/render/actors/players.ts`).
- **Camera.** Inquadra tutta l'arena tenendo conto dello spazio dell'HUD; nella demo orbita lentamente; a fine round si avvicina al vincitore (`src/render/core/camera.ts`). Gli scoppi e i crolli scuotono la camera, se lo scuotimento è attivo.
- **Effetti.** Scintille, stelle, braci, fumo, detriti delle casse e luci lampo prestate agli scoppi (`src/render/fx/`).
- **Qualità.** Il livello scelto cambia densità dei pixel, ombre (a qualità bassa dischi scuri al posto delle ombre), bagliore e quantità di particelle (`src/render/core/quality.ts`; valori nel [TSD](../../TSD.md) §12.6).

## 4. Schermate e layout

La pagina è un contenitore fisso `.mc-root` con la scena 3D (`.mc-stage`) e, sopra, l'interfaccia (`.mc-ui`). Gli strati, dal basso: interfaccia della partita, menu, impostazioni e avvisi (`src/app/app.ts`). Le schermate (`.mc-screen`) sono centrate; gli overlay sono fogli centrati su un velo. Dietro titolo, menu, sala d'attesa, «Gioca online», stanza, «Come si gioca» e impostazioni gira la demo ([PRD](../../PRD.md), RF-01). Cosa fa ogni schermata è nel [PRD](../../PRD.md) §4.

| Schermata                     | Disposizione                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Stili                     |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Titolo                        | Ghirlanda, logo grande ruotato con miccia e scintilla, motto, invito che «respira», riga sui giocatori                                                                                                                                                                                                                                                                                                                                                                                                                 | `screens.css`, `base.css` |
| Menu                          | Tabellone con ghirlanda e colonna di quattro pulsanti, riga di aiuto                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `screens.css`             |
| Gioca online                  | Stesso tabellone del menu: titolo, frase, «Crea una stanza», «oppure», il campo del codice (un foglio con l'etichetta e le lettere grandi e spaziate, con anello di focus come un pulsante), «Entra», una riga di messaggio (verde menta, color scintilla per gli errori) e l'aiuto                                                                                                                                                                                                                                    | `screens.css`             |
| Stanza                        | Come la sala d'attesa, con un'intestazione: a sinistra «Stanza» e il codice su un'etichetta color scintilla, a destra il link d'invito con «Copia link» e una riga con il numero di computer e chi sceglie le opzioni. I giocatori degli altri computer hanno «In rete» e il ping al posto del dispositivo, e solo i posti di questo computer hanno le frecce dei comandi; per chi non ha creato la stanza le opzioni sono in sola lettura, senza frecce, e «INIZIA!» non c'è                                          | `screens.css`             |
| Sala d'attesa                 | In alto quattro posti affiancati (volto, nome o «Posto libero», dispositivo fra due frecce rotonde che lo cambiano, tasti, invito ad entrare); il cursore sulle frecce di un posto le chiude in una pillola color scintilla, come una riga delle opzioni, e un posto che aspetta il controller dice, color brace al posto dei tasti, di premerne il tasto azione. Al centro le righe delle opzioni e la scheda dell'arena con mini mappa; in basso «INIZIA!», riga di stato, modi per entrare e aiuto alla navigazione | `screens.css`             |
| Come si gioca                 | Foglio a colonne: regole, riquadro «Finale», tabella dei comandi per dispositivo (con più di un tipo di controller le righe si stringono, per stare nel foglio a 16:9), note sulla pausa e sui controller non rilevati, legenda dei potenziamenti                                                                                                                                                                                                                                                                      | `screens.css`             |
| Impostazioni                  | Foglio con una riga per voce (indicatori a dieci tacche per i volumi, Sì/No per gli interruttori) e un avviso; variante sopra la partita in pausa                                                                                                                                                                                                                                                                                                                                                                      | `screens.css`             |
| Conto alla rovescia e annunci | «Round N», cifre, «VIA!», banner del Finale al centro della scena                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `match.css`               |
| Partita                       | HUD in alto su tre colonne: schede dei giocatori ai lati, tempo al centro. Sotto gli 800 px di larghezza le schede vanno a capo                                                                                                                                                                                                                                                                                                                                                                                        | `match.css`               |
| Pausa                         | Foglio con tre pulsanti e nota facoltativa; variante di conferma per l'abbandono. Online la nota dice che la partita non si ferma, e la conferma che si esce dalla stanza                                                                                                                                                                                                                                                                                                                                              | `match.css`               |
| Risultato del round           | Nastro con il vincitore o «Pareggio!», tabellone con le stelle, «Avanti» con barra di avanzamento                                                                                                                                                                                                                                                                                                                                                                                                                      | `match.css`               |
| Fine partita                  | Vincitore con corona, tabella Round vinti / KO inflitti, tre pulsanti. Online il secondo è «Stanza»; chi non ha creato la stanza ha Rivincita e Stanza spenti e, sotto, una nota su chi decide                                                                                                                                                                                                                                                                                                                         | `match.css`               |
| Errore                        | Foglio con titolo, messaggio, consiglio, dettaglio tecnico e «Ricarica»                                                                                                                                                                                                                                                                                                                                                                                                                                                | `screens.css`             |

Gli avvisi dei controller e del gioco online compaiono in basso a destra; in sala d'attesa e nella stanza salgono in alto, per non coprire i posti (`base.css`, `src/app/ui/toasts.ts`). L'avviso di perdita della grafica 3D è disegnato dal renderer con stili in linea (`src/render/renderer.ts`). Le schermate si controllano a ogni dimensione con `dev/app-flows/tour.mjs` ([TSD](../../TSD.md) §12.11).

## 5. Comandi e dispositivi

La tabella dei comandi per giocatore è in `README.md` (sezione «Comandi»); le mappature complete di tasti e pulsanti sono nel [TSD](../../TSD.md) §12.7. Qui si descrive come il gioco presenta i comandi.

- **Etichette dei dispositivi.** Le tastiere si chiamano «Tastiera · WASD», «Tastiera · Frecce», «Tastiera · IJKL», «Tastiera · Tastierino»; i controller «Controller N» (`src/input/labels.ts`).
- **Tasti.** I tasti sono letti per posizione fisica, quindi valgono con qualunque layout. Le scritte sui tasti seguono il layout reale dove il browser lo comunica (solo Chromium), altrimenti quelle della tastiera americana; i tasti speciali hanno nomi italiani: Spazio, Invio, «Maiusc dx» (`src/input/labels.ts`, `src/input/environment.ts`). Nell'interfaccia i tasti sono disegnati come tasti fisici (classe keycap, [TSD](../../TSD.md) §12.4).
- **Controller.** Il movimento è indicato come «Levetta / Croce»; il tasto azione dipende dai pulsanti frontali riconosciuti: «A / ✕» per i controller standard, «A / B / X / Y» per i joypad con lettere, «Pulsanti 1–4» per quelli numerati (`src/input/labels.ts`).
- **Dove si vedono.** Ogni posto della sala d'attesa mostra dispositivo e tasti del giocatore seduto; la sala d'attesa elenca come entrare; «Come si gioca» ha una tabella dei comandi per dispositivo; il titolo invita a premere un tasto qualsiasi.
- **Scelta dei comandi.** Prima della partita ogni giocatore seduto cambia i suoi comandi con le frecce attorno al dispositivo del suo posto: con il mouse, o scendendo dal posto con il cursore e premendo sinistra o destra con un dispositivo qualsiasi. Il giro è «Tastiera · WASD», «Tastiera · Frecce», «Tastiera · IJKL», «Tastiera · Tastierino», «Controller», e salta gli schemi già usati dagli altri posti dello stesso computer. Con «Controller» il posto aspetta: lo prende il primo controller senza posto che preme il tasto azione, anche uno che il browser non vedeva ancora, e intanto la partita non parte. Un posto che ha già un controller lo tiene; il dispositivo lasciato torna libero e può entrare in un altro posto ([PRD](../../PRD.md), RF-06).
- **Menu.** In ogni menu ci si muove con i comandi di movimento di qualsiasi dispositivo, si conferma con il tasto azione e si torna indietro con Esc o Backspace, o con B e Select del controller (sui joypad senza disposizione standard solo con Select, perché tutti i pulsanti frontali piazzano mortaretti: `src/input/gamepad.ts`). Tenendo premuta una direzione il cursore si ripete. Subito dopo un cambio di schermata le conferme vengono ignorate per un istante, per evitare doppie pressioni ([TSD](../../TSD.md) §12.6). I menu rispondono anche al mouse.
- **Vibrazione.** Il controller del giocatore eliminato vibra, se lo supporta.
- **Gioca online.** Il campo del codice è un vero campo di testo: quando il cursore ci arriva prende la tastiera, che scrive le lettere (si può incollare anche il link d'invito intero); Invio entra, Esc torna indietro, freccia su e giù escono dal campo. I controller lo attraversano senza scrivere: per entrare in una stanza con il solo controller serve il link.
- **Stanza.** Si entra e si esce dai posti, e si cambiano i comandi, come in sala d'attesa, con i dispositivi di questo computer. Esc della tastiera esce dalla stanza; «indietro» di un controller seduto prima libera il suo posto. Solo chi ha creato la stanza cambia le opzioni e dà il via, con «INIZIA!» o con Start / P.

## 6. Audio

Tutto il suono è sintetizzato al momento con Web Audio: non ci sono file audio (`src/audio/`). Gli elenchi di musiche ed effetti sono nel [PRD](../../PRD.md) §5.5 e §5.6; livelli e parametri nel [TSD](../../TSD.md) §12.8.

- **Sblocco.** Il contesto audio nasce al primo gesto del giocatore (tasto, pulsante o clic), come chiedono i browser; prima il gioco è muto.
- **Mix.** Effetti e musica hanno canali separati, regolabili dalle impostazioni insieme al volume generale; un limitatore finale evita la saturazione. Gli scoppi simultanei suonano più piani, così una reazione a catena non satura.
- **Spazio.** Gli effetti di gioco sono spostati a sinistra o a destra secondo la colonna in cui avvengono.
- **Musica.** Tre brani di festa paesana: calmo nei menu, danza da banda nel round, la stessa danza più veloce e più alta nel Finale. I cambi di brano sono in dissolvenza incrociata; durante il conto alla rovescia e a fine round la musica tace.
- **Pausa.** La musica si abbassa e si attutisce.
- **Demo.** La demo dietro i menu non produce effetti sonori.
- **Senza audio.** Se Web Audio manca o fallisce, il gioco continua muto ([PRD](../../PRD.md), RF-19).

## 7. Testi e lingua

- **Lingua.** Tutto in italiano (`lang="it"` in `index.html`). Le parole non italiane mostrate al giocatore sono «CPU», «Round», «KO», «Controller», le sigle «G1»–«G4» e i nomi di tasti e pulsanti come «Esc», «Start» e «Select» (`src/app/strings.ts`, `src/input/labels.ts`).
- **Dove stanno.** Tutti i testi per i giocatori sono in `T` di `src/app/strings.ts`; fanno eccezione le etichette di dispositivi e tasti (`src/input/labels.ts`) e i messaggi della grafica 3D non disponibile o interrotta (`src/render/renderer.ts`). L'elenco delle sezioni è nel [PRD](../../PRD.md) §5.7.
- **Tono.** Il lessico è quello della sagra: mortaretti, polvere, miccia, botti, automi di latta, «Il re della sagra». Frasi brevi, seconda persona singolare negli inviti e nei consigli.
- **Testi non mostrati.** I messaggi di errore interni (per esempio in `src/app/match.ts`, `src/sim/game.ts`, `src/sim/arenas.ts`) e gli avvisi in console sono in inglese; non arrivano al giocatore, salvo come dettaglio tecnico nel pannello di errore.
- **Gioco online.** I testi del gioco online sono nella sezione `T.online` di `strings.ts`: schermata «Gioca online», messaggi di collegamento e di rifiuto, avvisi della partita e testi della stanza (`T.online.room`). Chi ha creato la stanza è sempre detto così, senza una parola inglese come «host».
- **Ripetizioni e residui.** «FINALE!» compare due volte in `strings.ts`, per l'HUD e per il banner. Le stringhe `T.common.on` e `T.common.off` non sono usate: le impostazioni mostrano Sì/No ([PRD](../../PRD.md), B-09).

## 8. Note di configurazione dell'app

I valori completi sono nel [TSD](../../TSD.md) §12.10 (Vite e Vitest) e §8.2 (`tsconfig.json`).

- **Vite.** `base: './'`, così la build funziona anche da una sottocartella; target `es2022`; soglia di avviso sulla dimensione dei file alzata, perché three.js sta nel bundle unico ([TSD](../../TSD.md) §19.2, PN-04).
- **Porta.** `dev` e `preview` usano la porta 3040 con `--strictPort`: se è occupata il comando fallisce invece di cambiare porta (`package.json`). `serve` usa la 3040 o la porta di `PORT`.
- **TypeScript.** `tsconfig.json` estende il preset `@repo/typescript-config/vite.json`.
- **ESLint.** Usa il preset `@repo/eslint-config/vite`; la regola `turbo/no-undeclared-env-vars` è spenta per `dev/**` e `scripts/**`, script lanciati a mano con Node e non come task di Turbo ([TSD](../../TSD.md) §9.1).
- **Vitest.** Test in `tests/**/*.test.ts`, ambiente `node`: nessun DOM, i moduli del browser si provano con fake dedicati. Il torneo degli avversari parte solo con `VITE_BOT_TOURNAMENT=1` ([PRD](../../PRD.md), B-10).
- **Server.** `server/` contiene il relay delle partite online e il server Node che serve la build (`pnpm serve:brm-game`). In `dev` e `preview` il relay lo aggancia al server di Vite un plugin di `vite.config.ts`, che lo carica con Node attraverso `server/hooks.mjs` e non dentro il bundle della configurazione. `tsconfig.json` controlla anche `server/`, con i tipi di Node ([TSD](../../TSD.md) §8.2); le variabili d'ambiente del server sono dichiarate nel task `serve` di `turbo.json` ([TSD](../../TSD.md) §6). In produzione il relay gira da solo su Render, nell'immagine Docker di `Dockerfile` (con il contesto ridotto da `Dockerfile.dockerignore`) descritta da `render.yaml` alla root, e risponde ai controlli di salute su `/healthz` ([TSD](../../TSD.md) §18).
- **Indirizzo del relay.** Il gioco lo cerca accanto alla pagina (`/net`, sullo stesso host); `VITE_NET_URL`, letta alla build, lo sposta altrove ([TSD](../../TSD.md) §11).

## 9. Decisioni

Le decisioni prese il 2026-12-14 sull'app (nome del workspace, porta, preset, strumenti, relay del gioco online) sono nel [SDD](../../SDD.md) §7.1; quelle di prodotto, compresa la modalità online, nel [PRD](../../PRD.md) §13. La pubblicazione del relay su Render, del 2026-12-15, è la DD-63 del SDD.

## 10. Limiti noti

Limiti dei browser, dell'hardware e della rete, non difetti del codice. Le fonti sono `README.md`, `src/input/`, `src/net/` e `render.yaml`. I problemi del codice e della configurazione sono nel [TSD](../../TSD.md) §19.

| Limite                        | Effetto                                                                                                                                                                                                                    | Cosa fare                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Tasti premuti insieme         | Molte tastiere non registrano più di qualche tasto alla volta: con tre o quattro giocatori sulla stessa tastiera alcuni comandi si perdono                                                                                 | Usare almeno un controller                                                                                                    |
| Controller non visibile       | Il browser mostra un controller alla pagina solo dopo la pressione di un suo pulsante; Firefox la vuole per ogni controller                                                                                                | In sala d'attesa premere il tasto azione del controller, che lo fa anche entrare, o gli dà il posto che aspetta un controller |
| Controller perso dal browser  | A volte, per esempio dopo uno standby del PC, il browser smette di vedere un controller che il sistema riconosce: non compare neanche premendo i suoi pulsanti o ricollegandolo ([TSD](../../TSD.md) §12.7)                | Riavviare il browser (in Chrome `chrome://restart` riapre le schede); chiudere le finestre può non bastare                    |
| Controller D-input o Android  | Molti controller Bluetooth numerano i pulsanti a modo loro; il gioco riconosce solo i modelli più diffusi (`src/input/padModels.ts`)                                                                                       | Se Start o Select non rispondono, o un grilletto mette in pausa, passare il controller in modalità X-input                    |
| Croce su Linux e Safari       | La croce di alcuni joypad generici non arriva al browser                                                                                                                                                                   | Giocare con la levetta                                                                                                        |
| Steam Input                   | Con Steam aperto, il layout desktop può far premere al controller tasti della tastiera: entra anche una tastiera e il suo automa si muove. Il codice non lo gestisce                                                       | Disattivare Steam Input per il layout desktop o chiudere Steam                                                                |
| Ctrl destro                   | Escluso dai comandi: con Ctrl premuto i tasti degli altri giocatori diventerebbero scorciatoie del browser (`src/input/schemes.ts`)                                                                                        | —                                                                                                                             |
| WebGL 2                       | Senza WebGL 2 il gioco non parte e mostra il pannello di errore                                                                                                                                                            | Aggiornare il browser o attivare l'accelerazione hardware                                                                     |
| Schermi touch                 | Non ci sono comandi touch per giocare ([PRD](../../PRD.md) §7)                                                                                                                                                             | —                                                                                                                             |
| Ritardo online                | Online un comando parte per il relay e torna a tutti i computer, compreso il proprio: l'automa risponde dopo un viaggio di andata e ritorno più due tick. Il gioco non anticipa i comandi ([SDD](../../SDD.md) §12)        | Giocare con una connessione vicina al relay; meglio il cavo del Wi-Fi                                                         |
| Connessione persa             | Chi perde la connessione esce dalla stanza e non può rientrare nella partita in corso; dal round dopo i suoi automi li guida una CPU                                                                                       | Rientrare con il codice quando la stanza torna alla sala d'attesa, a fine partita                                             |
| Relay addormentato            | Con il piano gratuito di Render il relay si ferma dopo 15 minuti senza traffico: la prima connessione dopo una pausa aspetta che riparta, circa un minuto, e può finire con «Il server delle partite online non risponde.» | Riprovare dopo un minuto ([TSD](../../TSD.md) §18)                                                                            |
| Copia del link                | Il browser permette di copiare negli appunti solo da una pagina sicura (HTTPS o `localhost`): sulla rete di casa «Copia link» non riesce e lo dice                                                                         | Dettare il codice, o copiare il link che la stanza mostra                                                                     |
| Stesso gioco su ogni computer | Il relay rifiuta un computer con un'altra versione del protocollo; con versioni diverse del gioco le partite divergono e si chiudono                                                                                       | Ricaricare la pagina su ogni computer dopo un aggiornamento                                                                   |
