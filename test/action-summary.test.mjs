import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parseAdapterActionSteps, summarizeAdapterAction } from "../src/utils/actionSummary.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("summarizeAdapterAction translates representative adapter traces in zh and en", () => {
  const cases = [
    {
      name: "4-step sequence",
      raw: "seq:[move.travel_to -> block.place -> block.mine -> world.inspect_box]",
      zh: "先移动到目标点，接着放置方块、挖掘目标方块，最后扫描周边方块与环境",
      en: "Move to target, place block, mine block, then scan nearby blocks",
    },
    {
      name: "parameterized excavate",
      raw: "exec:block.excavate(mode=stairs_down,len=24,stop=6)",
      zh: "开挖通道/矿道（阶梯下挖，步长 24 格，遇敌 ≤6 格停）",
      en: "Excavate tunnel (stairs down, len 24b, stop ≤6b)",
    },
    {
      name: "compound workspace update + travel",
      raw: "ws:update(-1)(+1) + exec:move.travel_to(stop=8)",
      zh: "先调整安全约束（解除 1 条旧约束、新增 1 条），再移动到目标点（遇敌 ≤8 格停）",
      en: "Update constraints (retire 1, add 1), then move to target (stop ≤8b)",
    },
    {
      name: "collapsed consecutive repeats",
      raw: "seq:[block.place -> block.place -> block.place -> move.travel_to]",
      zh: "先连续放置 3 个方块（筑墙/搭路），再移动到目标点",
      en: "Place 3 blocks (wall/bridge), then move to target",
    },
    {
      name: "queue management command",
      raw: "queue:clear",
      zh: "清空待执行动作队列",
      en: "Clear action queue",
    },
    {
      name: "text-only reply",
      raw: "(text-only)",
      zh: "仅文字回复，未执行游戏操作",
      en: "Text response only, no game action",
    },
  ];

  for (const tc of cases) {
    assert.equal(summarizeAdapterAction(tc.raw, "zh"), tc.zh, `zh mismatch for ${tc.name}`);
    assert.equal(summarizeAdapterAction(tc.raw, "en"), tc.en, `en mismatch for ${tc.name}`);
  }

  const parsed = parseAdapterActionSteps("ws:update(-2) + seq:[move.travel_to -> entity.observe]", "zh");
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0]?.tool, "ws:update");
  assert.equal(parsed[1]?.tool, "move.travel_to");
  assert.equal(parsed[2]?.tool, "entity.observe");
});

test("summarizeAdapterAction covers every real adapter action in minecraft-mineflayer.json without fallback", async () => {
  const datasetPath = join(repoRoot, "public", "data", "adapters", "minecraft-mineflayer.json");
  const dataset = JSON.parse(await readFile(datasetPath, "utf8"));
  const uniqueActions = new Set();
  for (const entry of dataset.entries) {
    for (const c of entry.caseSamples ?? []) uniqueActions.add(c.calls);
    for (const ep of entry.reflex?.episodes ?? []) uniqueActions.add(ep.firstTurnAction);
    for (const ep of entry.riskAversion?.episodes ?? []) uniqueActions.add(ep.firstTurnAction);
  }
  assert.ok(uniqueActions.size > 0, "Expected non-empty action corpus");
  for (const raw of uniqueActions) {
    const zh = summarizeAdapterAction(raw, "zh");
    const en = summarizeAdapterAction(raw, "en");
    assert.ok(!zh.includes("调用 "), `Untranslated zh token in "${raw}" -> "${zh}"`);
    assert.ok(!en.toLowerCase().includes("call "), `Untranslated en token in "${raw}" -> "${en}"`);
  }
});
