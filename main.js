"use strict";
const {
  Plugin, PluginSettingTab, Setting, Modal, Notice, MarkdownRenderChild, ItemView, normalizePath,
} = require("obsidian");

/* ------------------------------------------------------------------ *
 * Logica pura (nessuna dipendenza da Obsidian, coperta da test.js)
 * ------------------------------------------------------------------ */

const XP_PER_ENTRY = 10;
const MEDALS = [[7, "🥉"], [30, "🥈"], [100, "🥇"]];
const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const WEEKDAYS = ["D", "L", "M", "M", "G", "V", "S"];
// Le date sono stringhe YYYY-MM-DD; i calcoli usano giorni interi, così l'ora legale non conta.
const toDay = (s) => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
const fromDay = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const weekday = (n) => (((n + 4) % 7) + 7) % 7; // 0 = domenica
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && fromDay(toDay(s)) === s;
function todayStr(d = new Date()) {
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const fold = (s) => s.normalize("NFC").toLowerCase();
const cleanValue = (s) => String(s || "").replace(/\s+/g, " ").trim();
const isMap = (x) => !!x && typeof x === "object" && !Array.isArray(x);

/** Frontmatter -> Map(data -> valore). `entries` ha lo stesso formato di Habit Tracker 21. */
function readDays(fm) {
  const list = Array.isArray(fm?.entries) ? fm.entries : typeof fm?.entries === "string" ? [fm.entries] : [];
  const values = isMap(fm?.entryValues) ? fm.entryValues : {};
  const dates = [...new Set(list.map((x) => String(x).trim()))].filter(isDate).sort();
  return new Map(dates.map((d) => [d, cleanValue(values[d])]));
}

/** Modifica il frontmatter: value = stringa segna il giorno, null lo toglie. Il resto non cambia. */
function writeDay(fm, date, value) {
  let list = fm.entries;
  if (list === undefined || list === null || list === "") list = [];
  else if (typeof list === "string") list = [list];
  else if (!Array.isArray(list)) throw new Error("entries non è un elenco di date");
  const has = list.some((x) => String(x).trim() === date);
  if (value === null) list = list.filter((x) => String(x).trim() !== date);
  else if (!has) {
    const at = list.findIndex((x) => String(x).trim() > date);
    list = at < 0 ? [...list, date] : [...list.slice(0, at), date, ...list.slice(at)];
  }
  fm.entries = list;

  const text = value === null ? "" : cleanValue(value);
  if (fm.entryValues && !isMap(fm.entryValues)) throw new Error("entryValues non è valido");
  const values = { ...(fm.entryValues || {}) };
  if (text) values[date] = text; else delete values[date];
  if (Object.keys(values).length) fm.entryValues = values; else delete fm.entryValues;
}

/** Inserisce il blocco delle statistiche subito dopo il frontmatter, se manca. */
function addStatsBlock(text) {
  if (/^```habit-stats/m.test(text)) return text;
  const fm = /^---\r?\n[\s\S]*?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const head = fm ? fm[0].replace(/\n?$/, "\n") : "";
  const body = fm ? text.slice(fm[0].length) : text;
  return head + "```habit-stats\n```\n" + (body.trim() ? "\n" + body.replace(/^(\r?\n)+/, "") : "");
}

/** Serie: fino a maxGap giorni saltati non la interrompono, ma contano solo i giorni fatti. */
function streaks(dates, maxGap, today) {
  const t = toDay(today);
  const days = [...dates].map(toDay).filter((d) => d <= t).sort((a, b) => a - b);
  const runs = [];
  for (const d of days) {
    const last = runs[runs.length - 1];
    if (last && d - last.end - 1 <= maxGap) { last.end = d; last.count++; }
    else runs.push({ start: d, end: d, count: 1 });
  }
  const last = runs[runs.length - 1];
  const alive = !!last && t - last.end - 1 <= maxGap;
  return {
    runs,
    current: alive ? last.count : 0,
    record: runs.reduce((m, r) => Math.max(m, r.count), 0),
    // Ultimo giorno utile: se non la fai oggi, la serie finisce.
    dueToday: alive && t - last.end - 1 === maxGap && last.end !== t,
  };
}

/** "5,2km 28min" -> Map(km -> 5.2, min -> 28). "3x8" viene ignorato. */
function parseValue(value) {
  const out = new Map();
  const num = (s) => parseFloat(s.replace(",", "."));
  if (/^\d+(?:[.,]\d+)?$/.test(value)) return out.set("", num(value));
  const text = value.replace(/\d+\s*[x×]\s*\d+/gi, " ");
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*(\p{L}+|%)/gu)) {
    const unit = m[2].toLowerCase();
    out.set(unit, (out.get(unit) || 0) + num(m[1]));
  }
  return out;
}

function valueStats(days, today) {
  const stats = new Map();
  for (const [date, value] of days) {
    if (date > today) continue;
    for (const [unit, n] of parseValue(value)) {
      const s = stats.get(unit) || { unit, days: 0, month: 0, year: 0, total: 0, best: 0, bestDate: "" };
      s.days++;
      s.total += n;
      if (date.slice(0, 4) === today.slice(0, 4)) s.year += n;
      if (date.slice(0, 7) === today.slice(0, 7)) s.month += n;
      if (n > s.best) { s.best = n; s.bestDate = date; }
      stats.set(unit, s);
    }
  }
  return [...stats.values()].sort((a, b) => b.days - a.days);
}

/** Livello n raggiunto a 50·n·(n-1) XP: 0, 100, 300, 600, 1000... */
function levelFor(xp) {
  const at = (n) => 50 * n * (n - 1);
  let level = 1;
  while (xp >= at(level + 1)) level++;
  return { level, xp, into: xp - at(level), need: at(level + 1) - at(level) };
}

/** Intensità 1-4 per la heatmap, in base all'unità più usata nel periodo. */
function heatLevels(days, from, to) {
  const inRange = [...days].filter(([d]) => d >= from && d <= to);
  const counts = new Map();
  const parsed = inRange.map(([d, v]) => [d, parseValue(v)]);
  for (const [, p] of parsed) for (const u of p.keys()) counts.set(u, (counts.get(u) || 0) + 1);
  const unit = [...counts].sort((a, b) => b[1] - a[1]).map((x) => x[0])[0];
  const out = new Map();
  if (unit === undefined) { for (const [d] of inRange) out.set(d, 4); return out; }
  const max = Math.max(...parsed.map(([, p]) => p.get(unit) || 0));
  for (const [d, p] of parsed) {
    const n = p.get(unit);
    out.set(d, n && max ? Math.max(1, Math.ceil((n / max) * 4)) : 1);
  }
  return out;
}

const SECTIONS = ["oggi", "riquadri", "medaglie", "heatmap", "mesi", "valori"];

/** Testo del blocco habit-stats: una riga col nome e una riga "show:", entrambe facoltative. */
function parseStatsSource(src) {
  let name = "";
  let asked = [];
  for (const line of src.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^show\s*:\s*(.*)$/i.exec(line);
    if (m) asked = m[1].split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
    else if (!name) name = line;
  }
  return {
    name,
    show: asked.length ? [...new Set(asked)].filter((x) => SECTIONS.includes(x)) : SECTIONS,
    unknown: asked.filter((x) => !SECTIONS.includes(x)),
  };
}

/** Blocco habits: "days: 21". */
function parseGridSource(src) {
  const m = /^\s*days\s*:\s*(\d+)/m.exec(src);
  return { days: m ? Math.min(366, Math.max(1, +m[1])) : 0 };
}

/** Blocco habittracker di Habit Tracker 21: JSON con le stesse opzioni. */
function parseLegacySource(src) {
  const o = src.trim() ? JSON.parse(src) : {};
  const date = (x) => (isDate(String(x || "")) ? String(x) : "");
  const first = date(o.firstDisplayedDate);
  const last = date(o.lastDisplayedDate);
  return {
    path: typeof o.path === "string" ? o.path.trim() : "",
    days: Math.min(366, Math.max(0, Math.floor(Number(o.daysToShow)) || 0)),
    first: first && last && first > last ? "" : first,
    last,
    color: typeof o.color === "string" ? o.color : "",
    hideStreaks: o.showStreaks === false,
  };
}

const fmt = (n) => (Math.round(n * 10) / 10).toLocaleString("it-IT");
const fmtDate = (s) => `${+s.slice(8)} ${MONTHS[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`;
const plural = (n) => (n === 1 ? "1 giorno" : `${n} giorni`);

/* ------------------------------------------------------------------ *
 * Plugin
 * ------------------------------------------------------------------ */

const VIEW_TYPE = "habit-pages";
const DEFAULTS = { folder: "Habits", hideEntries: true };

class HabitPagesPlugin extends Plugin {
  async onload() {
    this.settings = Object.assign({}, DEFAULTS, await this.loadData());
    this.blocks = new Set();
    this.queue = Promise.resolve();

    this.registerMarkdownCodeBlockProcessor("habits", (src, el, ctx) => {
      ctx.addChild(new GridBlock(el, this, parseGridSource(src)));
    });
    this.registerLegacyBlock();
    this.registerView(VIEW_TYPE, (leaf) => new HabitsView(leaf, this));
    this.addRibbonIcon("calendar-check", "Apri le abitudini", () => this.openView());
    this.addCommand({ id: "open", name: "Apri le abitudini", callback: () => this.openView() });
    this.registerMarkdownCodeBlockProcessor("habit-stats", (src, el, ctx) => {
      ctx.addChild(new StatsBlock(el, this, src, ctx.sourcePath));
    });
    this.addCommand({ id: "new-habit", name: "Nuova abitudine", callback: () => new NewHabitModal(this).open() });
    this.addCommand({ id: "add-stats", name: "Aggiungi le statistiche alle abitudini esistenti", callback: () => this.addStats() });
    this.applyHide();
    this.addSettingTab(new HabitSettings(this));

    const touched = (file) => this.changed(file.path);
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(this.app.vault.on("create", touched));
      this.registerEvent(this.app.vault.on("delete", touched));
      this.registerEvent(this.app.vault.on("rename", (file, oldPath) => {
        this.changed(file.path);
        this.changed(oldPath);
      }));
      this.registerEvent(this.app.metadataCache.on("changed", touched));
      this.invalidate();
    });

    this.day = todayStr();
    const checkDay = () => {
      if (this.day !== todayStr()) { this.day = todayStr(); this.invalidate(); }
    };
    this.registerInterval(window.setInterval(checkDay, 30000));
    this.registerDomEvent(document, "visibilitychange", checkDay);
  }

  onunload() {
    window.clearTimeout(this.timer);
    document.body.classList.remove("hp-hide-entries");
  }
  applyHide() { document.body.classList.toggle("hp-hide-entries", this.settings.hideEntries); }

  get folder() { return normalizePath(this.settings.folder || DEFAULTS.folder); }
  parentOf(path) { return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "/"; }

  /** `scope` è una cartella (solo i file diretti) o un singolo file, con o senza .md. */
  inScope(path, scope) {
    return path.endsWith(".md") && (this.parentOf(path) === scope || path === scope || path === `${scope}.md`);
  }
  changed(path) { if ([...this.blocks].some((b) => b.watches(path))) this.invalidate(); }

  /** I blocchi di Habit Tracker 21 continuano a funzionare, se quel plugin non è attivo. */
  registerLegacyBlock() {
    if (this.app.plugins?.enabledPlugins?.has("habit-tracker-21")) return;
    try {
      this.registerMarkdownCodeBlockProcessor("habittracker", (src, el, ctx) => {
        let opts;
        try { opts = parseLegacySource(src); } catch (e) {
          el.createDiv({ cls: "hp" }).createDiv({ cls: "hp-warn", text: `Il blocco habittracker non è JSON valido: ${e.message}` });
          return;
        }
        ctx.addChild(new GridBlock(el, this, opts));
      });
    } catch (e) {
      console.warn("Habit Pages: blocco habittracker già gestito da un altro plugin", e);
    }
  }

  async openView() {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = workspace.getLeaf(true);
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    workspace.revealLeaf(leaf);
  }

  invalidate() {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.blocks.forEach((b) => b.draw()), 50);
  }

  /** I dati vengono dalla cache dei metadati di Obsidian: nessun file da rileggere. */
  habits(scope = this.folder) {
    return this.app.vault.getMarkdownFiles()
      .filter((f) => this.inScope(f.path, scope) && !f.basename.startsWith("_"))
      .map((file) => this.habit(file))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  habit(file) {
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    const gap = Math.floor(Number(fm?.maxGap));
    return {
      file,
      name: file.basename,
      maxGap: gap > 0 ? gap : 0,
      color: typeof fm?.color === "string" ? fm.color : "",
      days: readDays(fm),
    };
  }

  /** Le scritture sono in coda: due tocchi veloci non si sovrascrivono. */
  set(file, date, value) {
    this.queue = this.queue
      .then(() => this.app.fileManager.processFrontMatter(file, (fm) => writeDay(fm, date, value)))
      .catch((e) => {
        console.error("Habit Pages", e);
        new Notice(`Habit Pages: modifica non salvata (${e.message})`);
        this.invalidate();
      });
    return this.queue;
  }

  async addStats() {
    let n = 0;
    for (const { file } of this.habits()) {
      await this.app.vault.process(file, (text) => {
        const next = addStatsBlock(text);
        if (next !== text) n++;
        return next;
      });
    }
    new Notice(`Statistiche aggiunte a ${n} ${n === 1 ? "pagina" : "pagine"}.`);
  }

  async createHabit(name, maxGap, folder) {
    if (folder !== "/" && !this.app.vault.getAbstractFileByPath(folder)) {
      await this.app.vault.createFolder(folder);
    }
    const body = `---\nmaxGap: ${maxGap}\nentries: []\n---\n\`\`\`habit-stats\n\`\`\`\n\n## Note\n`;
    return this.app.vault.create(normalizePath(`${folder}/${name}.md`), body);
  }
}

/* ------------------------------------------------------------------ *
 * Blocchi
 * ------------------------------------------------------------------ */

/**
 * Imposta lo scorrimento quando il blocco ha una larghezza (Obsidian lo disegna prima di inserirlo
 * nella pagina) e lo ripristina se cambia, per esempio ruotando il telefono.
 * In block.scrollPos resta solo la posizione scelta a mano.
 */
function keepScroll(el, block, initial, onMove = () => {}) {
  let width = 0;
  let auto = 0;
  new ResizeObserver(() => {
    if (!el.clientWidth || el.clientWidth === width) return;
    width = el.clientWidth;
    el.scrollLeft = block.scrollPos ?? initial();
    auto = el.scrollLeft;
    onMove();
  }).observe(el);
  el.onscroll = () => {
    if (el.clientWidth !== width) return;
    block.scrollPos = Math.abs(el.scrollLeft - auto) > 1 || block.scrollPos != null ? el.scrollLeft : null;
    onMove();
  };
}

class Block extends MarkdownRenderChild {
  constructor(el, plugin) { super(el); this.plugin = plugin; }
  onload() { this.plugin.blocks.add(this); this.draw(); }
  onunload() { this.plugin.blocks.delete(this); }
  draw() {
    this.containerEl.empty();
    this.render(this.containerEl.createDiv({ cls: "hp" }));
  }
}

class GridBlock extends Block {
  constructor(el, plugin, opts) {
    super(el, plugin);
    this.opts = opts;
    this.days = opts.days || (opts.first ? 1 : 0); // 0 = quanti ne stanno
  }
  get scope() { return this.opts.path ? normalizePath(this.opts.path) : this.plugin.folder; }
  watches(path) { return this.plugin.inScope(path, this.scope); }
  onload() {
    super.onload();
    this.observer = new ResizeObserver(() => {
      if (!this.days && this.columns() !== this.drawn) this.draw();
    });
    this.observer.observe(this.containerEl);
  }
  onunload() { this.observer.disconnect(); super.onunload(); }

  /** Quanti giorni stanno nella larghezza disponibile, senza scorrere. */
  columns(visible = false) {
    if (this.days && !visible) return this.days;
    const w = this.containerEl.clientWidth;
    if (!w) return 7;
    return Math.max(5, Math.min(31, Math.floor((w - Math.min(180, w * 0.27) - 48) / 30)));
  }

  render(root) {
    const habits = this.plugin.habits(this.scope);
    const today = todayStr();
    const t = toDay(today);
    this.drawn = this.columns();
    const last = this.opts.last ? toDay(this.opts.last) : t;
    // Si parte da un paio di mesi e si aggiungono giorni scorrendo, fino alla prima spunta.
    const fixed = !!this.opts.first;
    const oldest = habits.reduce((m, h) => Math.min(m, toDay([...h.days.keys()][0] || today)), t);
    const history = Math.max(last - oldest + 1, 60, this.drawn);
    this.span = Math.min(history, Math.max(this.span || 0, 60, this.drawn));
    const n = fixed ? Math.min(366, Math.max(1, last - toDay(this.opts.first) + 1)) : this.span;
    const from = last - n + 1;
    if (this.opts.color) root.style.setProperty("--hp-accent", this.opts.color);
    if (this.opts.hideStreaks) root.addClass("hp-no-streaks");

    if (!habits.length) {
      root.createEl("p", { text: `Nessuna abitudine in "${this.scope}".` });
      this.addButton(root);
      return;
    }

    const done = habits.filter((h) => h.days.has(today)).length;
    const lv = levelFor(habits.reduce((n, h) => n + h.days.size, 0) * XP_PER_ENTRY);
    const head = root.createDiv({ cls: "hp-head" });
    head.createSpan({ cls: "hp-level", text: `Livello ${lv.level}` });
    const bar = head.createDiv({ cls: "hp-bar", attr: { "aria-label": `${lv.into} di ${lv.need} XP` } });
    bar.createDiv({ cls: "hp-bar-fill" }).style.width = `${(lv.into / lv.need) * 100}%`;
    head.createSpan({ cls: "hp-muted", text: `${lv.into}/${lv.need} XP` });
    head.createSpan({
      cls: "hp-today" + (done === habits.length ? " is-complete" : ""),
      text: `Oggi ${done}/${habits.length}${done === habits.length ? " 🎉" : ""}`,
    });

    const scroll = root.createDiv({ cls: "hp-scroll" });
    const grid = scroll.createDiv({ cls: "hp-grid" });
    grid.style.gridTemplateColumns = `${Math.max(90, Math.min(180, (this.containerEl.clientWidth || 358) - this.columns(true) * 30 - 48))}px repeat(${n}, 30px) 48px`;
    const corner = grid.createDiv({ cls: "hp-name hp-corner" });
    const page = (dir) => scroll.scrollBy({ left: dir * Math.max(30, Math.floor((scroll.clientWidth - corner.offsetWidth - 48) / 30) * 30), behavior: "smooth" });
    corner.createEl("button", { text: "‹", attr: { "aria-label": "Giorni precedenti" } }).onclick = () => page(-1);
    const month = corner.createSpan({ cls: "hp-muted" });
    corner.createEl("button", { text: "›", attr: { "aria-label": "Giorni successivi" } }).onclick = () => page(1);
    for (let d = from; d <= last; d++) {
      const c = grid.createDiv({ cls: "hp-dayhead" + (d === t ? " is-today" : "") });
      c.createDiv({ text: WEEKDAYS[weekday(d)] });
      c.createDiv({ text: String(+fromDay(d).slice(8)) });
    }
    grid.createDiv({ cls: "hp-end" });

    for (const h of habits) {
      const days = h.days;
      const s = streaks(days.keys(), h.maxGap, today);
      const name = grid.createEl("a", { cls: "hp-name", text: h.name, attr: { "aria-label": h.name } });
      name.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.plugin.app.workspace.getLeaf(e.ctrlKey || e.metaKey).openFile(h.file);
      };
      for (let d = from; d <= last; d++) this.cell(grid, h, days, s, d, t);
      grid.createDiv({
        cls: "hp-streak" + (s.dueToday ? " is-due" : ""),
        text: s.current ? `${s.dueToday ? "⏳" : "🔥"}${s.current}` : "",
        attr: { "aria-label": s.dueToday ? "Da fare oggi per non perdere la serie" : `Serie: ${s.current}` },
      });
    }
    // Si apre sui giorni più recenti; dopo una spunta resta dov'era.
    // Il mese mostrato è quello dell'ultimo giorno visibile.
    const showMonth = () => {
      const hidden = Math.round((scroll.scrollWidth - scroll.clientWidth - scroll.scrollLeft) / 30);
      const date = fromDay(Math.max(from, last - Math.max(0, hidden)));
      month.setText(`${MONTHS[+date.slice(5, 7) - 1]} ${date.slice(2, 4)}`);
    };
    let idle = null;
    keepScroll(scroll, this, () => scroll.scrollWidth, () => {
      showMonth();
      // I giorni più vecchi si aggiungono a scorrimento finito, per non interromperlo.
      window.clearTimeout(idle);
      if (fixed || n >= history || scroll.scrollLeft > 300) return;
      idle = window.setTimeout(() => {
        if (!scroll.isConnected) return;
        const span = Math.min(history, n + 90);
        this.scrollPos = scroll.scrollLeft + (span - n) * 30;
        this.span = span;
        this.draw();
      }, 150);
    });

    const foot = root.createDiv({ cls: "hp-foot" });
    foot.createSpan({ cls: "hp-muted", text: "Tocca per spuntare, tieni premuto per aggiungere un valore." });
    this.addButton(foot);
  }

  cell(grid, h, days, s, d, t) {
    const color = h.color && !this.opts.color ? h.color : "";
    const date = fromDay(d);
    const isDone = days.has(date);
    const run = s.runs.find((r) => d >= r.start && d <= r.end);
    const value = days.get(date);
    const cls = ["hp-cell"];
    if (isDone) cls.push("is-done");
    else if (run) cls.push("is-gap");
    if (run && d > run.start) cls.push("join-left");
    if (run && d < run.end) cls.push("join-right");
    if (d === t) cls.push("is-today");
    if (value) cls.push("has-value");
    const label = `${h.name}, ${fmtDate(date)}: ${isDone ? value || "fatto" : "non fatto"}`;
    const el = grid.createEl("button", { cls: cls.join(" "), attr: { "aria-label": label, "aria-pressed": String(isDone) } });
    el.createSpan({ cls: "hp-dot" });
    if (color) el.style.setProperty("--hp-accent", color);
    if (d > t) { el.disabled = true; return; }

    const edit = () => new EntryModal(this.plugin, h.file, date, isDone, value).open();
    let timer = null;
    let long = false;
    const cancel = () => { window.clearTimeout(timer); timer = null; };
    el.onpointerdown = (e) => {
      if (e.button) return;
      long = false;
      timer = window.setTimeout(() => { long = true; edit(); }, 500);
    };
    el.onpointerup = el.onpointerleave = el.onpointercancel = cancel;
    el.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancel();
      if (!long) { long = true; edit(); }
    };
    el.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (long) { long = false; return; }
      // Una spunta con un valore non si cancella con un tocco: si passa dalla finestra.
      if (isDone && value) { edit(); return; }
      el.classList.toggle("is-done", !isDone);
      el.disabled = true;
      this.plugin.set(h.file, date, isDone ? null : "").then(() => { el.disabled = false; });
    };
  }

  addButton(parent) {
    const file = this.plugin.app.vault.getMarkdownFiles().find((f) => f.path === this.scope || f.path === `${this.scope}.md`);
    if (file) return; // il blocco mostra una sola abitudine
    parent.createEl("button", { cls: "hp-add", text: "+ Abitudine" }).onclick = () => new NewHabitModal(this.plugin, this.scope).open();
  }
}

