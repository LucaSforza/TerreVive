# Terre Vive — Documento di design

> Gioco di carte e terre esagonali, originale, in italiano, locale-first.
> Questo documento descrive visione, direzione artistica, regole attuali
> (verificate su `src/engine.ts` e `src/cards.ts`) e la roadmap verso un
> eventuale rilascio gratuito per tutti.

## 1. Visione

**Terre Vive** è un duello tattico in cui la plancia non esiste all'inizio:
la costruiscono i giocatori, esagono dopo esagono, sopra un mare al tramonto.
Ogni turno è una scelta tra espandersi, rafforzare il proprio elemento,
pescare o accumulare energia; ogni creatura evocata deve poi attraversare
fisicamente le terre per raggiungere il dio avversario. La strategia sta
tanto nel *dove* si costruisce quanto nel *cosa* si gioca.

L'ambizione è farne un vero gioco, curato e durevole, da poter un giorno
rilanciare **gratis per tutti** — senza pacchetti, senza rarità, senza
pay-to-win — occupando lo spazio lasciato libero da giochi simili ormai
in declino, ma con identità, carte, testi e grafica interamente originali.

### Pilastri

1. **Minimalista ma completo.** Poche regole, nessuna eccezione nascosta:
   7 parole chiave, 4 elementi, 1 azione terra per turno. La profondità
   nasce dalle combinazioni (geometria delle terre, posizionamento,
   tempismo), non dall'accumulo di sistemi. Se una meccanica non crea una
   decisione interessante, non entra.
2. **Leggibilità prima di tutto.** In ogni momento deve essere chiaro chi
   sta vincendo, cosa può fare una creatura, perché una carta non è
   giocabile. Colori, forme e icone portano informazione, non decorazione.
3. **Partite da 10–20 minuti.** Plancia compatta (7×9), mazzi da 28 carte,
   fatica crescente a mazzo finito: le partite si chiudono sempre e in
   tempi prevedibili, adatte a una pausa e a una rivincita immediata.
4. **Locale-first.** Il gioco funziona interamente sul dispositivo:
   contro l'AI o in due sullo stesso schermo, senza account, senza server,
   senza connessione, senza tracciamento. L'online è un'aggiunta futura,
   mai un requisito per giocare.
5. **Gratis e giusto, in futuro.** Tutte le carte disponibili a tutti da
   subito; eventuali entrate solo da cosmetici o donazioni, mai da potenza
   di gioco. Chi perde deve poter dire «ho giocato male», non «non ho
   speso abbastanza».
6. **Originalità non negoziabile.** Nomi, carte, testi, mondo e grafica
   sono nostri. L'ispirazione è di genere (carte + plancia esagonale
   viva), non di contenuto: nessun asset, nome o carta altrui, nessuna
   copia visiva.

## 2. Direzione artistica

### 2.1 Il mondo

Un arcipelago di **isolette-giardino che galleggiano appena sopra un mare
calmo al tramonto**. Le terre non sono caselle astratte: sono zolle erbose
con un bordo di terra e radici, sospese sull'acqua, che emergono dal mare
con un piccolo sobbalzo e un'increspatura quando vengono create. Ai due
estremi siedono i dèi: **statue-lanterna** di pietra calda, con un cuore
luminoso che si spegne man mano che subiscono danni. I quattro pozzi sono
**sorgenti di luce** che affiorano dall'acqua ai lati della plancia.

Il tono è quello di un libro di fiabe illustrato: caldo, pittorico,
un po' malinconico al tramonto, mai cupo né militaristico. Le creature
sono animali e spiriti del giardino — falchi, tartarughe, driadi, golem
di arenaria — stilizzate e tondeggianti, riconoscibili dalla silhouette
prima che dai dettagli.

### 2.2 Palette

Pochi colori, ruoli fissi. Ogni colore in scena deve appartenere a questa
tabella; se serve un colore nuovo, si aggiunge qui con un ruolo, non si
improvvisa in un componente.

| Ruolo | Nome | Hex | Uso |
|---|---|---|---|
| Sfondo / mare profondo | Verde-acqua abissale | `#0D2F33` | Sfondo scena, theme PWA, bordi scuri |
| Mare | Verde-acqua | `#17616B` | Acqua in luce, superfici secondarie scure |
| Schiuma / luce fredda | Menta pallida | `#BFE3D8` | Increspature, riflessi, testo su scuro |
| Pannelli | Pergamena | `#F3E5C3` | Pannelli UI, carte, finestre |
| Pannelli (ombra) | Pergamena scura | `#E3CD9C` | Bordi interni, separatori, stati disattivi |
| Testo | Inchiostro | `#2B2118` | Testo su pergamena, contorni |
| Testo secondario | Inchiostro tenue | `#6B5D49` | Note, didascalie |
| Tramonto | Ambra | `#E8A04C` | Sole, luce calda, accenti neutri caldi |

Elementi (il colore primario è quello già usato in `src/cards.ts`;
chiaro/scuro servono a terre, carte ed effetti senza inventare tinte):

| Elemento | Primario | Chiaro | Scuro | Carattere |
|---|---|---|---|---|
| Fuoco | `#C94F2E` | `#F2A65A` | `#8F2F1D` | Brace e terracotta |
| Acqua | `#2E6FC9` | `#7FB3E0` | `#1E4A86` | Blu profondo, non turchese |
| Natura | `#2E8B4F` | `#8FC97A` | `#1E5C38` | Verde foglia |
| Deserto | `#C9A13B` | `#EAD28A` | `#8A6A24` | Ocra e sabbia |
| Neutra | `#9A8B74` | `#CBBFA3` | `#6B5D49` | Pietra calda |

