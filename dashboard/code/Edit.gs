
/**
 * Edit mode: while the Config "Dashboard mode" row is Edit, the people listed in the Config
 * "Editors" row can change the dashboard's data from the page. Everyone else only views and never
 * sees any edit control. With Dashboard mode View (or blank) the dashboard is view only for everyone.
 *
 * The page asks for a set of rows (editLoad), the editor changes, adds, removes or reorders
 * them, and editSave writes only what changed to the sheet, then publishes again and sends
 * the new data back. Every call checks the signed-in account against the Editors row first.
 *
 * The web app must run as its owner (Execute as: Me) with access limited to the organisation,
 * so that Apps Script can tell who is signed in. Writes are made as the owner.
 *
 * A set of rows (sel) is one of:
 *   { tab, col, val }      rows of a tab whose column col holds val (an insight, a post, Summary rows)
 *                          with after: the Insight ID a new insight goes under, or at: 'top'
 *   { tab, all: true }     every row of a tab that has no header row (the keywords tab)
 *   { config: name }       one list table of the Config tab ("brief title", "page", ...);
 *                          "setting" is the settings table at the top
 *   { config: 'setting', key, name }   one setting row: key is its name in SETTING_NAMES (Config.gs),
 *                          name the name a new row gets
 */

// The settings Edit mode reads, by their keys in SETTING_NAMES (Config.gs):
// editors: the editors' emails, separated by commas
// mode: Edit turns editing on; View (or blank) keeps the dashboard view only for everyone, the
// editors included, and the page gets no edit controls
// imageFolder: the Drive folder images uploaded from the page go to (blank: a folder named after
// the dashboard in My Drive)
// historyTab: the Edit history tab's name

// Columns whose values the editor offers as a list (when there are not too many)
const EDIT_LIST_COLS = ['block', 'section', 'subsection', 'subtheme', 'group', 'insight heading', 'country', 'company',
  'topic', 'consolidated theme', 'theme', 'country code', 'source type'];
const EDIT_LIST_MAX = 400;

// Columns given the next free number when a new row leaves them blank
const EDIT_ID_COLS = ['row id', 'post id'];

/* ---------- who can edit ---------- */

// The signed-in account's email when it is in the Editors row, else ''
function editorEmail_() {
  const config = configRows_(SpreadsheetApp.getActive());
  const mode = text_(configOne_(config, 'mode'));
  if (!/^edit$/i.test(mode)) return '';
  const email = text_(Session.getActiveUser().getEmail()).toLowerCase();
  if (!email) return '';
  // Every Editors row (by any of its names), every value column
  const rows = [].concat.apply([], SETTING_NAMES.editors.map(function (n) { return config[n] || []; }));
  const list = [];
  rows.forEach(function (r) {
    r.forEach(function (v) {
      String(v || '').split(/[\s,;]+/).forEach(function (e) { if (e) list.push(e.toLowerCase()); });
    });
  });
  return list.indexOf(email) >= 0 ? email : '';
}

function isEditor_() {
  try {
    return !!editorEmail_();
  } catch (e) {
    return false;
  }
}

function needEditor_() {
  if (!editorEmail_()) throw new Error('Your account cannot edit this dashboard.');
}

/* ---------- calls from the page ---------- */

/** The rows of a set, with their column names, for the editor. */
function editLoad(sel) {
  needEditor_();
  const at = editTab_(sel);
  const got = editRows_(at.sh, sel);
  return JSON.stringify({ tab: at.sh.getName(), cols: got.cols, lists: editListsOf_(got, sel),
    rows: got.rows.map(function (r) { return { row: r.row, v: r.v, f: r.f.map(Boolean) }; }) });
}

// The values each list column offers in the editor (when there are not too many). Pure: Edit
// mode runs the same code in the page on the tab it keeps (see editTab).
function editListsOf_(got, sel) {
  const lists = {};
  got.cols.forEach(function (c, j) {
    if (sel.config || EDIT_LIST_COLS.indexOf(norm_(c)) < 0) return;
    const seen = {};
    got.all.forEach(function (r, i) {
      if (i < got.first) return;
      const v = text_(r[j]);
      if (v) seen[v] = 1;
    });
    const vals = Object.keys(seen);
    if (vals.length <= EDIT_LIST_MAX) lists[j] = vals.sort();
  });
  return lists;
}

/**
 * A whole tab for Edit mode to keep in the page, so editor panels open without asking the sheet:
 * which = { tab } or { config: true }. The page finds a set's rows in it with the same code as
 * editLoad (editRowsOf_). stamp: the version the page has; when the tab still matches it, only
 * { same: true } comes back. A very large tab comes back as { big: true }: its sets load one by one.
 */
function editTab(which, stamp) {
  needEditor_();
  const sh = editTab_(which.config ? { config: 'setting' } : { tab: which.tab }).sh;
  const t = editTabOf_(sh, !!which.config);
  if (!t.big && stamp && stamp === t.stamp) return JSON.stringify({ same: true, tab: t.tab, stamp: t.stamp });
  return JSON.stringify(t);
}

// A tab as editTab sends it: { tab, config, all, fx, stamp }, or { big: true, tab } when too large
function editTabOf_(sh, config) {
  const range = sh.getDataRange();
  const all = range.getDisplayValues();
  const width = all[0] ? all[0].length : 0;
  if (all.length > EDIT_TAB_MAX_ROWS || all.length * width > EDIT_TAB_MAX_CELLS) return { big: true, tab: sh.getName(), config: config };
  const formulas = range.getFormulas();
  const fx = [];
  formulas.forEach(function (r, i) { r.forEach(function (f, j) { if (f) fx.push([i, j]); }); });
  return { tab: sh.getName(), config: config, all: all, fx: fx, stamp: editStamp_(all, fx) };
}

// The tabs a change wrote, as they are now, so the page's copies stay current without reading
// them again (a tab that cannot be read is left out: the page reads it again itself)
function writtenTabs_(touched) {
  const names = (touched.tabs || []).concat(touched.tab ? [touched.tab] : []);
  const seen = {};
  const out = [];
  names.forEach(function (name) {
    const k = norm_(name);
    if (!k || seen[k]) return;
    seen[k] = 1;
    try {
      const config = k === norm_(CONFIG_TAB);
      out.push(editTabOf_(editTab_(config ? { config: 'setting' } : { tab: name }).sh, config));
    } catch (e) { /* left out */ }
  });
  return out;
}

// Tabs larger than this are not kept in the page (the share of voice posts, for example)
const EDIT_TAB_MAX_ROWS = 2500;
const EDIT_TAB_MAX_CELLS = 120000;

// A short fingerprint of a tab's text and formula cells
function editStamp_(all, fx) {
  const d = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify([all, fx]), Utilities.Charset.UTF_8);
  return Utilities.base64Encode(d);
}

/**
 * Saves a set of rows: req = { sel, before, rows }.
 * before: the rows as editLoad sent them ({ row, v }); rows: the rows wanted, in order, each
 * { row, v } for a kept row (row: its sheet row) or { v } for a new one. Rows of before that are
 * not in rows are deleted. Nothing is written when the sheet changed since editLoad.
 */
function editSave(req) {
  needEditor_();
  return withEditLock_(function () {
    const at = editTab_(req.sel);
    const sh = at.sh;
    const now = editRows_(sh, req.sel);
    if (JSON.stringify(rowsKey_(now.rows, now.rows)) !== JSON.stringify(rowsKey_(req.before || [], now.rows))) {
      throw new Error('These rows changed in the sheet after you opened them. Close the editor, then open it again to see the latest version.');
    }
    // A row left completely blank is not written: in the Config tab a blank row would end its table.
    // A Config row emptied of everything is deleted.
    const want = (req.rows || []).filter(function (r) {
      return (r.v || []).some(function (v) { return text_(v); }) || (r.row && !req.sel.config && !req.sel.all);
    });
    chipLinks_(sh, now, want);
    const touched = applyRows_(sh, req.sel, now, want);
    nameNewImages_(now.cols, want);
    const logged = historyLog_('Edit', req.sel, rowsRecord_(sh, req.sel, now, want), '');
    return publishAfterEdit_(touched, logged);
  });
}

/**
 * Saves several sets of rows of the Config tab as one change (Customise this page):
 * req = { parts: [{ sel, before, rows, head }], label }. Each part is like editSave's req; head is
 * the header row of a Config table the tab does not have yet, added at the end of the tab first.
 * Every part is checked against the sheet before anything is written, then the parts are written
 * from the bottom of the tab up, so the rows of the parts above keep their row numbers.
 * The history gets one change (label: its name there), undone and redone as one.
 */
