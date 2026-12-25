---
name: redraw-a-diagram
description: How to turn a picture of boxes and arrows into a Mermaid flowchart. Use it every time.
---

1. Decide what it is. Boxes, systems or people joined by lines is a diagram. A photo, a screenshot, a chart of numbers or a logo is `something-else`, with `code` null.
2. Start with `flowchart LR`, or `flowchart TD` when the picture runs down the page.
3. Give each box a short id and the exact words in the picture as its label: `api["Claims API"]`. A store or a database is `db[("Claims store")]`.
4. When boxes sit inside a bigger outline, such as a cloud account or a region, put them in a `subgraph` with the outline's own words, and close it with `end`.
5. Draw each arrow once, the way it points: `api --> db`. Put the words on it between bars: `api -->|claim number| db`. A dashed line is `-.->`. A line with no arrowhead is `---`.
6. Use nothing else: no colours, no styles, no links and no comments. Use 30 boxes at most. If there are more, keep the main ones and say in `unsure` what you left out.
7. In `unsure`, write one short line for each thing the person should look at, such as "I couldn't read the label on the arrow from Case service to Event bus". Leave it empty only when every word and arrow was clear.
