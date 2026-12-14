# Terre Vive

Gioco di carte e terre esagonali, tutto in locale: costruisci la plancia
turno dopo turno sopra un mare al tramonto, evoca creature sulle tue
isolette-giardino, raccogli energia dai pozzi e raggiungi il dio nemico.

Nome, mondo, carte, testi e grafica sono originali; l'ispirazione è di
genere (giochi di carte con plancia viva), senza copiare asset, nomi o
carte di altri giochi. L'obiettivo a lungo termine è un vero gioco da
rilanciare **gratis per tutti**: niente pacchetti, niente rarità, niente
pay-to-win — la collezione è completa e disponibile da subito.

📖 Visione, direzione artistica, regole complete e roadmap:
**[docs/DESIGN.md](docs/DESIGN.md)**

## Come si gioca, in sintesi

- Dèi ai due estremi di una plancia esagonale 7×9 (20 punti vita),
  4 pozzi di energia ai lati, celle inizialmente vuote: **le terre le
  creano i giocatori**, adiacenti alle proprie terre o al proprio dio.
- Ogni turno: **+3 energia**, pesca 1 carta e una **azione terra** a
  scelta tra 2 terre neutre, 1 terra del proprio elemento, pesca
  1 carta, +1 energia.
- 4 elementi (**Fuoco, Acqua, Natura, Deserto**) più carte neutre:
  69 carte originali tra creature, eventi e strutture (45 di base +
  24 di espansione, incluse 5 leggendarie), con costo in energia e
  requisito di terre elementali (che non si consuma).
- Le creature si evocano sulle proprie terre libere, muovono di
  1 esagono e attaccano 1 volta per turno (non nel turno di
  evocazione, salvo Scatto); danno reciproco simultaneo, contrattacco
  solo se adiacenti. Parole chiave: Scatto, Volo, Provocazione,
  Distanza, Carica, Scudo, Struttura, **Ultimo Respiro** (effetto alla
  morte) e **Leggendaria** (massimo 1 copia nel mazzo); inoltre
  rimbalzo in mano, Scudo concesso e aure di vita.
- Ogni pozzo contiene una **carica di elisir**: a fine turno, **+1
  energia per ogni pozzo carico** con una propria creatura adiacente
  (massimo 1 per pozzo; il pozzo raccolto si scarica e si ricarica a
  inizio del turno successivo; senza creature adiacenti la carica
  resta). Mano massima 8 carte; a mazzo finito scatta la **fatica**
  (danno crescente al proprio dio), così le partite si chiudono sempre:
  tipicamente **10–20 minuti**.

Regole complete e glossario in [docs/DESIGN.md](docs/DESIGN.md#3-regole-del-gioco-versione-attuale).

## Funzionalità

- **Grafica 3D cartoon** (Three.js): modelli 3D veri — arena dentro
  uno stadio ellittico con spalti, pubblico animato, striscioni dei
  4 elementi, archi d'ingresso e torce; isolette erbose su mare
  turchese, sole e nuvole lontane, acqua animata, dèi-statua
  monumentali e una figurina 3D dedicata e riconoscibile per ognuna
  delle 53 unità (creature e strutture); animazioni mirate e
  riducibili, qualità grafica Bassa/Media/Alta.
- **Carte illustrate**: tutte le 69 carte con illustrazione dipinta
  in cornice legno/pergamena renderizzata in codice (testi in
  codice, pronti per nuove lingue); mano a ventaglio con
  trascinamento sulla plancia.
- **English / Italiano**: inglese di default, selettore EN/IT con
  scelta salvata sul dispositivo.
- **Contro l'AI** (Facile / Normale / Difficile) oppure **2 giocatori**
  pass-and-play sullo stesso dispositivo, con schermata di passaggio
  turno che nasconde la mano.
- **Deckbuilder**: mazzi da 28 carte, massimo 3 copie (1 per le
  leggendarie), carte neutre +
  un elemento; più mazzi salvabili in locale, oltre ai 4 pre-costruiti.
- **Collezione completa**: tutte le 69 carte sbloccate da subito, con
  ricerca e filtri per elemento, tipo, costo e parola chiave.
- **Tutorial** interattivo, **statistiche** locali, **impostazioni**
  (audio, animazioni, qualità) e **audio** disattivabile.
- **PWA**: installabile e giocabile offline (manifest, service worker
  e icone in `public/`).
- Nessun account, nessun backend, nessuna analytics: salvataggi e
  statistiche restano sul dispositivo.

## Sviluppo

TypeScript + Vite, mobile-first. Il motore di gioco (`src/engine.ts`) è
puro, deterministico da seed e separato dalla UI; le carte sono in
`src/cards.ts`, l'AI euristica in `src/ai.ts`.

```bash
npm install
npm run dev      # sviluppo (Vite)
npm test         # test Vitest: motore + simulazioni AI vs AI
npm run build    # build di produzione in dist/
npm run preview  # anteprima locale della build
```

Il workflow GitHub Actions testa, builda e pubblica su GitHub Pages a
ogni push su `main` (impostare Pages → Source: GitHub Actions).

## Struttura del repository

```
terre-vive/
├── docs/
│   └── DESIGN.md            # visione, art direction, regole, roadmap
├── public/
│   ├── manifest.webmanifest # PWA: nome, colori, icone
│   ├── sw.js                # service worker (cache same-origin versionata)
│   ├── icons/               # icone SVG (normale e maskable)
│   └── favicon.svg
├── src/
│   ├── engine.ts            # motore di gioco puro (regole)
│   ├── cards.ts             # definizioni delle 69 carte e mazzi base
│   ├── ai.ts                # AI euristica (3 difficoltà)
│   ├── main.ts              # UI e scena 3D
│   └── style.css
├── tests/                   # test del motore e simulazioni AI vs AI
└── index.html
```

## Originalità e licenza

Terre Vive è un progetto originale: mondo, nomi, carte, testi e grafica
sono creati per questo gioco e non derivano da asset o contenuti di
altri titoli. Il nome dell'energia usato nel codice è provvisorio e
verrà sostituito prima di qualsiasi rilascio pubblico.

Terre Vive è software libero: puoi ridistribuirlo e/o modificarlo
secondo i termini della **GNU Affero General Public License**,
versione 3 o (a tua scelta) qualsiasi versione successiva, come
pubblicata dalla Free Software Foundation. Vedi il file
[LICENSE](LICENSE) per il testo completo. In breve: chi distribuisce
una versione modificata, anche solo come servizio online, deve
renderne disponibile il codice sorgente con la stessa licenza.