function editSaveMany(req) {
  needEditor_();
  return withEditLock_(function () {
    const parts = (req.parts || []).filter(function (p) { return p && p.sel && p.sel.config; });
    if (!parts.length) throw new Error('Nothing to save.');
    const sh = editTab_({ config: 'setting' }).sh;
    // New tables go at the end of the tab, so no other row moves
    parts.forEach(function (p) {
      if (!p.head || norm_(p.head[0]) !== norm_(p.sel.config) || !configTableAt_(p.head)) return;
      try { editRows_(sh, p.sel); } catch (e) { addConfigTable_(sh, p.head); }
    });
    // cols: the columns a part writes. A table that lacks some (an older Report table without Show
    // and Label) gets them at the end of its header row first
    parts.forEach(function (p) {
      if (!p.cols || norm_(p.sel.config) === 'setting') return;
      let got;
      try { got = editRows_(sh, p.sel); } catch (e) { return; }
      const have = got.cols.map(norm_);
      const add = p.cols.filter(function (c) { return text_(c) && have.indexOf(norm_(c)) < 0; });
      if (add.length) addConfigCols_(sh, got.head + 1, got.cols.length + 1, add);
    });
    const plan = parts.map(function (p) {
      const now = editRows_(sh, p.sel);
      if (JSON.stringify(rowsKey_(now.rows, now.rows)) !== JSON.stringify(rowsKey_(p.before || [], now.rows))) {
        throw new Error('These settings changed in the sheet after you opened them. Close the panel, then open it again to see the latest version.');
      }
      return { p: p, at: now.rows.length ? now.rows[0].row : anchorRow_(sh, p.sel, now) };
    });
    plan.sort(function (a, b) { return b.at - a.at; });
    const recs = [];
    plan.forEach(function (x) {
      const p = x.p;
      const now = editRows_(sh, p.sel);
      // A blank row would end its table: a row emptied of everything is deleted
      const want = (p.rows || []).filter(function (r) { return (r.v || []).some(function (v) { return text_(v); }); });
      applyRows_(sh, p.sel, now, want);
      recs.unshift(rowsRecord_(sh, p.sel, now, want));
    });
    const rec = { k: 'multi', label: text_(req.label) || 'Settings', parts: recs, ok: recs.every(function (r) { return r.ok; }) };
    const logged = historyLog_('Edit', null, rec, '');
    return publishAfterEdit_({ ids: [], rows: {}, tabs: [sh.getName()] }, logged);
  });
}

// Columns added to the header row of a Config table (sheet row at), from column col on
function addConfigCols_(sh, at, col, names) {
  configForget_();
  if (sh.getMaxColumns() < col + names.length - 1) sh.insertColumnsAfter(sh.getMaxColumns(), col + names.length - 1 - sh.getMaxColumns());
  sh.getRange(at, col, 1, names.length).setValues([names.map(function (h) { return "'" + text_(h); })]);
}

// A Config table the tab does not have yet: its header row at the end of the tab, under a blank row
function addConfigTable_(sh, head) {
  configForget_();
  const at = sh.getLastRow() + 2;
  if (sh.getMaxRows() < at) sh.insertRowsAfter(sh.getMaxRows(), at - sh.getMaxRows());
  sh.getRange(at, 1, 1, head.length).setValues([head.map(function (h) { return "'" + text_(h); })]);
}

/**
 * Renames a value in a column across tabs: req = { tabs, col, from, to, where: { col, val } }.
 * Only rows whose where.col holds where.val change, when where is given. A tab without the where
 * column is left as it is, and the answer says so. Renaming a report Section or Subsection also
 * renames it in the Config Report section table, in the same change, when no report row still
 * uses the old name.
 */
function editRename(req) {
  needEditor_();
  const to = text_(req.to);
  if (!to) throw new Error('The new name is empty.');
  return withEditLock_(function () {
    let n = 0;
    const hits = [];
    const notes = [];
    (req.tabs || []).forEach(function (tab) {
      const sh = editTab_({ tab: tab }).sh;
      const values = sh.getDataRange().getValues();
      const idx = headerIndex_(values[0]);
      const c = idx[norm_(req.col)];
      const w = req.where ? idx[norm_(req.where.col)] : null;
      // A tab without the column has nothing to rename (the duplicates tab may have no theme column)
      if (c == null) return;
      if (req.where && w == null) { notes.push(sh.getName() + ' has no "' + req.where.col + '" column, so nothing was renamed there.'); return; }
      const formulas = sh.getRange(1, c + 1, values.length, 1).getFormulas();
      const key = historyKeyCol_(values[0]);
      const cells = [];
      for (let i = 1; i < values.length; i++) {
        const v = values[i][c];
        const hit = norm_(v) === norm_(req.from) && (w == null || norm_(values[i][w]) === norm_(req.where.val));
        if (hit && !formulas[i][0]) {
          hits.push({ tab: sh.getName(), row: i + 1, key: key == null ? '' : text_(values[i][key]), old: text_(v), now: to });
          cells.push(i + 1);
          n++;
        }
      }
      if (!cells.length) return;
      configForget_();
      // Only the renamed cells are written, all in one call, as text
      setCells_(sh, cells, c, to);
    });
    if (!n && notes.length) throw new Error('Nothing was renamed. ' + notes.join(' '));
    if (!n) throw new Error('No rows hold "' + req.from + '" any more. Close the editor and open the page again.');
    // The Config rows that name it follow (both run: each can change Config)
    const secTable = renameReportSection_(req, to, hits, notes);
    const sec = renameHeadingNumbers_(req, to, hits) || secTable;
    const logged = historyLog_('Rename', null, { k: 'rename', col: text_(req.col), from: text_(req.from), to: to, hits: hits }, '');
    // A report section Home cannot place shows as a Publish warning about that tab
    const keys = /^(section|subsection)$/.test(norm_(req.col)) ? (req.tabs || []).map(function (t) { return t + ': section "'; }) : [];
    const out = JSON.parse(publishAfterEdit_({ ids: [], rows: {}, keys: keys, tabs: (req.tabs || []).concat(sec ? [CONFIG_TAB] : []) }, logged));
    out.renamed = n;
    out.warnings = notes.concat(out.warnings || []);
    return JSON.stringify(out);
  });
}

// The pattern report tab names follow (the Config report prefix, such as "Report -")
function reportPrefix_(t) {
  return new RegExp('^\\s*' + String(t.reportPrefix || 'Report -').replace(/[-–—]/g, ' ').trim().split(/\s+/)
    .map(escapeRegex_).join('\\s*') + '\\s*[-–—:]\\s*', 'i');
}

// After renaming a report Section or Subsection: the Config Report section rows with the old name
// get the new one (added to hits, so Undo and Redo do them too), unless a report row still holds
// the old name; then a note says what to add. True when Config was changed.
function renameReportSection_(req, to, hits, notes) {
  if (!/^(section|subsection)$/.test(norm_(req.col))) return false;
  const ss = SpreadsheetApp.getActive();
  const t = readConfig_(ss, []).tabs;
  const prefix = reportPrefix_(t);
  if (!(req.tabs || []).every(function (x) { return prefix.test(x); })) return false;
  const conf = editTab_({ config: 'setting' }).sh;
  const range = conf.getDataRange();
  let got;
  try {
    got = editRowsOf_(range.getDisplayValues(), range.getFormulas(), { config: CONFIG_TABLES.reportSections[0] }, null, conf.getName());
  } catch (e) {
    return false;   // no Report section table
  }
  const rows = got.rows.filter(function (r) { return norm_(r.v[0]) === norm_(req.from) && !r.f[0]; });
  if (!rows.length) return false;
  // Still used by a report row (in any report tab, as a section or a subsection)?
  const used = (contentSheet_(t.contentSheet) || ss).getSheets().some(function (sh) {
    if (!prefix.test(sh.getName())) return false;
    const values = sh.getDataRange().getDisplayValues();
    const idx = headerIndex_(values[0] || []);
    return values.slice(1).some(function (r) {
      return ['section', 'subsection'].some(function (k) { return idx[k] != null && norm_(r[idx[k]]) === norm_(req.from); });
    });
  });
  if (used) {
    notes.push('"' + req.from + '" is still used in a report, so the Config Report section table keeps it. Add a "' + to +
      '" row there so Home counts the renamed rows in the same section.');
    return false;
  }
  configForget_();
  setCells_(conf, rows.map(function (r) { return r.row; }), 0, to);
  rows.forEach(function (r) { hits.push({ tab: conf.getName(), row: r.row, key: '', old: text_(r.v[0]), now: to, c: 0 }); });
  return true;
}

// After renaming a report Section or Subsection: the Config Heading number rows for it (same report,
// same section) get the new name too, in the same change. True when Config was changed.
function renameHeadingNumbers_(req, to, hits) {
  const k = norm_(req.col);
  if (!/^(section|subsection)$/.test(k)) return false;
  const t = readConfig_(SpreadsheetApp.getActive(), []).tabs;
  const prefix = reportPrefix_(t);
  const reports = (req.tabs || []).filter(function (x) { return prefix.test(x); }).map(function (x) { return norm_(x.replace(prefix, '')); });
  if (!reports.length) return false;
  const conf = editTab_({ config: 'setting' }).sh;
  const range = conf.getDataRange();
  let got;
  try {
    got = editRowsOf_(range.getDisplayValues(), range.getFormulas(), { config: CONFIG_TABLES.headingNumbers[0] }, null, conf.getName());
  } catch (e) {
    return false;   // no Heading number table
  }
  const idx = headerIndex_(got.cols);
  const rc = idx.report, sc = idx.section, cc = idx.subsection;
  const c = k === 'section' ? sc : cc;
  if (rc == null || c == null) return false;
  const where = req.where && norm_(req.where.col) === 'section' ? norm_(req.where.val) : null;
  const rows = got.rows.filter(function (r) {
    return reports.indexOf(norm_(r.v[rc])) >= 0 && norm_(r.v[c]) === norm_(req.from) && !r.f[c] &&
      (where == null || norm_(r.v[sc]) === where);
  });
  if (!rows.length) return false;
  configForget_();
  setCells_(conf, rows.map(function (r) { return r.row; }), c, to);
  rows.forEach(function (r) { hits.push({ tab: conf.getName(), row: r.row, key: '', old: text_(r.v[c]), now: to, c: c }); });
  return true;
}

/** The next free ID in a column, such as CR-I045 after CR-I044; with count, a list of that many. */
function editNextId(tab, col, count) {
  needEditor_();
  const sh = editTab_({ tab: tab }).sh;
  const values = sh.getDataRange().getDisplayValues();
  const c = headerIndex_(values[0])[norm_(col)];
  if (c == null) throw new Error('No "' + col + '" column in ' + tab);
  const ids = nextIds_(values.slice(1).map(function (r) { return r[c]; }), Math.max(1, count || 1));
  return count ? ids : ids[0];
}

