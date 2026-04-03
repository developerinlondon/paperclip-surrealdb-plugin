import type { PaperclipPluginManifestV1 } from "@paperclipai/plugin-sdk";

export const PLUGIN_ID = "eda.surrealdb-bridge";
export const PLUGIN_VERSION = "0.1.0";

const manifest: PaperclipPluginManifestV1 = {
  id: PLUGIN_ID,
  apiVersion: 1,
  version: PLUGIN_VERSION,
  displayName: "SurrealDB Knowledge Bridge",
  description:
    "Streams Paperclip events (issues, goals, agent activity, costs) into SurrealDB knowledge graph in real-time. Exposes SurrealDB query tools to Paperclip agents.",
  author: "Eda",
  categories: ["connector", "automation"],
  capabilities: [
    // Read capabilities
    "companies.read",
    "projects.read",
    "issues.read",
    "agents.read",
    "goals.read",
    // Event subscription
    "events.subscribe",
    // Outbound HTTP (to talk to SurrealDB)
    "http.outbound",
    // Plugin state for sync cursors
    "plugin.state.read",
    "plugin.state.write",
    // Activity logging
    "activity.log.write",
    // Agent tools (expose SurrealDB queries to agents)
    "agent.tools.register",
    // Secrets (SurrealDB credentials)
    "secrets.read-ref",
  ],
  entrypoints: {
    worker: "./dist/worker.js",
  },
  instanceConfigSchema: {
    type: "object",
    properties: {
      surrealdbUrl: {
        type: "string",
        title: "SurrealDB URL",
        description: "HTTP endpoint for SurrealDB (e.g. http://surrealdb.eda.svc:8000)",
        default: "http://surrealdb.eda.svc.cluster.local:8000",
      },
      surrealdbNamespace: {
        type: "string",
        title: "Namespace",
        default: "eda",
      },
      surrealdbDatabase: {
        type: "string",
        title: "Database",
        default: "knowledge",
      },
      surrealdbUser: {
        type: "string",
        title: "Username",
        default: "root",
      },
      surrealdbPasswordRef: {
        type: "string",
        title: "Password (secret reference)",
        description: "Secret reference for SurrealDB password",
      },
    },
    required: ["surrealdbUrl"],
  },
  tools: [
    {
      name: "surrealdb_query",
      displayName: "Query SurrealDB",
      description:
        "Run a read-only SurrealQL query against the knowledge graph. Returns structured data from projects, people, decisions, documents, skills, and more.",
      parametersSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "SurrealQL SELECT query",
          },
        },
        required: ["query"],
      },
    },
    {
      name: "surrealdb_skills",
      displayName: "List Available Skills",
      description:
        "Query the centralized skill registry. Filter by source, category, or availability.",
      parametersSchema: {
        type: "object",
        properties: {
          category: { type: "string", description: "Filter by category" },
          source: { type: "string", description: "Filter by source" },
          available_to: { type: "string", description: "Filter by system availability (openclaw, paperclip, voice)" },
        },
      },
    },
    {
      name: "surrealdb_knowledge",
      displayName: "Search Knowledge Graph",
      description:
        "Search across the knowledge graph — projects, people, decisions, services, documents, and their relationships.",
      parametersSchema: {
        type: "object",
        properties: {
          entity_type: {
            type: "string",
            description: "Entity type: project, person, decision, service, document, task, skill",
          },
          query: { type: "string", description: "Search term" },
        },
        required: ["entity_type"],
      },
    },
  ],
};

export default manifest;
