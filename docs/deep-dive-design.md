# Design of the deep dive

When I mark an article `want` on the reader, a routine reads it and writes a longer summary into its issue within minutes, and the reader shows it on the card. As of 2026-12-05.

## Why

- To learn from an article, I copied its link into Claude and asked for a summary. That is the step to remove
- Opening Claude from the reader was tried first (2026-12-05): a link to `claude.ai/new?q=<prompt>` types the prompt in, but claude.ai ignores `?q=` on project pages, and copying the prompt to the clipboard still left a paste to do by hand
- The reader could call the Claude API itself and hold the conversation, but I want to avoid the API and its separate billing
- A Claude Code cloud routine runs on my subscription, the same way as the daily routine, and can be started by a GitHub event. Adding the `want` label is already the mark, so it can start the routine as soon as I press the heart

Conversations about an article stay in claude.ai, in my Articles project. This design covers the summary only.

## Flow

```
Reader ─(heart)─▶ want label ─(GitHub issues.labeled)─▶ deep-dive routine ─▶ "## Deep dive" in the issue body
   ▲                                                                                │
   └──────────────────────────── reader reads the body ◀────────────────────────────┘
```

1. Pressing the heart adds `want`, as before
2. GitHub sends an `issues.labeled` event. The routine's GitHub trigger fires only when the issue's labels include `want`
3. The routine follows [routine/deep-dive.md](../routine/deep-dive.md): it finds every open `want` issue whose body has no `## Deep dive` section, reads each article, and appends the section
4. The reader shows the section on the card, and "Writing the deep dive…" until it exists

The routine does not rely on which issue fired it: each run handles every `want` issue still missing a deep dive. A missed or failed run is caught up by the next one, and two runs started close together find the same work, so a run checks the body again just before writing.

The trigger also fires when another label is added to an issue that already has `want`. Such a run finds nothing to do and ends.

## Format

Appended to the end of the issue body, after `## Summary`:

```markdown
## Deep dive

### Key points

- ...

### Background

...

### How it relates to the themes

...

### Questions to think about

- ...
```

- Written in Japanese, like the summaries
- Only `###` headings, `-` bullets and paragraphs, so the reader can show it without rendering Markdown as HTML
- The body is the only place: the Worker already reads it, so no extra GitHub API calls are needed

## Reader

- `GET /api/views/*` returns `deepDive` with each article card: the section's text, or null
- On the heart tab, a card shows a "Deep dive" toggle when the section exists, and "Writing the deep dive…" when it does not
- The text is untrusted, so the page builds headings, lists and paragraphs from it as text, never as HTML
- The summary is now read up to the next `##` heading, so it no longer takes in the deep dive

## Routine

| | Daily routine | Deep-dive routine |
|---|---|---|
| Starts | 23:00 UTC every day | GitHub `issues.labeled` on this repository, with `want` in the labels |
| Instruction | `Follow routine/prompt.md in this repository.` | `Follow routine/deep-dive.md in this repository.` |
| Environment, model, tools | | The same as the daily routine |

It changes only the bodies of `article` issues with `want`, and never labels, closes or creates issues, so it cannot fire itself again: editing a body sends `issues.edited`, not `issues.labeled`.

## Not decided yet

- How long a run takes from the heart to the deep dive. To be measured on the first runs
- Whether runs per day are capped on my plan. Each heart is one run
- Saving notes from conversations in the Articles project back to the issue. A distill connector (an MCP server on the Worker) could do it later
