# SDD — Software Design Document

> **Documentazione di progetto** — [BRD](./BRD.md) (perché) · [MRD](./MRD.md) (per chi) · [PRD](./PRD.md) (cosa) · **SDD** (come) · [TSD](./TSD.md) (con quali specifiche) · [PRD di `brm-game`](./apps/brm-game/PRD.md) e [PRD di `brm-web`](./apps/brm-web/PRD.md) (dettaglio delle app). Le regole su quando aggiornare ciascun file sono in [`AGENTS.md`](./AGENTS.md).

| Campo                | Valore                                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Progetto             | `progetto-brm` — monorepo con le app `brm-game` («Miccia Corta») e `brm-web` (la landing page)                                                          |
| Oggetto              | Architettura, moduli, flussi e decisioni di design                                                                                                      |
| Ultimo aggiornamento | 2026-12-15                                                                                                                                              |
| Stato                | Prima stesura, ricavata dal repository dopo la migrazione a monorepo; il 2026-12-14 aggiunte l'architettura di `brm-web` (§5) e il gioco online (§4.13) |

## 1. Scopo e perimetro

Questo documento spiega com'è progettato il sistema: la struttura del monorepo, l'architettura delle due app, il gioco `brm-game` (§4) e la sua landing page `brm-web` (§5), il ruolo dei pacchetti condivisi, le decisioni prese e le loro conseguenze.

Versioni, parametri numerici, comandi ed elenchi di dettaglio stanno nel [TSD](./TSD.md). Le regole del gioco e ciò che il prodotto deve fare stanno nel [PRD](./PRD.md); schermate, palette e testi del gioco nel [PRD di `brm-game`](./apps/brm-game/PRD.md); design system, sezioni, contenuti copiati dal gioco e screenshot della landing page nel [PRD di `brm-web`](./apps/brm-web/PRD.md).

Convenzione sui percorsi: nel §4 i percorsi sono relativi a `apps/brm-game/`, nel §5 a `apps/brm-web/`. Altrove sono relativi alla root del repository, tranne quelli che iniziano con `src/`, `tests/` o `dev/`, relativi anch'essi a `apps/brm-game/`. Dove serve, il percorso è scritto per intero.

## 2. Contesto del sistema

```mermaid
flowchart LR
  players(["2-4 giocatori<br/>davanti allo stesso schermo"]) -->|"tastiere, controller"| browser["Browser"]
  remote(["Giocatori online<br/>fino a 4 computer"]) -->|"tastiere, controller"| others["Browser degli<br/>altri computer"]
  browser <-->|"WebSocket /net<br/>solo online"| relay["relay<br/>server Node (server/)"]
  others <-->|"WebSocket /net"| relay
  visitors(["Visitatori<br/>della landing page"]) -->|"mouse, tocco, tastiera"| browser
  browser -->|"pagina, script, stili, font"| game["brm-game<br/>sito statico (dist/)"]
  browser -->|"pagina, script, stili, font, screenshot"| web["brm-web<br/>sito statico (dist/)"]
  web -.->|"«Gioca nel browser»<br/>VITE_GAME_URL"| game
  browser -.->|"impostazioni"| ls[("localStorage")]
  browser -->|"WebGL 2"| gpu["Scheda video"]
  browser -->|"Web Audio"| speakers["Altoparlanti"]
  browser -->|"Gamepad API"| pads["Controller"]
  build["vite build<br/>una per app"] -->|"genera"| game
  build -->|"genera"| web
```

| Elemento esterno | Relazione                                                                                                                            | Quando                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| Browser          | Scarica la pagina e i suoi file, esegue tutto il gioco e tutta la landing page                                                       | A ogni partita e a ogni visita            |
| WebGL 2          | Disegna la scena 3D; senza WebGL 2 il gioco mostra un pannello di errore (§4.11)                                                     | Dall'avvio                                |
| Web Audio        | Sintetizza musica ed effetti; senza, il gioco resta muto (§4.11)                                                                     | Dal primo gesto dell'utente               |
| Gamepad API      | Fornisce i controller collegati; se una policy la nega, funzionano le sole tastiere (`apps/brm-game/src/input/environment.ts:49-57`) | A ogni frame                              |
| `localStorage`   | Conserva le impostazioni; se manca, il gioco funziona senza salvarle (§4.12)                                                         | A ogni modifica delle impostazioni        |
| WebSocket        | Collega il gioco al relay per le partite online; senza relay il gioco locale funziona e «Gioca online» lo dice (§4.13)               | Da «Gioca online» all'uscita dalla stanza |

WebGL 2, Web Audio, Gamepad API, `localStorage` e WebSocket servono solo al gioco. La landing page non usa nessuno dei cinque: è DOM, SVG, CSS e Canvas 2D (§5).

Il sistema non ha database, account né analytics. L'unica parte lato server è il relay del gioco online (`apps/brm-game/server/`, §4.13): un processo Node che tiene le stanze in memoria e inoltra i comandi, senza eseguire le regole né salvare nulla. Il gioco locale e la landing page sono solo client e non fanno chiamate di rete oltre a scaricare i propri file. I font arrivano dai pacchetti `@fontsource` e finiscono nella build di ciascuna app; nel gioco non ci sono altri asset: texture e suoni sono generati dal codice (§4.6, §4.8). Gli unici file d'immagine sono gli screenshot del gioco inclusi nella landing page (§5.5).

**Legame tra le due app.** `brm-game` e `brm-web` sono due siti statici indipendenti e non condividono codice: la pagina non importa nessun modulo del gioco (§5.5). L'unico legame è un collegamento: i pulsanti «Gioca nel browser» della pagina aprono l'indirizzo del gioco, scritto in `index.html` al momento della build a partire da `VITE_GAME_URL` (§5.2). Ognuna delle due si può ospitare su un hosting statico qualsiasi; il gioco online chiede in più un processo Node per il relay (§9).

## 3. Struttura del monorepo

```txt
progetto-brm/
├── apps/
│   ├── brm-game/             App Vite + TypeScript + three.js: il gioco «Miccia Corta»
│   │   ├── src/              Codice del gioco (§4.1)
│   │   ├── tests/            Test Vitest
│   │   ├── dev/              Sandbox e flow per l'harness di screenshot
│   │   ├── scripts/shot.mjs  Harness di screenshot con playwright-core
│   │   ├── server/           Relay del gioco online e server Node della build (§4.13)
│   │   ├── index.html        Pagina unica
│   │   └── vite.config.ts    Configurazione di Vite e Vitest
│   └── brm-web/              App Vite + TypeScript senza framework: la landing page del gioco
│       ├── src/              Codice della pagina (§5.1)
│       ├── tests/            Test Vitest del campo di prova
│       ├── scripts/          screens.mjs: screenshot del gioco per la pagina (§5.5)
│       ├── index.html        Tutto il contenuto della pagina
│       └── vite.config.ts    Configurazione di Vite e Vitest
├── packages/
│   ├── eslint-config/        @repo/eslint-config — configurazioni ESLint (./base, ./vite)
│   └── typescript-config/    @repo/typescript-config — preset per tsconfig (base.json, vite.json)
├── scripts/
│   └── clean.mjs             Riporta il repository allo stato di un clone
├── .husky/                   Hook git e loro installatore
├── .agents/skills/           Skill per agenti AI, copiate anche in .claude/skills/
├── .vscode/                  Impostazioni dell'editor e sessioni del terminale
├── AGENTS.md                 Regole per gli agenti AI: fonte unica (CLAUDE.md rimanda lì)
├── BRD.md  MRD.md  PRD.md  SDD.md  TSD.md
├── package.json              Script di root, tutti instradati su Turborepo tranne format, clean e hook
├── pnpm-workspace.yaml       Workspace e catalog delle versioni condivise
└── turbo.json                Grafo dei task
```

**Grafo delle dipendenze tra workspace.** Le due app dipendono dai due pacchetti interni, solo in sviluppo (`apps/brm-game/package.json`, `apps/brm-web/package.json`). Le app non dipendono l'una dall'altra, e nemmeno i pacchetti. La root non dipende da nessun workspace.

```mermaid
flowchart LR
  game["brm-game"] -->|"devDependency, workspace:*"| eslint["@repo/eslint-config"]
  game -->|"devDependency, workspace:*"| ts["@repo/typescript-config"]
  web["brm-web"] -->|"devDependency, workspace:*"| eslint
  web -->|"devDependency, workspace:*"| ts
```

**Grafo dei task di Turborepo** (`turbo.json`). `build`, `lint` e `check-types` dipendono dallo stesso task nei workspace da cui il workspace dipende (`^`); oggi i due pacchetti non hanno script, quindi Turborepo esegue solo i task delle app. `preview` dipende dalla `build` dello stesso workspace, e così `serve`, che solo `brm-game` ha: avvia il server Node dell'app, con la build e il relay (§4.13). `dev`, `preview` e `serve` sono persistenti e non vanno in cache. Le due app hanno gli stessi sei task con gli stessi comandi; cambia solo la porta di `dev` e `preview` (3040 il gioco, 3041 la pagina). Lo script `screens` di `brm-web` non è un task di Turborepo: si lancia con `pnpm --filter brm-web screens` (§8).

```mermaid
flowchart LR
  subgraph apps["brm-game, brm-web"]
    b["build<br/>tsc --noEmit && vite build"]
    p["preview<br/>vite preview"] --> b
    s["serve (solo brm-game)<br/>node server/start.mjs"] --> b
    d["dev<br/>vite"]
    t["test<br/>vitest run"]
    l["lint<br/>eslint"]
    c["check-types<br/>tsc --noEmit"]
  end
  b -.->|"^build"| pk["pacchetti: nessuno script"]
  l -.->|"^lint"| pk
  c -.->|"^check-types"| pk
```

Gli script di root, le opzioni di cache e gli input dei task sono descritti nel [TSD](./TSD.md) §5 e §6.

## 4. Architettura dell'app `brm-game`

### 4.1 Struttura delle cartelle

```txt
apps/brm-game/src/
├── main.ts           Ingresso: font, CSS, composizione dei moduli
├── contracts.ts      Interfacce tra i moduli, colori dei posti, API di debug
├── config.ts         Parametri di gioco in secondi e in tick
├── sim/              Regole deterministiche: types, game, arenas, rng, bot, bot-forecast, bot-search
├── render/           Presentazione three.js
│   ├── core/         Camera, qualità, post-processing, risorse GPU, kit di modellazione, glifi
│   ├── world/        Arena, cielo, luci, festival, painter delle texture, temi (themes/)
│   ├── actors/       Automi, cariche, fiamme, power-up, etichette
│   └── fx/           Particelle, detriti, luci lampo, ombre blob
├── input/            Tastiere e gamepad: schemi, layout dei pad, modelli, etichette, ambiente
├── audio/            Web Audio: manager, musica, effetti, primitive di sintesi
├── net/              Gioco online: protocollo con il relay, sessione WebSocket (§4.13)
└── app/              Shell: schermate, flusso del match, ciclo principale, impostazioni, errori
    ├── ui/           Una vista per schermata o pannello, più widget e focus
    └── styles/       CSS: base, screens, match
```

Le cartelle `render/`, `input/` e `audio/` non si importano a vicenda: dipendono solo da `contracts.ts`, da `config.ts` e dal modello dati `sim/types.ts`. `sim/` dipende solo da `config.ts` e `contracts.ts`. `net/` dipende da `config.ts`, `contracts.ts` e dai dati della simulazione (le arene e i tipi). Solo `app/` importa le funzioni della simulazione e collega i moduli (§4.2). Questo si verifica dagli import dei file in `src/`; nessuna regola di lint lo impone.

Fuori da `src/`, `server/` contiene il relay del gioco online e il server Node dell'app (§4.13). Da `src/` importa solo moduli senza DOM: `net/protocol.ts`, `config.ts`, `contracts.ts` e `app/timing.ts`.

### 4.2 Avvio e composizione dei moduli

`src/main.ts` importa font e CSS, cerca l'elemento `#app` e chiama `startApp(root, modules)`, passando le quattro factory dei moduli: `createRenderer`, `createInputManager`, `createAudioManager`, `createBot` (`src/main.ts:14-17`). Il tipo `AppModules` le elenca (`src/app/index.ts`), con una quinta facoltativa, `socketFactory`, che apre le connessioni con il relay: di serie è il WebSocket del browser, i test la sostituiscono (§4.13).

```mermaid
flowchart TB
  main["main.ts"] -->|"factory"| start["startApp (app/index.ts)"]
  start --> app["app.ts: schermate, attract, impostazioni"]
  app --> flow["matchFlow.ts: round, pausa, risultati"]
  flow --> round["round.ts: stato, bot, input per tick"]
  round --> sim["sim/game.ts: stepGame"]
  flow --> r["GameRenderer"]
  flow --> a["AudioManager"]
  app --> i["InputManager"]
  round --> bots["BotController × CPU"]
```

Perché l'iniezione: l'app dipende solo dalle interfacce di `src/contracts.ts`, quindi ogni modulo si sostituisce con un'altra implementazione senza toccare la shell. Il repository lo usa in tre punti:

- la sandbox dell'app (`dev/app-sandbox.ts`) passa un renderer su canvas 2D e un audio che registra le chiamate;
- `startApp` sostituisce l'audio con una versione muta se la creazione fallisce (§4.11);
- i test della shell usano fake inline (`tests/app/`).

`startApp` crea anche il registro degli errori, legge `?debug=1`, calcola l'indirizzo del relay (§4.13) e costruisce i due livelli DOM `.mc-stage` (canvas) e `.mc-ui` (interfaccia). Restituisce un `AppHandle` con `dispose()`.

### 4.3 Contratti tra i moduli

`src/contracts.ts` è il punto in cui i moduli si incontrano. Il commento iniziale fissa la regola: ogni modulo è costruito solo contro queste interfacce, e `src/app` è l'unico posto che li collega (`src/contracts.ts:1-10`).

