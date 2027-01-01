# Habit Pages

An Obsidian plugin for habits: one grid with all of them and, in each habit's page, a yearly heatmap and statistics.

<img src="screenshots/preview.png" alt="Habit grid and running statistics, with sample data" width="390">

## Installation

With [BRAT](https://github.com/TfTHacker/obsidian42-brat): **Add beta plugin**, then `clobrano/habit-tracker`.

By hand: copy `main.js`, `manifest.json` and `styles.css` to `<vault>/.obsidian/plugins/habit-pages/`.

Enable **Habit Pages** in the community plugins, then pick your habits folder in its settings (default: `Habits`).

## Usage

The calendar icon in the ribbon, or the **Open habits** command, opens the grid in a tab.

To show the grid in a note, **outside** the habits folder:

    ```habits
    ```

It shows as many days as fit and scrolls back to the first entry, by dragging or with the ‹ › arrows. Tap a day to check it off; press and hold (or right-click) to add a value such as `5km 28min`.

`habittracker` blocks from Habit Tracker 21 work unchanged, with `path`, `daysToShow`, `firstDisplayedDate`, `lastDisplayedDate`, `color` and `showStreaks`. A `path` in the block takes precedence over the folder in the settings. If Habit Tracker 21 is enabled, it keeps handling them.

To show the statistics in a habit's page:

    ```habit-stats
    ```

The block uses the habit of the page it is in. In other notes, write the habit's name, and use `show` to choose what to display and in which order:

    ```habit-stats
    Running
    show: heatmap, medals
    ```

Sections: `today`, `cards`, `medals`, `heatmap`, `months`, `values`. Without `show`, all of them are displayed.

The **Add statistics to existing habits** command inserts the block in every page that lacks it.

## Data

One file per habit; the file name is the title.

    ---
    maxGap: 3
    xp: 20
    entries:
      - 2027-01-01
      - 2027-01-03
    entryValues:
      2027-01-03: 5km 28min
    ---

- `maxGap`: missed days that do not break a streak. Default 0.
- `xp`: XP earned for each completed day in a streak. Default 10. A negative number makes it a habit to avoid.
- `start`: only for habits to avoid, the date clean days are counted from.
- `color`: optional CSS color.
- `entries`: same format as Habit Tracker 21.
- `entryValues`: optional, created only when you add a value.

### Habits to avoid

    ---
    xp: -20
    start: 2027-01-01
    entries: []
    ---

Here checking a day logs a slip. Each slip costs XP, and the streak counts the clean days since the last one. Without `start`, clean days are counted from the first slip. Total XP never goes below zero.

### XP

Days earn XP only inside a streak, the same one shown in the grid, `maxGap` included. An isolated day earns nothing; as soon as the next one is linked to it, both count, and so does every day added later. After a break, the first day earns nothing again until the streak restarts. XP from past streaks is kept. Slips always cost XP.

XP, levels and statistics are computed from this data and never stored, so changing `xp` also applies to past days. Level *n* is reached at 50 × *n* × (*n* − 1) XP: 100, 300, 600, 1000 and so on.

## Tests

    node --test test.js

## Releases

Create a tag with the version number, three numbers without a `v`:

    git tag 1.4.0 && git push origin 1.4.0

Or create a release with a new tag on the GitHub website, without attaching files.

GitHub Actions runs the tests, writes the version in the published manifest and uploads the files BRAT needs.

## Origin and license

Started as a fork of [Habit Tracker 21](https://github.com/zincplusplus/habit-tracker). It keeps its `entries` format and the idea of `maxGap`; the code was rewritten from scratch. GPL-3.0, see `LICENSE`.
