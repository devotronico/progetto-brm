# Miccia Corta

Gioco d'arena in 3D per 2–4 giocatori, sullo stesso schermo o in rete. Alla sagra dei botti, automi
di latta a molla si sfidano a colpi di mortaretti: piazza la carica, mettiti al riparo e fai in modo
che l'ultimo automa in piedi sia il tuo. Oppure, nell'**Avventura**, giocate insieme contro i nemici
di dieci mondi.

È un gioco originale: regole, arene, personaggi, grafica e musiche sono stati creati per questo
progetto. Tutto gira nel browser (TypeScript, three.js, Web Audio), senza file audio o modelli esterni;
le partite online passano da un piccolo server Node incluso nell'app.

## Avvio

Il gioco è l'app `brm-game` del monorepo `progetto-brm`. Servono Node.js 24 o superiore e pnpm: la versione
del monorepo (12.30.1, campo `packageManager`) la scarica pnpm da solo. I comandi si lanciano dalla root del
monorepo:

```bash
pnpm install
pnpm dev:brm-game      # gioco in sviluppo su http://localhost:3040
pnpm build:brm-game    # versione statica in apps/brm-game/dist/
pnpm preview:brm-game  # build e dist/ servita su http://localhost:3040
pnpm serve:brm-game    # build, poi gioco e partite online serviti da Node su http://localhost:3040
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
Prima della partita ognuno può cambiare i propri comandi con le frecce del suo posto (ci si arriva
scendendo dal posto con il cursore, oppure con il mouse): Tastiera WASD, Frecce, IJKL, Tastierino o
Controller. Scelto il controller, il posto aspetta il primo controller che preme il suo tasto azione.

Molte tastiere non registrano più di qualche tasto premuto insieme: in tre o quattro conviene usare
almeno un controller.

### Controller e joypad

- Si possono usare fino a quattro controller insieme, anche mescolati alle tastiere; si collegano e
  si scollegano quando si vuole, e un avviso lo conferma. Se un controller seduto si scollega durante
  il round, il gioco va in pausa e riprende quando lo si sceglie dal menu di pausa.
- Il browser mostra un controller alla pagina solo dopo che ne è stato premuto un pulsante (Firefox
  vuole una pressione per ogni controller): se in sala d'attesa non compare, premi il suo tasto
  azione, che lo fa anche entrare.
- A volte il browser smette di vedere un controller che il sistema riconosce, per esempio dopo uno
  standby del PC: non compare neanche premendo i suoi pulsanti o ricollegandolo. In quel caso
  riavvia il browser: in Chrome `chrome://restart` lo riavvia e riapre le schede, mentre chiudere le
  finestre può non bastare, perché Chrome può restare attivo in background.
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

## Gioca online

Fino a quattro computer giocano la stessa partita, ognuno con le sue tastiere e i suoi controller.

1. Un computer sceglie **Gioca online** › **Crea una stanza** e riceve un codice di quattro lettere e un
   link d'invito, da copiare con **Copia link**.
2. Gli altri scrivono il codice nella stessa schermata e premono **Entra**, oppure aprono il link. Il
   codice si scrive con la tastiera: chi ha solo un controller apre il link.
3. Nella stanza ognuno si siede con i propri dispositivi e sceglie i suoi comandi, come in sala
   d'attesa. Chi ha creato la stanza sceglie avversari del computer, arena, round e durata, e dà il via.

Per parlarsi c'è il microfono, spento all'ingresso nella stanza: si accende e si spegne con `V` o con
il pulsante **Microfono** della stanza e, in partita, dal menu di pausa. La prima volta il browser chiede
il permesso; la voce parte solo mentre si parla, e sui posti e sulle schede della partita si vede chi
sta parlando. Meglio con le cuffie: senza, la voce degli altri esce dalle casse e il gioco vuole una
voce più forte per trasmettere. Il volume delle voci è nelle impostazioni.

Durante la partita la pausa non ferma gli altri: finché il menu è aperto il proprio automa resta fermo.
Se un computer esce, dal round dopo i suoi automi li guida il computer. A fine partita chi ha creato la
stanza sceglie fra Rivincita e Stanza. I comandi arrivano con il ritardo della connessione con il
server: meglio un cavo, o un Wi-Fi vicino.