/**
 * Saves an image from the page to Drive and returns its link, for an Image file cell:
 * img = { name, type, data (base64) }. The file goes in the Config "Image upload folder"
 * (a Drive folder link or ID), else in a folder named after the dashboard in My Drive.
 */
function editUploadImage(img) {
  needEditor_();
  if (!/^image\//.test(img.type || '')) throw new Error('Only image files can be uploaded.');
  const bytes = Utilities.base64Decode(img.data);
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error('The image is over 1.5 MB. Save a smaller copy and upload that.');
  const config = configRows_(SpreadsheetApp.getActive());
  const set = text_(configOne_(config, 'imageFolder'));
  let folder;
  if (set) {
    const m = set.match(/[-\w]{25,}/);
    try {
      folder = DriveApp.getFolderById(m ? m[0] : set);
    } catch (e) {
      throw new Error('Cannot open the Image upload folder in Config (' + set + '). Check the link.');
    }
  } else {
    const title = text_(readConfig_(SpreadsheetApp.getActive(), []).page.title) || 'Dashboard';
    const name = title + ' images';
    const found = DriveApp.getRootFolder().getFoldersByName(name);
    folder = found.hasNext() ? found.next() : DriveApp.getRootFolder().createFolder(name);
  }
  const file = folder.createFile(Utilities.newBlob(bytes, img.type, imageName_(text_(img.rowId) || 'NEW', img.type)));
  return 'https://drive.google.com/file/d/' + file.getId() + '/view';
}

// IMAGE-<Row-ID>-<yyyyMMdd>-<HHmmss>.<ext>: every upload is its own file, so Undo can always go
// back to the one before. A line not saved yet is IMAGE-NEW-... until its save gives it a Row-ID.
function imageName_(rowId, type) {
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' }[type] || 'png';
  return 'IMAGE-' + rowId + '-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss') + '.' + ext;
}

// After a save: images uploaded for lines that had no Row-ID yet take the Row-ID the save gave them
function nameNewImages_(cols, want) {
  const idx = headerIndex_(cols);
  const im = idx['image file'], rc = idx['row id'];
  if (im == null || rc == null) return;
  want.forEach(function (r) {
    const m = String(r.v[im] || '').match(/[-\w]{25,}/);
    const id = text_(r.v[rc]);
    if (!m || !id) return;
    try {
      const f = DriveApp.getFileById(m[0]);
      const name = f.getName();
      if (/^IMAGE-NEW-/.test(name)) f.setName(name.replace(/^IMAGE-NEW-/, 'IMAGE-' + id + '-'));
    } catch (e) { /* not a file this account can rename: left as it is */ }
  });
}

/* ---------- reading a set of rows ---------- */

// The tab a set of rows is in, as long as it is one the dashboard shows
function editTab_(sel) {
  const ss = SpreadsheetApp.getActive();
  if (sel.config) {
    const sh = getTab_(ss, CONFIG_TAB);
    if (!sh) throw new Error('Tab "' + CONFIG_TAB + '" not found');
    return { sh: sh };
  }
  const conf = readConfig_(ss, []);
  const t = conf.tabs;
  const content = contentSheet_(t.contentSheet) || ss;
  const name = text_(sel.tab);
  const prefix = reportPrefix_(t);
  const known = [t.insights, t.details, t.sources, t.sourceDetails, t.voice, t.voiceReposts, t.voiceKeywords, t.keyHighlights]
    .filter(Boolean).map(norm_);
  if (known.indexOf(norm_(name)) < 0 && !prefix.test(name)) throw new Error('The dashboard does not edit the tab "' + name + '".');
  const sh = getTab_(content, name);
  if (!sh) throw new Error('Tab "' + name + '" not found');
  return { sh: sh };
}

// The rows of a set: { cols: column names, rows: [{ row, v: [text...], f: [true where a formula] }],
// all: every row of the tab as text, first: index of the first data row, last: index after the
// last row a list table can grow into }
function editRows_(sh, sel) {
  const range = sh.getDataRange();
  let raw = null;
  return editRowsOf_(range.getDisplayValues(), range.getFormulas(), sel, function () {
    if (!raw) raw = range.getValues();
    return raw;
  }, sh.getName());
}

// The same, from a tab's text (all) and formulas. raw() gives the tab's values (for number and
// tick box cells) when the server has them; the page has none. Pure: Edit mode runs it in the page.
function editRowsOf_(all, formulas, sel, raw, tabName) {
  const width = function (r) {
    let n = r.length;
    while (n > 0 && !text_(r[n - 1])) n--;
    return n;
  };
  const row = function (i, n) {
    const values = raw ? raw() : null;
    return {
      row: i + 1,
      v: all[i].slice(0, n).map(String),
      // f: the cell's formula ('' for a value); t: n for a number cell, b for a tick box (for cellValue_)
      f: formulas[i].slice(0, n).map(String),
      t: values ? values[i].slice(0, n).map(function (x) { return typeof x === 'number' ? 'n' : typeof x === 'boolean' ? 'b' : ''; }) : []
    };
  };
  const blank = function (r) { return !r.some(function (c) { return text_(c); }); };

  if (sel.all) {
    // As wide as its widest row (a tab without a header row can have longer rows further down)
    const n = Math.max.apply(null, [1].concat(all.map(width)));
    const cols = [];
    for (let j = 0; j < n; j++) cols.push('Column ' + String.fromCharCode(65 + j));
    return { cols: cols, rows: all.map(function (r, i) { return row(i, n); }).filter(function (r) { return r.v.some(Boolean); }), all: all, first: 0 };
  }

  if (sel.config) {
    // A list table: its header row, found as Publish finds it (configTableAt_ in Config.gs), then its
    // rows down to the first blank row or the next table's header. "setting" is the settings table at
    // the top; the settings below the first blank row, outside the list tables, are its rows too, as
    // Publish reads them (configRowsOf_).
    const name = norm_(sel.config);
    let h = -1;
    if (name === 'setting') h = 0;
    else {
      for (let i = 1; i < all.length; i++) {
        if (configTableAt_(all[i]) === name) { h = i; break; }
      }
    }
    if (h < 0) throw new Error('No "' + sel.config + '" table in the ' + CONFIG_TAB + ' tab.');
    const n = width(all[h]);
    const rows = [];
    let i = h + 1;
    for (; i < all.length && !blank(all[i]) && !configTableAt_(all[i]); i++) rows.push(row(i, n));
    if (name === 'setting') {
      let table = false;
      for (let k = i; k < all.length; k++) {
        if (blank(all[k])) { table = false; continue; }
        if (configTableAt_(all[k])) { table = true; continue; }
        if (!table && text_(all[k][0])) rows.push(row(k, n));
      }
    }
    const cols = all[h].slice(0, n).map(String);
    if (sel.key || sel.name) {
      // One setting, by any of its names (SETTING_NAMES in Config.gs)
      const names = (SETTING_NAMES[sel.key] || []).concat(sel.name ? [sel.name] : []).map(norm_);
      const found = rows.filter(function (r) { return names.indexOf(norm_(r.v[0])) >= 0; });
      return { cols: cols, rows: found, all: all, first: h + 1, head: h };
    }
    return { cols: cols, rows: rows, all: all, first: h + 1, head: h };
  }

  const n = width(all[0] || []);
  const c = headerIndex_(all[0])[norm_(sel.col)];
  if (c == null) throw new Error('No "' + sel.col + '" column in ' + tabName);
  // vals: several values (several insights saved together)
  const want = (sel.vals || [sel.val]).map(norm_);
  const rows = [];
  for (let i = 1; i < all.length; i++) {
    if (want.indexOf(norm_(all[i][c])) >= 0) rows.push(row(i, n));
  }
  return { cols: all[0].slice(0, n).map(String), rows: rows, all: all, first: 1, col: c };
}

// What a set of rows must still be when it is saved: row numbers and text. Formula cells (in the
// rows as the sheet has them now) are left out, since a formula's result can change on its own.
function rowsKey_(rows, now) {
  const f = {};
  now.forEach(function (r) { f[r.row] = r.f || []; });
  return rows.map(function (r) {
    return [r.row, (r.v || []).map(function (v, j) { return f[r.row] && f[r.row][j] ? '' : String(v); })];
  });
}

/* ---------- writing ---------- */

