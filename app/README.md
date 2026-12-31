# distill reader

A page for reading the article issues the routine delivers and marking them with one button. It runs on Cloudflare Workers and signs in with a GitHub App, so it works from a phone too. Data stays in this repository's issues. The design is in [docs/reader-design.md](../docs/reader-design.md).

## Files

- `src/worker.js`: the Worker. Sign-in, sessions in KV, and the API the page calls
- `public/`: the page, its styles, the icon and the web app manifest. `figure.html`, `figure.js` and `figure.css` are the sandboxed frame that shows figures ([design](../docs/reader-design.md#figures))
- `eslint.config.js`: lint rules
- `wrangler.jsonc`: Worker settings, the source of truth for Cloudflare. The GitHub App's client id and the KV namespace id go here

## Cloudflare settings

`wrangler.jsonc` is the infrastructure as code for this Worker. Change settings there and push to main, not in the dashboard: the next deploy overwrites what the file defines. New KV namespaces and Cron Triggers go there too.

These cannot be written in the file, so they are recorded here. When one changes, update this table:

| What | Setting | How to recreate |
|---|---|---|
| workers.dev subdomain | `distill-reader` | Dashboard, Workers & Pages |
| KV namespace `SESSIONS` | Only its id is in the file. It holds sessions only, so losing it just means signing in again | Setup step 2 |
| `GITHUB_CLIENT_SECRET` | Only its name is in the file. The original is in 1Password | Setup step 4 |
| Workers Builds: repository and branch | `KenUtsunomiya/distill`, `main` | Setup step 5 |
| Workers Builds: root directory | `app` | Setup step 5 |
| Workers Builds: build command | None | Setup step 5 |
| Workers Builds: deploy command | `npx wrangler deploy` | Setup step 5 |
| Workers Builds: build watch paths | Include `app/*` only | Setup step 5 |
| Workers Builds: non-production branch builds | Off | Setup step 5 |

To check the file without deploying, run `npm run check`.

## Checks

Every pull request runs `npm run lint` (ESLint) and `npm run check` (a dry-run deploy) in GitHub Actions. The `check` job is required by the `protect-main` ruleset, because Cloudflare deploys main without waiting for Actions.

## One-time setup

1. Create a Cloudflare account, then sign in from this directory:

   ```bash
   npx wrangler login
   ```

2. Create the KV namespace for sessions, and put the printed id in `wrangler.jsonc` (`kv_namespaces[0].id`):

   ```bash
   npx wrangler kv namespace create SESSIONS
   ```

3. Create a GitHub App (Settings → Developer settings → GitHub Apps → New GitHub App):
   - Name: `distill reader`. Homepage URL: the repository
   - Callback URL: `https://distill-reader.<your subdomain>.workers.dev/auth/callback`, and `http://localhost:8787/auth/callback` for local development
   - Expire user authorization tokens: on
   - Webhook: off
   - Repository permissions: Issues, read and write. Nothing else
   - Where can this GitHub App be installed: only on this account

   Then install it on `KenUtsunomiya/distill` only, and generate a client secret. Keep the secret in 1Password.

4. Put the App's client id in `wrangler.jsonc` (`vars.GITHUB_CLIENT_ID`), and the secret in Cloudflare:

   ```bash
   npx wrangler secret put GITHUB_CLIENT_SECRET
   ```

5. Connect the repository in Cloudflare (Workers & Pages → the Worker → Settings → Builds) with the settings in the table above. A push to main that changes `app/` then deploys; other pushes build nothing. To deploy by hand instead, run `npm run deploy`.

All five steps were done on 2026-11-22. The page runs at https://distill-reader.distill-reader.workers.dev.

## Local development

```bash
npm install
printf 'GITHUB_CLIENT_SECRET=...\n' > .dev.vars
npm run dev
```

Then open http://localhost:8787. `.dev.vars` and the local KV data in `.wrangler/` are ignored by git.

## Tabs

| Tab | Shows | Buttons |
|---|---|---|
| New | Open `article` issues without `want`, by day of delivery | Trash can: add `not-interested` and close as not planned / heart: add `want` |
| Heart (読みたい) | Open issues with `want` | Check: close as completed / filled heart: remove `want` |
| Check (読んだ) | Issues with `want` closed as completed, the latest 50 | Filled check: reopen |

Every button can be undone from the message that appears at the bottom. An article dismissed with the trash can is in no tab; to bring it back later, remove `not-interested` and reopen the issue on GitHub.
