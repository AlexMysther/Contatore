# Riprogettazione del pannello di selezione lingua (menu digitale)

## Contesto

Il menu digitale del locale ha un pannello "Scegli la lingua" che si apre come **bottom sheet**. Oggi mostra 26 lingue in una griglia di card tutte uguali (3 colonne, bandiera grande + nome nativo), senza ordine logico e senza ricerca.

Lingue supportate (codice → nome nativo):

```
it Italiano      en English       fr Français      es Español
pt Português     de Deutsch       nl Nederlands    no Norsk
sv Svenska       ro Română        hu Magyar        hr Hrvatski
sl Slovenščina   sr Српски        cs Čeština       sk Slovenčina
pl Polski        ru Русский       uk Українська    el Ελληνικά
zh 中文           ja 日本語         ko 한국어         tr Türkçe
ar العربية        he עברית
```

**Prima di iniziare:** individua il componente attuale del pannello lingue, il sistema i18n in uso (dove sta la lingua corrente, come si cambia, dove sono le stringhe tradotte) e lo stack (React/React Native/altro). Riusa i token esistenti (colori, raggi, font, rosso del brand) invece di introdurne di nuovi. Non cambiare la logica i18n: cambia solo la UI del pannello.

## Problemi da risolvere

1. Nessuna gerarchia: tutte le 26 lingue hanno lo stesso peso, l'utente deve scorrere tutto.
2. Griglia di card grandi = poche lingue per schermata, molto scroll.
3. Nessun ordine: lingue vicine senza relazione (Norsk accanto a Nederlands, Türkçe accanto a 한국어).
4. Nessuna ricerca.
5. Bandiere ≠ lingue: **arabo con bandiera del Pakistan (sbagliato)**, ebraico con un simbolo religioso invece che con lo stesso stile delle altre, inglese con bandiera USA/UK divisa.
6. Arabo ed ebraico non sono gestiti come RTL.
7. Alcune scritture (es. 한국어) cadono su un font di fallback con peso diverso.

## Nuova struttura del pannello

```
┌─────────────────────────────────────┐
│              ───                    │  maniglia bottom sheet
│  🌐 <Titolo localizzato> · Language ✕│  header (fisso)
│  ┌───────────────────────────────┐  │
│  │ 🔍 <Cerca lingua…>            │  │  ricerca (fissa)
│  └───────────────────────────────┘  │
│  SUGGERITE                          │
│  [ card ]  [ card ]  [ card ]       │  max 3 card grandi
│                                     │
│  EUROPA OCCIDENTALE                 │  intestazione sticky
│  [badge] Français        Francese   │  righe di lista
│  [badge] Español         Spagnolo   │
│  …                                  │
│  NORD EUROPA                        │
│  …                                  │
└─────────────────────────────────────┘
```

### 1. Header
- Icona globo + titolo nella **lingua corrente** + ` · Language` sempre in inglese (così chi è finito in una lingua che non legge riconosce comunque il pannello). Se la lingua corrente è l'inglese, mostra solo "Language".
- Pulsante chiudi a destra (area tocco ≥ 44×44).
- Header e ricerca restano **fissi** mentre la lista scorre.

### 2. Ricerca
- Campo testo con icona lente e placeholder localizzato ("Cerca lingua…").
- Filtra per: nome nativo, nome tradotto nella lingua corrente, nome inglese, codice ISO. Esempio: `de`, `German`, `Tedesco`, `Deutsch` trovano tutti Deutsch.
- Confronto case-insensitive e **senza diacritici** (normalizza con NFD e rimuovi i segni combinanti), così "cestina" trova "Čeština".
- Durante la ricerca nascondi la sezione "Suggerite" e mostra i risultati come lista piatta (senza intestazioni di gruppo).
- Nessun risultato → messaggio localizzato "Nessuna lingua trovata".
- Non dare l'autofocus al campo all'apertura (su mobile aprirebbe la tastiera e coprirebbe il pannello).

### 3. Sezione "Suggerite"
Massimo 3 card grandi (stile simile alle card attuali), deduplicate, in quest'ordine:
1. **Lingua corrente** (con spunta e sottotitolo "attuale")
2. **Lingua del dispositivo** (`navigator.language` / locale di sistema, ridotta al codice base es. `de-AT` → `de`), se supportata (sottotitolo "del tuo telefono")
3. **Italiano**, lingua del locale (sottotitolo "del locale")
4. Per arrivare a 3 card, se le precedenti coincidono, aggiungi **English**.

### 4. Gruppi geografici (ordine fisso)
Le lingue già presenti nelle Suggerite **restano anche** nel loro gruppo (così chi cerca per area le trova comunque).

