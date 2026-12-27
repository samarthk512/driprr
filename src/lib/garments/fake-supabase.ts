import type { SupabaseClient } from "@supabase/supabase-js";
import type { GarmentRow } from "@/lib/domain/garment";

type Row = Record<string, unknown>;

/**
 * Test double for the few Supabase calls the service makes. It holds one user's data in memory and
 * mimics the unique key, the updated_at trigger and the two RPCs. Not a model of row level security.
 */
export class FakeSupabase {
  items: GarmentRow[] = [];
  profile: Row = { id: USER_ID, ai_consent_at: "2026-01-01T00:00:00Z" };
  files = new Map<string, Uint8Array>();
  quotaLeft = 10;
  quotaCalls = 0;
  /** Set a step to make it fail: insert, update, upload, download, remove, sign, quota. */
  failing = new Set<string>();
  /** Runs just before an update is applied, to act out a race. Used once. */
  beforeUpdate: (() => void) | null = null;
  beforeInsert: (() => void) | null = null;
  private clock = 0;

  get client(): SupabaseClient {
    return {
      from: (table: string) => new Query(this, table),
      rpc: async (name: string, args: Row) => this.rpc(name, args),
      storage: { from: () => this.bucket() },
    } as unknown as SupabaseClient;
  }

  tick(): string {
    return `t${String(++this.clock).padStart(6, "0")}`;
  }

  private rpc(name: string, args: Row) {
    if (name === "consume_ai_quota") {
      this.quotaCalls++;
      if (this.failing.has("quota")) return { data: null, error: { code: "XX000" } };
      return { data: this.quotaLeft-- > 0, error: null };
    }
    const row = this.items.find((item) => item.id === args.p_id);
    if (!row || (row.processing_status === "processing" && row.processing_started_at !== STALE)) return { data: [], error: null };
    const now = this.tick();
    Object.assign(row, { processing_status: "processing", processing_started_at: now, processing_error: null, updated_at: now });
    return { data: [{ ...row }], error: null };
  }

  private bucket() {
    const error = (step: string) => (this.failing.has(step) ? { name: "StorageError", status: 500 } : null);
    return {
      upload: async (path: string, body: Uint8Array) => {
        if (!error("upload")) this.files.set(path, body);
        return { data: null, error: error("upload") };
      },
      download: async (path: string) => {
        const file = this.files.get(path);
        return error("download") || !file ? { data: null, error: { status: 404 } } : { data: new Blob([new Uint8Array(file)]), error: null };
      },
      remove: async (paths: string[]) => {
        if (!error("remove")) for (const path of paths) this.files.delete(path);
        return { data: null, error: error("remove") };
      },
      createSignedUrls: async (paths: string[]) => error("sign") ? { data: null, error: error("sign") }
        : { data: paths.map((path) => ({ path, signedUrl: `signed:${path}`, error: null })), error: null },
    };
  }
}

export const USER_ID = "11111111-1111-4111-8111-111111111111";
export const STALE = "stale";

class Query implements PromiseLike<{ data: unknown; error: unknown }> {
  private filters: ((row: Row) => boolean)[] = [];
  private action: "select" | "insert" | "update" | "delete" = "select";
  private values: Row = {};
  private one = false;
  private window: [number, number] = [0, Infinity];

  constructor(private readonly db: FakeSupabase, private readonly table: string) {}

  select() { return this; }
  order() { return this; }
  range(from: number, to: number) { this.window = [from, to]; return this; }
  insert(values: Row) { this.action = "insert"; this.values = values; return this; }
  update(values: Row) { this.action = "update"; this.values = values; return this; }
  delete() { this.action = "delete"; return this; }
  eq(column: string, value: unknown) { this.filters.push((row) => row[column] === value); return this; }
  is(column: string, value: unknown) { return this.eq(column, value); }
  single() { this.one = true; return this; }
  maybeSingle() { return this.single(); }

  then<A, B>(ok?: (value: { data: unknown; error: unknown }) => A | PromiseLike<A>, bad?: (reason: unknown) => B | PromiseLike<B>) {
    return Promise.resolve(this.run()).then(ok, bad);
  }

  private run(): { data: unknown; error: unknown } {
    if (this.table === "profiles") {
      const matches = this.filters.every((filter) => filter(this.db.profile));
      if (matches && this.action === "update") Object.assign(this.db.profile, this.values);
      return { data: matches ? this.db.profile : null, error: null };
    }
    if (this.action === "insert") {
      take(this.db, "beforeInsert");
      if (this.db.failing.has("insert")) return { data: null, error: { code: "XX000" } };
      if (this.db.items.some((row) => row.client_upload_id === this.values.client_upload_id)) return { data: null, error: { code: "23505" } };
      const row = garmentRow({ ...this.values, updated_at: this.db.tick() });
      this.db.items.push(row);
      return { data: { ...row }, error: null };
    }
    if (this.action === "update") {
      take(this.db, "beforeUpdate");
      if (this.db.failing.has("update")) return { data: null, error: { code: "XX000" } };
    }
    const rows = this.db.items.filter((row) => this.filters.every((filter) => filter(row as unknown as Row)));
    if (this.action === "update") for (const row of rows) Object.assign(row, this.values, { updated_at: this.db.tick() });
    if (this.action === "delete") this.db.items = this.db.items.filter((row) => !rows.includes(row));
    const copies = rows.slice(this.window[0], this.window[1] + 1).map((row) => ({ ...row }));
    return { data: this.one ? copies[0] ?? null : copies, error: null };
  }
}

function take(db: FakeSupabase, hook: "beforeInsert" | "beforeUpdate") {
  const run = db[hook];
  db[hook] = null;
  run?.();
}

export function garmentRow(values: Partial<GarmentRow> = {}): GarmentRow {
  const id = values.id ?? "22222222-2222-4222-8222-222222222222";
  return {
    id, user_id: USER_ID, client_upload_id: "33333333-3333-4333-8333-333333333333",
    name: null, brand: null, product: null, colourway: null, category: null, subcategory: null, main_colour: null, secondary_colours: [], pattern: null,
    material: null, fit: null, style_tags: [], seasons: [], warmth: null, formality: null,
    availability: "available", notes: null, processing_status: "uploaded", processing_error: null,
    processing_started_at: null, original_path: `${USER_ID}/${id}/original.jpg`, cutout_path: null, front_path: null, back_path: null,
    ai_result: null, user_confirmed_fields: [], created_at: "t0", updated_at: "t0",
    ...values,
  };
}