/** La griglia in una scheda propria, senza bisogno di una nota. */
class HabitsView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; }
  getViewType() { return VIEW_TYPE; }
  getDisplayText() { return "Abitudini"; }
  getIcon() { return "calendar-check"; }
  async onOpen() {
    this.contentEl.empty();
    this.addChild(new GridBlock(this.contentEl.createDiv(), this.plugin, {}));
  }
}

class StatsBlock extends Block {
  constructor(el, plugin, src, sourcePath) {
    super(el, plugin);
    const opts = parseStatsSource(src);
    this.show = opts.show;
    this.unknown = opts.unknown;
    this.name = opts.name;
    this.sourcePath = sourcePath;
  }
  watches(path) { return path === this.sourcePath || this.plugin.inScope(path, this.plugin.folder); }

  render(root) {
    // Senza nome vale la pagina in cui si trova, in qualunque cartella sia.
    const own = this.name ? null : this.plugin.app.vault.getMarkdownFiles().find((f) => f.path === this.sourcePath);
    const h = own ? this.plugin.habit(own) : this.plugin.habits().find((x) => fold(x.name) === fold(this.name));
    if (!h) {
      root.createDiv({ cls: "hp-warn", text: `"${this.name}" non è un'abitudine della cartella "${this.plugin.folder}".` });
      return;
    }
    if (h.color) root.style.setProperty("--hp-accent", h.color);
    if (this.unknown.length) {
      root.createDiv({ cls: "hp-warn", text: `show: "${this.unknown.join(", ")}" non esiste. Puoi usare: ${SECTIONS.join(", ")}.` });
    }
    const today = todayStr();
    const days = h.days;
    const past = [...days.keys()].filter((d) => d <= today);
    const s = streaks(past, h.maxGap, today);

    // Heatmap e mesi condividono l'anno: le frecce stanno sopra il primo dei due.
    const thisYear = +today.slice(0, 4);
    const first = Math.min(thisYear, ...past.map((d) => +d.slice(0, 4)));
    this.year = Math.max(first, Math.min(thisYear, this.year || thisYear));
    let hasNav = false;
    const nav = () => {
      if (!hasNav) this.yearNav(root, past, first, thisYear);
      hasNav = true;
    };
    const draw = {
      oggi: () => this.logButton(root, h, today),
      riquadri: () => this.cards(root, past, s, today),
      medaglie: () => this.medals(root, s),
      heatmap: () => { nav(); this.heatmap(root, h, days, today); },
      mesi: () => { nav(); this.months(root, past); },
      valori: () => this.values(root, days, today),
    };
    for (const section of this.show) draw[section]();
  }

