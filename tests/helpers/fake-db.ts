// Faux client Supabase en mémoire : enregistre les filtres de chaque requête.
type Row = Record<string, any>;
type Options = { unique?: Record<string, string[]> };

let idSeq = 0;

export function fakeDb(tables: Record<string, Row[]>, options: Options = {}) {
  const log: { table: string; op: string; filters: Record<string, any> }[] = [];
  const from = (table: string) => {
    const q = {
      table,
      op: "select",
      filters: {} as Record<string, any>,
      patch: null as Row | null,
      payload: [] as Row[],
      onConflict: [] as string[],
      preds: [] as ((r: Row) => boolean)[],
      order: null as { col: string; asc: boolean } | null,
      limit: null as number | null,
      count: false,
      head: false,
    };
    const rows = () => {
      let found = (tables[table] || []).filter(
        (r) =>
          Object.entries(q.filters).every(([k, v]) => (v === null ? r[k] == null : String(r[k]) === String(v))) &&
          q.preds.every((p) => p(r)),
      );
      if (q.order) {
        const { col, asc } = q.order;
        found = [...found].sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (asc ? 1 : -1));
      }
      return q.limit == null ? found : found.slice(0, q.limit);
    };
    const conflicts = (row: Row, cols: string[]) =>
      cols.length > 0 && (tables[table] || []).find((r) => cols.every((c) => String(r[c]) === String(row[c])));
    // Exécute l'écriture ; retourne les lignes touchées ou une erreur (jamais levée).
    const write = (): { rows: Row[]; error: any } => {
      const store = (tables[table] ||= []);
      const unique = options.unique?.[table] ?? [];
      const touched: Row[] = [];
      const pending: Row[] = [];
      for (const input of q.payload) {
        const hit = q.op === "upsert" ? conflicts(input, q.onConflict) : null;
        if (hit) {
          Object.assign(hit, input);
          touched.push(hit);
          continue;
        }
        const row = { ...input };
        if (row.id == null) row.id = `fake-${++idSeq}`;
        if (
          conflicts(row, unique) ||
          pending.some((p) => unique.length && unique.every((c) => String(p[c]) === String(row[c])))
        ) {
          return {
            rows: [],
            error: { code: "23505", message: `duplicate key value violates unique constraint on ${table}` },
          };
        }
        pending.push(row);
        touched.push(row);
      }
      store.push(...pending);
      return { rows: touched, error: null };
    };
    const run = () => {
      log.push({ table, op: q.op, filters: { ...q.filters } });
      if (q.op === "insert" || q.op === "upsert") return write();
      const found = rows();
      if (q.op === "update") found.forEach((r) => Object.assign(r, q.patch));
      if (q.op === "delete") {
        const store = tables[table] || [];
        for (const r of found) store.splice(store.indexOf(r), 1);
      }
      return { rows: found, error: null };
    };
    const writing = () => q.op === "insert" || q.op === "upsert";
    const result = (selected: boolean) => {
      const { rows: out, error } = run();
      if (error) return { data: null, error };
      if (writing() && !selected) return { data: null, error: null };
      if (q.count && q.head) return { data: null, count: out.length, error: null };
      return q.count ? { data: out, count: out.length, error: null } : { data: out, error: null };
    };
    let selected = false;
    const chain: any = {
      select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
        selected = true;
        if (opts?.count) q.count = true;
        if (opts?.head) q.head = true;
        return chain;
      },
      insert: (data: Row | Row[]) => ((q.op = "insert"), (q.payload = Array.isArray(data) ? data : [data]), chain),
      upsert: (data: Row | Row[], opts?: { onConflict?: string }) => (
        (q.op = "upsert"),
        (q.payload = Array.isArray(data) ? data : [data]),
        (q.onConflict = (opts?.onConflict ?? "")
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean)),
        chain
      ),
      update: (patch: Row) => ((q.op = "update"), (q.patch = patch), chain),
      delete: () => ((q.op = "delete"), chain),
      eq: (k: string, v: any) => ((q.filters[k] = v), chain),
      is: (k: string, v: any) => ((q.filters[k] = v), chain),
      in: (k: string, values: any[]) => (q.preds.push((r) => values.some((v) => String(r[k]) === String(v))), chain),
      gte: (k: string, v: any) => (q.preds.push((r) => r[k] >= v), chain),
      lt: (k: string, v: any) => (q.preds.push((r) => r[k] < v), chain),
      order: (col: string, opts?: { ascending?: boolean }) => (
        (q.order = { col, asc: opts?.ascending !== false }),
        chain
      ),
      limit: (n: number) => ((q.limit = n), chain),
      maybeSingle: async () => {
        const res: any = result(true);
        return res.error ? res : { data: res.data[0] ?? null, error: null };
      },
      single: async () => {
        const res: any = result(true);
        if (res.error) return res;
        return res.data.length === 1
          ? { data: res.data[0], error: null }
          : { data: null, error: { message: "not single" } };
      },
      then: (resolve: any, reject: any) => Promise.resolve(result(selected)).then(resolve, reject),
    };
    return chain;
  };
  return { db: { from }, log };
}
