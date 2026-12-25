import { test } from "node:test";
import assert from "node:assert/strict";
import { batch, drafts } from "./local.ts";

function example(level: string, index = -1, value = 5) {
  const scores = Array(16).fill(5);
  if (index >= 0) scores[index] = value;
  return {
    level,
    profile: [
      "В-170",
      16,
      "Мужской",
      "10А",
      "Нормотипичный",
      ...Array(16).fill(41.5),
      66,
      ...scores,
    ],
  };
}
test("готовая группа и шкала коррекции", async () => {
  const results = await batch(["низкая", "высокая", "высочайшая"].map((level) => example(level)));
  assert.deepEqual(
    results.map((r) => r.priority),
    ["none", "first", "first"],
  );
  assert.ok(results.every((r) => r.model === "source" && !r.review));
});
test("каждая шкала работает независимо, границы включены", async () => {
  for (let j = 0; j < 16; j++) {
    const [edge, normal] = await batch([
      example("низкая", j, j < 8 ? 8 : 3),
      example("низкая", j, j < 8 ? 7 : 4),
    ]);
    assert.equal(edge.priority, "additional");
    assert.equal(normal.priority, "none");
    assert.ok(drafts(edge)[0].description.includes(edge.indicators[j].name));
  }
});
