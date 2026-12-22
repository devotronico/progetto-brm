# MRD — Market Requirements Document

> **Documentazione di progetto** — [BRD](./BRD.md) (perché) · **MRD** (per chi) · [PRD](./PRD.md) (cosa) · [SDD](./SDD.md) (come) · [TSD](./TSD.md) (con quali specifiche) · [PRD di `brm-game`](./apps/brm-game/PRD.md) e [PRD di `brm-web`](./apps/brm-web/PRD.md) (dettaglio delle app). Le regole su quando aggiornare ciascun file sono in [`AGENTS.md`](./AGENTS.md).

| Campo                | Valore                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| Progetto             | `progetto-brm` — monorepo con le app `brm-game` («Miccia Corta») e `brm-web` (la landing page) |
| Oggetto              | Destinatari, bisogni, posizionamento e alternative sul mercato                                 |
| Ultimo aggiornamento | 2026-12-22                                                                                     |
| Stato                | Bozza: i punti marcati _(da confermare)_ attendono la conferma del titolare                    |

I fatti di questo documento vengono dal repository e citano il file da cui sono presi. Il repository non contiene ricerche né dati di mercato, e questo documento non ne introduce: mercato, segmenti e alternative sono descritti in modo qualitativo. Le affermazioni marcate _(da confermare)_ sono ipotesi da sottoporre al titolare, e sono raccolte come domande nei [punti aperti](#10-punti-aperti).

## 1. Sintesi

«Miccia Corta» è un gioco d'arena in 3D originale per 2-4 giocatori, sullo stesso schermo o in rete, nel browser, in italiano (`apps/brm-game/README.md`). Si rivolge a gruppi che vogliono una partita breve e competitiva nella stessa stanza, o a distanza ognuno dal suo computer, con tastiere e controller, senza installare nulla _(da confermare)_; con l'Avventura anche a chi vuole giocare in squadra, o da solo, contro i nemici di nove mondi ([PRD](./PRD.md) RF-36). Oggi il gioco è completo nel codice e ha una landing page che lo presenta e lo fa provare, ma nessuno dei due è pubblicato ([TSD](./TSD.md) §18): il gioco non ha ancora un pubblico.

## 2. Mercato di riferimento

- **Genere:** party game nel browser, sullo stesso schermo o in rete; gioco d'arena su griglia con esplosivi a tempo (`apps/brm-game/README.md`; regole nel [PRD](./PRD.md) RF-10).
- **Forma:** gioco gratuito nel browser, senza account _(da confermare)_. Nel codice non c'è monetizzazione ([PRD](./PRD.md) §7).
- **Dove:** i testi sono solo in italiano (`lang="it"` in `apps/brm-game/index.html`; [PRD](./PRD.md) RNF-07), quindi il pubblico raggiungibile è quello che legge l'italiano.
- **Piattaforma:** computer con browser e WebGL 2 ([PRD](./PRD.md) RNF-02); niente comandi touch, quindi niente smartphone e tablet ([PRD](./PRD.md) §7). La landing page invece si legge e si prova anche dal telefono, e dice che per giocare serve un computer ([PRD](./PRD.md) RNF-13, RF-27).
- **Dimensione, domanda, tendenze:** non stimate.

## 3. Segmenti

| ID  | Segmento                                       | Cosa cerca _(da confermare)_                                              | Cosa trova oggi                                                                                                             |
| --- | ---------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| S1  | Amici e famiglie davanti a un solo schermo     | Una partita da fare insieme subito, regole capibili al primo round        | Da 2 a 4 giocatori, «Come si gioca», round brevi con Finale (RF-03, RF-06, RF-13)                                           |
| S2  | Giocatori con controller collegati al computer | Usare il proprio controller senza configurarlo                            | Fino a quattro controller con disposizione riconosciuta da sola (RF-17, RNF-03)                                             |
| S3  | Chi gioca nel browser, anche da solo o in due  | Una partita piena senza cercare altri giocatori, senza installare         | Avversari del computer su tre livelli (RF-07); nessuna installazione, nessun account (RNF-05)                               |
| S4  | Amici lontani, ognuno al suo computer          | Giocare insieme a distanza e parlarsi, senza installare né creare account | Stanze private con un codice o un link, fino a 4 computer e 4 giocatori, con il microfono per parlarsi (RF-28…RF-30, RF-32) |

## 4. Requisiti di mercato

| ID    | Bisogno                                                                | Segmenti   | Risposta attuale                                                                                                                                                                                                                                                                                                        | Copertura                                                                                                   |
| ----- | ---------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| MR-1  | Iniziare a giocare in pochi secondi, senza installazione né account    | Tutti      | Titolo, menu, sala d'attesa in cui si entra premendo un tasto (RF-01, RF-02, RF-06)                                                                                                                                                                                                                                     | Coperto nel codice; il gioco non è pubblicato, quindi oggi non è raggiungibile                              |
| MR-2  | Giocare ognuno con il proprio dispositivo, anche mescolati             | S1, S2     | Quattro schemi di tastiera e fino a quattro controller (RF-17, RNF-03)                                                                                                                                                                                                                                                  | Coperto; scostamenti fra README e codice nel [PRD](./PRD.md) §9                                             |
| MR-3  | Capire le regole subito, anche al primo round                          | S1         | «Come si gioca», HUD con dotazione e tempo, avviso del Finale (RF-03, RF-12, RF-13); campo di prova nella landing page (RF-23)                                                                                                                                                                                          | Coperto; nel gioco nessun tutorial guidato                                                                  |
| MR-4  | Avere una partita piena anche con pochi giocatori                      | S1, S3     | Fino a tre avversari del computer, tre difficoltà (RF-07)                                                                                                                                                                                                                                                               | Coperto; serve sempre almeno un umano                                                                       |
| MR-5  | Adattare la durata della partita al tempo disponibile                  | S1, S3     | Round da vincere e durata del round scelti in sala d'attesa (RF-08, RF-14)                                                                                                                                                                                                                                              | Coperto                                                                                                     |
| MR-6  | Round vivaci che finiscono sempre                                      | Tutti      | Finale con crollo dell'arena, pareggio per stallo (RF-09…RF-13)                                                                                                                                                                                                                                                         | Coperto, salvo con «Senza limite», che non ha crollo                                                        |
| MR-7  | Giocare sul computer che si ha, anche modesto                          | Tutti      | Tre livelli di qualità grafica (RF-04, RNF-01)                                                                                                                                                                                                                                                                          | Parziale: nessun obiettivo di prestazione, nessun elenco di browser supportati (RNF-02)                     |
| MR-8  | Gestire le interruzioni senza perdere la partita                       | S1, S2     | Pausa, pausa automatica quando la pagina perde il focus o un controller si scollega (RF-15, RF-16)                                                                                                                                                                                                                      | Coperto                                                                                                     |
| MR-9  | Leggere nella propria lingua                                           | Tutti      | Solo italiano (RNF-07)                                                                                                                                                                                                                                                                                                  | Scoperto per chi non legge l'italiano                                                                       |
| MR-10 | Giocare comodi: volumi, scuotimento, movimento ridotto                 | Tutti      | Impostazioni e opzioni di accessibilità (RF-04, RNF-06)                                                                                                                                                                                                                                                                 | Parziale: nessun livello WCAG dichiarato                                                                    |
| MR-11 | Fidarsi: nessun dato raccolto                                          | Tutti      | Nessun account né dato raccolto; solo le impostazioni, le mappe create e i mondi dell'Avventura sbloccati, nel browser; online passano solo codice, posti, opzioni (con la mappa scelta) e comandi e, a microfono acceso, la voce, che va agli altri della stanza senza essere registrata (RF-05, RF-32, RF-33, RNF-05) | Coperto nel gioco; la landing page dice ancora «online solo i dati della partita» ([PRD](./PRD.md) B-20)    |
| MR-12 | Capire cosa fare se il gioco non parte                                 | Tutti      | Pannello di errore, modalità silenziosa (RF-18, RF-19, RNF-08)                                                                                                                                                                                                                                                          | Coperto                                                                                                     |
| MR-13 | Capire che gioco è, e cosa serve per giocarlo, prima di aprirlo        | Tutti      | Landing page: il gioco vero negli screenshot, campo di prova, regole, comandi, gioco online, arene e requisiti (RF-21…RF-27, RF-31)                                                                                                                                                                                     | Coperto nel codice; la pagina non è pubblicata                                                              |
| MR-14 | Giocare insieme anche a distanza                                       | S4         | Gioco online: stanza con codice o link, la stessa partita su ogni computer, le voci dei giocatori (RF-28…RF-30, RF-32, RNF-14), presentato nella landing page (RF-31)                                                                                                                                                   | Coperto nel codice; il relay non è pubblicato e la landing page non parla delle voci ([PRD](./PRD.md) B-20) |
| MR-15 | Variare il campo di gioco, anche inventandolo                          | S1, S4     | Editor di mappe: caselle, tema, casse, muri, partenze, potenziamenti e nemici (zombie, fantasma, Pulcinella, slime, pupazzo di neve, mummia, alieno, vampiro e robot) scelti dal gruppo, mappe salvate nel browser e giocabili anche online (RF-33, RF-34)                                                              | Coperto nel codice; le mappe restano nel browser in cui sono state create                                   |
| MR-16 | Giocare dalla stessa parte, anche da soli, con una meta da raggiungere | S1, S3, S4 | Avventura: da 1 a 4 giocatori insieme, senza CPU, attraverso nove mondi da tre mappe, con un generatore di nemici da distruggere e trappole, sullo stesso schermo o online; i mondi superati restano sbloccati nel browser (RF-36, RF-37)                                                                               | Coperto nel codice; presentato nella pagina dell'Avventura della landing page (RF-38)                       |

I bisogni sono dedotti da ciò che il gioco offre _(da confermare)_. I requisiti di prodotto che li realizzano sono nel [PRD](./PRD.md) §11.

## 5. Posizionamento

- **Che cos'è:** «Miccia Corta», gioco d'arena in 3D originale per 2-4 giocatori, sullo stesso schermo o in rete (`apps/brm-game/README.md`); nell'Avventura da 1 a 4 giocatori insieme ([PRD](./PRD.md) RF-36).
- **Tono:** festa di paese di sera, automi di latta a molla, mortaretti al posto delle bombe ([PRD di `brm-game`](./apps/brm-game/PRD.md) §3; [PRD](./PRD.md) §5).
- **Motto in gioco:** «La sagra dei botti: l'ultimo automa in piedi vince!» (`apps/brm-game/src/app/strings.ts`), ripreso nell'apertura della landing page.
- **Presentazione:** la landing page si apre con la miccia del logo che brucia fino a diventare corta e con i fuochi della sagra sopra il palco del gioco; poi fa provare la regola principale e mostra le arene vere ([PRD di `brm-web`](./apps/brm-web/PRD.md) §3.3).

Elementi che distinguono il gioco, per come li presenta il codice:

1. **Nel browser, senza installazione né account** (RNF-05).
2. **Tastiere e controller insieme:** quattro schemi su una tastiera e fino a quattro controller, riconosciuti da soli (RF-17).
3. **Avversari del computer** che prevedono gli scoppi e cercano riparo (RF-07).
4. **Finale con crollo dell'arena,** che chiude ogni round a tempo; con «Senza limite» non c'è (RF-13).
5. **Mondo proprio:** sei arene su quattro temi, tutto generato nel codice ([PRD](./PRD.md) §5).
6. **In italiano**, con un'ambientazione di sagra paesana.
7. **Anche online:** una stanza privata con un codice di quattro lettere, fino a quattro computer, senza account, e ci si parla con il microfono (RF-28, RF-32).
8. **Anche in squadra:** nell'Avventura fino a quattro giocatori insieme attraversano nove mondi, ognuno con il suo nemico, le sue trappole e la sua musica, sullo stesso schermo o online (RF-36, RF-37).

Quanto questi elementi contino per il pubblico rispetto alle alternative è _(da confermare)_.

## 6. Offerta

| Voce          | Oggi                                                                                                                                                                                                                                                                               | Fonte                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Prodotto      | Gioco completo: titolo, sala d'attesa, round, risultati, impostazioni                                                                                                                                                                                                              | [PRD](./PRD.md) §4                                            |
| Contenuti     | 6 arene, le 27 mappe dei 9 mondi dell'Avventura, 13 temi, 6 potenziamenti, 12 musiche, effetti sonori; editor per disegnare e salvare arene proprie, con nove nemici: lo zombie, il fantasma, Pulcinella, lo slime, il pupazzo di neve, la mummia, l'alieno, il vampiro e il robot | [PRD](./PRD.md) §5                                            |
| Giocatori     | In Battaglia da 2 a 4, almeno un umano, fino a 3 avversari del computer; nell'Avventura da 1 a 4 umani insieme; sullo stesso schermo o online, fino a 4 computer per stanza                                                                                                        | [PRD](./PRD.md) RF-06, RF-07, RF-28                           |
| Presentazione | Landing page con il gioco negli screenshot, campo di prova, regole, comandi, arene e requisiti, più una pagina dell'Avventura con mondi, mappe e nemici, in italiano                                                                                                               | [PRD](./PRD.md) §4.2                                          |
| Accesso       | Gioco e landing page su Vercel, senza dominio proprio; per l'online serve anche il relay, su Render                                                                                                                                                                                | [TSD](./TSD.md) §18                                           |
| Prezzo        | Nessuno nel codice; modello di distribuzione non deciso _(da confermare)_                                                                                                                                                                                                          | [PRD](./PRD.md) §7                                            |
| Supporto      | Nessun canale di contatto o segnalazione, né nel gioco né nella landing page                                                                                                                                                                                                       | `apps/brm-game/src/app/strings.ts`, `apps/brm-web/index.html` |

## 7. Alternative

Il confronto è qualitativo e ogni valutazione è _(da confermare)_. «Miccia Corta» è un gioco originale (`apps/brm-game/README.md`), non una versione di altri giochi: i titoli citati servono solo come riferimento di genere.

| Tipo di alternativa                                         | Esempi di riferimento                                      | Rispetto a «Miccia Corta» _(da confermare)_                                                             |
| ----------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Giochi d'arena su griglia con esplosivi a tempo, su console | La serie Bomberman                                         | Genere consolidato e noto; richiedono console o acquisto, mentre «Miccia Corta» gira nel browser        |
| Party game locali su PC e console                           | Overcooked, Ultimate Chicken Horse, raccolte di minigiochi | Più contenuti e notorietà; richiedono installazione e acquisto                                          |
| Giochi multigiocatore nel browser, in rete                  | Giochi «.io», giochi di disegno e di parole in rete        | Si gioca a distanza anche con sconosciuti; «Miccia Corta» online solo con chi ha il codice della stanza |
| Party game con il telefono come controller                  | Jackbox Party Pack, AirConsole                             | Nessun controller necessario; «Miccia Corta» richiede tastiere o controller                             |
| Giochi da tavolo e di carte                                 | —                                                          | Nessuno schermo; un'altra occasione d'uso                                                               |

## 8. Canali di acquisizione

Nessun canale è attivo, anche se gioco e landing page sono pubblicati ([TSD](./TSD.md) §18). L'unico materiale promozionale del repository è la landing page (`apps/brm-web`), destinazione dei canali qui sotto. Canali possibili, tutti _(da confermare)_:

| Canale                              | Segmenti | Note                                                                                                                                                                                                                                     |
| ----------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Passaparola fra amici e famiglie    | S1       | _(da confermare)_                                                                                                                                                                                                                        |
| Portali di giochi per browser       | S3       | Richiede una versione pubblicata _(da confermare)_                                                                                                                                                                                       |
| Piattaforme per giochi indipendenti | S2, S3   | _(da confermare)_                                                                                                                                                                                                                        |
| Repository pubblico su GitHub       | —        | Il repository è pubblico, `devotronico/progetto-brm` ([BRD](./BRD.md) §4); usarlo come canale _(da confermare)_                                                                                                                          |
| Motori di ricerca e social          | Tutti    | La landing page ha titolo, descrizione e metadati Open Graph, ma senza immagine né indirizzo, che aspettano un dominio (`apps/brm-web/index.html`); il gioco ha solo titolo e descrizione (`apps/brm-game/index.html`) _(da confermare)_ |

## 9. Scostamenti dal prodotto attuale

Bisogni che il prodotto di oggi non copre, o copre in parte:

| Scostamento                                                                  | Requisito di mercato | Stato nel prodotto                             |
| ---------------------------------------------------------------------------- | -------------------- | ---------------------------------------------- |
| Il gioco e la landing page non sono raggiungibili: nessun indirizzo pubblico | MR-1, MR-13          | Hosting non scelto ([TSD](./TSD.md) §18)       |
| Solo italiano                                                                | MR-9                 | Altre lingue fuori ambito ([PRD](./PRD.md) §7) |
| Nessun obiettivo di prestazione né elenco di browser supportati              | MR-7                 | [PRD](./PRD.md) §12, punti 1 e 2               |
| Nessun livello di accessibilità dichiarato                                   | MR-10                | [PRD](./PRD.md) §12, punto 3                   |
| Nessun comando touch                                                         | —                    | Fuori ambito ([PRD](./PRD.md) §7)              |

## 10. Punti aperti

1. I segmenti S1, S2 e S3 corrispondono al pubblico che il titolare ha in mente? Quale è prioritario?
2. Il gioco sarà gratuito? Con quale modello di distribuzione (§6)?
3. Il pubblico solo italiano è una scelta, o è prevista una traduzione (MR-9)?
4. Su quali canali si farà conoscere il gioco (§8)?
5. Il confronto con le alternative del §7 è corretto? Quali sono i riferimenti più vicini secondo il titolare?
6. I comandi touch diventeranno un requisito (§9)? Il gioco online dovrà aprirsi anche agli sconosciuti, con stanze pubbliche (§7)?
7. L'anteprima della landing page nei social aspetta un indirizzo pubblico (`og:image`, `og:url`): quale sarà? Serve un'anteprima anche per il gioco, che oggi ha solo titolo e descrizione (§8)?
8. I bisogni MR-1…MR-14, dedotti da ciò che il gioco e la landing page offrono (§4), sono quelli del pubblico? Quanto contano gli elementi distintivi del §5 rispetto alle alternative?

## 11. Decisioni

Non è stata presa ancora alcuna decisione di mercato. Le decisioni del 2026-12-14 riguardano struttura e strumenti del repository ([SDD](./SDD.md) §7.1), la creazione della landing page e la modalità online del gioco, decisioni di prodotto ([PRD](./PRD.md) §13). La modalità online allarga l'offerta a chi gioca a distanza (S4, MR-14); dal 2026-12-15 i giocatori online si parlano anche con il microfono, una decisione di prodotto ([PRD](./PRD.md) §13) che avvicina il gioco a distanza a quello sullo stesso schermo. Sempre dal 2026-12-15 l'editor di mappe aggiunge all'offerta le arene disegnate dai giocatori (MR-15), un'altra decisione di prodotto ([PRD](./PRD.md) §13); dal 2026-12-16 quelle arene possono ospitare zombie, nemici da affrontare tutti insieme, anch'essi una decisione di prodotto.