  logButton(root, h, today) {
    const isDone = h.days.has(today);
    const value = h.days.get(today);
    root.createEl("button", {
      cls: "hp-log" + (isDone ? " is-done" : " mod-cta"),
      text: isDone ? `✓ Fatto oggi${value ? `: ${value}` : ""}` : "Registra oggi",
    }).onclick = () => new EntryModal(this.plugin, h.file, today, isDone, value).open();
  }

  cards(root, past, s, today) {
    const t = toDay(today);
    const between = (a, b) => past.filter((d) => toDay(d) > a && toDay(d) <= b).length;
    const last30 = between(t - 30, t);
    const diff = last30 - between(t - 60, t - 30);
    const cards = root.createDiv({ cls: "hp-cards" });
    const card = (label, value, note) => {
      const c = cards.createDiv({ cls: "hp-card" });
      c.createDiv({ cls: "hp-card-value", text: value });
      c.createDiv({ cls: "hp-muted", text: label });
      if (note) c.createDiv({ cls: "hp-card-note", text: note });
    };
    card("serie attuale", `🔥 ${s.current}`, s.dueToday ? "⏳ da fare oggi" : "");
    card("serie record", `🏆 ${s.record}`);
    card("ultimi 30 giorni", String(last30), diff ? `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)} sui 30 prima` : "");
    card("in totale", String(past.length), past.length ? `dal ${fmtDate(past[0])}` : "");
  }

