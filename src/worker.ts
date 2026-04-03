import {
  definePlugin,
  runWorker,
} from "@paperclipai/plugin-sdk";
import type {
  PluginContext,
  PluginEvent,
  ToolResult,
  ToolRunContext,
} from "@paperclipai/plugin-sdk";
import { PLUGIN_ID } from "./manifest.js";
import { SurrealClient } from "./surreal-client.js";

const esc = SurrealClient.esc;

let db: SurrealClient | null = null;

async function getDb(ctx: PluginContext): Promise<SurrealClient> {
  if (db) return db;

  const config = (await ctx.config.get()) as Record<string, string>;
  const password = config.surrealdbPasswordRef
    ? await ctx.secrets.resolve(config.surrealdbPasswordRef)
    : "Surr3alR00tP@ss2026!";

  db = new SurrealClient(
    {
      url: config.surrealdbUrl || "http://surrealdb.eda.svc.cluster.local:8000",
      namespace: config.surrealdbNamespace || "eda",
      database: config.surrealdbDatabase || "knowledge",
      user: config.surrealdbUser || "root",
      password,
    },
    (url, init) => ctx.http.fetch(url as string, init as RequestInit)
  );
  return db;
}

function cleanId(uuid: string): string {
  return (uuid || "").replace(/-/g, "_");
}

// ---------------------------------------------------------------------------
// Event handlers — real-time sync to SurrealDB
// ---------------------------------------------------------------------------

async function onIssueCreated(ctx: PluginContext, event: PluginEvent) {
  const surreal = await getDb(ctx);
  const p = event.payload as Record<string, unknown>;
  const id = p.id as string || event.entityId || "";

  await surreal.execute(
    `UPSERT paperclip_issue:${cleanId(id)} SET ` +
    `paperclip_id = '${esc(id)}', ` +
    `company_id = '${esc(event.companyId)}', ` +
    `title = '${esc(p.title)}', ` +
    `description = '${esc(String(p.description || "").slice(0, 500))}', ` +
    `status = '${esc(p.status)}', ` +
    `priority = '${esc(p.priority)}', ` +
    `assignee_agent_id = '${esc(p.assigneeAgentId)}', ` +
    `goal_id = '${esc(p.goalId)}', ` +
    `project_id = '${esc(p.projectId)}', ` +
    `updated_at = time::now();`
  );
  ctx.logger.info("Synced issue to SurrealDB", { issueId: id });
}

async function onIssueUpdated(ctx: PluginContext, event: PluginEvent) {
  // Same logic as created — UPSERT handles both
  await onIssueCreated(ctx, event);
}

async function onGoalCreated(ctx: PluginContext, event: PluginEvent) {
  const surreal = await getDb(ctx);
  const p = event.payload as Record<string, unknown>;
  const id = p.id as string || event.entityId || "";

  await surreal.execute(
    `UPSERT goal:${cleanId(id)} SET ` +
    `paperclip_id = '${esc(id)}', ` +
    `company_id = '${esc(event.companyId)}', ` +
    `title = '${esc(p.title)}', ` +
    `description = '${esc(String(p.description || "").slice(0, 500))}', ` +
    `level = '${esc(p.level)}', ` +
    `status = '${esc(p.status)}', ` +
    `parent_id = '${esc(p.parentId)}', ` +
    `owner_agent_id = '${esc(p.ownerAgentId)}', ` +
    `updated_at = time::now();`
  );
  ctx.logger.info("Synced goal to SurrealDB", { goalId: id });
}

async function onGoalUpdated(ctx: PluginContext, event: PluginEvent) {
  await onGoalCreated(ctx, event);
}

async function onAgentHeartbeat(ctx: PluginContext, event: PluginEvent) {
  const surreal = await getDb(ctx);
  const p = event.payload as Record<string, unknown>;
  const runId = p.runId as string || event.entityId || "";
  const agentId = p.agentId as string || event.actorId || "";

  await surreal.execute(
    `UPSERT agent_activity:${cleanId(runId)} SET ` +
    `agent_id = '${esc(agentId)}', ` +
    `agent_name = '${esc(p.agentName)}', ` +
    `company_id = '${esc(event.companyId)}', ` +
    `activity_type = 'heartbeat', ` +
    `run_id = '${esc(runId)}', ` +
    `tokens_used = ${parseInt(String(p.totalTokens || "0"), 10)}, ` +
    `cost_cents = ${parseInt(String(p.costCents || "0"), 10)}, ` +
    `summary = '${esc(p.status)}';`
  );
  ctx.logger.debug("Synced heartbeat run to SurrealDB", { runId });
}

