
/**
 * Publish: reads the sheet tabs, joins them by Insight ID and Source number,
 * and saves the dashboard data file to Drive.
 * Nothing in the sheet is changed, except by fillInsightIds.
 */

// Wording used when the sheet leaves something blank. The geography of evidence with none is the
// Config "Global name" (DEFAULT_TEXT.globalName in Config.gs).
const DEFAULT_SUBSECTION = 'Findings';
const DEFAULT_GROUP = 'Further findings';

/** Menu: Publish */
function publish() {
  const ui = SpreadsheetApp.getUi();
  const res = buildBundle_(SpreadsheetApp.getActive());
  saveBundle_(res.bundle, res.dataFile);

  const b = res.bundle;
  // Insights and groups are only counted when the Insights page data was published
  let msg = b.ins.length
    ? 'Published ' + b.ins.length + ' insights in ' + b.groups.length + ' groups from ' + Object.keys(b.src).length + ' sources.'
    : 'Published ' + Object.keys(b.src).length + ' sources.';
  if (b.reports.length) {
    msg += '\nReports: ' + b.reports.map(function (r) {
      return r.name + ' (' + r.items.length + ' insights)';
    }).join(', ') + '.';
  }
  if (b.voice) {
    msg += '\nShare of voice: ' + b.voice.posts.length + ' posts in ' + b.voice.topics.length + ' topics';
    if (b.voice.hasDupes) msg += ', ' + b.voice.dupTotal + ' duplicate posts (N2)';
    msg += '.';
  }
  if (res.warnings.length) {
    msg += '\n\nCheck these:\n- ' + res.warnings.slice(0, 25).join('\n- ');
    if (res.warnings.length > 25) msg += '\n...and ' + (res.warnings.length - 25) + ' more';
  }
  if (res.content) msg = 'Content from: ' + res.content + '\n\n' + msg;
  ui.alert(b.cfg.title, msg, ui.ButtonSet.OK);
}

/** Menu: fills blank Insight ID cells with the next free number. Never changes existing IDs. */
function fillInsightIds() {
  const ss = SpreadsheetApp.getActive();
  const tabs = readConfig_(ss, []).tabs;
  if (tabs.contentSheet) {
    SpreadsheetApp.getUi().alert('This sheet reads its content from the Content sheet set in Config. Fill the Insight IDs there.');
    return;
  }
  const tab = tabs.insights;
  const sh = getTab_(ss, tab);
  if (!sh) throw new Error('Tab "' + tab + '" not found');
  const values = sh.getDataRange().getValues();
  const col = headerIndex_(values[0])['insight id'];
  if (col == null) throw new Error('No "Insight ID" column in ' + tab);

  let max = 0;
  values.forEach(function (r, i) {
    const m = i && String(r[col]).match(/^I-(\d+)$/);
    if (m) max = Math.max(max, +m[1]);
  });

  let filled = 0;
  const out = values.slice(1).map(function (r) {
    const hasInsight = r.some(function (v, j) { return j !== col && String(v).trim() !== ''; });
    if (r[col] === '' && hasInsight) {
      filled++;
      return ['I-' + pad4_(++max)];
    }
    return [r[col]];
  });
  sh.getRange(2, col + 1, out.length, 1).setValues(out);
  SpreadsheetApp.getUi().alert('Filled ' + filled + ' Insight IDs.');
}

/* =========================================================================
 * Bundle
 * ========================================================================= */

// The tab list while Publish runs, so it is read from the spreadsheet once, not once per tab
let TABS_ = null;

function buildBundle_(ss, reuse) {
  reuse = reuse || {};
  TABS_ = [];
  const checks = imageChecksLoad_();
  try {
    return buildBundleNow_(ss, reuse);
  } finally {
    TABS_ = null;
    imageChecksSave_(checks);
  }
}

// reuse (from a save on the page, see publishAfterEdit_ in Edit.gs): parts of the last published
// data whose tabs did not change, used as they are instead of read again: ins (the Insights page
// data) and voice (Share of voice)
function buildBundleNow_(ss, reuse) {
  const warnings = [];
  const conf = readConfig_(ss, warnings);
  conf.page.logo = logoAddress_(conf.page.logo, warnings);
  const tabs = conf.tabs;
  // Config always comes from this sheet; the content tabs from the Content sheet when Config names one
  ss = contentSheet_(tabs.contentSheet) || ss;
  const focus = conf.page.countries.filter(function (c) { return c.focus; }).map(function (c) { return c.name; });
  const cfg = {
    sections: conf.page.sections,
    subsectionOrder: conf.page.subsectionOrder,
    products: conf.page.products,
    focus: focus,
    hiddenReports: conf.page.countries.filter(function (c) { return !c.report; }).map(function (c) { return norm_(c.name); })
      .concat(conf.hiddenReports),
    reportPrefix: tabs.reportPrefix,
    reportSections: conf.reportSections
  };
  const srcRows = readTab_(ss, tabs.sources, true);
  const sdetRows = readTab_(ss, tabs.sourceDetails, false);

  // ---- Sources ----
  const sdet = {};
  sdetRows.forEach(function (r) {
    const n = num_(r['source number']);
    if (n != null) sdet[n] = r;
  });

  const src = {};
  srcRows.forEach(function (r) {
    const n = num_(r['source number']);
    if (n == null) return;
    const x = sdet[n] || {};
    const yearRaw = String(x['year'] || r['year of publication'] || '');
    // Source-details Public link first, else the Sources tab's Source Link
    const link = text_(x['public link']) || (text_(r['source link']).match(/https?:\/\/\S+/) || [''])[0];
    const method = clean_(r['methodalogy'] || r['methodology']);
    const notesLink = text_(r['document link']);

    src[n] = {
      n: n,
      title: clean_(r['source title']),
      pub: clean_(r['name of the source']),
      type: clean_(r['source type']),
      grp: text_(x['source type group']) || 'Other',
      year: (yearRaw.match(/\d{4}/) || [''])[0],
      period: clean_(r['period of the data used']),
      method: method.length > 60 ? method : '',
      desc: clean_(r['description']),
      summary: clean_(r['summary']),
      access: clean_(r['access type']),
      geo: clean_(r['geography focus']) || conf.page.text.globalName,
      secs: clean_(r['sections covered']),
      preview: previewUrl_(link),
      link: previewUrl_(link) ? '' : link,
      open: link,
      notes: notesUrl_(notesLink)
    };
  });

  // Report tabs (country reports and other reports)
  const rep = buildReports_(ss, src, srcRows, cfg, warnings);

  // Share of voice posts, when Config names their tab and the page is shown
  const shown = conf.page.pages.map(function (p) { return p.key; });
  let voice = null;
  if (tabs.voice && shown.indexOf('voice') >= 0) voice = reuse.voice || buildVoice_(ss, tabs, conf, warnings);

  // Insights page data (the Insights tab). The page only needs it while the Insights page or Project
  // analytics is shown, or a focus country has no report tab (its Country reports tab then lists
  // its insights by section). Otherwise it is left out, so Publish does not read the Insights tab
  // or check its figures.
  const needIns = shown.indexOf('insights') >= 0 || conf.page.analytics.show ||
    focus.some(function (c) {
      return !rep.reports.some(function (r) { return r.name === c; });
    });
  const insData = !needIns ? { ins: [], groups: [], hl: [] } :
    reuse.ins && reuse.ins.ins.length ? reuse.ins : buildInsights_(ss, tabs, conf, cfg, focus, src, warnings);
  const outIns = insData.ins;
  const outGroups = insData.groups;
  const hl = insData.hl;

  // Only the sources that published insights and reports use
  const used = {};
  outIns.forEach(function (x) { used[x.s] = src[x.s]; });
  const useSource = function (s) { if (s.s != null) used[s.s] = src[s.s]; };
  rep.rins.forEach(function (e) { e.src.forEach(useSource); });
  rep.reports.forEach(function (r) {
    r.items.forEach(function (x) { x.b.forEach(function (b) { if (b.src) useSource(b.src); }); });
  });

  const figs = unique_([].concat.apply([], outIns.map(function (x) { return x.im; })
    .concat(rep.rins.map(function (e) { return e.im; }))));

  return {
    bundle: {
      cfg: conf.page,
      ins: outIns,
      groups: outGroups,
      src: used,
      hl: hl,
      khl: keyHighlights_(ss, tabs.keyHighlights, focus, warnings),
      reports: rep.reports,
      // Every report tab's name, the hidden ones too (Customise this page lists them)
      reportTabs: rep.names,
      // The Sources tab's name, for Edit source and Add a source in Edit mode
      sourcesTab: tabs.sources || '',
      rins: rep.rins,
      figs: figs,
      // Each figure's size and a tiny blurred preview, so the page shows it at once (see figureInfo_)
      fig: figureInfo_(figs, reuse.fig !== undefined ? reuse.fig : lastFigureInfo_()),
      voice: voice,
      published: new Date().toISOString()
    },
    dataFile: conf.dataFile,
    content: tabs.contentSheet ? ss.getName() : '',
    warnings: warnings
  };
}

