# MRD — Market Requirements Document

> **Documentazione di progetto** — [BRD](./BRD.md) (perché) · **MRD** (per chi) · [PRD](./PRD.md) (cosa) · [SDD](./SDD.md) (come) · [TSD](./TSD.md) (con quali specifiche) · [PRD di `brm-game`](./apps/brm-game/PRD.md) (dettaglio dell'app). Le regole su quando aggiornare ciascun file sono in [`AGENTS.md`](./AGENTS.md).

| Campo                | Valore                                                                      |
| -------------------- | --------------------------------------------------------------------------- |
| Progetto             | `progetto-brm` — monorepo con l'app `brm-game` («Miccia Corta»)             |
| Oggetto              | Destinatari, bisogni, posizionamento e alternative sul mercato              |
| Ultimo aggiornamento | 2026-12-14                                                                  |
| Stato                | Bozza: i punti marcati _(da confermare)_ attendono la conferma del titolare |

I fatti di questo documento vengono dal repository e citano il file da cui sono presi. Il repository non contiene ricerche né dati di mercato, e questo documento non ne introduce: mercato, segmenti e alternative sono descritti in modo qualitativo. Le affermazioni marcate _(da confermare)_ sono ipotesi da sottoporre al titolare, e sono raccolte come domande nei [punti aperti](#10-punti-aperti).

## 1. Sintesi

«Miccia Corta» è un gioco d'arena in 3D originale per 2-4 giocatori sullo stesso schermo, nel browser, in italiano (`apps/brm-game/README.md`). Si rivolge a gruppi che vogliono una partita breve e competitiva nella stessa stanza, con tastiere e controller, senza installare nulla _(da confermare)_. Oggi il gioco è completo nel codice ma non è pubblicato ([TSD](./TSD.md) §17), quindi non ha ancora un pubblico.

## 2. Mercato di riferimento

- **Genere:** party game locale nel browser; gioco d'arena su griglia con esplosivi a tempo (`apps/brm-game/README.md`; regole nel [PRD](./PRD.md) RF-10).
- **Forma:** gioco gratuito nel browser, senza account _(da confermare)_. Nel codice non c'è monetizzazione ([PRD](./PRD.md) §7).
- **Dove:** i testi sono solo in italiano (`lang="it"` in `apps/brm-game/index.html`; [PRD](./PRD.md) RNF-07), quindi il pubblico raggiungibile è quello che legge l'italiano.
- **Piattaforma:** computer con browser e WebGL 2 ([PRD](./PRD.md) RNF-02); niente comandi touch, quindi niente smartphone e tablet ([PRD](./PRD.md) §7).
- **Dimensione, domanda, tendenze:** non stimate.

## 3. Segmenti

| ID  | Segmento                                       | Cosa cerca _(da confermare)_                                       | Cosa trova oggi                                                                               |
| --- | ---------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| S1  | Amici e famiglie davanti a un solo schermo     | Una partita da fare insieme subito, regole capibili al primo round | Da 2 a 4 giocatori, «Come si gioca», round brevi con Finale (RF-03, RF-06, RF-13)             |
| S2  | Giocatori con controller collegati al computer | Usare il proprio controller senza configurarlo                     | Fino a quattro controller con disposizione riconosciuta da sola (RF-17, RNF-03)               |
| S3  | Chi gioca nel browser, anche da solo o in due  | Una partita piena senza cercare altri giocatori, senza installare  | Avversari del computer su tre livelli (RF-07); nessuna installazione, nessun account (RNF-05) |

## 4. Requisiti di mercato

| ID    | Bisogno                                                             | Segmenti | Risposta attuale                                                                                   | Copertura                                                                               |
| ----- | ------------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| MR-1  | Iniziare a giocare in pochi secondi, senza installazione né account | Tutti    | Titolo, menu, sala d'attesa in cui si entra premendo un tasto (RF-01, RF-02, RF-06)                | Coperto nel codice; il gioco non è pubblicato, quindi oggi non è raggiungibile          |
| MR-2  | Giocare ognuno con il proprio dispositivo, anche mescolati          | S1, S2   | Quattro schemi di tastiera e fino a quattro controller (RF-17, RNF-03)                             | Coperto; scostamenti fra README e codice nel [PRD](./PRD.md) §9                         |
| MR-3  | Capire le regole subito, anche al primo round                       | S1       | «Come si gioca», HUD con dotazione e tempo, avviso del Finale (RF-03, RF-12, RF-13)                | Coperto; nessun tutorial guidato                                                        |
| MR-4  | Avere una partita piena anche con pochi giocatori                   | S1, S3   | Fino a tre avversari del computer, tre difficoltà (RF-07)                                          | Coperto; serve sempre almeno un umano                                                   |
| MR-5  | Adattare la durata della partita al tempo disponibile               | S1, S3   | Round da vincere e durata del round scelti in sala d'attesa (RF-08, RF-14)                         | Coperto                                                                                 |
| MR-6  | Round vivaci che finiscono sempre                                   | Tutti    | Finale con crollo dell'arena, pareggio per stallo (RF-09…RF-13)                                    | Coperto, salvo con «Senza limite», che non ha crollo                                    |
| MR-7  | Giocare sul computer che si ha, anche modesto                       | Tutti    | Tre livelli di qualità grafica (RF-04, RNF-01)                                                     | Parziale: nessun obiettivo di prestazione, nessun elenco di browser supportati (RNF-02) |
| MR-8  | Gestire le interruzioni senza perdere la partita                    | S1, S2   | Pausa, pausa automatica quando la pagina perde il focus o un controller si scollega (RF-15, RF-16) | Coperto                                                                                 |
| MR-9  | Leggere nella propria lingua                                        | Tutti    | Solo italiano (RNF-07)                                                                             | Scoperto per chi non legge l'italiano                                                   |
| MR-10 | Giocare comodi: volumi, scuotimento, movimento ridotto              | Tutti    | Impostazioni e opzioni di accessibilità (RF-04, RNF-06)                                            | Parziale: nessun livello WCAG dichiarato                                                |
| MR-11 | Fidarsi: nessun dato raccolto                                       | Tutti    | Nessuna richiesta di rete; solo le impostazioni nel browser (RF-05, RNF-05)                        | Coperto                                                                                 |
| MR-12 | Capire cosa fare se il gioco non parte                              | Tutti    | Pannello di errore, modalità silenziosa (RF-18, RF-19, RNF-08)                                     | Coperto                                                                                 |

I bisogni sono dedotti da ciò che il gioco offre _(da confermare)_. I requisiti di prodotto che li realizzano sono nel [PRD](./PRD.md) §11.

## 5. Posizionamento

- **Che cos'è:** «Miccia Corta», gioco d'arena in 3D originale per 2-4 giocatori sullo stesso schermo (`apps/brm-game/README.md`).
- **Tono:** festa di paese di sera, automi di latta a molla, mortaretti al posto delle bombe ([PRD dell'app](./apps/brm-game/PRD.md) §3; [PRD](./PRD.md) §5).
- **Motto in gioco:** «La sagra dei botti: l'ultimo automa in piedi vince!» (`apps/brm-game/src/app/strings.ts`).

Elementi che distinguono il gioco, per come li presenta il codice:

1. **Nel browser, senza installazione né account** (RNF-05).
2. **Tastiere e controller insieme:** quattro schemi su una tastiera e fino a quattro controller, riconosciuti da soli (RF-17).
3. **Avversari del computer** che prevedono gli scoppi e cercano riparo (RF-07).
4. **Finale con crollo dell'arena,** che chiude ogni round a tempo; con «Senza limite» non c'è (RF-13).
5. **Mondo proprio:** sei arene su quattro temi, tutto generato nel codice ([PRD](./PRD.md) §5).
6. **In italiano**, con un'ambientazione di sagra paesana.

Quanto questi elementi contino per il pubblico rispetto alle alternative è _(da confermare)_.

## 6. Offerta

| Voce      | Oggi                                                                      | Fonte                              |
| --------- | ------------------------------------------------------------------------- | ---------------------------------- |
| Prodotto  | Gioco completo: titolo, sala d'attesa, round, risultati, impostazioni     | [PRD](./PRD.md) §4                 |
| Contenuti | 6 arene, 4 temi, 6 potenziamenti, 3 musiche, effetti sonori               | [PRD](./PRD.md) §5                 |
| Giocatori | Da 2 a 4, almeno un umano; fino a 3 avversari del computer                | [PRD](./PRD.md) RF-06, RF-07       |
| Accesso   | Nessuno: il gioco non è pubblicato                                        | [TSD](./TSD.md) §17                |
| Prezzo    | Nessuno nel codice; modello di distribuzione non deciso _(da confermare)_ | [PRD](./PRD.md) §7                 |
| Supporto  | Nessun canale di contatto o segnalazione nel gioco                        | `apps/brm-game/src/app/strings.ts` |

## 7. Alternative

Il confronto è qualitativo e ogni valutazione è _(da confermare)_. «Miccia Corta» è un gioco originale (`apps/brm-game/README.md`), non una versione di altri giochi: i titoli citati servono solo come riferimento di genere.

| Tipo di alternativa                                         | Esempi di riferimento                                      | Rispetto a «Miccia Corta» _(da confermare)_                                                      |
| ----------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Giochi d'arena su griglia con esplosivi a tempo, su console | La serie Bomberman                                         | Genere consolidato e noto; richiedono console o acquisto, mentre «Miccia Corta» gira nel browser |
| Party game locali su PC e console                           | Overcooked, Ultimate Chicken Horse, raccolte di minigiochi | Più contenuti e notorietà; richiedono installazione e acquisto                                   |
| Giochi multigiocatore nel browser, in rete                  | Giochi «.io», giochi di disegno e di parole in rete        | Si gioca a distanza; «Miccia Corta» non ha gioco in rete                                         |
| Party game con il telefono come controller                  | Jackbox Party Pack, AirConsole                             | Nessun controller necessario; «Miccia Corta» richiede tastiere o controller                      |
| Giochi da tavolo e di carte                                 | —                                                          | Nessuno schermo; un'altra occasione d'uso                                                        |

## 8. Canali di acquisizione

Nessun canale è attivo: il gioco non è pubblicato e il repository non contiene materiale promozionale. Canali possibili, tutti _(da confermare)_:

| Canale                              | Segmenti | Note                                                                                                                        |
| ----------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------- |
| Passaparola fra amici e famiglie    | S1       | _(da confermare)_                                                                                                           |
| Portali di giochi per browser       | S3       | Richiede una versione pubblicata _(da confermare)_                                                                          |
| Piattaforme per giochi indipendenti | S2, S3   | _(da confermare)_                                                                                                           |
| Repository pubblico su GitHub       | —        | Repository previsto, non creato ([BRD](./BRD.md) §4) _(da confermare)_                                                      |
| Motori di ricerca                   | Tutti    | La pagina ha titolo e descrizione (`apps/brm-game/index.html`); nessun altro metadato per la condivisione _(da confermare)_ |

## 9. Scostamenti dal prodotto attuale

Bisogni che il prodotto di oggi non copre, o copre in parte:

| Scostamento                                                     | Requisito di mercato | Stato nel prodotto                             |
| --------------------------------------------------------------- | -------------------- | ---------------------------------------------- |
| Il gioco non è raggiungibile: nessun indirizzo pubblico         | MR-1                 | Hosting non scelto ([TSD](./TSD.md) §17)       |
| Solo italiano                                                   | MR-9                 | Altre lingue fuori ambito ([PRD](./PRD.md) §7) |
| Nessun obiettivo di prestazione né elenco di browser supportati | MR-7                 | [PRD](./PRD.md) §12, punti 1 e 2               |
| Nessun livello di accessibilità dichiarato                      | MR-10                | [PRD](./PRD.md) §12, punto 3                   |
| Nessun gioco a distanza                                         | —                    | Fuori ambito ([PRD](./PRD.md) §7)              |
| Nessun comando touch                                            | —                    | Fuori ambito ([PRD](./PRD.md) §7)              |

## 10. Punti aperti

1. I segmenti S1, S2 e S3 corrispondono al pubblico che il titolare ha in mente? Quale è prioritario?
2. Il gioco sarà gratuito? Con quale modello di distribuzione (§6)?
3. Il pubblico solo italiano è una scelta, o è prevista una traduzione (MR-9)?
4. Su quali canali si farà conoscere il gioco (§8)?
5. Il confronto con le alternative del §7 è corretto? Quali sono i riferimenti più vicini secondo il titolare?
6. Il gioco a distanza o i comandi touch diventeranno requisiti (§9)?
7. Servono metadati per la condivisione della pagina sui social, oggi assenti (§8)?
8. I bisogni MR-1…MR-12, dedotti da ciò che il gioco offre (§4), sono quelli del pubblico? Quanto contano gli elementi distintivi del §5 rispetto alle alternative?

## 11. Decisioni

Non è stata presa ancora alcuna decisione di mercato. Le decisioni del 2026-12-14 riguardano struttura e strumenti del repository ([SDD](./SDD.md) §6.1).