Giocatori (proprietà di terre e creature, indipendente dall'elemento):

| Giocatore | Colore | Hex | Segno (per daltonismo) |
|---|---|---|---|
| Giocatore 1 | Oro | `#D9A441` | Base circolare, bordo pieno |
| Giocatore 2 | Viola | `#7C5CBF` | Base a rombo, bordo tratteggiato |

Stati e feedback: successo `#3E7C4F`, pericolo/danno `#B03A2E`,
cura `#4E9B6A`, selezione `#E8A04C` (ambra, mai un colore elemento o
giocatore, così «selezionato» non si confonde con «di chi è»).

Regole d'uso:

- Il colore dell'elemento identifica **tipo** (terra, carta, requisito);
  il colore del giocatore identifica **proprietà** (anello alla base,
  bordo della terra). I due sistemi non si mescolano mai.
- Testo sempre inchiostro su pergamena o menta pallida su verde-acqua
  profondo: contrasto minimo WCAG AA (4.5:1) per il testo normale.
- Niente gradienti decorativi: al massimo una sfumatura verticale
  cielo→mare nello sfondo, fissa e uguale ovunque.

### 2.3 Forme e silhouette

- **Esagoni con angoli smussati** e bordo spesso color inchiostro tenue:
  la griglia si legge come un mosaico di isole, non come un foglio Excel.
- **Creature costruite con 2–3 forme grandi**: un corpo, una testa o un
  elemento distintivo (corna, guscio, ali, cresta), un accento del colore
  elemento. Se la silhouette in nero non si distingue dalle altre, il
  modello si rifà — niente dettagli minuti che spariscono su telefono.
- **Proporzioni tondeggianti e compatte** (teste grandi, arti corti):
  tono fiabesco, leggibilità a piccola scala, animazioni semplici.
- Le strutture sono **piccoli edifici-giardino** (torretta, faro, oasi,
  forgia): base esagonale, un volume, un tetto o una chioma.
- I dèi sono più grandi di tutto il resto e immobili: devono ancorare
  visivamente i due estremi della plancia.

### 2.4 Materiali e luce (Three.js)

- **Toon shading piatto**: `MeshToonMaterial` (o Lambert con luce
  controllata) con gradient map a 2–3 gradini. Niente PBR, niente
  riflessi speculari, niente texture fotografiche.
- **Una luce calda direzionale** (sole basso del tramonto) + luce
  ambientale/hemisphere verde-acqua per le ombre, che restano colorate
  e mai nere.
- **Ombre morbide e finte**: blob shadow sotto creature e isole;
  ombre reali solo se il costo su telefoni modesti resta basso.
- **Contorni selettivi**: bordo inchiostro sulle terre e sulle creature
  (inverted hull sottile o linee di spigolo), mai su tutto: il contorno
  serve a separare i pezzi dal mare, non a decorare.
- **Nebbia leggera** color tramonto verso i bordi, per chiudere la
  scena senza muri visibili.
- Prestazioni: geometrie low-poly generate da primitive, materiali
  condivisi, niente caricamento di modelli esterni pesanti; obiettivo
  60 fps su telefoni di fascia media, con degradazione elegante
  (riduzione pixel ratio) prima di sacrificare la leggibilità.

### 2.5 Tipografia

- **Titoli e nomi di carta**: un serif caldo da libro di fiabe
  (stack di sistema: `Georgia, "Iowan Old Style", serif`), maiuscoletto
  solo per etichette brevi.
- **Testo UI e regole**: sans di sistema (`system-ui`), minimo 14px,
  interlinea generosa; i numeri (costo, attacco, vita) in cifre
  tabulari quando disponibili.
- Nessun font caricato da CDN: coerenza offline/PWA e privacy. Se in
  futuro si adotta un font dedicato (candidati: Fraunces per i titoli,
  Atkinson Hyperlegible per il testo), va **self-hostato** e con licenza
  libera verificata (OFL) prima dell'uso.
- Una sola gerarchia: titolo, sottotitolo, corpo, nota. Se un pannello
  sembra richiedere un quarto livello, va semplificato il contenuto.

### 2.6 Interfaccia

- **Pannelli pergamena** con bordo inchiostro da 2px, angoli arrotondati
  (14–18px) e ombra dura offset (niente blur diffuso, niente
  glassmorphism): sembrano cartoncini appoggiati sulla scena.
- **Icone geometriche semplici**, tratto ~2px, stessa griglia ottica:
  fiamma, goccia, foglia, sole/duna per gli elementi; cuore, spada,
  goccia d'energia per le statistiche. Un'icona, un significato, ovunque.
- **La plancia è la protagonista**: UI contenuta ai bordi, mano in basso,
  informazioni dei dèi agli estremi, registro mosse richiudibile.
  Niente finestre che coprono il centro durante il turno.
- **Stati sempre espliciti**: carta giocabile (sollevata, bordo ambra),
  non giocabile (attenuata, con il motivo a richiesta: costo o terre
  mancanti), creatura che può agire (indicatore discreto), bersagli
  validi (anello ambra pulsante lento, mai lampeggio aggressivo).
- Bersagli tattili ≥ 44px; azioni distruttive o irreversibili (fine
  turno con mosse ancora disponibili, resa) chiedono conferma.

### 2.7 Animazioni con scopo

Ogni animazione risponde a «cosa è successo?» e dura il minimo necessario:

- terra creata: l'isoletta emerge dal mare (~350ms) con increspatura;
- evocazione: piccolo salto di assestamento, anello del giocatore;
- movimento: arco breve tra esagoni, mai teletrasporto;
- attacco: affondo verso il bersaglio e ritorno; numero di danno che
  sale e svanisce; contrattacco simultaneo, visibilmente tale;
- morte: la creatura si dissolve in foglie/polvere, la terra resta;
- fine turno: i pozzi raccolti brillano uno a uno verso il contatore.

Rispetto di `prefers-reduced-motion` e impostazione interna per ridurre
o disattivare le animazioni: il gioco deve restare chiaro anche a
animazioni spente (stati finali sempre leggibili).

### 2.8 Principi anti-«AI slop»

Il nemico è l'aspetto generico: tutto lucido, tutto viola-blu, tutto
con glow. Contromisure concrete:

1. **Coerenza sopra varietà**: palette chiusa (tabella sopra), una
   famiglia di forme, un sistema di icone. Ogni aggiunta deve sembrare
   disegnata dalla stessa mano.
2. **Pochi colori per elemento**: massimo 3 tinte per creatura/terra
   (base, accento elemento, inchiostro). Se servono più colori, il
   design è troppo complicato.
3. **Niente glow, gradienti casuali, lens flare, particelle ovunque.**
   La luce è una sola (tramonto) e gli effetti speciali sono riservati
   a eventi di gioco reali (danno, cura, raccolta pozzi).
4. **Gerarchia visiva**: una cosa importante per schermata. La plancia
   vince sulla UI, la carta selezionata vince sulla mano, il danno
   vince sulle decorazioni.
5. **Spazio negativo**: il mare vuoto intorno alle isole è parte del
   design; non va riempito di ornamenti per «paura del vuoto».
6. **Niente emoji come grafica definitiva** e niente illustrazioni
   generate incollate senza direzione: le creature sono modelli/form
   coerenti costruiti per il gioco. (Le emoji attuali nel codice sono
   segnaposto di sviluppo.)
7. **Test della miniatura**: schermata ridotta a 1/4 deve restare
   leggibile — chi è dove, di chi è cosa, chi sta vincendo.
8. **Ogni asset si giustifica**: se un elemento visivo non aiuta a
   giocare o a raccontare il mondo, si taglia.

### 2.9 Differenze deliberate da Faeria

Terre Vive è ispirato al genere, non è un clone. Differenze volute:

- **Mondo e tono**: isolette-giardino fluttuanti su mare al tramonto,
  dèi-statua-lanterna, creature da giardino fiabesco — palette e
  silhouette proprie, nessuna somiglianza visiva ricercata.
- **Nomi e testi interamente originali**: carte, elementi giocabili e
  mondo sono inventati qui. Anche il nome attuale dell'energia nel
  codice («faeria») è un segnaposto di sviluppo: **prima di qualsiasi
  rilascio pubblico va rinominata** (candidati: *linfa*, *essenza*,
  *rugiada*) per evitare confusione con marchi altrui.
- **Un solo elemento per mazzo** (+ neutre) invece di combinazioni
  multicolore: scelta di semplicità e identità dei mazzi.
- **Partite più compatte**: plancia 7×9, mazzi da 28, mano massima 8,
  fatica esplicita — ritmo pensato per 10–20 minuti su telefono.
- **Nessuna economia**: niente pacchetti, rarità, valuta premium o
  progressione che sblocca potenza; collezione completa da subito.
- **Locale-first**: AI e pass-and-play completi senza server né account;
  l'online, se arriverà, sarà un'aggiunta e non il centro del gioco.

## 3. Regole del gioco (versione attuale)

Descrizione fedele del motore (`src/engine.ts`) e delle carte
(`src/cards.ts`). In caso di divergenza, il codice e i test fanno fede.

### 3.1 Componenti e obiettivo

- Plancia esagonale **7 colonne × 9 righe** (63 celle), inizialmente
  vuota: le terre le creano i giocatori durante la partita.
- Ai due estremi, al centro, i **dèi** dei due giocatori con **20 punti
  vita** ciascuno. Le celle dei dèi non possono ospitare terre né
  creature.
- **4 pozzi** di elisir ai lati della plancia (due per metà campo),
  ognuno con una carica di elisir (carico/scarico, §3.7). Anche le
  celle dei pozzi restano sempre libere da terre e creature.
- Ogni giocatore ha un **mazzo di 28 carte**, una mano (massimo
  **8 carte**) e una riserva di **energia** (nel codice «faeria», nome
  provvisorio da sostituire prima del rilascio pubblico: vedi §2.9).
  L'energia si accumula da un turno all'altro, senza tetto.
- **Vince chi riduce a 0 o meno la vita del dio avversario.** Se entrambi
  i dèi cadono nello stesso momento, vince chi ha più vita residua; in
  caso di parità esatta vince il giocatore di turno (caso limite, reso
  deterministico per non avere partite senza vincitore).

### 3.2 Inizio partita

- Ogni giocatore sceglie un **elemento** (Fuoco, Acqua, Natura, Deserto)
  e un mazzo valido per quell'elemento (vedi §4).
- I mazzi vengono mescolati. Il primo giocatore pesca 3 carte, il
  secondo 4; poi il primo giocatore inizia il suo turno pescando la
  carta di inizio turno (quindi parte con 4 carte in mano, il secondo
  ne avrà 5 all'inizio del proprio primo turno: compensazione per chi
  muove per secondo). Non c'è mulligan.
- Entrambi partono con 0 energia; il primo giocatore riceve subito i
  +3 di inizio turno.

### 3.3 Struttura del turno

A **inizio turno**, automaticamente e in quest'ordine:

1. **ricarica dei pozzi**: tutti i pozzi scarichi tornano carichi di
   elisir (§3.7), prima di qualsiasi azione;
2. **+3 energia**;
3. effetti di inizio turno delle proprie strutture in campo, in
   ordine di plancia (es. +1 energia, cura, potenziamento, danni ad
   area o al dio nemico); dopo ogni struttura si risolvono le morti
   ed eventuali Ultimi Respiri (§3.9);
4. le proprie creature riacquistano movimento e attacco;
5. **pesca 1 carta** (se la mano è piena, la carta pescata viene
   scartata; se il mazzo è finito scatta la fatica, §3.8).

Durante il turno, **in qualsiasi ordine** e interlecciando le azioni:

- usare **una** azione terra (§3.4);
- giocare carte dalla mano pagandone costo e requisiti (§3.5);
- muovere e attaccare con le creature (§3.6).

A **fine turno**: si raccoglie energia dai pozzi (§3.7) e il turno passa
all'avversario. L'azione terra non usata si perde: non si accumula.

### 3.4 Azione terra

Una volta per turno, a scelta tra quattro opzioni:

| Scelta | Effetto |
|---|---|
| **2 terre neutre** | Piazza 2 terre neutre |
| **1 terra elementale** | Piazza 1 terra del proprio elemento |
| **Pesca** | Pesca 1 carta |
| **Energia** | +1 energia |

Regole di piazzamento:

- Una terra va su una cella vuota (niente pozzi, niente dèi, niente
  terre esistenti) **adiacente a una propria terra o al proprio dio**:
  il territorio cresce come un unico arcipelago collegato.
- Con «2 terre neutre» la seconda può essere adiacente alla prima appena
  piazzata: è così che ci si allunga rapidamente verso il centro.
- Le terre sono **permanenti** e restano di chi le ha create, anche se
  una creatura nemica ci cammina sopra: la proprietà non cambia mai.
- Prima di piazzare la prima terra si può annullare la scelta e
  riottenere l'azione; una volta piazzata una terra, l'azione è spesa.
- La scelta è il cuore strategico del gioco: due neutre danno spazio e
  velocità, una elementale sblocca le carte forti, pesca ed energia
  rinunciano al territorio per risorse immediate.

### 3.5 Carte: costi, requisiti, tipi

Ogni carta ha **costo** in energia e, se elementale, un **requisito**:
il numero di terre di quell'elemento che devi possedere per giocarla.
Il requisito **non si consuma**: è una soglia di sviluppo del territorio.
Le carte neutre hanno requisito 0. Costo e requisito sono indipendenti:
una carta può essere economica ma richiedere molte terre, o viceversa.

Tre tipi di carta:

- **Creature**: si evocano su una **propria terra libera** (neutra o
  elementale, non importa). Hanno attacco e vita; restano in campo
  finché la vita non scende a 0.
- **Strutture**: si evocano come le creature e occupano la terra, ma
  sono immobili e non attaccano; danno effetti continui o di inizio
  turno (energia extra, cure, aura di attacco…). Possono essere
  attaccate e distrutte come le creature.
- **Eventi**: si giocano dalla mano per un effetto immediato (danno,
  cura, pesca, potenziamento, danni ad area…), poi si scartano. Non
  richiedono terre libere, ma rispettano costo e requisito.

Altre regole:

- Una cella ospita **al massimo una** creatura o struttura.
- Le cure non superano mai il massimo (20 per i dèi, vita massima per
  le creature); i potenziamenti aumentano anche la vita massima.
- Alcune creature hanno effetti **all'evocazione** (pesca, energia,
  cura o danno al dio, danno ad area, danno alla creatura nemica con
  più attacco — pareggio risolto in ordine di plancia —,
  potenziamento alle altre, evocazione di creature alleate su terre
  proprie libere adiacenti), risolti subito dopo l'evocazione.
