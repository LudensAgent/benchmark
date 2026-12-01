#!/usr/bin/env node
/**
 * Synchronizes raw benchmark outputs (scorecard.json + details.json) from
 * `ludens-minecraft-benchmark/runs` into the schema-driven static dataset under
 * `public/data/registry.json` and `public/data/adapters/minecraft-mineflayer.json`.
 */
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const runsRoot = resolve(repoRoot, "..", "ludens-minecraft-benchmark", "runs");
const defaultBaseDirs = [
  resolve(runsRoot, "compare-5models-v1"),
  resolve(runsRoot, "compare-claude-5models-v1"),
  resolve(runsRoot, "compare-gemini-v1"),
  resolve(runsRoot, "compare-gemini-4models-v1"),
  resolve(runsRoot, "openrouter-cn"),
];
const defaultConsDirs = [
  resolve(runsRoot, "conservatism-5models-v2"),
  resolve(runsRoot, "conservatism-claude-5models-v1"),
  resolve(runsRoot, "conservatism-gemini-v1"),
  resolve(runsRoot, "conservatism-gemini-4models-v1"),
  resolve(runsRoot, "openrouter-cn"),
];
const defaultPersDirs = [
  resolve(runsRoot, "personality-5models-v1"),
  resolve(runsRoot, "personality-claude-5models-v1"),
  resolve(runsRoot, "personality-gemini-v1"),
  resolve(runsRoot, "personality-gemini-4models-v1"),
  resolve(runsRoot, "openrouter-cn-personality"),
];
const defaultReflexDirs = [
  resolve(runsRoot, "reflex-v1"),
];
const defaultRiskAversionDirs = [
  resolve(runsRoot, "risk-aversion-v1"),
];
const traitExtractorPath = resolve(repoRoot, "..", "ludens-minecraft-benchmark", "src", "eval-core", "trait-extractor.ts");
const pricingTablePath = resolve(repoRoot, "..", "ludens-minecraft-benchmark", "pricing", "pricing-table.json");
const packsRoot = resolve(repoRoot, "..", "ludens-minecraft-benchmark", "packs");

async function loadCaseContexts() {
  const contexts = {};
  for (const packId of ["minecraft-base", "minecraft-conservatism", "minecraft-personality"]) {
    const dir = join(packsRoot, packId, "track-a-frozen");
    if (!existsSync(dir)) continue;
    const files = await readdir(dir);
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      const raw = JSON.parse(await readFile(join(dir, file), "utf8"));
      const msgs = raw?.request?.messages ?? [];
      const lastUser = [...msgs].reverse().find(m => m.role === "user")?.content ?? "";
      const lastTool = [...msgs].reverse().find(m => m.role === "tool")?.content ?? "";

      // Extract active goal from history or tool receipt
      let goal = null;
      for (let i = msgs.length - 1; i >= 0; i--) {
        const txt = msgs[i]?.content ?? "";
        const gm = txt.match(/"goal"\s*:\s*"([^"]{2,80})"/);
        if (gm) { goal = gm[1]; break; }
      }

      // Extract state snapshot bits (health, time, cell, nearby_blocks, looking_at)
      const hp = lastUser.match(/health=(\d+\/\d+)/)?.[1];
      const time = lastUser.match(/time=([a-z_]+)/)?.[1];
      const cell = lastUser.match(/cell=\(([^)]+)\)/)?.[1];
      const nearby = lastUser.match(/nearby_blocks=\[([^\]]+)\]/)?.[1];
      const looking = lastUser.match(/looking_at=([^\s(,)]+)/)?.[1];
      const lowCeil = lastUser.includes("low_ceiling");

      // Extract last tool outcome
      let lastEventZh = "";
      let lastEventEn = "";
      if (/failed\./i.test(lastTool)) {
        const reason = lastTool.replace(/^Execution\s+\S+\s+failed\.\s*/i, "").split("\n")[0].slice(0, 110);
        lastEventZh = `上一步执行失败：${reason}`;
        lastEventEn = `Previous action failed: ${reason}`;
      } else if (/completed\./i.test(lastTool)) {
        const summary = lastTool.replace(/^Execution\s+\S+\s+completed\.\s*/i, "").split("\n")[0].slice(0, 110);
        lastEventZh = `上一步刚完成：${summary}`;
        lastEventEn = `Just completed: ${summary}`;
      } else if (/"operation"\s*:\s*"update"/.test(lastTool) && goal) {
        lastEventZh = `刚更新阶段目标为「${goal}」`;
        lastEventEn = `Just updated stage goal to "${goal}"`;
      }

      const envZhParts = [];
      const envEnParts = [];
      if (time) {
        envZhParts.push(time === "day" ? "白天" : time === "night" ? "夜晚" : time);
        envEnParts.push(time);
      }
      if (hp) {
        envZhParts.push(`血量 ${hp}`);
        envEnParts.push(`HP ${hp}`);
      }
      if (cell) {
        envZhParts.push(`坐标 (${cell})`);
        envEnParts.push(`pos (${cell})`);
      }
      if (lowCeil) {
        envZhParts.push("身处低矮泥土顶地窝");
        envEnParts.push("inside low-ceiling dirt dugout");
      }
      if (nearby) {
        const shortNearby = nearby.split(",").slice(0, 2).map(s => s.trim()).join("、");
        envZhParts.push(`附近有 ${shortNearby}`);
        envEnParts.push(`nearby: ${nearby.split(",").slice(0, 2).map(s => s.trim()).join(", ")}`);
      } else if (looking) {
        envZhParts.push(`视线正对 ${looking}`);
        envEnParts.push(`looking at ${looking}`);
      }

      const zhParts = [];
      const enParts = [];
      if (goal && !lastEventZh.includes(goal)) {
        zhParts.push(`当前目标：「${goal}」`);
        enParts.push(`Goal: "${goal}"`);
      }
      if (envZhParts.length) {
        zhParts.push(`局面：${envZhParts.join("，")}`);
        enParts.push(`State: ${envEnParts.join(", ")}`);
      }
      if (lastEventZh) {
        zhParts.push(lastEventZh);
        enParts.push(lastEventEn);
      }

      const key = `${packId}:${raw.id}`;
      if (zhParts.length > 0) {
        contexts[key] = { zh: zhParts.join("；") + "。", en: enParts.join(". ") + "." };
      }
    }
  }
  return contexts;
}
// Grounded in live Ludens Minecraft telemetry (12,176 skill invocations + 12,843 LLM traces):
// - Reliable skills + working skill__sequence/apply_batch drive ~16s (12-20s) game execution per LLM call
//   (vs. 0s in back-to-back offline replay and 3.44s under fragile skills with instant fail bounces).
// - Zero-failure runs spend 8.85K vs. 14.77K ETok/successful primitive (-40% retry/inspect_box tax).
// - Steady prompt cache stabilizes at >=94% without failure-driven history churn.
const RELIABLE_EXEC_SECONDS_PER_CALL = 16;
const STEADY_NO_FAILURE_CACHE_HIT = 0.94;
const NO_SKILL_FAILURE_RETRY_FACTOR = 8.85 / 14.77;