// The Insights page data: insights (Insights tab joined with Insight-details), groups, Home highlights
function buildInsights_(ss, tabs, conf, cfg, focus, src, warnings) {
  const insRows = readTab_(ss, tabs.insights, true);
  const detRows = readTab_(ss, tabs.details, false);

  // Insight-details by Insight ID
  const det = {};
  detRows.forEach(function (r) {
    const id = text_(r['insight id']);
    if (id) det[id] = r;
  });

  // ---- Insights ----
  const kept = [];
  insRows.forEach(function (r) {
    const text = clean_(r['insights']);
    const iid = text_(r['insight id']);
    if (!text) {
      // A row with an ID or a verbatim but no insight text is listed, not dropped silently
      if (iid || text_(r['verbatim/visuals'])) warnings.push((iid || 'Row ' + r._row) + ': the Insights cell is empty, so it was left out');
      return;
    }

    const d = iid ? det[iid] : null;
    if (conf.onlyGrouped && !(d && text_(d['group']))) return;
    if (!iid) warnings.push('Row ' + r._row + ': no Insight ID');
    if (d && isFalse_(d['show'])) return;

    // Section and subsection come from verbatim-insight; Insight-details may override them
    const sectionText = text_(d && d['section name']) || text_(r['section']);
    const sec = matchSection_(sectionText, cfg.sections);
    if (!sec) {
      warnings.push((iid || 'Row ' + r._row) + ': section "' + sectionText +
        '" does not match a section in the ' + CONFIG_TAB + ' tab (Section table), so it was left out');
      return;
    }
    const sub = text_(d && d['subsection name']) || text_(r['subsection']);

    // Drive links inside a verbatim are its figures; the rest is its text or table
    const orig = splitFigures_(clean_(r['verbatim/visuals']));
    const eng = splitFigures_(clean_(r['verbatim english version']));
    // A linked Drive file that is not an image (a slide deck, a PDF) shows as a link instead
    const files = [];
    const figs = unique_(eng.links.concat(orig.links, text_(d && d['image file']) ? [text_(d['image file'])] : []))
      .map(function (l) { return checkImage_(l, iid, warnings, files); })
      .filter(Boolean);
    const company = text_(r['company']);

    kept.push({
      iid: iid,
      row: r._row,
      s: num_(r['source number']),
      t: text,
      v: eng.text || orig.text,
      vo: (eng.text && orig.text && eng.text !== orig.text) ? orig.text : '',
      co: company,
      c: text_(r['country']) || conf.page.text.globalName,
      sec: sec,
      ch: matchSubsection_(sub, cfg.subsectionOrder) || DEFAULT_SUBSECTION,
      pr: products_(text + ' ' + (eng.text || orig.text) + ' ' + company, cfg.products),
      grp: d ? text_(d['group']) : '',
      order: d ? num_(d['insight order']) : null,
      gorder: d ? num_(d['group order']) : null,
      hl: d ? highlightRank_(d['home highlight']) : null,
      vt: figs.length && !(eng.text || orig.text) ? 'Figure' : (d ? text_(d['verbatim type']) : ''),
      im: figs,
      fl: files
    });
  });

  kept.forEach(function (x) {
    if (x.s == null || !src[x.s]) warnings.push((x.iid || 'Row ' + x.row) + ': source ' + x.s + ' not found in Sources');
    x.y = src[x.s] ? src[x.s].year : '';
  });
  const ins = kept.filter(function (x) { return x.s != null && src[x.s]; });

  // ---- Groups: one per section + subsection + group name ----
  const gmap = {};
  ins.forEach(function (x) {
    const name = x.grp || DEFAULT_GROUP;
    const key = x.sec + '|' + x.ch + '|' + name;
    (gmap[key] = gmap[key] || { name: name, sec: x.sec, ch: x.ch, list: [] }).list.push(x);
  });

  const secRank = function (sec) {
    return cfg.sections.map(function (s) { return s.name; }).indexOf(sec);
  };
  const subRank = function (sec, ch) {
    const i = cfg.subsectionOrder.indexOf(ch);
    return i < 0 ? 999 : i;
  };
  const scopeRank = function (c) {
    const i = focus.indexOf(c);
    return i >= 0 ? i : (c === conf.page.text.globalName ? 100 : 50);
  };

  const groups = Object.keys(gmap).map(function (k) { return gmap[k]; });
  groups.forEach(function (g) {
    // Insight order inside the group, then source year, then sheet row
    g.list.sort(function (a, b) {
      const ao = a.order == null ? Infinity : a.order;
      const bo = b.order == null ? Infinity : b.order;
      return ao - bo || String(a.y).localeCompare(String(b.y)) || a.row - b.row;
    });

    g.scope = mostCommon_(g.list.map(function (x) { return x.c; })) || conf.page.text.globalName;

    // Main product only when most insights in the group mention it
    const top = mostCommon_([].concat.apply([], g.list.map(function (x) { return x.pr; })));
    const share = g.list.filter(function (x) { return x.pr.indexOf(top) >= 0; }).length / g.list.length;
    g.prod = top && share > 0.5 ? top : '';

    g.firstRow = Math.min.apply(null, g.list.map(function (x) { return x.row; }));

    // Group order: smallest value on any of its insights; blank sorts last
    const go = g.list.map(function (x) { return x.gorder; }).filter(function (v) { return v != null; });
    g.gorder = go.length ? Math.min.apply(null, go) : Infinity;
  });

  groups.sort(function (a, b) {
    return secRank(a.sec) - secRank(b.sec) ||
      subRank(a.sec, a.ch) - subRank(b.sec, b.ch) ||
      a.ch.localeCompare(b.ch) ||
      (a.gorder - b.gorder || 0) ||
      scopeRank(a.scope) - scopeRank(b.scope) ||
      a.firstRow - b.firstRow;
  });

  // ---- Final ids: insight id = position in the list (the page relies on this) ----
  const outIns = [];
  const outGroups = groups.map(function (g, gi) {
    const items = g.list.map(function (x) {
      const o = {
        id: outIns.length, iid: x.iid, s: x.s, t: x.t, v: x.v, vo: x.vo, co: x.co, c: x.c,
        sec: x.sec, ch: x.ch, pr: x.pr, g: gi, y: x.y, vt: x.vt, im: x.im, fl: x.fl, _hl: x.hl
      };
      outIns.push(o);
      return o.id;
    });
    return { id: gi, name: g.name, sec: g.sec, ch: g.ch, scope: g.scope, prod: g.prod, items: items, rel: [] };
  });

  // Related groups: same main product or same focus country, in another section
  outGroups.forEach(function (g) {
    g.rel = outGroups
      .filter(function (o) {
        return o.sec !== g.sec &&
          ((g.prod && o.prod === g.prod) || (focus.indexOf(g.scope) >= 0 && o.scope === g.scope));
      })
      .slice(0, 2)
      .map(function (o) { return o.id; });
  });

  // Home highlights: up to 3 per section.
  // Home highlight is a tick or a rank (1 shows first); ties keep the page order.
  // Only insights about a focus country are highlighted; a rank on any other insight is listed.
  outIns.forEach(function (x) {
    if (x._hl != null && focus.indexOf(x.c) < 0) {
      warnings.push(x.iid + ': Home highlight is set, but its country (' + x.c + ') is not a focus country, so it is not shown on Home');
      x._hl = null;
    }
  });
  const byRank = function (xs) {
    return xs.slice().sort(function (a, b) { return a._hl - b._hl || a.id - b.id; });
  };
  const hl = [];
  cfg.sections.forEach(function (s) {
    const ids = byRank(outIns.filter(function (x) { return x._hl != null && x.sec === s.name; }))
      .slice(0, 3)
      .map(function (x) { return x.id; });
    if (ids.length) hl.push([s.name, ids]);
  });
  outIns.forEach(function (x) { delete x._hl; });

  return { ins: outIns, groups: outGroups, hl: hl };
}

