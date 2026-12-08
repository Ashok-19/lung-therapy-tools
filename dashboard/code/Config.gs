
/**
 * Config: reads the Config tab of the backend sheet.
 *
 * Every project-specific text, list and setting lives in the one Config tab, so a
 * new project only needs a filled sheet. The code holds no project content.
 *
 * The tab is a settings table at the top, then one small table per list, in this order.
 * Each table starts with its header row and ends at a blank row:
 *   Setting | Value | What it does | Page      (Page is only for sorting; it is not read)
 *   Page | Label | Show
 *   Section | Short name | Question
 *   Subsection
 *   Report | Numbers | Start | Show | Label    (one row per report tab)
 *   Heading number | Report | Section | Subsection
 *   Report section | Section
 *   Country | Focus | Map name | Share of voice code | Show report
 *   Product | Company | Product group | Search words | Client product
 *   Indication
 *   Brief title | Text | Show | Show scope lists | Video
 *   Share of voice detail | Value
 * Tables can be in any order, and columns too. Settings below the first blank row (outside a
 * table) are read as well. Lists keep their row order. Yes/No cells take Yes or No (blank = No,
 * except Show where blank = Yes). Headers and setting names ignore case and extra spaces.
 * "What it does", "Page" and "Notes" columns are never read.
 * A report is hidden when its Report table Show, its Country table Show report or a
 * "Show <name> report" setting row says No.
 * The older layout (Setting | Value | Value 2 ... with rows such as "page" and "section") still works.
 */

// The only tab name the code needs to know; every other tab name is in Config.
const CONFIG_TAB = 'Config';

// The list tables in the Config tab: list -> its header row (first column, then the others)
const CONFIG_TABLES = {
  pages: ['page', 'label', 'show'],
  sections: ['section', 'short name', 'question'],
  subsections: ['subsection'],
  countries: ['country', 'focus', 'map name', 'share of voice code', 'show report'],
  products: ['product', 'company', 'product group', 'search words', 'client product'],
  indications: ['indication'],
  brief: ['brief title', 'text', 'show scope lists', 'show', 'video'],
  voiceDetails: ['share of voice detail', 'value'],
  reportSections: ['report section', 'section'],
  // One row per report tab: Numbers is Automatic (blank), Custom or None; Start is the first number;
  // Show: No hides the report; Label: the name the page shows for it (blank: the tab name)
  reportNumbers: ['report', 'numbers', 'start', 'show', 'label'],
  // Custom numbers: a section's (Subsection blank) or a subsection's own number, used when Numbers is Custom
  headingNumbers: ['heading number', 'report', 'section', 'subsection']
};

// Used when Config leaves a tab name blank.
const DEFAULT_TABS = {
  insights: 'verbatim-insight',
  details: 'Insight-details',
  sources: 'Sources',
  sourceDetails: 'Source-details',
  reportPrefix: 'Report -'
};

// Pages the dashboard can show, by the key in the Page column of the Page table.
const PAGE_KEYS = ['home', 'insights', 'reports', 'compare', 'voice'];

