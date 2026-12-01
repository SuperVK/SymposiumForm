import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { throttle } from "@/db/schema";
import { createTestDatabase, resetDatabase } from "@/db/test-db";
import { RULES, clearAttempts, registerAttempt } from "./throttle";

let db: DB;
beforeAll(async () => {
  db = await createTestDatabase();
});
beforeEach(() => resetDatabase(db));

const rule = RULES.adminPerClient;

describe("throttle", () => {
  it("allows the limit, then blocks until the window passes", async () => {
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) expect(await registerAttempt(db, "ip:1", rule, t)).toBe(true);
    expect(await registerAttempt(db, "ip:1", rule, t + 1)).toBe(false);
    expect(await registerAttempt(db, "ip:2", rule, t + 1)).toBe(true);
    expect(await registerAttempt(db, "ip:1", rule, t + rule.windowMs)).toBe(true);
  });

  it("resets after a successful sign-in", async () => {
    for (let i = 0; i < 6; i++) await registerAttempt(db, "ip:1", rule, 0);
    await clearAttempts(db, "ip:1");
    expect(await registerAttempt(db, "ip:1", rule, 1)).toBe(true);
  });

  it("counts parallel attempts exactly", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => registerAttempt(db, "ip:9", rule, 0)));
    expect(results.filter(Boolean)).toHaveLength(5);
  });

  it("forgets keys once every window has passed, but not a longer window still running", async () => {
    await registerAttempt(db, "short", RULES.adminPerClient, 0);
    for (let i = 0; i < 5; i++) await registerAttempt(db, "long", RULES.join, 0);
    const later = RULES.adminPerClient.windowMs + 1;
    await registerAttempt(db, "other", rule, later);

    const keys = (await db.select({ key: throttle.key }).from(throttle)).map((r) => r.key).sort();
    expect(keys).toEqual(["long", "other", "short"]);
    expect(await registerAttempt(db, "long", RULES.join, later)).toBe(false);

    await registerAttempt(db, "other", rule, RULES.join.windowMs + 1);
    expect((await db.select({ key: throttle.key }).from(throttle)).map((r) => r.key)).toEqual(["other"]);
  });
});
