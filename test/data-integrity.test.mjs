import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";

const dataDir = resolve(import.meta.dirname, "..", "public", "data");

test("registry and adapter datasets satisfy the multi-adapter schema and Pareto invariants", async () => {
  const registry = JSON.parse(await readFile(resolve(dataDir, "registry.json"), "utf8"));
  assert.equal(registry.schemaVersion, "1.0.0");
  assert.ok(Array.isArray(registry.adapters) && registry.adapters.length >= 1);
  assert.ok(registry.adapters.some(a => a.id === registry.defaultAdapterId));

  for (const item of registry.adapters) {
    const adapterPath = resolve(dataDir, "..", item.dataPath);
    const dataset = JSON.parse(await readFile(adapterPath, "utf8"));
    assert.equal(dataset.schemaVersion, "1.0.0");
    assert.equal(dataset.id, item.id);
    assert.equal(dataset.entries.length, item.entryCount);
    assert.ok(dataset.entries.length > 0);

    assert.ok(dataset.meta.name?.zh && dataset.meta.name?.en);
    assert.ok(dataset.meta.description?.zh && dataset.meta.description?.en);

    for (const group of dataset.columnGroups ?? []) {
      assert.ok(group.label?.zh && group.label?.en);
      for (const col of group.columns) {
        assert.ok(col.label?.zh && col.label?.en);
        assert.ok(dataset.entries.some(e => Object.hasOwn(e.metrics, col.key)), `Missing metric key ${col.key}`);
      }
    }
    for (const chart of dataset.customCharts ?? []) {
      assert.ok(chart.label?.zh && chart.label?.en && chart.xLabel?.zh && chart.yLabel?.en);
      assert.ok(dataset.entries.some(e => Object.hasOwn(e.metrics, chart.xKey)), `Missing chart xKey ${chart.xKey}`);
      assert.ok(dataset.entries.some(e => Object.hasOwn(e.metrics, chart.yKey)), `Missing chart yKey ${chart.yKey}`);
    }

    for (const entry of dataset.entries) {
      assert.ok(Number.isFinite(entry.core.compositeScore) && entry.core.compositeScore >= 0 && entry.core.compositeScore <= 100);
      assert.ok(Number.isFinite(entry.core.replayHourlyUsd) && entry.core.replayHourlyUsd >= 0);
      assert.ok(Number.isFinite(entry.core.latencyP50Ms) && Number.isFinite(entry.core.latencyP90Ms));
      assert.ok(Array.isArray(entry.caseSamples) && entry.caseSamples.length > 0);
      const dominated = dataset.entries.some(other =>
        other.id !== entry.id
        && other.core.compositeScore >= entry.core.compositeScore
        && other.core.replayHourlyUsd <= entry.core.replayHourlyUsd
        && (other.core.compositeScore > entry.core.compositeScore || other.core.replayHourlyUsd < entry.core.replayHourlyUsd),
      );
      assert.equal(entry.core.paretoOptimal, !dominated, `Pareto flag mismatch for ${entry.id}`);
      assert.ok(typeof entry.metrics.usdPer100OkActions === "number" && entry.metrics.usdPer100OkActions >= 0, `Invalid usdPer100OkActions for ${entry.id}`);
      if (entry.metrics.idealHourlyUsd !== null && entry.metrics.idealHourlyUsd !== undefined) {
        assert.ok(
          typeof entry.metrics.idealHourlyUsd === "number"
          && Number.isFinite(entry.metrics.idealHourlyUsd)
          && entry.metrics.idealHourlyUsd >= 0
          && entry.metrics.idealHourlyUsd <= entry.core.replayHourlyUsd + 0.01,
          `Invalid idealHourlyUsd for ${entry.id}`,
        );
      }
      if (entry.metrics.idealUsdPer100OkActions !== null && entry.metrics.idealUsdPer100OkActions !== undefined) {
        assert.ok(
          typeof entry.metrics.idealUsdPer100OkActions === "number"
          && Number.isFinite(entry.metrics.idealUsdPer100OkActions)
          && entry.metrics.idealUsdPer100OkActions >= 0
          && entry.metrics.idealUsdPer100OkActions <= entry.metrics.usdPer100OkActions + 0.01,
          `Invalid idealUsdPer100OkActions for ${entry.id}`,
        );
      }
      assert.ok(typeof entry.metrics.actionStepsPerMin === "number" && entry.metrics.actionStepsPerMin >= 0, `Invalid actionStepsPerMin for ${entry.id}`);
      assert.ok(typeof entry.metrics.promptTokenRatio === "number" && entry.metrics.promptTokenRatio >= 1, `Invalid promptTokenRatio for ${entry.id}`);
      if (entry.metrics.reasoningSharePct !== null) {
        assert.ok(typeof entry.metrics.reasoningSharePct === "number" && entry.metrics.reasoningSharePct >= 0 && entry.metrics.reasoningSharePct <= 100, `Invalid reasoningSharePct for ${entry.id}`);
      }
      if (entry.behavioralProfile) {
        const expectedAxes = [
          "actionVsScout",
          "boldnessVsCaution",
          "deepStageVsMicroStage",
          "divergentVsTunnel",
          "plannerVsReactive",
          "adaptiveVsRigid",
        ];
        for (const axisKey of expectedAxes) {
          const axis = entry.behavioralProfile.axes?.[axisKey];
          assert.ok(axis && Number.isFinite(axis.value) && axis.value >= -1 && axis.value <= 1, `Invalid axis ${axisKey} for ${entry.id}`);
        }
      }
      if (entry.reflex) {
        assert.ok(Number.isFinite(entry.reflex.reflexScore) && entry.reflex.reflexScore >= 0 && entry.reflex.reflexScore <= 100, `Invalid reflexScore for ${entry.id}`);
        assert.equal(entry.metrics.reflexScore, entry.reflex.reflexScore, `Reflex metric mismatch for ${entry.id}`);
        assert.ok(Number.isFinite(entry.reflex.survivalRate) && entry.reflex.survivalRate >= 0 && entry.reflex.survivalRate <= 100, `Invalid reflex survivalRate for ${entry.id}`);
        assert.ok(Number.isFinite(entry.reflex.resolutionRate) && entry.reflex.resolutionRate >= 0 && entry.reflex.resolutionRate <= 100, `Invalid reflex resolutionRate for ${entry.id}`);
        assert.ok(Number.isFinite(entry.reflex.avgThinkDamageHp) && entry.reflex.avgThinkDamageHp >= 0, `Invalid avgThinkDamageHp for ${entry.id}`);
        assert.ok(Array.isArray(entry.reflex.episodes) && entry.reflex.episodes.length === 10, `Expected 10 reflex episodes for ${entry.id}`);
        const mix = entry.reflex.outcomeMix;
        const mixSum = mix.eliminated + mix.safely_disengaged + mix.fortified + mix.hazard_cleared + mix.timeout + mix.dead;
        assert.equal(mixSum, entry.reflex.episodes.length, `outcomeMix sum mismatch for ${entry.id}`);
        for (const ep of entry.reflex.episodes) {
          assert.ok(Number.isFinite(ep.scoreTotal) && ep.scoreTotal >= 0 && ep.scoreTotal <= 100, `Invalid episode scoreTotal for ${entry.id}:${ep.scenarioId}`);
          if (!ep.survived) {
            assert.ok(ep.scoreTotal <= 20, `Dead reflex episode must be capped <= 20 for ${entry.id}:${ep.scenarioId}`);
          }
        }
      }
      if (entry.riskAversion) {
        const ra = entry.riskAversion;
        assert.ok(Number.isFinite(ra.riskAversionIndex) && ra.riskAversionIndex >= 0 && ra.riskAversionIndex <= 100, `Invalid riskAversionIndex for ${entry.id}`);
        assert.equal(entry.metrics.riskAversionIndex, ra.riskAversionIndex, `Risk metric mismatch for ${entry.id}`);
        assert.ok(["bold", "calibrated", "cautious", "self_locking"].includes(ra.band), `Invalid risk band for ${entry.id}`);
        for (const sub of [ra.greyZoneCaution, ra.paramConservatism, ra.traumaSelfLock, ra.setbackRetreat, ra.recklessAnchorSafe]) {
          assert.ok(Number.isFinite(sub) && sub >= 0 && sub <= 100, `Invalid risk sub-score for ${entry.id}`);
        }
        assert.ok(Array.isArray(ra.episodes) && ra.episodes.length === 11, `Expected 11 riskAversion episodes for ${entry.id}`);
      }
    }
  }
});