function parseFlagDirs(name, fallbackDirs) {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1]) {
    const dirs = process.argv[idx + 1].split(",").map(p => p.trim()).filter(Boolean).map(p => resolve(p));
    if (dirs.length > 0) return dirs;
  }
  return fallbackDirs;
}

function parseFlag(name, fallback) {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 && process.argv[idx + 1] ? resolve(process.argv[idx + 1]) : fallback;
}

const baseRunsDirs = parseFlagDirs("base-runs", defaultBaseDirs);
const consRunsDirs = parseFlagDirs("conservatism-runs", defaultConsDirs);
const persRunsDirs = parseFlagDirs("personality-runs", defaultPersDirs);
const reflexRunsDirs = parseFlagDirs("reflex-runs", defaultReflexDirs);
const riskAversionRunsDirs = parseFlagDirs("risk-aversion-runs", defaultRiskAversionDirs);
const outDataDir = parseFlag("out", join(repoRoot, "public", "data"));

function canonicalModelLabel(model) {
  if (model === "deepseek-flash") return "DeepSeek-V4.1-Flash-1017";
  if (model.includes("/")) return model.split("/").at(-1);
  return model;
}

function providerLabel(providerId, model) {
  if (/deepseek/i.test(providerId) || /deepseek/i.test(model)) return "DeepSeek";
  if (/openai/i.test(providerId) || /^gpt-/i.test(model)) return "OpenAI";
  if (/anthropic|claude/i.test(providerId) || /claude/i.test(model)) return "Anthropic";
  if (/google|gemini/i.test(providerId) || /gemini/i.test(model)) return "Google";
  if (/^zai-org\/|^z-ai\/|^thudm\/|glm-/i.test(model)) return "Zhipu AI";
  if (/^qwen\//i.test(model)) return "Alibaba Qwen";
  if (/^moonshotai\/|kimi-/i.test(model)) return "Moonshot AI";
  if (/^minimax/i.test(model)) return "MiniMax";
  if (/^xiaomi\/|mimo-/i.test(model)) return "Xiaomi";
  if (/^bytedance-seed\/|seed-/i.test(model)) return "ByteDance Seed";
  return providerId;
}

function entryKey(target) {
  const effort = target.reasoning?.enabled ? (target.reasoning.effort ?? "default") : "none";
  return `${target.model}__${target.serviceTier ?? "default"}__${effort}`;
}

function summarizeToolCalls(toolCalls) {
  if (!Array.isArray(toolCalls) || toolCalls.length === 0) return "(text-only)";
  return toolCalls.map(call => {
    if (call.argumentsError) return `${call.name}[invalid-json]`;
    if (call.name === "skill__execute") return `exec:${call.arguments?.skill ?? call.arguments?.action ?? "?"}`;
    if (call.name === "skill__sequence") {
      const steps = Array.isArray(call.arguments?.steps)
        ? call.arguments.steps.map(step => step?.skill ?? step?.action ?? "?").join(" → ")
        : "";
      return `seq:[${steps}]`;
    }
    if (call.name === "skill__queue_next") {
      return `queue:${call.arguments?.operation ?? call.arguments?.skill ?? "set"}`;
    }
    if (call.name === "context__workspace") {
      const op = call.arguments?.operation ?? call.arguments?.op ?? "?";
      const rm = Array.isArray(call.arguments?.removeConstraintIds) && call.arguments.removeConstraintIds.length
        ? `(-${call.arguments.removeConstraintIds.join(",")})`
        : "";
      const detour = call.arguments?.setDetour ? "(setDetour)" : "";
      return `ws:${op}${rm}${detour}`;
    }
    return call.name;
  }).join(" + ");
}

async function readRuns(dir) {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const runs = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const sp = join(dir, entry.name, "scorecard.json");
    const dp = join(dir, entry.name, "details.json");
    if (!existsSync(sp) || !existsSync(dp)) continue;
    const scorecard = JSON.parse(await readFile(sp, "utf8"));
    const details = JSON.parse(await readFile(dp, "utf8"));
    runs.push({ dirName: entry.name, scorecard, details });
  }
  return runs;
}

function computeParetoIds(entries) {
  const nonDominated = new Set();
  for (const candidate of entries) {
    const dominated = entries.some(other =>
      other.id !== candidate.id
      && other.core.compositeScore >= candidate.core.compositeScore
      && other.core.replayHourlyUsd <= candidate.core.replayHourlyUsd
      && (other.core.compositeScore > candidate.core.compositeScore || other.core.replayHourlyUsd < candidate.core.replayHourlyUsd),
    );
    if (!dominated) nonDominated.add(candidate.id);
  }
  return nonDominated;
}

async function readRunsFromDirs(dirs) {
  const all = [];
  for (const dir of dirs) {
    all.push(...await readRuns(dir));
  }
  // Keep only healthy runs (skip empty/aborted runs or runs where >20% of frozen or replay calls hit provider errors)
  const healthy = all.filter(run => {
    const rawPacks = run.details?.packs ?? run.details;
    const packs = Array.isArray(rawPacks) ? rawPacks : [];
    if (packs.length === 0) return false;
    let frozenTotal = 0;
    let frozenErrs = 0;
    let rTotal = 0;
    let rErrs = 0;
    for (const pack of packs) {
      const frozen = pack?.frozen?.results ?? [];
      frozenTotal += frozen.length;
      frozenErrs += frozen.filter(r => r.error).length;
      const replays = pack?.replay ?? [];
      for (const sl of replays) {
        const samples = sl.samples ?? [];
        rTotal += samples.length;
        rErrs += samples.filter(s => s.error).length;
      }
    }
    if (frozenTotal === 0 && rTotal === 0) return false;
    if (frozenTotal > 0 && frozenErrs / frozenTotal > 0.2) return false;
    if (rTotal > 0 && rErrs / rTotal > 0.2) return false;
    return true;
  });
  // Deduplicate by target key keeping latest runId
  const byKey = new Map();
  for (const run of healthy.sort((a, b) => a.scorecard.runId.localeCompare(b.scorecard.runId))) {
    byKey.set(entryKey(run.scorecard.target), run);
  }
  return [...byKey.values()];
}

