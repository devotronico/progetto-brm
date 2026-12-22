# PRD — brm-design

> **Prodotto:** anteprima delle direzioni di design della landing page di «Miccia Corta»
> **Ultimo aggiornamento:** 22 dicembre 2026
> **Requisiti di prodotto:** [`PRD.md`](../../PRD.md) alla radice. Qui: com'è fatta l'app.

## 1. Scopo

Confrontare nel browser, con i testi veri e le animazioni, la landing page di prima del redesign e tre direzioni nuove, prima di applicarne una a `brm-web`. Il 22 dicembre 2026 è stata scelta **Arena**, oggi il design di `brm-web` ([PRD di `brm-web`](../brm-web/PRD.md) §3); l'app resta come confronto. L'app gira in locale e non si pubblica; le pagine hanno comunque `noindex`.

## 2. Anteprima

La pagina iniziale (`index.html`, `src/shell/`) mostra una direzione dentro un riquadro e ne descrive idea, animazioni, caratteri e colori.

| Comando               | Cosa fa                                                          |
| --------------------- | ---------------------------------------------------------------- |
| Pagina                | Home, Giocatori, Avventura                                       |
| Direzione             | Attuale, Manifesto, Luminarie, Arena; anche con i tasti da 1 a 4 |
| Vista                 | Computer, Telefono, Tutte e quattro (affiancate)                 |
| Rivedi l'animazione   | Ricarica la pagina dall'inizio                                   |
| Apri a tutta finestra | Apre la pagina da sola, all'indirizzo `/<direzione>/<pagina>`    |

La scelta resta nell'indirizzo: `?pagina=home&direzione=manifesto&vista=telefono` (`vista`: `computer`, `telefono`, `confronto`).

## 3. Direzioni

### 3.1 Attuale

La landing page di prima del redesign: festa di notte, fogli di carta, ghirlande. Titan One e Fredoka.

### 3.2 Manifesto

I manifesti delle sagre di paese: carta fluorescente, due inchiostri, stampa a iride. Ogni sezione è un manifesto incollato sul muro sopra il precedente e ogni titolo riempie la riga.

- **Colori:** giallo `#ffe800`, rosa `#ff6aa8`, arancio `#ff9d3c`, verde `#84f08c`, carta `#fffef8`, blu `#1a1580`, rosso `#d4002a`, muro `#bcc6d3`; tinte più accese sugli schermi P3
- **Caratteri:** Archivo variabile, larghezza 62–125 e peso fino a 900; Molle per la riga in corsivo
- **Apertura:** CORTA parte lunga quasi quanto MICCIA, la miccia la brucia e le lettere si stringono; poi lo scoppio e i quattro automi attaccati sul foglio
- **Resto:** i manifesti si srotolano, le foto vanno a registro in quadricromia (tre lastre), i tagliandi in fondo si strappano e aprono il gioco

### 3.3 Luminarie

Le architetture di luce delle feste patronali: legno bianco e lampadine contro il cielo della sera, tutto simmetrico e in asse.

- **Colori:** cielo `#1b0d5e`, crepuscolo `#5b1fb0`, legno `#f3ecff`; lampadine ambra `#ffc93c`, rosso `#ff4b3a`, verde `#2fe07f`, azzurro `#4c9bff`, bianco `#fff2cf`
- **Caratteri:** Berkshire Swash per i titoli, Alegreya Sans per i testi; il nome della pagina è in lettere di lampadine disegnate per l'app (`lettere.ts`)
- **Apertura:** la facciata (canvas) si accende dalla base alla cima, poi il nome, due lampi e un breve inseguimento; un interruttore spegne e riaccende tutte le luci della pagina
- **Resto:** scorrendo la home si passa sotto l'arco e si entra nella piazza; ogni cornice si accende quando la si raggiunge e corre sotto il puntatore

### 3.4 Arena (scelta)

La pagina è il campo di gioco dall'alto, di giorno: sezioni come terreni in caselle, separate dal muro di bordo delle arene, e testi su lastre spesse.

- **Colori:** pietra `#cfc6ee`, prato `#b7dd86`, mare `#9cd2ec`, coppi `#f3b48c`, notte `#2a1f52`, cassa `#ff8a2a`, lastra `#fbf9ff`, inchiostro `#241a4a`
- **Carattere:** Rubik variabile, 400–900
- **Apertura:** il nome scritto con le casse del gioco cade sul campo, Rosso posa un mortaretto e si mette al riparo, le casse colpite tornano al loro posto
- **Resto:** un clic su una casella libera piazza un mortaretto e gli automi in pericolo scappano per la strada più corta; le casse sopra ogni titolo saltano quando si arriva; nel percorso dei nove mondi Rosso cammina fino alla casella indicata

## 4. Composizione delle pagine

`pages/compose.mjs` unisce i testi di `src/pages/<pagina>.html` e le parti proprie di una direzione, `src/directions/<direzione>/parti/<pagina>.<parte>.html` o, per tutte le pagine, `<parte>.html`. `pages/plugin.mjs` è il plugin di Vite che serve le pagine composte nel dev server e le scrive nella build: in tutto dodici, più l'anteprima. Stile e script di una pagina partono da `src/directions/<direzione>/<pagina>.ts`.

`src/shared/` contiene ciò che le tre direzioni nuove hanno in comune: reset, barra, struttura del campo di prova e della tastiera, senza un aspetto proprio.

Screenshot, sagome degli automi e pezzi del campo vengono da `apps/brm-web/src/assets/`: qui non ci sono immagini proprie.

## 5. Requisiti di qualità

- Stessi testi, id e link in tutte le direzioni
- Da 390 px in su, senza scorrimento orizzontale
- Con `prefers-reduced-motion` le pagine si aprono già nello stato finale
- Focus visibile da tastiera; disegni e animazioni esclusi dall'albero di accessibilità
