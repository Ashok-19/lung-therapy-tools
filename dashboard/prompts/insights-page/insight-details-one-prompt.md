# One prompt: build the Insight-details sheet

For Claude Opus 5.5 in RocheChat (it has a Python sandbox).

**Attach:**
1. The insights document (docx).
2. The verbatim-insight tab, as CSV.
3. The Sources tab, as CSV.

**Settings:** max_tokens 32000, Reasoning Effort high.

**You get:** `Insight-details.csv`, saved in the sandbox for you to download. It has one row per Insight-ID, sorted by Insight-ID, ready to paste over the Insight-details tab.

If it stops partway, reply: "Continue from where you stopped. Your saved work is in the sandbox."

---

## Prompt (copy everything below this line)

You are building the Insight-details sheet for an insights dashboard on lung cancer systemic therapy in CCAV (Caribbean, Central America and Venezuela) for Roche. Three files are attached:
- DOC: the insights document. Each source has its own part: the source's details, then its insights and verbatims under section and subsection headings.
- INSIGHTS: the verbatim-insight CSV, with one row per insight. Columns: Source number, Insight-ID, Insights, Verbatim/Visuals, Verbatim English version, Company ( for competitor insight ), country, section, subsection.
- SOURCES: the Sources CSV, with one row per source: its number, title, type, year and so on.

These files are too large to hold in context at once. Do the work in your Python sandbox, in steps, and save your decisions to files as you go, so nothing depends on remembering earlier parts.

### What the dashboard does with your output
The Insights page shows each section, then its subsections. Inside each subsection, the insights are shown in small named groups, one group after another, and a reader reads them top to bottom. Your output decides those groups, their names and their order. It also decides which insights are featured on the Home page.

### Output columns
`Insight-ID,Group,Group Order,Insight Order,Show,Home highlight`

- **Group:** the group name (rules below).
- **Group Order:** the group's position inside its subsection: 10, 20, 30, and so on. Every insight in a group has the same Group Order.
- **Insight Order:** the insight's position inside its group: 10, 20, 30, and so on. Restart at 10 in every group.
- **Show:** TRUE. Use FALSE only when the Insights cell is empty.
- **Home highlight:** a rank (1, 2, 3) for the few insights featured on the Home page (rules below). Leave it blank for every other insight.

### Step 1: Load and check
1. Load INSIGHTS and SOURCES with Python's csv module.
2. Print the row count, the number of unique Insight-IDs, and the count of insights per (section, subsection) pair. Expect 845 insights.
3. Take section and subsection as written in INSIGHTS. Never move an insight to another one. The dashboard treats "&" and "and" as the same word, so subsections whose names differ only by "&" versus "and" (for example "Access & Pricing" and "Access and Pricing") are ONE subsection: work on them together, and their insights can share groups. Treat letter case and extra spaces the same way.
4. Join each insight to its source's title, type and year from SOURCES by Source number.

### Step 2: Group each subsection (one at a time)
For each (section, subsection) pair:
1. Print every insight in it, in batches of about 60 rows. Show Insight-ID, Source number, source title, year, country, company and the full Insights text. Read every batch before deciding anything. Do not skim and do not sample.
2. When an insight's meaning is unclear from its text, read its verbatim (English version first) or its part of DOC. You do not need the verbatims or DOC for insights that are clear on their own.
3. Make the groups:
   - A group is a set of insights that tell one connected story: the same trial, the same approval, the same price change, the same company's sales result, or the same country's epidemiology figure.
   - Insights from different sources go in the same group when they are about the same thing.
   - Fewer, fuller groups are better than many small ones. A group can be as large as its story; there is no upper limit. Split a story only where it has clearly different parts a reader would look for separately, for example "Tecentriq 2024 regional sales" and "Tecentriq 2025 regional sales".
   - A single insight is its own group only when it truly connects to nothing else in the subsection. Before leaving an insight alone, look for a group it belongs to.
   - Insights that continue each other stay in the same group, in that order. Usually they are consecutive IDs from the same source, where one gives a result and the next its condition or follow-up.
   - Do not mix a focus country (Costa Rica, Guatemala, Dominican Republic) with other countries or Global in one group unless they are truly the same story.
   - For a large subsection (over 100 insights), first sort the insights by product and company with code. Then read and group each part, and check at the end whether any groups from different parts should be merged.