- Alcune creature hanno **Ultimo Respiro** (§3.9): un effetto alla
  morte, comunque avvenga.
- Gli eventi possono anche **rimandare una creatura nemica in mano**
  al proprietario (rimbalzo: perde potenziamenti, danni e scudi
  concessi; se la mano del proprietario è piena, resta in campo e
  l'evento è comunque speso) o **concedere Scudo** a una propria
  creatura (non si accumula se lo Scudo è già attivo).
- Le **aure** potenziano le creature proprie finché la sorgente è in
  campo: +attacco (Forgia Ardente) o +vita alle *altre* creature
  (Bardo delle Terre, §3.9).
- Le creature appena evocate **non possono muovere né attaccare** in
  quel turno, salvo parola chiave Scatto.

### 3.6 Movimento e combattimento

- Ogni creatura può **muovere 1 volta** per turno, di **1 esagono**,
  su una cella libera dotata di terra (di chiunque) — mai su pozzi o
  dèi. Con Volo può muovere anche su celle senza terra (ma non su
  pozzi/dèi); con Carica muove 2 volte.
- Ogni creatura può **attaccare 1 volta** per turno. Movimento e
  attacco sono indipendenti e in qualsiasi ordine: si può attaccare e
  poi ritirarsi, o avanzare e poi colpire.
- Attacco normale: bersaglio **adiacente** (creatura, struttura o dio
  nemico). Con Distanza: bersaglio entro **3 esagoni**, senza bisogno
  di linea di vista — incluso il dio nemico.
- Il danno è **simultaneo e reciproco**: il difensore infligge il
  proprio attacco all'attaccante, ma **solo se adiacente**. Un attacco
  a Distanza da lontano non subisce contrattacco; le strutture (attacco
  0) non contrattaccano; il dio non contrattacca mai.
- Le creature con vita ≤ 0 vengono distrutte immediatamente dopo
  l'azione che le ha colpite; la terra sotto di loro resta. Le morti
  simultanee si risolvono in modo deterministico: rimozione insieme
  in ordine di plancia (riga per riga), riallineamento delle aure,
  poi gli Ultimi Respiri nello stesso ordine; gli effetti che
  uccidono altre unità innescano un giro successivo.
- **Provocazione**: se una creatura è adiacente a una nemica con
  Provocazione, può attaccare **solo** quella (vale anche per Distanza
  e per gli attacchi al dio: la guardia va superata o aggirata
  allontanandosi).

### 3.7 Pozzi ed elisir

- Ogni pozzo ha una **carica di elisir**: è **carico** o **scarico**
  (stato nello stato di gioco, mostrato dalla scena; all'inizio della
  partita tutti i pozzi sono carichi).
- A fine del proprio turno, **+1 energia per ogni pozzo carico
  adiacente ad almeno una propria creatura** (le strutture non
  contano), fino a un massimo di +4. Il pozzo raccolto diventa
  **scarico**; più creature sullo stesso pozzo non danno bonus extra
  (massimo 1 energia per pozzo per turno).
- Se nessuna creatura è adiacente, **la carica resta**: il pozzo
  scarico è solo quello raccolto.
- **Ricarica**: a inizio di ogni turno, prima di qualsiasi azione,
  tutti i pozzi scarichi tornano carichi. Lo stesso pozzo può quindi
  essere raccolto da entrambi i giocatori nei rispettivi turni:
  contano posizione e tempismo, non la proprietà.
- Raccolta e ricarica sono eventi nel registro di partita (quale
  pozzo, chi raccoglie) così la scena può animarle.
- I pozzi laterali premiano chi si allarga e difende le ali invece di
  correre solo al centro: sono il motore economico delle partite lunghe.

### 3.8 Mano, pesca e fatica

- **Mano massima 8**: le carte pescate oltre il limite vengono
  scartate (e mostrate nel registro).
- **Fatica**: quando il mazzo è finito, ogni pesca dovuta infligge al
  proprio dio danno crescente — 1 la prima volta, 2 la seconda, 3 la
  terza e così via. Vale anche per le pesche da carte ed effetti.
  La fatica garantisce che ogni partita finisca e punisce chi si
  chiude in difesa a tempo indeterminato.

### 3.9 Parole chiave (glossario)

| Parola chiave | Significato |
|---|---|
| **Scatto** | Può muovere e attaccare nel turno in cui viene evocata. |
| **Volo** | Può muovere anche su celle senza terra (non su pozzi/dèi). |
| **Provocazione** | I nemici adiacenti possono attaccare solo questa creatura. |
| **Distanza** | Attacca fino a 3 esagoni; subisce contrattacco solo se adiacente. |
| **Carica** | Può muovere 2 volte per turno. |
| **Scudo** | Annulla il primo danno subito (di qualsiasi entità e fonte), poi si esaurisce. |
| **Struttura** | Immobile, non attacca; effetti continui o di inizio turno. |
| **Ultimo Respiro** | Effetto alla morte della creatura, comunque avvenga (combattimento, area, inizio turno). Morti simultanee: ordine di plancia. |
| **Leggendaria** | Al massimo **1 copia** nel mazzo (le altre carte: massimo 3). |

Note sulle meccaniche dell'espansione:

- **Aura +vita** (Bardo delle Terre): le altre creature proprie hanno
  +0/+1 finché il Bardo è in campo, anche se evocate dopo; più Bardi
  si sommano e si potenziano a vicenda. Quando l'aura si rimuove,
  vita massima e corrente scendono ma la corrente **non scende mai
  sotto 1**: perdere l'aura non uccide una creatura ferita.
- **Fenice Antica** (Ultimo Respiro): evoca una Fenice Giovane sulla
  sua casella se è una terra propria libera, altrimenti sulla prima
  terra propria libera adiacente, altrimenti nulla.
- **Madre della Foresta**: all'evocazione evoca fino a 2 Cuccioli
  d'Orso su terre proprie libere adiacenti (quante ce ne sono).

### 3.10 Elementi e identità

| Elemento | Stile | Punti di forza tipici |
|---|---|---|
| **Fuoco** | Aggressivo | Danni diretti, creature veloci, danni ad area |
| **Acqua** | Controllo | Volo, cure, pesca extra, creature resistenti |
| **Natura** | Crescita | Creature grosse, Provocazione, potenziamenti |
| **Deserto** | Valore | Scudi, Distanza, pesca e rimozioni ad area |
| **Neutre** | Supporto | Base comune a tutti i mazzi: corpi solidi, utilità |

La collezione attuale conta **69 carte originali** (45 di base + 24
dell'espansione): 17 neutre e 13 per elemento (in totale 45 creature,
8 strutture, 16 eventi), incluse **5 leggendarie** (Regina delle
Isole, Fenice Antica, Kraken, Madre della Foresta, Ginn della
Lampada) e 8 creature con Ultimo Respiro. I requisiti elementali
vanno da 1 a 3 terre: le carte forti chiedono sviluppo territoriale,
non attese infinite.

## 4. Costruzione mazzi e collezione

### 4.1 Regole di costruzione

- Mazzo di **esattamente 28 carte**.
- **Massimo 3 copie** per carta; **massimo 1 copia** per le carte
  **leggendarie**.
- Carte **neutre + un solo elemento**; l'elemento del mazzo è anche
  quello della terra elementale dell'azione terra.
- Nessun requisito minimo di carte elementali: un mazzo quasi tutto
  neutro è legale (ma rinuncia all'identità dell'elemento).
- Il deckbuilder valida in tempo reale (conteggio, copie, elemento) e
  segnala i problemi prima del salvataggio; un mazzo non valido non
  può essere usato in partita.
- Più mazzi salvabili per elemento, con nome, duplicazione ed
  eliminazione; i 4 mazzi pre-costruiti (uno per elemento: 18 carte
  elementali + 10 neutre, con carte dell'espansione e la leggendaria
  in 1 copia) restano sempre disponibili come punto di partenza e
  per l'AI.

### 4.2 Collezione

- **Tutte le 69 carte sbloccate da subito per tutti.** Niente pacchetti,
  rarità, valute o progressione: la collezione è un catalogo, non una
  vetrina di negozio. È una scelta di design e di modello (§6.6).
- Consultabile con ricerca e filtri per elemento, tipo, costo e parola
  chiave; ogni carta mostra costo, requisito, attacco/vita, testo e
  spiegazione delle parole chiave.
- Dal deckbuilder si vede quante copie di ogni carta sono già nel mazzo
  e la curva dei costi/tipi del mazzo in costruzione.

## 5. Funzionalità di questa versione

Marcate **«in questa versione»**: presenti in questa espansione.

| Funzionalità | Stato | Note |
|---|---|---|
| Plancia 3D cartoon (Three.js) | ✅ in questa versione | Modelli 3D veri: arena dentro uno stadio ellittico (spalti, pubblico, striscioni, archi, torce), isolette, erba, alberi, vulcano, pozzi, dèi-statua, figurina dedicata per ognuna delle 53 unità (kit chibi coerente, outline, idle); sole, nuvole lontane, acqua animata (§5.1) |
| Carte illustrate + cornice in codice | ✅ in questa versione | 69/69 illustrazioni dipinte, cornice legno/pergamena in CSS/SVG (§5.1) |
| Mano fisica (ventaglio + drag) | ✅ prototipo | Sollevamento, trascinamento sulla plancia, ritorno elastico (§5.1) |
| Lingue EN/IT | ✅ in questa versione | Default inglese, selettore EN/IT, scelta salvata in locale (§5.1) |
| Partita contro AI (3 difficoltà) | ✅ in questa versione | AI euristica locale, nessun server |
| 2 giocatori pass-and-play | ✅ in questa versione | Schermata di passaggio che nasconde la mano |
| Deckbuilder | ✅ in questa versione | Regole §4.1, mazzi multipli salvati in locale |
| Collezione completa | ✅ in questa versione | 69 carte, filtri e ricerca (§4.2) |
| Tutorial | ✅ in questa versione | Guida interattiva a terre, evocazione, pozzi e attacco al dio |
| Statistiche locali | ✅ in questa versione | Partite, vittorie, elementi usati; solo sul dispositivo |
| Impostazioni | ✅ in questa versione | Audio, animazioni/riduzione movimento, qualità grafica |
| Audio | ✅ in questa versione | Effetti e musica generati/leggeri, disattivabili, nessun autoplay invadente |
| PWA installabile e offline | ✅ in questa versione | Manifest + service worker + icone in `public/`; cache same-origin versionata |
| Multiplayer online | ⏳ roadmap | Vedi §6.3 |
| Draft, campagna/puzzle, ranked, replay | ⏳ roadmap | Vedi §6.4 |

Principi trasversali di questa versione: nessun account, nessuna
analytics, nessun dato lascia il dispositivo; salvataggi (mazzi,
statistiche, impostazioni) in locale; il motore di gioco è puro e
separato dalla UI, testato con simulazioni AI contro AI.

### 5.1 Prototipo di stile approvato (dicembre 2026)

Direzione visiva approvata dal proprietario del progetto dopo aver visto
illustrazioni campione e concept art. I concept sono **riferimenti
visivi**, non asset di gioco:

- Arena completa: `assets/concept/media-generation-arena-concept-0-162068fc-73f1-4d6f-bc63-d5f7341d3c79.jpg`
  (isolette esagonali su mare turchese, praterie erbose con fiori,
  foresta con pini e funghi, vulcano con lava, lago con ninfee,
  deserto con cactus, pozzi cristallo azzurri, dèi-statua monumentali,
  sole, nuvole, uccelli, luce dorata).
- Singole celle: `assets/concept/media-generation-tiles-concept-0-0815762f-5b82-47d6-83d6-461c7a15c2af.jpg`
  (prateria con sentiero e albero, foresta con funghi luminosi,
  vulcano, lago con ninfee, deserto con oasi, pozzo cristallo;
  sottoscocca rocciosa a punta).
- Carta singola: `assets/concept/media-generation-card-concept-0-eb42c8ae-9a3b-4a8a-8433-bdfbece2b425.jpg`
  (cornice legno intagliato e pergamena, gemma costo, nastro nome,
  finestra illustrazione ad arco, box testo, scudi attacco/vita,
  icone requisito elemento sui lati).

Regole derivate, vincolanti per il resto dello sviluppo:

1. **Arena = modelli 3D veri.** Isole, alberi, erba, vulcano, pozzi,
   dèi e creature sono geometrie Three.js modellate e animate.
   Niente immagini piatte che "danno l'idea" dell'arena.
2. **Illustrazioni solo nelle carte.** Le immagini dipinte vivono nella
   finestra ad arco della carta. Non contengono testo: nome, costo,
   testo, attacco/vita e cornice sono renderizzati in codice
   (HTML/CSS/SVG) sopra l'immagine, con testi da dizionario di
   traduzione. Aggiungere una lingua non richiede di rigenerare
   immagini. Il concept carta con testo incorporato è solo riferimento.
3. **Mano fisica.** Carte a ventaglio, sollevamento al tocco,
   trascinamento sulla plancia con inclinazione a pendolo, rilascio
   su cella legale per giocare, ritorno elastico in mano altrimenti;
   il tap classico resta come alternativa accessibile.
4. **Lingue.** Inglese di default alla prima apertura, selettore
   EN/IT visibile, scelta persistente in locale. Dizionari a chiavi
   (`src/i18n.ts`): UI, carte, glossario, validazioni e log di
   partita (il motore emette chiavi con parametri, non stringhe).

Stato: tutte le 69 carte hanno la loro illustrazione dipinta
(`src/assets/cards/<id>.webp`, fogli sorgente in `assets/art-sheets/`,
prompt e stato in `assets/prompts.json`); nessun fallback emoji
residuo in mano, collezione, deckbuilder e dettaglio. Ognuna delle
53 unità (creature e strutture; gli eventi non hanno figurina) ha
inoltre la sua figurina 3D dedicata e riconoscibile, coerente con
l'illustrazione (es. Recluta con spada di legno e zaino, Guardiano
con scudo tondo e lanterna, Falco con tubo messaggi, Bruto con
fiore dietro l'orecchio, Saggia con bastone e occhiali, Torre di
Guardia, Imp di Brace, Lanciere di Magma, Forgia Ardente, Ondina,
Serpente di Corrente, Faro delle Nebbie, Cucciolo d'Orso, Driade,
Cinghiale Selvaggio, Bosco Sacro, Scorpione delle Sabbie, Nomade
Arciere, Golem di Arenaria, Oasi Nascosta): niente silhouette
generiche residue per le unità.