/* =========================================================================
 * Reports: one tab per report ("Report - <name>"), shown exactly in sheet order.
 *
 * Each row is one line of the report. Columns: Row-ID, Insight-ID, Section,
 * Subsection, Group, Insight heading, Block, Level, Label, Text, Source number,
 * Source title, Source link, Image file.
 * Rows that share an Insight-ID make one insight card. Block says what the line
 * is: Insight, Point, Cohort, Verbatim, Translation, Source, Image, Text, Note,
 * Table (markdown; Label is its title), Figure detail (an axis or legend line of
 * the table or image before it), Verbatim image or Verbatim table (a figure or table
 * that is part of the evidence; a Translation right after a Verbatim table is that table
 * with its wording translated), Verbatim heading (a heading over the verbatims after
 * it) or Abbreviation (Label: an abbreviation the insight spells out, Text: its full form).
 * Level (optional) is how deep the line sits: 0 the insight, 1 a sub-bullet, 2 deeper.
 * Summary rows are the executive summary; Abbreviations rows hold the report's
 * abbreviations ("ABBR: full form", separated by " ; " or line breaks).
 * Several sources in one cell are separated by " ; ", in the same order in
 * Source number, Source title and Source link.
 * ========================================================================= */

function buildReports_(ss, src, srcRows, cfg, warnings) {
  // "Report - Costa Rica", "Report-Costa Rica" and "Report – Costa Rica" all match the prefix
  const words = String(cfg.reportPrefix || 'Report -').replace(/[-–—]/g, ' ').trim().split(/\s+/);
  const prefix = new RegExp('^\\s*' + words.map(escapeRegex_).join('\\s*') + '\\s*[-–—:]\\s*', 'i');

  // Sources tab links (Source Link and Source-details Public link) -> source number
  const byLink = {};
  srcRows.forEach(function (r) {
    const n = num_(r['source number']);
    if (n == null || !src[n]) return;
    [r['source link'], src[n].open].forEach(function (l) {
      const k = linkKey_(l);
      if (k && byLink[k] == null) byLink[k] = n;
    });
  });

  const reports = [];
  const rins = [];
  const names = [];

  ss.getSheets().forEach(function (sh) {
    const tab = sh.getName().trim();
    const m = tab.match(prefix);
    if (!m) return;
    const name = tab.slice(m[0].length).trim();
    if (!name) return;
    names.push(name);
    // Hidden in Config (Report table Show, Country table Show report or a "Show <name> report" row): not published
    if ((cfg.hiddenReports || []).indexOf(norm_(name)) >= 0) return;

    const rows = readTab_(ss, tab, true);
    // Image file cells are read with their links (slower) only when one shows a name instead of a link
    const chipLinks = rows.some(function (r) {
      const v = text_(r['image file']);
      return v && !/[-\w]{25,}/.test(v);
    }) ? imageChipLinks_(sh) : {};
    const got = reportItemsOf_(tab, rows, {
      rins: rins,
      sources: function (r) { return reportSources_(r, byLink, src); },
      image: function (r, where) { return checkImage_(chipLinks[r._row] || text_(r['image file']), where, warnings); }
    });
    const items = got.items;
    const summary = got.summary;
    const abbr = got.abbr;

    // The Config section each insight counts under on Home (hs)
    items.forEach(function (it) { it.hs = homeSection_(it, cfg, tab, warnings); });

    if (items.length) {
      reports.push({ name: name, tab: tab, country: cfg.focus.indexOf(name) >= 0, summary: summary, abbr: abbr, items: items });
    }
  });

  return { reports: reports, rins: rins, names: names };
}

