# Task Projection

One view of what a team's people and LLM agents are working on, across Linear and GitHub Issues, with
the state of their pull requests. Changes made here are written back to where the item lives.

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
- Repository permissions, read and write: Issues, Pull requests. Read-only also works, but then nothing
  can be changed from here.
- Repository permissions, read-only and optional: Checks, Commit statuses. They show whether the checks
  of a pull request pass.
- Organization permissions, read and write: Projects. This lets it use the status on your project
  boards, and move items there.

Then install it on the repositories to show. Personal
[fine-grained tokens](https://github.com/settings/personal-access-tokens/new) need the same permissions.

An app that was registered for reading only needs these permissions added, and GitHub then asks the
owner of each installation to approve them.

### Linear and Git

Linear follows pull requests by itself once its [Git integration](https://linear.app/docs/github) is
connected in the workspace settings. That is also where its teams are tied to repositories. This app
shows what Linear knows. Without the integration, a linked pull request is just a link, but its state
still shows when it is on GitHub and that account is connected here too.

## Changing things

Open an item to:

- write a message. `@` mentions reach people and agents. An item synced between Linear and GitHub shows
  one conversation for each, because only messages in Linear's synced thread appear on both sides;
- set its status, from the workflow its team really has;
- assign people, or take it with **Assign to me**;
- link a pull request, or copy what makes a new one link itself.

**New item** creates one in a Linear team or a GitHub repository. The view **Up for grabs** lists what
nobody has taken yet.

Each change is made at the provider under the name of whoever is logged in, with their permissions, and
shows here once the provider confirms it. Logins from before this was possible can only read: log in
again under **Accounts**. In demo mode, changes last until the page is reloaded.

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
| Comments | Loaded when an item is opened | The latest 50. Mentions are sent as profile links | The latest 50 |
| Setting the status | Only what the login may set | The team's workflow | Issue status, else a column of the board, else open or closed |
| Assigning | People | One | Several, and bots |
| Pull requests | State and link | Attachments, with the state from its Git integration. A new link may be on GitHub, GitLab or Bitbucket | Those that close the issue. Merging one closes it |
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

- The dashboard is a static page. The server only handles login and forwards a fixed list of queries and
  changes (`operations.ts` of each provider), passing responses through unparsed. A script in the page
  can do nothing that is not on that list, and nothing on it deletes.
- A change answers with the item as it is now, which replaces the one on screen and in the cache. A sync
  that was already running cannot undo that.
- The browser loads all open issues plus 90 days of finished ones, caches them, and then asks only for
  changes once a minute while the tab is visible. Filtering never touches the network.
- The providers sync independently: one that fails or needs a new login does not stop the others.
- Credentials exist only in encrypted, HTTP-only cookies. The browser's scripts never see them.
- Disconnecting deletes the cached data from the device.

### Add a provider

1. Add it to `ACCOUNT_PROVIDERS` and `PROVIDERS` in `src/lib/model.ts`. The compiler then points at
   the places that need an entry.
2. Server: a `ServerProvider` (`src/lib/server/provider.ts`) with its token rules and queries.
3. Browser: a `TaskSource` (`src/lib/sources/types.ts`) that maps its data onto the model
   and makes the changes.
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
