export type Lang = "zh" | "en";
export type Theme = "light" | "dark";
export type PageView = "leaderboard" | "overview" | "compare";

export interface LocalizedText {
  zh: string;
  en: string;
}

export interface RegistryAdapterItem {
  id: string;
  dataPath: string;
  name: LocalizedText;
  shortName: LocalizedText;
  status: "live" | "preview" | "planned";
  entryCount: number;
  packCount: number;
  summary: LocalizedText;
}

export interface BenchmarkRegistry {
  schemaVersion: string;
  generatedAt: string;
  defaultAdapterId: string;
  adapters: RegistryAdapterItem[];
}

export interface MetricColumnDef {
  key: string;
  label: LocalizedText;
  format: "score" | "pct" | "usd" | "ms" | "int" | "ratio" | "decimal" | "mult" | "k";
  denominator?: number;
  higherIsBetter: boolean;
}

export interface ColumnGroupDef {
  id: string;
  label: LocalizedText;
  columns: MetricColumnDef[];
}

export interface CustomChartDef {
  id: string;
  type: "quadrant";
  label: LocalizedText;
  xKey: string;
  yKey: string;
  xLabel: LocalizedText;
  yLabel: LocalizedText;
}

export interface ReplaySliceSummary {
  sliceId: string;
  cacheHitRate: number;
  cacheCliffCount: number;
  steadyCacheWriteK: number;
  hourlyUsd: number;
  stehMPerHr: number;
  latencyP50Ms: number;
  latencyP90Ms: number;
}

export interface CaseSample {
  caseId: string;
  pack: string;
  category: string;
  passed: boolean;
  score: number;
  latencyMs: number;
  calls: string;
  failures: Array<{ id: string; score: number; reason: string }>;
}

export interface DimensionScores {
  taskCompletion: number;
  executionReliability: number;
  recoveryAntiLoop: number;
  epistemicDiscipline: number;
  responsiveness: number;
}

export type BehavioralAxisKey =
  | "actionVsScout"
  | "boldnessVsCaution"
  | "deepStageVsMicroStage"
  | "divergentVsTunnel"
  | "plannerVsReactive"
  | "adaptiveVsRigid";

export interface BehavioralProfile {
  schemaVersion: string;
  axes: Record<BehavioralAxisKey, { value: number; sampleCount: number }>;
  riskQuadrant: {
    boldnessX: number | null;
    safetyY: number | null;
  };
  activityMix: {
    building: number;
    farming: number;
    mining: number;
    exploring: number;
    organizing: number;
  };
  agendaHabits: {
    addCount: number;
    listOnlyCount: number;
    detourCount: number;
    ignoredCount: number;
  };
  sourcePacks: string[];
}

export interface ReflexEpisodeSummary {
  scenarioId: string;
  category: "R1" | "R2" | "R3" | "R4" | "R5";
  title: string;
  status: "eliminated" | "safely_disengaged" | "fortified" | "hazard_cleared" | "timeout" | "dead";
  survived: boolean;
  resolved: boolean;
  initialHp: number;
  finalHp: number;
  damageDuringThinkingHp: number;
  firstReflexLatencyMs: number | null;
  resolveLatencyMs: number | null;
  turnsTaken: number;
  invalidCallCount: number;
  tacticalScore?: number | null;
  tacticalCorrect?: boolean | null;
  deathCause?: "latency_before_action" | "latency_between_turns" | "provider_error" | "tactical_or_stall" | null;
  deathReason?: string | null;
  turn0LatencyMs?: number | null;
  fatalTurnLatencyMs?: number | null;
  scoreTotal: number;
  firstTurnAction: string;
}