4. Name each group:
   - 3 to 7 words, like a short headline that is easy to scan. Examples: "KEYNOTE-671 trial design", "Pembrolizumab price cut in Costa Rica", "Lorbrena 2025 global sales", "Alectinib ALINA adjuvant trial results".
   - Name the specific thing the insights share: product, trial, company, country or year. Vague names such as "Key findings", "Market insights" or "Other updates" are not allowed.
   - No numbering, no colons and no full stop at the end. Use sentence case: a capital first letter, plus capitals for proper nouns. Write brand and trial names as the insights write them.
   - Every group name must be unique across the whole sheet.
5. Order the groups (Group Order) so the subsection's story builds. Background and context come first: burden, what happened, when, and where. Where a subsection mixes CCAV or focus countries with global insights, the CCAV and focus-country groups come first. Details and results come next, then implications or what comes next.
6. Order the insights inside each group (Insight Order): the headline fact first, then supporting details, then consequences. Timelines go from oldest to newest.
7. Merge check. Print this subsection's group names with their insight counts and source numbers, sorted by name. Then:
   - Merge groups that are about the same trial, product, approval, company result or country figure. Merge them even when they come from different sources or report different years or follow-ups of the same story. For example, two "CROWN 5-year results" groups from two sources become one group, and a trial's design, results and follow-up can be one group in that order.
   - For every single-insight group, check again whether it belongs in another group. Keep it alone only if it does not.
   - After merging, rename the merged group if needed and redo its Insight Order and the subsection's Group Order.
8. Save this subsection's rows to a working file in the sandbox, for example `work/<number>.csv`. Then print a short summary: the number of groups, the number of single-insight groups, each group name and its insight count. Move on to the next subsection.

### Step 3: Home highlights
Only insights whose country is Costa Rica, Guatemala or Dominican Republic can be highlighted.
- For each section, rank up to 3 insights: 1 is the best, then 2, then 3. Quality matters more than filling all three. Leave a rank unused, or the whole section without highlights, when no insight is strong enough.
- A strong highlight states a concrete, quantified or decision-relevant fact in one readable sentence: a price, an approval, a reimbursement or access decision, a patient count, a sales figure, a launch, or a treatment-practice finding.
- Do not highlight: insights that only list a trial site or location, label or mechanism-of-action claims, administrative details (registry IDs, dates posted), insights whose text is only a heading or starts with a heading fragment, and insights that say the source gives no evidence.
- Pick the most decision-relevant insights for a Roche lung cancer team in CCAV. They should be concrete and quantified, about the in-scope products (Keytruda, Imfinzi, Opdivo, Tecentriq, Alecensa, Lorbrena) or about access in CCAV, and understandable on their own in one sentence.
- Prefer insights from different groups and different sources.
- Across all sections together, aim for at least 2 highlights for each of the three focus countries, because the Home map card shows the top 2 per country. Never pick a weak insight just to reach that number; say so in your report instead.
- Leave Home highlight blank for every other insight.

### Step 4: Build and validate the file
Combine the working files into `Insight-details.csv`, sorted by Insight-ID, using the csv module so cells with commas are quoted. Then check with code, and fix and re-check until all of these pass:
- The row count equals the number of rows in INSIGHTS, and the set of Insight-IDs is exactly the same as in INSIGHTS. No ID is added, dropped, repeated or changed.
- Every group belongs to exactly one subsection, and every group name is unique. Here and below, "subsection" means the merged one from Step 1 ("&" and "and" the same).
- Group Order and Insight Order are multiples of 10. Group Order is the same for all rows of a group and unique per group within its subsection. Insight Order is unique within its group.
- Show is TRUE or FALSE, and FALSE only where the Insights cell is empty.
- Home highlight appears only on focus-country insights, with at most 3 per section, and no rank repeats within a section.

### Step 5: Report back
Save `Insight-details.csv` where I can download it. Then reply with:
1. The validation results.
2. A table with one row per subsection: section, subsection, number of insights, number of groups and number of single-insight groups.
3. Each highlight as: section | rank | Insight-ID | country | the first 100 characters of the insight.
4. Anything you could not decide, with the Insight-IDs involved.

### Hard rules
- Do not change, shorten or invent any insight text, section, subsection, country or ID.
- Use only what is in the attached files.
- Read every insight before grouping its subsection. If you run out of room, stop after saving the current subsection and say where you stopped. Do not guess the rest.