// One report tab's rows (readTab_ objects) as the page's items, executive summary and
// abbreviations. env: rins (the verbatim list new verbatims and figures are added to),
// sources(row) (the row's sources) and image(row, where) (the row's figure ID, or '').
// Pure: Publish uses it, and Edit mode's live preview runs the same code in the page.
function reportItemsOf_(tab, rows, env) {
  const rins = env.rins;
  const items = [];
  const summary = [];   // Summary rows: the report's executive summary, shown on the Home map and above the report
  const abbr = [];      // Abbreviations rows: "ABBR: full form" lines
  let card = null;
  let lastVerbatim = null;
  let lastVtable = null;
  rows.forEach(function (r, i) {
    const iid = text_(r['insight id']);
    const nextBlock = rows[i + 1] ? text_(rows[i + 1]['block']).toLowerCase() : '';
    const block = text_(r['block']).toLowerCase();
    const where = tab + ' row ' + r._row;
    if (block === 'summary') {
      if (text_(r['text'])) summary.push({ l: text_(r['label']), t: text_(r['text']) });
      return;
    }
    // Abbreviations rows: the report's abbreviations, "ABBR: full form" separated by " ; " or line breaks,
    // shown in a pop-up from the report's Abbreviations button (no Insight-ID needed)
    if (block === 'abbreviations') {
      String(r['text'] == null ? '' : r['text']).split(/\r?\n|\s;\s/).forEach(function (l) {
        l = l.trim();
        if (l && abbr.indexOf(l) < 0) abbr.push(l);
      });
      return;
    }
    if (!iid || !block) return;

    if (!card || card.id !== iid) {
      card = {
        id: iid,
        sec: text_(r['section']) || DEFAULT_SUBSECTION,
        ch: text_(r['subsection']),
        sub: text_(r['subtheme']),
        grp: text_(r['group']),
        h: text_(r['insight heading']),
        t: '',
        b: []
      };
      items.push(card);
      lastVerbatim = null;
      lastVtable = null;
    }

    const label = text_(r['label']);
    const text = text_(r['text']);
    const sources = env.sources(r);
    // Level: how deep the line sits in the report's bullets (0 = the insight itself, 1 = a
    // sub-bullet, 2 = a sub-sub-bullet). Blank when the tab has no Level column.
    const lv = num_(r['level']);
    const push = function (b) { if (lv != null) b.lv = lv; card.b.push(b); };

    if (block === 'verbatim' || block === 'image' || block === 'verbatim image') {
      const e = {
        id: 'r' + rins.length,
        v: text,
        src: sources,
        s: sources.length ? sources[0].s : null,
        im: block !== 'verbatim'
          ? [env.image(r, where)].filter(Boolean)
          : []
      };
      rins.push(e);
      // An image's Label is its title; a verbatim image sits with the verbatims (evidence)
      push({ k: block === 'verbatim image' ? 'vimage' : block, l: label, e: e.id });
      if (block === 'verbatim') lastVerbatim = card.b[card.b.length - 1];
    } else if (block === 'translation' && lastVtable && !lastVtable.tr &&
               card.b[card.b.length - 1] === lastVtable) {
      // A translation right after a verbatim table: the same table with its wording translated
      lastVtable.tr = { l: label, t: text };
    } else if (block === 'translation' && lastVerbatim && !lastVerbatim.tr &&
               card.b[card.b.length - 1] === lastVerbatim && nextBlock !== 'translation') {
      // A translation right after its verbatim pairs with it (a run of several
      // translations after several verbatims stays as written)
      lastVerbatim.tr = { l: label, t: text };
    } else if (block === 'translation') {
      // A translation after several verbatims stays where the report has it
      const e = { id: 'r' + rins.length, v: text, src: sources, s: sources.length ? sources[0].s : null, im: [] };
      rins.push(e);
      push({ k: 'verbatim', l: label, e: e.id });
    } else if (block === 'source') {
      if (!sources.length) sources.push({ s: null, sn: '', st: '', sl: '' });
      sources.forEach(function (s) { push({ k: 'source', l: label, t: text, src: s }); });
    } else if (block === 'verbatim heading' || block === 'verbatim table') {
      // A heading over the verbatims after it, or a table that is part of the evidence
      // (Label: its title); both sit in their source's card
      push({ k: block === 'verbatim heading' ? 'vhead' : 'vtable', l: label, t: text, src: sources[0] || null });
      if (block === 'verbatim table') lastVtable = card.b[card.b.length - 1];
    } else if (block === 'abbreviation') {
      // An abbreviation the insight itself spells out (Label: the abbreviation, Text: the full form)
      push({ k: 'abbr', l: label, t: text });
    } else {
      // insight, point, cohort, text, note, table (Label: its title), figure detail (an axis or
      // legend line of the table or figure just before it)
      push({ k: block === 'figure detail' ? 'fdetail' : block, l: label, t: text });
      if (block === 'insight' && !card.t) card.t = text;
    }
  });
  return { items: items, summary: summary, abbr: abbr };
}

// The Config section a report insight counts under on Home: its Subsection, then its Section, in
// the Config Report section table, else a Config section of the same name. Else its own Section,
// with a warning (once per report tab and section)
function homeSection_(it, cfg, tab, warnings) {
  if (!cfg._secMap) {
    cfg._secNames = {};
    (cfg.sections || []).forEach(function (s) { cfg._secNames[norm_(s.name)] = s.name; });
    cfg._secMap = {};
    (cfg.reportSections || []).forEach(function (r) { cfg._secMap[norm_(r.from)] = cfg._secNames[norm_(r.to)] || r.to; });
    cfg._secWarned = {};
  }
  const hs = cfg._secMap[norm_(it.ch)] || cfg._secMap[norm_(it.sec)] || cfg._secNames[norm_(it.sec)];
  if (hs) return hs;
  const k = tab + '|' + it.sec;
  if (!cfg._secWarned[k]) {
    cfg._secWarned[k] = true;
    warnings.push(tab + ': section "' + it.sec + '" is not in the Report section table in Config, so Home counts it under that name');
  }
  return it.sec;
}