  medals(root, s) {
    const box = root.createDiv({ cls: "hp-medals" });
    for (const [goal, icon] of MEDALS) {
      const won = s.record >= goal;
      box.createSpan({ cls: "hp-medal" + (won ? " is-won" : ""), text: `${icon} ${goal}`, attr: { "aria-label": won ? "Ottenuta" : `Serie di ${plural(goal)}` } });
    }
  }

  yearNav(root, past, first, thisYear) {
    const nav = root.createDiv({ cls: "hp-year" });
    const go = (label, text, delta, off) => {
      const b = nav.createEl("button", { text, attr: { "aria-label": label } });
      b.disabled = off;
      b.onclick = () => { this.year += delta; this.scrollPos = null; this.draw(); };
    };
    go("Anno precedente", "‹", -1, this.year <= first);
    nav.createEl("strong", { text: String(this.year) });
    go("Anno successivo", "›", 1, this.year >= thisYear);
    nav.createSpan({ cls: "hp-muted", text: plural(past.filter((d) => d.startsWith(`${this.year}-`)).length) });
  }

  heatmap(root, h, days, today) {
    const t = toDay(today);
    const year = this.year;
    const start = toDay(`${year}-01-01`);
    const end = toDay(`${year}-12-31`);

    const offset = (weekday(start) + 6) % 7; // settimane da lunedì
    const col = (d) => Math.floor((d - start + offset) / 7);
    const levels = heatLevels(days, fromDay(start), fromDay(end));

    const wrap = root.createDiv({ cls: "hp-heat-wrap" });
    const labels = wrap.createDiv({ cls: "hp-heat-labels" });
    for (const x of ["L", "", "M", "", "V", "", "D"]) labels.createDiv({ text: x });
    const scroll = wrap.createDiv({ cls: "hp-scroll" });
    const heat = scroll.createDiv({ cls: "hp-heat" });
    MONTHS.forEach((m, i) => {
      const el = heat.createDiv({ cls: "hp-heat-month", text: m });
      el.style.gridColumn = String(col(toDay(`${year}-${String(i + 1).padStart(2, "0")}-01`)) + 1);
    });
    for (let d = start; d <= end; d++) {
      const date = fromDay(d);
      const el = heat.createDiv({ cls: `hp-heat-cell l${levels.get(date) || 0}` });
      el.style.gridColumn = String(col(d) + 1);
      el.style.gridRow = String(((weekday(d) + 6) % 7) + 2);
      if (d > t) { el.classList.add("is-future"); continue; }
      if (date === today) el.classList.add("is-today");
      el.setAttribute("aria-label", `${fmtDate(date)}: ${days.has(date) ? days.get(date) || "fatto" : "non fatto"}`);
      el.onclick = () => new EntryModal(this.plugin, h.file, date, days.has(date), days.get(date)).open();
    }
    // L'anno in corso si apre su oggi, gli altri da gennaio; dopo una modifica la posizione resta.
    const isCurrent = t >= start && t <= end;
    keepScroll(scroll, this, () => (isCurrent ? (col(t) + 2) * 15 - scroll.clientWidth : 0));
  }

