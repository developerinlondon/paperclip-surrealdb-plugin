/**
 * Lightweight SurrealDB HTTP client for the plugin worker.
 * Uses the plugin's ctx.http.fetch() for outbound requests.
 */

export interface SurrealConfig {
  url: string;
  namespace: string;
  database: string;
  user: string;
  password: string;
}

export class SurrealClient {
  private config: SurrealConfig;
  private fetchFn: typeof fetch;

  constructor(config: SurrealConfig, fetchFn: typeof fetch) {
    this.config = config;
    this.fetchFn = fetchFn;
  }

  async query(sql: string): Promise<unknown[]> {
    const resp = await this.fetchFn(`${this.config.url}/sql`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "text/plain",
        "surreal-ns": this.config.namespace,
        "surreal-db": this.config.database,
        Authorization:
          "Basic " + btoa(`${this.config.user}:${this.config.password}`),
      },
      body: sql,
    });

    if (!resp.ok) {
      throw new Error(`SurrealDB error ${resp.status}: ${await resp.text()}`);
    }

    const data = (await resp.json()) as Array<{
      status: string;
      result: unknown;
      time: string;
    }>;
    return data.map((r) => r.result);
  }

  async execute(sql: string): Promise<void> {
    await this.query(sql);
  }

  /**
   * Escape a string for SurrealQL single-quoted strings.
   */
  static esc(value: unknown): string {
    if (value === null || value === undefined) return "";
    return String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  }
}