| Interfaccia     | Chi la implementa                                        | Chi la usa                  | Punti chiave                                                                                                                            |
| --------------- | -------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `GameRenderer`  | `src/render` (`createRenderer`)                          | `app/`                      | `startRound` ricostruisce la scena; `syncTick(state, events)` dopo ogni passo; `render(alpha, dt)` a ogni frame; `celebrate`, `dispose` |
| `InputManager`  | `src/input` (`createInputManager`)                       | `app/`                      | `poll()` a ogni frame; `sample(device)` per tick; azioni di menu indipendenti dal dispositivo; `reset`, `rumble`                        |
| `AudioManager`  | `src/audio` (`createAudioManager`), `app/silentAudio.ts` | `app/`                      | `unlock()` da un gesto; `playMusic`, `play`, `handleGameEvents`, `setPaused`                                                            |
| `BotController` | `src/sim/bot.ts` (`createBot`)                           | `app/round.ts`              | `update(state)` restituisce un `PlayerInput`, una volta per tick, senza modificare lo stato                                             |
| `DebugApi`      | `app/`                                                   | `scripts/shot.mjs` e i flow | Esposta come `window.__mc` solo con `?debug=1`                                                                                          |

Tre regole del contratto reggono il resto del design:

- **Lo stato è la fonte di verità.** Il renderer riconcilia i propri oggetti con le liste dello stato (giocatori, cariche, fiamme, power-up, griglia) per id o per cella a ogni `syncTick`; gli eventi guidano solo gli effetti una tantum (`src/contracts.ts:80-83`).
- **Il tempo reale non entra nella simulazione.** Il renderer riceve `alpha` per interpolare tra due tick e `dt` reale per gli effetti; con il gioco in pausa `dt` vale 0 e gli effetti si fermano (`src/contracts.ts:95-100`).
- **Gli input sono campionati per tick.** La pressione della carica è agganciata e consegnata da una sola chiamata a `sample()`, anche se pressione e rilascio cadono tra due tick (`src/contracts.ts:143-149`).

Online il contratto ha in più un tipo di partecipante, `remote`, per i giocatori degli altri computer, le schermate `online` e `room` e `getOnline()` nell'API di debug (§4.13).

I colori dei posti (`SLOT_LOOKS`) stanno nel contratto perché identificano un giocatore allo stesso modo in 3D, nell'HUD e nei menu (`src/contracts.ts:32`). I valori sono nel [PRD di `brm-game`](./apps/brm-game/PRD.md) §3.1.

### 4.4 Simulazione

La simulazione (`src/sim/`) è TypeScript puro: niente DOM, niente three.js, niente timer, niente `Math.random()`. Lo stesso seme con gli stessi input produce sempre lo stesso round, e `GameState` è un dato serializzabile in JSON (`src/sim/types.ts:1-7`).

- **Passo.** `stepGame(state, inputs)` avanza di un tick e restituisce gli eventi di quel tick; l'ordine delle fasi è scritto nell'intestazione RULES di `src/sim/types.ts:20-38`. Le regole in parole sono nel [PRD](./PRD.md) §4, i valori nel [TSD](./TSD.md) §12.6.
- **Unità.** Le durate delle regole sono scritte direttamente in tick interi in `src/config.ts` (i secondi sono nei commenti); solo la durata del round, scelta in secondi, è convertita con `secondsToTicks` (`src/sim/game.ts:315`). Così ogni confronto nella simulazione avviene su numeri interi.
- **Caso.** Un generatore mulberry32 con un solo intero a 32 bit dentro lo stato (`state.rng`, `src/sim/rng.ts`). Copiare lo stato copia anche il generatore.
- **Semi.** L'app estrae un seme nuovo per ogni round con `Math.random` (`src/app/match.ts:168-170`), fuori dalla simulazione; l'API di debug può imporlo. Dal seme del round derivano anche i bot (`src/app/round.ts:22`) e il generatore del renderer, che si riallinea a ogni `startRound` (`src/render/renderer.ts:274`): un round si rigioca identico, effetti visivi casuali compresi.
- **Contenuto casuale deterministico.** Le casse che nascondono un power-up sono una quota fissa, divisa tra i tipi con il metodo dei resti maggiori e poi rimescolata con il generatore del round (`src/sim/game.ts:217-234`): la quantità di ogni power-up non dipende dalla fortuna, la posizione sì.
- **Strumenti.** `cloneState` e `hashState` (FNV-1a del JSON senza eventi) servono ai test di determinismo (`src/sim/game.ts:199-212`, `tests/sim/determinism.test.ts`).
- **Arene.** Sono stringhe di caratteri convertite da un parser che controlla bordo e dimensioni minime (`src/sim/arenas.ts`). I test verificano simmetria, connessione dopo ogni crollo e zona sicura (`tests/sim/arenas.test.ts`).

### 4.5 Ciclo di gioco e tempo

Il ciclo principale gira su `requestAnimationFrame` e separa due tempi: la simulazione avanza a passo fisso, il disegno segue i frame del monitor.

1. `InputManager.poll()` legge i gamepad e aggiorna la ripetizione automatica.
2. Un accumulatore somma il tempo reale, limitato per frame; i passi oltre il massimo per frame vanno persi (`src/app/timing.ts:10-40`). Per ogni tick intero accumulato, entro quel massimo, `round.ts` raccoglie un `PlayerInput` per partecipante (`sample()` per gli umani, `update()` per i bot) e chiama `stepGame`.
3. Dopo ogni passo il renderer riceve `syncTick`; l'audio riceve gli eventi solo nei passi giocati dal vivo, non durante `fastForward` (`src/app/matchFlow.ts:339-341`).
4. `render(alpha, dt)` disegna il frame interpolando tra gli ultimi due tick.

Perché il limite per frame: dopo uno stallo (scheda in secondo piano, debugger) il gioco non recupera tutto il tempo perso con una raffica di passi, ma rallenta. Il renderer applica la stessa idea agli effetti, con un tetto al `dt` visivo (`src/render/renderer.ts:37-38`).

Online i tick non vengono dall'accumulatore ma dal relay: il computer riproduce i frame ricevuti con un piccolo margine, e dopo uno stallo salta avanti invece di rallentare, perché il round continua sugli altri computer (§4.13).

Le fasi del round (`playing`, `ending`, `over`) stanno nello stato della simulazione. Le fasi di contorno (conto alla rovescia, festeggiamento, risultato, avanzamento automatico) stanno nell'app e si misurano in secondi reali (`src/app/timing.ts`, `src/app/matchFlow.ts`). Le durate sono nel [TSD](./TSD.md) §12.6.

### 4.6 Rendering

`createRenderer` (`src/render/index.ts`) restituisce uno `StageRenderer`, che possiede il contesto WebGL 2, la scena e il ciclo `startRound / syncTick / render` (`src/render/renderer.ts:1-5`). La scena è composta da quattro gruppi di oggetti, costruiti nel costruttore (`src/render/renderer.ts:187-197`):

| Gruppo | Cartella         | Contenuto                                                                             | Vita                                               |
| ------ | ---------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------- |
| core   | `render/core/`   | Camera, `ResourceBag`, qualità, post-processing, kit di modellazione, glifi dei posti | Quanto il renderer                                 |
| world  | `render/world/`  | Luci, cielo; per ogni round arena, festival e dintorni del tema                       | Luci e cielo quanto il renderer; il resto un round |
| fx     | `render/fx/`     | Hub `Effects`: particelle, detriti, luci lampo, ombre blob                            | Quanto il renderer, con pool preallocati           |
| actors | `render/actors/` | Automi, cariche, power-up, fiamme, etichette con il nome                              | Riconciliati con lo stato a ogni `syncTick`        |

Scelte che reggono la struttura:

- **Una `ResourceBag` per round.** Geometrie, materiali e texture del round finiscono in un contenitore che si libera per intero al round successivo (`src/render/renderer.ts:388-399`). I kit dei temi si costruiscono una volta e restano in cache (`src/render/renderer.ts:401-408`). `stats()` espone i contatori della GPU per i controlli sulle perdite di memoria (`dev/render-flows/memory.mjs`).
- **Temi come kit.** Un tema (`render/world/themes/*.ts`) implementa l'interfaccia di `render/world/themeKit.ts`: palette di cielo e luci, terreno sotto il palco, pavimento, modelli di muri e casse, colori dei detriti e delle decorazioni, dintorni. L'arena dichiara solo l'id del tema (`src/sim/types.ts:166-167`).
- **Nessun asset.** Le texture sono dipinte con Canvas 2D (`src/render/world/painters.ts:1-4`), i modelli sono primitive fuse in una sola geometria con colore per vertice (`src/render/core/model.ts:1-5`), il cielo è uno shader (`src/render/world/sky.ts`).
- **Camera a pose.** `CameraRig` ha tre pose: vista di gioco calcolata in forma chiusa perché l'arena intera resti dentro lo spazio lasciato dall'HUD (`setViewInsets`), orbita per l'attract, primo piano sul vincitore (`src/render/core/camera.ts:1-4`, `:257-317`). Lo scuotimento segue un modello a «trauma» e si spegne dalle impostazioni.
- **Livelli di qualità.** `low`, `medium` e `high` sono profili in `src/render/core/quality.ts` che governano pixel ratio, ombre (a `low` sostituite da dischi scuri), bloom e numero di particelle. Cambiare livello ricrea ombre e glow senza ricostruire la scena (`src/render/renderer.ts:215-222`). Il bloom (`render/core/post.ts`) è attivo solo al livello più alto e si spegne da solo se la GPU non ha le estensioni necessarie. I valori dei profili sono nel [TSD](./TSD.md) §12.6.

### 4.7 Input

`createInputManager` (`src/input/index.ts`) unifica tastiere e gamepad in otto dispositivi logici: quattro schemi da tastiera (`kb1`-`kb4`), sempre presenti, e quattro slot per i pad (`pad0`-`pad3`), sempre elencati ma collegati solo quando c'è un controller (`src/contracts.ts:109-113`, `:136-137`).

- **Schemi da tastiera.** Sono tabelle in `src/input/schemes.ts`, basate su `KeyboardEvent.code`: valgono per posizione fisica, con qualunque layout. Le scritte mostrate seguono invece il layout reale, dove il browser lo espone (`src/input/labels.ts:20-28`). Le mappature sono nel [TSD](./TSD.md) §12.7.
- **Gamepad.** `src/input/gamepad.ts` sceglie un layout dei pulsanti (standard, Nintendo, generico, ordine Android) dal campo `mapping` e dal modello riconosciuto in `src/input/padModels.ts`, che legge vendor e product da `Gamepad.id`. Il layout traduce i pulsanti in direzioni, carica, indietro e start; lo stick ha una zona morta con isteresi; il d-pad ha la precedenza.
- **Dal dispositivo al tick.** `sample(device)` restituisce un `PlayerInput`: direzione più recente ancora premuta, direzione alternativa sull'altro asse, carica agganciata fino al primo campionamento (§4.3).
- **Navigazione nei menu.** Ogni dispositivo produce le stesse azioni (`up`, `down`, `left`, `right`, `confirm`, `back`, `start`), con ripetizione automatica sulle direzioni. Le schermate ricevono solo azioni, mai tasti, quindi un menu funziona allo stesso modo da tastiera e da pad. Le azioni da tastiera partono dentro l'evento del tasto, così restano nel gesto dell'utente che serve per sbloccare l'audio e per lo schermo intero (`src/input/index.ts:10-12`). I pulsanti dei pad senza significato di menu emettono `onOtherPadButton`, usato come «premi un tasto qualsiasi».
- **Ciclo di vita.** I tasti tenuti si dimenticano su `blur`, pagina nascosta e pressione di Meta; collegamenti e scollegamenti dei pad arrivano dagli eventi del browser e da una sincronizzazione a ogni `poll()`, ed emettono `onDevicesChanged`. `reset()` cancella lo stato accettato: un comando ancora premuto va rilasciato e ripremuto (`src/input/index.ts:4-8`). La shell lo chiama al «VIA!», che chiude il conto alla rovescia, e alla ripresa dalla pausa (`src/app/matchFlow.ts:304`, `:580`).
- **Vibrazione.** `rumble()` usa `dual-rumble` dove esiste e non lancia mai errori (`src/input/gamepad.ts:323-342`).

### 4.8 Audio

`createAudioManager` (`src/audio/index.ts`) sintetizza tutto a runtime: non ci sono file audio (`src/audio/index.ts:2`).

```mermaid
flowchart LR
  sfx["effetti (sfx.ts)"] --> sbus["bus sfx"]
  music["musica (music.ts)"] --> mbus["bus musica"] --> lp["passa-basso"]
  sbus --> master["master"]
  lp --> master
  master --> lim["limiter"] --> out["altoparlanti"]
```

- **Sblocco.** L'`AudioContext` nasce solo con `unlock()`, chiamato dai gestori dei gesti dell'utente; fino ad allora, e dove Web Audio manca, ogni metodo non fa nulla (`src/audio/index.ts:7-8`).
- **Primitive.** `src/audio/synth.ts` offre toni, rumore filtrato e arpeggi; lo stesso codice gira su `OfflineAudioContext`, che i flow di misura usano per calcolare picco e RMS di ogni suono (`dev/audio-flows/levels.mjs`).
- **Musica.** Tre tracce (`menu`, `battle`, `finale`) scritte come pattern in `src/audio/music.ts` e suonate da un sequencer a lookahead con dissolvenza incrociata. Dopo uno stallo il sequencer riprende la battuta invece di recuperare le note perse.
- **Effetti.** `handleGameEvents` traduce gli eventi di un tick in suoni posizionati sul panorama stereo secondo la colonna dell'evento; le esplosioni simultanee suonano più piane, così una catena non satura (`src/audio/index.ts:22-23`).
- **Pausa.** `setPaused` abbassa e attutisce la musica con il filtro passa-basso.

Elenco delle tracce e degli effetti: [PRD](./PRD.md) §5. Parametri: [TSD](./TSD.md) §12.8.

### 4.9 Interfaccia e flusso delle schermate