// Setting names: the current name first, then older names still accepted.
const SETTING_NAMES = {
  // Every page
  title: ['dashboard title', 'project title'],
  subtitle: ['dashboard subtitle', 'project subtitle'],
  logo: ['logo url'],
  accent: ['accent colour', 'accent color', 'accent'],
  instructions: ['instructions button'],
  sourcePanel: ['show source panel', 'source panel'],
  searchText: ['search box text'],
  // Home
  homeEyebrow: ['home eyebrow', 'landing eyebrow'],
  homeTitle: ['home title', 'landing title'],
  homeIntro: ['home intro', 'landing lead'],
  homeNote: ['home note', 'landing note'],
  homeStats: ['home show stats', 'show home stats', 'home stats'],
  homeMapCounts: ['home show map counts', 'show map insight counts', 'home map counts'],
  mapCardLabel: ['home map card label'],
  summaryLabel: ['home summary label'],
  highlightsTitle: ['home highlights title', 'highlights title'],
  highlightsIntro: ['home highlights intro', 'highlights intro'],
  limitedNote: ['home limited evidence note'],
  limitedBelow: ['home limited evidence below'],
  analyticsShow: ['home show analytics', 'show analytics', 'show project analytics'],
  analyticsTitle: ['home analytics title', 'analytics title'],
  analyticsIntro: ['home analytics intro', 'analytics intro'],
  analyticsHidden: ['home analytics hidden sections', 'analytics hidden sections', 'coverage hidden sections'],
  analyticsGlobal: ['home analytics global geographies', 'analytics geographies counted as global', 'analytics global geographies'],
  globalName: ['global name'],
  // Country reports
  showSourceType: ['reports show source type', 'show source type'],
  tableHighlight: ['reports highlight products in', 'highlight products in report tables'],
  tableHighlightColumn: ['reports highlight column', 'highlight products column'],
  // Share of voice
  voiceEyebrow: ['share of voice eyebrow'],
  voiceTitle: ['share of voice title'],
  voiceIntro: ['share of voice intro'],
  voicePostWord: ['share of voice post word'],
  voiceN1Text: ['share of voice n1 text'],
  voiceN2Text: ['share of voice n2 text'],
  voiceN12Text: ['share of voice n1 + n2 text'],
  voiceRepostNote: ['share of voice repost note'],
  voiceRawText: ['share of voice raw count text'],
  voiceClassNote: ['share of voice classification note'],
  voiceMaskNote: ['share of voice masking note'],
  voicePerLoad: ['share of voice posts per load'],
  voiceHiddenTopics: ['share of voice hidden topics'],
  voiceTopicBar: ['share of voice show topic bar', 'show posts by topic bar'],
  voiceMoreCards: ['share of voice show topic cards'],
  voiceHeatTopics: ['share of voice heat map topics'],
  // Data and Publish
  contentSheet: ['content sheet', 'content sheet id', 'content sheet link'],
  dataFile: ['data file name'],
  onlyGrouped: ['publish only grouped insights'],
  reportPrefix: ['report tab prefix'],
  insightsTab: ['insights tab'],
  detailsTab: ['insight details tab', 'details tab'],
  sourcesTab: ['sources tab'],
  sourceDetailsTab: ['source details tab'],
  keyHighlightsTab: ['key highlights tab'],
  voiceTab: ['share of voice tab'],
  voiceRepostsTab: ['share of voice reposts tab', 'share of voice duplicates tab'],
  voiceKeywordsTab: ['share of voice keywords tab'],
  menu: ['sheet menu name', 'menu name'],
  // Edit mode (read in Edit.gs)
  mode: ['dashboard mode'],
  editors: ['editors'],
  historyTab: ['edit history tab'],
  imageFolder: ['image upload folder']
};

// Wording the page shows when its setting is blank: the dashboard's own text, so it looks the same
// until Config changes it. "Tweets" / "Tweet" in these defaults follow the Share of voice post word.
const DEFAULT_TEXT = {
  searchText: 'Search insights',
  mapCardLabel: 'Key highlights',
  summaryLabel: 'Executive summary',
  limitedNote: 'Limited sourced evidence in this area so far',
  limitedBelow: 10,
  globalName: 'Global',
  voicePostWord: 'Tweets',
  voiceN1Text: 'Number of distinct Tweets after removing exact duplicate content',
  voiceN2Text: 'Number of additional occurrences of Tweets already captured under Unique Tweets',
  voiceN12Text: 'Count of total valid Tweets excluding noise',
  voiceRepostNote: 'Tweets with identical content and explicit reposts are counted as reposts. Modified content \u2013 such as adding ' +
    'new tags, edits, or commentary \u2013 is treated as a new Tweet, even if it refers to the same original message. For consistency, ' +
    'only exact duplicates and explicit reposts are considered reposts, while all variations are classified as unique Tweets.',
  voiceRawText: 'Raw count of Tweets collected from Sprinklr (N1 + N2 + Noise)',
  voiceHeatTopics: 10
};