async function onRunCompleted(ctx: PluginContext, event: PluginEvent) {
  const surreal = await getDb(ctx);
  const p = event.payload as Record<string, unknown>;
  const runId = p.runId as string || p.id as string || event.entityId || "";
  const agentId = p.agentId as string || event.actorId || "";

  await surreal.execute(
    `UPSERT agent_activity:${cleanId(runId)} SET ` +
    `agent_id = '${esc(agentId)}', ` +
    `agent_name = '${esc(p.agentName)}', ` +
    `company_id = '${esc(event.companyId)}', ` +
    `activity_type = '${esc(event.eventType)}', ` +
    `run_id = '${esc(runId)}', ` +
    `issue_id = '${esc(p.issueId)}', ` +
    `tokens_used = ${parseInt(String(p.totalTokens || "0"), 10)}, ` +
    `cost_cents = ${parseInt(String(p.costCents || "0"), 10)}, ` +
    `summary = '${esc(p.status)}';`
  );

  // Also snapshot costs
  if (p.costCents && parseInt(String(p.costCents), 10) > 0) {
    await surreal.execute(
      `CREATE budget_snapshot SET ` +
      `company_id = '${esc(event.companyId)}', ` +
      `agent_id = '${esc(agentId)}', ` +
      `agent_name = '${esc(p.agentName)}', ` +
      `period = 'run', ` +
      `spent_cents = ${parseInt(String(p.costCents), 10)}, ` +
      `model = '${esc(p.model)}', ` +
      `snapshot_at = time::now();`
    );
  }

  ctx.logger.info("Synced run completion to SurrealDB", { runId, agentId });
}

// ---------------------------------------------------------------------------
// Tool handlers — expose SurrealDB to Paperclip agents
// ---------------------------------------------------------------------------

async function handleQuery(
  params: unknown,
  runCtx: ToolRunContext,
  ctx: PluginContext
): Promise<ToolResult> {
  const surreal = await getDb(ctx);
  const p = params as Record<string, string>;
  const query = p.query || "";

  // Safety: only allow SELECT queries
  const trimmed = query.trim().toUpperCase();
  if (!trimmed.startsWith("SELECT") && !trimmed.startsWith("INFO")) {
    return { error: "Only SELECT and INFO queries are allowed" };
  }

  try {
    const results = await surreal.query(query);
    return { content: JSON.stringify(results, null, 2) };
  } catch (e) {
    return { error: `Query failed: ${e}` };
  }
}

async function handleSkills(
  params: unknown,
  _runCtx: ToolRunContext,
  ctx: PluginContext
): Promise<ToolResult> {
  const surreal = await getDb(ctx);
  const p = params as Record<string, string>;

  let where: string[] = [];
  if (p.category) where.push(`category = '${esc(p.category)}'`);
  if (p.source) where.push(`source = '${esc(p.source)}'`);
  if (p.available_to) where.push(`'${esc(p.available_to)}' IN available_to`);

  const whereClause = where.length > 0 ? ` WHERE ${where.join(" AND ")}` : "";
  const results = await surreal.query(
    `SELECT name, description, source, category, available_to, status FROM skill${whereClause} ORDER BY name;`
  );

  return { content: JSON.stringify(results, null, 2) };
}

async function handleKnowledge(
  params: unknown,
  _runCtx: ToolRunContext,
  ctx: PluginContext
): Promise<ToolResult> {
  const surreal = await getDb(ctx);
  const p = params as Record<string, string>;
  const entityType = p.entity_type || "project";
  const query = p.query || "";

  const allowed = [
    "project", "person", "decision", "service", "document",
    "task", "skill", "goal", "paperclip_issue", "agent_activity",
  ];
  if (!allowed.includes(entityType)) {
    return { error: `Unknown entity type: ${entityType}. Allowed: ${allowed.join(", ")}` };
  }

  let sql: string;
  if (query) {
    sql = `SELECT * FROM ${entityType} WHERE string::lowercase(title ?? name ?? '') CONTAINS string::lowercase('${esc(query)}') LIMIT 20;`;
  } else {
    sql = `SELECT * FROM ${entityType} LIMIT 20;`;
  }

  try {
    const results = await surreal.query(sql);
    return { content: JSON.stringify(results, null, 2) };
  } catch (e) {
    return { error: `Knowledge query failed: ${e}` };
  }
}

