# PRD — `brm-web`

> **Documentazione di progetto** — [BRD](../../BRD.md) (perché) · [MRD](../../MRD.md) (per chi) · [PRD](../../PRD.md) (cosa) · [SDD](../../SDD.md) (come) · [TSD](../../TSD.md) (con quali specifiche) · [PRD di `brm-game`](../brm-game/PRD.md) e **PRD di `brm-web`** (dettaglio delle app). Le regole su quando aggiornare ciascun file sono in [`AGENTS.md`](../../AGENTS.md).

| Campo                | Valore                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| Progetto             | `progetto-brm` — monorepo con le app `brm-game` («Miccia Corta») e `brm-web` (la landing page) |
| Oggetto              | Design system, sezioni, movimento, contenuti, screenshot e configurazione dell'app `brm-web`   |
| Ultimo aggiornamento | 2026-12-16                                                                                     |
| Stato                | Prima stesura, scritta insieme all'app                                                         |

I percorsi sono relativi a `apps/brm-web/`. I requisiti della landing page sono nel [PRD](../../PRD.md); qui non si ripetono.

## 1. Che cos'è

`brm-web` è la landing page di «Miccia Corta»: una sola pagina statica, in italiano, che presenta il gioco, lo fa provare e porta a giocarlo nel browser. Non è un'altra versione del gioco: non usa three.js né Web Audio e non condivide codice con `brm-game`. È scritta in TypeScript senza framework, con Vite; il contenuto sta tutto in `index.html` e gli script aggiungono solo animazioni e interazioni, così la pagina si legge anche senza JavaScript.

Le parti della pagina, dall'alto: apertura con il logo e il palco del gioco, «Come si gioca» con il campo di prova, «Chi gioca?», «Gioca online» con una stanza d'esempio, «Le arene», «I nemici», l'invito finale «Accendi la miccia» e il piè di pagina (§4).

## 2. Come si usa

I comandi si lanciano dalla root del monorepo.

| Comando                         | Cosa fa                                                                      |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `pnpm dev:brm-web`              | Pagina in sviluppo su `http://localhost:3041`                                |
| `pnpm build:brm-web`            | Versione statica in `apps/brm-web/dist/`                                     |
| `pnpm preview:brm-web`          | Build, poi `dist/` servita su `http://localhost:3041`                        |
| `pnpm --filter brm-web screens` | Rigenera gli screenshot del gioco in `src/assets/screens/` (§6)              |
| `pnpm --filter brm-web test`    | Test del campo di prova (`tests/board-sim.test.ts`, Vitest in ambiente Node) |

I pulsanti «Gioca nel browser» aprono l'indirizzo in `VITE_GAME_URL`: nel dev server il gioco in locale, `http://localhost:3040/`; nella build di produzione il gioco pubblicato, `https://brm-game.vercel.app/`, scritto in `.env.production` (§9).

## 3. Design system

La pagina è la stessa festa di paese del gioco: notte blu, fogli color carta con bordo d'inchiostro, pulsanti con ombra a gradino, brace e scintilla per ciò che è attivo, ghirlande di gagliardetti. Colori, font, curva elastica e ghirlanda sono quelli di `apps/brm-game/src/app/styles/base.css`, copiati in `src/styles/tokens.css`; scala tipografica, spaziature e larghezze sono della pagina. Valori dei token, classi e animazioni CSS sono nel [TSD](../../TSD.md) §13.4.

### 3.1 Palette

Gli stessi valori e ruoli del gioco ([PRD di `brm-game`](../brm-game/PRD.md) §3.1), compresi i colori dei quattro posti. La pagina aggiunge due trasparenze del crema per il fondo notte: `--cream-dim` (testo secondario, circa 10:1) e `--cream-faint` (bordi e divisori). Sui fogli l'anello di focus diventa `--ember-ink`, perché il brace chiaro non si distinguerebbe dalla carta.

### 3.2 Tipografia

Due famiglie, come nel gioco: Titan One (400) per logo e titoli, Fredoka per il resto (500 testo, 600 pulsanti e nomi, 700 valori e sigle). Il corpo è di 18 px con interlinea 1,55; i gradini salgono di circa un quarto: 14, 16, 18, 21, 24 e 30 px, poi i titoli di sezione (da 36 a 60 px) e il logo (da 64 a 150 px), che scalano con la larghezza della finestra. Le righe di testo restano sotto le 80 battute (`max-width` in `em`).

