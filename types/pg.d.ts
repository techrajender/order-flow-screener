declare module "pg" {
  export interface QueryResult<T = unknown> {
    rows: T[];
  }

  export class Pool {
    constructor(config?: { connectionString?: string });
    query<T = unknown>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
    connect(): Promise<PoolClient>;
    end(): Promise<void>;
  }

  export class PoolClient {
    query<T = unknown>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
    release(): void;
  }

  const pg: { Pool: typeof Pool };
  export default pg;
}