// Each setting's page (the Config Page column) and its "What it does" text, for the rows
// Customise this page adds
const SETTING_ABOUT = {
  title: ['Every page', 'Title in the header and the browser tab'],
  subtitle: ['Every page', 'Small line under the title'],
  logo: ['Every page', 'Logo at the right of the header. Leave blank for none'],
  accent: ['Every page', 'Main colour of the dashboard, as #RRGGBB'],
  instructions: ['Every page', 'Brief section that the button next to the logo opens. Its text is the button\'s label. Blank: no button'],
  sourcePanel: ['Every page', 'Yes or No. No turns off the source side panel: source links open the original source in a new tab, and Source details and Preview the evidence are hidden'],
  searchText: ['Every page', 'Grey text in the search box at the top. Blank: Search insights'],
  homeEyebrow: ['Home', 'Small line above the Home title'],
  homeTitle: ['Home', 'Big title on Home'],
  homeIntro: ['Home', 'Paragraph under the Home title'],
  homeNote: ['Home', 'Short note under the Home intro. Markdown or HTML, like a brief section. Blank shows no note'],
  homeStats: ['Home', 'Yes or No. No hides the three stat cards (Sources, Insights, Geographies) under the Home intro'],
  homeMapCounts: ['Home', 'Yes or No. No hides the insight count under each focus country on the Home map and in its country card'],
  mapCardLabel: ['Home', 'Label above the highlights in the Home map card. Blank: Key highlights'],
  summaryLabel: ['Home', 'Label above a report\'s executive summary, on the Home map card and in Country reports. Blank: Executive summary'],
  highlightsTitle: ['Home', 'Title of the Key highlights section'],
  highlightsIntro: ['Home', 'Line under the Key highlights title'],
  limitedNote: ['Home', 'Note under a Key highlights section with few insights. Blank: Limited sourced evidence in this area so far'],
  limitedBelow: ['Home', 'The note shows when a section has fewer insights than this. Blank: 10. 0 shows no note'],
  analyticsShow: ['Home', 'Yes or No. No hides the whole Project analytics section on Home'],
  analyticsTitle: ['Home', 'Title of the Project analytics section'],
  analyticsIntro: ['Home', 'Line under the Project analytics title'],
  analyticsHidden: ['Home', 'Sections to leave out of the section by geography table, separated by commas. Leave blank for none'],
  analyticsGlobal: ['Home', 'Geographies, separated by commas, counted under Global in the section by geography table. Leave blank for none'],
  globalName: ['Home', 'Name for evidence with no country (Home, Insights filter, chips). Blank: Global'],
  showSourceType: ['Country reports', 'Yes or No. No leaves the source type out of the line under a source title in report evidence'],
  tableHighlight: ['Country reports', 'Report subsections whose tables get the drug highlight (separate several with ;)'],
  tableHighlightColumn: ['Country reports', 'The highlight goes in the column whose header contains this word'],
  voiceEyebrow: ['Share of voice', 'Small line above the page title'],
  voiceTitle: ['Share of voice', 'Page title'],
  voiceIntro: ['Share of voice', 'Line under the page title. {posts} shows the number of posts collected (hidden topics included)'],
  voicePostWord: ['Share of voice', 'Word for the posts on the page, such as Tweets or Posts. Blank: Tweets'],
  voiceN1Text: ['Share of voice', 'What N1 counts, in the notes, the cards and the topic table. Blank: the standard text'],
  voiceN2Text: ['Share of voice', 'What N2 counts, in the notes, the cards and the topic table. Blank: the standard text'],
  voiceN12Text: ['Share of voice', 'What N1 + N2 counts, in the notes, the cards and the topic table. Blank: the standard text'],
  voiceRepostNote: ['Share of voice', 'Note on reposts under the N1 / N2 notes (shown when there are reposts). Blank: the standard note'],
  voiceRawText: ['Share of voice', 'Label of the card with every post collected (N1 + N2 + Noise). Blank: the standard text'],
  voiceClassNote: ['Share of voice', 'A note shown under the N1 / N2 notes on the Share of voice page. Blank shows no note'],
  voiceMaskNote: ['Share of voice', 'A note on the **** in the posts, under the classification note. Blank shows no note'],
  voicePerLoad: ['Share of voice', 'Posts shown before Load more'],
  voiceHiddenTopics: ['Share of voice', 'Topics to leave out, separated by commas. Leave blank for none'],
  voiceTopicBar: ['Share of voice', 'Yes or No. No hides the Posts by topic bar above the map'],
  voiceMoreCards: ['Share of voice', 'Yes or No. No hides the second row of cards (Topics, Most discussed topic, Most discussed theme, Countries)'],
  voiceHeatTopics: ['Share of voice', 'How many topics the heat map shows, largest first. Blank: 10'],
  contentSheet: ['Data and Publish', 'Link or ID of another sheet to read every content tab from (this sheet then holds only Config). Blank reads this sheet'],
  dataFile: ['Data and Publish', 'Name of the data file Publish saves to Drive'],
  onlyGrouped: ['Data and Publish', 'Yes: only insights with a Group in Insight-details are published. No: publish all'],
  reportPrefix: ['Data and Publish', 'Every tab whose name starts with this is a report, e.g. Report - Costa Rica'],
  insightsTab: ['Data and Publish', 'Tab with the insights. Change only if the tab is renamed'],
  detailsTab: ['Data and Publish', 'Tab with the insight details (group, rank, show). Change only if the tab is renamed'],
  sourcesTab: ['Data and Publish', 'Tab with the sources. Change only if the tab is renamed'],
  sourceDetailsTab: ['Data and Publish', 'Tab with the source details. Change only if the tab is renamed'],
  keyHighlightsTab: ['Data and Publish', 'Tab with the highlights shown on the Home map card for each country (Country, Label, Text, Source, Source link). Blank: no highlights on the map card'],
  voiceTab: ['Data and Publish', 'Tab with the social media posts'],
  voiceRepostsTab: ['Data and Publish', 'Tab with the duplicate posts (one row per repost or copy, with its own topic and theme). Its rows are the N2 counts'],
  voiceKeywordsTab: ['Data and Publish', 'Tab with the search keywords, shown in the Search keywords pop-up'],
  menu: ['Data and Publish', 'Name of the menu in this sheet. Reopen the sheet after changing it'],
  mode: ['Edit mode', 'View or Edit. View: the dashboard is view only for everyone. Edit: the accounts in Editors get a View / Edit switch and can change the data from the dashboard'],
  editors: ['Edit mode', 'Emails that can switch the dashboard to Edit mode and change its data, separated by commas. Everyone else only views'],
  historyTab: ['Edit mode', 'Tab that keeps every change saved from the dashboard. Blank: Edit history'],
  imageFolder: ['Edit mode', 'Drive folder (a link) that images uploaded from the dashboard go to. Blank: a folder named after the dashboard']
};