### 3.3 Principi visivi

- **Un solo elemento memorabile.** L'apertura: il logo del gioco con una miccia lunga che brucia fino a diventare quella corta del logo, e i fuochi della sagra sopra il palco vero del gioco. Tutto il resto è quieto.
- **Il gioco vero, non illustrazioni.** Il palco dell'apertura, le arene e i nemici sono screenshot del renderer del gioco (§6); icone dei potenziamenti, icona «In rete», ritratti degli automi, casse e mini mappe sono gli SVG del gioco (§5); sala d'attesa e stanza d'esempio ripetono posti, etichette e testi delle schermate del gioco.
- **Fogli per ciò che si usa.** Il campo di prova e le regole stanno su un foglio color carta; il resto della pagina sta sulla notte. La stanza d'esempio, che si guarda soltanto, ha solo un contorno sottile, come la tastiera disegnata.
- **Il colore del posto identifica l'automa**, come nel gioco: posti della sala d'attesa e della stanza d'esempio, automi del campo di prova, nastro del vincitore, fuochi d'artificio.
- **Niente decorazioni senza funzione.** I numeri compaiono solo dove c'è una sequenza (le quattro regole, i tre passi per giocare online); i tasti sono disegnati come tasti; i bordi tratteggiati segnano ciò che manca o cambia (il posto libero, il riquadro «Finale», ciò che un nemico lascia sul pavimento).

### 3.4 Movimento

| Momento               | Cosa succede                                                                                                                                                                                                                                                                                                          | Dove                                          |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Apertura della pagina | Dopo 0,45 s una scintilla percorre la miccia lunga del logo, perdendo faville, in 1,1–2,1 s secondo la larghezza della finestra; arrivata al logo parte una salva di 5 razzi (3 sotto i 640 px) nei colori dei posti, con un lampo caldo sul palco e un sobbalzo del logo                                             | `src/hero/hero.ts`, `src/fx/particles.ts`     |
| Campo di prova        | Risponde a ogni gesto: automi che camminano dondolando, miccia che si accorcia e trema negli ultimi 0,8 s, scoppio lungo righe e colonne, casse in fiamme, schegge, scossone, potenziamenti che spuntano e si raccolgono, anello dello scudo, automi KO, nastro del vincitore, rifiuto di un mortaretto non possibile | `src/board/view.ts`, `src/styles/play.css`    |
| Regole                | La regola appena messa in scena dal campo si illumina per 1,6 s                                                                                                                                                                                                                                                       | `src/main.ts`, `src/styles/play.css`          |
| Arene                 | Lo screenshot dell'arena scelta entra in dissolvenza                                                                                                                                                                                                                                                                  | `src/arenas/tabs.ts`, `src/styles/arenas.css` |
| Tastiera              | Puntando uno schema, gli altri tre si attenuano                                                                                                                                                                                                                                                                       | `src/players/keyboard.ts`                     |
| Barra in alto         | Scende quando il pulsante dell'apertura esce dallo schermo                                                                                                                                                                                                                                                            | `src/ui/bar.ts`, `src/styles/hero.css`        |

L'apertura parte solo se la pagina si apre con l'apertura in vista; non si ripete. Con la preferenza per meno movimento la miccia resta corta, non ci sono fuochi, faville né scossoni, le animazioni CSS saltano alla fine e le transizioni sono istantanee; le fiamme del campo restano visibili, ferme, per tutto il tempo in cui bruciano.

## 4. Sezioni e layout

Il contenuto è largo al massimo 72rem (1152 px) con margini laterali che crescono con la finestra. Le sezioni sono separate da spazio, non da linee.

