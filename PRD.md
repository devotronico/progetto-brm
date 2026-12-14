# PRD — Product Requirements Document

> **Documentazione di progetto** — [BRD](./BRD.md) (perché) · [MRD](./MRD.md) (per chi) · **PRD** (cosa) · [SDD](./SDD.md) (come) · [TSD](./TSD.md) (con quali specifiche) · [PRD di `brm-game`](./apps/brm-game/PRD.md) (dettaglio dell'app). Le regole su quando aggiornare ciascun file sono in [`AGENTS.md`](./AGENTS.md).

| Campo                | Valore                                                                      |
| -------------------- | --------------------------------------------------------------------------- |
| Progetto             | `progetto-brm` — monorepo con l'app `brm-game` («Miccia Corta»)             |
| Oggetto              | Cosa deve fare il prodotto, e a quali condizioni                            |
| Ultimo aggiornamento | 2026-12-14                                                                  |
| Stato                | Prima stesura, ricavata dal repository; nessuna decisione di prodotto (§13) |

## 1. Scopo e perimetro

Questo file descrive il prodotto nel suo insieme: funzioni, contenuti, requisiti di qualità, lavoro ancora da fare.

Il [PRD dell'app](./apps/brm-game/PRD.md) resta la fonte di dettaglio per design system, schermate, comandi, audio, testi e note di configurazione di `brm-game`: qui quei temi sono richiamati, non ripetuti. I valori numerici delle regole (durate, velocità, limiti, probabilità) sono nel [TSD](./TSD.md) §12.6; qui le regole sono descritte a parole. Quando la documentazione e il codice non coincidono vale il codice; gli scostamenti noti sono al [§9](#9-scostamenti-tra-documentazione-e-codice).

## 2. Il prodotto in breve

| Voce            | Valore                                                                                                                                                                             |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Che cos'è**   | «Miccia Corta», gioco d'arena in 3D originale: alla sagra dei botti, automi di latta a molla si sfidano a colpi di mortaretti; vince l'ultimo in piedi (`apps/brm-game/README.md`) |
| **Per chi**     | Da 2 a 4 persone davanti allo stesso schermo (segmenti nel [MRD](./MRD.md) §3)                                                                                                     |
| **Giocatori**   | Da 2 a 4 per partita, di cui almeno uno umano; i posti liberi si possono dare ad avversari controllati dal computer (RF-07)                                                        |
| **Dispositivi** | Fino a quattro schemi di tastiera sulla stessa tastiera e fino a quattro controller, anche mescolati (RF-17)                                                                       |
| **Dove gira**   | Nel browser, solo lato client: nessun server di gioco, nessun account, nessun file audio o modello esterno ([SDD](./SDD.md) §2)                                                    |
| **Versione**    | `brm-game` 0.1.0 (`apps/brm-game/package.json`)                                                                                                                                    |
| **Indirizzo**   | Nessuno: il gioco non è pubblicato ([TSD](./TSD.md) §17)                                                                                                                           |
| **Lingua**      | Italiano                                                                                                                                                                           |
| **Aspetto**     | Festa di paese di sera, colori caldi su fondo notte ([PRD dell'app](./apps/brm-game/PRD.md) §3)                                                                                    |

## 3. Casi d'uso

| ID   | Come…                                              | voglio…                                                                           | per…                                               | Requisiti                  |
| ---- | -------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------- | -------------------------- |
| CU-1 | gruppo di amici davanti a un computer              | entrare in partita in pochi passi, ognuno con la sua tastiera o il suo controller | giocare insieme senza installare nulla             | RF-01, RF-02, RF-06, RF-17 |
| CU-2 | giocatore da solo o in due                         | occupare i posti liberi con avversari del computer di difficoltà scelta           | avere comunque una partita piena                   | RF-06, RF-07               |
| CU-3 | gruppo che prepara la partita                      | scegliere arena, round da vincere e durata del round                              | adattare la partita al tempo e al gruppo           | RF-08                      |
| CU-4 | nuovo giocatore                                    | leggere regole, comandi e potenziamenti                                           | capire il gioco prima di cominciare                | RF-03                      |
| CU-5 | giocatore in un round                              | vedere punteggio, dotazione e tempo, e capire quando l'arena comincia a crollare  | decidere come muoversi                             | RF-10, RF-11, RF-12, RF-13 |
| CU-6 | giocatore                                          | mettere in pausa, cambiare le impostazioni o abbandonare la partita               | gestire un'interruzione senza perdere il filo      | RF-15, RF-16, RF-04        |
| CU-7 | giocatore                                          | regolare volumi, qualità grafica, scuotimento e schermo intero, e ritrovarli      | adattare il gioco al proprio computer e a sé       | RF-04, RF-05               |
| CU-8 | persona con un browser senza WebGL 2 o senza audio | ricevere un messaggio chiaro, o giocare in silenzio                               | sapere cosa fare invece di vedere una pagina vuota | RF-18, RF-19               |
| CU-9 | titolare o agente AI                               | guidare il gioco in automatico nel browser                                        | verificare le modifiche sulla pagina reale         | RF-20                      |

## 4. Requisiti funzionali

I percorsi sono relativi a `apps/brm-game/src/`. I valori numerici citati a parole (durate, limiti, velocità) sono nel [TSD](./TSD.md) §12.6; la disposizione delle schermate è nel [PRD dell'app](./apps/brm-game/PRD.md) §4. I codici `PN-…` rimandano ai problemi noti del [TSD](./TSD.md) §18.

| ID    | Requisito                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Stato                                   | Codice                                                                                   |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------- |
| RF-01 | **Titolo e demo.** All'avvio compare la schermata del titolo con logo, motto e invito a premere un tasto. Dietro il titolo e i menu gira una demo: un round fra quattro avversari del computer nell'arena scelta, con la camera in orbita e senza effetti sonori; ricomincia da sola a fine round. Qualunque tasto o pulsante, tranne quelli che servono al browser e i comandi «indietro», porta al menu                                                                                                                                      | Attivo                                  | `app/ui/titleScreen.ts`, `app/attract.ts`, `app/app.ts`                                  |
| RF-02 | **Menu principale.** Tre voci: Gioca (sala d'attesa), Come si gioca, Impostazioni; «indietro» torna al titolo                                                                                                                                                                                                                                                                                                                                                                                                                                  | Attivo                                  | `app/ui/menuScreen.ts`, `app/app.ts`                                                     |
| RF-03 | **Come si gioca.** Regole in breve, riquadro sul «Finale», comandi per ogni dispositivo, nota sulla pausa e sui controller, legenda dei potenziamenti                                                                                                                                                                                                                                                                                                                                                                                          | Attivo                                  | `app/ui/howtoScreen.ts`                                                                  |
| RF-04 | **Impostazioni.** Volume generale, musica ed effetti a passi, qualità grafica su tre livelli, scuotimento dello schermo, schermo intero (non salvato; spento se il browser non lo supporta). Ogni modifica vale subito. Si aprono dal menu o dalla pausa e tornano da dove si è partiti; se il browser nega lo schermo intero compare un avviso                                                                                                                                                                                                | Attivo                                  | `app/ui/settingsScreen.ts`, `app/app.ts`                                                 |
| RF-05 | **Persistenza delle impostazioni.** Le impostazioni si salvano nel browser e si ritrovano alla visita successiva. Dati illeggibili o di un'altra versione tornano ai valori predefiniti; un campo non valido torna al suo predefinito; senza memoria locale il gioco funziona senza salvare                                                                                                                                                                                                                                                    | Attivo                                  | `app/settings.ts`, `app/index.ts`                                                        |
| RF-06 | **Sala d'attesa («Chi gioca?»).** Quattro posti. Un dispositivo libero entra premendo il suo tasto azione e prende il primo posto libero; un controller seduto con «indietro» libera il suo posto, altrimenti «indietro» torna al menu. La partita parte da «INIZIA!» o con Start/P di un dispositivo seduto. Serve almeno un umano e almeno due partecipanti; altrimenti una riga di stato dice cosa manca. Un dispositivo che si scollega libera il suo posto                                                                                | Attivo                                  | `app/lobby.ts`, `app/ui/lobbyScreen.ts`                                                  |
| RF-07 | **Avversari controllati dal computer.** Da 0 a 3, sempre lasciando un posto a un umano, con una difficoltà comune: Facile, Normale, Difficile. Prevedono gli scoppi, cercano un riparo raggiungibile in tempo e piazzano un mortaretto solo se resta una via di fuga. Sono deterministici: un round con lo stesso seme si ripete uguale                                                                                                                                                                                                        | Attivo                                  | `sim/bot.ts`, `sim/bot-forecast.ts`, `sim/bot-search.ts`, `app/lobby.ts`, `app/round.ts` |
| RF-08 | **Opzioni della partita.** In sala d'attesa si scelgono arena (con nome, dimensioni, descrizione e mini mappa), round da vincere e durata del round, compreso «Senza limite». La scelta dell'arena cambia anche la demo sullo sfondo                                                                                                                                                                                                                                                                                                           | Attivo                                  | `app/lobby.ts`, `app/ui/lobbyScreen.ts`, `app/ui/miniMap.ts`, `config.ts`                |
| RF-09 | **Conto alla rovescia.** Prima di ogni round: «Round N», poi 3, 2, 1 e «VIA!». La musica di battaglia parte al via. Si può mettere in pausa                                                                                                                                                                                                                                                                                                                                                                                                    | Attivo                                  | `app/matchFlow.ts`, `app/timing.ts`                                                      |
| RF-10 | **Il round.** Ogni giocatore muove il suo automa su una griglia e piazza mortaretti che scoppiano dopo una miccia breve. Lo scoppio corre lungo righe e colonne, si ferma contro muri e casse, incendia le casse e fa esplodere a catena gli altri mortaretti. Le casse distrutte lasciano a volte un potenziamento (§5). Chi è toccato dallo scoppio è fuori, salvo lo scudo. Con il calcione si spinge un mortaretto camminandogli contro. Il KO di un avversario conta per la classifica; sul controller della vittima parte una vibrazione | Attivo                                  | `sim/game.ts`, `sim/types.ts`, `config.ts`                                               |
| RF-11 | **Scena 3D.** L'arena è un palco galleggiante decorato a festa; la camera inquadra tutta l'arena lasciando spazio all'HUD. A inizio round un'etichetta con il nome compare sopra ogni automa, poi resta un glifo. A fine round la camera si avvicina al vincitore; con un pareggio resta larga e le luci si abbassano                                                                                                                                                                                                                          | Attivo                                  | `render/`                                                                                |
| RF-12 | **HUD.** Una scheda per partecipante (colore, sigla, round vinti come stelle o numero, mortaretti, gittata, velocità, calcione, punta di ferro, scudo, KO) e al centro il tempo, che diventa urgente negli ultimi secondi                                                                                                                                                                                                                                                                                                                      | Attivo                                  | `app/ui/hud.ts`, `app/timing.ts`                                                         |
| RF-13 | **Finale e fine round.** Allo scadere del tempo compare «FINALE! L'arena crolla!» e parte la musica del finale: gli anelli dell'arena, dal bordo verso il centro, lampeggiano e poi crollano uno alla volta, facendo cadere chi ci sta sopra. Il round finisce quando resta al più un automa in piedi, dopo una breve attesa; se nessuno resta è pareggio. Se lo stallo dura oltre l'ultimo crollo il round finisce in pareggio. Con «Senza limite» non c'è crollo                                                                             | Attivo                                  | `sim/game.ts`, `app/matchFlow.ts`, `app/ui/stageOverlay.ts`                              |
| RF-14 | **Risultati del round e della partita.** Dopo un breve festeggiamento: vincitore del round o «Pareggio!», tabellone con le stelle, «Avanti» con barra di avanzamento e prosecuzione automatica. Il pareggio non dà punti. Vince la partita chi arriva per primo ai round stabiliti: «Il re della sagra», classifica per round vinti e KO, poi Rivincita (stesse impostazioni), Sala d'attesa o Menu. Una conferma troppo rapida dopo il cambio di schermata viene ignorata                                                                     | Attivo                                  | `app/ui/resultPanels.ts`, `app/match.ts`, `app/matchFlow.ts`                             |
| RF-15 | **Pausa.** Start dei controller, P o il tasto Pausa della tastiera, e da tastiera anche Esc e Backspace, mettono in pausa durante conto alla rovescia e round; B e Select dei controller no. Il menu offre Riprendi, Impostazioni, Abbandona la partita (con conferma; si torna in sala d'attesa). In pausa la scena si ferma e l'audio si attutisce. Se la pagina perde il focus il round va in pausa, e non riprende da solo                                                                                                                 | Attivo                                  | `app/ui/pauseOverlay.ts`, `app/matchFlow.ts`, `app/app.ts`                               |
| RF-16 | **Avvisi dei dispositivi e pausa allo scollegamento.** Un avviso conferma ogni controller che si collega o si scollega (non per quelli già presenti all'avvio). Se si scollega il controller di un giocatore seduto, il round va in pausa con una nota che dice chi ricollegare; il controllo si ripete a ogni inizio round                                                                                                                                                                                                                    | Attivo                                  | `app/ui/toasts.ts`, `app/app.ts`, `app/matchFlow.ts`                                     |
| RF-17 | **Tastiere e controller.** Quattro schemi di tastiera (WASD, Frecce, IJKL, Tastierino) per posizione fisica dei tasti, e fino a quattro controller con disposizione standard, Nintendo, generica o Android riconosciute automaticamente. Le scritte dei comandi seguono il dispositivo ([PRD dell'app](./apps/brm-game/PRD.md) §5; mappature nel [TSD](./TSD.md) §12.7)                                                                                                                                                                        | Attivo, con scostamenti dal README (§9) | `input/`                                                                                 |
| RF-18 | **Pannello di errore.** Senza WebGL 2, o se la grafica 3D non parte, un pannello «La festa non parte» spiega cosa controllare e offre «Ricarica». Lo stesso pannello compare per un errore che blocca il gioco a ripetizione. Se la scheda video perde il contesto compare un avviso che sparisce al ripristino                                                                                                                                                                                                                                | Attivo                                  | `app/ui/errorPanel.ts`, `app/index.ts`, `app/app.ts`, `render/renderer.ts`               |
| RF-19 | **Modalità silenziosa.** Se l'audio non si può creare, o fallisce in seguito, il gioco continua senza suono                                                                                                                                                                                                                                                                                                                                                                                                                                    | Attivo                                  | `app/silentAudio.ts`, `app/index.ts`                                                     |
| RF-20 | **Interfaccia di debug.** Con `?debug=1` nell'indirizzo il gioco espone `window.__mc` per le verifiche automatiche: schermata corrente, stato del round, punteggi, avvio diretto di una partita con seme, avanzamento veloce, registro degli errori ([TSD](./TSD.md) §12.11)                                                                                                                                                                                                                                                                   | Attivo                                  | `app/index.ts`, `contracts.ts`, `app/matchFlow.ts`                                       |

## 5. Contenuti

Tutti i contenuti sono scritti o generati nel codice: non ci sono immagini, modelli o file audio, a parte i font ([TSD](./TSD.md) §12.3). Questo è l'unico elenco dei contenuti nella documentazione: gli altri file lo richiamano. I percorsi sono relativi a `apps/brm-game/src/`.

### 5.1 Arene

Definite in `sim/arenas.ts`. L'arena predefinita è la prima; un identificativo sconosciuto ricade su di essa. Tutte sono simmetriche per una rotazione di mezzo giro, punti di partenza compresi, restano collegate dopo ogni crollo e conservano una zona sicura (verificato da `tests/sim/arenas.test.ts`).

| id                     | Nome                 | Tema     | Caselle | Densità delle casse | Descrizione in sala d'attesa                                                           |
| ---------------------- | -------------------- | -------- | ------- | ------------------- | -------------------------------------------------------------------------------------- |
| `piazza-grande`        | Piazza Grande        | piazza   | 15 × 13 | 0,76                | La piazza del paese: larga, aperta, senza scuse.                                       |
| `orto-stretto`         | Orto Stretto         | giardino | 13 × 11 | 0,72                | Un giardino minuscolo: qui non ci si nasconde a lungo.                                 |
| `molo-lungo`           | Molo Lungo           | molo     | 17 × 13 | 0,70                | Corsie lunghe sul mare: un botto ben piazzato arriva lontano.                          |
| `fontana-vecchia`      | Fontana Vecchia      | piazza   | 15 × 13 | 0,74                | Tutte le strade portano alla fontana. Anche le fiammate.                               |
| `tetti-e-comignoli`    | Tetti e Comignoli    | tetti    | 15 × 11 | 0,70                | Vicoli stretti tra i comignoli: occhio ai vicoli ciechi.                               |
| `parco-delle-lucciole` | Parco delle Lucciole | giardino | 17 × 13 | 0,68                | Due giri di viali attorno al gazebo: chi corre in tondo prima o poi incontra qualcuno. |

### 5.2 Temi

Ogni arena usa uno dei quattro temi in `render/world/themes/`. Come un tema cambia cielo, luci, palco e dintorni è nel [PRD dell'app](./apps/brm-game/PRD.md) §3.4.

| Tema       | Palco                                                                          | Sotto il palco | Dintorni                                       |
| ---------- | ------------------------------------------------------------------------------ | -------------- | ---------------------------------------------- |
| `piazza`   | Ciottoli caldi, balaustre e pilastri in ardesia, casse di fuochi in legno      | Villaggio      | Rastrelliere di mortai, dissuasori, vasi bassi |
| `giardino` | Prato rasato, siepi potate, fioriere in pietra con topiaria, cassette di fiori | Villaggio      | Urne, bordura fiorita, panchina                |
| `molo`     | Pontile in legno sul mare della sera, pietre di banchina, bitte, barili        | Mare           | Pali nell'acqua, bitte, salvagente, corda      |
| `tetti`    | Coppi in terracotta, parapetti e comignoli in mattoni, casse di cianfrusaglie  | Villaggio      | Lucernari, serbatoio e antenna, vasi           |

### 5.3 Potenziamenti

Nomi e testi da `app/strings.ts`; effetti da `sim/game.ts`. Limiti massimi e quote di uscita sono nel [TSD](./TSD.md) §12.6. Le casse con un potenziamento e il tipo di ciascuno sono distribuiti dal seme del round, non estratti cassa per cassa.

| id       | Nome              | Testo nel gioco                                       | Effetto                                                                                   |
| -------- | ----------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `bomb`   | Mortaretto in più | Un mortaretto in più da piazzare.                     | Un mortaretto in più contemporaneamente, fino a un limite                                 |
| `range`  | Polvere extra     | Lo scoppio arriva più lontano.                        | Gittata dello scoppio +1, fino a un limite                                                |
| `speed`  | Molla carica      | Ti muovi più in fretta.                               | Un livello di velocità in più, fino a un limite                                           |
| `kick`   | Calcione          | Cammina contro un mortaretto per farlo scivolare via. | Abilita la spinta dei mortaretti                                                          |
| `pierce` | Punta di ferro    | Lo scoppio attraversa le casse.                       | Gli scoppi del giocatore non si fermano alle casse                                        |
| `shield` | Scudo di latta    | Assorbe uno scoppio.                                  | Assorbe uno scoppio, poi breve invulnerabilità; non protegge dalle cadute; uno alla volta |

### 5.4 Automi e avversari

I personaggi sono automi di latta a carica, tutti con lo stesso corpo nel colore del posto (`render/actors/automaton.ts`); non hanno nomi propri. I colori sono nel [PRD dell'app](./apps/brm-game/PRD.md) §3.1.

| Posto | Colore | Copricapo             | Sigla umano | Sigla computer |
| ----- | ------ | --------------------- | ----------- | -------------- |
| 0     | Rosso  | Imbuto                | G1          | CPU            |
| 1     | Blu    | Due parabole-orecchie | G2          | CPU            |
| 2     | Giallo | Cappello con elica    | G3          | CPU            |
| 3     | Verde  | Bulloni gemelli       | G4          | CPU            |

Ogni posto ha anche un glifo (triangolo, quadrato, cerchio, croce) che distingue i giocatori senza il colore (`render/core/glyphs.ts`). In sala d'attesa il posto di un avversario del computer mostra la sigla «CPU», il nome del colore e, al posto del dispositivo, «Automa del paese» (`app/ui/lobbyScreen.ts`). Difficoltà: Facile, Normale, Difficile (`app/strings.ts`); come ragionano gli avversari è nel [SDD](./SDD.md) §4.10, i valori dei profili nel [TSD](./TSD.md) §12.6.

### 5.5 Musiche

Sintetizzate in `audio/music.ts`.

| id       | Carattere                                                | Quando suona                   |
| -------- | -------------------------------------------------------- | ------------------------------ |
| `menu`   | Sera di festa calma: arpeggi pizzicati, carillon (4/4)   | All'avvio e al ritorno ai menu |
| `battle` | Danza da banda di paese: ance, oom-pah, tamburello (6/8) | Dal «VIA!»                     |
| `finale` | Il tema di battaglia spinto: più veloce, un tono sopra   | Dall'inizio del Finale         |

Durante il conto alla rovescia e a fine round la musica tace.

### 5.6 Effetti sonori

Sintetizzati in `audio/sfx.ts`.

| Gruppo      | Effetti                                                                                                                                                                                                                                                                                            |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gioco       | Mortaretto piazzato, spinto, fermato; scoppio con coda di scintille; cassa incendiata; potenziamento comparso, raccolto (un motivo per tipo), distrutto; scudo rotto; automa fuori (caduta o molla che si scarica); inizio del Finale; avviso dell'anello (tic che accelerano); crollo dell'anello |
| Interfaccia | Spostamento, conferma, indietro, ingresso e uscita dalla sala d'attesa, pronti, conto alla rovescia, via, pausa                                                                                                                                                                                    |
| Fanfare     | Vittoria del round, pareggio, vittoria della partita                                                                                                                                                                                                                                               |

### 5.7 Testi

Tutti i testi per i giocatori sono nell'oggetto `T` di `app/strings.ts`, diviso in sezioni: nome del gioco, logo, titolo, menu, comuni, sala d'attesa, difficoltà, sigle, HUD, round, fine partita, pausa, come si gioca, dispositivi, potenziamenti, impostazioni, qualità, errore. Fanno eccezione le etichette dei dispositivi e dei comandi, costruite in `input/labels.ts`, e i messaggi sulla grafica 3D non disponibile o interrotta in `render/renderer.ts`. Lingua e tono sono nel [PRD dell'app](./apps/brm-game/PRD.md) §7.

## 6. Requisiti non funzionali

Nel codice non ci sono obiettivi numerici di qualità (frame al secondo, hardware minimo, livello di accessibilità): la colonna «Nel codice» dice cosa c'è oggi; gli obiettivi mancanti sono al §12. I percorsi sono relativi a `apps/brm-game/`.

| ID     | Area                       | Requisito                                                                                          | Nel codice                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------ | -------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RNF-01 | Prestazioni e qualità      | Il gioco resta fluido su computer diversi; il giocatore sceglie fra tre livelli di qualità grafica | Livelli Bassa, Media, Alta: densità dei pixel, ombre, bagliore e particelle (`src/render/core/quality.ts`; valori nel [TSD](./TSD.md) §12.6). Shader precompilati a inizio round, tempo visivo limitato per frame, geometrie fuse e instancing, risorse rilasciate a ogni round ([SDD](./SDD.md) §4.6). Misure di costo del frame con `dev/render-flows/perf.mjs`                                                                                                                                                               |
| RNF-02 | Browser e WebGL            | Il gioco gira in un browser con WebGL 2; senza, lo dice                                            | Contesto `webgl2` obbligatorio, pannello di errore se manca (RF-18); bagliore solo con le estensioni per i buffer in virgola mobile, altrimenti spento (`src/render/core/post.ts`). Build per `es2022` (`vite.config.ts`). Le prove automatiche usano Chrome o Edge (`scripts/shot.mjs`). Un elenco di browser supportati non c'è                                                                                                                                                                                               |
| RNF-03 | Controller                 | I controller più diffusi funzionano senza configurazione                                           | Gamepad API con disposizioni standard, Nintendo, generica e Android, modelli riconosciuti da vendor e prodotto (`src/input/gamepad.ts`, `src/input/padModels.ts`); se la Gamepad API è negata le tastiere funzionano comunque (`src/input/environment.ts`). Limiti noti nel [PRD dell'app](./apps/brm-game/PRD.md) §10                                                                                                                                                                                                          |
| RNF-04 | Simulazione deterministica | Stesso seme e stessi comandi danno lo stesso round                                                 | Simulazione a passo fisso, senza DOM, timer né `Math.random`, generatore pseudocasuale con stato nel `GameState`; avversari con seme derivato da quello del round (`src/sim/`, `src/app/round.ts`). Verificato da `tests/sim/determinism.test.ts`                                                                                                                                                                                                                                                                               |
| RNF-05 | Nessuna rete a runtime     | Il gioco non fa richieste di rete e non invia dati                                                 | In `src/` non ci sono `fetch`, `XMLHttpRequest`, WebSocket né `sendBeacon`; font inclusi nella build con `@fontsource`, texture disegnate con Canvas 2D, audio sintetizzato. L'unico dato salvato sono le impostazioni, nella memoria locale del browser (RF-05)                                                                                                                                                                                                                                                                |
| RNF-06 | Accessibilità              | Il gioco offre le opzioni di accessibilità presenti nel codice                                     | Con `prefers-reduced-motion: reduce` animazioni dell'interfaccia azzerate, scuotimento e lampi ridotti (`src/app/styles/base.css`, `src/render/renderer.ts`); scuotimento disattivabile (RF-04); glifi per distinguere i giocatori senza il colore; anello di focus visibile; contrasti dei testi annotati nei token ([PRD dell'app](./apps/brm-game/PRD.md) §3.1). Controlli di contrasto e movimento ridotto in `dev/app-flows/qa-screens.mjs` e `dev/render-flows/motion.mjs`. Nessun livello WCAG dichiarato come obiettivo |
| RNF-07 | Lingua                     | Interfaccia in italiano                                                                            | `lang="it"` in `index.html`, testi in `src/app/strings.ts` ([PRD dell'app](./apps/brm-game/PRD.md) §7)                                                                                                                                                                                                                                                                                                                                                                                                                          |
| RNF-08 | Robustezza                 | Un guasto non lascia una pagina vuota o bloccata                                                   | Pannello di errore dopo frame che falliscono di seguito, registro degli errori della pagina, audio che diventa muto al primo errore, avviso alla perdita del contesto GPU, pausa quando la pagina perde il focus (`src/app/`, [SDD](./SDD.md) §4.11)                                                                                                                                                                                                                                                                            |
| RNF-09 | Testabilità                | Le regole e i moduli si verificano in automatico                                                   | Test Vitest in `tests/` (simulazione, input, avversari, audio, logica dell'interfaccia), ambienti di prova in `dev/`, prove nel browser con `scripts/shot.mjs` e `?debug=1` (RF-20). Esiti nel [TSD](./TSD.md) §16                                                                                                                                                                                                                                                                                                              |

## 7. Fuori ambito

Non fanno parte del prodotto, e nel codice non ce n'è traccia: gioco in rete o online, account e classifiche, salvataggio delle partite, comandi touch per giocare, editor di arene, file audio, immagini o modelli esterni, versioni in altre lingue, pubblicità e pagamenti.

## 8. Backlog

Voci ricavate dai problemi noti del [TSD](./TSD.md) §18 e dalle lacune rilevate nel codice. Nel codice non ci sono commenti `TODO`, `FIXME` o `HACK` (`apps/brm-game/src/`). Priorità e date non sono state assegnate (§12).

| ID   | Voce                                                                                                                                                                      | Priorità     | Origine                        |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------ |
| B-01 | Eliminare i 4 avvisi di `pnpm lint` sulle variabili non usate nei flussi di `dev/`                                                                                        | Da assegnare | PN-01                          |
| B-02 | Togliere `auto-install-peers` da `.npmrc`, o spostarlo in `pnpm-workspace.yaml`                                                                                           | Da assegnare | PN-02                          |
| B-03 | Correggere l'esempio nell'intestazione di `scripts/shot.mjs`, che indica una cartella di flussi inesistente                                                               | Da assegnare | PN-03                          |
| B-04 | Valutare la divisione del bundle di produzione, oggi un solo file JavaScript con three.js dentro                                                                          | Da assegnare | PN-04                          |
| B-05 | Introdurre una pipeline di verifica che esegua anche i test                                                                                                               | Da assegnare | PN-05                          |
| B-06 | Correggere in `.vscode/settings.json` il percorso di TypeScript per l'editor                                                                                              | Da assegnare | PN-06                          |
| B-07 | Allineare `apps/brm-game/README.md` al codice per i punti del §9                                                                                                          | Da assegnare | §9                             |
| B-08 | Decidere se il suggerimento in gioco per i controller standard deve citare anche X / ▢, che piazza mortaretti come A / ✕                                                  | Da assegnare | §9, punto 2                    |
| B-09 | Rimuovere le stringhe inutilizzate `T.common.on` («Attivo») e `T.common.off` («Spento») in `apps/brm-game/src/app/strings.ts`                                             | Da assegnare | PN-07                          |
| B-10 | Stabilire quando eseguire il torneo degli avversari, oggi saltato in `pnpm test` e lanciato solo a mano con `VITE_BOT_TOURNAMENT=1`                                       | Da assegnare | `tests/bot/tournament.test.ts` |
| B-11 | Far formattare al commit anche i file nella cartella principale di `apps/brm-game` (`index.html`, `package.json`, Markdown), che oggi nessun pattern di lint-staged trova | Da assegnare | PN-08                          |

Il debito tecnico che non tocca il comportamento del prodotto è descritto nel [TSD](./TSD.md) §18.

## 9. Scostamenti tra documentazione e codice

Confronto fra `apps/brm-game/README.md` e il codice al 2026-12-14. I percorsi sono relativi a `apps/brm-game/`.

1. Per il tastierino il README indica `8` `4` `5` `6`; il codice accetta anche `2` per scendere (`src/input/schemes.ts`).
2. Il README dice che il controller piazza con `A` / `X`; il suggerimento in gioco per i controller standard mostra solo «A / ✕» (`src/input/labels.ts`). La mappatura coincide: è solo il suggerimento a essere più corto.
3. Per la pausa il README cita `P`, `Esc` e `Start`; il codice mette in pausa anche con `Backspace` e con il tasto Pausa (`src/input/schemes.ts`, `src/app/matchFlow.ts`).
4. Il README non dice che «Abbandona la partita» porta alla sala d'attesa e non al menu (`src/app/matchFlow.ts`).
5. «Regole in breve» nel README omette: il pareggio senza punti, il pareggio per stallo dopo l'ultimo crollo, l'opzione «Senza limite» senza crollo, la breve attesa prima della fine del round, il ritmo del crollo (l'anello che lampeggia è invece citato). Sono omissioni, non contraddizioni.
6. Il README dice che le casse «spesso» nascondono un potenziamento; nel codice ne ha uno meno della metà delle casse ([TSD](./TSD.md) §12.6), e la schermata «Come si gioca» dice «molte».

Gli scostamenti nuovi si registrano qui finché non vengono risolti.

## 10. Criteri di accettazione

Le regole in vigore, da [`AGENTS.md`](./AGENTS.md): una modifica al prodotto è completa quando

1. è stata fatta su un branch diverso da `main`, con un nome valido (per i branch creati da un agente il segmento `/ai` è obbligatorio);
2. `pnpm check-types` passa senza errori;
3. se la modifica tocca `apps/brm-game/src/` o `apps/brm-game/tests/`, anche `pnpm test` passa;
4. la documentazione impattata è aggiornata, secondo la tabella «Dove va documentata una modifica»;
5. il messaggio di commit rispetta Conventional Commits, con lo scope dell'app o del pacchetto (`root` per i file del monorepo).

Criteri di accettazione per i singoli requisiti non sono definiti; le regole del round sono coperte dai test in `apps/brm-game/tests/sim/`.

## 11. Tracciabilità

| Requisito di prodotto | Requisiti di business ([BRD](./BRD.md) §6) | Requisiti di mercato ([MRD](./MRD.md) §4) |
| --------------------- | ------------------------------------------ | ----------------------------------------- |
| RF-01, RF-02, RF-03   | RB-1                                       | MR-1, MR-3                                |
| RF-04, RF-05          | RB-4, RB-5, RB-6                           | MR-7, MR-10, MR-11                        |
| RF-06, RF-07, RF-08   | RB-1, RB-2, RB-3                           | MR-1, MR-2, MR-4, MR-5                    |
| RF-09, RF-10, RF-11   | RB-1, RB-8                                 | MR-6                                      |
| RF-12, RF-13, RF-14   | RB-1                                       | MR-3, MR-5, MR-6                          |
| RF-15, RF-16          | RB-1, RB-3                                 | MR-8                                      |
| RF-17                 | RB-3                                       | MR-2                                      |
| RF-18, RF-19          | RB-4                                       | MR-12                                     |
| RF-20                 | RB-7                                       | —                                         |
| RNF-01, RNF-02        | RB-4                                       | MR-7                                      |
| RNF-03                | RB-3                                       | MR-2                                      |
| RNF-04, RNF-09        | RB-7                                       | —                                         |
| RNF-05                | RB-5                                       | MR-1, MR-11                               |
| RNF-06, RNF-07        | RB-6                                       | MR-9, MR-10                               |
| RNF-08                | RB-4                                       | MR-12                                     |

RF-20, RNF-04 e RNF-09 servono la verifica del prodotto, non un bisogno del mercato. BRD e MRD sono bozze: i collegamenti vanno rivisti quando il titolare avrà confermato i loro punti aperti.

## 12. Punti aperti

Resta aperto ciò che il codice non dice e che spetta al titolare:

1. Quali obiettivi di prestazione valgono (frame al secondo, hardware minimo, risoluzioni) (RNF-01)?
2. Quali browser e sistemi operativi sono supportati ufficialmente (RNF-02)?
3. Quale livello di accessibilità è l'obiettivo, per esempio un livello WCAG (RNF-06)?
4. Il gioco verrà pubblicato? Con quale indirizzo e quale hosting ([TSD](./TSD.md) §17)?
5. Quali priorità hanno le voci del backlog (§8)?
6. Il README deve riportare anche le regole che oggi omette (§9, punto 5), o restare un riassunto?
7. C'è un limite di peso per il bundle di produzione (B-04)?

## 13. Decisioni

Non è stata presa alcuna decisione di prodotto oltre a quanto il codice fa oggi. Le decisioni del 2026-12-14 su repository e strumenti sono nel [SDD](./SDD.md) §6.1.
