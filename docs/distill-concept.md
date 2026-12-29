# distill: a system for learning from articles

The concept as of 2026-10-24. Detailed requirements are not settled yet.

## Name

The service and the repository are named **distill**. The name describes the act of distilling the key points of an article and keeping them. Since the key points come out of my own conversations with AI, I chose the verb distill over distiller, which names a tool.

## Goal

Deepen my knowledge of topics related to my work, starting with AI agent development.

It started as "a system that delivers relevant articles every day". While working out the MVP, it gained a feature for talking with AI about an article and keeping notes, and became "a system for learning from articles".

## MVP

In order of importance. Build 1 first.

1. **Fetching and listing articles**: once a day, fetch articles worth reading and list them
2. **Notes**: talk with AI about an article to understand it better, then save the key points as a note
3. **Selection and tuning**: select articles, and use the results to change the themes of the articles that get fetched

3 can be done by hand at first, by editing the list of themes myself.

1 alone is already useful as a daily reading list. 2 and 3 will be built on what I learn from using 1.

## Collecting articles

- A Claude Code cloud routine collects the articles. It runs in the cloud, so my PC does not need to be on
- Candidates come from the RSS feeds of registered blogs and newsletters, and from the listing pages of the few sites without feeds. The routine keeps the ones that match the themes
  - A web search per theme was tried at first, but it only returned old, evergreen pages, so it was dropped on 2026-11-22
  - AWS feature announcements are collected into one digest issue per day
- The routine checks that each link actually exists, and never delivers an article it has delivered before
- Data sources: company engineering blogs, newsletters, Twitter. Personal blogs are not used
- Twitter is not in the MVP
  - The official X API can fetch posts, but as of 2026 it is pay-per-use with no free tier. Reading a post costs $0.005
  - If I find that I need it after using the MVP, add it through the official API's search. Searching by theme needs only an app-only Bearer token, not OAuth user authentication
  - Rough cost: 5 themes × 20 posts × 30 days comes to about $15 a month. Keep it down by capping the number of results per search
  - Do not use unofficial services that scrape X data. They are a gray area under X's terms of service
  - Decided on 2026-11-29 to add it, from a list of registered accounts rather than a search by theme. The Worker fetches the posts so the X token stays out of the cloud routine. See [x-design.md](x-design.md)
- Collect broadly by theme, then pick the ones that interest me or that I think matter most

### Candidate themes

- AI agent design
- Tool design
- MCP
- Evals
- Context engineering
- Large-scale systems
- Data storage
- Observability
- Kubernetes
- AI agent security (added 2026-11-23)
- LLM inference infrastructure (added 2026-11-23)
- Reliability and incident response, SRE (added 2026-11-23)

Themes are not limited to AI.

## Recording selections

- Mark the articles I want to read with the `want` label, and the ones I am not interested in with `not-interested`
  - Until 2026-12-29 only `want` was a mark, and the routine closed everything else as `stale` the next morning. That mixed articles I had no time for with ones I did not want, so `stale` could not be used to tune what gets fetched
  - The routine keeps what the marks say in a memo and drops the kinds of article I keep turning down ([routine-design.md](routine-design.md#preferences-memo), 2026-12-29)
  - At first the mark was moving it to the "To read" column on the kanban board. The cloud routine cannot read the board's columns without storing a token in the cloud, so it changed to a label on 2026-11-21
- At first, do not record why I picked or skipped an article. Keeping the daily effort low, so that I keep doing it, comes first
- As selections accumulate, trends such as the blogs I often pick or the themes I always skip will show, and I can adjust the themes I fetch
- If the adjustments are not precise enough, start recording reasons at that point

## Where it lives

- Keep it separate from the repository for my daily records
  - That repository covers a wide range of my life and has a different purpose
  - Keeping them apart makes it easier to move this somewhere else later
- I read articles on my PC, and pick them on my PC or phone. They do not need to be delivered to Slack
- Store each article as one issue in this repository's GitHub Issues
  - At first they were managed on a GitHub Projects kanban board. The reader page replaced it on 2026-11-22
  - Issues turned out to be hard to read, so a reader page ([design](reader-design.md)) shows them and marks `want` with one button. It started as a local server and moves to Cloudflare Workers with GitHub sign-in so it also works from a phone, without keeping a token in the browser (2026-11-22)
  - The routine already works against GitHub, so no other service needs to be connected
  - Marking an article is just adding a label
  - With sources and themes as labels, tallying selections is just filtering by label
  - Notes for an article can be written in Markdown in the issue body or comments
  - Notion was also a candidate, but connecting it takes more work. Move to it if I want richer notes or tallies

### Article states

| State | Label | Issue |
|---|---|---|
| New | none | open |
| To read | `want` | open |
| Read | `want` | closed (completed) |
| Not interested | `not-interested` | closed (not planned) |
| Closed by the routine, until 2026-12-29 | `stale` | closed (not planned) |

- New articles stay open until I mark them. No mark means I have not decided, often for lack of time, and says nothing about interest
- To tell articles I am not interested in apart from read ones, they differ in both the close reason and the label
- `stale` is no longer added. The old ones keep it, and are not counted as not interested
- Articles marked `want` stay open until I finish reading them

## Operation

- Runs every day at 8:00, including weekends and holidays
- No fixed number of articles per day
- For the AI conversations in 2, I copy the article link myself and talk in Claude Desktop or similar, at first
  - From 2026-12-05, marking an article `want` gets a longer summary, the deep dive, written into its issue within a minute and shown on the reader ([deep-dive-design.md](deep-dive-design.md)). Conversations still start in Claude by hand. A "Read with Claude" link on the reader was tried and removed the same day