| Sezione           | Disposizione                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Stili e script                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Barra             | Fissa in alto, compare dopo l'apertura: nome del gioco (da 25rem in su), collegamenti alle sezioni (da 57rem in su) e pulsante «Gioca nel browser»                                                                                                                                                                                                                                                                                                                                                                                                                         | `hero.css`, `src/ui/bar.ts`                                    |
| Apertura          | Ghirlanda, logo grande ruotato con la miccia, motto, testo, pulsante «Gioca nel browser» e collegamento «Come si gioca»; su schermi touch una nota spiega che il gioco vuole tastiera o controller. Sotto, il palco del gioco che sfuma nella notte (quadrato sotto i 40rem)                                                                                                                                                                                                                                                                                               | `hero.css`, `src/hero/hero.ts`                                 |
| Come si gioca     | Titolo e introduzione; un foglio con il campo di prova a sinistra e le regole con il riquadro «Finale» a destra (uno sopra l'altro sotto i 62rem); sotto, la legenda dei sei potenziamenti                                                                                                                                                                                                                                                                                                                                                                                 | `play.css`, `src/board/`                                       |
| Chi gioca?        | Quattro posti d'esempio della sala d'attesa (due giocatori, un automa del computer, un posto libero); la tastiera disegnata (da 48rem in su; sotto restano gli schemi scritti) con i quattro schemi di tasti e la nota sui tasti premuti insieme; tre blocchi su controller, automi del paese e pausa                                                                                                                                                                                                                                                                      | `players.css`, `src/players/keyboard.ts`, `src/ui/decorate.ts` |
| Gioca online      | Titolo e introduzione; una stanza d'esempio come quella del gioco, con un contorno sottile: «Stanza» e il codice su un'etichetta color scintilla, il link d'invito, il numero di computer e chi sceglie le opzioni, quattro posti due per due (Rosso con la tastiera, Blu e Giallo «In rete» con il ping, Verde automa del paese), uno sotto l'altro quando la stanza è stretta; i tre passi numerati (crea una stanza, invita gli amici, dai il via) e la nota sul controller. Da 62rem stanza e passi sono affiancati, sotto uno sopra l'altro e larghi al massimo 42rem | `online.css`, `src/ui/decorate.ts`                             |
| Le arene          | Schede con mini mappa e nome a sinistra (striscia scorrevole sotto i 62rem), a destra lo screenshot dell'arena con nome, dimensioni e una frase. Un collegamento a apre la sua scheda. Senza JavaScript, e sulla carta, le sei arene sono una sotto l'altra                                                                                                                                                                                                                                                                                                                | `arenas.css`, `src/arenas/`                                    |
| I nemici          | Titolo e introduzione, che dice che i nemici si mettono con l'Editor di mappe del gioco; i cinque nemici in una griglia di schede (tre per riga a tutta larghezza, una per riga sui telefoni): screenshot 4:3 con la cornice delle arene, nome in Titan One nel colore del nemico, la frase del gioco, due righe su cosa fa e, in un riquadro tratteggiato nel suo colore, cosa lascia quando uno scoppio lo elimina. Sotto, una nota: lo Scudo di latta assorbe i loro attacchi, eliminarli non dà punti                                                                  | `enemies.css`                                                  |
| Accendi la miccia | Ghirlanda, titolo, pulsante «Gioca nel browser» e tre righe sui requisiti: browser con WebGL 2, nessun dato personale (online passano solo i dati della partita), niente gioco su telefoni e tablet                                                                                                                                                                                                                                                                                                                                                                        | `closing.css`                                                  |
| Piè di pagina     | La frase sull'originalità del gioco                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `closing.css`                                                  |

**Campo di prova.** Un'arena 11 × 11 con muri sul bordo e pilastri a scacchiera e quattro automi negli angoli: il visitatore guida Rosso (in alto a sinistra, con l'etichetta «Tu» e gli occhi tondi), il computer Blu, Giallo e Verde (occhi a visiera), che camminano, piazzano mortaretti accanto a casse e avversari solo quando hanno una via di fuga, scappano dagli scoppi e raccolgono potenziamenti. Rosso si muove con WASD o le frecce dopo un clic sul campo (o con Tab), e Spazio o Invio piazzano un mortaretto sotto i piedi; i tasti non fanno scorrere la pagina. Sugli schermi touch, sotto il campo, compaiono quattro frecce da tenere premute e un pulsante tondo per il mortaretto; i clic sulle caselle non piazzano niente. Valgono le regole del gioco a inizio round: un mortaretto alla volta, miccia di 2,4 s, scoppio a due caselle, reazioni a catena, casse che bruciano e lasciano potenziamenti, potenziamenti raccolti passandoci sopra (il Calcione non fa nulla), automi colpiti fuori. Casse e potenziamenti nascosti nascono come nel gioco: stessa pianta, stessa densità e stesso seme danno le stesse casse. Il round parte alla prima mossa di Rosso e si ferma mentre il campo è fuori dallo schermo; finisce quando resta in piedi al massimo un automa, o appena Rosso è fuori, con «Round a …!», «Rosso è fuori!» o «Pareggio!», e dopo 3,2 s il campo ricomincia con casse diverse e aspetta la mossa successiva; «Ricomincia», che compare dopo la prima mossa, lo rimette subito a posto, anche lui con le casse in altre posizioni. Sotto il campo una riga di stato racconta cosa è successo e viene letta dai lettori di schermo; sui telefoni «Ricomincia» va sotto la riga, che tiene spazio per qualche riga di testo. Sotto i 22,5rem i margini si stringono, così ogni casella resta larga almeno 24 px.