// ---------------------------------------------------------------------------
// Plugin definition
// ---------------------------------------------------------------------------

const plugin = definePlugin({
  async setup(ctx) {
    ctx.logger.info(`${PLUGIN_ID} setup starting`);

    // Subscribe to events
    ctx.events.on("issue.created", async (event) => {
      try { await onIssueCreated(ctx, event); } catch (e) {
        ctx.logger.error("Failed to sync issue.created", { error: String(e) });
      }
    });

    ctx.events.on("issue.updated", async (event) => {
      try { await onIssueUpdated(ctx, event); } catch (e) {
        ctx.logger.error("Failed to sync issue.updated", { error: String(e) });
      }
    });

    // issue.updated covers status changes too

    ctx.events.on("goal.created", async (event) => {
      try { await onGoalCreated(ctx, event); } catch (e) {
        ctx.logger.error("Failed to sync goal.created", { error: String(e) });
      }
    });

    ctx.events.on("goal.updated", async (event) => {
      try { await onGoalUpdated(ctx, event); } catch (e) {
        ctx.logger.error("Failed to sync goal.updated", { error: String(e) });
      }
    });

    ctx.events.on("agent.run.finished", async (event) => {
      try { await onRunCompleted(ctx, event); } catch (e) {
        ctx.logger.error("Failed to sync agent.run.finished", { error: String(e) });
      }
    });

    ctx.events.on("agent.run.failed", async (event) => {
      try { await onRunCompleted(ctx, event); } catch (e) {
        ctx.logger.error("Failed to sync agent.run.failed", { error: String(e) });
      }
    });

    ctx.events.on("agent.status_changed", async (event) => {
      try { await onAgentHeartbeat(ctx, event); } catch (e) {
        ctx.logger.error("Failed to sync agent.status_changed", { error: String(e) });
      }
    });

    ctx.events.on("cost_event.created", async (event) => {
      try {
        const surreal = await getDb(ctx);
        const p = event.payload as Record<string, unknown>;
        await surreal.execute(
          `CREATE budget_snapshot SET ` +
          `company_id = '${esc(event.companyId)}', ` +
          `agent_id = '${esc(event.actorId)}', ` +
          `agent_name = '${esc(p.agentName)}', ` +
          `period = 'event', ` +
          `spent_cents = ${parseInt(String(p.costCents || "0"), 10)}, ` +
          `model = '${esc(p.model)}', ` +
          `snapshot_at = time::now();`
        );
      } catch (e) {
        ctx.logger.error("Failed to sync cost_event", { error: String(e) });
      }
    });

    // Register tools
    ctx.tools.register(
      "surrealdb_query",
      {
        displayName: "Query SurrealDB",
        description: "Run a read-only SurrealQL query against the knowledge graph.",
        parametersSchema: {
          type: "object" as const,
          properties: {
            query: { type: "string" as const, description: "SurrealQL SELECT query" },
          },
          required: ["query"],
        },
      },
      (params, runCtx) => handleQuery(params, runCtx, ctx)
    );

    ctx.tools.register(
      "surrealdb_skills",
      {
        displayName: "List Available Skills",
        description: "Query the centralized skill registry.",
        parametersSchema: {
          type: "object" as const,
          properties: {
            category: { type: "string" as const },
            source: { type: "string" as const },
            available_to: { type: "string" as const },
          },
        },
      },
      (params, runCtx) => handleSkills(params, runCtx, ctx)
    );

    ctx.tools.register(
      "surrealdb_knowledge",
      {
        displayName: "Search Knowledge Graph",
        description: "Search the knowledge graph — projects, people, decisions, services, documents.",
        parametersSchema: {
          type: "object" as const,
          properties: {
            entity_type: { type: "string" as const },
            query: { type: "string" as const },
          },
          required: ["entity_type"],
        },
      },
      (params, runCtx) => handleKnowledge(params, runCtx, ctx)
    );

    ctx.logger.info(`${PLUGIN_ID} setup complete — listening for events, 3 tools registered`);
  },

  async onHealth() {
    return {
      status: db ? "ok" : "degraded",
      message: "SurrealDB Knowledge Bridge",
    };
  },
});

export default plugin;
runWorker(plugin, import.meta.url);