| Gruppo | Lingue (in quest'ordine) |
|---|---|
| Europa occidentale | Italiano, English, Français, Español, Português, Deutsch, Nederlands |
| Nord Europa | Norsk, Svenska |
| Europa centrale e orientale | Polski, Čeština, Slovenčina, Magyar, Română, Slovenščina, Hrvatski, Српски, Русский, Українська |
| Mediterraneo e Medio Oriente | Ελληνικά, Türkçe, العربية, עברית |
| Asia | 中文, 日本語, 한국어 |

- Le intestazioni dei gruppi vanno tradotte nella lingua corrente: aggiungi le chiavi i18n necessarie per tutte le 26 lingue. Se per alcune lingue non sei sicuro della traduzione, usa l'inglese come fallback e segnalalo nel riepilogo finale.
- Intestazioni in maiuscoletto/uppercase, piccole, grigie, **sticky** durante lo scroll.
- Definisci i gruppi come dati (un array di config), non hardcodati nel JSX, così è facile aggiungere lingue (es. Dansk, Suomi).

### 5. Righe di lista (sotto le Suggerite)
Sostituiscono le card per tutte le lingue nei gruppi.
- Altezza ~52px, area tocco a tutta larghezza, separatore sottile tra righe.
- A sinistra: **badge** 28×20 circa, angoli arrotondati (vedi sotto).
- Testo principale: **nome nativo**, grassetto.
- Testo secondario a destra o sotto: **nome nella lingua corrente**, grigio (es. "Deutsch" + "Tedesco"). Se coincide con il nome nativo (lingua corrente), nascondilo.
- Selezionata: sfondo rosa tenue, testo rosso brand, spunta a destra (coerente con lo stile attuale).
- Stato premuto: leggero cambio di sfondo.

### 6. Badge al posto delle bandiere
Le bandiere rappresentano paesi, non lingue. Regola:
- Mantieni le bandiere piccole dove la corrispondenza è univoca e condivisa (it, fr, es, de, nl, no, sv, ro, hu, hr, sl, sr, cs, sk, pl, ru, uk, el, zh, ja, ko, tr, pt).
- Per **en**, **ar**, **he** non usare bandiere: usa un badge neutro con il codice o un glifo della scrittura (`EN`, `ع`, `א`), stesso formato e stile delle bandiere (stesse dimensioni, bordo sottile, sfondo grigio chiaro).
- **Rimuovi in ogni caso** la bandiera del Pakistan per l'arabo.
- Se nel progetto risulta più coerente, è accettabile sostituire **tutte** le bandiere con badge testuali (codice ISO): scegli un solo approccio e applicalo ovunque.

### 7. RTL e font
- Per `ar` e `he` imposta `dir="rtl"` (o equivalente) **sul testo del nome**, mantenendo il layout della riga invariato rispetto alle altre.
- Assicurati che lo stack di font copra latino esteso, cirillico, greco, arabo, ebraico e CJK con pesi coerenti (es. aggiungi fallback di sistema tipo `"Noto Sans", "Noto Sans SC", "Noto Sans JP", "Noto Sans KR", "Noto Sans Arabic", "Noto Sans Hebrew", system-ui`). Verifica che 한국어 non appaia con un peso diverso dalle altre voci.

### 8. Interazione
- Il tocco su una lingua la applica subito, mostra la spunta e **chiude il pannello dopo ~200ms**. Nessun pulsante "Conferma".
- All'apertura, se la lingua corrente non è tra le Suggerite visibili, la lista scorre fino a mostrarla.
- Il pannello si apre a ~90% dell'altezza dello schermo; si chiude con la ✕, con il tap fuori e con il drag verso il basso (se già supportato dal bottom sheet esistente).
- Accessibilità: ogni riga è un pulsante con etichetta accessibile ("Deutsch, Tedesco"), stato `selected`/`aria-checked` sulla lingua attiva, attributo `lang` sul nome nativo, focus gestito correttamente all'apertura e alla chiusura.

## Criteri di accettazione
- [ ] Header con titolo localizzato + "Language", chiudi, ricerca fissa.
- [ ] Ricerca funzionante per nome nativo / tradotto / inglese / codice, insensibile a maiuscole e diacritici.
- [ ] Sezione Suggerite con max 3 card deduplicate secondo le regole sopra.
- [ ] 5 gruppi geografici con intestazioni sticky e tradotte, configurati come dati.
- [ ] Righe di lista con badge, nome nativo e nome tradotto.
- [ ] Nessuna bandiera per en/ar/he; nessuna bandiera del Pakistan.
- [ ] Arabo ed ebraico renderizzati RTL; font coerenti per tutte le scritture.
- [ ] Selezione immediata con chiusura automatica; scroll alla lingua attiva all'apertura.
- [ ] Nessuna regressione nel cambio lingua del resto del menu.
- [ ] Verifica visiva su viewport mobile (~390×844) in almeno: italiano, nederlands, العربية, 日本語. Se possibile allega screenshot.

## Riepilogo finale richiesto
Al termine elenca: file modificati, chiavi i18n aggiunte, eventuali traduzioni incerte (con fallback usato), scelta fatta sui badge (bandiere + badge neutri oppure solo badge).