  months(root, past) {
    const counts = MONTHS.map((_, i) => {
      const prefix = `${this.year}-${String(i + 1).padStart(2, "0")}-`;
      return past.filter((d) => d.startsWith(prefix)).length;
    });
    const max = Math.max(1, ...counts);
    root.createDiv({ cls: "hp-title", text: `Giorni per mese, ${this.year}` });
    const box = root.createDiv({ cls: "hp-months" });
    counts.forEach((c, i) => {
      const m = box.createDiv({ cls: "hp-month" });
      m.createDiv({ cls: "hp-month-n", text: c ? String(c) : "" });
      m.createDiv({ cls: "hp-month-bar" }).style.height = `${(c / max) * 48}px`;
      m.createDiv({ cls: "hp-muted", text: MONTHS[i] });
    });
  }

  values(root, days, today) {
    const stats = valueStats(days, today);
    if (!stats.length) return;
    root.createDiv({ cls: "hp-title", text: "Valori" });
    const table = root.createEl("table", { cls: "hp-values" });
    const head = table.createEl("tr");
    for (const x of ["", "mese", "anno", "media", "record"]) head.createEl("th", { text: x });
    for (const s of stats) {
      const tr = table.createEl("tr");
      for (const x of [s.unit || "n.", fmt(s.month), fmt(s.year), fmt(s.total / s.days)]) tr.createEl("td", { text: x });
      tr.createEl("td", { text: fmt(s.best), attr: { "aria-label": fmtDate(s.bestDate) } });
    }
  }
}

