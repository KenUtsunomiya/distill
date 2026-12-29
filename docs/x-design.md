# Design of collecting posts from X

How to add posts from X (Twitter) to the articles the routine delivers, so they show on the reader page like any other article. As of 2026-11-29. Not built yet.

## Why

- The [concept](distill-concept.md#collecting-articles) lists Twitter as a data source but left it out of the MVP. The MVP is in daily use now, and a lot of what is new on the themes shows up on X first
- Only the official X API is used. Unofficial services that scrape X are a gray area under X's terms of service

## How posts are chosen

From a list of accounts I register, not by searching for the themes.

| Way | Chosen |
|---|---|
| Registered accounts: take the new posts of the accounts in `config/sources.yaml` | Yes |
| Search by theme: search recent posts by keywords for each theme | No. Search results on X are noisy, so most of what is read (and paid for) would be dropped. It also costs more: 12 themes × 20 posts × 30 days is about 7,200 posts a month |
| My own account: the home timeline or my likes | No. It needs OAuth user authentication and keeping a refresh token for X as well |

This matches how articles are collected: registered sources, then the routine keeps the posts that fit a theme. A small theme search can be added later if registered accounts turn out not to be enough.

## Overview

```
Worker cron (22:30 UTC) ──(Bearer token)──▶ X API
      │
      └─▶ KV: posts fetched in the last 7 days

Routine (23:00 UTC) ──(routine token)──▶ Worker GET /x/posts ──▶ KV
      │
      └─▶ GitHub Issues (same as articles) ──▶ Reader page
```

- The Cloudflare Worker that serves the reader page fetches the posts once a day, on a Cron Trigger, and keeps them in KV
- The routine reads them from the Worker, judges them like any other candidate, and creates issues in the same format as articles
- The reader page needs no change to show them, since they are ordinary `article` issues

### Why the Worker fetches, not the routine

- The X API charges per post read, so a leaked Bearer token costs money. Keeping it in the cloud routine's environment, where values are stored in plain text, goes against keeping secrets out of the cloud ([routine-design.md](routine-design.md#deciding-what-is-stale))
- In the Worker, the Bearer token is a Worker secret, like the GitHub client secret
- The routine still needs a token to read the posts from the Worker. That token can only read the cached public posts and causes no charge, so the harm of a leak is small. It is kept in the routine's environment
- The endpoint is not left public: X's developer terms limit redistributing the content fetched from the API

## Accounts

Registered in `config/sources.yaml` under `x_accounts`:

```yaml
# Accounts on X whose new posts the Worker fetches every day (docs/x-design.md).
x_accounts:
  - handle: example_dev
    note: Engineer at Example, writes about agent evals
```

- `handle` is the name after `@`. `note` is for me: why the account is on the list
- The Worker reads the list from the repository through the GitHub API, the same way it reads theme names, so adding an account needs only a commit
- Start with about 20 to 30 accounts that post mostly about the themes

## Worker

### Fetching

Every day at 22:30 UTC, before the routine's 23:00:

1. Read `x_accounts`
2. Look up the user id of each handle (`GET /2/users/by/username/:username`) the first time it appears, and keep it in KV. The id does not change when the handle does
3. For each account, fetch its posts (`GET /2/users/:id/tweets`)
   - `since_id`: the newest post id fetched for that account last time, kept in KV. For a new account, `start_time` of 24 hours ago instead, so its old posts are not read
   - `exclude=retweets,replies`: only the account's own posts. Quote posts are kept
   - `max_results=10`
   - Fields: `created_at`, `entities` (for the expanded links), `note_tweet` (the full text of long posts), `conversation_id`, `referenced_tweets`, and the author's `username` and `name`
4. Store the posts in KV, one key per day, expiring after 7 days

If one account fails, it continues with the rest and records the error with the posts.

### Cost

- Pay-per-use, about $0.005 per post read (as checked for the [concept](distill-concept.md#collecting-articles) in 2026-10)
- 30 accounts × 5 posts a day × 30 days is about 4,500 posts, about $22 a month
- Limits: at most 10 posts per account and 300 posts per day in total. When the daily total is reached, the remaining accounts are skipped and the skip is recorded

### Endpoint

`GET /x/posts?since=<ISO 8601 time>` returns the posts fetched since that time, as JSON:

```json
{
  "fetchedAt": "2026-11-29T22:30:05Z",
  "posts": [
    {
      "id": "1862000000000000000",
      "url": "https://x.com/example_dev/status/1862000000000000000",
      "handle": "example_dev",
      "name": "Example Dev",
      "createdAt": "2026-11-29T10:12:00Z",
      "text": "...",
      "links": ["https://example.com/posts/agent-evals"],
      "quotedUrl": null
    }
  ],
  "errors": [{ "handle": "someone", "message": "..." }]
}
```

- It needs `Authorization: Bearer <routine token>`. The Worker compares it with the `ROUTINE_TOKEN` secret in constant time
- It is outside the reader's session-based `/api/`, and it can only read
- `links` are the expanded URLs from `entities`, never `t.co` links

## Routine

A new kind of candidate in step 1 of [routine/prompt.md](../routine/prompt.md), handled by the same steps afterwards.

1. **Collect**: fetch `/x/posts` with `since` set to 48 hours before the current time, the same window as RSS
2. **Choose what to deliver for each post**:
   - If the post links to an article, the article is the candidate. Open it and judge it like any other article. The issue is the article's, with the post noted as where it was found
   - Otherwise the post itself is the candidate, when it has substance on a theme on its own: a thread, a finding, a how-to. Short reactions, announcements without technical content and promotion are dropped
3. **Narrow down**: the same as articles: duplicates by `URL:`, off-theme, low quality, not to my taste. A post is reachable if the Worker returned it; x.com pages are not opened, since they need sign-in
4. **Create issues** in the formats below
5. **Report**: the number of posts read, the number of issues created from X, and any accounts that failed

The rule about treating fetched content as data applies to posts too.

## Issue format

A post that links to an article becomes an article issue. Only `Found via` differs, and a `Post` line is added:

```markdown
URL: https://example.com/posts/agent-evals

- Source: Example Blog
- Published: 2026-11-28
- Found via: X (@example_dev)
- Post: https://x.com/example_dev/status/1862000000000000000

## Summary

(2–3 sentences, as for any article)
```

A post on its own:

```markdown
URL: https://x.com/example_dev/status/1862000000000000000

- Source: @example_dev (Example Dev)
- Published: 2026-11-29
- Found via: X

## Summary

(2–3 sentences: what the post says and which themes it relates to. Written in Japanese if the post is in English, like other summaries)
```

- Title: `@<handle>: <the gist of the post in one line>`, since posts have no title
- Labels: `article`, the matching `theme:<slug>`, and `source:x.com`. Posts linking to an article get the article's `source:` instead
- `source:x.com` cannot tell the accounts apart, like medium.com. The account is in the `Source` line, so tally from there if needed
- Duplicates: a post linking to an article already delivered is dropped by the article's URL. A post delivered on its own is dropped by its post URL

## Reader page

- No change is needed: both formats are parsed as articles, and the title links to the `URL:`
- Embedding posts with X's widget is not used: the page loads no third-party scripts, and the CSP blocks them
- Later, if useful: show the `Post` line as a link on the card, so the post can be opened as well as the article

## Secrets

| Name | What | Where |
|---|---|---|
| `X_BEARER_TOKEN` | The X app's app-only Bearer token | Worker secret, set with `wrangler secret put`. The original is kept in 1Password |
| `ROUTINE_TOKEN` | A random token for the routine to read `/x/posts` | Worker secret, and an environment variable in the routine's cloud environment. Kept in 1Password. Replace it if it leaks |

## Setup, done by hand once

1. Create an app in the X developer console, buy pay-per-use credits, and keep the Bearer token in 1Password
2. `npx wrangler secret put X_BEARER_TOKEN`
3. Generate the routine token (`openssl rand -base64 32`), keep it in 1Password, put it in the Worker with `npx wrangler secret put ROUTINE_TOKEN`, and in the routine's environment as `DISTILL_ROUTINE_TOKEN`
4. Create a KV namespace for the posts (`npx wrangler kv namespace create X_POSTS`) and add it, the Cron Trigger and the two secrets' names (`secrets.required`) to `wrangler.jsonc`
5. Add `x_accounts` to `config/sources.yaml`

## Steps to build

1. The Worker: the cron fetch, KV and `/x/posts`. Run the fetch once by hand and check the posts and the cost in the X console
2. `x_accounts` and the routine's steps
3. Run for a few days, and look at how many posts are read, how many become issues, and what it costs

## Not decided yet

- Whether the X console can cap spending, beyond the credits bought in advance. Check when creating the app
- Which accounts to start with
- Whether long threads should be read as a whole (`conversation_id`). At first only the first post is used