Aggiornamento dopo il primo feedback sul telefono (dicembre 2026):

- **Arena dentro uno stadio**: spalti ellittici a gradoni in pietra
  calda intorno alla plancia, pubblico stilizzato instanced con
  onda leggera, striscioni e bandiere dei 4 elementi, archi
  d'ingresso dietro i due dèi, torce/braciere con fiamme animate,
  colonnato leggero sul bordo superiore. Lo stadio è orientato alla
  camera (lato vicino basso, fondo alto) e ruota di 180° quando il
  giocatore 2 ribalta la vista, così non occlude mai plancia, pozzi
  o dèi; mare e cielo restano visibili sopra gli spalti. Qualità
  Bassa/Media/Alta rispettata (pubblico e dettagli ridotti in bassa).
- **Puntini bianchi corretti**: scintillii dell'acqua e polline
  ridotti drasticamente in dimensione, densità e opacità (scintille
  dorate discrete, polline quasi invisibile, assente in qualità
  bassa): non devono più sembrare neve.
- **Nuvole e inquadratura**: nuvole lontane, alte e piccole, con
  deriva lenta sul posto (mai sopra i dèi); camera mobile più
  lontana e leggermente più dall'alto, così pozzi e dèi stanno
  interi nell'inquadratura anche su schermi stretti.