/* =========================================================================
 * Share of voice: one row per social media post, from the tab named in Config.
 *
 * Columns: post_id, country_code, message, topic, Consolidated theme. Other columns
 * (theme, justification) stay in the sheet and are not published.
 * A post's country is the Config country whose post code (Value 4) or name matches
 * country_code. Topics listed in "share of voice hidden topics" are left out.
 * Posts are stored compactly: [post id, country index, topic index, theme index, message].
 * These are the N1 counts.
 *
 * Duplicates tab (Config "share of voice reposts tab"): one row per duplicate post (repost or
 * copy) with its own country_code, topic and theme. These are the N2 counts, stored as
 * [country index, topic index, theme index] (-1 when the row has no topic). The row's
 * consolidated theme is its "Consolidated theme" cell when the tab has one, else the consolidated
 * theme the posts tab gives the same topic and theme.
 * Posts and duplicates in hidden topics are counted (noise: country -> [N1, N2]) but not published.
 * Keywords tab (Config "share of voice keywords tab"): the search query, read cell by cell.
 * ========================================================================= */

function buildVoice_(ss, tabs, conf, warnings) {
  const tab = tabs.voice;
  const rows = readTab_(ss, tab, false);
  if (!rows.length) {
    warnings.push('Share of voice: tab "' + tab + '" not found or empty');
    return null;
  }

  // Country code or name -> Config country name
  const countryOf = {};
  conf.page.countries.forEach(function (c) {
    countryOf[norm_(c.name)] = c.name;
    if (c.code) countryOf[norm_(c.code)] = c.name;
  });
  const hidden = conf.hiddenTopics.map(norm_);

  const topics = [];
  const themes = [];
  const countries = [];
  const indexOf = function (list, name) {
    let i = list.indexOf(name);
    if (i < 0) { list.push(name); i = list.length - 1; }
    return i;
  };
  const unknown = {};
  const posts = [];
  const noise = {};          // country -> [N1, N2] in hidden topics
  const consolidated = {};   // "topic|theme" -> consolidated theme, from the posts tab
  const byTheme = {};        // theme -> its consolidated themes in the posts tab (used when topic and theme do not match)
  const countryFor = function (r) {
    const code = text_(r['country code'] || r['country']);
    const country = countryOf[norm_(code)] || code || 'Unknown';
    if (!countryOf[norm_(code)]) unknown[country] = (unknown[country] || 0) + 1;
    return country;
  };

  rows.forEach(function (r) {
    const message = text_(r['message']);
    const topic = text_(r['topic']);
    if (!message || !topic) return;
    const theme = text_(r['consolidated theme']) || topic;
    const key = norm_(topic) + '|' + norm_(r['theme']);
    if (consolidated[key] == null) consolidated[key] = theme;
    const tk = norm_(r['theme']);
    if (tk) (byTheme[tk] = byTheme[tk] || []).indexOf(theme) < 0 && byTheme[tk].push(theme);

    const country = countryFor(r);
    if (hidden.indexOf(norm_(topic)) >= 0) {
      (noise[country] = noise[country] || [0, 0])[0]++;
      return;
    }

    const id = r['post id'];
    posts.push([
      typeof id === 'number' ? id : text_(id) || r._row - 1,
      indexOf(countries, country),
      indexOf(topics, topic),
      indexOf(themes, theme),
      message
    ]);
    // The translated message, when the sheet has one that differs from the message ('' when none),
    // then the Repeated Count, when the sheet has one above 0
    const translated = text_(r['translated message']);
    const repeated = Number(text_(r['repeated count'])) || 0;
    const post = posts[posts.length - 1];
    if (translated && translated !== message) post.push(translated);
    if (repeated > 0) {
      if (post.length < 6) post.push('');
      post.push(repeated);
    }
  });

  // Duplicates (N2): counted by their own topic and theme
  const dupes = [];
  let dupTotal = 0;
  let noTopic = 0;
  let noTheme = 0;
  if (tabs.voiceReposts) {
    const drows = readTab_(ss, tabs.voiceReposts, false);
    if (!drows.length) warnings.push('Share of voice: duplicates tab "' + tabs.voiceReposts + '" not found or empty');
    drows.forEach(function (r) {
      if (!text_(r['message']) && !text_(r['topic'])) return;
      dupTotal++;
      const country = countryFor(r);
      const topic = text_(r['topic']);
      if (!topic) {
        noTopic++;
        dupes.push([indexOf(countries, country), -1, -1]);
        return;
      }
      if (hidden.indexOf(norm_(topic)) >= 0) {
        (noise[country] = noise[country] || [0, 0])[1]++;
        return;
      }
      // The theme's consolidated theme in the posts tab: by topic and theme (a theme name can sit
      // under two consolidated themes in different topics), else by the theme alone when that is unambiguous
      const one = byTheme[norm_(r['theme'])];
      let theme = text_(r['consolidated theme']) || consolidated[norm_(topic) + '|' + norm_(r['theme'])] ||
        (one && one.length === 1 ? one[0] : '');
      if (!theme) { noTheme++; theme = text_(r['theme']) || topic; }
      dupes.push([indexOf(countries, country), indexOf(topics, topic), indexOf(themes, theme)]);
    });
    if (noTopic) {
      warnings.push('Share of voice: ' + noTopic + ' rows in "' + tabs.voiceReposts + '" have no topic. ' +
        'They count in the duplicate total but in no topic or theme.');
    }
    if (noTheme) {
      warnings.push('Share of voice: ' + noTheme + ' rows in "' + tabs.voiceReposts + '" have a topic and theme ' +
        'that no post in "' + tab + '" has, so their own theme is shown. Add a Consolidated theme column to fix this.');
    }
  }

  // Keywords: every filled cell of the keywords tab, in order, one cell per line
  let keywords = '';
  if (tabs.voiceKeywords) {
    const ksh = getTab_(ss, tabs.voiceKeywords);
    if (!ksh) warnings.push('Share of voice: keywords tab "' + tabs.voiceKeywords + '" not found');
    else {
      keywords = ksh.getDataRange().getDisplayValues()
        .map(function (r) { return r.filter(function (c) { return String(c).trim(); }).join('\n'); })
        .filter(Boolean).join('\n');
    }
  }

  Object.keys(unknown).forEach(function (c) {
    warnings.push('Share of voice: country code "' + c + '" (' + unknown[c] + ' posts) matches no country in the ' +
      CONFIG_TAB + ' tab. Add its code in the Share of voice code column of the Country table.');
  });

  // Countries in Config order, so filters and charts list them the same way everywhere
  const order = conf.page.countries.map(function (c) { return c.name; });
  const rank = function (c) { const i = order.indexOf(c); return i < 0 ? 999 : i; };
  const sorted = countries.slice().sort(function (a, b) { return rank(a) - rank(b) || a.localeCompare(b); });
  posts.forEach(function (p) { p[1] = sorted.indexOf(countries[p[1]]); });
  dupes.forEach(function (d) { d[0] = sorted.indexOf(countries[d[0]]); });

  return {
    countries: sorted, topics: topics, themes: themes, posts: posts,
    dupes: dupes, hasDupes: !!tabs.voiceReposts, dupTotal: dupTotal,
    noise: noise, noiseTopics: conf.hiddenTopics, keywords: keywords,
    // Tab names, for Edit mode
    tabs: { posts: tab, dupes: tabs.voiceReposts || '', keywords: tabs.voiceKeywords || '' }
  };
}

