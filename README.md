# Habit Pages

Plugin Obsidian per le abitudini: griglia con tutte le abitudini insieme e, nella pagina di ciascuna, heatmap anno per anno e statistiche.

<img src="screenshots/anteprima.png" alt="Griglia delle abitudini e statistiche della corsa, con dati di esempio" width="390">

## Installazione

Con [BRAT](https://github.com/TfTHacker/obsidian42-brat): **Add beta plugin** e poi `clobrano/habit-tracker`.

A mano: copia `main.js`, `manifest.json` e `styles.css` in `<vault>/.obsidian/plugins/habit-pages/`.

Attiva **Habit Pages** nei plugin della community e, nelle impostazioni, scegli dal menu la cartella delle abitudini (predefinita: `Habits`).

## Uso

L'icona col calendario nella barra laterale, o il comando **Apri le abitudini**, apre la griglia in una scheda.

Griglia in una nota, **fuori** dalla cartella delle abitudini:

    ```habits
    ```

Mostra i giorni che entrano nella larghezza e scorre all'indietro fino alla prima spunta, trascinando o con le frecce ‹ ›.

I blocchi `habittracker` di Habit Tracker 21 funzionano senza modifiche, con `path`, `daysToShow`, `firstDisplayedDate`, `lastDisplayedDate`, `color` e `showStreaks`. Se Habit Tracker 21 è attivo, continua a gestirli lui.

Statistiche, nella pagina di un'abitudine:

    ```habit-stats
    ```

Il blocco usa l'abitudine della pagina in cui si trova. In altre note scrivi il nome, e con `show` scegli cosa mostrare e in che ordine:

    ```habit-stats
    Corsa
    show: heatmap, medaglie
    ```

Sezioni: `oggi`, `riquadri`, `medaglie`, `heatmap`, `mesi`, `valori`. Senza `show` si vedono tutte.

Il comando **Aggiungi le statistiche alle abitudini esistenti** inserisce il blocco in tutte le pagine che non lo hanno.

## Dati

Un file per abitudine; il nome del file è il titolo.

    ---
    maxGap: 3
    entries:
      - 2027-01-01
      - 2027-01-03
    entryValues:
      2027-01-03: 5km 28min
    ---

- `maxGap`: giorni saltati che non interrompono la serie.
- `entries`: stesso formato di Habit Tracker 21.
- `entryValues`: facoltativo, creato solo quando aggiungi un valore.

XP, livelli e statistiche sono calcolati dai dati e non vengono salvati. Ogni giorno fatto vale 10 XP.

## Test

    node --test test.js

## Release

Crea un tag con il numero di versione, tre numeri senza `v`. Da terminale:

    git tag 0.1.1 && git push origin 0.1.1

Oppure dal sito di GitHub, creando una release con un tag nuovo, senza allegare file.

GitHub Actions esegue i test, scrive la versione nel manifest pubblicato e carica i file che servono a BRAT.

## Origine e licenza

Nato come fork di [Habit Tracker 21](https://github.com/zincplusplus/habit-tracker), di cui conserva il formato di `entries` e l'idea di `maxGap`. Il codice è riscritto da zero. Licenza GPL-3.0, vedi `LICENSE`.