Da valutare sul telefono: resa dello stadio e del pubblico,
leggibilità delle 53 figurine, fluidità del drag e performance con
plancia piena, resa della cornice in mano e in collezione.


## 6. Roadmap verso il rilascio gratuito

### 6.1 Fasi

**Fase 0 — Alpha locale (ora).** Gioco completo in locale: AI,
pass-and-play, deckbuilder, collezione, tutorial, PWA. Obiettivo:
partite divertenti e leggibili, regole stabili, motore testato.
*Uscita dalla fase*: partite AI vs AI simulate senza blocchi, playtest
con persone reali senza spiegazioni a voce, durata mediana 10–20 min.

**Fase 1 — Beta web/PWA.** Pubblicazione statica (hosting statico,
HTTPS), installabile, offline. Playtest chiuso allargato, raccolta
feedback, prime localizzazioni, rifinitura accessibilità. Ancora
nessun server di gioco, nessun account.
*Uscita dalla fase*: stabilità su telefoni reali di fascia media,
bilanciamento elementare senza squilibri evidenti (§6.5), nome e
terminologia ripuliti per il pubblico (§6.7).

**Fase 2 — Online.** Multiplayer in tempo reale (§6.3), matchmaking
casual, partite con amici tramite codice. Account opzionale: si gioca
da ospiti, l'account serve solo a ritrovare mazzi e statistiche su più
dispositivi.
*Uscita dalla fase*: riconnessione affidabile, partite online che si
chiudono senza interventi manuali, costi prevedibili (§6.6).

