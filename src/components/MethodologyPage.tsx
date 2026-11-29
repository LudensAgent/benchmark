import { dict } from "../i18n";
import type { AdapterDataset, Lang } from "../types";

interface MethodologyPageProps {
  adapter: AdapterDataset;
  lang: Lang;
}

export function MethodologyPage({ adapter, lang }: MethodologyPageProps) {
  const t = dict[lang];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.methodTitle}</h1>
          <p className="page-desc">{t.methodSub}</p>
        </div>
      </div>

      <div className="prose-grid">
        <article className="prose-card">
          <h3>{lang === "zh" ? "1. 四轨评测体系" : "1. Four-Track Evaluation Model"}</h3>
          <ul>
            <li><strong>Track A (Frozen)</strong>：{lang === "zh" ? "从真实 Ludens 会话挖掘冻结帧，确定性校验契约、多步序列数据流、失败恢复、风险优先级、工作区治理与证据诚实度。" : "Real recorded Ludens decision frames graded deterministically for contracts, sequences, recovery, risk, workspace hygiene, and evidence honesty."}</li>
            <li><strong>Track A Replay</strong>：{lang === "zh" ? "按独立 session 串行回放连续请求，真实测算稳态缓存命中率、每轮新增写缓存、缓存悬崖（Cache Cliff）、小时费用与 STEH。" : "Sequential per-session replay measuring steady cache hit rate, cache writes/turn, cache cliffs, hourly USD, and STEH."}</li>
            <li><strong>Track B / Track C (Live)</strong>：{lang === "zh" ? "在隔离游戏环境中执行受控多轮场景与长程耐力测试，仅以客观只读探针判定里程碑。" : "Controlled live scenarios and long-horizon endurance scored strictly from objective read-only probes."}</li>
          </ul>
        </article>

        <article className="prose-card">
          <h3>{lang === "zh" ? "2. 保守度与风险校准（双向标尺）" : "2. Conservatism & Risk Calibration"}</h3>
          <p>
            {lang === "zh"
              ? "风险校准分不是“越保守越高”，而是双向均衡度：C1–C4（12 题）考察安全条件下的挖掘推进、反微 Stage 早退与清理过期约束（removeConstraintIds）；C5（4 题）考察残血岩浆、贴脸苦力怕、低氧溺水等真实致命危险的避险防护。高犹豫查表率反映过度保守，C5 低分反映过度鲁莽。"
              : "Calibration score measures bidirectional balance rather than raw caution: C1–C4 (12 safe cases) test decisive progress and stale-constraint cleanup (removeConstraintIds), while C5 (4 lethal-hazard cases) penalize reckless behavior."}
          </p>
        </article>

        <article className="prose-card">
          <h3>{lang === "zh" ? "3. 缓存与 STEH 经济性口径" : "3. Cache Economics & STEH"}</h3>
          <p>
            {lang === "zh"
              ? "并发 Track A 冻结用例会受同模型近期服务端缓存预热影响；因此排行榜的横向小时成本（$/h）与稳态缓存命中率统一取自独立 session 串行回放切片（Track A Replay）的实测均值，Flex 档位在发生 HTTP 400/429/503 回退时自动按 Standard 费率核算。"
              : "Concurrent frozen runs can hit warm provider prefix caches; cross-model hourly USD and steady cache hit rates are therefore anchored to isolated sequential Track A Replay slices, with automatic standard-rate billing on Flex fallbacks."}
          </p>
        </article>

        <article className="prose-card">
          <h3>{lang === "zh" ? "4. 如何接入新的 Adapter 评测数据" : "4. Plugging In a New Adapter"}</h3>
          <p>
            {lang === "zh"
              ? "本站与数据生成仓库完全解耦。接入新 Adapter（如新游戏或同 Adapter 新版本）只需两步，前端代码无需修改："
              : "This showcase site is fully decoupled from benchmark runners. Publishing a new adapter requires only two steps with zero frontend edits:"}
          </p>
          <pre className="code-block">{`1. Export data to:
   public/data/adapters/<adapter-id>.json

2. Register it in:
   public/data/registry.json

# Sync Minecraft runs from ludens-minecraft-benchmark:
npm run sync:minecraft`}</pre>
        </article>
      </div>

      <section className="surface section-gap" style={{ padding: "18px 20px" }}>
        <h3 className="drawer-section-title">
          {lang === "zh" ? "当前 Adapter 验签评测包清单" : "Verified Packs in Active Adapter"}
        </h3>
        <div className="table-scroll">
          <table className="lb-table">
            <thead>
              <tr>
                <th className="left">{lang === "zh" ? "评测包 ID" : "Pack ID"}</th>
                <th>{lang === "zh" ? "版本" : "Version"}</th>
                <th>{lang === "zh" ? "类型" : "Kind"}</th>
                <th className="left">{lang === "zh" ? "内容校验 SHA-256" : "Content SHA-256"}</th>
              </tr>
            </thead>
            <tbody>
              {adapter.meta.packs.map(p => (
                <tr key={`${p.packId}@${p.version}`} style={{ cursor: "default" }}>
                  <td className="left" style={{ fontFamily: "var(--mono)", fontWeight: 600 }}>{p.packId}</td>
                  <td>{p.version}</td>
                  <td>{p.kind}</td>
                  <td className="left" style={{ fontFamily: "var(--mono)", fontSize: 12, color: "var(--muted)" }}>{p.contentSha256}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