// Writes the wanted rows over the set now in the sheet: changed cells, then deleted rows,
// then new and moved rows. Returns the rows touched, for the warnings shown after Publish.
function applyRows_(sh, sel, now, want, keepIds) {
  configForget_();
  const cols = now.cols;
  const n = cols.length;
  const before = {};
  now.rows.forEach(function (r) { before[r.row] = r; });
  const kept = want.filter(function (r) { return r.row && before[r.row]; });
  const touched = { ids: [], rows: {} };
  const ids = {};

  // New rows: blank ID columns get the next free number
  EDIT_ID_COLS.forEach(function (name) {
    const c = headerIndex_(cols)[name];
    if (c == null || sel.config || sel.all || keepIds) return;
    const fresh = want.filter(function (r) { return !r.row && !text_(r.v[c]); });
    if (!fresh.length) return;
    // IDs already in the tab, and any typed on the rows being saved
    const taken = now.all.slice(1).map(function (r) { return r[c]; })
      .concat(want.map(function (r) { return r.v[c] == null ? '' : String(r.v[c]); }));
    const next = nextIds_(taken, fresh.length);
    fresh.forEach(function (r, k) { r.v[c] = next[k]; });
  });

  // 1. Changed cells of kept rows (formula cells are left alone)
  kept.forEach(function (r) {
    const old = before[r.row];
    for (let j = 0; j < n; j++) {
      const v = r.v[j] == null ? '' : String(r.v[j]);
      if (v === old.v[j] || old.f[j]) continue;
      sh.getRange(r.row, j + 1).setValue(cellValue_(v, old.v[j], old.t && old.t[j]));
      touched.rows[r.row] = 1;
    }
  });

  // 2. Deleted rows, from the bottom up
  const gone = now.rows.filter(function (r) { return !kept.some(function (k) { return k.row === r.row; }); })
    .map(function (r) { return r.row; });
  let start = now.rows.length ? Math.min.apply(null, now.rows.map(function (r) { return r.row; })) : null;
  gone.sort(function (a, b) { return b - a; }).forEach(function (row) { sh.deleteRow(row); });
  const shift = function (row) { return row - gone.filter(function (g) { return g < row; }).length; };

  // Where the rows go: where the set started, else under its anchor
  if (start == null) start = anchorRow_(sh, sel, now);

  // 3. New and moved rows, top to bottom. pos is where the next wanted row belongs.
  // A kept row stays put while no row still waiting comes before it in the sheet.
  const at = {};   // kept row (its row number in before) -> its row now
  kept.forEach(function (r) { at[r.row] = shift(r.row); });
  let pos = start;
  const waiting = kept.slice();
  want.forEach(function (r) {
    if (r.row && before[r.row]) {
      waiting.splice(waiting.indexOf(r), 1);
      const p = at[r.row];
      const blocked = waiting.some(function (w) { return at[w.row] >= pos && at[w.row] < p; });
      if (p >= pos && !blocked) { pos = p + 1; return; }
      // Move the row up to pos; the rows from pos to its old place move down by one
      sh.moveRows(sh.getRange(p, 1, 1, 1), pos);
      Object.keys(at).forEach(function (k) { if (at[k] >= pos && at[k] < p) at[k]++; });
      at[r.row] = pos;
      touched.rows[pos] = 1;
      pos++;
      return;
    }
    // A new row
    sh.insertRowAfter(pos - 1);
    Object.keys(at).forEach(function (k) { if (at[k] >= pos) at[k]++; });
    const v = [];
    for (let j = 0; j < n; j++) {
      // A row put back by Undo keeps its formulas and its number and tick box cells
      v.push(r.f && r.f[j] ? r.f[j] : cellValue_(r.v[j] == null ? '' : String(r.v[j]), '', r.t && r.t[j]));
    }
    sh.getRange(pos, 1, 1, n).setValues([v]);
    // A copied line keeps a Drive file chip in its Image file cell: the cell is copied from the row
    // it was copied from (the cell only shows the file name, the link is in the chip)
    const im = headerIndex_(cols)['image file'];
    if (im != null && text_(r.v[im]) && !/[-\w]{25,}/.test(r.v[im])) {
      const from = kept.filter(function (k) { return before[k.row].v[im] === r.v[im]; })[0];
      if (from) sh.getRange(at[from.row], im + 1).copyTo(sh.getRange(pos, im + 1));
    }
    touched.rows[pos] = 1;
    pos++;
  });

  if (sel.col && /insight id/.test(norm_(sel.col))) (sel.vals || [sel.val]).forEach(function (v) { ids[text_(v)] = 1; });
  want.forEach(function (r) {
    const c = headerIndex_(cols)['insight id'];
    if (c != null && text_(r.v[c])) ids[text_(r.v[c])] = 1;
  });
  touched.ids = Object.keys(ids);
  touched.tab = sh.getName();
  return touched;
}

// Row a set with no rows yet starts at: under the last row of the insight in sel.after,
// at the top (sel.at = 'top'), at the end of a Config table, else under the tab's last row
function anchorRow_(sh, sel, now) {
  if (sel.config) {
    // The end of the table: a blank row, or the next table's header
    let i = now.first;
    while (i < now.all.length && now.all[i].some(function (c) { return text_(c); }) && !configTableAt_(now.all[i])) i++;
    return i + 1;
  }
  if (sel.atRow) return Math.max(2, Math.min(sel.atRow, sh.getLastRow() + 1));
  if (sel.at === 'top') return 2;
  if (sel.after && now.col != null) {
    let last = -1;
    now.all.forEach(function (r, i) { if (i && norm_(r[now.col]) === norm_(sel.after)) last = i; });
    if (last >= 0) return last + 2;
  }
  return sh.getLastRow() + 1;
}

// A cell's new value. A number stays a number where the cell held a number or nothing, and a
// tick box stays a tick box; any other text is written as text (a leading apostrophe), so Sheets
// never turns it into a date, a number or a formula.
// type: n when the cell held a number (shown maybe as 3.9% or 1,680), b when it held a tick box.
// A number is only written as a number when it reads back exactly as typed (1.0, 007 and long IDs stay text).
function cellValue_(v, old, type) {
  if (v === '') return '';
  if (/^(true|false)$/i.test(v) && (type === 'b' || /^(true|false)$/i.test(old) || old === '')) return /^true$/i.test(v);
  if (type === 'n') {
    // A formatted number cell: percent and thousands separators are read back as the number
    const m = v.match(/^(-?[\d,]*\.?\d+)(%?)$/);
    if (m && /^-?(\d{1,3}(,\d{3})*|\d+)?(\.\d+)?$/.test(m[1])) {
      const num = Number(m[1].replace(/,/g, '')) / (m[2] ? 100 : 1);
      if (isFinite(num)) return Number(num.toPrecision(15));
    }
  }
  // (NaN and Infinity read back as typed too, but are text)
  if ((old === '' || type === 'n' || /^-?\d+(\.\d+)?$/.test(old)) && String(Number(v)) === v && isFinite(Number(v))) return Number(v);
  return "'" + v;
}

// The next count free IDs after the ones in a column: the most common prefix, the highest
// number + 1, with the same number of digits (CR-0432 -> CR-0433, 1709 -> 1710)
function nextIds_(values, count) {
  const byPrefix = {};
  values.forEach(function (v) {
    const m = text_(v).match(/^(.*?)(\d+)$/);
    if (!m) return;
    const p = byPrefix[m[1]] = byPrefix[m[1]] || { n: 0, max: 0, w: 0 };
    p.n++;
    p.max = Math.max(p.max, +m[2]);
    p.w = Math.max(p.w, m[2].length);
  });
  let best = null;
  Object.keys(byPrefix).forEach(function (k) { if (!best || byPrefix[k].n > byPrefix[best].n) best = k; });
  const p = best == null ? { max: 0, w: 1 } : byPrefix[best];
  const out = [];
  for (let k = 1; k <= count; k++) {
    let num = String(p.max + k);
    while (num.length < p.w) num = '0' + num;
    out.push((best || '') + num);
  }
  return out;
}

// Writes one text value into the cells of column c (0-based) in the given rows, in one call
function setCells_(sh, rows, c, value) {
  const col = colLetter_(c + 1);
  sh.getRangeList(rows.map(function (r) { return col + r; })).setValue("'" + value);
}

function colLetter_(n) {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s;
  return s;
}

// One edit at a time, so two editors never write over each other
function withEditLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(120000)) throw new Error('Another edit is being saved. Try again in a moment.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// Parts of the last published data a save can keep as they are, because none of their tabs
// changed: Share of voice, and the Insights page data. A Config change publishes everything.
function reuseFor_(touched) {
  const tabs = (touched.tabs || []).concat(touched.tab ? [touched.tab] : []).map(norm_);
  if (!tabs.length) return {};
  let old;
  let t;
  try {
    old = readBundle_();
    t = readConfig_(SpreadsheetApp.getActive(), []).tabs;
  } catch (e) {
    return {};
  }
  const hit = function (names) {
    return tabs.some(function (x) { return names.filter(Boolean).map(norm_).indexOf(x) >= 0; });
  };
  if (hit([CONFIG_TAB])) return {};
  const reuse = { fig: old.fig || {} };
  if (old.voice && !hit([t.voice, t.voiceReposts, t.voiceKeywords])) reuse.voice = old.voice;
  if (old.ins && !hit([t.insights, t.details, t.sources, t.sourceDetails])) {
    reuse.ins = { ins: old.ins, groups: old.groups || [], hl: old.hl || [] };
  }
  return reuse;
}

// Publishes the sheet again and sends the new page data, with the Publish warnings about
// the rows just changed
function publishAfterEdit_(touched, logged) {
  SpreadsheetApp.flush();
  let res;
  try {
    res = buildBundle_(SpreadsheetApp.getActive(), reuseFor_(touched));
    saveBundle_(res.bundle, res.dataFile);
  } catch (e) {
    throw new Error('The change is saved in the sheet, but Publish stopped: ' + e.message);
  }
  // Warnings about the insights and rows just changed: "<Insight-ID>:" or "<tab> row <n>:"
  const keys = (touched.keys || []).concat(Object.keys(touched.rows || {}).map(function (r) { return touched.tab + ' row ' + r + ':'; }));
  const warnings = res.warnings.filter(function (w) {
    return (touched.ids || []).some(function (id) { return w.indexOf(id + ':') === 0; }) ||
      keys.some(function (k) { return w.indexOf(k) === 0; });
  });
  if (logged && logged.error) warnings.unshift('The change is saved, but it could not be added to the edit history: ' + logged.error);
  return JSON.stringify({ data: pageDataOf_(res.bundle), warnings: warnings, change: logged && logged.id || '', tabs: writtenTabs_(touched) });
}

/* ---------- edit history ---------- */
// Every save, rename and undo adds one row to the history tab (made when the first change is
// saved): who changed what and when, the old and new text, and the data Undo needs to put the
// rows back. The tab's name is the Config "Edit history tab" row, else Edit history.

const HISTORY_DEFAULT = 'Edit history';
const HISTORY_COLS = ['Change ID', 'Time', 'Editor', 'Action', 'Tab', 'Item', 'Summary', 'Details', 'Status', 'Can undo', 'Undo data'];
// A cell holds at most 50,000 characters: longer undo data goes on in the next cells of the row
const HISTORY_CHUNK = 45000;
const HISTORY_DETAILS_MAX = 20000;

function historySheet_(create) {
  const ss = SpreadsheetApp.getActive();
  const config = configRows_(ss);
  const set = text_(configOne_(config, 'historyTab'));
  const name = set || HISTORY_DEFAULT;
  let sh = getTab_(ss, name);
  if (!sh && create) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, HISTORY_COLS.length).setValues([HISTORY_COLS]);
    sh.setFrozenRows(1);
  }
  return sh;
}