## 5. Contenuti copiati dal gioco

La pagina disegna e simula pezzi del gioco senza importarne il codice: le due app non condividono moduli. Questi dati sono copie e vanno aggiornati a mano quando il gioco li cambia. Un solo test lo verifica, e solo in parte: per Orto Stretto e un seme, casse e potenziamenti del campo devono essere quelli del gioco (`tests/board-sim.test.ts`).

| Dato                                                                                              | Fonte in `apps/brm-game/src`                                                                             | Copia in `apps/brm-web`                                   |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Regole numeriche (miccia, fiamme, catena, gittata, fine round, velocità, mortaretti, scudo)       | `config.ts` (`SIM`)                                                                                      | `src/content/game.ts` (`RULES`)                           |
| Quota di casse con un potenziamento e pesi dei tipi                                               | `config.ts` (`LOOT`)                                                                                     | `src/content/game.ts` (`LOOT`)                            |
| Nomi, effetti e colori dei potenziamenti                                                          | `app/strings.ts` (`T.pickups`), `app/ui/icons.ts`                                                        | `src/content/game.ts`, `index.html`                       |
| Colori dei posti                                                                                  | `contracts.ts` (`SLOT_LOOKS`)                                                                            | `src/content/game.ts` (`SEATS`)                           |
| Id, tema, dimensioni e piante delle arene                                                         | `sim/arenas.ts` (`ARENAS`)                                                                               | `src/content/game.ts` (`ARENAS`)                          |
| Icone dei potenziamenti e icona «In rete» (`online`), ritratti degli automi                       | `app/ui/icons.ts`                                                                                        | `src/ui/art.ts`                                           |
| Mini mappe e loro colori per tema                                                                 | `app/ui/miniMap.ts`                                                                                      | `src/arenas/miniMap.ts`                                   |
| Nomi, frasi e colori dei nemici; cosa fanno e cosa lasciano, riassunto nelle schede               | `app/strings.ts` (`T.enemies`), `app/ui/icons.ts` (`ENEMY_COLORS`), `config.ts` (`ENEMY`), `sim/game.ts` | `index.html`, `src/styles/enemies.css`                    |
| Logo con miccia e scintilla, ghirlanda, token di colore e font                                    | `app/ui/widgets.ts`, `app/styles/base.css`                                                               | `index.html`, `src/styles/tokens.css`, `src/hero/hero.ts` |
| Aspetto della stanza: etichetta del codice, «In rete» color brace                                 | `app/styles/screens.css` (`.mc-room__code`, `.mc-seat.is-remote`)                                        | `src/styles/online.css`                                   |
| Regole del campo di prova (movimento, scoppio, casse, catena, potenziamenti, KO, fine round)      | `sim/game.ts`                                                                                            | `src/board/sim.ts`                                        |
| Testi: regole, «Finale», comandi, etichette dei dispositivi, sala d'attesa, gioco online e stanza | `app/strings.ts`, `input/labels.ts`, `README.md`                                                         | `index.html`, `src/board/view.ts`                         |

I nomi e le frasi delle arene sono scritti in `index.html`. Nella stanza d'esempio il codice è quello che il gioco usa come esempio quando un codice è sbagliato (KPQR, `T.online.badCode`), i ping sono inventati e il link d'invito ha la forma di quelli del gioco (`?stanza=CODICE`) con l'indirizzo del gioco (§9). Le immagini in `src/assets/screens/` sono anch'esse una copia: vanno rigenerate quando cambia la grafica del gioco (§6).

## 6. Screenshot del gioco