Le partite online passano da un piccolo server, il relay, che in `pnpm dev:brm-game` e
`pnpm preview:brm-game` è già attivo sulla porta del gioco. Per giocare da più computer della stessa
rete avvia il gioco con `pnpm --filter brm-game dev --host` e apri da tutti l'indirizzo di rete che
Vite stampa (per esempio `http://192.168.1.10:3040/`); su un indirizzo senza HTTPS il browser non lascia
copiare il link, quindi detta il codice, e non dà il microfono: da lì si sentono gli altri ma non si
parla. Per pubblicare il gioco online serve un host che esegua Node:
`pnpm serve:brm-game` costruisce il gioco e lo serve insieme al relay (porta 3040, o quella di `PORT`).
In produzione il gioco sta su Vercel e il relay da solo su Render: `Dockerfile` ne costruisce
l'immagine, `render.yaml` alla root del monorepo la pubblica, e il gioco lo trova con `VITE_NET_URL`.
Variabili, parametri e passaggi sono nel `TSD.md` alla root del monorepo (§11, §12.12 e §18).

## Editor di mappe

Dal menu, **Editor di mappe** › **Nuova mappa** apre una mappa da disegnare: si sceglie uno strumento
(cassa a caso, cassa fissa, pavimento libero, muro, partenze, potenziamenti, gomma) e lo si passa sulle
caselle con il tasto azione o con il mouse. Nel foglio accanto si scelgono nome, larghezza e altezza
(da 9 × 9 a 21 × 17 caselle), tema, quante casse mettere sulle caselle a caso, e se partenze e
potenziamenti li piazzi tu o li sceglie la CPU a ogni round. Lo **Specchio** ripete ogni tratto sulle
quattro parti della mappa.

L'editor dice cosa impedisce di giocare una mappa (zone chiuse fra i muri, una partenza senza via di
fuga) e fa lampeggiare le caselle in questione. **Salva** la conserva nel browser, fino a 20 mappe;
**Gioca** porta in sala d'attesa, dove la mappa si trova nella riga Arena dopo le arene del gioco. Online
chi ha creato la stanza può sceglierla allo stesso modo: gli altri computer la ricevono con le opzioni.

## Avventura

Dal menu, **Avventura** apre la sala d'attesa dell'Avventura (la riga **Modalità** passa da Battaglia ad
Avventura e viceversa, anche nella stanza online). Da 1 a 4 giocatori, senza CPU, giocano dalla stessa
parte attraverso dieci mondi da tre mappe: il Cimitero degli zombie, la Villa Stregata dei fantasmi,
Napoli a Capodanno di Pulcinella, il Regno Incantato degli slime, la Montagna Innevata dei pupazzi di
neve, la Miniera delle talpe, il Deserto dei Faraoni delle mummie, il Pianeta Alieno degli alieni, il Castello del Vampiro e il
Laboratorio dei robot, ognuno con le sue trappole e la sua musica.

- In ogni mappa un **generatore di nemici** manda un nemico ogni 5 secondi, finché in campo ce ne sono
  meno di 10. Si distrugge colpendolo con gli scoppi, più volte.
- La mappa è vinta quando il generatore è distrutto e non resta nessun nemico; poi si passa alla mappa
  dopo e, finito un mondo, al mondo dopo.
- Le trappole avvisano prima di colpire: mani dalla tomba, lampadari pericolanti, razzi di Capodanno,
  draghi di pietra, valanghe, carrelli sui binari, sabbie mobili, raggi traenti, lance delle armature, barriere laser.
- Gli scoppi colpiscono anche i compagni. Chi va KO lascia una **chiave** del suo colore: se un compagno
  la raccoglie torna in vita, una volta per mappa. Gli scoppi distruggono anche le chiavi. Se cadono
  tutti, la mappa ricomincia.
- Superato un mondo, si sblocca il successivo, e si può ripartire da lì.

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

- `src/sim` — simulazione deterministica a 60 passi al secondo (regole, arene e mappe personalizzate, avversari).
- `src/render` — scena 3D (three.js).
- `src/input` — tastiere e controller.
- `src/audio` — effetti e musiche sintetizzati.
- `src/app` — schermate, sala d'attesa, stanza online, editor di mappe, partita, HUD.
- `src/net` — gioco online: protocollo, connessione con il relay e codifica delle voci.
- `src/voice` — voci del gioco online: microfono e ascolto con Web Audio.
- `server/` — relay delle partite online e server Node della build.
- `scripts/shot.mjs` e `dev/` — prove automatiche nel browser e ambienti di prova dei singoli moduli.
