# Task Projection

One view of what a team's people and LLM agents are working on. It reads tasks from Linear today; the
data model is provider-neutral so that GitHub Issues and others can be added.

Built with SvelteKit 3 and [SVAR](https://svar.dev/svelte/) components. Runs on Vercel or Cloudflare
Workers, without a database.

## Run it

```bash
pnpm install
pnpm dev
```

`/demo` works right away with made-up data. To connect Linear, copy `.env.example` to `.env` and set:

| Variable | Needed for |
| --- | --- |
| `SESSION_SECRET` | Any real login. Generate with `openssl rand -base64 32`. |
| `LINEAR_CLIENT_ID` | "Continue with Linear". Create an [OAuth app](https://linear.app/settings/api/applications/new) with the callback URL `<origin>/auth/linear/callback`. |
| `LINEAR_CLIENT_SECRET` | Optional, because the login uses PKCE. |

With only `SESSION_SECRET`, people can still connect with a personal Linear API key.

## Views

- **Overview**: key numbers, finished work with and without agents, and what needs attention: agents
  that wait for input, failed or stalled, overdue items, and work nobody touched for five days.
- **List** and **Board**: every matching item. Select one for its history and agent sessions.
- **Team**: workload, throughput and time per person and per agent.

Filters live in the URL, so any view can be shared as a link. Each person can also save views, which
are stored in their browser.

### What the time numbers mean

Linear has no time tracking. Times are derived from its status history and agent sessions:

- **Time in progress** is elapsed time in an "In progress" status, including nights and weekends. It
  is not hours worked. All of it goes to the current delegate or assignee, even after a reassignment.
- **Session time** runs from the start to the end of an agent session. For a session that is waiting
  for input, it stops at the last activity.
- **In review** is recognized by name ("review", "QA", "verify"), as Linear has no such category.

## How it works

```
browser                                      server (stateless)         Linear
Workspace ── LinearSource ── /api/linear/* ── adds token, streams ───── GraphQL
   │  └── IndexedDB cache
   └── filters, metrics, views (all in memory)
```

- The dashboard is a static page. The server only handles login and forwards six fixed, read-only
  queries (`src/lib/server/linear/operations.ts`), passing responses through unparsed.
- The browser loads all open issues plus 90 days of finished ones, caches them, and then asks only for
  changes once a minute while the tab is visible. Filtering never touches the network.
- Credentials exist only in an encrypted, HTTP-only cookie. The browser's scripts never see them.
- Disconnecting deletes the cached data from the device.

### Add a provider

1. Map its data onto `src/lib/model.ts` in a class that implements `TaskSource`
   (`src/lib/sources/types.ts`). `sources/linear` is the example.
2. Add its login and a read-only route next to the ones for Linear.
3. List it in `openSource` and in `/api/connections`.

Views, filters and metrics need no changes.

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
pnpm check         # types
pnpm test          # unit tests
pnpm check:linear  # our queries against Linear's live schema
```
