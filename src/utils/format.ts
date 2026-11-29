import type { MetricColumnDef, ModelEntry } from "../types";

const FALLBACK_PALETTE = ["var(--accent)", "var(--emerald)", "var(--lavender)", "var(--coral)", "var(--gold)", "var(--sky)"];

export function modelColor(entry: Pick<ModelEntry, "model" | "serviceTier" | "provider">): string {
  if (/astra/i.test(entry.model)) return "var(--accent)";
  if (/terra/i.test(entry.model) && entry.serviceTier === "flex") return "var(--emerald)";
  if (/terra/i.test(entry.model)) return "var(--coral)";
  if (/luna/i.test(entry.model)) return "var(--lavender)";
  if (/deepseek/i.test(entry.model) || /deepseek/i.test(entry.provider)) return "var(--gold)";
  if (/fable-5-2/i.test(entry.model)) return "#4F46E5";
  if (/fable-5-1/i.test(entry.model)) return "#9333EA";
  if (/opus-5-5/i.test(entry.model)) return "#0D9488";
  if (/sonnet-5-5/i.test(entry.model)) return "#E11D48";
  if (/haiku-5-5/i.test(entry.model)) return "#0284C7";
  if (/gemini-3\.8-flash/i.test(entry.model)) return "#2563EB";
  if (/gemini-3\.5-flash/i.test(entry.model)) return "#0369A1";
  if (/gemini-3\.1-pro/i.test(entry.model)) return "#0891B2";
  if (/gemini-4-carbon/i.test(entry.model)) return "#1D4ED8";
  if (/gemini-4-argon/i.test(entry.model)) return "#0EA5E9";
  if (/gemini-4-neon/i.test(entry.model)) return "#7C3AED";
  if (/gemini-4-hydrogen/i.test(entry.model)) return "#059669";
  let hash = 0;
  const key = `${entry.provider}:${entry.model}:${entry.serviceTier}`;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length] ?? "var(--sky)";
}

export function formatMetric(value: number | null | undefined, format: MetricColumnDef["format"], denominator?: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  switch (format) {
    case "score": return value.toFixed(1);
    case "pct": return `${value.toFixed(1)}%`;
    case "usd": return `$${value.toFixed(2)}`;
    case "ms": return `${(value / 1000).toFixed(2)}s`;
    case "int": return String(Math.round(value));
    case "ratio": return denominator ? `${Math.round(value)}/${denominator}` : String(Math.round(value));
    case "decimal": return value.toFixed(2);
    case "mult": return `${value.toFixed(2)}×`;
    case "k": return `${value.toFixed(1)}k`;
  }
}

export function formatLatencySec(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`;
}

export function shortModelLabel(entry: ModelEntry): string {
  const short = entry.model
    .replace(/^gpt-/, "")
    .replace(/^claude-/, "")
    .replace(/^gemini-/, "gem-")
    .replace(/-preview$/i, "")
    .replace(/^DeepSeek-/i, "DS-");
  return `${short} (${entry.serviceTier === "flex" ? "flex" : "std"})`;
}