// The column that names a row: Row-ID in the reports, post_id in the posts
function historyKeyCol_(header) {
  const idx = headerIndex_(header);
  if (idx['row id'] != null) return idx['row id'];
  if (idx['post id'] != null) return idx['post id'];
  return null;
}

// What a save did, for the history: the set's rows before, and after with where each came
// from (o: its index in before, -1 for a new row). ok is false when the rows can no longer be
// found as one set after the save (an Insight ID or setting name changed), so it cannot be undone.
function rowsRecord_(sh, sel, now, want) {
  const s = {};
  Object.keys(sel).forEach(function (k) { if (k !== 'atRow') s[k] = sel[k]; });
  const index = {};
  now.rows.forEach(function (r, k) { index[r.row] = k; });
  const origin = want.map(function (r) { return r.row && index[r.row] != null ? index[r.row] : -1; });
  let after;
  try { after = editRows_(sh, s); } catch (e) { after = { rows: [] }; }
  const ok = after.rows.length === want.length;
  // Where the set sat, for an Undo that puts back rows that are all gone: the insight (or the
  // row's ID) just above it
  const first = now.rows.length ? now.rows[0].row : 0;
  const above = first > 2 ? now.all[first - 2] : null;
  const ic = headerIndex_(now.cols)['insight id'];
  const kc = historyKeyCol_(now.cols);
  const near = function (r) {
    return !r ? {} : ic != null && text_(r[ic]) && norm_(r[ic]) !== norm_(s.val) ? { ins: text_(r[ic]) } :
      kc != null && text_(r[kc]) ? { key: text_(r[kc]) } : {};
  };
  const prev = !above ? { top: first === 2 } : near(above);
  // and the one just below it, for when the one above is gone by then
  const next = now.rows.length ? near(now.all[now.rows[now.rows.length - 1].row]) : {};
  // A deleted row's Image file chip is kept as its Drive link (read by chipLinks_ before the
  // save), so Undo can put the figure back
  const used = {};
  origin.forEach(function (o) { used[o] = 1; });
  const im = headerIndex_(now.cols)['image file'];
  const keep = function (r, k) {
    const v = r.v.slice();
    if (!used[k] && im != null && now.links && now.links[r.row]) v[im] = now.links[r.row];
    return { v: v, f: r.f, t: r.t };
  };
  // For a set spread over the tab (Summary lines in more than one place): the row above each
  // run of its rows, so Undo can put every row back in its own place
  let gaps = kc == null ? null : now.rows.map(function (r) {
    let i = r.row - 1;
    while (i >= 2 && index[i] != null) i--;
    return i < 2 ? '' : text_(now.all[i - 1][kc]) || null;
  });
  if (gaps && (gaps.indexOf(null) >= 0 || gaps.every(function (g) { return g === gaps[0]; }))) gaps = null;
  return {
    k: 'rows', tab: sh.getName(), sel: s, cols: now.cols, ok: ok, prev: prev, next: next, gaps: gaps || undefined,
    start: first || (after.rows[0] ? after.rows[0].row : 0),
    before: now.rows.map(keep),
    after: (ok ? after.rows : want).map(function (r, i) {
      return { v: (r.v || []).map(function (x) { return x == null ? '' : String(x); }), o: origin[i] };
    })
  };
}

// Before a save: the Drive links of the Image file chips in the rows it deletes (the cell only
// shows the file name), into now.links (row -> link) for the history
function chipLinks_(sh, now, want) {
  now.links = {};
  const im = headerIndex_(now.cols)['image file'];
  if (im == null) return;
  const kept = {};
  want.forEach(function (r) { if (r.row) kept[r.row] = 1; });
  now.rows.forEach(function (r) {
    if (kept[r.row] || !text_(r.v[im]) || /[-\w]{25,}/.test(r.v[im])) return;
    const rt = sh.getRange(r.row, im + 1).getRichTextValue();
    let link = rt && rt.getLinkUrl();
    if (rt && !link) rt.getRuns().forEach(function (run) { if (!link && run.getLinkUrl()) link = run.getLinkUrl(); });
    if (link) now.links[r.row] = link;
  });
}

// Item, summary and readable details of a record
function historyDescribe_(rec) {
  if (rec.k === 'multi') {
    // Several sets saved as one change: each set's lines under its name
    const ds = rec.parts.map(historyDescribe_).filter(function (d) { return d.changed; });
    const n = { cells: 0, added: 0, deleted: 0, moved: 0 };
    ds.forEach(function (d) { Object.keys(n).forEach(function (k) { n[k] += d.n[k]; }); });
    return {
      tab: CONFIG_TAB,
      item: rec.label + ': ' + ds.map(function (d) { return d.name; }).join(', '),
      summary: historyCount_(n),
      details: ds.map(function (d) { return d.item + '\n' + d.details; }).join('\n\n'),
      changed: ds.length > 0, n: n
    };
  }
  const clip = function (v) {
    v = String(v);
    return v.length > 1500 ? v.slice(0, 1500) + ' …' : v;
  };
  if (rec.k === 'rename') {
    const tabs = {};
    rec.hits.forEach(function (h) { tabs[h.tab] = (tabs[h.tab] || 0) + 1; });
    return {
      tab: Object.keys(tabs).join(', '),
      item: rec.col + ': ' + rec.from + ' → ' + rec.to,
      summary: rec.hits.length + (rec.hits.length === 1 ? ' row' : ' rows') + ' renamed' +
        (rec.skipped ? ' (' + rec.skipped + ' left as they were, changed since)' : ''),
      details: Object.keys(tabs).map(function (t) {
        const keys = rec.hits.filter(function (h) { return h.tab === t; }).map(function (h) { return h.key || 'row ' + h.row; });
        return t + ': ' + keys.join(', ') + '\n− ' + rec.from + '\n+ ' + rec.to;
      }).join('\n\n'),
      changed: rec.hits.length > 0
    };
  }

  const cols = rec.cols;
  const sel = rec.sel;
  const key = historyKeyCol_(cols);
  const label = function (v, fallback) {
    if (key != null && text_(v[key])) return text_(v[key]);
    if (sel.config) return text_(v[0]) || fallback;
    return fallback;
  };
  let item;
  let name;   // its short name in a change of several sets
  if (sel.config === 'setting' && (sel.key || sel.name)) {
    const r = rec.before[0] || rec.after[0];
    name = r ? text_(r.v[0]) : sel.name || sel.key;
    item = 'Setting: ' + name;
  } else if (sel.config) {
    item = 'Config table: ' + sel.config;
    name = text_(cols[0]) + ' table';
  }
  else if (sel.all) item = 'Every row';
  else {
    const c = headerIndex_(cols)[norm_(sel.col)];
    item = (c == null ? sel.col : cols[c]) + ': ' + (sel.vals || [sel.val]).join(', ');
  }

  const lines = [];
  let cells = 0, added = 0, deleted = 0;
  const used = {};
  rec.after.forEach(function (a, i) {
    if (a.o < 0) {
      added++;
      lines.push('Added ' + label(a.v, 'a row'));
      a.v.forEach(function (v, j) { if (text_(v)) lines.push('+ ' + cols[j] + ': ' + clip(v)); });
      return;
    }
    used[a.o] = 1;
    const b = rec.before[a.o].v;
    cols.forEach(function (c, j) {
      const x = b[j] == null ? '' : String(b[j]);
      const y = a.v[j] == null ? '' : String(a.v[j]);
      if (x === y) return;
      cells++;
      lines.push(label(a.v, 'Row ' + (i + 1)) + ' · ' + c);
      lines.push('− ' + (x ? clip(x) : '(blank)'));
      lines.push('+ ' + (y ? clip(y) : '(blank)'));
    });
  });
  rec.before.forEach(function (b, k) {
    if (used[k]) return;
    deleted++;
    lines.push('Deleted ' + label(b.v, 'a row'));
    b.v.forEach(function (v, j) { if (text_(v)) lines.push('− ' + cols[j] + ': ' + clip(v)); });
  });
  // Rows moved: the kept rows not in the longest run that kept its order
  const seq = rec.after.filter(function (a) { return a.o >= 0; }).map(function (a) { return a.o; });
  const best = [];
  seq.forEach(function (o, i) {
    best[i] = 1;
    for (let j = 0; j < i; j++) if (seq[j] < o && best[j] + 1 > best[i]) best[i] = best[j] + 1;
  });
  const moved = seq.length - (seq.length ? Math.max.apply(null, best) : 0);
  if (moved) lines.push('Order changed: ' + moved + (moved === 1 ? ' row' : ' rows') + ' moved');

  const n = { cells: cells, added: added, deleted: deleted, moved: moved };
  return {
    tab: sel.config ? CONFIG_TAB : rec.tab,
    item: item,
    name: name || item,
    summary: historyCount_(n),
    details: lines.join('\n'),
    changed: cells + added + deleted + moved > 0,
    n: n
  };
}

