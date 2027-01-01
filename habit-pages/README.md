# Habit Pages

Plugin Obsidian per le abitudini: griglia con tutte le abitudini insieme e, nella pagina di ciascuna, heatmap anno per anno e statistiche.

## Installazione

Copia `main.js`, `manifest.json` e `styles.css` in `<vault>/.obsidian/plugins/habit-pages/`, riavvia Obsidian e attiva **Habit Pages** nei plugin della community. Nelle impostazioni indica la cartella delle abitudini (predefinita: `Habits`).

## Uso

Griglia, in una nota **fuori** dalla cartella delle abitudini:

    ```habits
    ```

Il numero di giorni si adatta alla larghezza. Per fissarlo: `days: 21`.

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
