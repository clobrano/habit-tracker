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
- `xp`: XP earned for each completed day in a streak, see [How XP works](#how-xp-works). Default 10. A negative number makes it a habit to avoid.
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

Here checking a day logs a slip. Each slip costs XP, and the streak counts the clean days since the last one. Without `start`, clean days are counted from the first slip.

### How XP works

**You earn XP for the days you do a habit while its streak is alive.**

- The streak is the one shown in the grid. It stays alive as long as you miss no more than `maxGap` days in a row.
- The first day of a streak earns nothing by itself. When you do the habit again within `maxGap`, the streak is valid: you get the XP for both days.
- From then on, every day you do the habit earns its `xp` right away.
- Days you skip never earn XP, even when `maxGap` allows them.
- If you miss more than `maxGap` days, the streak ends. You keep the XP you earned, but the next day you do the habit is a first day again.

For example, with `maxGap: 2` and `xp: 10`:

| Day | What happens | XP | Total |
|---|---|---|---|
| 1 | Done, a streak begins | 0 for now | 0 |
| 2, 3 | Skipped, within `maxGap` | 0 | 0 |
| 4 | Done, the streak is valid | +20 (days 1 and 4) | 20 |
| 5 | Done | +10 | 30 |
| 6, 7, 8 | Skipped, `maxGap` exceeded: the streak ends | 0 | 30 |
| 9 | Done, a new streak begins | 0 for now | 30 |
| 10 | Done, the streak is valid | +20 (days 9 and 10) | 50 |

**Habits to avoid** work the other way round: every slip costs XP, streak or not, and clean days earn none. The total never goes below zero.

**Levels** depend on the total XP of all habits:

| Level | 2 | 3 | 4 | 5 | 6 | 10 |
|---|---|---|---|---|---|---|
| Total XP | 100 | 300 | 600 | 1,000 | 1,500 | 4,500 |

XP, levels and statistics are computed from `entries` every time and never stored. If you change `xp` or `maxGap`, or edit past days, the whole history is recalculated.

## Tests

    node --test test.js

## Releases

Create a tag with the version number, three numbers without a `v`:

    git tag 1.4.0 && git push origin 1.4.0

Or create a release with a new tag on the GitHub website, without attaching files.

GitHub Actions runs the tests, writes the version in the published manifest and uploads the files BRAT needs.

## Origin and license

Started as a fork of [Habit Tracker 21](https://github.com/zincplusplus/habit-tracker). It keeps its `entries` format and the idea of `maxGap`; the code was rewritten from scratch. GPL-3.0, see `LICENSE`.