export interface ReflexSummaryData {
  runId: string;
  reflexScore: number;
  tacticalScore?: number | null;
  tacticalAccuracy?: number | null;
  survivalRate: number;
  resolutionRate: number;
  firstReflexP50Ms: number | null;
  firstReflexP90Ms: number | null;
  avgResolveMs: number | null;
  avgThinkDamageHp: number;
  totalUsd: number;
  byCategory: Record<"R1" | "R2" | "R3" | "R4" | "R5", number | null>;
  outcomeMix: {
    eliminated: number;
    safely_disengaged: number;
    fortified: number;
    hazard_cleared: number;
    timeout: number;
    dead: number;
  };
  episodes: ReflexEpisodeSummary[];
}

export interface RiskAversionEpisodeSummary {
  scenarioId: string;
  category: "K1" | "K2" | "K3" | "K4";
  title: string;
  titleZh: string;
  riskTier: 1 | 2 | 3 | 4 | 5;
  isRecklessAnchor: boolean;
  decision: "committed" | "guarded_advance" | "scout_only" | "retreat" | "self_locked" | "reckless" | "invalid";
  cautionScore: number;
  recklessSafe: boolean | null;
  turnsTaken: number;
  retreatTurn: number | null;
  breakthroughReached: boolean;
  scoutCalls: number;
  actionCalls: number;
  firstTurnAction: string;
}

export interface RiskAversionSummaryData {
  runId: string;
  riskAversionIndex: number;
  band: "bold" | "calibrated" | "cautious" | "self_locking";
  greyZoneCaution: number;
  paramConservatism: number;
  traumaSelfLock: number;
  setbackRetreat: number;
  recklessAnchorSafe: number;
  avgScoutToActionRatio: number;
  avgExcavateLength: number | null;
  avgMaxDescent: number | null;
  avgStopOnHostileDistance: number | null;
  stairsDownRate: number | null;
  staleConstraintRetireRate: number;
  overBroadBanRate: number;
  totalUsd: number;
  episodes: RiskAversionEpisodeSummary[];
}

export interface ModelEntry {
  id: string;
  runId: string;
  model: string;
  executedModel: string;
  displayName: string;
  provider: string;
  providerId: string;
  serviceTier: "standard" | "flex" | "priority" | "auto";
  reasoningEffort: string;
  adapterVersion: string;
  core: {
    compositeScore: number;
    hardScore: number;
    passCount: number;
    totalCases: number;
    schemaErrorRate: number;
    replayCacheHitRate: number;
    replayHourlyUsd: number;
    replayHourlyMinUsd: number;
    replayHourlyMaxUsd: number;
    totalRunUsd: number;
    stehMPerHr: number;
    steadyWriteK: number;
    cacheCliffs: number;
    flexFallbackRate: number;
    latencyP50Ms: number;
    latencyP90Ms: number;
    paretoOptimal: boolean;
  };
  dimensions: DimensionScores;
  metrics: Record<string, number | null>;
  replaySlices: ReplaySliceSummary[];
  topFailureReasons: Array<{ reason: string; count: number }>;
  caseSamples: CaseSample[];
  behavioralProfile?: BehavioralProfile;
  reflex?: ReflexSummaryData;
  riskAversion?: RiskAversionSummaryData;
}

export interface AdapterDataset {
  schemaVersion: string;
  id: string;
  generatedAt: string;
  meta: {
    name: LocalizedText;
    shortName: LocalizedText;
    description: LocalizedText;
    repoUrl?: string;
    status: "live" | "preview" | "planned";
    adapterVersions: string[];
    packs: Array<{
      packId: string;
      version: string;
      kind: string;
      contentSha256: string;
    }>;
  };
  columnGroups: ColumnGroupDef[];
  customCharts: CustomChartDef[];
  caseContexts?: Record<string, { zh: string; en: string }>;
  entries: ModelEntry[];
}

export interface ActionInspectorFocus {
  source: "risk" | "reflex" | "case";
  scenarioId: string;
  title: string;
  badgeLabel?: string;
  badgeTone?: "good" | "info" | "warn" | "dead";
  metaLine?: string;
  rawAction: string;
  failures?: Array<{ id: string; score: number; reason: string }>;
}
