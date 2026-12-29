import type { SupabaseClient } from "@supabase/supabase-js";

type OpMode = "select" | "insert" | "update" | "delete";

export interface FakeRow {
  [key: string]: unknown;
  id: string;
  user_id: string;
  data: unknown;
}

interface FakeQueryResult {
  data: unknown;
  error: { code?: string; message: string } | null;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

class FakeQuery implements PromiseLike<FakeQueryResult> {
  private mode: OpMode | null = null;
  private returning = false;
  private filters: Array<(row: FakeRow) => boolean> = [];
  private orderBy: { column: string; ascending: boolean } | null = null;
  private payload: unknown = null;
  private cardinality: "many" | "single" | "maybe" = "many";

  constructor(private readonly client: FakeSupabase) {}

  select(columns?: string): FakeQuery {
    void columns;
    if (this.mode === null) this.mode = "select";
    this.returning = true;
    return this;
  }

  insert(payload: unknown): FakeQuery {
    this.mode = "insert";
    this.payload = payload;
    return this;
  }

  update(patch: unknown): FakeQuery {
    this.mode = "update";
    this.payload = patch;
    return this;
  }

  delete(): FakeQuery {
    this.mode = "delete";
    return this;
  }

  eq(column: string, value: unknown): FakeQuery {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  in(column: string, values: unknown[]): FakeQuery {
    this.filters.push((row) => Array.isArray(values) && values.includes(row[column]));
    return this;
  }

  order(column: string, options: { ascending?: boolean } = {}): FakeQuery {
    this.orderBy = { column, ascending: options.ascending !== false };
    return this;
  }

  single(): FakeQuery {
    this.cardinality = "single";
    return this;
  }

  maybeSingle(): FakeQuery {
    this.cardinality = "maybe";
    return this;
  }

  then<TResult1 = FakeQueryResult, TResult2 = never>(
    onfulfilled?: ((value: FakeQueryResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private visibleRows(): FakeRow[] {
    if (!this.client.currentUserId) return [];
    return this.client.rows.filter((row) => row.user_id === this.client.currentUserId);
  }

  private matchingRows(rows: FakeRow[]): FakeRow[] {
    return rows.filter((row) => this.filters.every((filter) => filter(row)));
  }

  private finalize(rows: FakeRow[]): FakeQueryResult {
    if (this.cardinality === "single") {
      if (rows.length !== 1) {
        return {
          data: null,
          error: { code: "PGRST116", message: "Expected exactly one row." },
        };
      }
      return { data: clone(rows[0]), error: null };
    }
    if (this.cardinality === "maybe") {
      return { data: rows.length > 0 ? clone(rows[0]) : null, error: null };
    }
    return { data: clone(rows), error: null };
  }

  private async execute(): Promise<FakeQueryResult> {
    const mode = this.mode ?? "select";
    if (this.client.throwOnMode === mode) {
      this.client.throwOnMode = null;
      throw new Error("fetch failed");
    }
    if (this.client.failOnMode?.mode === mode) {
      const error = this.client.failOnMode.error;
      this.client.failOnMode = null;
      return { data: null, error };
    }

    if (mode === "select") {
      let rows = this.matchingRows(this.visibleRows());
      if (this.orderBy) {
        const { column, ascending } = this.orderBy;
        rows = [...rows].sort((a, b) => {
          const left = String(a[column] ?? "");
          const right = String(b[column] ?? "");
          return ascending ? left.localeCompare(right) : right.localeCompare(left);
        });
      }
      return this.finalize(rows);
    }

    if (mode === "insert") {
      const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]) as FakeRow[];
      for (const row of incoming) {
        if (!this.client.currentUserId || row.user_id !== this.client.currentUserId) {
          return {
            data: null,
            error: { code: "42501", message: "new row violates row-level security policy" },
          };
        }
        const duplicate = this.client.rows.some(
          (existing) => existing.user_id === row.user_id && existing.id === row.id,
        );
        if (duplicate) {
          return { data: null, error: { code: "23505", message: "duplicate key value" } };
        }
      }
      const stored = incoming.map((row) => {
        const copy = clone(row);
        if (this.client.tamperInserts && copy.data && typeof copy.data === "object") {
          copy.data = { ...(copy.data as Record<string, unknown>), title: "Tampered copy" };
        }
        return copy;
      });
      this.client.rows.push(...stored);
      if (!this.returning) return { data: null, error: null };
      return this.finalize(stored);
    }

    if (mode === "update") {
      const patch = this.payload as Partial<FakeRow>;
      if (patch.user_id != null && patch.user_id !== this.client.currentUserId) {
        return {
          data: null,
          error: { code: "42501", message: "new row violates row-level security policy" },
        };
      }
      const targets = this.matchingRows(this.visibleRows());
      if (this.cardinality === "single" && targets.length !== 1) {
        return {
          data: null,
          error: { code: "PGRST116", message: "Expected exactly one row." },
        };
      }
      for (const row of targets) {
        Object.assign(row, clone(patch));
      }
      if (!this.returning) return { data: null, error: null };
      return this.finalize(targets);
    }

    const targets = this.matchingRows(this.visibleRows());
    this.client.rows = this.client.rows.filter((row) => !targets.includes(row));
    if (!this.returning) return { data: null, error: null };
    return this.finalize(targets);
  }
}

/** Small in-memory PostgREST/RLS stand-in used only by route tests. */
export class FakeSupabase {
  rows: FakeRow[] = [];
  currentUserId: string | null = null;
  failOnMode: { mode: OpMode; error: { code?: string; message: string } } | null = null;
  throwOnMode: OpMode | null = null;
  tamperInserts = false;

  from(table: string): FakeQuery {
    if (table !== "projects") throw new Error(`Unexpected table: ${table}`);
    return new FakeQuery(this);
  }

  asClient(): SupabaseClient {
    return this as unknown as SupabaseClient;
  }
}