// A setting's value from the Config rows (configRowsOf_), by its key in SETTING_NAMES: the first
// of its names with a value, else ''
function configOne_(rows, key) {
  const names = SETTING_NAMES[key] || [key];
  for (let i = 0; i < names.length; i++) {
    const r = rows[names[i]];
    if (r && r[0] && r[0][0]) return r[0][0];
  }
  return '';
}

/**
 * Reads the Config tab into settings for Publish (tab names, lists) and for the page.
 * Problems are added to warnings; a missing Config tab or section list stops Publish.
 */
function readConfig_(ss, warnings) {
  return readConfigOf_(configRows_(ss), warnings);
}

// The same, from the Config rows (configRowsOf_). Pure: Edit mode runs it in the page for the
// live preview of Customise this page.
function readConfigOf_(rows, warnings) {
  const one = function (name) { return configOne_(rows, name); };
  const legacy = function (key) { return rows[key] || []; };
  const commaList = function (v) { return String(v || '').split(',').map(text_).filter(Boolean); };
  const yes = function (v) { return isTrue_(v) || /^on$/i.test(text_(v)); };
  // No (or Off, Hide) for a Show cell or switch, where blank is Yes
  const off = function (v) { return isFalse_(v) || /^(off|hide|hidden)$/i.test(text_(v)); };

  // A list table of the Config tab as rows of cells; falls back to the old "page", "section" ... rows
  const table = function (list, legacyKey) {
    const t = rows._tables[CONFIG_TABLES[list][0]];
    if (!t) return legacy(legacyKey);
    return t.map(function (r) {
      return CONFIG_TABLES[list].map(function (c) { return text_(r[c]); });
    }).filter(function (r) { return r.some(Boolean); });
  };

  const sections = table('sections', 'section').map(function (r) {
    return { name: r[0], short: r[1] || r[0], question: r[2] || '' };
  }).filter(function (s) { return s.name; });
  if (!sections.length) throw new Error('No sections found. Add a Section table to the ' + CONFIG_TAB + ' tab, one row per section.');

  // Reports hidden by a "Show <report name> report" row (e.g. Show Global Competitors report | No)
  // or by the Report table's Show column: their names, as norm_ gives them
  const reportTable = table('reportNumbers');
  const hiddenReports = Object.keys(rows).filter(function (k) {
    return /^show .+ report$/.test(k) && off(rows[k] && rows[k][0] ? rows[k][0][0] : '');
  }).map(function (k) { return k.replace(/^show /, '').replace(/ report$/, '').trim(); });
  reportTable.forEach(function (r) {
    if (r[0] && off(r[3]) && hiddenReports.indexOf(norm_(r[0])) < 0) hiddenReports.push(norm_(r[0]));
  });

  const countries = table('countries', 'country').map(function (r) {
    // Show report: No (or Off, Hide) leaves the country's report tab out of the dashboard; blank is Yes.
    // The Report table and a "Show <country> report" row can hide it too.
    const report = !off(r[4]) && hiddenReports.indexOf(norm_(r[0])) < 0;
    return { name: r[0], focus: yes(r[1]), map: r[2] || '', code: r[3] || '', report: report };
  }).filter(function (c) { return c.name; });

  // The page's wording: the setting, else today's text (DEFAULT_TEXT). "Tweets" in a default
  // follows the post word.
  const postWord = one('voicePostWord') || DEFAULT_TEXT.voicePostWord;
  const postOne = postWord.length > 1 ? postWord.replace(/s$/i, '') : postWord;
  const words = {};
  Object.keys(DEFAULT_TEXT).forEach(function (k) {
    const d = DEFAULT_TEXT[k];
    if (typeof d === 'number') {
      const n = num_(one(k));
      words[k] = n == null ? d : Math.max(k === 'voiceHeatTopics' ? 1 : 0, Math.floor(n));
    } else {
      words[k] = one(k) || d.replace(/\bTweets\b/g, postWord).replace(/\bTweet\b/g, postOne);
    }
  });

  const products = table('products', 'product').map(function (r) {
    return {
      name: r[0],
      company: r[1] || '',
      group: r[2] || '',
      words: (commaList(r[3]).length ? commaList(r[3]) : [r[0]]).map(function (w) { return w.toLowerCase(); }),
      highlight: yes(r[4])
    };
  }).filter(function (p) { return p.name; });

  // The Page table has Page | Label | Show; the old "page" rows had label first, then key, then show
  const pageRows = rows._tables.page
    ? table('pages')
    : legacy('page').map(function (r) { return [r[1], r[0], r[2]]; });
  let pages = pageRows
    .map(function (r) {
      const key = text_(r[0]).toLowerCase();
      return { label: r[1] || key, key: key, show: !isFalse_(r[2]) && !/^(off|hide|hidden)$/i.test(text_(r[2])) };
    })
    .filter(function (p) {
      if (PAGE_KEYS.indexOf(p.key) >= 0) return p.show;
      if (p.label || p.key) warnings.push(CONFIG_TAB + ': page "' + (p.label || p.key) + '" has key "' + p.key + '"; use one of ' + PAGE_KEYS.join(', '));
      return false;
    });
  if (!pages.length) pages = [{ label: 'Home', key: 'home', show: true }];

  const tab = function (name, fallback) { return one(name) || fallback; };

  return {
    // Read by Publish only
    tabs: {
      insights: tab('insightsTab', DEFAULT_TABS.insights),
      details: tab('detailsTab', DEFAULT_TABS.details),
      sources: tab('sourcesTab', DEFAULT_TABS.sources),
      sourceDetails: tab('sourceDetailsTab', DEFAULT_TABS.sourceDetails),
      reportPrefix: tab('reportPrefix', DEFAULT_TABS.reportPrefix),
      // Key highlights tab: the map card's highlights per country (blank: no highlights on the card)
      keyHighlights: one('keyHighlightsTab'),
      voice: one('voiceTab'),
      voiceReposts: one('voiceRepostsTab'),
      voiceKeywords: one('voiceKeywordsTab'),
      // Content sheet: link or ID of another sheet to read every content tab from (a test copy
      // that holds only Config). Blank reads this sheet
      contentSheet: one('contentSheet')
    },
    // Report tabs left out of the dashboard (see above); blank or Yes shows a report
    hiddenReports: hiddenReports,
    // Every report Config names: Report table rows and "Show <name> report" rows (for Customise this page)
    reportNames: reportTable.map(function (r) { return r[0]; }).filter(Boolean).concat(Object.keys(rows).filter(function (k) {
      return /^show .+ report$/.test(k);
    }).map(function (k) { return text_((rows._names || {})[k] || k).replace(/^show\s+/i, '').replace(/\s+report$/i, ''); })),
    // Report section table: a report tab's Section or Subsection -> the Config section Home counts it under
    reportSections: table('reportSections').map(function (r) { return { from: r[0], to: r[1] }; })
      .filter(function (r) { return r.from && r.to; }),
    onlyGrouped: yes(one('onlyGrouped')),
    dataFile: one('dataFile') || 'dashboard-data.json',
    hiddenTopics: commaList(one('voiceHiddenTopics')),

    // Sent to the page
    page: {
      title: one('title') || 'Dashboard',
      subtitle: one('subtitle'),
      logo: one('logo'),
      accent: /^#[0-9a-f]{6}$/i.test(one('accent')) ? one('accent') : '',
      // Show source type: No (or Off, Hide) leaves the source type out of the line under a source title in report evidence
      showSourceType: !isFalse_(one('showSourceType')) && !/^(off|hide|hidden)$/i.test(one('showSourceType')),
      // Show source panel: No (or Off, Hide) turns the source side panel off: source links open the
      // original source in a new tab, and Source details and Preview the evidence are hidden
      sourcePanel: !isFalse_(one('sourcePanel')) && !/^(off|hide|hidden)$/i.test(one('sourcePanel')),
      pages: pages,
      // Wording with today's text as the default (DEFAULT_TEXT)
      text: words,
      // Report table Label: report name (as norm_ gives it) -> the name the page shows
      reportLabels: reportTable.reduce(function (o, r) {
        if (r[0] && r[4]) o[norm_(r[0])] = r[4];
        return o;
      }, {}),
      // Highlight products in report tables: the report subsections (separated by ";" or line breaks) whose
      // tables highlight each cell, in the column whose header holds the Highlight products column text,
      // that names a product (its search words)
      tableHighlight: {
        subsections: String(one('tableHighlight') || '').split(/\s*;\s*|\r?\n/).map(text_).filter(Boolean),
        column: one('tableHighlightColumn')
      },
      landing: {
        eyebrow: one('homeEyebrow'),
        title: one('homeTitle'),
        lead: one('homeIntro'),
        // Home note: a short note under the Home intro (markdown, like a brief section)
        note: one('homeNote'),
        // Show map insight counts / Show Home stats: No (or Off, Hide) hides the count under each
        // focus country on the map / the three stat cards under the Home intro
        mapCounts: !isFalse_(one('homeMapCounts')) && !/^(off|hide|hidden)$/i.test(one('homeMapCounts')),
        stats: !isFalse_(one('homeStats')) && !/^(off|hide|hidden)$/i.test(one('homeStats'))
      },
      brief: table('brief', 'brief section')
        // Show: No (or Off, Hide) leaves that brief section out of Home; blank is Yes
        .filter(function (r) { return !isFalse_(r[3]) && !/^(off|hide|hidden)$/i.test(r[3]); })
        // Video: a Drive link (or an embed link) shown as a player under the text; other text shows
        // in the box where the video will be
        .map(function (r) { return { title: r[0], body: r[1] || '', lists: yes(r[2]), video: r[4] || '' }; })
        .filter(function (b) { return b.title && (b.body || b.video); }),
      // Instructions button: the brief section title the button next to the logo opens (blank: no button)
      instructions: one('instructions'),
      highlights: { title: one('highlightsTitle'), intro: one('highlightsIntro') },
      analytics: {
        title: one('analyticsTitle'),
        intro: one('analyticsIntro'),
        hideSections: commaList(one('analyticsHidden')),
        // Geographies whose insights the section by geography table counts under Global
        asGlobal: commaList(one('analyticsGlobal')),
        // Show analytics: No (or Off, Hide) leaves the whole Project analytics section out of Home
        show: !isFalse_(one('analyticsShow')) && !/^(off|hide|hidden)$/i.test(one('analyticsShow'))
      },
      voice: {
        eyebrow: one('voiceEyebrow'),
        title: one('voiceTitle'),
        intro: one('voiceIntro'),
        perLoad: Math.max(1, num_(one('voicePerLoad')) || 5),
        // Share of voice show topic bar: No (or Off, Hide) hides the Posts by topic bar above the map
        topicBar: !isFalse_(one('voiceTopicBar')) && !/^(off|hide|hidden)$/i.test(one('voiceTopicBar')),
        // Share of voice show topic cards: No hides the second row of cards (Topics, Most discussed topic
        // and theme, Countries or Share of all posts)
        moreCards: !isFalse_(one('voiceMoreCards')) && !/^(off|hide|hidden)$/i.test(one('voiceMoreCards')),
        // Share of voice classification note: a note under the N1 / N2 notes (blank shows none)
        classNote: one('voiceClassNote'),
        // Share of voice masking note: a note on the **** in tweets, under the classification note (blank shows none)
        maskNote: one('voiceMaskNote'),
        // Share of voice detail table: label and value, shown under the page title (a blank value shows blank)
        details: table('voiceDetails').map(function (r) { return { l: r[0], v: r[1] || '' }; })
          .filter(function (d) { return d.l; })
      },
      sections: sections,
      // Section and subsection numbers per report (see reportNumbers in main.html)
      // (a row that only sets Show or Label adds nothing here)
      numbering: reportTable.filter(function (r) { return r[1] || r[2]; }).map(function (r) {
        const n = num_(r[2]);
        const mode = /^(none|no|off|hide|hidden|no numbers)$/i.test(r[1]) ? 'none' : /^custom/i.test(r[1]) ? 'custom' : 'auto';
        return { report: r[0], mode: mode, start: n == null ? 1 : Math.floor(n) };
      }).filter(function (n) { return n.report; }),
      headingNumbers: table('headingNumbers').map(function (r) { return { n: r[0], report: r[1], sec: r[2], ch: r[3] }; })
        .filter(function (h) { return h.n && h.report && h.sec; }),
      subsectionOrder: table('subsections', 'subsection').map(function (r) { return r[0]; }).filter(Boolean),
      countries: countries,
      products: products,
      indications: table('indications', 'indication').map(function (r) { return r[0]; }).filter(Boolean)
    }
  };
}