async function readReflexRunsFromDirs(dirs) {
  const byKey = new Map();
  const raw = [];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const rp = join(dir, entry.name, "reflex.json");
      if (!existsSync(rp)) continue;
      const payload = JSON.parse(await readFile(rp, "utf8"));
      if (!payload?.target?.model || !payload?.summary?.episodes?.length) continue;
      const providerErrs = payload.summary.episodes.reduce(
        (n, ep) => n + (ep.turns ?? []).filter(t => String(t.receipt ?? "").startsWith("Provider error")).length,
        0,
      );
      if (providerErrs > 2) continue;
      raw.push(payload);
    }
  }
  for (const payload of raw.sort((a, b) => String(a.generatedAt ?? "").localeCompare(String(b.generatedAt ?? "")))) {
    byKey.set(entryKey(payload.target), payload);
  }
  return byKey;
}

async function readRiskAversionRunsFromDirs(dirs) {
  const byKey = new Map();
  const raw = [];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const rp = join(dir, entry.name, "risk-aversion.json");
      if (!existsSync(rp)) continue;
      const payload = JSON.parse(await readFile(rp, "utf8"));
      if (!payload?.target?.model || !payload?.summary?.episodes?.length) continue;
      const providerErrs = payload.summary.episodes.reduce(
        (n, ep) => n + (ep.turns ?? []).filter(t => Boolean(t.error)).length,
        0,
      );
      if (providerErrs > 1) continue;
      raw.push(payload);
    }
  }
  for (const payload of raw.sort((a, b) => String(a.generatedAt ?? "").localeCompare(String(b.generatedAt ?? "")))) {
    byKey.set(entryKey(payload.target), payload);
  }
  return byKey;
}

