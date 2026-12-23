# Task Projection

One view of what a team's people and LLM agents are working on, across Linear and GitHub Issues.

Built with SvelteKit 3 and [SVAR](https://svar.dev/svelte/) components. Runs on Vercel or Cloudflare
Workers, without a database.

## Run it

```bash
pnpm install
pnpm dev
```

`/demo` works right away with made-up data. To connect a tool, copy `.env.example` to `.env` and set:

| Variable | Needed for |
| --- | --- |
| `SESSION_SECRET` | Any real login. Generate with `openssl rand -base64 32`. |
| `BOT_ACCOUNTS` | Optional. User names of accounts that are bots, separated by commas. |
| `LINEAR_CLIENT_ID` | "Continue with Linear". Create an [OAuth app](https://linear.app/settings/api/applications/new) with the callback URL `<origin>/auth/linear/callback`. |
| `LINEAR_CLIENT_SECRET` | Optional, because the login uses PKCE. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | "Continue with GitHub". See below. |

With only `SESSION_SECRET`, people can still connect with a personal Linear API key or GitHub token.

### GitHub App

Register a [GitHub App](https://github.com/settings/apps/new), not an OAuth app, whose `repo` scope would
include write access:

- Callback URL `<origin>/auth/github/callback`; no webhook.
- Repository permissions, read-only: Issues, Pull requests.
- Organization permissions, read-only: Projects. This lets it use the status on your project boards.

Then install it on the repositories to show. Personal
[fine-grained tokens](https://github.com/settings/personal-access-tokens/new) need the same permissions.

## Views

- **Timeline**: the high level, as a Gantt chart. Open a project to see its milestones, a milestone to see
  its items, and an item to see its details. Colors show what is late or at risk.
- **Overview**: key numbers, finished work with and without agents, and what needs attention: agents
  that wait for input, failed or stalled, overdue items, and work nobody touched for five days.
- **List** and **Board**: every matching item. Select one for its conversation, history and agent
  sessions.
- **Team**: workload, throughput and time per person and per agent.

Filters live in the URL, so any view can be shared as a link. Each person can also save views, which
are stored in their browser.

With both tools connected, a source filter appears. People and issues that Linear itself links to GitHub
are merged: a synced issue shows once, as the Linear issue, with the agent work from both sides.

### Bots and people

Apps such as Copilot or Linear agents are known to be bots. If your team's bot uses an ordinary account,
mark it under "Accounts that are bots" on the Team tab. That applies to your browser. To mark it for
everyone, set `BOT_ACCOUNTS` to its user name on the server (on Cloudflare, in `cloudflare.config.ts`).

Marked accounts get a "Bot" tag everywhere. Work assigned to them counts as delegated, and pull requests
they open count as agent work. In an item's conversation, each message shows who it is from and who it
mentions, bot or person, and whose answer is still missing.

### Where the timeline gets its dates

A project uses its planned dates, or else spans the milestones and items in it. An item runs from when it
was started until it was finished, is due, or today. Without a start or a due date it is only counted.

### What the time numbers mean

Neither tool tracks time. Times are derived from status history and agent sessions:

- **Time in progress** is elapsed time in an "In progress" status, including nights and weekends. It
  is not hours worked. All of it goes to the current delegates or assignees, even after a reassignment.
- **Session time** runs from the start to the end of an agent session. For a session that is waiting
  for input, it stops at the last activity. GitHub does not report it.

## What is common and what is specific

| | Common | Linear | GitHub |
| --- | --- | --- | --- |
| Login | Cookie, OAuth with PKCE, personal key | Refresh tokens can be reused briefly | Refresh tokens work once, so one request at a time renews. A repository must be opened to the app |
| Scope | One list of teams | Workspace with teams | No workspace. Repositories play the part of teams |
| Status | Seven statuses | Workflow state types; "In review" by name | Issue status, else project board status by name, else pull requests and assignees |
| Status history | Spans per status | Complete | From board moves; without a board only assignments and pull requests |
| People | Several assignees, several agents | One of each | Several of each. Known only once they appear on an issue |
| Agent work | Runs with a status | Agent sessions, with times and "needs input" | Linked pull requests by a bot or from an agent's branch (`claude/`, `codex/`, `cursor/`, `devin/`) |
| Projects | Several per item, with dates and health | One | Project boards, with dates from their latest status update |
| Milestones | One per item | Belong to a project | Belong to a repository |
| Comments | Loaded when an item is opened | The latest 50 | The latest 50 |
| Priority, estimate | 0 to 4, a number | Built in | Issue field, board field or label, by name |
| Due date | End of that day | Built in | "Target date" field, else the milestone's |
| Changes | Every minute, all daily | One query | Per changed repository. Open issues again every 15 minutes, because board moves may not count as a change |

## How it works

```
browser                                          server (stateless)          provider
Workspace ─┬─ LinearSource ─┬─ /api/<provider>/* ── adds token, streams ──── GraphQL
   │       └─ GitHubSource ─┘
   │  └── IndexedDB cache, one per account
   └── unify, filters, metrics, views (all in memory)
```

- The dashboard is a static page. The server only handles login and forwards fixed, read-only queries
  (`operations.ts` of each provider), passing responses through unparsed.
- The browser loads all open issues plus 90 days of finished ones, caches them, and then asks only for
  changes once a minute while the tab is visible. Filtering never touches the network.
- The providers sync independently: one that fails or needs a new login does not stop the others.
- Credentials exist only in encrypted, HTTP-only cookies. The browser's scripts never see them.
- Disconnecting deletes the cached data from the device.

### Add a provider

1. Add it to `ACCOUNT_PROVIDERS` and `PROVIDERS` in `src/lib/model.ts`. The compiler then points at
   the places that need an entry.
2. Server: a `ServerProvider` (`src/lib/server/provider.ts`) with its token rules and queries.
3. Browser: a `TaskSource` (`src/lib/sources/types.ts`) that maps its data onto the model.
   `src/lib/sources/common.ts` has the shared parts, such as reading a status from its name.

Routes, cookies, sync, cache, views, filters and metrics need no changes.

## Deploy

**Vercel**: import the repository and set the variables above.

**Cloudflare**: list the variables you use in `cloudflare.config.ts`, then:

```bash
pnpm build:cloudflare
npx cf deploy
```

Set the secrets with `npx cf workers secrets update <name>` or in the dashboard. Cloudflare's Git
builds are detected automatically.

## Checks

```bash
pnpm check          # types
pnpm test           # unit tests
pnpm check:queries  # our queries against the providers' current schemas
```
