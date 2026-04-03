# SurrealDB Knowledge Bridge — Paperclip Plugin

A native [Paperclip](https://github.com/paperclipai/paperclip) plugin that streams agent events into a [SurrealDB](https://surrealdb.com) knowledge graph in real-time, and exposes SurrealDB query tools back to Paperclip agents.

## What it does

**Event-driven sync (SurrealDB ← Paperclip):**

| Paperclip Event | SurrealDB Table |
|---|---|
| `issue.created` / `issue.updated` | `paperclip_issue` |
| `goal.created` / `goal.updated` | `goal` |
| `agent.run.finished` / `agent.run.failed` | `agent_activity` |
| `agent.status_changed` | `agent_activity` |
| `cost_event.created` | `budget_snapshot` |

**Agent tools (SurrealDB → Paperclip agents):**

| Tool | Description |
|---|---|
| `surrealdb_query` | Run read-only SurrealQL SELECT queries |
| `surrealdb_skills` | Search the centralized skill registry |
| `surrealdb_knowledge` | Entity search across the knowledge graph |

## Prerequisites

- Paperclip instance (v0.1.0+)
- SurrealDB instance accessible from the Paperclip container
- Node.js 22+

## Build

```bash
# Install dev deps (first time only)
npm install

# Build the bundled plugin
./build.sh
```

The build uses esbuild to bundle everything (including the Paperclip SDK) into a single self-contained `dist/worker.js`. This is required because Paperclip spawns plugin workers as separate Node.js processes via `fork()`.

**Note:** The build script expects the Paperclip source repo at `../paperclip/` for SDK types. If your layout differs, adjust the paths in `build.sh` and `tsconfig.json`.

## Deploy

```bash
# Deploy to a Paperclip instance running in K8s
./deploy.sh
```

Or manually:

1. Copy the plugin directory into the Paperclip container
2. `POST /api/plugins/install` with `{"packageName": "/path/to/plugin", "isLocalPath": true}`

## Configuration

The plugin accepts instance config via the Paperclip UI or API:

| Field | Default | Description |
|---|---|---|
| `surrealdbUrl` | `http://surrealdb.eda.svc.cluster.local:8000` | SurrealDB HTTP endpoint |
| `surrealdbNamespace` | `eda` | SurrealDB namespace |
| `surrealdbDatabase` | `knowledge` | SurrealDB database |
| `surrealdbUser` | `root` | SurrealDB username |
| `surrealdbPasswordRef` | — | Secret reference for password |

## SurrealDB Schema

The plugin expects these tables in SurrealDB. See [`paperclip-schema.surql`](https://github.com/developerinlondon/brain/blob/master/k8s/eda/surrealdb/paperclip-schema.surql) for the full schema.

- `paperclip_issue` — synced issues/tasks
- `goal` — synced goals (mission → operational)
- `agent_activity` — heartbeats, runs, cost per activity
- `budget_snapshot` — cost tracking per agent
- `skill` — centralized skill registry (40+ skills)

## Architecture

```
Paperclip Events ──→ Plugin Worker ──→ SurrealDB (knowledge graph)
                         │
Paperclip Agents ←── Tool Registry ←── SurrealDB queries
```

The plugin runs as a worker process inside Paperclip, subscribing to domain events via `ctx.events.on()` and writing to SurrealDB via HTTP. It also registers 3 tools via `ctx.tools.register()` that agents can invoke during their runs.

## License

MIT