// "2 cells changed, 1 row added" from the counts of a change
function historyCount_(n) {
  const parts = [];
  const count = function (k, one) { if (n[k]) parts.push(n[k] + ' ' + (n[k] === 1 ? one : one.replace(/^(\w+)/, '$1s'))); };
  count('cells', 'cell changed');
  count('added', 'row added');
  count('deleted', 'row deleted');
  count('moved', 'row moved');
  return parts.join(', ');
}

// Adds a record to the history. Returns { id }, or { error } when it could not be written
// (the change itself is saved either way).
function historyLog_(action, sel, rec, undoOf, restoreTo, redoOf) {
  try {
    const d = historyDescribe_(rec);
    if (!d.changed) return { id: '' };
    if (undoOf) rec.undoOf = undoOf;
    if (redoOf) rec.redoOf = redoOf;
    const sh = historySheet_(true);
    const last = sh.getLastRow();
    const ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getDisplayValues().map(function (r) { return r[0]; }) : [];
    const id = ids.some(function (v) { return /^E\d+$/.test(text_(v)); }) ? nextIds_(ids.filter(function (v) { return /^E\d+$/.test(text_(v)); }), 1)[0] : 'E0001';
    const data = JSON.stringify(rec);
    const chunks = [];
    for (let i = 0; i < data.length; i += HISTORY_CHUNK) chunks.push(data.slice(i, i + HISTORY_CHUNK));
    let details = d.details;
    if (details.length > HISTORY_DETAILS_MAX) details = details.slice(0, HISTORY_DETAILS_MAX) + '\n…';
    const canUndo = rec.k === 'rename' || rec.ok;
    const row = [id, new Date(), editorEmail_(), action, d.tab, d.item,
      (undoOf ? 'Undid ' + undoOf + (restoreTo ? ' (restore to ' + restoreTo + ')' : '') + ': ' : '') +
      (redoOf ? 'Redid ' + redoOf + ': ' : '') + d.summary, details, '', canUndo ? 'Yes' : 'No'].concat(chunks);
    // Long undo data needs more columns than a new tab has
    if (sh.getMaxColumns() < row.length) sh.insertColumnsAfter(sh.getMaxColumns(), row.length - sh.getMaxColumns());
    // Text is written as text, so a line starting with + or = never becomes a formula
    sh.getRange(last + 1, 1, 1, row.length).setValues([row.map(function (v) {
      return typeof v === 'string' && v ? "'" + v : v;
    })]);
    return { id: id };
  } catch (e) {
    return { error: e.message };
  }
}

/**
 * The whole history for Edit mode to keep in the page, newest first, without the undo data:
 * the History panel and each item's History then sort, filter and group by day in the page.
 * day is the change's date (yyyy-MM-dd) and today / yesterday the dates now, all in the
 * script's time zone, so "Today" means the same day the times show.
 * stamp: the version the page has; when the history still matches it, only { same: true } and the
 * dates come back. Long details come cut (cut: true); editHistoryDetails sends the rest.
 */
function editHistoryAll(stamp) {
  needEditor_();
  const sh = historySheet_(false);
  const zone = Session.getScriptTimeZone();
  const now = new Date();
  const out = {
    entries: [], tabName: sh ? sh.getName() : HISTORY_DEFAULT,
    today: Utilities.formatDate(now, zone, 'yyyy-MM-dd'),
    yesterday: Utilities.formatDate(new Date(now.getTime() - 86400000), zone, 'yyyy-MM-dd')
  };
  if (!sh || sh.getLastRow() < 2) return JSON.stringify(out);
  const range = sh.getRange(2, 1, sh.getLastRow() - 1, HISTORY_COLS.length - 1);
  const shown = range.getDisplayValues();
  out.stamp = editStamp_(shown, []);
  if (stamp && stamp === out.stamp) return JSON.stringify({ same: true, stamp: out.stamp, today: out.today, yesterday: out.yesterday });
  const when = range.getValues();
  out.entries = shown.map(function (r, i) {
    const t = when[i][1] instanceof Date ? when[i][1] : null;
    // A rename's details stay whole: the page finds an insight's renames by the Row IDs in them
    const cut = r[7].length > HISTORY_SEND_MAX && r[5].indexOf(' → ') < 0;
    return {
      id: r[0], ms: t ? t.getTime() : 0,
      time: t ? Utilities.formatDate(t, zone, 'MM/dd/yyyy HH:mm:ss') : r[1],
      day: t ? Utilities.formatDate(t, zone, 'yyyy-MM-dd') : '',
      editor: r[2], action: r[3], tab: r[4], item: r[5], summary: r[6],
      details: cut ? r[7].slice(0, HISTORY_SEND_MAX) : r[7], cut: cut || undefined, status: r[8], canUndo: r[9]
    };
  }).filter(function (e) { return text_(e.id); }).sort(function (a, b) {
    return b.ms - a.ms || (parseInt(b.id.replace(/\D/g, ''), 10) || 0) - (parseInt(a.id.replace(/\D/g, ''), 10) || 0);
  });
  return JSON.stringify(out);
}

// Details longer than this are sent cut in the whole history (see editHistoryAll)
const HISTORY_SEND_MAX = 2000;

/** The full details of one change (the history sends long ones cut). */
function editHistoryDetails(id) {
  needEditor_();
  const sh = historySheet_(false);
  if (!sh || sh.getLastRow() < 2) throw new Error('There is no edit history yet.');
  return sh.getRange(rowOf_(sh, id), 8).getDisplayValues()[0][0];
}

/**
 * The shared code Edit mode runs in the page, as one script (see includeScript in Code.gs):
 * finding a set's rows and list values in a kept tab, the next free IDs, and turning a report
 * tab's rows into the page's items for the live preview. The page gets the server's own functions,
 * so the panel and the preview always work the same way as editLoad and Publish.
 */
function editSharedJs_() {
  const fns = [text_, norm_, clean_, num_, isTrue_, isFalse_, headerIndex_, linkKey_, sameTitle_, reportSources_, nextIds_, configTableAt_,
    configOne_, configRowsOf_, readConfigOf_, editRowsOf_, editListsOf_, reportItemsOf_];
  const consts = {
    SETTING_NAMES: SETTING_NAMES, SETTING_ABOUT: SETTING_ABOUT, DEFAULT_TEXT: DEFAULT_TEXT, CONFIG_TABLES: CONFIG_TABLES, EDIT_LIST_COLS: EDIT_LIST_COLS, EDIT_LIST_MAX: EDIT_LIST_MAX,
    CONFIG_TAB: CONFIG_TAB, DEFAULT_SUBSECTION: DEFAULT_SUBSECTION, DEFAULT_TABS: DEFAULT_TABS, PAGE_KEYS: PAGE_KEYS
  };
  return 'const EDS = (function () {\n' +
    Object.keys(consts).map(function (k) { return 'var ' + k + ' = ' + JSON.stringify(consts[k]) + ';'; }).join('\n') + '\n' +
    fns.map(function (f) { return String(f); }).join('\n\n') + '\n' +
    'return { ' + fns.map(function (f) { return f.name + ': ' + f.name; }).concat(Object.keys(consts).map(function (k) { return k + ': ' + k; })).join(', ') + ' };\n})();';
}

/** Puts back what a change did, as a new change in the history, and publishes again. */
function editUndo(id) {
  needEditor_();
  return withEditLock_(function () {
    const sh = historySheet_(false);
    if (!sh || sh.getLastRow() < 2) throw new Error('There is no edit history yet.');
    const back = undoOne_(sh, id);
    return publishAfterEdit_(back.touched, back.logged);
  });
}

/**
 * Puts the data back to how it was right after change id was saved: every later change is undone,
 * newest first, each as its own Undo in the history, then the dashboard publishes once. An undo
 * or redo among them is undone too (which puts back what it had reversed), so each step takes the
 * rows back exactly one change. When a change cannot be undone the restore stops there; the undos
 * made so far stay and are published.
 */
function editRestore(id) {
  needEditor_();
  return withEditLock_(function () {
    const sh = historySheet_(false);
    if (!sh || sh.getLastRow() < 2) throw new Error('There is no edit history yet.');
    const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues().map(function (r) { return text_(r[0]); });
    const at = ids.indexOf(text_(id));
    if (at < 0) throw new Error('Change ' + id + ' is not in the edit history.');
    const later = ids.slice(at + 1).filter(Boolean).reverse();
    const done = [];
    const touched = { ids: [], rows: {}, tabs: [], keys: [] };
    let stopped = '';
    for (let i = 0; i < later.length; i++) {
      try {
        // Whatever its status says: the rows themselves must still be as that change left them
        const back = undoOne_(sh, later[i], id, true);
        (back.touched.ids || []).forEach(function (x) { if (touched.ids.indexOf(x) < 0) touched.ids.push(x); });
        touched.tabs = touched.tabs.concat(back.touched.tabs || [], back.touched.tab ? [back.touched.tab] : []);
        Object.keys(back.touched.rows || {}).forEach(function (r) { touched.keys.push(back.touched.tab + ' row ' + r + ':'); });
        if (back.logged.id) done.push(later[i]);
      } catch (e) {
        stopped = e.message;
        break;
      }
    }
    if (!done.length && stopped) throw new Error('Nothing was restored. ' + stopped);
    if (!done.length) throw new Error('Nothing to restore: no change was saved after ' + id + '.');
    const out = JSON.parse(publishAfterEdit_(touched, null));
    out.undone = done;
    out.stopped = stopped;
    return JSON.stringify(out);
  });
}

// Sheet row of a change in the history tab, or an error
function rowOf_(sh, id) {
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) if (text_(ids[i][0]) === text_(id)) return i + 2;
  throw new Error('Change ' + id + ' is not in the edit history.');
}

