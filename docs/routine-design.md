# Design of the article delivery routine

How to build MVP 1 of the [concept](distill-concept.md) with a Claude Code cloud routine, GitHub Issues and a reader page. As of 2026-10-24.

## Overall flow

The routine runs every day at 8:00 JST and does the following, in order.

1. Collects candidates from the RSS feeds and the sites without feeds in [config/sources.yaml](../config/sources.yaml)
2. Drops candidates that do not match a theme, were delivered before, or whose links do not open
3. Creates one issue per remaining article
4. Creates one digest issue of the on-theme AWS What's New announcements

A second routine, started when an article is marked `want`, appends a longer summary to its issue ([deep-dive-design.md](deep-dive-design.md)).

Posts from X are planned as another source of candidates in step 1, fetched by the reader's Worker ([x-design.md](x-design.md)).

The instruction registered in the routine is a single line. The actual steps live in [routine/prompt.md](../routine/prompt.md), so both the steps and the themes can be changed by editing files in this repository.

## Labels

| Label | Meaning | Created |
|---|---|---|
| `article` | An article issue created by the routine. Separates them from other issues | By hand, once |
| `theme:<slug>` | The article's theme. More than one is allowed | By hand, once. Also by hand when adding a theme |
| `source:<host>` | The article's site, as the host name without `www.` (e.g. `source:simonwillison.net`) | By the routine, when missing |
| `want` | An article I want to read. Starts the deep dive | By hand, once |
| `not-interested` | An article I marked as not interesting on the reader, which also closes it (since 2026-12-29) | By hand, once |
| `stale` | An article I did not mark `want`, closed by the routine until 2026-12-29. No longer added | By hand, once |
| `aws-digest` | The daily digest of AWS What's New announcements. Also has `article`, so `want` and `not-interested` work the same way | By hand, once |

- Selection trends are counted by filtering on labels. For example, count the articles marked `want` per `source:`, or see which `theme:` tends to get `not-interested`. Leave out `stale` and unmarked articles, which say nothing about interest, and digests, which hold many topics each
- `source:` is a host name, so it cannot tell apart writers on a site like medium.com that hosts many of them. Deal with that if it becomes a problem

Labels to create first:

```bash
gh label create article --color 0E8A16 --description "Article delivered by the routine"
gh label create want --color 1D76DB --description "Marked to read"
gh label create not-interested --color 6E7781 --description "Marked as not interesting on the reader"
gh label create aws-digest --color FF9900 --description "Daily digest of AWS What's New announcements"
gh label create theme:agent-design --color FBCA04 --description "AI agent design"
gh label create theme:tool-design --color FBCA04 --description "Tool design"
gh label create theme:mcp --color FBCA04 --description "MCP"
gh label create theme:evals --color FBCA04 --description "Evals"
gh label create theme:context-engineering --color FBCA04 --description "Context engineering"
gh label create theme:large-scale-systems --color FBCA04 --description "Large-scale systems"
gh label create theme:data-storage --color FBCA04 --description "Data storage"
gh label create theme:observability --color FBCA04 --description "Observability"
gh label create theme:kubernetes --color FBCA04 --description "Kubernetes"
gh label create theme:agent-security --color FBCA04 --description "AI agent security"
gh label create theme:llm-inference --color FBCA04 --description "LLM inference infrastructure"
gh label create theme:reliability --color FBCA04 --description "Reliability and incident response (SRE)"
```

## Issue format

The title is the article's original title. The body takes the following form. The URL on the first line is used to detect duplicates, so it must always be in this form.

```markdown
URL: https://example.com/posts/agent-tools

- Source: Example Blog
- Published: 2026-10-23
- Found via: RSS

## Summary

(2–3 sentences: what the article covers and which themes it relates to)
```

URLs are normalized by removing tracking parameters such as `utm_` and any trailing `#...`.

## AWS digest

AWS What's New publishes dozens of announcements a day (about 100 from 2026-11-19 to 11-21). One issue each would bury the articles, and each announcement is only a few lines, so the on-theme ones go into one issue per day.

- Title: `AWS What's New <YYYY-MM-DD>` (JST)
- Body: announcements grouped by theme, one line each with a link and a one-sentence summary
- Kept: announcements that change how systems are designed, built or operated, on a theme
- Dropped: region expansions, Partner Central, Marketplace, billing and pricing, minor version support
- Duplicates: compared against the links in earlier `aws-digest` issues. Digests are left out of the article duplicate check, since they have no `URL:` line
- AWS blog posts are still delivered one by one as articles. For posts from aws.amazon.com, product and feature posts on a theme are kept, unlike other sources

## Reader page

Articles are read and marked on a page, not on the issues or a Projects board. [app/](../app/README.md) has a page that lists the articles with their summaries and marks an article or closes its issue with one button. It is hosted on Cloudflare Workers with GitHub sign-in so it works from a phone too; the design is in [reader-design.md](reader-design.md). It changes only labels and issue state, so the routine and the label-based tallies are unaffected.

A Projects board with "Today" and "To read" views was used before the page, from 2026-11-21. The page covers both views, so the board is no longer part of the design (2026-11-22). The `distill` Project still exists but nothing depends on it.

## Unmarked articles

- The routine never closes or labels the issues of earlier runs. An article without a mark stays open, on the reader's New tab, until I mark it
- Until 2026-12-29 each run labeled the unmarked articles `stale` and closed them. By then 312 of 351 were `stale`, with no way to tell the ones I had no time for from the ones I did not want
- `not-interested` is a new label rather than a new meaning for `stale`, so that those 312 do not mix with the articles I turned down myself
- Reading Project Status with a separate token was considered and dropped: the token would have to be stored in the cloud environment as a plain value, and I keep my secrets in 1Password

## Detecting duplicates

- Fetch every issue with the `article` label, open and closed, and compare against the URL on the first line of the body
- Skip a candidate if its URL is already there. This includes issues closed as `not-interested` or `stale`, so an article I passed on once never comes back

## Things to check first

Checks for whether the routine's environment can do the following. The first manual run was on 2026-11-21.

1. Create issues and labels in the distill repository
   - Works: the routine uses the GitHub MCP tools (`mcp__github__*`), not `gh`. The second run on 2026-11-21 created #2 with all its labels, including a new `source:datadoghq.com` label
2. Read the Status of Project items. Needed at the time to decide what to close as stale
   - Cannot: a one-off check on 2026-11-21 found no Projects tools among the routine's GitHub tools. Switched to the `want` label
3. Fetch RSS feeds and article pages (no network restrictions)
   - Works after switching the Default environment to full network access. Before that, most feed hosts failed DNS. Search results point to arbitrary hosts, so an allowlist is not enough
   - aws.amazon.com article pages come back as navigation only through WebFetch, so their bodies cannot be checked
   - Web search returned only old, evergreen pages, even after running every query and checking dates on the pages. Dropped on 2026-11-22 in favor of more RSS feeds, along with the `via:` labels
4. Run at 8:00 JST. If the schedule is in UTC, set it to 23:00
   - Done: the routine's schedule is `0 23 * * *` (UTC)

## Not decided yet

- How to notice when the routine fails. At first, no articles under today's date on the reader's New tab is enough of a signal
- How to use `not-interested` to choose articles better. The plan is a `config/preferences.md` with rules for what to drop and keep, drawn from `not-interested` and `want`, reviewed by me and read by the routine. Start once about two weeks of marks exist