**Fase 3 — Contenuti e competizione.** Draft, campagna/puzzle, ranked
con stagioni, replay condivisibili, nuove carte a blocchi tematici
(sempre gratuite e per tutti), eventi comunitari.
*Uscita dalla fase*: il gioco si sostiene con la comunità, non con la
spesa dei giocatori.

Ogni fase è rilasciabile da sola: se ci si ferma alla Fase 1, resta
comunque un gioco gratuito e completo.

### 6.2 Principi tecnici che restano

- Il **motore puro TypeScript** (`src/engine.ts`) è la fonte di verità
  delle regole: deterministico dato un seed, senza dipendenze dalla UI.
  Lo stesso codice gira in locale, nei test, nelle simulazioni di
  bilanciamento e — in futuro — sul server online.
- **Locale-first**: ogni funzionalità nuova deve funzionare offline o
  degradare con grazia; l'online non deve mai rompere il gioco locale.
- Niente dipendenze pesanti senza motivo; build statica semplice;
  prestazioni su telefoni modesti come vincolo, non come ripensamento.

### 6.3 Multiplayer online: architettura proposta

- **Server autoritativo via WebSocket.** I client inviano solo
  *intenzioni* (azione terra, carta giocata, mossa, attacco, fine
  turno); il server le valida con lo stesso motore, applica le regole,
  genera il seed e distribuisce lo stato. Nessun client decide mai
  l'esito di una mossa.