/* ------------------------------------------------------------------ *
 * Finestre e impostazioni
 * ------------------------------------------------------------------ */

class EntryModal extends Modal {
  constructor(plugin, file, date, isDone, value) {
    super(plugin.app);
    Object.assign(this, { plugin, file, date, isDone, value: value || "" });
  }
  onOpen() {
    this.titleEl.setText(`${this.file.basename}, ${fmtDate(this.date)}`);
    const save = () => { this.close(); this.plugin.set(this.file, this.date, this.value); };
    new Setting(this.contentEl)
      .setName("Valore (facoltativo)")
      .setDesc("Per esempio: 5km 28min")
      .addText((text) => {
        text.setValue(this.value).onChange((v) => { this.value = v; });
        text.inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } });
        window.setTimeout(() => text.inputEl.focus(), 50);
      });
    const actions = new Setting(this.contentEl);
    if (this.isDone) {
      actions.addButton((b) => b.setButtonText("Togli").setWarning().onClick(() => {
        this.close();
        this.plugin.set(this.file, this.date, null);
      }));
    }
    actions.addButton((b) => b.setButtonText(this.isDone ? "Salva" : "Fatto").setCta().onClick(save));
  }
  onClose() { this.contentEl.empty(); }
}

class NewHabitModal extends Modal {
  constructor(plugin, folder = plugin.folder) { super(plugin.app); Object.assign(this, { plugin, folder, name: "", gap: 0 }); }
  onOpen() {
    this.titleEl.setText("Nuova abitudine");
    new Setting(this.contentEl).setName("Nome").addText((t) => {
      t.setPlaceholder("🏃 Corsa").onChange((v) => { this.name = v.trim(); });
    });
    new Setting(this.contentEl)
      .setName("Giorni di pausa ammessi (maxGap)")
      .setDesc("0 = ogni giorno, 3 = circa tre volte a settimana, 6 = una volta a settimana")
      .addText((t) => {
        t.inputEl.type = "number";
        t.inputEl.min = "0";
        t.setValue("0").onChange((v) => { this.gap = Math.max(0, Math.floor(Number(v)) || 0); });
      });
    new Setting(this.contentEl).addButton((b) => b.setButtonText("Crea").setCta().onClick(async () => {
      if (!this.name || /[|\\/:*?"<>#^[\]]/.test(this.name) || /^[._]/.test(this.name)) {
        new Notice("Nome non valido: evita simboli come / : # e l'iniziale _ o punto.");
        return;
      }
      try {
        await this.plugin.createHabit(this.name, this.gap, this.folder);
        this.close();
      } catch (e) {
        new Notice(`Non creata: ${e.message}`);
      }
    }));
  }
  onClose() { this.contentEl.empty(); }
}

class HabitSettings extends PluginSettingTab {
  constructor(plugin) { super(plugin.app, plugin); this.plugin = plugin; }
  /** Tutte le cartelle del vault, più quella impostata se non esiste ancora. */
  folders() {
    const paths = this.app.vault.getAllLoadedFiles().filter((f) => f.children).map((f) => f.path).sort((a, b) => a.localeCompare(b));
    const out = {};
    if (!paths.includes(this.plugin.folder)) out[this.plugin.folder] = `${this.plugin.folder} (non esiste ancora)`;
    for (const p of paths) out[p] = p === "/" ? "/ (cartella principale)" : p;
    return out;
  }
  display() {
    this.containerEl.empty();
    new Setting(this.containerEl)
      .setName("Cartella delle abitudini")
      .setDesc("Una pagina per abitudine. I file che iniziano con _ sono ignorati.")
      .addDropdown((d) => d.addOptions(this.folders()).setValue(this.plugin.folder).onChange(async (v) => {
        this.plugin.settings.folder = v;
        await this.plugin.saveData(this.plugin.settings);
        this.plugin.invalidate();
      }));
    new Setting(this.containerEl)
      .setName("Nascondi le date nelle proprietà")
      .setDesc("Le proprietà entries ed entryValues restano nel file, ma non riempiono la pagina.")
      .addToggle((t) => t.setValue(this.plugin.settings.hideEntries).onChange(async (v) => {
        this.plugin.settings.hideEntries = v;
        await this.plugin.saveData(this.plugin.settings);
        this.plugin.applyHide();
      }));
  }
}

module.exports = HabitPagesPlugin;
module.exports.logic = {
  parseGridSource, parseLegacySource, parseStatsSource, readDays, writeDay, addStatsBlock, streaks, parseValue, valueStats, levelFor, heatLevels, toDay, fromDay, weekday,
};