L'interfaccia è DOM e CSS sopra il canvas, senza framework. Ogni schermata o pannello è un modulo in `src/app/ui/` che costruisce i propri elementi con l'helper `h()` di `src/app/ui/dom.ts` e riceve azioni di menu (§4.7). La navigazione con il focus è comune a tutte le schermate (`src/app/focus.ts`, `src/app/ui/focusGroup.ts`). I testi stanno tutti nell'oggetto `T` di `src/app/strings.ts`, che il suo commento dichiara unica sede dei testi per l'utente (`src/app/strings.ts:1-4`); nel codice fanno eccezione le etichette dei dispositivi (`src/input/labels.ts`), i nomi dei colori dei posti (`SLOT_LOOKS`, `src/contracts.ts:33-38`), nomi e descrizioni delle arene (`src/sim/arenas.ts`) e i messaggi del renderer su WebGL 2 assente e GPU persa (`src/render/renderer.ts:47-52`).

La logica è separata dalla vista: `lobby.ts`, `room.ts`, `match.ts`, `settings.ts` e `timing.ts` in `src/app/` sono funzioni su dati semplici, testate senza DOM (`tests/app/`); i moduli in `src/app/ui/` le mostrano. Sala d'attesa e stanza disegnano i posti con gli stessi biglietti (`src/app/ui/seatCards.ts`).

```mermaid
stateDiagram-v2
  [*] --> title
  title --> menu
  menu --> title
  menu --> lobby
  menu --> howto
  menu --> settings
  menu --> online
  online --> menu
  online --> room: stanza creata o trovata
  room --> online: esce o connessione persa
  room --> countdown: via di chi ha creato la stanza
  howto --> menu
  settings --> menu
  lobby --> menu
  lobby --> countdown
  countdown --> playing
  countdown --> paused
  playing --> paused
  paused --> playing
  paused --> settings
  settings --> paused
  paused --> lobby: abbandona
  playing --> roundEnd
  roundEnd --> countdown: round successivo
  roundEnd --> matchEnd
  matchEnd --> countdown: rivincita
  matchEnd --> lobby
  matchEnd --> room: online
  matchEnd --> menu
```

- **Due livelli di flusso.** `src/app/app.ts` gestisce le schermate fuori dal match, le impostazioni, i toast, il ciclo dei frame e la sessione online; `src/app/matchFlow.ts` gestisce un match, locale o online: conto alla rovescia, round, pausa, risultati. Gli id delle schermate sono nel contratto (`ScreenId`, `src/contracts.ts`). Le uscite di un match online (pausa, fine partita, connessione persa) sono nel §4.13.
- **Livelli visivi.** Dal basso: interfaccia del match, menu, impostazioni e toast (`src/app/app.ts:235-249`). Le impostazioni si aprono sopra la pausa senza chiudere il match.
- **Attract.** Dietro titolo, menu, lobby, istruzioni, impostazioni, «Gioca online» e stanza gira un round di soli CPU con la camera in orbita (`src/app/attract.ts`); usa la stessa simulazione e lo stesso renderer del gioco.
- **Protezione dai doppi comandi.** Dopo un cambio di schermata conferma, start e indietro sono ignorati per un breve intervallo, così una pressione non attraversa due schermate (`src/app/timing.ts:136-148`).
- **Comandi dei posti.** Fra la riga dei posti e le opzioni la sala d'attesa ha una riga `controls`, che esiste solo sotto il posto di un giocatore: sinistra e destra cambiano il dispositivo del posto con `stepSeatDevice` (`src/app/lobby.ts`), che salta gli schemi da tastiera degli altri posti dello stesso computer. Il valore `AWAITED_PAD` (`'pad'`, `src/contracts.ts`) segna un posto che aspetta un controller: il primo controller senza posto che preme il tasto azione lo prende, invece di sedersi su un posto libero. Il posto conta come umano per il limite delle CPU, non perde nulla quando cambiano i dispositivi collegati, non diventa un partecipante e blocca il via (`awaitingPad`, prima di `tooFew`). La stanza usa le stesse funzioni e chiede il cambio al relay (§4.13); il biglietto del posto mostra le frecce solo ai posti di questo computer (`humanSeat`, `src/app/ui/seatCards.ts`). DD-64.
- **Pause automatiche.** Scheda nascosta, finestra senza focus e controller scollegato di un giocatore seduto mettono in pausa il round; il ritorno non riprende mai da solo (`src/app/matchFlow.ts`). Online non si ferma nulla: i giocatori di quel computer restano fermi (§4.13).

Il comportamento di ogni schermata è nel [PRD di `brm-game`](./apps/brm-game/PRD.md) §4; le regole d'uso nel [PRD](./PRD.md) §4.

### 4.10 Avversari controllati dal computer

Un bot (`src/sim/bot.ts`) è un `BotController`: legge lo stato e restituisce un `PlayerInput` per tick, senza modificarlo. Vive nella cartella della simulazione perché ne condivide il vincolo: ha un proprio generatore con seme e non legge mai l'orologio (`src/sim/bot.ts:1-17`).

1. Ogni pochi tick ripianifica. `src/sim/bot-forecast.ts` riproduce in avanti micce, catene, casse e crolli degli anelli e ottiene, per ogni cella, gli intervalli di tempo in cui è letale.
2. `src/sim/bot-search.ts` cerca il percorso verso i rifugi su nodi (cella, finestra di tempo), con l'attesa ammessa, e trova l'arrivo sicuro più rapido.
3. Il bot confronta il piazzamento di una carica con lo spostamento verso l'obiettivo migliore (angolo di un rivale, casse, power-up, riparo) e piazza solo se resta una via d'uscita.

Le tre difficoltà sono profili di parametri nello stesso codice (`src/sim/bot.ts:102-193`): cadenza di pianificazione, tempo di reazione, distrazioni, aggressività. I valori sono nel [TSD](./TSD.md) §12.6. Il tuning si misura con il torneo di `tests/bot/tournament.test.ts`, escluso dall'esecuzione normale (§8).

### 4.11 Errori e degradazione

Il gioco degrada per gradi invece di fermarsi:

| Guasto                                                              | Comportamento                                                                | Dove                                                   |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------ |
| WebGL 2 assente o renderer che lancia alla creazione                | Pannello di errore `renderer` a schermo intero con pulsante di ricarica      | `src/app/index.ts:104-118`, `src/app/ui/errorPanel.ts` |
| Contesto GPU perso                                                  | Avviso sopra il canvas, che sparisce quando il contesto torna                | `src/render/renderer.ts:50-83`, `:504-520`             |
| Costruzione dell'app che lancia, o 3 frame consecutivi che lanciano | Pannello di errore `runtime`; le impostazioni restano salvate                | `src/app/index.ts:113-142`, `src/app/app.ts:711-731`   |
| Audio che non si crea                                               | Al suo posto `createSilentAudio()`; il gioco resta muto                      | `src/app/index.ts:48-60`                               |
| Audio che lancia in seguito                                         | `shieldAudio` registra un avviso e da lì il gioco resta muto per la sessione | `src/app/silentAudio.ts`                               |
| `localStorage` negato o corrotto                                    | Impostazioni predefinite, nessun salvataggio o campo per campo ripulito      | §4.12                                                  |
| Gamepad API negata                                                  | Solo tastiere                                                                | `src/input/environment.ts:49-57`                       |
| Relay irraggiungibile o connessione persa                           | «Gioca online» con il messaggio; da una partita online si torna lì           | `src/net/session.ts`, `src/app/app.ts` (§4.13)         |
| Computer che non giocano più la stessa partita                      | Partita chiusa per tutti, ritorno alla stanza con un avviso                  | `server/relay.ts`, `src/app/matchFlow.ts` (§4.13)      |

Il registro degli errori (`src/app/errors.ts`) ascolta `error` e `unhandledrejection` della finestra e conserva un numero limitato di messaggi. L'API di debug `window.__mc` esiste solo con `?debug=1` e serve all'automazione (`scripts/shot.mjs` e i flow): permette di leggere schermata, stato e punteggi, avviare un match con un seme, avanzare la simulazione in modo sincrono e leggere gli errori (`src/contracts.ts:281-303`). Se l'avvio fallisce, ne resta una versione inerte, così i flow ricevono risposte e non eccezioni (`src/app/index.ts:63-75`).

### 4.12 Impostazioni e persistenza

L'unico dato salvato sono le impostazioni: volumi, qualità grafica, scuotimento (`src/app/settings.ts`). Lo schermo intero non si salva.

- **Formato.** JSON con un campo `version` sotto una chiave di `localStorage` che contiene il numero di versione (`src/app/settings.ts:33-34`). Una versione diversa riporta tutto ai valori predefiniti: lo schema si può cambiare alzando la versione.
- **Validazione campo per campo.** Un campo non valido torna al suo valore predefinito senza toccare gli altri; JSON non valido o un valore che non è un oggetto riportano tutto ai predefiniti (`src/app/settings.ts:42-100`).
- **Storage assente.** `startApp` passa `null` se il browser nega `localStorage`, e il gioco funziona senza salvare (`src/app/index.ts:39-46`). Gli errori in scrittura sono ignorati.
- **Applicazione.** Ogni modifica si applica subito a renderer e audio e si salva (`src/app/app.ts:345-351`).

Chiave, campi e valori predefiniti: [TSD](./TSD.md) §12.9.

### 4.13 Gioco online

Il gioco online collega fino a quattro computer attraverso il relay, un piccolo server Node dell'app (`server/`). È un lockstep deterministico: ogni computer simula da sé lo stesso round, e in rete passano solo i comandi dei giocatori, mai lo stato (DD-57). Si regge sulla simulazione deterministica (§4.4).

```mermaid
sequenceDiagram
  participant A as Computer A (ha creato la stanza)
  participant R as Relay
  participant B as Computer B
  A->>R: create
  R-->>A: welcome (codice)
  B->>R: join (codice)
  R-->>B: welcome
  R-->>A: room
  A->>R: seat, device, options, start
  R-->>A: match, round (seme)
  R-->>B: match, round (seme)
  loop 60 volte al secondo, dal primo tick
    A->>R: input (quando cambia)
    B->>R: input (quando cambia)
    R-->>A: frames (i comandi di tutti, per tick)
    R-->>B: frames (gli stessi)
  end
  A->>R: check ogni 120 tick, over a fine round
  B->>R: check, over
  R-->>A: round dopo, o fine partita
  R-->>B: round dopo, o fine partita
```