- **Informazioni nascoste sul server**: mano e mazzo avversari non
  vengono mai inviati al client sbagliato (solo conteggi). È la prima
  difesa anti-cheat e vale più di qualsiasi offuscamento.
- **Anti-cheat di base**: validazione completa delle mosse lato server,
  limiti di frequenza, timeout di turno con resa automatica dopo
  inattività prolungata, registro completo della partita per
  verificare segnalazioni e riprodurre bug.
- **Matchmaking**: coda casual con valutazione interna (Elo/Glicko
  semplificato) per partite equilibrate; partite private con codice;
  in assenza di avversari umani, offerta esplicita di partita contro AI
  (mai bot spacciati per umani).
- **Riconnessione**: stato di partita sul server, rientro con token di
  sessione, orologio di turno in pausa breve durante la disconnessione.
- **Niente chat libera all'inizio** (emote predefiniti sì): riduce
  moderazione, abusi e obblighi legali; si rivaluta solo con strumenti
  di segnalazione e moderazione pronti.
- **Dati minimi**: account opzionale con email o provider esterno,
  niente dati personali non necessari, cancellazione account e dati su
  richiesta, conformità GDPR fin dalla progettazione.

### 6.4 Modalità future

- **Draft**: scelta alternata di carte da pool casuali (o pacchetti
  virtuali gratuiti) per costruire un mazzo sul momento; ottimo per
  variare senza nuove carte.
