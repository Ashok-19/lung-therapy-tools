# CSV Conversion Usage

Use `report-to-csv-prompt.md` with an AI coding agent (such as Antigravity, Claude Code, or Codex) to convert a country lung cancer report into a CSV for the dashboard's report tab.

## 1. Prepare a local folder

Put these files together in one local folder:

- The country report exported as **Markdown (`.md`)** (used for all text).
- The same report exported as **PDF (`.pdf`)** (used for layout, nesting, and image descriptions).
- `report-to-csv-prompt.md`.
- *(Optional)* An earlier **report CSV** (for example `Report-Costa Rica.csv`) if you are updating an existing report rather than doing a first conversion.
- *(Optional)* A **Sources CSV** exported from the Sources tab (`Source Number`, `Source Title`, `Source Link`) so source titles match the sheet.

## 2. Run the prompt with your agent

Open the folder in your AI coding agent and send a short prompt pointing to the files and giving the 2-letter country code.

**First conversion (no old CSV):**
```text
Follow report-to-csv-prompt.md using costa-rica.md and costa-rica.pdf.
Country code: CR. This is a first conversion (no old CSV).
Save the output CSV in this folder.
```

**Update conversion (with an existing CSV):**
```text
Follow report-to-csv-prompt.md using costa-rica.md, costa-rica.pdf, and Report-Costa Rica.csv.
Country code: CR. Update mode.
Save the updated CSV in this folder.
```

## 3. What the agent does

The prompt guides the agent through the full process automatically:

1. Creates a temporary `work/` folder with two small helper scripts (`slim.py` and `finish.py`) defined in the prompt.
2. Strips the table of contents and base64 images from the `.md` file so it can read the report cleanly section by section.
3. Builds the structured rows, assigns `Row-ID` and `Insight-ID`, adds `IMAGE-<Row-ID>` placeholders, and validates the output.
4. Writes the final CSV (for example `Report-Costa Rica.csv`), deletes `work/`, and reports a summary of images, sources, and row counts.

## 4. Import into Google Sheets

In the backend Google Sheet, import the generated CSV into the country's report tab (File > Import > Upload, untick "Convert text to numbers, dates, and formulas").
