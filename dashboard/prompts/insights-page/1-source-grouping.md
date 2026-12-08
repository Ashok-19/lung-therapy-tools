# Prompt 1: Source grouping

Groups sources whose insights connect, so each group can be fed to Prompt 2 together.

**Attach in Gemini:** the whole insights document, plus the verbatim-insight tab exported as CSV.
**You get:** a CSV of source groups. For each group you then run Prompt 2.

---

## Prompt (copy everything below this line)

You are preparing an insights dashboard. Two inputs are attached:
- DOCUMENT: the insights document. It has one tab per source (numbered by Source number). Each tab has the source's details and then its insights and verbatims under section and subsection headings.
- INSIGHTS: a CSV with one row per insight: Source number, Insight-ID, Insights, Verbatim, country, section, subsection.

On the dashboard, insights are shown by section and subsection, and inside a subsection they are put into small named groups (for example "KEYNOTE-671 trial design" or "Pembrolizumab price cut in Costa Rica"). A group can hold insights from several sources. To build those groups well, sources whose insights belong together must be looked at together. Your job is to split the sources into SOURCE GROUPS.

### What makes sources belong in one source group
Put sources together when their insights would sit in the same dashboard groups, i.e. they cover the same:
- product or trial (e.g. the same drug's trial, approval and sales), or
- company's moves (e.g. two financial reports of the same company), or
- country-level topic (e.g. pricing and reimbursement of the same drug in the same country), or
- epidemiology of the same country or region.
Look at the actual insights, not only the source titles. Two sources overlap when a reader would want their insights side by side.

### Rules
1. Every source in INSIGHTS appears in exactly one source group. No source left out, none repeated.
2. Size: 1 to 6 sources per group. Group sources only when their insights truly connect; a source that stands on its own is a group of 1.
3. Keep groups small enough that one group's insights fit comfortably in one prompt (aim for under 120 insights per group).
4. Do not group by source type (news, paper, report) and do not group just because two sources share a country. The link must be in what the insights say.
5. Order the source groups in the order a reader should meet them: market and epidemiology background first, then trends and therapy evolution, then competitor detail, then access, customer experience and positioning. Number them 1, 2, 3 in that order.
6. Do not invent anything. Use only what is in the inputs.

### Output
Return ONLY a CSV in one code block, with this header:

```
Source group,Group theme,Source numbers,Insight count,Why these belong together
```

- Source group: 1, 2, 3 … in reading order.
- Group theme: 3 to 7 words naming what connects them, e.g. "Lorlatinib CROWN trial and sales".
- Source numbers: the source numbers separated by " ; ", e.g. "51 ; 52 ; 53 ; 61".
- Insight count: total insights from those sources in INSIGHTS.
- Why these belong together: one sentence, under 25 words, naming the shared product, company, trial or topic.
- Quote any cell that contains a comma.

Before answering, check: every Source number in INSIGHTS appears exactly once in the CSV, and the Insight counts add up to the number of rows in INSIGHTS. Fix anything that fails before you answer.