- **Campagna / puzzle**: scenari con plancia e mano preimpostate
  («vinci in 2 turni»), tutorial avanzato e contenuto per giocatore
  singolo; riutilizzano motore e AI esistenti.
- **Ranked / ladder**: stagioni con valutazione visibile, ricompense
  solo cosmetiche; la casual resta sempre disponibile e senza posta.
- **Replay**: registrazione seed + sequenza di azioni (leggera,
  deterministica); riproduzione passo-passo e condivisione tramite
  link/codice. Utile anche per bilanciamento e segnalazioni.
- **Nuove carte**: espansioni tematiche piccole e frequenti, tutte
  gratuite; ogni carta nuova deve superare test automatici e
  simulazioni AI vs AI prima del rilascio.

### 6.5 Bilanciamento e telemetria

- **Simulazioni automatiche**: migliaia di partite AI vs AI a ogni
  modifica di carte/regole, con soglie di allarme (percentuali di
  vittoria per elemento e per primo giocatore, durata in turni,
  frequenza di fatica).
- **Telemetria solo opt-in e aggregata**: con consenso esplicito,
  contatori anonimi (elemento scelto, esito, durata, carte giocate),
  nessun identificatore personale, nessun tracciamento pubblicitario.
  In locale le statistiche restano sul dispositivo.
- **Criteri di intervento**: si corregge prima con numeri piccoli
  (costo ±1, requisito ±1) che con redesign; ogni modifica è annotata
  con motivazione e risultato atteso, e riverificata dopo i dati.
- Attenzione specifica a: vantaggio del primo giocatore, valore reale
  dei pozzi laterali, curva dei requisiti elementali, carte mai
  giocate o giocate in ogni mazzo.

### 6.6 Costi, infrastruttura e modello gratuito

- **Fasi 0–1**: costi quasi nulli — hosting statico gratuito o quasi,
  dominio proprio (ordine di grandezza: decine di euro l'anno; cifre da
  riverificare al momento dell'acquisto).
- **Fase 2**: un piccolo server WebSocket (container/VPS economico,
  pochi euro al mese all'inizio) più database leggero; i costi crescono
  con i giocatori simultanei, non con le carte o i contenuti. Monitoraggio
  e backup automatici prima dell'apertura pubblica.
- **Modello**: gioco gratuito per tutti, collezione completa da subito.
  Eventuali entrate solo da **cosmetici** (dorsi carta, terre
  alternative, emote) o **donazioni**; mai carte, potenza, energia o
  vantaggi in partita. Se le entrate non coprono i costi, si riduce
  l'infrastruttura, non si introduce pay-to-win.
- Trasparenza: pagina pubblica con costi e principi, se mai si
  chiedessero donazioni.

### 6.7 Licenza e originalità

- **Codice**: **GNU AGPL v3 o successiva** (decisione del proprietario,
  14 dicembre 2026), testo completo in `LICENSE`, campo `license` in
  `package.json`: le versioni modificate, anche offerte come servizio
  online, devono rilasciare il sorgente con la stessa licenza.
- **Asset** (grafica, audio, testi): licenza separata e dichiarata
  (es. CC BY-SA per condivisione con attribuzione, o tutti i diritti
  riservati se si vuole controllo sul marchio); font solo con licenza
  libera verificata e self-hostati.
- **Marchio e nomi**: verificare che «Terre Vive» sia utilizzabile
  (ricerca marchi IT/EU) e rinominare l'energia («faeria» è solo un
  segnaposto interno) prima di qualsiasi comunicazione pubblica.
  Nessun nome, asset, testo o carta di altri giochi, in nessuna forma.
- **Contributi**: regole chiare (licenza in entrata, attribuzione,
  revisione) prima di aprire il repository a contributi esterni.

### 6.8 Localizzazione e accessibilità

- **Localizzazione**: testi in chiavi i18n fin da ora, italiano come
  lingua sorgente, inglese come prima traduzione; attenzione a testi
  carta brevi e glossario coerente delle parole chiave in ogni lingua.
- **Accessibilità** (obiettivo, non optional):
  - proprietà e elemento distinguibili anche senza colore (forme,
    bordi, icone con etichetta);
  - contrasto AA, testo scalabile, bersagli ≥ 44px;
  - riduzione movimento e animazioni disattivabili;
  - giocabilità da tastiera e compatibilità con screen reader per
    menu, mano e registro mosse (la scena 3D non deve essere l'unico
    canale di informazione);
  - nessuna informazione trasmessa solo dal suono o solo dal colore;
  - timer di turno (online) generosi e mai punitivi per chi usa
    tecnologie assistive.

## 7. Decisioni aperte

Da decidere esplicitamente, non per inerzia:

1. Nome definitivo dell'energia (candidati: linfa, essenza, rugiada).
2. Licenza di codice e asset; eventuale apertura del repository.
3. Se e quando introdurre l'online (Fase 2) e con quale fornitore.
4. Font dedicato self-hostato vs stack di sistema.
5. Eventuali cosmetici/donazioni: solo dopo un pubblico reale, mai
   prima del gioco.
