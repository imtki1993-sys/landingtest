import { describe, it, expect } from "vitest";
import { fakeDb } from "./helpers/fake-db";

describe("fakeDb insert", () => {
  it("adds a row with an id and returns it through select().single()", async () => {
    const tables = { youcan_orders: [] as any[] };
    const { db } = fakeDb(tables);
    const { data, error } = await (db as any)
      .from("youcan_orders")
      .insert({ workspace_id: "w1", youcan_order_id: "o1" })
      .select("id")
      .single();
    expect(error).toBeNull();
    expect(data.id).toBeTruthy();
    expect(tables.youcan_orders).toHaveLength(1);
    expect(tables.youcan_orders[0]).toMatchObject({ id: data.id, workspace_id: "w1" });
  });

  it("inserts several rows and keeps an explicit id", async () => {
    const tables = { t: [] as any[] };
    const { db } = fakeDb(tables);
    const res = await (db as any).from("t").insert([{ id: "a" }, { v: 1 }]);
    expect(res.error).toBeNull();
    expect(tables.t).toHaveLength(2);
    expect(tables.t[0].id).toBe("a");
    expect(tables.t[1].id).toBeTruthy();
  });

  it("returns 23505 on a duplicate of the unique columns and inserts nothing", async () => {
    const tables = { youcan_orders: [] as any[] };
    const { db } = fakeDb(tables, { unique: { youcan_orders: ["workspace_id", "youcan_order_id"] } });
    const row = { workspace_id: "w1", youcan_order_id: "o1" };
    expect((await (db as any).from("youcan_orders").insert(row)).error).toBeNull();
    const second = await (db as any).from("youcan_orders").insert({ ...row });
    expect(second.error.code).toBe("23505");
    expect(second.data).toBeNull();
    expect(tables.youcan_orders).toHaveLength(1);
    const other = await (db as any).from("youcan_orders").insert({ workspace_id: "w2", youcan_order_id: "o1" });
    expect(other.error).toBeNull();
  });
});

describe("fakeDb upsert", () => {
  it("updates the row matching onConflict, else inserts", async () => {
    const tables = { s: [] as any[] };
    const { db } = fakeDb(tables);
    await (db as any).from("s").upsert({ workspace_id: "w1", v: 1 }, { onConflict: "workspace_id" });
    await (db as any).from("s").upsert({ workspace_id: "w1", v: 2 }, { onConflict: "workspace_id" });
    await (db as any).from("s").upsert({ workspace_id: "w2", v: 3 }, { onConflict: "workspace_id" });
    expect(tables.s).toHaveLength(2);
    expect(tables.s.find((r) => r.workspace_id === "w1")?.v).toBe(2);
  });
});

describe("fakeDb filters and count", () => {
  const make = () => {
    const tables = {
      o: [
        { id: "1", workspace_id: "w1", created_at: "2026-01-01T00:00:00Z", n: 1 },
        { id: "2", workspace_id: "w1", created_at: "2026-01-03T00:00:00Z", n: 2 },
        { id: "3", workspace_id: "w1", created_at: "2026-01-05T00:00:00Z", n: 3 },
        { id: "4", workspace_id: "w2", created_at: "2026-01-06T00:00:00Z", n: 4 },
      ],
    };
    return fakeDb(tables).db as any;
  };

  it("counts with head:true and gte, without returning data", async () => {
    const res = await make()
      .from("o")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", "w1")
      .gte("created_at", "2026-01-03T00:00:00Z");
    expect(res).toEqual({ data: null, count: 2, error: null });
  });

  it("supports lt, in, order and limit", async () => {
    const db = make();
    const lt = await db.from("o").select("id").lt("n", 3);
    expect(lt.data.map((r: any) => r.id)).toEqual(["1", "2"]);
    const inn = await db.from("o").select("id").in("id", ["2", "4"]);
    expect(inn.data.map((r: any) => r.id)).toEqual(["2", "4"]);
    const ord = await db.from("o").select("id").order("n", { ascending: false }).limit(2);
    expect(ord.data.map((r: any) => r.id)).toEqual(["4", "3"]);
  });
});

describe("fakeDb delete", () => {
  it("deletes only the rows matching eq and in filters", async () => {
    const tables = {
      d: [
        { id: "1", workspace_id: "w1" },
        { id: "2", workspace_id: "w1" },
        { id: "3", workspace_id: "w2" },
        { id: "4", workspace_id: "w1" },
      ],
    };
    const { db, log } = fakeDb(tables);
    const res = await (db as any).from("d").delete().eq("workspace_id", "w1").in("id", ["1", "3", "4"]);
    expect(res.error).toBeNull();
    expect(tables.d.map((r) => r.id)).toEqual(["2", "3"]);
    expect(log.at(-1)).toMatchObject({ table: "d", op: "delete", filters: { workspace_id: "w1" } });
  });

  it("matches null with is", async () => {
    const tables = {
      d: [
        { id: "1", t: null },
        { id: "2", t: "x" },
      ],
    };
    const { db } = fakeDb(tables);
    const res = await (db as any).from("d").select("id").is("t", null);
    expect(res.data.map((r: any) => r.id)).toEqual(["1"]);
  });
});
