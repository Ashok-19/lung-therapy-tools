# Dashboard Code and Knowledge Transfer

This folder contains the complete Google Apps Script source code, the Knowledge Transfer (KT) documentation PDF, and the supporting prompts for the CCAV Lung Systemic Therapy Dashboard. No data files, spreadsheets, or personal details are stored here.

## Contents

- **`CCAV-Lung-Systemic-Therapy-Dashboard-KT.pdf`**: Complete Knowledge Transfer guide (47 pages) covering viewer features, Edit mode, backend Google Sheet structure, `Config` settings, content workflows, publishing, deployment, architecture, and troubleshooting.
- **`code/`**: All 16 Apps Script and HTML source files that power the dashboard:
  - Server files (`.gs`): `Code.gs`, `Config.gs`, `Publish.gs`, `Edit.gs`, `KeyHighlights.gs`.
  - Client files (`.html`): `index.html`, `main.html`, `styles.html`, `mapdata.html`, `page-home.html`, `page-insights.html`, `page-country.html`, `page-compare.html`, `page-voice.html`, `page-export.html`, `edit.html`.
- **`prompts/`**: Supporting AI agent prompts for building the `Insight-details` tab (`prompts/insights-page/`).

## Deploying Code Changes

1. Open the backend Google Sheet and go to **Extensions > Apps Script**.
2. Update the matching `.gs` or `.html` files in the Apps Script editor from `code/` and save.
3. Click **Deploy > Manage deployments**, edit the active web app deployment, set **Version** to **New version**, and click **Deploy**.
4. If the data bundle structure changed, run **Publish** from the custom sheet menu (`CCAV Dashboard > Publish`) and reload the dashboard.

## Related Tools in This Repository

- **`../csv-conversion/`**: Country report (`.md` + `.pdf`) to report-tab CSV conversion prompt.
- **`../data-masking/`**: Python scripts to mask personal details in Share of Voice CSVs before loading into Google Sheets.
