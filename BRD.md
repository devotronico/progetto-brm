# BRD — Business Requirements Document

> **Documentazione di progetto** — **BRD** (perché) · [MRD](./MRD.md) (per chi) · [PRD](./PRD.md) (cosa) · [SDD](./SDD.md) (come) · [TSD](./TSD.md) (con quali specifiche) · [PRD di `brm-game`](./apps/brm-game/PRD.md) e [PRD di `brm-web`](./apps/brm-web/PRD.md) (dettaglio delle app). Le regole su quando aggiornare ciascun file sono in [`AGENTS.md`](./AGENTS.md).

| Campo                | Valore                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| Progetto             | `progetto-brm` — monorepo con le app `brm-game` («Miccia Corta») e `brm-web` (la landing page) |
| Oggetto              | Motivazioni, obiettivi e vincoli di business                                                   |
| Ultimo aggiornamento | 2026-12-16                                                                                     |
| Stato                | Bozza: i punti marcati _(da confermare)_ attendono la conferma del titolare                    |

I fatti di questo documento vengono dal repository e citano il file da cui sono presi. Il repository non dice quasi nulla su scopi commerciali, pubblico e risultati attesi: le affermazioni marcate _(da confermare)_ sono ipotesi da sottoporre al titolare, e sono raccolte come domande nei [punti aperti](#10-punti-aperti).

## 1. Contesto

`progetto-brm` contiene un solo prodotto: «Miccia Corta», gioco d'arena in 3D originale per 2-4 giocatori, sullo stesso schermo o in rete, con la sua landing page. Alla sagra dei botti, automi di latta a molla si sfidano a colpi di mortaretti; vince l'ultimo in piedi (`apps/brm-game/README.md`).

- **Prodotto:** l'app `brm-game`, versione 0.1.0 (`apps/brm-game/package.json`). Gira nel browser, in italiano; per il gioco online si appoggia a un piccolo server di inoltro incluso nell'app, il relay ([PRD](./PRD.md) §2).
- **Landing page:** l'app `brm-web`, versione 0.1.0 (`apps/brm-web/package.json`). Presenta il gioco, ne fa provare la regola principale su un campo di prova e porta a giocarlo nel browser ([PRD](./PRD.md) §4.2).
- **Pubblicazione:** il gioco e la landing page sono su Vercel, su https://brm-game.vercel.app e https://brm-web.vercel.app. Il relay del gioco online va su Render, con la configurazione nel repository ma il servizio ancora da creare: fino ad allora il gioco pubblicato non gioca online ([TSD](./TSD.md) §18).
- **Storia:** fino al 2026-12-14 il gioco era un pacchetto autonomo, `miccia-corta`, nella radice della cartella. Il 2026-12-14 è stato spostato in `apps/brm-game` e attorno è stato costruito il monorepo; lo stesso giorno, su richiesta del titolare, sono state aggiunte la landing page in `apps/brm-web` e la modalità online del gioco (§11). La storia git e le scelte della migrazione sono nel [SDD](./SDD.md) §7.1.

## 2. Problema e opportunità

Il repository non contiene una motivazione scritta del progetto. Ciò che segue è dedotto da ciò che il gioco fa.

Il bisogno a cui il gioco risponde _(da confermare)_: un gruppo di persone nella stessa stanza vuole una partita breve e competitiva da fare insieme, con le tastiere e i controller che ha già, senza installare nulla e senza creare account. Il gioco offre:

- da 2 a 4 giocatori sullo stesso schermo, più schemi di tastiera e controller anche mescolati (RF-06, RF-17);
- le stesse partite anche a distanza, ognuno dal suo computer, in una stanza privata con un codice, parlandosi con il microfono (RF-28…RF-30, RF-32);
- avversari controllati dal computer per completare la partita (RF-07);
- round brevi con un finale che chiude il round anche quando nessuno attacca, salvo con l'opzione «Senza limite» (RF-13);
- avvio nel browser, senza account né dati personali (RNF-05).

L'opportunità per il titolare _(da confermare)_: un gioco completo e curato, con contenuti propri, che può essere pubblicato a costo basso: il gioco locale è un sito statico, quello online ha bisogno solo di un piccolo processo Node, il relay ([SDD](./SDD.md) §9).

La landing page risponde a un secondo bisogno: far capire a chi non conosce il gioco com'è e cosa serve per giocarlo, prima di aprirlo. Mostra il gioco vero, ne fa provare la regola principale anche dal telefono e porta alla partita con un clic ([PRD](./PRD.md) §4.2). Chi arriverà sulla pagina, e da dove, è _(da confermare)_.

## 3. Obiettivi di business

| ID   | Obiettivo                                                                         | Evidenza nel repository                                                                                                                                      |
| ---- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OB-1 | Offrire un party game completo per 2-4 giocatori sullo stesso schermo             | `apps/brm-game/README.md`; flusso completo da titolo a fine partita ([PRD](./PRD.md) RF-01…RF-14)                                                            |
| OB-2 | Rendere il gioco giocabile subito, nel browser, senza installazione né account    | Sito statico per il gioco locale, nessun account né dato personale ([PRD](./PRD.md) RNF-05); pubblicato su https://brm-game.vercel.app ([TSD](./TSD.md) §18) |
| OB-3 | Avere un'identità originale, con contenuti propri                                 | `apps/brm-game/README.md` («originale»); arene, temi, personaggi, musiche ed effetti generati nel codice ([PRD](./PRD.md) §5)                                |
| OB-4 | Curare la qualità: fluidità, robustezza, accessibilità                            | Livelli di qualità, pannello di errore, modalità silenziosa, movimento ridotto ([PRD](./PRD.md) RNF-01, RNF-06, RNF-08)                                      |
| OB-5 | Tenere il progetto mantenibile e verificabile, anche da agenti AI                 | Regole in [`AGENTS.md`](./AGENTS.md); test e prove nel browser ([PRD](./PRD.md) RNF-09, RF-20); monorepo con pacchetti condivisi                             |
| OB-6 | Pubblicare il gioco e farlo arrivare a giocatori fuori dalla cerchia del titolare | Landing page `brm-web`, pronta ma non pubblicata ([PRD](./PRD.md) §4.2); l'obiettivo resta _(da confermare)_                                                 |
| OB-7 | Ottenere un ritorno economico dal gioco                                           | — _(da confermare)_: nel codice non c'è monetizzazione                                                                                                       |
| OB-8 | Usare il gioco come dimostrazione delle competenze del titolare                   | — _(da confermare)_                                                                                                                                          |
| OB-9 | Far giocare insieme anche chi non sta davanti allo stesso schermo                 | Gioco online in stanze private ([PRD](./PRD.md) RF-28…RF-30), chiesto dal titolare (§11)                                                                     |

Da OB-1 a OB-5 sono dedotti da ciò che il codice fa; la loro priorità è _(da confermare)_. OB-9 viene dalla richiesta del titolare di una modalità online (§11). OB-6 ha un primo riscontro nella landing page, che però non è pubblicata; OB-7 e OB-8 non hanno riscontro nel repository.

## 4. Stakeholder

| Stakeholder                   | Ruolo                                                                                                                   | Interesse                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Il titolare                   | Proprietario del progetto, responsabile di prodotto                                                                     | Un gioco curato, mantenibile con poco impegno _(da confermare)_                          |
| Giocatori                     | Persone che giocano sullo stesso schermo, o in rete ognuna dal suo computer (segmenti nel [MRD](./MRD.md) §3)           | Partite brevi e divertenti, comandi semplici, nessuna configurazione _(da confermare)_   |
| Visitatori della landing page | Persone che scoprono il gioco dalla pagina, anche da telefono                                                           | Capire in fretta che gioco è, se fa per loro e cosa serve per giocarlo _(da confermare)_ |
| Agenti AI di sviluppo         | Contributori al codice, vincolati dalle regole di [`AGENTS.md`](./AGENTS.md)                                            | Regole chiare e documentazione allineata al codice                                       |
| GitHub                        | Repository pubblico `devotronico/progetto-brm`, remote `origin`: Vercel e Render pubblicano da lì ([TSD](./TSD.md) §18) | —                                                                                        |
| Hosting                       | Vercel per il gioco e la landing page, Render per il relay del gioco online ([TSD](./TSD.md) §18)                       | —                                                                                        |

## 5. Ambito

**Incluso**, perché il codice lo fa ([PRD](./PRD.md) §4):

- partite locali da 2 a 4 partecipanti, di cui almeno uno umano, con tastiere e controller;
- partite online fino a 4 giocatori su computer diversi, in stanze private con un codice di quattro lettere, attraverso il relay incluso nell'app, con le voci dei giocatori che accendono il microfono ([PRD](./PRD.md) RF-28…RF-30, RF-32);
- avversari controllati dal computer su tre livelli di difficoltà;
- l'Avventura, una modalità in squadra: da 1 a 4 giocatori umani insieme, sullo stesso schermo o online, attraverso cinque mondi da tre mappe, ognuno con il suo nemico, le sue trappole e la sua musica ([PRD](./PRD.md) RF-36, RF-37);
- sei arene su quattro temi, sei potenziamenti, tre musiche, effetti sonori ([PRD](./PRD.md) §5);
- impostazioni salvate nel browser;
- interfaccia in italiano;
- strumenti di verifica automatica nel browser (RF-20);
- una landing page che presenta il gioco, con un campo di prova che si usa anche con il dito ([PRD](./PRD.md) §4.2).

**Escluso**, perché nel codice non ce n'è traccia ([PRD](./PRD.md) §7):

- partite online con sconosciuti: niente stanze pubbliche né ricerca di avversari, si gioca solo con chi ha il codice della stanza;
- account, classifiche, salvataggio delle partite: il browser salva solo le impostazioni, le mappe dell'editor e i mondi dell'Avventura sbloccati;
- comandi touch nel gioco, quindi partite su smartphone e tablet (la landing page invece si legge e si prova anche lì);
- pubblicità, pagamenti o altra monetizzazione;
- versioni in altre lingue.

## 6. Requisiti di business

| ID    | Requisito                                                                                                                                                                                                                                                                                                                            | Obiettivi  | Requisiti di prodotto ([PRD](./PRD.md))     |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------- |
| RB-1  | Una partita locale completa, dal titolo alla fine partita, comprese pausa e interruzioni                                                                                                                                                                                                                                             | OB-1       | RF-01, RF-02, RF-03, RF-06, RF-09…RF-16     |
| RB-2  | Una partita adattabile al gruppo: tutti contro tutti o in squadra contro i nemici dell'Avventura, avversari del computer, arena (anche disegnata dal gruppo), round da vincere, durata                                                                                                                                               | OB-1       | RF-07, RF-08, RF-36                         |
| RB-3  | Si gioca con i dispositivi che il gruppo ha già, senza configurarli                                                                                                                                                                                                                                                                  | OB-1, OB-2 | RF-06, RF-16, RF-17, RNF-03                 |
| RB-4  | Il gioco gira su computer diversi e, se qualcosa manca, lo dice invece di bloccarsi                                                                                                                                                                                                                                                  | OB-2, OB-4 | RF-04, RF-18, RF-19, RNF-01, RNF-02, RNF-08 |
| RB-5  | Nessun account e nessun dato personale raccolto: solo le impostazioni, le mappe create e i mondi dell'Avventura sbloccati, nel browser; online passano solo codice della stanza, posti, opzioni (con la mappa scelta) e comandi della partita e, a microfono acceso, la voce, che va agli altri della stanza senza essere registrata | OB-2       | RF-05, RF-32, RNF-05                        |
| RB-6  | Accessibilità e comfort per chi gioca, nella lingua del pubblico                                                                                                                                                                                                                                                                     | OB-4       | RF-04, RNF-06, RNF-07                       |
| RB-7  | Il comportamento si verifica in automatico, per cambiare il gioco senza rompere le regole                                                                                                                                                                                                                                            | OB-5       | RF-20, RNF-04, RNF-09                       |
| RB-8  | Mondo, personaggi, musiche ed effetti originali, senza materiale di terzi a parte i font                                                                                                                                                                                                                                             | OB-3       | RF-11; contenuti in [PRD](./PRD.md) §5      |
| RB-9  | Una pagina fa conoscere il gioco a chi non l'ha mai visto: com'è, come si gioca, cosa serve, e porta a giocarlo                                                                                                                                                                                                                      | OB-2, OB-6 | RF-21…RF-27, RF-31, RNF-10…RNF-13           |
| RB-10 | Si gioca insieme anche da computer diversi, con le stesse regole e la stessa partita su ogni computer, e ci si parla come davanti allo stesso schermo                                                                                                                                                                                | OB-9       | RF-28…RF-30, RF-32, RNF-14                  |

Nessun requisito copre OB-7 e OB-8; RB-9 risponde in parte a OB-6. Tutti e tre attendono la conferma del titolare.

## 7. Metriche di successo

Nessuna metrica è definita, e né il gioco né la landing page hanno strumenti di analisi: la landing page non fa richieste di rete e il gioco si collega solo al proprio relay, per le partite online, senza registrare nulla ([PRD](./PRD.md) RNF-05). Metriche candidate, tutte _(da confermare)_:

| Metrica candidata                                 | Obiettivo | Come si misurerebbe                                                                            |
| ------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------- |
| Partite giocate e completate                      | OB-1      | Richiede uno strumento di analisi, oggi assente _(da confermare)_                              |
| Giocatori che tornano a giocare                   | OB-1      | Come sopra _(da confermare)_                                                                   |
| Visite alla landing page pubblicata               | OB-6      | Statistiche di Vercel, che ospita la pagina _(da confermare)_                                  |
| Visitatori che aprono il gioco dalla landing page | OB-6      | Clic su «Gioca nel browser»: richiede uno strumento di analisi, oggi assente _(da confermare)_ |
| Errori segnalati dai giocatori                    | OB-4      | Canale di segnalazione, oggi assente _(da confermare)_                                         |

Aggiungere uno strumento di analisi cambierebbe RNF-05 e RB-5.

## 8. Vincoli

| Vincolo                                                                                                                                                                                                               | Fonte                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Gioco locale solo lato client; il gioco online richiede il relay, un processo Node che accetta WebSocket                                                                                                              | [PRD](./PRD.md) RNF-05; [SDD](./SDD.md) §2 e §9   |
| Browser con WebGL 2                                                                                                                                                                                                   | [PRD](./PRD.md) RNF-02                            |
| Al massimo 4 giocatori per partita: davanti allo stesso schermo o, online, su al massimo 4 computer della stessa stanza                                                                                               | `apps/brm-game/README.md`; [PRD](./PRD.md) §2     |
| Interfaccia e landing page solo in italiano                                                                                                                                                                           | [PRD](./PRD.md) RNF-07                            |
| Nessun asset esterno a parte i font `@fontsource`; le sole immagini, nella landing page, sono screenshot generati dal gioco                                                                                           | [PRD](./PRD.md) §5; [TSD](./TSD.md) §12.3 e §13.8 |
| Lavoro su branch, verifiche e documentazione secondo le regole del repository                                                                                                                                         | [`AGENTS.md`](./AGENTS.md); [PRD](./PRD.md) §10   |
| Relay del gioco online su Render con il piano gratuito: si ferma dopo 15 minuti senza traffico, riparte in circa un minuto e può essere riavviato in qualunque momento; sempre acceso solo a pagamento (`0.5c-512mb`) | `render.yaml`; [TSD](./TSD.md) §18                |
| Budget, tempi e risorse                                                                                                                                                                                               | Non indicati _(da confermare)_                    |

## 9. Rischi

| Rischio                                                                                                                | Effetto                                          | Mitigazione nel repository                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Il gioco non viene pubblicato, quindi non raggiunge giocatori                                                          | OB-6 non raggiunto                               | Gioco e landing page pubblicati su Vercel; mancano un dominio e i canali ([TSD](./TSD.md) §18, [MRD](./MRD.md) §8)                                                                                                                                                                                                          |
| La landing page copia regole, potenziamenti, arene e immagini dal gioco, e può restare indietro quando il gioco cambia | Visitatori informati male                        | Elenco delle copie con le loro fonti, screenshot rigenerabili con un comando ([PRD di `brm-web`](./apps/brm-web/PRD.md) §5–6); nessun controllo automatico ([PRD](./PRD.md) B-13)                                                                                                                                           |
| Il gioco locale richiede persone nella stessa stanza, e il pubblico potrebbe essere ristretto _(da confermare)_        | Meno partite                                     | Avversari del computer per giocare in pochi (RF-07); gioco online da computer diversi (RF-28)                                                                                                                                                                                                                               |
| Il gioco online dipende da un server da ospitare e mantenere, e da connessioni che possono essere lente                | Partite online impossibili o meno reattive       | Relay piccolo, nello stesso progetto e con lo stesso comando che serve il gioco; controlli che la partita resti uguale su ogni computer ([SDD](./SDD.md) §4.13); relay pronto per Render, con un controllo di salute; sul piano gratuito la prima partita dopo una pausa aspetta che il relay riparta ([TSD](./TSD.md) §18) |
| Le voci passano dal relay: più traffico da pagare e da reggere, e la voce dei giocatori su un server di terzi          | Relay lento o più caro; dubbi sulla riservatezza | Voce mandata solo a microfono acceso e mentre si parla, in un formato leggero; il relay la inoltra senza conservarla e, su una connessione lenta, la scarta prima dei comandi della partita ([SDD](./SDD.md) DD-65, [TSD](./TSD.md) §12.12)                                                                                 |
| Computer senza WebGL 2 o con GPU deboli                                                                                | Gioco non avviabile o poco fluido                | Pannello di errore, tre livelli di qualità (RF-18, RNF-01)                                                                                                                                                                                                                                                                  |
| Controller non riconosciuti                                                                                            | Giocatori esclusi                                | Disposizioni standard, Nintendo, generica, Android; tastiere sempre disponibili (RNF-03)                                                                                                                                                                                                                                    |
| Regressioni senza verifica automatica continua                                                                         | Difetti che arrivano al giocatore                | Hook git e test; manca una pipeline di CI ([TSD](./TSD.md) §19, PN-05)                                                                                                                                                                                                                                                      |
| Somiglianza percepita con giochi noti del genere _(da confermare)_                                                     | Rischio di immagine o legale _(da confermare)_   | Contenuti originali (`apps/brm-game/README.md`; [PRD](./PRD.md) §5)                                                                                                                                                                                                                                                         |

## 10. Punti aperti

1. Perché esiste il gioco: progetto personale, prodotto da pubblicare, dimostrazione di competenze (OB-6, OB-7, OB-8)?
2. Qual è la priorità fra OB-1…OB-5?
3. Il gioco e la landing page avranno un dominio proprio, o restano sugli indirizzi `vercel.app` ([TSD](./TSD.md) §18)?
4. È previsto un ritorno economico? In quale forma?
5. Quali metriche di successo servono, e si accetta uno strumento di analisi che cambierebbe RNF-05 (§7)?
6. Il bisogno descritto al §2 corrisponde all'intenzione del titolare?
7. Ci sono vincoli di budget, tempi o risorse (§8)?
8. Serve una verifica sulla somiglianza con giochi noti del genere prima di pubblicare (§9)?
9. A chi si rivolge la landing page, e da quali canali ci arriveranno i visitatori ([MRD](./MRD.md) §8)?

## 11. Decisioni

- **2026-12-14 — Anche il gioco a distanza.** Il titolare ha chiesto la modalità online fino a 4 giocatori e ha scelto un relay WebSocket incluso nell'app. Chiude il punto aperto sul gioco in rete, prima escluso (§5): il gioco non è più solo lato client e, per le partite online, va ospitato su un host che esegue Node (§8). Requisiti nel [PRD](./PRD.md) §13, scelte tecniche nel [SDD](./SDD.md) §7.1.
- **2026-12-14 — Repository su GitHub e pubblicazione su Vercel.** Il titolare ha messo il repository su GitHub (`devotronico/progetto-brm`, pubblico) e ha collegato a Vercel il gioco e la landing page, che si ripubblicano a ogni push su `main` ([TSD](./TSD.md) §18). Chiude il punto aperto sul repository previsto e sulla sua visibilità.
- **2026-12-15 — Il relay del gioco online su Render.** In produzione il gioco online non funzionava: Vercel serve il gioco come sito statico, senza il relay. Fra le soluzioni proposte (il relay su un host sempre acceso, Cloudflare Durable Objects, stanze in Redis, WebRTC fra i browser) il titolare ha scelto la prima, su Vercel se possibile e altrimenti su Render. Vercel non può tenere in memoria le stanze del relay (DD-63 del [SDD](./SDD.md)), quindi il relay va su Render e il gioco resta su Vercel. Il Blueprint usa il piano gratuito: nessun costo, ma il relay si ferma dopo 15 minuti senza traffico; il piano sempre acceso è a pagamento _(da confermare)_.

- **2026-12-15 — I giocatori online si parlano.** Il titolare ha chiesto che i giocatori online possano parlarsi con il microfono e ha scelto di far passare le voci dal relay invece che direttamente fra i browser con WebRTC: niente server o servizi esterni da aggiungere, al prezzo di più traffico sul relay (§9). La voce è il primo dato personale che il gioco trasmette: parte solo se il giocatore accende il microfono e non viene registrata (RB-5). Requisito nel [PRD](./PRD.md) RF-32, scelta tecnica nel [SDD](./SDD.md) DD-65.

Le altre decisioni del 2026-12-14 riguardano struttura e strumenti del repository, non il business: sono nel [SDD](./SDD.md) §7.1. La creazione della landing page è una decisione di prodotto ([PRD](./PRD.md) §13).
