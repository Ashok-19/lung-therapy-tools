
/* =========================================================================
 * Key highlights: the bullets on the Home map card for each country.
 * Read from the tab Config names in "Key highlights tab". Columns: Country, Label (bold, optional),
 * Text, Source (the link text under the bullet, optional), Source link (optional).
 * Rows show in sheet order. A country with no rows shows no highlights.
 * ========================================================================= */
function keyHighlights_(ss, tab, focus, warnings) {
  const out = { tab: tab || '', rows: {} };
  if (!tab) return out;
  if (!getTab_(ss, tab)) {
    warnings.push('Key highlights tab "' + tab + '" (Config) was not found, so the map card shows no highlights');
    return out;
  }
  readTab_(ss, tab, false).forEach(function (r) {
    const c = text_(r['country']);
    const t = clean_(r['text']);
    if (!c && !t) return;
    if (!c || !t) {
      warnings.push(tab + ' row ' + r._row + ': needs both a Country and a Text, so it is not shown');
      return;
    }
    const name = focus.filter(function (f) { return norm_(f) === norm_(c); })[0];
    if (!name) {
      warnings.push(tab + ' row ' + r._row + ': ' + c + ' is not a focus country, so it is not shown on the map');
      return;
    }
    (out.rows[name] = out.rows[name] || []).push({
      l: clean_(r['label']),
      t: t,
      s: clean_(r['source']),
      u: (text_(r['source link']).match(/https?:\/\/\S+/) || [''])[0]
    });
  });
  return out;
}