// Undoes one change and logs the undo. restoreTo: the change a restore goes back to, for the summary.
// any: undone or not (a restore undoes every later change in turn).
function undoOne_(sh, id, restoreTo, any) {
  const r = rowOf_(sh, id);
  const row = sh.getRange(r, 1, 1, sh.getLastColumn()).getValues()[0];
  if (!any && /^undone/i.test(text_(row[8]))) throw new Error('Change ' + id + ' is already undone (' + text_(row[8]) + ').');
  if (text_(row[9]) !== 'Yes') throw new Error('Change ' + id + ' cannot be undone: its rows could not be found as one set after it was saved.');
  let rec;
  try {
    rec = JSON.parse(row.slice(HISTORY_COLS.length - 1).map(function (v) { return v == null ? '' : String(v); }).join(''));
  } catch (e) {
    throw new Error('The undo data of change ' + id + ' is damaged, so it cannot be undone.');
  }

  const back = rec.k === 'rename' ? undoRename_(rec, id) : rec.k === 'multi' ? undoMulti_(rec, id) : undoRows_(rec, id);
  const logged = historyLog_(restoreTo ? 'Restore' : 'Undo', rec.sel || null, back.rec, id, restoreTo);
  if (logged.id) historyFlip_(sh, id, false, logged.id);
  return { touched: back.touched, logged: logged };
}

// Keeps the Status column true after an undo or a redo: change id is now out of effect (on false)
// or in effect again (on true) because of the new change by. It passes on to the changes it is
// linked to: undoing an undo puts the change it undid back in effect, undoing a redo takes the
// change it redid out again, and redoing an undo takes its change out again.
function historyFlip_(sh, id, on, by) {
  const cells = sh.getRange(2, 1, sh.getLastRow() - 1, 9).getDisplayValues();
  const at = {};
  cells.forEach(function (r, i) {
    const k = text_(r[0]);
    if (!k) return;
    const m = text_(r[6]).match(/^(Undid|Redid) (E\d+)/);
    at[k] = { row: i + 2, st: text_(r[8]), undid: m && m[1] === 'Undid' ? m[2] : '', redid: m && m[1] === 'Redid' ? m[2] : '' };
  });
  const set = {};
  const isOn = function (x) { return !/^undone/i.test(set[x] != null ? set[x] : at[x].st); };
  const flip = function (x, want, top) {
    const e = at[x];
    if (!e || x === by || (!top && isOn(x) === want)) return;
    set[x] = (want ? 'Redone by ' : 'Undone by ') + by;
    if (e.undid) flip(e.undid, !want);
    if (e.redid) flip(e.redid, want);
    Object.keys(at).forEach(function (k) {
      // Back in effect: an undo of it still in effect is not any more
      if (want && at[k].undid === x && isOn(k)) flip(k, false);
      // Out of effect: a redo of it is out too, and what it had undone is back
      if (!want && at[k].redid === x && isOn(k)) flip(k, false);
      if (!want && at[k].st === 'Undone by ' + x) flip(k, true);
    });
  };
  flip(text_(id), on, true);
  Object.keys(set).forEach(function (k) { sh.getRange(at[k].row, 9).setValue("'" + set[k]); });
}

// The rows of a saved set as they are now, or an error when they are no longer as the change left them
function rowsAsLeft_(rec, id) {
  const sh = editTab_(rec.sel).sh;
  const cur = editRows_(sh, rec.sel);
  // Formula cells are left out: a formula's result can change on its own
  const same = cur.rows.length === rec.after.length && cur.rows.every(function (r, i) {
    const a = rec.after[i].v;
    const n = Math.max(r.v.length, a.length);
    for (let j = 0; j < n; j++) {
      if (r.f && r.f[j]) continue;
      if ((r.v[j] == null ? '' : r.v[j]) !== (a[j] == null ? '' : a[j])) return false;
    }
    return true;
  });
  if (!same) {
    throw new Error('Change ' + id + ' cannot be undone: its rows were changed again after it. Undo the later changes to ' +
      historyDescribe_(rec).item + ' first, newest first.');
  }
  return { sh: sh, cur: cur };
}

// Undo of several sets saved as one change: all of them, or none when any changed since
function undoMulti_(rec, id) {
  rec.parts.forEach(function (p) { rowsAsLeft_(p, id); });
  const recs = [];
  const tabs = [];
  rec.parts.forEach(function (p) {
    const back = undoRows_(p, id);
    recs.push(back.rec);
    if (tabs.indexOf(back.touched.tab) < 0) tabs.push(back.touched.tab);
  });
  return { touched: { ids: [], rows: {}, tabs: tabs }, rec: { k: 'multi', label: rec.label, parts: recs, ok: recs.every(function (r) { return r.ok; }) } };
}

// Redo of several sets saved as one change: each set that still has something to redo
function redoMulti_(rec, id) {
  const recs = [];
  const tabs = [];
  let missing = [];
  let nothing = '';
  rec.parts.forEach(function (p) {
    let again;
    try {
      again = redoRows_(p, id);
    } catch (e) {
      if (!/^Nothing to redo/.test(e.message)) throw e;
      nothing = e.message;
      return;
    }
    recs.push(again.rec);
    missing = missing.concat(again.missing);
    if (tabs.indexOf(again.touched.tab) < 0) tabs.push(again.touched.tab);
  });
  if (!recs.length) throw new Error(nothing || 'Nothing to redo.');
  return { touched: { ids: [], rows: {}, tabs: tabs }, rec: { k: 'multi', label: rec.label, parts: recs, ok: recs.every(function (r) { return r.ok; }) }, missing: missing };
}

function undoRows_(rec, id) {
  const got = rowsAsLeft_(rec, id);
  const sh = got.sh;
  const cur = got.cur;
  const want = rec.before.map(function (b, k) {
    let i = -1;
    rec.after.forEach(function (a, n) { if (a.o === k) i = n; });
    return i >= 0 ? { row: cur.rows[i].row, v: b.v.slice() } : { v: b.v.slice(), f: b.f, t: b.t };
  });
  const sel = {};
  Object.keys(rec.sel).forEach(function (k) { sel[k] = rec.sel[k]; });
  if (!cur.rows.length) {
    // The rows go back under the insight (or row) that was above them, else above the one that was
    // below them, else where they were. Only an insight or row still in the tab counts.
    const p = rec.prev || {};
    const nx = rec.next || {};
    delete sel.at;
    delete sel.after;
    const ic = headerIndex_(cur.cols)['insight id'];
    const kc = historyKeyCol_(cur.cols);
    const rowOfIt = function (o) {
      for (let i = 1; i < cur.all.length; i++) {
        if (o.ins && ic != null && norm_(cur.all[i][ic]) === norm_(o.ins)) return i + 1;
        if (o.key && kc != null && text_(cur.all[i][kc]) === o.key) return i + 1;
      }
      return 0;
    };
    if (p.ins && rowOfIt(p)) sel.after = p.ins;
    else if (p.key && rowOfIt(p)) sel.atRow = rowOfIt(p) + 1;
    else if (rowOfIt(nx)) sel.atRow = rowOfIt(nx);
    else if (p.top) sel.at = 'top';
    if (!sel.after && !sel.at && !sel.atRow && rec.start) sel.atRow = rec.start;
  }
  chipLinks_(sh, cur, want);
  const touched = applyRows_(sh, sel, cur, want, true);
  if (rec.gaps) placeRows_(sh, rec.sel, rec.gaps, touched);
  return { touched: touched, rec: rowsRecord_(sh, rec.sel, cur, want) };
}

/**
 * Does a change again, as a new change in the history (Redo), and publishes again. Only what the
 * change itself did is done again, on the rows as they are now: the cells it changed get the text
 * it saved, the rows it added are added (unless they are still there), the rows it deleted are
 * deleted and the rows it moved go back in its order. Every other cell and row stays as it is, so
 * later changes by other editors, or a CSV import, are kept. A redo can be undone like any change.
 */
function editRedo(id) {
  needEditor_();
  return withEditLock_(function () {
    const sh = historySheet_(false);
    if (!sh || sh.getLastRow() < 2) throw new Error('There is no edit history yet.');
    const r = rowOf_(sh, id);
    const row = sh.getRange(r, 1, 1, sh.getLastColumn()).getValues()[0];
    if (text_(row[9]) !== 'Yes') throw new Error('Change ' + id + ' cannot be redone: its rows could not be found as one set after it was saved.');
    let rec;
    try {
      rec = JSON.parse(row.slice(HISTORY_COLS.length - 1).map(function (v) { return v == null ? '' : String(v); }).join(''));
    } catch (e) {
      throw new Error('The data of change ' + id + ' is damaged, so it cannot be redone.');
    }
    const again = rec.k === 'rename' ? redoRename_(rec, id) : rec.k === 'multi' ? redoMulti_(rec, id) : redoRows_(rec, id);
    const logged = historyLog_('Redo', rec.sel || null, again.rec, '', '', id);
    // The undo that had reversed this change is reversed in turn (see historyFlip_)
    if (logged.id) historyFlip_(sh, id, true, logged.id);
    const out = JSON.parse(publishAfterEdit_(again.touched, logged));
    out.missing = again.missing;
    return JSON.stringify(out);
  });
}

