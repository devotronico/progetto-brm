# Miccia Corta

Gioco d'arena in 3D per 2–4 giocatori sullo stesso schermo. Alla sagra dei botti, automi di latta
a molla si sfidano a colpi di mortaretti: piazza la carica, mettiti al riparo e fai in modo che
l'ultimo automa in piedi sia il tuo.

È un gioco originale: regole, arene, personaggi, grafica e musiche sono stati creati per questo
progetto. Tutto gira nel browser (TypeScript, three.js, Web Audio), senza file audio o modelli esterni.

## Avvio

Il gioco è l'app `brm-game` del monorepo `progetto-brm`. Servono Node.js 24 o superiore e pnpm: la versione
del monorepo (12.29.0, campo `packageManager`) la scarica pnpm da solo. I comandi si lanciano dalla root del
monorepo:

```bash
pnpm install
pnpm dev:brm-game      # gioco in sviluppo su http://localhost:3040
pnpm build:brm-game    # versione statica in apps/brm-game/dist/
pnpm preview:brm-game  # build e dist/ servita su http://localhost:3040
```

## Comandi

| Giocatore             | Muovi                          | Mortaretto / conferma                                       |
| --------------------- | ------------------------------ | ----------------------------------------------------------- |
| Tastiera · WASD       | `W` `A` `S` `D`                | `Spazio`                                                    |
| Tastiera · Frecce     | frecce                         | `Invio` (anche `Maiusc` dx)                                 |
| Tastiera · IJKL       | `I` `J` `K` `L`                | `M` (anche `N`)                                             |
| Tastiera · Tastierino | `8` `4` `5` `6` del tastierino | `0` o `Invio` del tastierino                                |
| Controller            | levetta sinistra o croce       | `A` / `X` (`✕` / `▢` su PlayStation, `A` / `Y` su Nintendo) |
| Joypad generico       | levetta sinistra o croce       | uno qualsiasi dei quattro pulsanti frontali                 |

Pausa: `P`, `Esc` oppure `Start` sul controller. Nei menu ci si muove con i comandi di movimento di
qualsiasi dispositivo, si conferma con il proprio tasto azione e si torna indietro con `Esc`
(sul controller con `B` o `Select`; sui joypad generici, dove `B` mette mortaretti, solo con `Select`).
In sala d'attesa `B` o `Select` di un controller seduto prima libera il suo posto, poi torna al menu.
Durante il round `B` e `Select` non mettono in pausa: stanno accanto ai pulsanti del mortaretto e
fermerebbero la partita a tutti per un tocco sbagliato. Sulla schermata del titolo va bene qualsiasi
pulsante del controller, tranne `B` e `Select`.

Nella sala d'attesa ogni giocatore entra premendo il proprio tasto azione; i posti rimasti liberi
possono essere occupati da avversari controllati dal computer, con tre livelli di difficoltà.

Molte tastiere non registrano più di qualche tasto premuto insieme: in tre o quattro conviene usare
almeno un controller.

### Controller e joypad

- Si possono usare fino a quattro controller insieme, anche mescolati alle tastiere; si collegano e
  si scollegano quando si vuole, e un avviso lo conferma. Se un controller seduto si scollega durante
  il round, il gioco va in pausa e riprende quando lo si sceglie dal menu di pausa.
- Il browser mostra un controller alla pagina solo dopo che ne è stato premuto un pulsante (Firefox
  vuole una pressione per ogni controller): se in sala d'attesa non compare, premi il suo tasto
  azione, che lo fa anche entrare.
- Xbox, PlayStation, Switch Pro e quasi tutti i controller recenti usano la disposizione standard
  della tabella; sui controller Nintendo valgono le lettere stampate: `A` conferma, `B` torna indietro.
  I joypad USB generici che il browser non sa riconoscere funzionano lo stesso: si muovono con la
  croce o con la levetta, piazzano mortaretti con uno qualsiasi dei quattro pulsanti frontali,
  `Select` torna indietro e `Start` mette in pausa.
- Molti controller Bluetooth in modalità D-input o Android (8BitDo, GameSir, Ipega, Xiaomi e altri)
  numerano i pulsanti a modo loro: il gioco riconosce i modelli più diffusi. Se su uno di questi
  `Start` e `Select` non rispondono, o un grilletto mette in pausa, passalo in modalità X-input (di
  solito si tiene premuto un pulsante mentre lo si accende: vedi il suo manuale).
- Su Linux e su Safari la croce di alcuni joypad generici non arriva al browser: lì si gioca con la levetta.
- Con Steam aperto, il layout desktop di Steam Input può far premere al controller anche tasti della
  tastiera (`A` diventa `Invio`, `B` `Spazio`, la croce le frecce, `Start` `Esc`): in sala d'attesa
  entrerebbe anche una tastiera e durante il round si muoverebbe anche il suo automa. In quel caso
  disattiva Steam Input per il layout desktop (Steam › Impostazioni › Controller) oppure chiudi Steam.

## Regole in breve

- Un mortaretto scoppia dopo poco meno di due secondi e mezzo; lo scoppio corre lungo righe e colonne
  e si ferma contro muri e casse.
- Le casse saltano in aria e spesso nascondono un potenziamento: mortaretto in più, polvere extra
  (scoppio più lungo), molla carica (velocità), calcione (spingi i mortaretti), punta di ferro
  (lo scoppio attraversa le casse), scudo di latta (assorbe uno scoppio).
- Uno scoppio che raggiunge un altro mortaretto lo fa esplodere a catena.
- Allo scadere del tempo l'anello esterno dell'arena lampeggia e crolla, un giro alla volta.
- Vince il round l'ultimo automa in piedi; vince la partita chi arriva per primo ai round stabiliti.

## Sviluppo

Dalla root del monorepo:

```bash
pnpm check-types                   # controllo dei tipi
pnpm test                          # test (simulazione, input, avversari, logica dell'interfaccia)
pnpm lint                          # ESLint
pnpm --filter brm-game test:watch  # test in modalità watch
pnpm --filter brm-game shot --url "?debug=1" --script dev/app-flows/real.mjs --out .shots/app/real
```

L'ultimo comando apre il gioco nel Chrome (o Edge) installato, lo guida con un flusso di `dev/` e salva
gli screenshot in `.shots/`; le opzioni sono nell'intestazione di `scripts/shot.mjs`. Le regole del
monorepo (branch, hook, documentazione) sono in `AGENTS.md` alla root; le specifiche dell'app in
[`PRD.md`](./PRD.md).

- `src/sim` — simulazione deterministica a 60 passi al secondo (regole, arene, avversari).
- `src/render` — scena 3D (three.js).
- `src/input` — tastiere e controller.
- `src/audio` — effetti e musiche sintetizzati.
- `src/app` — schermate, sala d'attesa, partita, HUD.
- `scripts/shot.mjs` e `dev/` — prove automatiche nel browser e ambienti di prova dei singoli moduli.