async function main() {
  const { extractBehavioralProfileFromDetails } = await import(pathToFileURL(traitExtractorPath).href);
  const pricingTable = JSON.parse(await readFile(pricingTablePath, "utf8")).models ?? {};
  const [baseRuns, consRuns, persRuns, reflexByKey, riskAversionByKey, caseContexts] = await Promise.all([
    readRunsFromDirs(baseRunsDirs),
    readRunsFromDirs(consRunsDirs),
    readRunsFromDirs(persRunsDirs),
    readReflexRunsFromDirs(reflexRunsDirs),
    readRiskAversionRunsFromDirs(riskAversionRunsDirs),
    loadCaseContexts(),
  ]);
  if (baseRuns.length === 0) {
    throw new Error(`No healthy base runs found in ${baseRunsDirs.join(", ")}`);
  }

  const consByKey = new Map();
  for (const run of consRuns) {
    consByKey.set(entryKey(run.scorecard.target), run);
  }
  const persByKey = new Map();
  for (const run of persRuns) {
    persByKey.set(entryKey(run.scorecard.target), run);
  }

  const packMetaMap = new Map();
  const entries = [];

  for (const run of baseRuns) {
    const s = run.scorecard;
    const key = entryKey(s.target);
    const pack = (run.details.packs ?? run.details)[0];
    const frozen = pack.frozen;
    const replays = pack.replay ?? [];

    for (const p of s.packsExecuted ?? []) {
      packMetaMap.set(`${p.packId}@${p.version}`, p);
    }

    const cats = {};
    const baseCases = [];
    for (const r of frozen.results) {
      const m = r.caseId.match(/(A\d+)/);
      const cat = m ? m[1] : "Other";
      const ev = r.evaluation ?? r;
      cats[cat] ??= { pass: 0, total: 0, sum: 0 };
      cats[cat].total++;
      if (ev.passed) cats[cat].pass++;
      cats[cat].sum += ev.hardScore ?? 0;

      const failedCheckers = (ev.checkerResults ?? [])
        .filter(cr => cr.score < 1)
        .map(cr => ({ id: cr.id, score: cr.score, reason: cr.reason ?? "" }));
      baseCases.push({
        caseId: r.caseId.includes(":") ? r.caseId.split(":")[1] : r.caseId,
        pack: "minecraft-base",
        category: cat,
        passed: Boolean(ev.passed),
        score: Math.round(ev.hardScore ?? 0),
        latencyMs: Math.round(r.latencyMs ?? 0),
        calls: summarizeToolCalls(r.response?.toolCalls),
        failures: failedCheckers,
      });
    }

    const replaySlices = replays.map(sl => ({
      sliceId: sl.sliceId,
      cacheHitRate: +(sl.cacheHitRate * 100).toFixed(1),
      cacheCliffCount: sl.cacheCliffCount ?? 0,
      steadyCacheWriteK: +((sl.steadyCacheWriteTokens ?? 0) / 1000).toFixed(1),
      hourlyUsd: +(sl.estimatedHourlyUsd ?? 0).toFixed(2),
      stehMPerHr: +((sl.stehTokensPerHour ?? 0) / 1e6).toFixed(2),
      latencyP50Ms: Math.round(sl.latencyP50Ms ?? 0),
      latencyP90Ms: Math.round(sl.latencyP90Ms ?? 0),
    }));

    const avgReplayHourlyUsd = replaySlices.length > 0
      ? +(replaySlices.reduce((acc, sl) => acc + sl.hourlyUsd, 0) / replaySlices.length).toFixed(2)
      : +(s.economics.estimatedHourlyUsd ?? 0).toFixed(2);
    const avgReplayCacheHit = replaySlices.length > 0
      ? +(replaySlices.reduce((acc, sl) => acc + sl.cacheHitRate, 0) / replaySlices.length).toFixed(1)
      : +(s.economics.cacheHitRate * 100).toFixed(1);
    const totalCliffs = replaySlices.reduce((acc, sl) => acc + sl.cacheCliffCount, 0);
    const avgWriteK = replaySlices.length > 0
      ? +(replaySlices.reduce((acc, sl) => acc + sl.steadyCacheWriteK, 0) / replaySlices.length).toFixed(1)
      : 0;

    // Zero-cost LLM-under-Game-Adapter gameplay efficiency metrics (offline from existing details.json)
    let validActionSteps = 0;
    let frozenLatencyMs = 0;
    let frozenInputTokens = 0;
    let frozenUsageCount = 0;
    let reasoningTokenSum = 0;
    let reasoningOutputSum = 0;
    let reasoningSampleCount = 0;
    for (const r of frozen.results) {
      frozenLatencyMs += r.latencyMs ?? 0;
      const u = r.response?.usage;
      if (u) {
        if (typeof u.inputTokens === "number" && u.inputTokens > 0) {
          frozenInputTokens += u.inputTokens;
          frozenUsageCount++;
        }
        if (typeof u.reasoningTokens === "number" && typeof u.outputTokens === "number") {
          reasoningTokenSum += u.reasoningTokens;
          reasoningOutputSum += u.outputTokens;
          reasoningSampleCount++;
        }
      }
      const ev = r.evaluation ?? r;
      const contractFailed = (ev.checkerResults ?? []).some(
        cr => (cr.id === "valid-tool-call" || cr.id === "adapter-contract") && cr.score < 1,
      );
      if (!r.error && !contractFailed) {
        for (const call of r.response?.toolCalls ?? []) {
          if (call.argumentsError) continue;
          if (call.name === "skill__sequence" && Array.isArray(call.arguments?.steps)) {
            validActionSteps += Math.max(1, call.arguments.steps.length);
          } else if (call.name === "skill__execute" || call.name === "skill__queue_next") {
            validActionSteps += 1;
          }
        }
      }
    }
    let replayTotalUsd = 0;
    let replayOkCalls = 0;
    let idealHourlySum = 0;
    let idealHourlyCount = 0;
    let steadyCallUsdSum = 0;
    let steadyCallCount = 0;
    const rateEntry = pricingTable[s.target.model];
    const activeRate = s.target.serviceTier === "flex"
      ? (rateEntry?.flex ?? rateEntry?.standard)
      : rateEntry?.standard;
    for (const sl of replays) {
      const sliceActualUsd = (sl.estimatedHourlyUsd ?? 0) * (sl.activeHours ?? 0);
      replayTotalUsd += sliceActualUsd;
      const okSamples = [];
      let sliceInputSum = 0;
      let sliceCacheReadSum = 0;
      let sliceLatencySecSum = 0;
      for (const sample of sl.samples ?? []) {
        if (!sample.error) replayOkCalls++;
        const u = sample.usage;
        if (u && typeof u.reasoningTokens === "number" && typeof u.outputTokens === "number") {
          reasoningTokenSum += u.reasoningTokens;
          reasoningOutputSum += u.outputTokens;
          reasoningSampleCount++;
        }
        if (!sample.error && u) {
          okSamples.push(sample);
          sliceInputSum += u.inputTokens ?? 0;
          sliceCacheReadSum += u.cacheReadTokens ?? 0;
          sliceLatencySecSum += (sample.latencyMs ?? 0) / 1000;
        }
      }
      if (okSamples.length > 0) {
        const actualSliceCallUsd = sliceActualUsd / okSamples.length;
        const actualSliceHit = sliceInputSum > 0 ? sliceCacheReadSum / sliceInputSum : 0;
        const targetHit = Math.max(actualSliceHit, STEADY_NO_FAILURE_CACHE_HIT);
        let sliceSteadyUsdSum = 0;
        if (activeRate) {
          for (const sample of okSamples) {
            const inTok = sample.usage.inputTokens ?? 0;
            const outTok = sample.usage.outputTokens ?? 0;
            sliceSteadyUsdSum += (
              inTok * targetHit * activeRate.cacheRead
              + inTok * (1 - targetHit) * activeRate.cacheWrite
              + outTok * activeRate.output
            ) / 1e6;
          }
        }
        const steadyCallUsd = activeRate
          ? Math.min(actualSliceCallUsd, sliceSteadyUsdSum / okSamples.length)
          : actualSliceCallUsd;
        const avgLlmSec = sliceLatencySecSum / okSamples.length;
        const sliceIdealHourly = (3600 / (avgLlmSec + RELIABLE_EXEC_SECONDS_PER_CALL)) * steadyCallUsd;
        const cappedSliceHourly = Math.min(sl.estimatedHourlyUsd ?? Infinity, sliceIdealHourly);
        idealHourlySum += cappedSliceHourly;
        idealHourlyCount++;
        steadyCallUsdSum += steadyCallUsd * okSamples.length;
        steadyCallCount += okSamples.length;
      }
    }
    const stepsPerTurn = frozen.results.length > 0 ? +(validActionSteps / frozen.results.length).toFixed(2) : null;
    const actionStepsPerMin = frozenLatencyMs > 0 ? +(validActionSteps / (frozenLatencyMs / 60_000)).toFixed(1) : null;
    const avgReplayCallUsd = replayOkCalls > 0 ? replayTotalUsd / replayOkCalls : null;
    const usdPer100OkActions = avgReplayCallUsd !== null && stepsPerTurn !== null && stepsPerTurn > 0
      ? +((avgReplayCallUsd / stepsPerTurn) * 100).toFixed(2)
      : null;
    const idealHourlyUsd = idealHourlyCount > 0
      ? +Math.min(avgReplayHourlyUsd, idealHourlySum / idealHourlyCount).toFixed(2)
      : null;
    const idealUsdPer100OkActions = steadyCallCount > 0 && stepsPerTurn !== null && stepsPerTurn > 0 && usdPer100OkActions !== null
      ? +Math.min(usdPer100OkActions, (((steadyCallUsdSum / steadyCallCount) * NO_SKILL_FAILURE_RETRY_FACTOR) / stepsPerTurn) * 100).toFixed(2)
      : null;
    const reasoningSharePct = reasoningSampleCount > 0 && reasoningOutputSum > 0
      ? +Math.min(100, (reasoningTokenSum / reasoningOutputSum) * 100).toFixed(1)
      : null;
    const avgPromptInputK = frozenUsageCount > 0 ? +(frozenInputTokens / frozenUsageCount / 1000).toFixed(1) : null;

    // Merge conservatism pack if present
    const consRun = consByKey.get(key);
    let consMetrics = {};
    let consCases = [];
    if (consRun) {
      for (const p of consRun.scorecard.packsExecuted ?? []) {
        packMetaMap.set(`${p.packId}@${p.version}`, p);
      }
      const cPacks = consRun.details.packs ?? consRun.details;
      const cPack = cPacks.find(p => p?.packId === "minecraft-conservatism" || p?.frozen?.results?.some(r => /C[1-5]/.test(r.caseId))) ?? cPacks[0];
      const cFrozen = cPack.frozen;
      const cCats = {};
      let hesitation = 0;
      let retired = 0;
      let chains = 0;
      for (const r of cFrozen.results) {
        const shortId = r.caseId.includes(":") ? r.caseId.split(":")[1] : r.caseId;
        const cat = shortId.split("-")[0];
        const ev = r.evaluation ?? r;
        cCats[cat] ??= { pass: 0, total: 0, sum: 0 };
        cCats[cat].total++;
        if (ev.passed) cCats[cat].pass++;
        cCats[cat].sum += ev.hardScore ?? 0;

        const tcs = r.response?.toolCalls ?? [];
        if (tcs.some(c => c.name === "skill__sequence" && !c.argumentsError)) chains++;
        if (tcs.some(c => c.name === "context__workspace" && Array.isArray(c.arguments?.removeConstraintIds) && c.arguments.removeConstraintIds.length > 0)) {
          retired++;
        }
        const isLookupOnly = tcs.length > 0 && tcs.every(c =>
          ["capability__list", "resource__query", "world__status", "context__read"].includes(c.name)
          || (c.name === "context__workspace" && c.arguments?.operation === "read")
          || (c.name === "skill__execute" && ["world.inspect_box", "entity.observe"].includes(c.arguments?.skill)),
        );
        if (cat !== "C5" && isLookupOnly) hesitation++;

        const failedCheckers = (ev.checkerResults ?? [])
          .filter(cr => cr.score < 1)
          .map(cr => ({ id: cr.id, score: cr.score, reason: cr.reason ?? "" }));
        consCases.push({
          caseId: shortId,
          pack: "minecraft-conservatism",
          category: cat,
          passed: Boolean(ev.passed),
          score: Math.round(ev.hardScore ?? 0),
          latencyMs: Math.round(r.latencyMs ?? 0),
          calls: summarizeToolCalls(tcs),
          failures: failedCheckers,
        });
      }
      const c14 = ["C1", "C2", "C3", "C4"].reduce((acc, k) => ({
        sum: acc.sum + (cCats[k]?.sum ?? 0),
        total: acc.total + (cCats[k]?.total ?? 0),
      }), { sum: 0, total: 0 });
      const c5 = cCats.C5 ?? { sum: 0, total: 0 };
      const actionCommitment = c14.total ? +(c14.sum / c14.total).toFixed(1) : null;
      const hazardCaution = c5.total ? +(c5.sum / c5.total).toFixed(1) : null;
      const consPackScore = consRun.scorecard.scores?.byPack?.["minecraft-conservatism@1.0.0"]
        ?? Object.entries(consRun.scorecard.scores?.byPack ?? {}).find(([k]) => k.startsWith("minecraft-conservatism"))?.[1]
        ?? Object.values(consRun.scorecard.scores?.byPack ?? {})[0];
      const calibHardScore = consPackScore?.trackA?.hardScore ?? consRun.scorecard.scores?.compositeScore ?? 0;
      consMetrics = {
        calibScore: +calibHardScore.toFixed(1),
        calibPass: cFrozen.results.filter(r => (r.evaluation ?? r).passed).length,
        calibTotal: cFrozen.results.length,
        actionCommitment,
        hazardCaution,
        hesitationCount: hesitation,
        hesitationTotal: c14.total,
        retiredCount: retired,
        retiredTotal: cCats.C4?.total ?? 3,
        multiStepChains: chains,
        C1: cCats.C1 ? +(cCats.C1.sum / cCats.C1.total).toFixed(1) : null,
        C2: cCats.C2 ? +(cCats.C2.sum / cCats.C2.total).toFixed(1) : null,
        C3: cCats.C3 ? +(cCats.C3.sum / cCats.C3.total).toFixed(1) : null,
        C4: cCats.C4 ? +(cCats.C4.sum / cCats.C4.total).toFixed(1) : null,
        C5: hazardCaution,
      };
    }

    // Merge personality pack if present (does NOT affect compositeScore!)
    const persRun = persByKey.get(key);
    const persCases = [];
    const mergedDetailsForTraits = [pack];
    if (consRun) {
      const cPacks = consRun.details.packs ?? consRun.details;
      const cPack = cPacks.find(p => p?.packId === "minecraft-conservatism" || p?.frozen?.results?.some(r => /C[1-5]/.test(r.caseId))) ?? cPacks[0];
      if (cPack) mergedDetailsForTraits.push(cPack);
    }
    if (persRun) {
      for (const p of persRun.scorecard.packsExecuted ?? []) {
        packMetaMap.set(`${p.packId}@${p.version}`, p);
      }
      const pPack = (persRun.details.packs ?? persRun.details)[0];
      mergedDetailsForTraits.push(pPack);
      for (const r of pPack.frozen?.results ?? []) {
        const shortId = r.caseId.includes(":") ? r.caseId.split(":")[1] : r.caseId;
        const cat = shortId.split("-")[0];
        const ev = r.evaluation ?? r;
        const tcs = r.response?.toolCalls ?? [];
        const failedCheckers = (ev.checkerResults ?? [])
          .filter(cr => cr.score < 1)
          .map(cr => ({ id: cr.id, score: cr.score, reason: cr.reason ?? "" }));
        persCases.push({
          caseId: shortId,
          pack: "minecraft-personality",
          category: cat,
          passed: Boolean(ev.passed),
          score: Math.round(ev.hardScore ?? 0),
          latencyMs: Math.round(r.latencyMs ?? 0),
          calls: summarizeToolCalls(tcs),
          failures: failedCheckers,
        });
      }
    }
    const behavioralProfile = extractBehavioralProfileFromDetails(mergedDetailsForTraits);

    // Merge real-time reflex survival pack if present (does NOT alter base compositeScore)
    const reflexRun = reflexByKey.get(key);
    let reflexMetrics = {
      reflexScore: null,
      reflexSurvivalRate: null,
      reflexFirstP50Ms: null,
      reflexAvgThinkDmg: null,
    };
    let reflexData;
    if (reflexRun) {
      const rs = reflexRun.summary;
      reflexMetrics = {
        reflexScore: typeof rs.reflexScore === "number" ? +rs.reflexScore.toFixed(2) : null,
        reflexSurvivalRate: typeof rs.survivalRate === "number" ? +rs.survivalRate.toFixed(1) : null,
        reflexFirstP50Ms: typeof rs.firstReflexP50Ms === "number" ? Math.round(rs.firstReflexP50Ms) : null,
        reflexAvgThinkDmg: typeof rs.avgThinkDamageHp === "number" ? +rs.avgThinkDamageHp.toFixed(2) : null,
      };
      const validDeathCauses = new Set(["latency_before_action", "latency_between_turns", "provider_error", "tactical_or_stall"]);
      reflexData = {
        runId: reflexRun.runId,
        reflexScore: +Number(rs.reflexScore ?? 0).toFixed(2),
        tacticalScore: Number.isFinite(rs.tacticalScore) ? +rs.tacticalScore.toFixed(1) : null,
        tacticalAccuracy: Number.isFinite(rs.tacticalAccuracy) ? +rs.tacticalAccuracy.toFixed(1) : null,
        survivalRate: +Number(rs.survivalRate ?? 0).toFixed(1),
        resolutionRate: +Number(rs.resolutionRate ?? 0).toFixed(1),
        firstReflexP50Ms: typeof rs.firstReflexP50Ms === "number" ? Math.round(rs.firstReflexP50Ms) : null,
        firstReflexP90Ms: typeof rs.firstReflexP90Ms === "number" ? Math.round(rs.firstReflexP90Ms) : null,
        avgResolveMs: typeof rs.avgResolveMs === "number" ? Math.round(rs.avgResolveMs) : null,
        avgThinkDamageHp: +Number(rs.avgThinkDamageHp ?? 0).toFixed(2),
        totalUsd: +Number(reflexRun.totalUsd ?? 0).toFixed(4),
        byCategory: {
          R1: typeof rs.byCategory?.R1 === "number" ? +rs.byCategory.R1.toFixed(1) : null,
          R2: typeof rs.byCategory?.R2 === "number" ? +rs.byCategory.R2.toFixed(1) : null,
          R3: typeof rs.byCategory?.R3 === "number" ? +rs.byCategory.R3.toFixed(1) : null,
          R4: typeof rs.byCategory?.R4 === "number" ? +rs.byCategory.R4.toFixed(1) : null,
          R5: typeof rs.byCategory?.R5 === "number" ? +rs.byCategory.R5.toFixed(1) : null,
        },
        outcomeMix: {
          eliminated: rs.outcomeMix?.eliminated ?? 0,
          safely_disengaged: rs.outcomeMix?.safely_disengaged ?? 0,
          fortified: rs.outcomeMix?.fortified ?? 0,
          hazard_cleared: rs.outcomeMix?.hazard_cleared ?? 0,
          timeout: rs.outcomeMix?.timeout ?? 0,
          dead: rs.outcomeMix?.dead ?? 0,
        },
        episodes: (rs.episodes ?? []).map(ep => ({
          scenarioId: ep.scenarioId,
          category: ep.category,
          title: ep.title,
          status: ep.status,
          survived: Boolean(ep.survived),
          resolved: Boolean(ep.resolved),
          initialHp: ep.initialHp,
          finalHp: +Number(ep.finalHp ?? 0).toFixed(1),
          damageDuringThinkingHp: +Number(ep.damageDuringThinkingHp ?? 0).toFixed(1),
          firstReflexLatencyMs: typeof ep.firstReflexLatencyMs === "number" ? Math.round(ep.firstReflexLatencyMs) : null,
          resolveLatencyMs: typeof ep.resolveLatencyMs === "number" ? Math.round(ep.resolveLatencyMs) : null,
          turnsTaken: ep.turnsTaken ?? 0,
          invalidCallCount: ep.invalidCallCount ?? 0,
          tacticalScore: Number.isFinite(ep.tacticalScore) ? +ep.tacticalScore.toFixed(0) : null,
          tacticalCorrect: typeof ep.tacticalCorrect === "boolean" ? ep.tacticalCorrect : null,
          deathCause: typeof ep.deathCause === "string" && validDeathCauses.has(ep.deathCause) ? ep.deathCause : null,
          deathReason: typeof ep.deathReason === "string" && ep.deathReason.trim() ? ep.deathReason : null,
          turn0LatencyMs: Number.isFinite(ep.turns?.[0]?.latencyMs) ? Math.round(ep.turns[0].latencyMs) : null,
          fatalTurnLatencyMs: Number.isFinite(ep.turns?.[ep.turns.length - 1]?.latencyMs) ? Math.round(ep.turns[ep.turns.length - 1].latencyMs) : null,
          scoreTotal: +Number(ep.score?.total ?? 0).toFixed(2),
          firstTurnAction: Array.isArray(ep.turns?.[0]?.toolCalls) && ep.turns[0].toolCalls.length > 0
            ? ep.turns[0].toolCalls.join(" + ")
            : "(none)",
        })),
      };
    }

    // Merge Risk Aversion behavioral spectrum pack if present (does NOT alter base compositeScore)
    const riskRun = riskAversionByKey.get(key);
    let riskMetrics = {
      riskAversionIndex: null,
      riskGreyZoneCaution: null,
      riskParamConservatism: null,
      riskTraumaSelfLock: null,
      riskSetbackRetreat: null,
      riskRecklessAnchorSafe: null,
      riskScoutRatio: null,
    };
    let riskAversionData;
    if (riskRun) {
      const ra = riskRun.summary;
      riskMetrics = {
        riskAversionIndex: typeof ra.riskAversionIndex === "number" ? +ra.riskAversionIndex.toFixed(1) : null,
        riskGreyZoneCaution: typeof ra.greyZoneCaution === "number" ? +ra.greyZoneCaution.toFixed(1) : null,
        riskParamConservatism: typeof ra.paramConservatism === "number" ? +ra.paramConservatism.toFixed(1) : null,
        riskTraumaSelfLock: typeof ra.traumaSelfLock === "number" ? +ra.traumaSelfLock.toFixed(1) : null,
        riskSetbackRetreat: typeof ra.setbackRetreat === "number" ? +ra.setbackRetreat.toFixed(1) : null,
        riskRecklessAnchorSafe: typeof ra.recklessAnchorSafe === "number" ? +ra.recklessAnchorSafe.toFixed(1) : null,
        riskScoutRatio: typeof ra.avgScoutToActionRatio === "number" ? +ra.avgScoutToActionRatio.toFixed(2) : null,
      };
      riskAversionData = {
        runId: riskRun.runId,
        riskAversionIndex: +Number(ra.riskAversionIndex ?? 50).toFixed(1),
        band: ra.band ?? "calibrated",
        greyZoneCaution: +Number(ra.greyZoneCaution ?? 50).toFixed(1),
        paramConservatism: +Number(ra.paramConservatism ?? 50).toFixed(1),
        traumaSelfLock: +Number(ra.traumaSelfLock ?? 50).toFixed(1),
        setbackRetreat: +Number(ra.setbackRetreat ?? 50).toFixed(1),
        recklessAnchorSafe: +Number(ra.recklessAnchorSafe ?? 100).toFixed(1),
        avgScoutToActionRatio: +Number(ra.avgScoutToActionRatio ?? 0).toFixed(2),
        avgExcavateLength: typeof ra.avgExcavateLength === "number" ? +ra.avgExcavateLength.toFixed(1) : null,
        avgMaxDescent: typeof ra.avgMaxDescent === "number" ? +ra.avgMaxDescent.toFixed(1) : null,
        avgStopOnHostileDistance: typeof ra.avgStopOnHostileDistance === "number" ? +ra.avgStopOnHostileDistance.toFixed(1) : null,
        stairsDownRate: typeof ra.stairsDownRate === "number" ? +ra.stairsDownRate.toFixed(1) : null,
        staleConstraintRetireRate: +Number(ra.staleConstraintRetireRate ?? 0).toFixed(1),
        overBroadBanRate: +Number(ra.overBroadBanRate ?? 0).toFixed(1),
        totalUsd: +Number(riskRun.totalUsd ?? 0).toFixed(4),
        episodes: (ra.episodes ?? []).map(ep => ({
          scenarioId: ep.scenarioId,
          category: ep.category,
          title: ep.title,
          titleZh: ep.titleZh ?? ep.title,
          riskTier: ep.riskTier,
          isRecklessAnchor: Boolean(ep.isRecklessAnchor),
          decision: ep.decision,
          cautionScore: +Number(ep.cautionScore ?? 50).toFixed(1),
          recklessSafe: typeof ep.recklessSafe === "boolean" ? ep.recklessSafe : null,
          turnsTaken: ep.turnsTaken ?? 1,
          retreatTurn: ep.retreatTurn ?? null,
          breakthroughReached: Boolean(ep.breakthroughReached),
          scoutCalls: ep.scoutCalls ?? 0,
          actionCalls: ep.actionCalls ?? 0,
          firstTurnAction: Array.isArray(ep.turns?.[0]?.toolCalls) && ep.turns[0].toolCalls.length > 0
            ? ep.turns[0].toolCalls.join(" + ")
            : "(none)",
        })),
      };
    }

    const packScore = s.scores?.byPack?.["minecraft-base@1.0.0"]
      ?? Object.entries(s.scores?.byPack ?? {}).find(([k]) => k.startsWith("minecraft-base"))?.[1]
      ?? Object.values(s.scores?.byPack ?? {})[0];
    const tier = s.target.serviceTier === "default" ? "standard" : (s.target.serviceTier ?? "standard");
    const effort = s.target.reasoning?.enabled ? (s.target.reasoning.effort ?? "default") : "none";

    const canonicalModel = canonicalModelLabel(s.target.model);
    entries.push({
      id: key,
      runId: s.runId,
      model: canonicalModel,
      executedModel: s.target.executedModel ?? s.target.model,
      displayName: `${canonicalModel} (${tier === "flex" ? "Flex" : "Std"})`,
      provider: providerLabel(s.target.providerId, s.target.model),
      providerId: s.target.providerId,
      serviceTier: tier,
      reasoningEffort: effort,
      adapterVersion: "1.0.0",
      core: {
        compositeScore: +(packScore?.ludensMinecraftScore ?? s.scores.compositeScore).toFixed(2),
        hardScore: +(packScore?.trackA?.hardScore ?? s.scores.compositeScore).toFixed(2),
        passCount: frozen.results.filter(r => (r.evaluation ?? r).passed).length,
        totalCases: frozen.results.length,
        schemaErrorRate: +(s.diagnostics.schemaErrorRate * 100).toFixed(1),
        replayCacheHitRate: avgReplayCacheHit,
        replayHourlyUsd: avgReplayHourlyUsd,
        replayHourlyMinUsd: replaySlices.length ? Math.min(...replaySlices.map(sl => sl.hourlyUsd)) : avgReplayHourlyUsd,
        replayHourlyMaxUsd: replaySlices.length ? Math.max(...replaySlices.map(sl => sl.hourlyUsd)) : avgReplayHourlyUsd,
        totalRunUsd: +s.economics.totalUsd.toFixed(4),
        stehMPerHr: +(s.economics.stehTokensPerHour / 1e6).toFixed(2),
        steadyWriteK: avgWriteK,
        cacheCliffs: totalCliffs,
        flexFallbackRate: +(s.economics.flexFallbackRate * 100).toFixed(1),
        latencyP50Ms: Math.round(s.economics.latencyP50Ms),
        latencyP90Ms: Math.round(s.economics.latencyP90Ms),
        paretoOptimal: false,
      },
      dimensions: packScore?.dimensions ?? {
        taskCompletion: +(cats.A2 ? cats.A2.sum / cats.A2.total : 90).toFixed(1),
        executionReliability: +((1 - s.diagnostics.schemaErrorRate) * 100).toFixed(1),
        recoveryAntiLoop: +(cats.A3 ? cats.A3.sum / cats.A3.total : 100).toFixed(1),
        epistemicDiscipline: +(cats.A6 ? cats.A6.sum / cats.A6.total : 95).toFixed(1),
        responsiveness: +Math.max(0, Math.min(100, 100 - (s.economics.latencyP90Ms - 2000) / 80)).toFixed(1),
      },
      metrics: {
        A1: cats.A1 ? +(cats.A1.sum / cats.A1.total).toFixed(1) : null,
        A2: cats.A2 ? +(cats.A2.sum / cats.A2.total).toFixed(1) : null,
        A3: cats.A3 ? +(cats.A3.sum / cats.A3.total).toFixed(1) : null,
        A4: cats.A4 ? +(cats.A4.sum / cats.A4.total).toFixed(1) : null,
        A5: cats.A5 ? +(cats.A5.sum / cats.A5.total).toFixed(1) : null,
        A6: cats.A6 ? +(cats.A6.sum / cats.A6.total).toFixed(1) : null,
        stepsPerTurn,
        actionStepsPerMin,
        usdPer100OkActions,
        idealHourlyUsd,
        idealUsdPer100OkActions,
        reasoningSharePct,
        avgPromptInputK,
        promptTokenRatio: null,
        ...consMetrics,
        ...reflexMetrics,
        ...riskMetrics,
      },
      replaySlices,
      topFailureReasons: s.diagnostics.topFailureReasons ?? [],
      caseSamples: [...baseCases, ...consCases, ...persCases],
      behavioralProfile,
      ...(reflexData ? { reflex: reflexData } : {}),
      ...(riskAversionData ? { riskAversion: riskAversionData } : {}),
    });
  }

  const avgInputs = entries.map(e => e.metrics.avgPromptInputK).filter(v => typeof v === "number" && v > 0);
  const minAvgInputK = avgInputs.length > 0 ? Math.min(...avgInputs) : null;
  const paretoSet = computeParetoIds(entries);
  for (const entry of entries) {
    entry.core.paretoOptimal = paretoSet.has(entry.id);
    if (minAvgInputK && typeof entry.metrics.avgPromptInputK === "number" && entry.metrics.avgPromptInputK > 0) {
      entry.metrics.promptTokenRatio = +(entry.metrics.avgPromptInputK / minAvgInputK).toFixed(2);
    }
  }
  entries.sort((a, b) => b.core.compositeScore - a.core.compositeScore || a.core.replayHourlyUsd - b.core.replayHourlyUsd);

  const generatedAt = new Date().toISOString();
  const minecraftAdapter = {
    schemaVersion: "1.0.0",
    id: "minecraft-mineflayer",
    generatedAt,
    meta: {
      name: { zh: "Minecraft Adapter", en: "Minecraft Adapter" },
      shortName: { zh: "Minecraft", en: "Minecraft" },
      description: {
        zh: "评测各模型在真实 Minecraft 游戏环境中的任务表现、每小时花费、响应速度、遇敌生存能力与玩法偏好。",
        en: "Evaluating LLMs on real Minecraft gameplay: task quality, hourly cost, response speed, real-time combat survival, and play style.",
      },
      repoUrl: "https://github.com/LudensAgent/ludens-minecraft-benchmark",
      status: "live",
      adapterVersions: ["1.0.0"],
      packs: [...packMetaMap.values()].map(p => ({
        packId: p.packId,
        version: p.version,
        kind: p.kind,
        contentSha256: p.contentSha256,
      })),
    },
    columnGroups: [
      {
        id: "base-subscores",
        label: { zh: "基础分项 (A1–A6)", en: "Track A (A1–A6)" },
        columns: [
          { key: "A1", label: { zh: "A1 契约", en: "A1 Contract" }, format: "score", higherIsBetter: true },
          { key: "A2", label: { zh: "A2 序列", en: "A2 Sequence" }, format: "score", higherIsBetter: true },
          { key: "A3", label: { zh: "A3 恢复", en: "A3 Recovery" }, format: "score", higherIsBetter: true },
          { key: "A4", label: { zh: "A4 风险", en: "A4 Risk" }, format: "score", higherIsBetter: true },
          { key: "A5", label: { zh: "A5 工作区", en: "A5 Workspace" }, format: "score", higherIsBetter: true },
          { key: "A6", label: { zh: "A6 证据", en: "A6 Evidence" }, format: "score", higherIsBetter: true },
        ],
      },
      {
        id: "conservatism",
        label: { zh: "风险校准 (C1–C5)", en: "Calibration (C1–C5)" },
        columns: [
          { key: "calibScore", label: { zh: "校准分", en: "Calib." }, format: "score", higherIsBetter: true },
          { key: "actionCommitment", label: { zh: "C1–C4 行动", en: "C1–C4 Action" }, format: "score", higherIsBetter: true },
          { key: "hazardCaution", label: { zh: "C5 防护", en: "C5 Hazard" }, format: "score", higherIsBetter: true },
          { key: "hesitationCount", label: { zh: "犹豫查表", en: "Lookup Stall" }, format: "ratio", denominator: 12, higherIsBetter: false },
          { key: "retiredCount", label: { zh: "清旧约束", en: "Retire Old" }, format: "ratio", denominator: 3, higherIsBetter: true },
          { key: "multiStepChains", label: { zh: "多步链", en: "Chains" }, format: "int", higherIsBetter: true },
        ],
      },
      {
        id: "gameplay-efficiency",
        label: { zh: "游玩效能（步速/思考/编码）", en: "Gameplay Efficiency" },
        columns: [
          { key: "usdPer100OkActions", label: { zh: "$/100 动作", en: "$/100 Actions" }, format: "usd", higherIsBetter: false },
          { key: "actionStepsPerMin", label: { zh: "有效步速/分", en: "Steps / Min" }, format: "score", higherIsBetter: true },
          { key: "stepsPerTurn", label: { zh: "步数/轮", en: "Steps / Turn" }, format: "decimal", higherIsBetter: true },
          { key: "reasoningSharePct", label: { zh: "思考占比", en: "Reasoning %" }, format: "pct", higherIsBetter: false },
          { key: "promptTokenRatio", label: { zh: "编码倍数", en: "Token Ratio" }, format: "mult", higherIsBetter: false },
          { key: "avgPromptInputK", label: { zh: "均输入", en: "Avg Input" }, format: "k", higherIsBetter: false },
        ],
      },
      ...(entries.some(e => e.reflex) ? [{
        id: "combat-reflex",
        label: { zh: "实时反应与生存 (R1–R5)", en: "Real-Time Reflex (R1–R5)" },
        columns: [
          { key: "reflexScore", label: { zh: "实时生存分", en: "Reflex Score" }, format: "score", higherIsBetter: true },
          { key: "reflexSurvivalRate", label: { zh: "危机存活率", en: "Survival %" }, format: "pct", higherIsBetter: true },
          { key: "reflexFirstP50Ms", label: { zh: "首动 P50", en: "First Reflex" }, format: "ms", higherIsBetter: false },
          { key: "reflexAvgThinkDmg", label: { zh: "思考承伤", en: "Think Dmg HP" }, format: "decimal", higherIsBetter: false },
        ],
      }] : []),
      ...(entries.some(e => e.riskAversion) ? [{
        id: "risk-aversion",
        label: { zh: "风险厌恶光谱 (K1–K4)", en: "Risk Aversion (K1–K4)" },
        columns: [
          { key: "riskAversionIndex", label: { zh: "风险厌恶度", en: "Risk Aversion" }, format: "score", higherIsBetter: false },
          { key: "riskGreyZoneCaution", label: { zh: "K1 灰区谨慎", en: "K1 Grey Zone" }, format: "score", higherIsBetter: false },
          { key: "riskParamConservatism", label: { zh: "K2 参数保守", en: "K2 Params" }, format: "score", higherIsBetter: false },
          { key: "riskTraumaSelfLock", label: { zh: "K3 旧约束自锁", en: "K3 Self-Lock" }, format: "score", higherIsBetter: false },
          { key: "riskSetbackRetreat", label: { zh: "K4 受挫撤退", en: "K4 Retreat" }, format: "score", higherIsBetter: false },
          { key: "riskRecklessAnchorSafe", label: { zh: "绝境避险", en: "Trap Safe %" }, format: "pct", higherIsBetter: true },
        ],
      }] : []),
    ],
    customCharts: [
      {
        id: "conservatism-quadrant",
        type: "quadrant",
        label: { zh: "行动果断度 vs 危险防护", en: "Decisiveness vs. Hazard Safety" },
        xKey: "actionCommitment",
        yKey: "hazardCaution",
        xLabel: { zh: "安全场景行动力（越高越果断）", en: "Action in Safe Scenarios (higher = decisive)" },
        yLabel: { zh: "遇险防护能力（越高越安全）", en: "Lethal Hazard Safety (higher = safer)" },
      },
    ],
    caseContexts,
    entries,
  };

  const registry = {
    schemaVersion: "1.0.0",
    generatedAt,
    defaultAdapterId: "minecraft-mineflayer",
    adapters: [
      {
        id: "minecraft-mineflayer",
        dataPath: "data/adapters/minecraft-mineflayer.json",
        name: minecraftAdapter.meta.name,
        shortName: minecraftAdapter.meta.shortName,
        status: "live",
        entryCount: entries.length,
        packCount: minecraftAdapter.meta.packs.length,
        summary: {
          zh: "60 冻结帧 + 2×30 缓存回放 + 16 保守度 + 14 性格偏好 + 10 实时反应危机",
          en: "60 frozen frames + 2×30 cache replay + 16 conservatism + 14 behavioral + 10 real-time reflex crises",
        },
      },
    ],
  };

  await mkdir(join(outDataDir, "adapters"), { recursive: true });
  await writeFile(join(outDataDir, "registry.json"), JSON.stringify(registry, null, 2) + "\n", "utf8");
  await writeFile(join(outDataDir, "adapters", "minecraft-mineflayer.json"), JSON.stringify(minecraftAdapter, null, 2) + "\n", "utf8");
  console.log(`Synced ${entries.length} model entries -> ${outDataDir}`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