// Image file cells that hold a Drive file chip or a linked name: the cell shows the file
// name, so the Drive link is read from the cell's link. Row number -> link.
function imageChipLinks_(sh) {
  const out = {};
  const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const col = header.map(function (h) { return norm_(h); }).indexOf('image file');
  if (col < 0 || sh.getLastRow() < 2) return out;
  sh.getRange(2, col + 1, sh.getLastRow() - 1, 1).getRichTextValues().forEach(function (row, i) {
    const rt = row[0];
    if (!rt) return;
    let link = rt.getLinkUrl();
    if (!link) {
      rt.getRuns().forEach(function (run) { if (!link && run.getLinkUrl()) link = run.getLinkUrl(); });
    }
    if (link) out[i + 2] = link;
  });
  return out;
}

// Sources on one row: number, title and link split on " ; " and paired by order.
// s is the Sources-tab number when the link (or, with no link, the number) is found there.
function reportSources_(r, byLink, src) {
  const split = function (v) { return text_(v) ? text_(v).split(/\s+;\s+/) : []; };
  const nums = split(r['source number']);
  const titles = split(r['source title']);
  const links = split(r['source link']);
  const n = Math.max(nums.length, titles.length, links.length);
  const out = [];
  for (let i = 0; i < n; i++) {
    const link = ((links[i] || '').match(/https?:\/\/\S+/) || [''])[0];
    let s = link ? byLink[linkKey_(link)] : null;
    const only = String(nums[i] || '').match(/^\s*(\d+)\s*$/);
    // No link match: use the number when there is no link, or when the title is that source's title
    // (the same paper is sometimes linked by its DOI instead of its Drive file)
    if (s == null && only && src[+only[1]] && (!link || sameTitle_(titles[i], src[+only[1]].title))) s = +only[1];
    out.push({ s: s == null ? null : s, sn: nums[i] || '', st: titles[i] || '', sl: link });
  }
  return out;
}

// True when a report's source title starts with the Sources tab title (ignoring case and punctuation)
function sameTitle_(a, b) {
  const k = function (v) { return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); };
  const x = k(a);
  const y = k(b).slice(0, 40);
  return !!y && x.indexOf(y) === 0;
}

// Comparable form of a link: the Drive file ID, or the address without
// protocol, "www." and a trailing slash.
function linkKey_(link) {
  const s = text_(link);
  if (!s) return '';
  const id = s.match(/(?:\/d\/|[?&]id=)([\w-]{20,})/);
  if (id) return id[1];
  return s.toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[\/\s]+$/, '');
}

function saveBundle_(bundle, fileName) {
  const props = PropertiesService.getScriptProperties();
  const json = JSON.stringify(bundle);

  // Title and subtitle are also kept on their own, so opening the page does not read the bundle
  props.setProperty('PAGE_HEAD', JSON.stringify({ title: bundle.cfg.title, subtitle: bundle.cfg.subtitle }));

  // The figure list is also kept on its own, so loading a figure does not read the whole bundle
  try {
    props.setProperty('FIGURES', JSON.stringify(bundle.figs || []));
  } catch (e) {
    props.deleteProperty('FIGURES');   // too long for a property: figureAllowed_ reads the bundle instead
  }

  const id = props.getProperty('BUNDLE_FILE_ID');
  // The file is only written when the data changed (the published time aside)
  const same = JSON.stringify(Object.assign({}, bundle, { published: '' }));
  const hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, same, Utilities.Charset.UTF_8));
  if (id && props.getProperty('BUNDLE_HASH') === hash) {
    try {
      if (!DriveApp.getFileById(id).isTrashed()) return;
    } catch (e) {
      // The file is gone: written again below
    }
  }
  if (id) {
    try {
      DriveApp.getFileById(id).setContent(json);
      props.setProperty('BUNDLE_HASH', hash);
      return;
    } catch (e) {
      // File was removed: create it again below
    }
  }
  const f = DriveApp.createFile(fileName, json, 'application/json');
  props.setProperty('BUNDLE_FILE_ID', f.getId());
  props.setProperty('BUNDLE_HASH', hash);
}

/* =========================================================================
 * Images
 *
 * A figure is a Drive image file. Publish only checks it and stores its file ID;
 * the page loads each figure when it is shown (see images() in Code.gs), so the
 * page stays small however many figures there are. The script runs as the sheet
 * owner, so viewers need no Drive access to the files.
 * ========================================================================= */

const MAX_IMAGE_BYTES = 1500000;
// Days a figure's Drive type and size are trusted before Publish opens the file again
const IMAGE_CHECK_DAYS = 7;
let IMAGE_CHECKS_ = null;

// The figure checks kept from earlier Publishes (script property IMAGE_CHECKS)
function imageChecksLoad_() {
  let list = {};
  try {
    list = JSON.parse(PropertiesService.getScriptProperties().getProperty('IMAGE_CHECKS') || '{}');
  } catch (e) {
    list = {};
  }
  IMAGE_CHECKS_ = { list: list, changed: false };
  return IMAGE_CHECKS_;
}

function imageChecksSave_(checks) {
  IMAGE_CHECKS_ = null;
  if (!checks || !checks.changed) return;
  try {
    PropertiesService.getScriptProperties().setProperty('IMAGE_CHECKS', JSON.stringify(checks.list));
  } catch (e) {
    // Too many figures for one property: they are checked again next time
    PropertiesService.getScriptProperties().deleteProperty('IMAGE_CHECKS');
  }
}

/*
 * Figure previews. For each figure the published data keeps its width and height and a tiny
 * copy (FIGURE_PREVIEW_PX wide, about 1 KB), so the page shows every figure at once, at its real
 * size, as a soft blurred image, and the full figure sharpens into place when it arrives. Both
 * come from Google Drive (the file's image size and its thumbnail), once per figure: later
 * publishes keep what the last one found. A figure Drive gives nothing for shows as before.
 */
