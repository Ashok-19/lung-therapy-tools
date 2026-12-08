# Prompt 2: Insight grouping and ordering (run once per source group)

Fills Group, Group Order and Insight Order in Insight-details for one source group from Prompt 1.

**Attach in Gemini:**
1. Only the tabs of the insights document for this source group's sources. Download those tabs, or copy them into one doc.
2. The verbatim-insight rows for those sources, exported as CSV. Filter by Source number first.

**Fill in before sending:** the two lines marked `<<…>>` at the top of the prompt.
**You get:** a CSV keyed by Insight-ID that you paste into Insight-details.

---

## Prompt (copy everything below this line)

Source group number: <<e.g. 4>>
Source numbers in this group: <<e.g. 51 ; 52 ; 53 ; 61>>

You are organising insights for a dashboard. Two inputs are attached:
- DOCUMENT: the insights document tabs for the sources above, with their insights and verbatims as written.
- INSIGHTS: a CSV with one row per insight: Source number, Insight-ID, Insights, Verbatim, country, section, subsection.

On the dashboard each subsection shows its insights in small named groups, one after another, and a reader goes through them top to bottom. Your job is to make that reading flow well:
1. Put the insights of each subsection into groups.
2. Name each group.
3. Order the groups within the subsection.
4. Order the insights within each group.

### Grouping rules
1. Work inside one subsection at a time. Use the section and subsection exactly as given in INSIGHTS. Never move an insight to another section or subsection.
2. A group is a set of insights that tell one connected story: the same trial, the same approval, the same price change, the same sales result. Insights from different sources go in the same group when they are about the same thing.
3. Group size: usually 2 to 8 insights. A single insight may be its own group only when it truly connects to nothing else in its subsection.
4. Never split insights that continue each other (one gives the result, the next its condition or follow-up). Keep them together and in that order.

### Group name rules
- 3 to 7 words, plain and easy to scan, like a short headline. Examples: "KEYNOTE-671 trial design", "Pembrolizumab price cut in Costa Rica", "Lorbrena 2025 global sales".
- Name the specific thing (product, trial, company, country, year) the insights share, not a vague theme ("Market insights", "Key findings" are not allowed).
- No numbering, no colons, no ending full stop, no abbreviations a reader would not know.
- Two different groups must not have the same name.

### Ordering rules
- Group Order: inside each subsection, order the groups so the story builds. Context and background first (what happened, when, where), then details and results, then implications or what is next. Use 10, 20, 30 …
- Insight Order: inside each group, order the insights the same way: the headline fact first, then supporting details, then consequences. Where insights give a timeline, go oldest to newest. Use 10, 20, 30 … Restart at 10 in each group.

### Hard rules
- Every Insight-ID in INSIGHTS appears exactly once in your output. Do not add, drop, merge or rename Insight-IDs.
- Do not change any insight text, section or subsection. Do not invent anything.

### Output
Return ONLY a CSV in one code block, with this header:

```
Insight-ID,Section,Subsection,Group,Group Order,Insight Order
```

- Rows sorted by Section, Subsection, Group Order, then Insight Order, so the file reads like the dashboard.
- Quote any cell that contains a comma.

Before answering, check: the number of rows equals the number of rows in INSIGHTS, every Insight-ID appears once, no group name repeats, and no group mixes subsections. Fix anything that fails before you answer.