// Redo of a save (see editRedo). Rows are matched by Row-ID or post_id (in the Config tab by
// their first cell) and columns by name, so a column added or moved since does not matter.
function redoRows_(rec, id) {
  const sh = editTab_(rec.sel).sh;
  const cur = editRows_(sh, rec.sel);
  const idx = headerIndex_(cur.cols);
  const at = rec.cols.map(function (c) { return idx[norm_(String(c).replace(/\(.*?\)/g, ''))]; });
  const rk = historyKeyCol_(rec.cols);
  const ck = historyKeyCol_(cur.cols);
  const keyOf = function (v, c) { return text_(v[c == null ? 0 : c]); };
  const str = function (x) { return x == null ? '' : String(x); };
  let want = cur.rows.map(function (r) { return { row: r.row, v: r.v.slice(), k: keyOf(r.v, ck) }; });
  const find = function (key) {
    if (!key) return null;
    for (let i = 0; i < want.length; i++) if (want[i].k === key) return want[i];
    return null;
  };
  let cells = 0, added = 0, deleted = 0, moved = 0;
  const missing = [];
  // The cells the change changed (from: the row before it; null for a row it added: every filled cell)
  const setCells = function (w, from, to) {
    rec.cols.forEach(function (c, j) {
      const y = str(to[j]);
      if (from ? str(from[j]) === y : !y) return;
      if (at[j] == null) return;
      if (w.v[at[j]] !== y) { w.v[at[j]] = y; cells++; }
    });
  };
  const placed = [];   // the row now standing for each row the change left, in its order
  rec.after.forEach(function (a, i) {
    if (a.o >= 0) {
      const b = rec.before[a.o].v;
      const w = find(keyOf(a.v, rk)) || find(keyOf(b, rk));
      if (!w) { missing.push(keyOf(a.v, rk) || 'row ' + (i + 1)); return; }
      setCells(w, b, a.v);
      placed.push(w);
      return;
    }
    const old = find(keyOf(a.v, rk));
    if (old) { setCells(old, null, a.v); placed.push(old); return; }
    // Added again, under the row placed before it (else at the top of the set)
    const v = cur.cols.map(function () { return ''; });
    rec.cols.forEach(function (c, j) { if (at[j] != null) v[at[j]] = str(a.v[j]); });
    const w = { v: v, k: keyOf(a.v, rk) };
    const prev = placed.length ? want.indexOf(placed[placed.length - 1]) : -1;
    want.splice(prev + 1, 0, w);
    placed.push(w);
    added++;
  });
  // Rows it deleted
  const kept = {};
  rec.after.forEach(function (a) { if (a.o >= 0) kept[a.o] = 1; });
  rec.before.forEach(function (b, k) {
    if (kept[k]) return;
    const w = find(keyOf(b.v, rk));
    if (!w) return;
    want.splice(want.indexOf(w), 1);
    deleted++;
  });
  // Its order, for the rows it left: they take the places these rows have now, in its order
  const slots = placed.map(function (w) { return want.indexOf(w); }).filter(function (i) { return i >= 0; }).sort(function (x, y) { return x - y; });
  const inSet = placed.filter(function (w) { return want.indexOf(w) >= 0; });
  slots.forEach(function (s, i) { if (want[s] !== inSet[i]) moved++; });
  const order = want.slice();
  slots.forEach(function (s, i) { order[s] = inSet[i]; });
  // Only when the change itself moved rows
  if (historyDescribe_(rec).summary.indexOf('moved') >= 0) want = order;
  else moved = 0;

  if (!cells && !added && !deleted && !moved) {
    throw new Error('Nothing to redo: what change ' + id + ' did is already in the sheet' +
      (missing.length ? ' (rows no longer there: ' + missing.join(', ') + ')' : '') + '.');
  }
  const out = want.map(function (w) { return w.row ? { row: w.row, v: w.v } : { v: w.v }; });
  const sel = {};
  Object.keys(rec.sel).forEach(function (k) { sel[k] = rec.sel[k]; });
  if (!cur.rows.length && !sel.after && !sel.at && rec.start) sel.atRow = rec.start;
  chipLinks_(sh, cur, out);
  const touched = applyRows_(sh, sel, cur, out, true);
  return { touched: touched, rec: rowsRecord_(sh, rec.sel, cur, out), missing: missing };
}

// Redo of a rename: the rows it renamed that still hold the old name get the new one again
function redoRename_(rec, id) {
  const hits = [];
  let skipped = 0;
  const tabs = {};
  // By tab and column: a hit in the Config tab names its column (c)
  rec.hits.forEach(function (h) { const k = h.tab + '|' + (h.c == null ? '' : h.c); (tabs[k] = tabs[k] || []).push(h); });
  Object.keys(tabs).forEach(function (k) {
    const tab = tabs[k][0].tab;
    const sh = renameTab_(tab);
    const values = sh.getDataRange().getValues();
    const c = tabs[k][0].c != null ? tabs[k][0].c : headerIndex_(values[0])[norm_(rec.col)];
    if (c == null) { skipped += tabs[k].length; return; }
    const key = historyKeyCol_(values[0]);
    const formulas = sh.getRange(1, c + 1, values.length, 1).getFormulas();
    const rows = {};   // new name -> rows
    tabs[k].forEach(function (h) {
      let i = -1;
      if (h.key && key != null) {
        for (let k = 1; k < values.length; k++) if (text_(values[k][key]) === h.key) { i = k; break; }
      } else i = h.row - 1;
      if (i < 1 || i >= values.length || formulas[i][0]) { skipped++; return; }
      if (norm_(values[i][c]) === norm_(h.now)) return;   // already renamed
      if (norm_(values[i][c]) !== norm_(h.old)) { skipped++; return; }
      (rows[h.now] = rows[h.now] || []).push(i + 1);
      hits.push({ tab: sh.getName(), row: i + 1, key: h.key, old: text_(values[i][c]), now: h.now, c: h.c });
    });
    Object.keys(rows).forEach(function (name) {
      configForget_();
      setCells_(sh, rows[name], c, name);
    });
  });
  if (!hits.length) throw new Error('Nothing to redo: ' + (skipped ? 'the rows change ' + id + ' renamed now hold another name, or are gone.' : 'every row change ' + id + ' renamed still has the new name.'));
  return { touched: { ids: [], rows: {}, tabs: renameTabs_(rec) }, rec: { k: 'rename', col: rec.col, from: rec.from, to: rec.to, hits: hits, skipped: skipped }, missing: [] };
}

// The tab a rename hit is in (the Config tab for a Report section row)
function renameTab_(tab) {
  return norm_(tab) === norm_(CONFIG_TAB) ? editTab_({ config: 'setting' }).sh : editTab_({ tab: tab }).sh;
}

function renameTabs_(rec) {
  const out = [];
  rec.hits.forEach(function (h) { if (out.indexOf(h.tab) < 0) out.push(h.tab); });
  return out;
}

// Undo of a set spread over the tab: each row goes back under the row that was above its run.
// Left as it is when a row it needs was removed since.
function placeRows_(sh, sel, gaps, touched) {
  const set = editRows_(sh, sel);
  if (set.rows.length !== gaps.length) return;
  const kc = historyKeyCol_(set.cols);
  if (kc == null) return;
  const where = {};
  set.rows.forEach(function (r, k) { where[r.row] = 'S' + k; });
  // The tab below its header, as S<k> (row k of the set) or the key of another row
  const sheet = [];
  for (let i = 2; i <= set.all.length; i++) sheet.push(where[i] || 'N' + text_(set.all[i - 1][kc]));
  if (gaps.some(function (g) { return g && sheet.indexOf('N' + g) < 0; })) return;
  const last = {};
  gaps.forEach(function (g, k) {
    const after = last[g] || (g ? 'N' + g : null);
    const want = after ? sheet.indexOf(after) + 1 : 0;
    const now = sheet.indexOf('S' + k);
    last[g] = 'S' + k;
    if (now === want) return;
    // moveRows takes the row to go above, counted before the move
    sh.moveRows(sh.getRange(now + 2, 1, 1, 1), want + 2);
    sheet.splice(now, 1);
    sheet.splice(want > now ? want - 1 : want, 0, 'S' + k);
    touched.rows[(want > now ? want - 1 : want) + 2] = 1;
  });
}

function undoRename_(rec, id) {
  const hits = [];
  let skipped = 0;
  const tabs = {};
  // By tab and column: a hit in the Config tab names its column (c)
  rec.hits.forEach(function (h) { const k = h.tab + '|' + (h.c == null ? '' : h.c); (tabs[k] = tabs[k] || []).push(h); });
  Object.keys(tabs).forEach(function (k) {
    const tab = tabs[k][0].tab;
    const sh = renameTab_(tab);
    const values = sh.getDataRange().getValues();
    const c = tabs[k][0].c != null ? tabs[k][0].c : headerIndex_(values[0])[norm_(rec.col)];
    if (c == null) { skipped += tabs[k].length; return; }
    const key = historyKeyCol_(values[0]);
    const formulas = sh.getRange(1, c + 1, values.length, 1).getFormulas();
    const back = {};   // old name -> rows
    tabs[k].forEach(function (h) {
      let i = -1;
      if (h.key && key != null) {
        for (let k = 1; k < values.length; k++) if (text_(values[k][key]) === h.key) { i = k; break; }
      } else i = h.row - 1;
      if (i < 1 || i >= values.length || formulas[i][0] || norm_(values[i][c]) !== norm_(h.now)) { skipped++; return; }
      (back[h.old] = back[h.old] || []).push(i + 1);
      hits.push({ tab: sh.getName(), row: i + 1, key: h.key, old: text_(values[i][c]), now: h.old, c: h.c });
    });
    // One call per old name
    Object.keys(back).forEach(function (old) {
      configForget_();
      setCells_(sh, back[old], c, old);
    });
  });
  if (!hits.length) throw new Error('Change ' + id + ' cannot be undone: no row holds "' + rec.to + '" any more.');
  return { touched: { ids: [], rows: {}, tabs: renameTabs_(rec) }, rec: { k: 'rename', col: rec.col, from: rec.to, to: rec.from, hits: hits, skipped: skipped } };
}