const FIGURE_PREVIEW_PX = 40;
const FIGURE_PREVIEW_MAX_BYTES = 6000;

function figureInfo_(ids, before) {
  const out = {};
  const todo = ids.filter(function (id) {
    if (before && before[id] && before[id].p) { out[id] = before[id]; return false; }
    return true;
  });
  if (!todo.length) return out;
  try {
    const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
    const metas = UrlFetchApp.fetchAll(todo.map(function (id) {
      return {
        url: 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) +
          '?supportsAllDrives=true&fields=imageMediaMetadata(width,height,rotation),thumbnailLink',
        headers: auth, muteHttpExceptions: true
      };
    })).map(function (r) {
      try { return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()) : {}; } catch (e) { return {}; }
    });
    const thumbs = [];
    metas.forEach(function (m, k) {
      const im = m.imageMediaMetadata || {};
      let w = +im.width || 0;
      let h = +im.height || 0;
      if (im.rotation % 2) { const t = w; w = h; h = t; }   // turned a quarter: width and height swap
      const info = {};
      if (w && h) { info.w = w; info.h = h; }
      out[todo[k]] = info;
      if (m.thumbnailLink) thumbs.push({ id: todo[k], url: m.thumbnailLink.replace(/=s\d+$/, '') + '=s' + FIGURE_PREVIEW_PX });
    });
    if (thumbs.length) {
      UrlFetchApp.fetchAll(thumbs.map(function (t) { return { url: t.url, headers: auth, muteHttpExceptions: true }; }))
        .forEach(function (r, k) {
          if (r.getResponseCode() !== 200) return;
          const b = r.getBlob();
          const bytes = b.getBytes();
          if (bytes.length && bytes.length <= FIGURE_PREVIEW_MAX_BYTES && /^image\//.test(b.getContentType())) {
            out[thumbs[k].id].p = 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(bytes);
          }
        });
    }
  } catch (e) {
    // Drive could not be asked (for example before the new permission is allowed): no previews this time
  }
  Object.keys(out).forEach(function (id) { if (!out[id].w && !out[id].p) delete out[id]; });
  return out;
}

// The figure previews of the last published data, so a publish asks Drive only for new figures
function lastFigureInfo_() {
  try {
    return readBundle_().fig || {};
  } catch (e) {
    return {};
  }
}

/** Menu helper: forget the kept figure checks, so the next Publish opens every figure again. */
function resetImageChecks() {
  PropertiesService.getScriptProperties().deleteProperty('IMAGE_CHECKS');
}

// Drive link (or file ID) -> file ID when it is a usable image, else '' with a warning.
// With a files list, a Drive file that is not an image is added to it, to show as a link.
function checkImage_(link, where, warnings, files) {
  if (!link) return '';
  const m = String(link).match(/[-\w]{25,}/);
  if (!m) {
    warnings.push(where + ': Image file is not a Drive link');
    return '';
  }
  try {
    // Each Drive file is opened once and its type and size kept for IMAGE_CHECK_DAYS, so a
    // Publish does not open every figure again (opening a Drive file is the slowest part)
    let known = IMAGE_CHECKS_ && IMAGE_CHECKS_.list[m[0]];
    if (!known || Date.now() - known[2] > IMAGE_CHECK_DAYS * 86400000) {
      const file = DriveApp.getFileById(m[0]);
      known = [file.getMimeType(), file.getSize(), Date.now()];
      if (IMAGE_CHECKS_) { IMAGE_CHECKS_.list[m[0]] = known; IMAGE_CHECKS_.changed = true; }
    }
    const mime = known[0];
    if (!/^image\//.test(mime)) {
      const kind = /presentation/.test(mime) ? 'slide deck' : /pdf/.test(mime) ? 'PDF' :
        /document|word/.test(mime) ? 'document' : /sheet|excel/.test(mime) ? 'spreadsheet' : mime;
      if (files) {
        files.push(String(link));
        warnings.push(where + ': the verbatim links to a ' + kind + ', not an image, so it shows as a link. ' +
          'To show the figure itself, save it as a PNG or JPG in Drive and put that link in the cell instead.');
      } else {
        warnings.push(where + ': the linked file is a ' + kind + ', not an image');
      }
      return '';
    }
    if (known[1] > MAX_IMAGE_BYTES) {
      warnings.push(where + ': image over 1.5 MB, skipped. Save a smaller copy.');
      return '';
    }
    return m[0];
  } catch (e) {
    warnings.push(where + ': cannot open image file (' + e.message + ')');
    return '';
  }
}

// Logo URL from Config: a web address is used as it is. A Drive link (or file ID) is read here and
// saved in the published data as a data address, so the logo shows with the file's normal Drive
// sharing (a Drive link in an image tag shows nothing).
const MAX_LOGO_BYTES = 500000;
function logoAddress_(logo, warnings) {
  logo = String(logo || '').trim();
  const drive = /^https?:\/\/(?:drive|docs)\.google\.com\//.test(logo) || /^[-\w]{25,}$/.test(logo);
  if (!drive) return logo;
  const m = logo.match(/[-\w]{25,}/);
  try {
    const file = DriveApp.getFileById(m ? m[0] : '');
    const mime = file.getMimeType();
    if (!/^image\//.test(mime)) {
      warnings.push('Logo URL: the Drive file is not an image (' + mime + '), so no logo shows. Link a PNG, JPG or SVG.');
      return '';
    }
    if (file.getSize() > MAX_LOGO_BYTES) {
      warnings.push('Logo URL: the Drive image is over 500 KB, so no logo shows. Save a smaller copy.');
      return '';
    }
    return 'data:' + mime + ';base64,' + Utilities.base64Encode(file.getBlob().getBytes());
  } catch (e) {
    warnings.push('Logo URL: cannot open the Drive file (' + e.message + '), so no logo shows.');
    return '';
  }
}