Tredici immagini WebP in `src/assets/screens/`, disegnate dal renderer vero del gioco (`apps/brm-game/dev/render-sandbox.html`) a qualità alta, senza scossone e senza HUD, a dimensione doppia e poi ridotte. Palco e arene sono un momento di un round giocato a caso da un seme fisso, una frazione di secondo dopo uno scoppio. I nemici sono messi in scena a mano su Piazza Grande, con le casse tolte intorno e gli automi negli angoli, fuori dall'immagine: ognuno ha accanto quello che lascia (lo zombie l'acido, lo slime la melma, la mummia le spine e una piramide, l'alieno un portale) o, il robot, un missile appena sparato, ed è ripreso da vicino con la camera del vincitore di fine partita, più stretta.

| File                     | Dimensioni  | Dove                                                                                                    |
| ------------------------ | ----------- | ------------------------------------------------------------------------------------------------------- |
| `stage-wide.webp`        | 2400 × 1000 | Palco dell'apertura, da 40rem in su                                                                     |
| `stage-square.webp`      | 1200 × 1200 | Palco dell'apertura sotto i 40rem                                                                       |
| `arena-<id>.webp` (×6)   | 1600 × 900  | Una per arena, con la camera di gioco                                                                   |
| `enemy-<tipo>.webp` (×5) | 800 × 600   | Una per nemico, nella sezione «I nemici» (tipi del gioco: `zombie`, `slime`, `mummy`, `alien`, `robot`) |

Lo script è `scripts/screens.mjs`; usa lo strumento di screenshot di `brm-game` (`apps/brm-game/scripts/shot.mjs`), che avvia da solo un server Vite su una porta libera e il Chrome (o Edge) installato. Con `pnpm --filter brm-web screens` si rigenerano tutte, in circa un minuto; per rifarne solo alcune si aggiunge `&only=` con i nomi all'indirizzo, come spiega l'intestazione dello script. Una copia PNG di ogni immagine finisce in `apps/brm-game/.shots/landing/`, esclusa da git. Stessi semi e stesse scene, stesse immagini; i testi alternativi in `index.html` descrivono la scena e vanno riletti se cambiano semi, momenti o scene.

## 7. Testi e lingua

- **Lingua.** Tutto in italiano (`lang="it"`). Le parole straniere sono quelle del gioco: «Round», «KO», «CPU», «Controller», le sigle «G1»–«G4», i nomi dei tasti.
- **Dove stanno.** I testi della pagina sono in `index.html`; i messaggi del campo di prova in `src/board/view.ts`; le etichette dei tasti disegnati in `src/players/keyboard.ts`.
- **Lessico.** Quello del gioco: mortaretto, miccia, scoppio, casse, potenziamenti, automi del paese, sala d'attesa, round e partita; per il gioco online stanza, codice, link d'invito e «In rete», e chi ha creato la stanza, mai «host». Nomi di arene, potenziamenti, posti, dispositivi e voci dei menu («Gioca online», «Crea una stanza») sono scritti come nel gioco (§5).
- **Tono.** Frasi brevi, seconda persona singolare, verbi semplici; i pulsanti dicono cosa succede («Gioca nel browser», «Ricomincia»). I limiti si dicono chiari: serve un computer con tastiera o controller, su telefoni e tablet non si gioca, online si gioca solo con chi ha il codice.

## 8. Accessibilità