| Parte              | File                                                                                | Compito                                                                                                                                                                                                                                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Protocollo         | `src/net/protocol.ts`                                                               | Messaggi in JSON tra gioco e relay, letti da parser rigorosi che scartano quelli malformati; un comando codificato in un numero; regole della stanza condivise dalle due parti (posti, opzioni, chi può partire); indirizzo del relay e link d'invito. Dati e funzioni pure: lo usano il browser e il relay |
| Sessione           | `src/net/session.ts`                                                                | La connessione di un computer: apre il WebSocket, crea la stanza o ci entra, tiene l'ultima stanza ricevuta, mette in coda partita, round e frame, misura il ping, distingue relay irraggiungibile, connessione persa e chiusura voluta                                                                     |
| Stanza             | `src/app/room.ts`, `src/app/ui/onlineScreen.ts`, `src/app/ui/roomScreen.ts`         | Riduttore della stanza senza DOM (cursore, righe in sola lettura per chi non l'ha creata, posti dei dispositivi di questo computer, messaggi da mandare) e le due viste                                                                                                                                     |
| Partita            | `src/app/matchFlow.ts`, `src/app/round.ts`, `src/app/match.ts`, `src/app/timing.ts` | La stessa partita della modalità locale, guidata dai frame del relay invece che dall'accumulatore (§4.5)                                                                                                                                                                                                    |
| Relay              | `server/relay.ts`                                                                   | Stanze, posti, opzioni, orologio dei round, inoltro dei comandi, punteggio, controlli di coerenza. Logica pura: connessioni e orologio arrivano da fuori, quindi nei test gira identica                                                                                                                     |
| Endpoint           | `server/attach.ts`                                                                  | Mette il relay dietro un WebSocket (`ws`) di un server HTTP qualsiasi, il dev server e l'anteprima di Vite o il server dell'app; risponde su ogni percorso che finisce con `/net`; limiti ai messaggi, heartbeat                                                                                            |
| Server dell'app    | `server/main.ts`, `server/static.ts`, `server/start.mjs`, `server/hooks.mjs`        | Serve `dist/` e il relay sulla stessa porta; Node esegue il TypeScript togliendo i tipi, con un hook che completa gli import senza estensione (DD-61); risponde ai controlli di salute su `/healthz`                                                                                                        |
| Immagine del relay | `Dockerfile`, `Dockerfile.dockerignore`, `render.yaml` (alla root)                  | Il relay da solo, in un'immagine Docker pubblicata su Render (DD-63, §9)                                                                                                                                                                                                                                    |

- **Stanze.** Il relay tiene le stanze in memoria, ognuna con un codice di quattro lettere senza I e O. Ogni computer siede i propri dispositivi; il posto riporta il dispositivo (`kb1`, `pad0`…, o `pad` se aspetta un controller), che ha senso solo per quel computer. Il computer del posto lo cambia con `device`: il relay lo accetta fuori dalla partita, solo per i posti di quel computer, senza dare lo stesso dispositivo a due suoi posti (tranne `pad`), e un controller solo su un posto che lo aspetta, così di due controller premuti insieme vince il primo. Chi ha creato la stanza sceglie le opzioni e dà il via; se esce, la stanza passa al computer entrato per primo fra quelli rimasti. Il relay rifiuta con un motivo: versione del protocollo diversa, codice inesistente, stanza piena (4 computer) o in partita, troppe stanze aperte.
- **Il tempo del round.** Al via il relay annuncia la partita (`match`: partecipanti e opzioni) e poi ogni round (`round`: numero, seme, giocatori passati alla CPU). Il primo tick cade dopo il conto alla rovescia, che dura quanto sullo schermo (`COUNTDOWN` di `src/app/timing.ts`). Da lì il relay manda i frame dal proprio orologio, 60 al secondo, senza aspettare nessuno (DD-58): un frame contiene il comando corrente di ogni partecipante. Ogni computer manda il comando di un giocatore solo quando cambia; la pressione della carica viaggia una volta e il relay la consegna in un solo frame, come `sample()` in locale (§4.3). Le pressioni della carica arrivate prima del primo tick non contano.
- **La riproduzione.** I frame arrivano a intervalli irregolari. Il computer ne tiene un paio di riserva e riproduce un po' più lento o più veloce del tempo reale per mantenerla (`advancePlayout`, `src/app/timing.ts`); se resta molto indietro (scheda in secondo piano, stallo) salta avanti simulando i frame accumulati, e si sentono solo gli ultimi. Il proprio comando compare quindi dopo un viaggio di andata e ritorno al relay più la riserva (§12). Valori nel [TSD](./TSD.md) §12.12.
- **Partecipanti.** Ogni computer costruisce la partita con `netMatchSettings` (`src/app/match.ts`): i propri giocatori sono umani con il loro dispositivo, quelli degli altri computer `remote`, gli avversari del computer bot. I bot girano su ogni computer, con il seme del round (DD-59). `stepNetRound` (`src/app/round.ts`) decodifica i comandi del frame per umani e remoti e chiede il loro ai bot.
- **Coerenza.** Ogni 120 tick ogni computer manda un'impronta dello stato (`hashState`), e a fine round tick, vincitore e impronta (`over`). Per ogni tick il relay tiene la prima versione arrivata: il punteggio viene dal primo `over`, e una versione diversa chiude la partita per tutti con un avviso (DD-60). Un computer che riceve un round o un frame che non si aspettava ha perso il filo: esce da solo e torna a «Gioca online».
- **Uscite.** Se un computer esce o perde la connessione durante la partita, il relay lo dice agli altri (`gone`) e da lì tiene fermi i suoi giocatori; dal round dopo li annuncia fra quelli della CPU, e ogni computer li affida a un bot (`handOverToBots`, `src/app/match.ts`). Un computer uscito non rientra nella partita in corso (§12).
- **Pausa e pagina nascosta.** La pausa non ferma il round, che continua sugli altri computer: con il menu aperto o con la pagina nascosta i giocatori di questo computer restano fermi. «Abbandona la partita» esce dalla stanza.
- **Fine round e fine partita.** Il risultato resta per lo stesso tempo che in locale; «Avanti» di un computer qualsiasi fa partire il round dopo per tutti, ma non prima della stessa protezione della modalità locale. A fine partita il relay accetta Rivincita e Stanza solo da chi ha creato la stanza.
- **Difese del relay.** Messaggi di al massimo 2 KiB, letti dai parser del protocollo; un secchiello di messaggi per connessione; chiuse le connessioni che non rispondono al ping o che restano troppo indietro nella lettura; un tetto alle stanze aperte. Il relay accetta comandi solo per i giocatori seduti da quel computer e per il round in corso, e ignora le impronte dei tick di cui non ha ancora mandato il frame. Valori nel [TSD](./TSD.md) §12.12.
- **Dove trova il relay.** Il gioco apre `ws://` o `wss://` sullo stesso host della pagina, al percorso `net` accanto alla pagina (`relayUrl`); `VITE_NET_URL` lo sposta su un altro indirizzo alla build. In `pnpm dev` e `pnpm preview` il relay è agganciato al server di Vite dal plugin di `vite.config.ts` (DD-61); `pnpm serve:brm-game` avvia il server dell'app, che serve build e relay sulla stessa porta, o solo il relay con `RELAY_ONLY=1` (§9).

## 5. Architettura dell'app `brm-web`

`brm-web` è la landing page del gioco: una sola pagina statica che presenta «Miccia Corta», ne fa provare la regola principale su un campo di prova e porta a giocarlo nel browser. Cosa deve fare è nel [PRD](./PRD.md) §4.2; design system, sezioni e layout nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §3–§4; valori, classi e parametri nel [TSD](./TSD.md) §13.

### 5.1 Struttura delle cartelle

```txt
apps/brm-web/
├── index.html          Tutto il contenuto della pagina, leggibile anche senza JavaScript
├── scripts/            screens.mjs: screenshot del gioco (§5.5)
├── tests/              Test Vitest della simulazione del campo di prova, in ambiente Node
└── src/
    ├── main.ts         Ingresso: font, CSS, montaggio dei moduli (§5.2)
    ├── content/        game.ts: dati copiati dal gioco (§5.5)
    ├── board/          Campo di prova: simulazione (sim.ts), avversari (bot.ts), pianta (practice.ts), vista nel DOM (view.ts)
    ├── hero/           Apertura: miccia che brucia e fuochi d'artificio
    ├── fx/             Particelle su Canvas 2D
    ├── arenas/         Schede delle arene e mini mappe
    ├── players/        Tastiera disegnata con i quattro schemi
    ├── ui/             Barra, disegni SVG copiati dal gioco, decorazioni, preferenza di movimento
    ├── styles/         Token del design system e stili delle sezioni
    └── assets/screens/ Screenshot WebP del gioco
```

Il contenuto non nasce dagli script: testi, titoli, collegamenti e immagini sono già in `index.html`, e i moduli aggiungono solo disegni, animazioni e interazioni (§5.6). `content/game.ts` non importa nulla; `board/sim.ts` importa solo `content/game.ts`, `board/bot.ts` solo `board/sim.ts` e `content/game.ts`; le viste (`board/view.ts`, `hero/`, `arenas/`, `ui/`) leggono i dati da `content/game.ts`; campo di prova e apertura condividono le particelle di `fx/`, e con le schede delle arene la preferenza di movimento di `ui/motion.ts`. Nessun file importa da `apps/brm-game/` (§5.5). Come nel gioco, questi confini si verificano dagli import e non sono imposti da una regola di lint. Inventario dei moduli: [TSD](./TSD.md) §13.5.

### 5.2 Avvio e composizione dei moduli

Uno script in linea nel `<head>` di `index.html` aggiunge la classe `js` a `<html>` prima che la pagina venga disegnata: gli stili distinguono la pagina con e senza JavaScript da quella classe (§5.6). Poi `src/main.ts` importa font e CSS e chiama, nell'ordine, `mountHero` (apertura), `mountBar` (barra in alto), il campo di prova, `decoratePickups`, `decorateSeats` e `decorateIcons`, `mountKeyboard`, `mountArenas`. `main.ts` cerca nella pagina l'elemento di ogni modulo e, se non lo trova, salta quel modulo.

```mermaid
flowchart TB
  html["index.html<br/>contenuto completo"] --> main["main.ts"]
  main --> hero["hero/hero.ts: apertura"]
  main --> bar["ui/bar.ts: barra"]
  main --> field["board/view.ts: campo di prova"]
  main --> deco["ui/decorate.ts: posti, potenziamenti e icone"]
  main --> keys["players/keyboard.ts: tastiera"]
  main --> tabs["arenas/tabs.ts: schede delle arene"]
  field --> sim["board/sim.ts: regole"]
  hero --> fx["fx/particles.ts"]
  field --> fx
  sim --> data["content/game.ts"]
  field --> data
  hero --> data
  deco --> data
  tabs --> data
```

Il campo di prova parla con il resto della pagina attraverso tre funzioni passate da `main.ts`: `say` scrive la riga di stato, `rule` illumina per un momento la regola che il campo ha appena messo in scena, `started` mostra il pulsante «Ricomincia» dopo la prima mossa. Così la vista del campo non conosce la struttura del resto della pagina.

**Indirizzo del gioco.** I collegamenti «Gioca nel browser» sono scritti in `index.html` con un segnaposto `%GAME_URL%`, che un piccolo plugin di `vite.config.ts` sostituisce con `VITE_GAME_URL` in sviluppo e nella build; lo stesso segnaposto scrive, come testo, il link d'invito della stanza d'esempio in «Gioca online». L'indirizzo finisce nell'HTML, non nel JavaScript: i pulsanti funzionano anche senza script. Senza la variabile i pulsanti puntano al dev server del gioco; un valore che non è un URL assoluto ferma build e dev server con un errore. Configurazione: [TSD](./TSD.md) §13.7.

### 5.3 Campo di prova

Il campo di prova è una piccola simulazione propria della pagina, non il gioco incorporato né la sua simulazione importata (DD-51).

- **Regole pure.** `src/board/sim.ts` è TypeScript puro come la simulazione del gioco (§4.4): niente DOM, niente orologio, niente `Math.random()`. `stepField` avanza di un tick di 1/60 s; la stessa pianta con lo stesso seme dà sempre lo stesso campo. La regola di riferimento è l'intestazione RULES della simulazione del gioco, citata in testa al file (`src/board/sim.ts:1-24`), e le durate vengono da `src/content/game.ts`.
- **Vista.** `src/board/view.ts` è lo strato DOM: costruisce la griglia, disegna caselle, micce ed effetti, muove gli automi su uno strato sopra le caselle (interpolando tra due tick), traduce tasti tenuti premuti e pulsanti del pad touch nell'ingresso di Rosso e gli eventi della simulazione in messaggi. Il tempo è un accumulatore su `requestAnimationFrame` con passo fisso di 1/60 s e un tetto al tempo recuperato in un frame, come il ciclo del gioco (§4.5). Il ciclo parte alla prima mossa del visitatore, si ferma a fine round e mentre il campo è fuori dallo schermo (`IntersectionObserver`).
- **Avversari.** `src/board/bot.ts` sceglie le mosse di Blu, Giallo e Verde, passate a `stepField` come funzione, così le regole non contengono tattiche. A ogni centro di casella un automa calcola quando le fiamme raggiungeranno ogni casella (catene comprese), scappa se è in pericolo, piazza un mortaretto vicino a casse o avversari solo se ha una via di fuga, altrimenti va verso potenziamenti e bersagli passando per caselle sicure. È un cugino semplice dei bot del gioco, non una copia; i numeri casuali vengono da una sequenza del campo separata da quella delle casse, quindi un round resta deterministico.
- **Stesso generatore del gioco.** Casse e potenziamenti nascosti nascono come nel gioco: stesso generatore mulberry32, inizializzato dal seme nello stesso modo, stessa quota di bottino divisa con i resti maggiori e assegnata alle casse rimescolate. Stessa pianta, densità e seme danno le stesse casse. Un test lo controlla confrontando il campo con i valori prodotti dal gioco per Orto Stretto con un seme fisso (`tests/board-sim.test.ts`); il test non importa il gioco.
- **Cosa cambia rispetto al gioco.** Il movimento è da casella a casella con la velocità del gioco (ci si può fermare o tornare indietro a metà, e una svolta riporta prima al centro più vicino), non continuo; il Calcione si raccoglie ma non fa nulla; niente morte improvvisa; il round finisce anche appena Rosso, l'automa del visitatore, è fuori. Ogni nuovo round usa il seme successivo, così le casse cambiano.

Il comportamento visto dal visitatore è nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §4; pianta, durate e limiti nel [TSD](./TSD.md) §13.6.

### 5.4 Apertura, effetti e movimento

Il movimento della pagina segue una sola regola di design (DD-55): un solo momento orchestrato all'apertura, e tutto il resto risponde ai gesti del visitatore.

- **Apertura** (`src/hero/hero.ts`). Parte solo se l'apertura è sullo schermo al caricamento e il movimento ridotto è spento, e solo una volta. Aspetta il font del logo, sostituisce la miccia corta del logo con una lunga che attraversa il cielo, la fa bruciare fino al logo e lancia i fuochi d'artificio nei colori dei posti; alla fine il logo è identico a quello del gioco. Le posizioni lungo la miccia si misurano con un elemento SVG invisibile e `getBoundingClientRect`, così la rotazione CSS del logo conta in ogni browser: `getScreenCTM` la ignora in alcune versioni di Safari e di Firefox meno recenti (`src/hero/hero.ts:68-71`).
- **Particelle** (`src/fx/particles.ts`). Un sistema su Canvas 2D condiviso da apertura e campo di prova. Il suo ciclo su `requestAnimationFrame` si ferma quando non resta nessuna particella; la tela segue le dimensioni del contenitore e la densità di pixel dello schermo.
- **Effetti del campo.** Scoppi in CSS, braci e schegge sulla tela delle particelle, scossone della cornice con le Web Animations; tutto parte dagli eventi della simulazione (§5.3).
- **Piccole risposte.** La barra in alto compare quando il pulsante dell'apertura esce dallo schermo (`IntersectionObserver`, `src/ui/bar.ts`); la regola appena messa in scena si illumina; puntando uno schema di tasti gli altri si attenuano; lo screenshot dell'arena scelta entra in dissolvenza.
- **Movimento ridotto.** `reducedMotion()` (`src/ui/motion.ts`) legge `prefers-reduced-motion`; apertura, effetti del campo e dissolvenza delle arene lo controllano prima di partire. In CSS una regola globale porta le animazioni alla fine e rende istantanee le transizioni; le fiamme del campo restano visibili, ferme, finché bruciano.

Tempi e momenti: [PRD di `brm-web`](./apps/brm-web/PRD.md) §3.4; parametri: [TSD](./TSD.md) §13.6 e §13.4.

### 5.5 Contenuti e immagini dal gioco

**Copiati, non importati** (DD-50). La pagina disegna e simula pezzi del gioco senza importarne il codice: durate delle regole, bottino, potenziamenti, colori dei posti, arene, icone, ritratti, mini mappe, logo e token di colore sono copie, raccolte in `src/content/game.ts`, `src/ui/art.ts`, `src/arenas/miniMap.ts`, `src/styles/tokens.css` e `index.html`. Così il bundle della pagina non contiene three.js né la simulazione del gioco, e la pagina si costruisce da sola. Il prezzo è che le copie vanno aggiornate a mano quando il gioco cambia (§11, §12). L'elenco dato per dato, con fonte e copia, è nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §5.

**Screenshot del renderer vero** (DD-48). Le immagini del palco e delle arene sono disegnate dal renderer del gioco, non illustrate a mano:

```mermaid
sequenceDiagram
  participant Dev as Sviluppatore
  participant Shot as brm-game: scripts/shot.mjs
  participant Page as Browser: dev/render-sandbox.html
  participant Script as brm-web: scripts/screens.mjs
  Dev->>Shot: pnpm --filter brm-web screens
  Shot->>Page: server Vite proprio, Chrome o Edge
  Shot->>Script: esegue lo script
  Script->>Page: round con seme fisso fino al tick scelto
  Page-->>Script: frame dopo uno scoppio, in WebP
  Script->>Script: scrive src/assets/screens/*.webp
```

`scripts/screens.mjs` gira come script dell'harness di screenshot del gioco (§8) e guida la sandbox del renderer di `brm-game`: per ogni immagine gioca un round con un seme fisso e cattura il frame scelto, a qualità alta, senza scossone e senza HUD. Stessi semi, stesse immagini. Le immagini fanno parte dei sorgenti della pagina: la build della pagina non ha bisogno del gioco né di un browser. Per inquadrare il palco lo script imposta la camera attraverso campi che il renderer dichiara privati (PN-10, [TSD](./TSD.md) §19.3). Elenco e dimensioni delle immagini: [PRD di `brm-web`](./apps/brm-web/PRD.md) §6; pesi e verifiche: [TSD](./TSD.md) §13.8.

### 5.6 Degradazione e accessibilità

La pagina è progettata a strati: il contenuto sta tutto nell'HTML, gli stili lo dispongono, gli script lo arricchiscono.

| Condizione                              | Comportamento                                                                                                                                                   | Dove                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| JavaScript assente                      | Senza la classe `js` su `<html>` tutti i testi restano leggibili, i posti tengono i colori, il campo dice che serve JavaScript, le arene sono una sotto l'altra | `index.html`, `src/styles/`                    |
| Movimento ridotto                       | Niente apertura animata, particelle né scossoni; animazioni CSS alla fine, transizioni istantanee                                                               | `src/ui/motion.ts`, `src/styles/base.css`      |
| Colori forzati (contrasto elevato)      | Il campo tiene la propria palette, così muri, fiamme e focus restano visibili; la scheda dell'arena scelta prende i colori di sistema                           | `src/styles/play.css`, `src/styles/arenas.css` |
| Stampa                                  | Niente barra, livelli degli effetti, schede e riga di stato; le arene si stampano una sotto l'altra                                                             | `@media print` negli stili                     |
| Schermo touch                           | Il campo di prova si usa con il dito; una nota avverte che il gioco vuole tastiera o controller                                                                 | `index.html`, `src/styles/hero.css`            |
| Lettore di schermo o sola tastiera      | Campo come griglia ARIA (`role="grid"`) con una casella raggiungibile con Tab e un nome per casella, riga di stato `role="status"`; arene come schede ARIA      | `src/board/view.ts`, `src/arenas/tabs.ts`      |
| Collegamento a un'arena (`#arena-<id>`) | Apre la scheda di quell'arena e ci scorre, al caricamento e a ogni cambio dell'indirizzo                                                                        | `src/arenas/tabs.ts`                           |

Le schede delle arene nascono dalle sei sezioni già presenti nell'HTML: senza script restano sezioni normali, con lo script diventano un `tablist` con i pannelli `tabpanel`. Il dettaglio (struttura dei titoli, focus, nomi delle caselle, contrasti) è nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §8; i requisiti nel [PRD](./PRD.md) RNF-11 e RNF-12.

## 6. Pacchetti condivisi

I due pacchetti in `packages/` contengono solo configurazione: non hanno script, sorgenti da compilare né passo di build. Le due app li dichiarano come `devDependencies` con `workspace:*` (`apps/brm-game/package.json`, `apps/brm-web/package.json`).

| Pacchetto                 | Responsabilità                                                                                                                                                                         | Uso da parte delle app                                                                                                                                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@repo/eslint-config`     | Due configurazioni ESLint: `./base` (TypeScript, Prettier, regola Turborepo sulle variabili d'ambiente) e `./vite` (globali del browser, globali di Node nei file `.js`/`.mjs`/`.cjs`) | `apps/brm-game/eslint.config.mjs` usa `./vite` e spegne la regola sulle variabili d'ambiente per `dev/**` e `scripts/**`; `apps/brm-web/eslint.config.mjs` usa `./vite` senza eccezioni (`scripts/screens.mjs` non legge variabili d'ambiente) |
| `@repo/typescript-config` | Due preset: `base.json` e `vite.json`, che estende il primo                                                                                                                            | `tsconfig.json` di entrambe le app estende `vite.json`                                                                                                                                                                                         |

Il catalog di `pnpm-workspace.yaml` tiene in un solo punto le versioni delle dipendenze esterne dichiarate da almeno due workspace, root compresa (oggi `typescript`, `eslint`, `@typescript/native`, i due font `@fontsource`, `vite` e `vitest`; gli ultimi quattro vi sono entrati con `brm-web`: DD-53). Opzioni dei preset e regole ESLint: [TSD](./TSD.md) §8.1, §9.1, §14.

## 7. Decisioni di design

### 7.1 Decisioni con una motivazione scritta nel repository

Le decisioni DD-01…DD-04 sono del titolare, del 2026-12-14. Le DD-05…DD-17 sono scelte tecniche fatte durante la migrazione a monorepo, con la motivazione registrata dalla stessa migrazione. Le DD-18…DD-34 hanno la motivazione in un commento del codice o in un file di configurazione, citato nella colonna «Motivo». Le DD-47…DD-56 riguardano la landing page `brm-web` e sono del 2026-12-14: DD-47 e DD-48 sono decisioni del titolare registrate nel [PRD](./PRD.md) §13, DD-53 applica la regola del catalog di `AGENTS.md`, le altre sono scelte fatte con la creazione dell'app, con la motivazione registrata in questa tabella o nel [PRD di `brm-web`](./apps/brm-web/PRD.md) citato nella colonna «Motivo» (il suo §10 rimanda qui). Le DD-57…DD-62 riguardano il gioco online, anch'esse del 2026-12-14: DD-57 è una decisione del titolare registrata nel [PRD](./PRD.md) §13, le altre sono scelte fatte con la sua realizzazione, con la motivazione in questa tabella. La DD-63, del 2026-12-15, riguarda la pubblicazione del relay: l'host l'ha scelto il titolare ([BRD](./BRD.md) §11), la configurazione è una scelta fatta con la sua realizzazione. La DD-64, dello stesso giorno, riguarda la scelta dei comandi dei posti: la funzione, in sala d'attesa e nella stanza, l'ha chiesta il titolare ([PRD](./PRD.md) §13); il modo è una scelta fatta con la sua realizzazione.

| ID    | Decisione                                                                                                                                                                                                                                                                                                               | Motivo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Conseguenze                                                                                                                                                                                                                                                                  |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DD-01 | Il workspace dell'app si chiama `brm-game`; il gioco resta «Miccia Corta»                                                                                                                                                                                                                                               | Decisione del titolare (D1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Il nome di pacchetto `miccia-corta` non esiste più. La chiave delle impostazioni in `localStorage` e il prefisso degli avvisi in console restano `miccia-corta` (`src/app/settings.ts:33`, `src/app/index.ts`): le impostazioni già salvate restano valide                   |
| DD-02 | Sei documenti di progetto; BRD e MRD sono bozze con i punti da confermare segnati                                                                                                                                                                                                                                       | Decisione del titolare (D2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Le regole di aggiornamento sono in `AGENTS.md`                                                                                                                                                                                                                               |
| DD-03 | Repository git creato il 2026-12-14: il commit `fcb3b8f` su `main` importa il gioco com'era, il commit `6287bca` sul branch `chore/ai/create-monorepo` contiene la migrazione, passata dagli hook                                                                                                                       | Decisione del titolare (D3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | La migrazione si legge come differenza tra due commit. Il remote `origin`, su GitHub, è arrivato dopo, lo stesso giorno (§9)                                                                                                                                                 |
| DD-04 | Prettier con `singleQuote: true` e `printWidth: 120`; tutto il repository formattato una volta (114 file, solo spazi, a capo e virgolette)                                                                                                                                                                              | È lo stile che il codice aveva già: tutti i 597 import erano tra apici singoli, con righe lunghe (D4)                                                                                                                                                                                                                                                                                                                                                                                                                                                  | La formattazione non ha cambiato la build, salvo `dist/index.html` ([TSD](./TSD.md) §17)                                                                                                                                                                                     |
| DD-05 | Struttura copiata da `progetto-dan`, senza i difetti che il suo TSD elenca                                                                                                                                                                                                                                              | Riuso di una struttura nota                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | lint-staged di root formatta anche `.js`/`.mjs`/`.cjs`/`.ts`; nessun `eslint.config.js` a root; ogni script di root ha il suo task Turborepo (`preview:brm-game` funziona); `.gitattributes` forza LF perché su questa macchina git ha `core.autocrlf=true`                  |
| DD-06 | pnpm 12.29.0, non 11.29.0 come `progetto-dan`                                                                                                                                                                                                                                                                           | Ultima versione, come nel monorepo più recente del titolare                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | pnpm scarica da solo la versione fissata in `packageManager`                                                                                                                                                                                                                 |
| DD-07 | Porta 3040 con `--strictPort` per `dev` e `preview`                                                                                                                                                                                                                                                                     | I monorepo del titolare usano porte a decine (3020, 3030…); con `strictPort` una porta occupata è un errore e non uno spostamento silenzioso                                                                                                                                                                                                                                                                                                                                                                                                           | Due istanze non possono convivere; la porta di un'app nuova va scelta a mano (§11), come la 3041 di `brm-web` (DD-52)                                                                                                                                                        |
| DD-08 | Task `preview` per servire la build (in `progetto-dan` il task è `start`)                                                                                                                                                                                                                                               | Vite serve la build con `vite preview`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | In `turbo.json` `preview` dipende da `build`, è persistente e non va in cache                                                                                                                                                                                                |
| DD-09 | `@typescript/native` (TypeScript 7, binario `tsc`) dichiarata solo nelle app, non a root                                                                                                                                                                                                                                | A root pnpm la usava per la peer facoltativa `@typescript/native` di typescript-eslint, che chiede TS ≥ 7.1, e segnalava una peer non soddisfatta (`pnpm-workspace.yaml`)                                                                                                                                                                                                                                                                                                                                                                              | La voce sta nel catalog; dal 2026-12-14 la dichiarano `brm-game` e `brm-web`                                                                                                                                                                                                 |
| DD-10 | TypeScript 7 e 6 affiancati                                                                                                                                                                                                                                                                                             | `@typescript/native` fornisce `tsc` (TS 7); `typescript` fornisce l'API JavaScript di TS 6, che usa typescript-eslint (`pnpm-workspace.yaml`)                                                                                                                                                                                                                                                                                                                                                                                                          | Dettagli nel [TSD](./TSD.md) §8.4. VS Code dovrebbe usare la stessa API tramite `js/ts.tsdk.path`, ma oggi ripiega sul TypeScript incluso (PN-06, [TSD](./TSD.md) §19.2)                                                                                                     |
| DD-11 | Catalog pnpm in modalità strict                                                                                                                                                                                                                                                                                         | Nessun workspace può divergere scrivendo una versione nel proprio `package.json` (`pnpm-workspace.yaml`)                                                                                                                                                                                                                                                                                                                                                                                                                                               | Le dipendenze di un solo workspace (oggi `three`, `@types/three` e `playwright-core` in `brm-game`) si aggiornano a mano nel loro `package.json`                                                                                                                             |
| DD-12 | Preset ESLint `@repo/eslint-config/vite`; `no-unused-vars` ignora i nomi che iniziano con `_`; in `brm-game` la regola `turbo/no-undeclared-env-vars` è spenta per `dev/**` e `scripts/**`                                                                                                                              | I nomi con `_` seguono la convenzione di `noUnusedParameters` di TypeScript; gli script in `dev/` e `scripts/` si lanciano a mano con `node`, non sono task Turborepo                                                                                                                                                                                                                                                                                                                                                                                  | Il lint è sceso da 13 a 4 avvisi (PN-01, [TSD](./TSD.md) §19.3)                                                                                                                                                                                                              |
| DD-13 | Preset TypeScript `@repo/typescript-config/vite.json`                                                                                                                                                                                                                                                                   | Le opzioni effettive del gioco restano quelle di prima della migrazione (`tsc --showConfig`), più alcune opzioni di `base.json` che il codice già rispettava                                                                                                                                                                                                                                                                                                                                                                                           | Nessuna modifica al codice per la migrazione                                                                                                                                                                                                                                 |
| DD-14 | `scripts/clean.mjs` adattato da `progetto-dan`, solo con API native di Node                                                                                                                                                                                                                                             | Deve funzionare anche dopo che `node_modules` è sparito (`scripts/clean.mjs:4-5`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Controllo sul nome del pacchetto di root `progetto-brm`; `.shots` non si tocca mai, perché gli screenshot non sono artefatti (`scripts/clean.mjs:21-23`)                                                                                                                     |
| DD-15 | VS Code: colore Peacock `#ff5a3c`, colori per cartella, sessioni del terminale in `.vscode/sessions.json`                                                                                                                                                                                                               | Il colore è il rosso della carica nella favicon di `apps/brm-game/index.html`                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Valori nel [TSD](./TSD.md) §16                                                                                                                                                                                                                                               |
| DD-16 | Skill `turborepo` copiata da `progetto-dan` (`.agents/skills`, `.claude/skills`, `skills-lock.json`); `.claude/settings.json` identico a quello degli altri monorepo del titolare                                                                                                                                       | Stessi strumenti per gli agenti in tutti i monorepo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Le skill non si riformattano; quelle aggiunte dopo la migrazione, come `frontend-design` (2026-12-14), seguono lo stesso schema ([TSD](./TSD.md) §16)                                                                                                                        |
| DD-17 | Regola in `AGENTS.md`: a fine attività gli agenti fermano i dev server che hanno avviato                                                                                                                                                                                                                                | Durante lo spostamento dei file un dev server Vite rimasto attivo bloccava le cartelle; è stato fermato con il permesso del titolare                                                                                                                                                                                                                                                                                                                                                                                                                   | —                                                                                                                                                                                                                                                                            |
| DD-18 | I moduli si parlano solo attraverso le interfacce di `src/contracts.ts`; `src/app` è l'unico punto che li collega                                                                                                                                                                                                       | Dichiarato in `src/contracts.ts:1-10`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Moduli sostituibili con fake nelle sandbox e nei test (§4.2)                                                                                                                                                                                                                 |
| DD-19 | Simulazione pura e deterministica a tick fissi                                                                                                                                                                                                                                                                          | «The same seed + the same inputs always produce the same round» (`src/sim/types.ts:4-7`)                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Regole testabili senza browser; round riproducibili con un seme (§4.4)                                                                                                                                                                                                       |
| DD-20 | Bot e generatore del renderer ricevono il seme del round                                                                                                                                                                                                                                                                | «So a round replays identically» (`src/app/round.ts:22`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Rigiocare un seme riproduce anche le scelte dei bot                                                                                                                                                                                                                          |
| DD-21 | Base relativa `./` nella build                                                                                                                                                                                                                                                                                          | La build deve funzionare anche da una sottocartella o da un hosting statico (`apps/brm-game/vite.config.ts:36`)                                                                                                                                                                                                                                                                                                                                                                                                                                        | Nessun vincolo sul percorso di pubblicazione (§9)                                                                                                                                                                                                                            |
| DD-22 | Il bot tournament è saltato nell'esecuzione normale dei test                                                                                                                                                                                                                                                            | Richiede minuti; si esegue a richiesta con `VITE_BOT_TOURNAMENT=1` (`tests/bot/tournament.test.ts:1-12`)                                                                                                                                                                                                                                                                                                                                                                                                                                               | Il conteggio dei test include 1 file e 8 test saltati ([TSD](./TSD.md) §17)                                                                                                                                                                                                  |
| DD-23 | Ctrl destro escluso dagli schemi da tastiera                                                                                                                                                                                                                                                                            | Mentre è premuto, i tasti degli altri giocatori diventerebbero scorciatoie del browser, e Ctrl+W e Ctrl+N non si annullano (`src/input/schemes.ts:17-21`)                                                                                                                                                                                                                                                                                                                                                                                              | Lo schema Frecce usa Invio e Maiusc destro                                                                                                                                                                                                                                   |
| DD-24 | «Indietro» mette in pausa un round solo da tastiera                                                                                                                                                                                                                                                                     | Sul pad il pulsante B sta accanto a quello della carica (`src/contracts.ts:119-121`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Dal pad la pausa si apre solo con Start                                                                                                                                                                                                                                      |
| DD-25 | Invio non è «start»                                                                                                                                                                                                                                                                                                     | È il tasto d'azione dello schema Frecce (`src/contracts.ts:122-123`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | La pausa da tastiera usa P e Pausa, oltre a Esc e Backspace                                                                                                                                                                                                                  |
| DD-26 | Azioni di menu da tastiera emesse dentro l'evento del tasto                                                                                                                                                                                                                                                             | Restano nel gesto dell'utente (`src/input/index.ts:10-12`), richiesto da `AudioContext` e schermo intero                                                                                                                                                                                                                                                                                                                                                                                                                                               | Le azioni dei pad arrivano invece da `poll()`, nel ciclo dei frame                                                                                                                                                                                                           |
| DD-27 | Shader precompilati all'inizio di ogni round (`warmUp`)                                                                                                                                                                                                                                                                 | Senza, il primo scoppio bloccava fino a 0,2 s su GPU integrate (`src/render/renderer.ts:307-324`)                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Avvio del round un po' più lento                                                                                                                                                                                                                                             |
| DD-28 | Luci delle esplosioni sempre in scena, a intensità 0 quando non servono                                                                                                                                                                                                                                                 | Aggiungerle e toglierle ricompilerebbe gli shader (`src/render/fx/lights.ts:1-8`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Numero fisso di luci lampo                                                                                                                                                                                                                                                   |
| DD-29 | Decorazioni della festa solo sui lati sinistro, lontano e destro                                                                                                                                                                                                                                                        | Niente si mette tra camera e campo, e niente proietta ombre sul campo (`src/render/world/festival.ts:1-6`)                                                                                                                                                                                                                                                                                                                                                                                                                                             | Il lato vicino alla camera resta spoglio                                                                                                                                                                                                                                     |
| DD-30 | Glifi dei posti (triangolo, quadrato, cerchio, croce) accanto ai colori                                                                                                                                                                                                                                                 | Distinguono i giocatori senza usare il colore (`src/render/core/glyphs.ts:1-9`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Leggibilità anche per chi non distingue i colori                                                                                                                                                                                                                             |
| DD-31 | Tempo visivo per frame limitato                                                                                                                                                                                                                                                                                         | Una scheda bloccata non deve far avanzare di colpo gli effetti (`src/render/renderer.ts:37-38`)                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Dopo uno stallo gli effetti riprendono da dove erano                                                                                                                                                                                                                         |
| DD-32 | `AudioContext` creato solo su `unlock()`                                                                                                                                                                                                                                                                                | I browser chiedono un gesto dell'utente (`src/audio/index.ts:7-8`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Silenzio fino al primo tasto o clic                                                                                                                                                                                                                                          |
| DD-33 | Esplosioni simultanee suonate più piane                                                                                                                                                                                                                                                                                 | Una catena non deve saturare (`src/audio/index.ts:22-23`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | —                                                                                                                                                                                                                                                                            |
| DD-34 | Tutti i testi per l'utente in `src/app/strings.ts`                                                                                                                                                                                                                                                                      | Dichiarato nel file (`src/app/strings.ts:1-4`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Un solo file da rivedere per i testi; eccezioni: le etichette dei dispositivi in `src/input/labels.ts`, i nomi dei colori dei posti in `src/contracts.ts`, nomi e descrizioni delle arene in `src/sim/arenas.ts`, i messaggi del renderer in `src/render/renderer.ts` (§4.9) |
| DD-47 | Una landing page come app separata, `apps/brm-web`: presenta il gioco, ne fa provare la regola principale e porta a giocarlo nel browser                                                                                                                                                                                | Richiesta del titolare ([PRD](./PRD.md) §13, decisione del 2026-12-14)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Due siti statici indipendenti, legati solo dall'indirizzo del gioco (§2, §5); nessuno dei due è pubblicato (§9)                                                                                                                                                              |
| DD-48 | Screenshot veri del gioco invece di illustrazioni, prodotti da uno script ripetibile e salvati in WebP nell'app; logo, ghirlanda, icone, mini mappe e campo di prova restano SVG e CSS                                                                                                                                  | Scelta del titolare tra più opzioni ([PRD](./PRD.md) §13)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Le immagini si rigenerano a mano quando cambia la grafica del gioco; lo script dipende da campi privati del renderer (§5.5, PN-10, [TSD](./TSD.md) §19.3)                                                                                                                    |
| DD-49 | `brm-web` in Vite e TypeScript senza framework                                                                                                                                                                                                                                                                          | Pagina quasi tutta statica; stessa catena di strumenti del gioco; JavaScript piccolo                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Contenuto in `index.html`, moduli che arricchiscono la pagina (§5.2); nessuna dipendenza di UI                                                                                                                                                                               |
| DD-50 | Contenuti del gioco copiati nella pagina, non importati: le due app non condividono codice                                                                                                                                                                                                                              | La pagina non porta nel suo bundle i moduli del gioco (three.js, simulazione) e si costruisce da sola                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Le copie possono restare indietro rispetto al gioco; l'elenco delle fonti è nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §5 e un solo test le controlla, in parte (§5.5, §12, B-13)                                                                                         |
| DD-51 | Campo di prova come piccola simulazione propria che segue le regole del gioco, invece del gioco in un `iframe` o della sua simulazione importata; casse e bottino nascono con il generatore del gioco; il visitatore guida Rosso contro tre avversari semplici (`bot.ts`)                                               | Leggera, funziona al tocco e senza WebGL, si testa in Node; stesso seme, stesse casse del gioco                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Regole riscritte in `apps/brm-web/src/board/sim.ts`, con le differenze dichiarate (§5.3); un test di parità con il gioco su un'arena e un seme (`apps/brm-web/tests/board-sim.test.ts`)                                                                                      |
| DD-52 | Porta 3041 con `--strictPort` per `dev` e `preview` di `brm-web`                                                                                                                                                                                                                                                        | Accanto alla 3040 del gioco, così `pnpm dev` avvia le due app insieme (DD-07)                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | I pulsanti della pagina in sviluppo aprono il gioco sulla 3040                                                                                                                                                                                                               |
| DD-53 | Font `@fontsource`, Vite e Vitest spostati nel catalog di pnpm                                                                                                                                                                                                                                                          | Ora li dichiarano due workspace: regola del catalog in `AGENTS.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `apps/brm-game/package.json` li dichiara con `"catalog:"`; una sola versione per tutto il monorepo                                                                                                                                                                           |
| DD-54 | Indirizzo del gioco da `VITE_GAME_URL`, scritto in `index.html` al momento della build; senza variabile, il dev server del gioco                                                                                                                                                                                        | I collegamenti funzionano anche senza JavaScript                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Per pubblicare la pagina serve prima l'indirizzo del gioco, oggi in `apps/brm-web/.env.production`; un valore non assoluto ferma la build (§5.2)                                                                                                                             |
| DD-55 | Movimento: un solo momento orchestrato all'apertura (la miccia del logo che brucia fino a diventare corta, poi i fuochi d'artificio); il resto risponde ai gesti del visitatore; movimento ridotto rispettato                                                                                                           | La miccia che si accorcia mette in scena il nome del gioco; il resto della pagina resta quieto ([PRD di `brm-web`](./apps/brm-web/PRD.md) §3.3)                                                                                                                                                                                                                                                                                                                                                                                                        | Un solo punto con animazioni lunghe (`apps/brm-web/src/hero/hero.ts`, §5.4)                                                                                                                                                                                                  |
| DD-56 | La pagina riusa il design system del gioco, con i token copiati in `apps/brm-web/src/styles/tokens.css`; solo scala tipografica, spaziature e larghezze sono sue                                                                                                                                                        | La pagina è la stessa festa di paese del gioco ([PRD di `brm-web`](./apps/brm-web/PRD.md) §3)                                                                                                                                                                                                                                                                                                                                                                                                                                                          | I token sono una copia come gli altri contenuti (DD-50)                                                                                                                                                                                                                      |
| DD-57 | Gioco online in lockstep deterministico attraverso un relay WebSocket incluso nell'app: in rete passano solo i comandi, ogni computer simula il round                                                                                                                                                                   | Scelta del titolare tra un relay WebSocket e il WebRTC fra browser ([PRD](./PRD.md) §13): il relay passa qualsiasi NAT senza server di segnalazione né TURN; la simulazione è già deterministica (DD-19)                                                                                                                                                                                                                                                                                                                                               | Serve un host che esegua Node e accetti WebSocket (§9); messaggi piccoli; ritardo dei comandi pari a un viaggio di andata e ritorno, senza anticipo né rollback (§12)                                                                                                        |
| DD-58 | Il relay tiene l'orologio del round e non aspetta i computer: timbra con il tick l'ultimo comando di ogni giocatore e manda a tutti gli stessi frame, 60 al secondo                                                                                                                                                     | Una connessione lenta non deve rallentare gli altri, e il relay non esegue le regole                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Chi resta indietro riproduce più veloce o salta avanti (`advancePlayout`, §4.13); il relay conosce solo impronte dello stato, non lo stato                                                                                                                                   |
| DD-59 | Avversari del computer simulati su ogni computer, non sul relay                                                                                                                                                                                                                                                         | I bot sono deterministici e leggono solo lo stato (DD-20)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Il relay resta piccolo; i giocatori di un computer uscito passano a un bot dal round dopo                                                                                                                                                                                    |
| DD-60 | Controllo di coerenza con un'impronta dello stato ogni 120 tick e a fine round; per ogni tick fa fede la prima versione arrivata                                                                                                                                                                                        | Una divergenza si scopre in pochi secondi invece di dare partite diverse sui computer                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Una divergenza chiude la partita per tutti, con ritorno alla stanza; il punteggio viene dal primo resoconto di fine round                                                                                                                                                    |
| DD-61 | Il relay si aggancia al dev server e all'anteprima di Vite con un plugin che lo carica con Node, attraverso `server/hooks.mjs`, e non dentro il bundle della configurazione                                                                                                                                             | Node 24 esegue TypeScript togliendo i tipi, e così il server non ha un passo di build; Vite 8 raggruppa la configurazione con Rolldown e segnala gli import senza estensione                                                                                                                                                                                                                                                                                                                                                                           | Il gioco online funziona già con `pnpm dev` e `pnpm preview`; il codice del server non deve usare sintassi TypeScript che Node non sa togliere (enum, namespace)                                                                                                             |
| DD-62 | Server dell'app con il solo modulo `http` di Node e `ws`: nessun framework HTTP                                                                                                                                                                                                                                         | Un endpoint e una cartella di file statici da servire                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `ws` è l'unica dipendenza di runtime del server; i file statici li serve `server/static.ts`                                                                                                                                                                                  |
| DD-63 | Relay del gioco online pubblicato da solo su Render, come servizio web Docker descritto da `render.yaml`: immagine da `apps/brm-game/Dockerfile`, una sola istanza, piano gratuito. Il gioco resta su Vercel e trova il relay con `VITE_NET_URL`                                                                        | Il titolare voleva Vercel se possibile, altrimenti Render ([BRD](./BRD.md) §11). Le funzioni di Vercel accettano WebSocket, ma due connessioni non arrivano per forza alla stessa istanza e ogni connessione si chiude alla durata massima della funzione (300 s sul piano Hobby, 800 s su Pro, 1800 s in beta); i container di Vercel sono senza stato e i suoi Daemons non ricevono traffico. Le stanze in memoria non reggono, e Next.js girerebbe sulle stesse funzioni. Render tiene acceso un processo Node e non limita la durata dei WebSocket | Il relay è lo stesso: `server/start.mjs` con `RELAY_ONLY=1`, più un controllo di salute su `/healthz`. Sul piano gratuito il relay si ferma dopo 15 minuti senza traffico; un riavvio o un nuovo rilascio chiude le stanze ([TSD](./TSD.md) §18)                             |
| DD-64 | I comandi si cambiano sul posto, in una riga `controls` sotto il posto del giocatore che si percorre con sinistra e destra; «Controller» lascia il posto in attesa (`AWAITED_PAD`) del primo controller senza posto che preme il tasto azione. Online il cambio è il messaggio `device`, e `PROTOCOL_VERSION` passa a 2 | Il browser mostra un controller solo dopo la pressione di un suo pulsante, e solo quella pressione dice quale controller fisico è del giocatore. La riga sotto il posto lascia com'erano gli altri comandi della sala d'attesa: il tasto azione sul posto lo libera, sinistra e destra sulla riga dei posti scorrono i posti. Un gioco con la versione 1 non saprebbe mostrare un posto in attesa né mandare `device`                                                                                                                                  | Il dispositivo lasciato torna libero: il suo tasto azione fa entrare in un altro posto. Finché un posto aspetta, la partita non parte (`awaitingPad`). Dopo il rilascio le pagine aperte con la versione 1 vanno ricaricate ([TSD](./TSD.md) §18)                            |

### 7.2 Decisioni che si leggono nel codice, senza motivazione scritta

| ID    | Decisione                                                                                                 | Effetto                                                                                          |
| ----- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| DD-35 | Il gioco gira nel browser; dal 2026-12-14 l'unico server è il relay del gioco online (DD-57)              | Il gioco locale non usa la rete; online passano solo codice, posti, opzioni e comandi            |
| DD-36 | Nessun asset grafico o sonoro: texture dipinte con Canvas 2D, modelli procedurali, audio sintetizzato     | Nessun file da caricare oltre a script, CSS e font; ogni modifica estetica è codice              |
| DD-37 | Interfaccia in DOM e CSS senza framework, con l'helper `h()`                                              | Nessuna dipendenza di UI; lo stato delle schermate è gestito a mano in `app.ts` e `matchFlow.ts` |
| DD-38 | Logica della shell separata dalle viste (`lobby.ts`, `match.ts`, `settings.ts`, `timing.ts` contro `ui/`) | La logica si testa in ambiente `node` senza DOM                                                  |
| DD-39 | Arene scritte come stringhe di caratteri dentro `src/sim/arenas.ts`                                       | Una nuova arena è un blocco di testo; nessun editor né file esterni                              |
| DD-40 | Bottino deterministico: quote fisse per tipo, rimescolate sulle casse                                     | La quantità di ogni power-up per round non dipende dalla fortuna                                 |
| DD-41 | Difficoltà dei bot come profili di parametri dello stesso algoritmo                                       | Una difficoltà nuova è un profilo; il comportamento si confronta con il torneo                   |
| DD-42 | Attract mode con la stessa simulazione e lo stesso renderer del gioco                                     | Lo sfondo dei menu è una partita vera tra CPU                                                    |
| DD-43 | Impostazioni versionate e validate campo per campo                                                        | Uno schema nuovo si introduce alzando la versione; dati corrotti non bloccano l'avvio            |
| DD-44 | API di debug attivata da un parametro dell'indirizzo                                                      | L'automazione usa la pagina reale, senza build dedicate                                          |
| DD-45 | Tutto il codice di una dipendenza pesante (three.js) in un solo chunk                                     | Un solo file JavaScript di circa 851 kB (PN-04, [TSD](./TSD.md) §19.2)                           |
| DD-46 | Controlli di qualità affidati agli hook git                                                               | Nessuna pipeline CI; i test non girano al commit (PN-05, [TSD](./TSD.md) §19.2)                  |

## 8. Flussi operativi

**Sviluppo.** `pnpm dev:brm-game` avvia, tramite Turborepo, `vite` sulla porta 3040 con `--strictPort`; `pnpm dev:brm-web` avvia la landing page sulla 3041, anche lei con `--strictPort` (DD-52); `pnpm dev` avvia il task `dev` di tutti i workspace, cioè le due app insieme. In sviluppo i pulsanti «Gioca nel browser» della pagina aprono il dev server del gioco, salvo un `VITE_GAME_URL` diverso (DD-54). Oltre al gioco, il dev server di `brm-game` serve le tre sandbox in `apps/brm-game/dev/` (app, renderer, input). Alla fine di un'attività gli agenti fermano i dev server che hanno avviato (DD-17).

**Build.** `pnpm build` (o `pnpm build:brm-game`, `pnpm build:brm-web`) esegue in ciascuna app `tsc --noEmit && vite build`: il type check precede sempre la build. Turborepo mette in cache `dist/**` e riusa il risultato se sorgenti e file d'ambiente non sono cambiati. Nella build di `brm-web` il plugin di `vite.config.ts` scrive in `index.html` l'indirizzo del gioco letto da `VITE_GAME_URL`, per la pubblicazione da `.env.production`, versionato, che contiene l'indirizzo del gioco pubblicato; Turborepo mette le variabili `VITE_*` nell'hash dei task di un'app Vite, quindi cambiare indirizzo invalida la cache della build. Configurazione: [TSD](./TSD.md) §6, §11 e §13.7.

**Anteprima della build.** `pnpm preview:brm-game` e `pnpm preview:brm-web` eseguono prima `build` (dalla cache, se valida) e poi `vite preview` sulla porta della loro app, 3040 o 3041.

**Gioco online.** In `pnpm dev:brm-game` e `pnpm preview:brm-game` il relay è già attivo sulla porta del gioco (DD-61); da altri computer della stessa rete serve l'opzione `--host` di Vite. `pnpm serve:brm-game` esegue `build` e poi il server dell'app (`node server/start.mjs`), che serve la build e il relay sulla porta 3040 o su quella di `PORT` ([TSD](./TSD.md) §11).

**Test.** `pnpm test` esegue `vitest run` in entrambe le app, in ambiente `node`. In `brm-game`: simulazione, bot, input, audio con un Web Audio finto, logica della shell, protocollo, sessione e relay del gioco online, e una partita online vera fra due sessioni attraverso il relay su un server HTTP locale (`tests/net/lockstep.test.ts`); il torneo dei bot si esegue a mano (DD-22). In `brm-web`: la simulazione del campo di prova e i suoi avversari, compresa la parità con il generatore di casse del gioco (`apps/brm-web/tests/board-sim.test.ts`, §5.3); la vista e il resto della pagina non hanno test automatici.

**Lint e type check.** `pnpm lint` e `pnpm check-types` passano da Turborepo e coprono le due app; i task dipendono dallo stesso task nei pacchetti interni, che oggi non ne hanno (§3). ESLint gira solo dentro i workspace, mai da root (`lint-staged.config.js`).

**Commit e push.**

```mermaid
sequenceDiagram
  participant Dev as Sviluppatore o agente
  participant Git
  participant Husky
  Dev->>Git: git commit
  Git->>Husky: pre-commit
  Husky->>Husky: lint-staged (config più vicina a ogni file)
  Git->>Husky: commit-msg
  Husky->>Husky: commitlint
  Dev->>Git: git push
  Git->>Husky: pre-push
  Husky->>Husky: validate-branch-name
```

Nelle due app, con configurazioni identiche, lint-staged esegue type check, Prettier ed ESLint; a root solo Prettier. Il dettaglio file per file è nel [TSD](./TSD.md) §10.2.

**Pulizia.** `pnpm clean` riporta il repository allo stato di un clone; `clean:dry` mostra cosa cancellerebbe, `clean:soft` tiene lockfile e store, `clean:build` toglie solo gli artefatti. Il `clean` completo svuota anche lo store pnpm globale, condiviso con gli altri progetti (`AGENTS.md`). Opzioni: [TSD](./TSD.md) §15.

**Harness di screenshot.** `node scripts/shot.mjs` (da `apps/brm-game/`) avvia un proprio server Vite su una porta libera, apre la pagina nel Chrome o nell'Edge locale con `playwright-core`, esegue un flow di `dev/*-flows/` o cattura a istanti fissi, e stampa un riepilogo JSON con file, errori di console e di pagina, richieste fallite. Gli screenshot vanno in `.shots/`. I flow dell'app usano l'API `window.__mc` con `?debug=1`; il flow `online.mjs` apre più pagine sullo stesso server e gioca una partita online fra loro. Opzioni: [TSD](./TSD.md) §12.11.

**Screenshot della landing page.** `pnpm --filter brm-web screens` lancia l'harness di screenshot del gioco sulla sandbox del renderer, in pausa, con lo script `apps/brm-web/scripts/screens.mjs`, che rigioca i round con i semi fissati e riscrive le WebP in `apps/brm-web/src/assets/screens/` (§5.5). Non fa parte della build né dei test: si lancia a mano quando cambia la grafica del gioco, e poi si guardano le immagini. Durata e verifiche: [TSD](./TSD.md) §13.8.

**Verifica della migrazione.** La migrazione a monorepo è stata verificata confrontando lo stato prima e dopo: type check, stessi numeri di test, build identica byte per byte prima della formattazione, dev server, anteprima, harness di screenshot, `clean:dry`, hook git sul commit `6287bca`. I risultati sono nel [TSD](./TSD.md) §17.

**Documentazione.** Ogni modifica si chiude con il controllo dei documenti da aggiornare, secondo la tabella in [`AGENTS.md`](./AGENTS.md).

## 9. Vista di deployment

- **Cosa produce la build:** due siti statici indipendenti, uno per app. `apps/brm-game/dist/`: `index.html`, un file JavaScript, un file CSS e i file dei font. `apps/brm-web/dist/`: `index.html`, un file JavaScript, un file CSS, i file dei font e gli screenshot WebP. Nessuno dei due ha bisogno dell'altro per funzionare. Il gioco locale non ha bisogno di un server applicativo; il gioco online sì: il relay.
- **Il relay:** un processo Node (`node server/start.mjs`, cioè `pnpm serve:brm-game`) che serve la build del gioco e il relay sulla stessa porta, o solo il relay con `RELAY_ONLY=1`. Richiede un host che tenga un processo acceso e accetti WebSocket: un hosting solo statico o di funzioni serverless non basta. Le stanze stanno in memoria, quindi un solo processo; dietro HTTPS il gioco usa `wss://` da solo. Se il gioco è pubblicato altrove, `VITE_NET_URL` alla build indica l'indirizzo del relay ([TSD](./TSD.md) §11). In produzione il relay gira da solo, in un'immagine Docker (`apps/brm-game/Dockerfile`: Node 24, le sole dipendenze di produzione dell'app, `server/` e `src/`, nessuna build) che il Blueprint `render.yaml` pubblica su Render (DD-63); Render ne controlla la salute su `/healthz`.
- **Percorso di pubblicazione:** libero per entrambi. Con la base relativa `./` ogni build funziona anche da una sottocartella o da un hosting statico (DD-21 per il gioco; `apps/brm-web/vite.config.ts` per la pagina). Le due app si possono pubblicare in posti diversi.
- **Legame tra le due:** l'indirizzo del gioco è scritto nella pagina al momento della build (DD-54). Pubblicare la pagina richiede quindi di conoscere prima l'indirizzo pubblico del gioco, oggi https://brm-game.vercel.app/ in `apps/brm-web/.env.production`, e di ricostruirla se cambia; l'anteprima nei social (`og:image`, `og:url`) aspetta l'indirizzo pubblico della pagina (B-12).
- **Dove gira:** il gioco e la pagina sono su Vercel, in due progetti collegati al repository GitHub che si ripubblicano a ogni push: il gioco (`progetto-brm-game`, cartella `apps/brm-game`) su https://brm-game.vercel.app, la pagina (`brm-web`, cartella `apps/brm-web`) su https://brm-web.vercel.app. La loro configurazione sta nelle impostazioni dei progetti Vercel, non nel repository; `VERCEL_ENV`, dichiarata nei task di `turbo.json`, la legge solo `.husky/install.mjs`, per non installare gli hook nelle build di produzione. Il relay va su Render come servizio Docker, descritto da `render.yaml` (DD-63). Non ci sono un dominio proprio né un'integrazione continua. Stato del rilascio e passaggi: [TSD](./TSD.md) §18; scelta dell'hosting: [BRD](./BRD.md) §11.
- **Requisiti del browser:** per il gioco WebGL 2; Web Audio e Gamepad API facoltativi (§4.11); per il gioco online WebSocket. La pagina non ha requisiti oltre a un browser aggiornato e si legge anche senza JavaScript (§5.6).

## 10. Qualità trasversali

| Aspetto        | Scelte di design                                                                                                                                                                                                                                                                                                                                                                                                            | Lacune                                                                                                                                    |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Determinismo   | Simulazione pura a tick interi, generatore nello stato, seme del round esteso a bot e renderer (§4.4, DD-19, DD-20); il gioco online ci si regge, e lo controlla con le impronte dello stato (§4.13, DD-60)                                                                                                                                                                                                                 | Il seme di ogni round è casuale e non viene registrato: una partita non si può rigiocare senza l'API di debug                             |
| Testabilità    | Contratti e factory iniettate (§4.2); logica della shell separata dalle viste; fake per audio e input (`tests/audio/fakeAudio.ts`, `tests/input/harness.ts`); test delle regole a scatola nera sull'intestazione RULES; harness di screenshot sulla pagina reale con `window.__mc`                                                                                                                                          | Nessuna pipeline CI; i test non girano negli hook (PN-05)                                                                                 |
| Prestazioni    | Passo fisso con limite per frame; profili di qualità; geometrie fuse e instancing; pool di particelle senza allocazioni dopo la costruzione (`src/render/fx/sprites.ts:1-5`); shader precompilati (DD-27); luci lampo fisse (DD-28); risorse liberate per round                                                                                                                                                             | Un solo chunk JavaScript di circa 851 kB (PN-04)                                                                                          |
| Robustezza     | Degradazione per gradi (§4.11); pause automatiche su perdita di focus e controller; protezione dai doppi comandi; impostazioni validate campo per campo                                                                                                                                                                                                                                                                     | Senza WebGL 2 il gioco non parte                                                                                                          |
| Accessibilità  | Glifi dei posti oltre ai colori (DD-30); `prefers-reduced-motion` rispettato da CSS e renderer (scuotimento e lampi ridotti); scuotimento disattivabile; anello di focus visibile; gioco e menu interamente da tastiera o da pad; contrasti dichiarati nei commenti dei token (`src/app/styles/base.css:3-28`) e controllati dal flow `dev/app-flows/qa-screens.mjs`; `lang="it"`; avviso di perdita GPU con `role="alert"` | Nessuna rimappatura dei tasti, solo la scelta fra quattro schemi e un controller; nessun supporto a lettori di schermo per il gioco in sé |
| Manutenibilità | Tipi rigorosi, lint, Prettier, hook git; un file per schermata; testi in un solo file (DD-34); parametri di gioco in `src/config.ts`; temi e arene come dati o kit                                                                                                                                                                                                                                                          | I confini tra moduli (§4.1) non sono imposti da una regola di lint; 4 avvisi di lint aperti (PN-01)                                       |

La tabella qui sopra riguarda il gioco. Per la landing page (`brm-web`):

| Aspetto        | Scelte di design                                                                                                                                                                                                                                                                                                                                          | Lacune                                                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prestazioni    | Pagina statica con un solo script piccolo, senza three.js (DD-49, DD-50); immagine del palco scelta per la larghezza dello schermo e caricata con priorità, screenshot delle arene caricati solo quando servono; cicli di animazione che si fermano quando non c'è nulla da muovere (§5.3, §5.4); il browser scarica solo i sottoinsiemi dei font che usa | Nessuna misura con Lighthouse e nessun obiettivo di peso (RNF-10, [PRD](./PRD.md) §12); le immagini sono la parte più pesante ([TSD](./TSD.md) §13.8) |
| Accessibilità  | Contenuto nell'HTML con struttura di titoli e landmark; campo di prova come elemento `application` con istruzioni e riga di stato; arene come schede ARIA; focus sempre visibile; movimento ridotto, colori forzati e caselle di almeno 24 px sui telefoni (§5.6, [PRD di `brm-web`](./apps/brm-web/PRD.md) §8)                                           | Nessuna verifica automatica (axe, test nel browser) e nessuna prova in Firefox e Safari (B-15)                                                        |
| Degradazione   | Senza JavaScript tutto il testo resta leggibile; senza WebGL non manca nulla, perché la pagina non lo usa; al tocco il campo di prova si guida con i pulsanti sotto il campo; la stampa mostra testi, campo e arene (§5.6)                                                                                                                                | Il gioco a cui porta la pagina non ha comandi touch ([PRD](./PRD.md) §7)                                                                              |
| Testabilità    | Simulazione del campo pura, testata in Node, con un test di parità con il generatore del gioco (§5.3)                                                                                                                                                                                                                                                     | Vista, apertura, schede e barra non hanno test automatici (B-15)                                                                                      |
| Manutenibilità | Dati del gioco raccolti in pochi file con l'elenco delle fonti ([PRD di `brm-web`](./apps/brm-web/PRD.md) §5); screenshot riproducibili da uno script (§5.5)                                                                                                                                                                                              | Copie da aggiornare a mano (B-13); screenshot da rigenerare a mano; script degli screenshot legato a campi privati del renderer (PN-10)               |

I requisiti corrispondenti sono nel [PRD](./PRD.md) §6 (RNF-10…RNF-13 per la landing page); lo stato delle verifiche nel [TSD](./TSD.md) §17 e, per la landing page, §13.8.

## 11. Come estendere il sistema

Le liste che seguono derivano dalle convenzioni già in uso. I percorsi sono relativi a `apps/brm-game/`, salvo dove indicato. Ogni estensione si chiude con l'aggiornamento dei documenti indicati in `AGENTS.md`.

**Aggiungere un'arena**

1. Aggiungere un blocco all'elenco `ARENAS` di `src/sim/arenas.ts`: id, nome, tema esistente, descrizione, densità delle casse e righe della mappa con i caratteri del parser (`#`, `.`, `-`, `+`, `1`-`4`).
2. Rispettare i vincoli verificati da `tests/sim/arenas.test.ts`: bordo di muri, simmetria, connessione dopo ogni crollo, zona sicura.
3. La lobby la mostra da sola, con minimappa e dimensioni; aggiornare l'elenco nel [PRD](./PRD.md) §5.

**Aggiungere un tema**

1. Aggiungere l'id al tipo dei temi in `src/sim/types.ts:166-167`.
2. Creare `src/render/world/themes/<tema>.ts` che implementa il kit di `src/render/world/themeKit.ts` (palette, terreno, pavimento, muri, casse, decorazioni, dintorni), con i painter di `src/render/world/painters.ts`.
3. Registrarlo in `src/render/world/themes/index.ts` e usarlo in almeno un'arena.
4. Controllarlo con la sandbox del renderer (`dev/render-sandbox.html?theme=<tema>`) e il flow `dev/render-flows/themes.mjs`.

**Aggiungere un power-up**

1. `src/config.ts`: nuovo tipo in `PICKUP_KINDS` e peso in `LOOT.weights`.
2. `src/sim/game.ts`: effetto alla raccolta; se serve, nuovo campo in `PlayerState` (`src/sim/types.ts`).
3. Nome e descrizione in `T.pickups` di `src/app/strings.ts`; icona in `src/app/ui/icons.ts`; eventuale badge nell'HUD (`src/app/ui/hud.ts`).
4. Aspetto 3D: atlante e colori in `src/render/world/painters.ts`.
5. Jingle in `src/audio/sfx.ts`; valore per i bot in `src/sim/bot.ts`.
6. Test delle regole in `tests/sim/` (`rules-pickups`); rieseguire il torneo dei bot se cambia l'equilibrio.

**Aggiungere una schermata**

1. Nuovo id in `ScreenId` (`src/contracts.ts`).
2. Vista in `src/app/ui/<nome>Screen.ts` con `h()` e un gruppo di focus; logica, se serve, in un modulo di `src/app/` senza DOM, con i suoi test.
3. Collegarla in `src/app/app.ts` (fuori dal match) o in `src/app/matchFlow.ts` (dentro il match).
4. Testi in `src/app/strings.ts`; stili con prefisso `mc-` in `src/app/styles/screens.css` o `match.css`. Se la nuova schermata ha un menu, i flow che navigano il menu principale contano le pressioni: vanno aggiornati.
5. Aggiungerla al flow `dev/app-flows/tour.mjs`, che controlla ogni schermata a ogni dimensione.

**Cambiare il gioco online**

1. Un messaggio nuovo o cambiato: tipo e parser in `src/net/protocol.ts`, gestione in `server/relay.ts` e in `src/net/session.ts` o `src/app/matchFlow.ts`; test in `tests/net/`.
2. Se un gioco più vecchio non potrebbe seguirlo, alzare `PROTOCOL_VERSION`: il relay rifiuta i computer con un'altra versione.
3. Una regola di gioco nuova vale anche online senza altro lavoro, purché resti deterministica (§4.4); il test `tests/net/lockstep.test.ts` gioca una partita fra due sessioni e confronta i risultati.
4. Provare nel browser con il flow `dev/app-flows/online.mjs`.

**Aggiungere un modello di gamepad**

1. Aggiungere la coppia vendor e product in `src/input/padModels.ts`, nella lista dell'ordine Android, o il vendor tra quelli Nintendo.
2. Se il layout dei pulsanti è nuovo, aggiungerlo in `src/input/gamepad.ts` accanto a quelli esistenti e alla funzione che li sceglie.
3. Test in `tests/input/padModels.test.ts` e `tests/input/gamepad.test.ts`; prova con il flow `dev/app-flows/pad-models.mjs`.

**Aggiungere un suono**

1. Suono d'interfaccia: nuovo nome in `SoundName` (`src/contracts.ts`), sintesi in `src/audio/sfx.ts` con le primitive di `src/audio/synth.ts`, chiamata a `play()` dalla shell.
2. Suono di gioco: un evento in `GameEvent` (`src/sim/types.ts`) emesso da `src/sim/game.ts` e tradotto in `src/audio/sfx.ts`.
3. Misurarne picco e RMS con il flow `dev/audio-flows/levels.mjs`; i test di `tests/audio/` usano il Web Audio finto.

**Quando il gioco cambia: aggiornare la landing page** (percorsi relativi a `apps/brm-web/`)

La pagina non importa nulla dal gioco (DD-50): ogni modifica a regole, potenziamenti, arene, colori o grafica di `brm-game` va riportata a mano. L'elenco completo di fonti e copie è nel [PRD di `brm-web`](./apps/brm-web/PRD.md) §5.

1. Regole e durate: `RULES` e `LOOT` in `src/content/game.ts`; se cambia una regola, anche `src/board/sim.ts` con i suoi test, i testi delle regole in `index.html` e i messaggi in `src/board/view.ts`. Se cambia il modo in cui il gioco genera casse e bottino, aggiornare `src/board/sim.ts` e i valori attesi del test di parità in `tests/board-sim.test.ts`.
2. Potenziamenti: `PICKUP_KINDS`, pesi di `LOOT` e `PICKUPS` in `src/content/game.ts`; icona in `src/ui/art.ts`; legenda in `index.html`.
3. Arene: `ARENAS` in `src/content/game.ts`; una `section.arena` con id `arena-<id>`, nome, dimensioni e frase in `index.html`; per un tema nuovo, l'id in `ThemeId` di `src/content/game.ts` e i colori in `THEME_TINTS` di `src/arenas/miniMap.ts`; uno screenshot nuovo nell'elenco di `scripts/screens.mjs`.
4. Colori dei posti e token: `SEATS` in `src/content/game.ts`, i colori per posto della pagina senza JavaScript in `src/styles/players.css` e i token in `src/styles/tokens.css`.
5. Grafica del gioco (scena, temi, automi, camera): rigenerare gli screenshot (§8) e rileggere i testi alternativi in `index.html`; se cambia il codice della camera, controllare `scripts/screens.mjs` (PN-10).
6. Gioco online: se cambiano i testi del menu, della schermata «Gioca online» o della stanza (`T.online`), il codice o il link d'invito, il numero di computer per stanza o l'aspetto della stanza, aggiornare la sezione `#online` di `index.html` e `src/styles/online.css`.

**Aggiungere una sezione alla landing page** (percorsi relativi a `apps/brm-web/`)

1. Scrivere il contenuto in `index.html`, dentro `<main>`: una `section` con un id e `aria-labelledby` sul suo `h2`, senza salti nei livelli dei titoli. Il testo deve leggersi anche senza JavaScript (§5.6).
2. Stili in un nuovo file di `src/styles/`, importato da `src/main.ts`, con i token di `tokens.css`; aggiungere, se serve, le regole per stampa e colori forzati.
3. Se la sezione ha un comportamento, un modulo in una cartella di `src/` con una funzione di montaggio chiamata da `boot()` in `src/main.ts`, che non fa nulla se il suo elemento manca e controlla `reducedMotion()` prima di animare.
4. Se va nella barra, un collegamento nel `nav` della barra in `index.html`.
5. Aggiornare il [PRD di `brm-web`](./apps/brm-web/PRD.md) §4, il [PRD](./PRD.md) §4.2 e il [TSD](./TSD.md) §13.1.

**Aggiungere un'app** (percorsi relativi alla root)

1. Creare `apps/<app>/` dichiarando le dipendenze condivise con `"catalog:"` e quelle interne con `"workspace:*"`.
2. Scegliere una porta libera (la 3040 è di `brm-game`, la 3041 di `brm-web`) con `--strictPort` e aggiungere a `package.json` di root gli script `dev:<app>`, `build:<app>`, `preview:<app>`, ciascuno con il suo task Turborepo.
3. Far estendere al `tsconfig.json` il preset `@repo/typescript-config/vite.json` e a `eslint.config.mjs` la configurazione `@repo/eslint-config/vite`.
4. Aggiungere `lint-staged.config.mjs`, `AGENTS.md` e `PRD.md` dell'app.
5. Aggiornare `AGENTS.md` di root e i documenti di progetto.

**Aggiungere un pacchetto condiviso** (percorsi relativi alla root)

1. Creare `packages/<nome>/` con nome `@repo/<nome>` ed `exports`.
2. Dichiarare le dipendenze condivise con `"catalog:"` e quelle interne con `"workspace:*"`.
3. Se contiene codice, aggiungere gli script `lint` e `check-types`, così Turborepo li esegue prima di quelli dell'app.
4. Aggiornare `AGENTS.md` di root e i documenti di progetto.

## 12. Limiti del design

- Nessuna classifica e nessuna stanza pubblica: online si gioca solo con chi ha il codice.
- Online il proprio automa risponde dopo un viaggio di andata e ritorno al relay più la riserva: il gioco non anticipa i comandi e non corregge (rollback) (B-18).
- Chi perde la connessione non rientra nella partita in corso: i suoi giocatori passano a un bot (B-17).
- Le stanze stanno nella memoria di un solo processo: riavviare il relay, anche per un nuovo rilascio, chiude tutte le stanze, e più processi non condividono le stanze (su Render una sola istanza, DD-63).
- Il relay non esegue le regole: controlla forma, frequenza e mittente dei messaggi. Un computer modificato non può dare comandi ai giocatori degli altri, ma può far chiudere la partita mandando impronte false (§4.13).
- Senza WebGL 2 non esiste una grafica di riserva: il gioco mostra solo il pannello di errore.
- I confini tra i moduli si reggono sulla disciplina degli import, non su una regola automatica.
- Lo stato delle schermate è gestito a mano in `app.ts` e `matchFlow.ts`: ogni nuova schermata tocca questi due file.
- I semi dei round non vengono registrati: un round interessante non si può riprodurre dopo il fatto.
- Il bilanciamento dei bot si misura solo con un torneo lanciato a mano.
- Tutto il JavaScript, three.js compreso, è in un solo chunk (PN-04).
- I testi sono in una sola lingua, senza meccanismo di traduzione; i messaggi tecnici nel codice sono in inglese.
- I tasti non si possono rimappare: ogni giocatore sceglie fra i quattro schemi da tastiera e un controller (§4.9, DD-64), ma schemi e layout dei pad sono fissi nel codice.
- Nessuna pipeline CI: la qualità dipende dagli hook locali, che non eseguono i test (PN-05).
- Il rilascio di gioco e pagina è configurato solo nei progetti Vercel, fuori dal repository; nel repository c'è solo quello del relay, `render.yaml` (§9).
- I contenuti della landing page copiati dal gioco possono restare indietro: un solo test ne controlla una parte, cioè casse e bottino del campo di prova per un'arena e un seme (§5.5, B-13).
- Gli screenshot della landing page non seguono da soli la grafica del gioco: si rigenerano a mano (§8).
- Lo script degli screenshot imposta la camera attraverso campi privati del renderer del gioco: una modifica alla camera può romperlo (PN-10, [TSD](./TSD.md) §19.3).
- La landing page non ha `og:image` né `og:url` finché non avrà un indirizzo pubblico (§9, B-12).