// One figure as a data address, for the page. Only figures in the published data are served.
function imageData_(id) {
  figureAllowed_(id);
  const blob = DriveApp.getFileById(id).getBlob();
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

// Only figures in the published data are served
function figureAllowed_(id) {
  const kept = PropertiesService.getScriptProperties().getProperty('FIGURES');
  const ok = kept ? JSON.parse(kept) : (readBundle_().figs || []);
  if (ok.indexOf(id) < 0) throw new Error('Unknown figure');
}

// The same, kept in the script cache for FIGURE_CACHE_SECONDS, so a figure is read from Drive
// about once in that time instead of for every viewer. The cache takes at most 100 KB per
// entry, so a figure is kept in parts.
const FIGURE_CACHE_SECONDS = 21600;
const FIGURE_CACHE_PART = 90000;
function imageCached_(id) {
  figureAllowed_(id);
  const cache = CacheService.getScriptCache();
  const key = 'fig:' + id;
  const n = +(cache.get(key) || 0);
  if (n) {
    const keys = [];
    for (let i = 0; i < n; i++) keys.push(key + ':' + i);
    const got = cache.getAll(keys);
    if (keys.every(function (k) { return got[k] != null; })) return keys.map(function (k) { return got[k]; }).join('');
  }
  const data = imageData_(id);
  try {
    const parts = {};
    let i = 0;
    for (let at = 0; at < data.length; at += FIGURE_CACHE_PART) parts[key + ':' + (i++)] = data.slice(at, at + FIGURE_CACHE_PART);
    cache.putAll(parts, FIGURE_CACHE_SECONDS);
    cache.put(key, String(i), FIGURE_CACHE_SECONDS);
  } catch (e) { /* not kept: read from Drive next time */ }
  return data;
}

// Drive links written inside a verbatim cell, and the text without them
function splitFigures_(v) {
  const links = [];
  const text = String(v || '').replace(/https?:\/\/(?:drive|docs)\.google\.com\/\S+/g, function (l) {
    links.push(l);
    return '';
  });
  return { text: text.replace(/[ \t]+\n/g, '\n').replace(/^\s+|\s+$/g, ''), links: links };
}

/* =========================================================================
 * Helpers
 * ========================================================================= */

// The sheet a Config "Content sheet" value (a link or an ID) names, or null when it is blank
function contentSheet_(v) {
  v = text_(v);
  if (!v) return null;
  const m = v.match(/\/d\/([\w-]+)/);
  try {
    return SpreadsheetApp.openById(m ? m[1] : v);
  } catch (e) {
    throw new Error('Cannot open the Content sheet in Config (' + v + '). Check the link and that you can open that sheet.');
  }
}

function getTab_(ss, name) {
  const want = norm_(name);
  // While Publish runs, each spreadsheet's tab list is read once (see buildBundle_)
  let got = TABS_ ? TABS_.filter(function (t) { return t.ss === ss; })[0] : null;
  if (!got) {
    got = { ss: ss, list: ss.getSheets().map(function (s) { return { sh: s, name: norm_(s.getName()) }; }) };
    if (TABS_) TABS_.push(got);
  }
  const hit = got.list.filter(function (t) { return t.name === want; })[0];
  return hit ? hit.sh : null;
}

// Rows as objects keyed by normalized header; _row is the sheet row number.
function readTab_(ss, name, required) {
  const sh = getTab_(ss, name);
  if (!sh) {
    if (required) throw new Error('Tab "' + name + '" not found');
    return [];
  }
  const values = sh.getDataRange().getValues();
  if (!values.length) return [];

  const idx = headerIndex_(values[0]);
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const o = { _row: i + 1 };
    Object.keys(idx).forEach(function (k) { o[k] = values[i][idx[k]]; });
    rows.push(o);
  }
  return rows;
}

// Header -> column index. "Show (tick box)" becomes "show", "Company ( for competitor insight )" becomes "company".
function headerIndex_(header) {
  const idx = {};
  header.forEach(function (h, i) {
    const k = norm_(String(h).replace(/\(.*?\)/g, ''));
    if (k && idx[k] == null) idx[k] = i;
  });
  return idx;
}

function norm_(s) {
  return String(s || '').toLowerCase().replace(/[\s_-]+/g, ' ').trim();
}

function text_(v) {
  return String(v == null ? '' : v).trim();
}

// Finds the Sections-tab name for a section written in the sheet.
// Exact match first, then the same first word (so "Market & Access" finds "Market and Access Insights").
function matchSection_(value, sections) {
  const k = norm_(value);
  if (!k) return '';
  const exact = sections.filter(function (s) { return norm_(s.name) === k; })[0];
  if (exact) return exact.name;
  const first = k.split(' ')[0];
  const byWord = sections.filter(function (s) { return norm_(s.name).split(' ')[0] === first; });
  return byWord.length === 1 ? byWord[0].name : '';
}

// Subsection as listed in the Config subsection rows when it matches ("&" and "and" are the same)
function matchSubsection_(value, list) {
  const key = function (v) { return norm_(String(v).replace(/&/g, ' and ')); };
  const k = key(value);
  if (!k) return '';
  const hit = list.filter(function (s) { return key(s) === k; })[0];
  return hit || text_(value);
}

// Home highlight: a tick counts as rank 99, a number is its rank; blank or unticked is null
function highlightRank_(v) {
  const n = num_(v);
  if (n != null && n > 0) return n;
  return isTrue_(v) ? 99 : null;
}

function unique_(arr) {
  return arr.filter(function (a, i) { return a && arr.indexOf(a) === i; });
}

function escapeRegex_(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Removes reference markers like [18] and trims.
function clean_(v) {
  return String(v == null ? '' : v).replace(/\s*\[\d+(?:[,–-]\s*\d+)*\]/g, '').trim();
}

// Products whose match words appear in the text.
function products_(text, products) {
  const t = String(text).toLowerCase();
  return products
    .filter(function (p) { return p.words.some(function (w) { return t.indexOf(w) >= 0; }); })
    .map(function (p) { return p.name; });
}

// Google Doc preview that opens on the source's own tab (the ?tab= part of the link).
function notesUrl_(link) {
  const base = previewUrl_(link);
  if (!base || base.indexOf('docs.google.com/document') < 0) return '';
  const tab = String(link).match(/[?&]tab=([\w.-]+)/);
  return base + (tab ? '?tab=' + tab[1] : '');
}

function previewUrl_(link) {
  let m = String(link).match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]{20,})/);
  if (m) return 'https://drive.google.com/file/d/' + m[1] + '/preview';
  m = String(link).match(/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([\w-]{20,})/);
  if (m) return 'https://docs.google.com/' + m[1] + '/d/' + m[2] + '/preview';
  return '';
}

function num_(v) {
  const n = parseFloat(v);
  return isNaN(n) ? null : n;
}

function isTrue_(v) {
  return v === true || /^(true|yes|y|1)$/i.test(String(v).trim());
}

function isFalse_(v) {
  return v === false || /^(false|no|n|0)$/i.test(String(v).trim());
}

function pad4_(n) {
  return ('000' + n).slice(-4);
}

function mostCommon_(arr) {
  const n = {};
  let best = '';
  let bn = 0;
  arr.forEach(function (a) {
    if (!a) return;
    n[a] = (n[a] || 0) + 1;
    if (n[a] > bn) { bn = n[a]; best = a; }
  });
  return best;
}

