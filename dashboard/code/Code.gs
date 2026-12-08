
/**
 * Dashboard entry point: sheet menu, web app and the calls the page makes.
 *
 * All project text, lists and settings come from the Config tab (see Config.gs),
 * and all content from the other tabs of the backend sheet. To reuse this code for
 * another project, fill a new sheet. Nothing in the code needs editing.
 */

// ---------------------------------------------------------------------------
// Menu and web app
// ---------------------------------------------------------------------------

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu(menuName_())
    .addItem('Fill missing Insight IDs', 'fillInsightIds')
    .addItem('Publish', 'publish')
    .addItem('Preview dashboard', 'preview')
    .addItem('Show web app link', 'showLink')
    .addToUi();
}

/** Web app: serves the dashboard page. The page then asks for its data (pageData). */
function doGet() {
  return renderPage_()
    .setTitle(pageHead_().title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Opens the dashboard in a large window inside the sheet, without deploying. */
function preview() {
  const html = renderPage_().setWidth(1400).setHeight(850);
  SpreadsheetApp.getUi().showModelessDialog(html, pageHead_().title + ' (preview)');
}

function showLink() {
  const url = ScriptApp.getService().getUrl();
  SpreadsheetApp.getUi().alert(url
    ? 'Web app link:\n' + url
    : 'No web app deployment yet. Use Deploy > New deployment > Web app.');
}

// The page is sent without the data, so it stays small and opens quickly.
// Google takes a long time to send a page with megabytes of data written into it.
function renderPage_() {
  const t = HtmlService.createTemplateFromFile('index');
  t.cfg = pageHead_();
  // Edit mode (Edit.gs) is only sent to the accounts in the Config Editors row, while Dashboard mode is Edit
  t.editor = isEditor_();
  return t.evaluate().setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Title and subtitle for the page frame. Publish keeps them on their own, so opening
// the page does not read the whole data file.
function pageHead_() {
  const saved = PropertiesService.getScriptProperties().getProperty('PAGE_HEAD');
  if (saved) return JSON.parse(saved);
  const cfg = readBundle_().cfg;   // published by the older code: read it from the data
  return { title: cfg.title, subtitle: cfg.subtitle };
}

/** Used by index.html to pull in the other HTML files. */
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/**
 * Like include(), for the page scripts. They need the data, so they are held back
 * (type "text/plain" does not run) until index.html has fetched it.
 */
function includeScript(name) {
  let html = include(name).replace(/<script>/g, '<script type="text/plain" class="later">');
  // Edit mode gets the server's shared functions (editSharedJs_ in Edit.gs) as a script of their
  // own, run just before edit.html's. Not through a placeholder in edit.html: Apps Script drops
  // comments from HTML files, so a comment placeholder never arrives.
  if (name === 'edit') html = '<script type="text/plain" class="later">\n' + editSharedJs_() + '\n</script>\n' + html;
  // The page's default wording (DEFAULT_TEXT in Config.gs), for data published before it had its own
  if (name === 'main') html = '<script type="text/plain" class="later">\nconst DEFAULT_TEXT = ' +
    JSON.stringify(DEFAULT_TEXT).replace(/</g, '\\u003c') + ';\n</script>\n' + html;
  return html;
}

function readBundle_() {
  const id = PropertiesService.getScriptProperties().getProperty('BUNDLE_FILE_ID');
  if (!id) throw new Error('Nothing published yet. Run Publish from the sheet menu first.');
  const bundle = JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString());
  // Data published by the older code has no Config settings
  if (!bundle.cfg) throw new Error('The published data is from the older code. Run Publish from the sheet menu, then reload.');
  return bundle;
}

// ---------------------------------------------------------------------------
// Calls from the page
// ---------------------------------------------------------------------------

/** Called by the page once it is open: the published data as JSON text. */
function pageData() {
  return pageDataOf_(readBundle_());
}

// The published data as the page reads it
function pageDataOf_(bundle) {
  // Share of voice posts are large and only one page shows them: voiceData() sends them
  // when that page opens. The country list stays, for links that name a country.
  if (bundle.voice) bundle.voice = { countries: bundle.voice.countries, tabs: bundle.voice.tabs, later: true };
  return JSON.stringify(bundle);
}

/** Called by the Share of voice page the first time it opens. */
function voiceData() {
  return JSON.stringify(readBundle_().voice || null);
}

/**
 * Figures as data addresses (see imageData_ in Publish.gs), loaded when they are shown.
 * Several figures in one call: JSON { id: data address }, '' for a figure that could not be read.
 * The page asks for the figures of a page a few at a time (see fetchFig in main.html).
 */
function images(ids) {
  const out = {};
  (ids || []).slice(0, 8).forEach(function (id) {
    try { out[id] = imageCached_(String(id)); } catch (e) { out[id] = ''; }
  });
  return JSON.stringify(out);
}