// Config rows by setting name: { "home title": [[value, ...]], ... }, plus the list tables
// in _tables: { "page": [{ page, label, show }, ...], ... } keyed by each table's first header.
// The Config tab's cells, read once per run of the script (configRead_) until a save changes the
// sheet (configForget_), since a save from the page reads Config several times
let CONFIG_READ_ = null;

function configForget_() {
  CONFIG_READ_ = null;
}

function configRead_(ss) {
  if (CONFIG_READ_) return CONFIG_READ_;
  const sh = getTab_(ss, CONFIG_TAB);
  if (!sh) throw new Error('Tab "' + CONFIG_TAB + '" not found. Add it, starting with the columns Setting, Value, What it does.');
  const range = sh.getDataRange();
  CONFIG_READ_ = { shown: range.getDisplayValues(), values: range.getValues() };
  return CONFIG_READ_;
}

function configRows_(ss) {
  const read = configRead_(ss);
  return configRowsOf_(read.values, read.shown);
}

// The same, from the tab's values and the text they show. Pure: Edit mode runs it in the page.
function configRowsOf_(raw, shown) {
  // A cell Sheets turned into a date (e.g. 08/2026) is read as it shows in the sheet
  const values = raw.map(function (r, i) {
    return r.map(function (v, j) { return v instanceof Date ? shown[i][j] : v; });
  });
  if (values.length < 2) throw new Error('The ' + CONFIG_TAB + ' tab is empty.');

  // Settings: value columns are every header that starts with "Value"
  const header = values[0].map(norm_);
  const keyCol = header.indexOf('setting') >= 0 ? header.indexOf('setting') : 0;
  const valueCols = [];
  header.forEach(function (h, i) { if (/^value/.test(h)) valueCols.push(i); });
  if (!valueCols.length) valueCols.push(keyCol + 1);

  // _names: each setting's name as the tab writes it
  const rows = { _tables: {}, _names: {} };
  let table = null;   // the list table being read, or null while reading settings
  let cols = null;
  values.slice(1).forEach(function (r) {
    if (!r.some(function (c) { return text_(c); })) { table = null; return; }
    const start = configTableAt_(r);
    if (start) {
      table = rows._tables[start] = [];
      cols = headerIndex_(r);
      return;
    }
    if (table) {
      const o = {};
      Object.keys(cols).forEach(function (k) { o[k] = r[cols[k]]; });
      table.push(o);
      return;
    }
    const key = norm_(r[keyCol]);
    if (!key) return;
    if (!rows[key]) rows._names[key] = text_(r[keyCol]);
    (rows[key] = rows[key] || []).push(valueCols.map(function (c) { return text_(r[c]); }));
  });
  return rows;
}

// A list table starts at its header row: the first cell names the table and the second cell is
// its second header (or blank for one-column tables). The table's name, else null. Pure: Edit
// mode runs it in the page too.
function configTableAt_(r) {
  const cells = r.map(norm_);
  const names = Object.keys(CONFIG_TABLES).map(function (k) { return CONFIG_TABLES[k]; });
  for (let i = 0; i < names.length; i++) {
    const h = names[i];
    if (cells[0] !== h[0]) continue;
    if (h.length === 1 ? !cells.slice(1).some(function (c) { return c && c !== 'notes'; }) : cells[1] === h[1]) return h[0];
  }
  return null;
}

/** Menu name for the sheet, read straight from Config (the sheet menu is built before any Publish). */
function menuName_() {
  try {
    return configOne_(configRows_(SpreadsheetApp.getActive()), 'menu') || 'Dashboard';
  } catch (e) {
    return 'Dashboard';
  }
}