- **Struttura.** Collegamento «Vai al contenuto», intestazione con il titolo del gioco come `h1` (il logo disegnato è nascosto ai lettori di schermo), `main` con una sezione per titolo, gerarchia dei titoli senza salti.
- **Campo di prova.** È un solo elemento raggiungibile con Tab, con ruolo `application` perché i lettori di schermo lascino passare frecce, WASD, Spazio e Invio; titolo e istruzioni lo etichettano e lo descrivono, e caselle e automi disegnati sono nascosti ai lettori di schermo. La riga di stato sotto il campo è una regione `status` e racconta mortaretti, potenziamenti raccolti, KO e risultato; la posizione degli automi però si vede soltanto, quindi senza vista il campo si segue a fatica. I pulsanti del pad touch hanno un nome («Su», «Piazza un mortaretto»…) e funzionano anche da tastiera, una casella per pressione. Le animazioni del campo non portano informazioni che il testo non dica, tranne il movimento degli automi; con meno movimento gli automi non dondolano.
- **Esempi.** La sala d'attesa d'esempio è un elenco con il nome «Esempio di sala d'attesa»; la stanza d'esempio un gruppo con il nome «Esempio di stanza», con dentro l'elenco «Posti della stanza». Ritratti e icone ripetono il testo e sono nascosti ai lettori di schermo.
- **Arene.** Schede ARIA con attivazione automatica: frecce, Home e Fine per scegliere l'arena; l'orientamento dichiarato segue la disposizione (verticale da 62rem in su).
- **Nemici.** Un elenco di schede; nel codice nome (`h3`) e frase del gioco vengono prima dello screenshot, che solo a schermo sta in cima. Il colore del nemico è un richiamo: il testo dice tutto.
- **Focus.** Anello sempre visibile: scintilla sulla notte, brace scuro sui fogli; sui pulsanti pulsa. Sul campo l'anello del focus vince su quello del puntatore.
- **Colori forzati.** Con il contrasto elevato di Windows il campo tiene i suoi colori, così muri, fiamme e focus restano visibili; la scheda dell'arena scelta prende il colore di evidenziazione del sistema.
- **Testi.** I simboli dei tasti PlayStation si leggono «croce» e «quadrato»; quando si punta uno schema di tasti, gli altri schemi scritti si attenuano senza scendere sotto il contrasto 4,5:1.
- **Movimento.** Rispetta `prefers-reduced-motion` (§3.4).
- **Senza JavaScript.** Il testo è tutto leggibile; i posti della sala d'attesa e della stanza d'esempio tengono i loro colori, senza ritratti né icone, il campo di prova dice che serve JavaScript e le arene sono elencate una sotto l'altra.
- **Stampa.** Niente barra, effetti, schede e riga di stato: si stampano i testi, il campo com'è e tutte le arene.

## 9. Note di configurazione dell'app

I valori completi sono nel [TSD](../../TSD.md) §13.7 (Vite e Vitest) e §8.2 (`tsconfig.json`).

- **Vite.** `base: './'`, così la build funziona anche da una sottocartella; target `es2022`. Un piccolo plugin in `vite.config.ts` sostituisce `%GAME_URL%` in `index.html` (pulsanti «Gioca nel browser» e link d'invito della stanza d'esempio) con `VITE_GAME_URL` (default `http://localhost:3040/`; nella build `https://brm-game.vercel.app/`, da `.env.production`, versionato).
- **Porta.** `dev` e `preview` usano la porta 3041 con `--strictPort`: se è occupata il comando fallisce invece di cambiare porta (`package.json`). La 3040 resta al gioco.
- **TypeScript.** `tsconfig.json` estende `@repo/typescript-config/vite.json` e include `src`, `tests` e `vite.config.ts`.
- **ESLint.** Usa il preset `@repo/eslint-config/vite`; ignora `dist/`, `.shots/` e `coverage/`.
- **Vitest.** Test in `tests/**/*.test.ts`, ambiente `node`: si prova solo la simulazione del campo, che non tocca il DOM.
- **Font.** `@fontsource/fredoka` (500, 600, 700) e `@fontsource/titan-one` (400), dichiarati nel catalog di pnpm insieme al gioco e importati in `src/main.ts`.

## 10. Decisioni

Le decisioni prese il 2026-12-14 sull'app (TypeScript senza framework, porta, contenuti copiati, screenshot veri, campo di prova simulato) sono nel [SDD](../../SDD.md) §7.1; quelle di prodotto nel [PRD](../../PRD.md) §13.

## 11. Limiti noti

| Limite               | Effetto                                                                                                                     | Cosa fare                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Contenuti copiati    | Se il gioco cambia regole, potenziamenti, nemici, colori, arene o testi, la pagina resta indietro finché non la si aggiorna | Controllare l'elenco del §5 a ogni modifica di quei file del gioco |
| Screenshot           | Le immagini non seguono da sole la grafica del gioco                                                                        | Rigenerarle (§6) quando cambiano scena, temi o automi              |
| Indirizzo del gioco  | È scritto nell'HTML al momento della build: se il gioco cambia indirizzo, i pulsanti restano su quello vecchio              | Aggiornare `.env.production` e ripubblicare                        |
| Anteprima nei social | Mancano `og:image` e `og:url`: non c'è ancora un dominio                                                                    | Aggiungerli quando la pagina avrà un indirizzo pubblico            |
| Schermi touch        | Il campo di prova funziona col dito, il gioco no ([PRD](../../PRD.md) §7)                                                   | —                                                                  |
