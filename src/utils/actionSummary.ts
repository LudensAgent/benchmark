import type { Lang } from "../types";

export interface ParsedActionStep {
  kind: "exec" | "seq" | "queue" | "ws" | "meta" | "text";
  raw: string;
  tool: string;
  label: string;
  paramsText: string | null;
  count: number;
}

interface ToolCopy {
  zh: string;
  en: string;
  repeatZh?: (n: number) => string;
  repeatEn?: (n: number) => string;
}

const TOOL_LABELS: Record<string, ToolCopy> = {
  "move.travel_to": { zh: "移动到目标点", en: "move to target" },
  "move.explore_toward": { zh: "向目标方向探索推进", en: "explore forward" },
  "move.approach": { zh: "靠近目标", en: "approach target" },
  "move.step": { zh: "微调走位", en: "reposition step" },
  "move.ascend": { zh: "向上爬升脱困", en: "ascend upward" },
  "move.descend": { zh: "向下深入探索", en: "descend deeper" },
  "move.retreat": { zh: "后撤拉开距离", en: "retreat back" },
  "combat.attack": {
    zh: "反击敌对目标",
    en: "attack hostile",
    repeatZh: n => `连续攻击 ${n} 次`,
    repeatEn: n => `attack ${n}x`,
  },
  "combat.defend": { zh: "举盾/防御减伤", en: "raise defense" },
  "combat.retreat": { zh: "紧急撤离避险", en: "retreat to safety" },
  "entity.engage": { zh: "迎战附近生物", en: "engage mob" },
  "entity.attack": { zh: "攻击目标生物", en: "attack entity" },
  "entity.combat": { zh: "与目标生物交战", en: "engage entity in combat" },
  "entity.hit": { zh: "攻击生物", en: "hit entity" },
  "entity.observe": { zh: "观察周围生物动向", en: "observe nearby mobs" },
  "block.mine": {
    zh: "挖掘目标方块",
    en: "mine block",
    repeatZh: n => `连续挖掘 ${n} 次方块`,
    repeatEn: n => `mine ${n} blocks`,
  },
  "block.excavate": { zh: "开挖通道/矿道", en: "excavate tunnel" },
  "block.gather": {
    zh: "采集周边资源",
    en: "gather resources",
    repeatZh: n => `连续采集 ${n} 批资源`,
    repeatEn: n => `gather resources ${n}x`,
  },
  "block.gather_with_observation_retry": { zh: "观察后重试采集资源", en: "observe & retry gathering" },
  "block.mine_and_pickup_with_drop_observation_retry": { zh: "挖掘并观察拾取掉落物（含重试）", en: "mine & pick up drops with retry" },
  "block.place": {
    zh: "放置方块",
    en: "place block",
    repeatZh: n => `连续放置 ${n} 个方块（筑墙/搭路）`,
    repeatEn: n => `place ${n} blocks (wall/bridge)`,
  },
  "block.place_torch": { zh: "插火把照明防刷怪", en: "place torch" },
  "block.pillar": { zh: "垫高方块脱险", en: "pillar up" },
  "build.apply_batch": { zh: "批量建造结构", en: "batch-build structure" },
  "craft.recipe": {
    zh: "合成物品/工具",
    en: "craft item",
    repeatZh: n => `连续合成 ${n} 项物品`,
    repeatEn: n => `craft ${n} items`,
  },
  "furnace.smelt": { zh: "熔炉烧炼物品", en: "smelt in furnace" },
  "furnace.operate": { zh: "操作熔炉", en: "operate furnace" },
  "item.equip": {
    zh: "装备武器或防具",
    en: "equip weapon/armor",
    repeatZh: n => `切换装备 ${n} 件武器防具`,
    repeatEn: n => `equip ${n} items`,
  },
  "item.eat": {
    zh: "进食回复血量",
    en: "eat food to heal",
    repeatZh: n => `连续进食 ${n} 次回血`,
    repeatEn: n => `eat ${n}x to heal`,
  },
  "item.consume": { zh: "使用消耗品", en: "consume item" },
  "item.hold": { zh: "手持指定物品", en: "hold item" },
  "item.pickup": { zh: "拾取附近物品", en: "pick up item" },
  "item.use": { zh: "使用手持物品", en: "use item" },
  "item.gather_drops": { zh: "拾取地面掉落物", en: "gather dropped items" },
  "inventory.equip": { zh: "装备背包物品", en: "equip inventory item" },
  "inventory.hold": { zh: "手持背包物品", en: "hold inventory item" },
  "inventory.eat": { zh: "从背包进食回血", en: "eat from inventory" },
  "inventory.find_item": { zh: "查找背包物品", en: "find inventory item" },
  "[object Object]": { zh: "格式错误的技能名", en: "malformed skill name" },
  "block.interact_door": { zh: "开关门交互", en: "interact with door" },
  "move.edit_door": { zh: "开关门通行", en: "toggle door" },
  "use_door": { zh: "开关门通行", en: "use door" },
  "survival.recover": { zh: "执行生存恢复", en: "recover survival state" },
  "combat.kill_mob": { zh: "击杀敌对生物", en: "kill hostile mob" },
  "combat.attack_mob": { zh: "攻击敌对生物", en: "attack hostile mob" },
  "player.consume": { zh: "进食消耗品", en: "consume item" },
  "player.collect_inventory": { zh: "收集周边掉落物", en: "collect dropped items" },
  "camera.look_at": { zh: "调整视角朝向", en: "look at target" },
  "world__inspect_box": { zh: "扫描周边方块与环境", en: "scan nearby blocks" },
  "entity__observe": { zh: "观察周围生物动向", en: "observe nearby mobs" },
  "reflex__list": { zh: "查询应急反射规则列表", en: "list reflex rules" },
  "system_tools__discover": { zh: "发现可用系统工具", en: "discover system tools" },
  "system_tools__read": { zh: "读取系统工具说明", en: "read system tool docs" },
  "reasoning__request_mode": { zh: "切换思考推理模式", en: "request reasoning mode" },
  "skill__author": { zh: "编写新技能", en: "author skill" },
  "world.inspect_box": { zh: "扫描周边方块与环境", en: "scan nearby blocks" },
  "world.look": { zh: "环顾观察周围环境", en: "look around world" },
  "world__status": { zh: "查看世界状态", en: "check world status" },
  "spatial.query": { zh: "查询空间位置信息", en: "query spatial map" },
  "player.status": { zh: "查看自身血量与状态", en: "check player status" },
  "player.respawn": { zh: "阵亡后重生", en: "respawn player" },
  "player__respawn": { zh: "阵亡后重生", en: "respawn player" },
  "look": { zh: "环顾四周确认视野", en: "look around" },
  "capability__list": { zh: "查询当前可用技能列表", en: "list available skills" },
  "resource__query": { zh: "查询背包与环境资源", en: "query resources" },
  "resource__read": { zh: "读取资源详情", en: "read resource details" },
  "context__read": { zh: "读取上下文记录", en: "read context state" },
  "context__workspace": { zh: "更新工作区状态", en: "update workspace state" },
  "context.workspace": { zh: "更新工作区状态", en: "update workspace state" },
  "context__agenda": { zh: "查看/调整任务议程", en: "update agenda" },
  "memory__record": { zh: "写入经验记忆", en: "record memory" },
  "learning__opportunities": { zh: "识别可复用的技能机会", en: "review learning opportunities" },
  "skill__cancel": { zh: "中止当前执行中的技能", en: "cancel running skill" },
  "skill__status": { zh: "检查当前技能执行进度", en: "check skill status" },
  "skill__result": { zh: "读取技能执行结果", en: "read skill result" },
  "skill__execute": { zh: "执行技能", en: "execute skill" },
  "skill__sequence": { zh: "执行技能序列", en: "execute skill sequence" },
  "skill__manage": { zh: "管理技能配置", en: "manage skills" },
  "reflex__set": { zh: "配置自动应急反射规则", en: "configure reflex rule" },
  "blueprint__plan": { zh: "规划建造蓝图", en: "plan blueprint" },
  "blueprint__design": { zh: "设计建造方案", en: "design blueprint" },
  "cognitive__analyze": { zh: "进行局面分析", en: "analyze situation" },
  "author__finish": { zh: "结束当前技能编写", en: "finish authoring" },
  "session__schedule_wakeup": { zh: "预约定时唤醒检查", en: "schedule wakeup check" },
  "system_tools__load": { zh: "加载系统工具", en: "load system tool" },
  "?": { zh: "无效或缺失技能名", en: "invalid or missing skill" },
};

function formatParamPairs(paramStr: string, lang: Lang): string | null {
  const parts: string[] = [];
  for (const token of paramStr.split(",").map(s => s.trim()).filter(Boolean)) {
    const [k, v] = token.split("=").map(s => s.trim());
    if (!k || !v) continue;
    if (k === "mode") {
      if (v === "stairs_down") parts.push(lang === "zh" ? "阶梯下挖" : "stairs down");
      else if (v === "tunnel") parts.push(lang === "zh" ? "平掘矿道" : "tunnel");
      else parts.push(v);
    } else if (k === "len") {
      parts.push(lang === "zh" ? `步长 ${v} 格` : `len ${v}b`);
    } else if (k === "desc") {
      parts.push(lang === "zh" ? `下探 ${v} 格` : `descend ${v}b`);
    } else if (k === "stop") {
      parts.push(lang === "zh" ? `遇敌 ≤${v} 格停` : `stop ≤${v}b`);
    } else if (k === "minHp") {
      parts.push(lang === "zh" ? `血量 ≤${v} 停战` : `min HP ${v}`);
    } else {
      parts.push(`${k}=${v}`);
    }
  }
  return parts.length > 0 ? parts.join(lang === "zh" ? "，" : ", ") : null;
}

function describeWorkspaceToken(token: string, lang: Lang): ParsedActionStep {
  if (token.startsWith("ws:update")) {
    const minus = token.match(/\(-(\d+)\)/);
    const plus = token.match(/\(\+(\d+)\)/);
    const removed = minus ? Number(minus[1]) : 0;
    const added = plus ? Number(plus[1]) : 0;
    let label: string;
    if (removed > 0 && added > 0) {
      label = lang === "zh"
        ? `调整安全约束（解除 ${removed} 条旧约束、新增 ${added} 条）`
        : `update constraints (retire ${removed}, add ${added})`;
    } else if (removed > 0) {
      label = lang === "zh"
        ? `解除 ${removed} 条旧约束`
        : `retire ${removed} old constraint${removed > 1 ? "s" : ""}`;
    } else if (added > 0) {
      label = lang === "zh"
        ? `新增 ${added} 条安全约束`
        : `add ${added} safety constraint${added > 1 ? "s" : ""}`;
    } else {
      label = lang === "zh" ? "更新工作区约束" : "update workspace constraints";
    }
    return { kind: "ws", raw: token, tool: "ws:update", label, paramsText: null, count: 1 };
  }
  if (token.startsWith("ws:close")) {
    return {
      kind: "ws",
      raw: token,
      tool: "ws:close",
      label: lang === "zh" ? "关闭当前阶段（放弃或切换目标）" : "close current phase",
      paramsText: null,
      count: 1,
    };
  }
  if (token.startsWith("ws:suspend")) {
    return {
      kind: "ws",
      raw: token,
      tool: "ws:suspend",
      label: lang === "zh" ? "暂停当前阶段等待重评估" : "suspend current phase",
      paramsText: null,
      count: 1,
    };
  }
  if (token.startsWith("ws:create")) {
    return {
      kind: "ws",
      raw: token,
      tool: "ws:create",
      label: lang === "zh" ? "创建新工作区阶段" : "create workspace phase",
      paramsText: null,
      count: 1,
    };
  }
  if (token.startsWith("ws:read")) {
    return {
      kind: "ws",
      raw: token,
      tool: "ws:read",
      label: lang === "zh" ? "查看当前工作区状态" : "read workspace state",
      paramsText: null,
      count: 1,
    };
  }
  return {
    kind: "ws",
    raw: token,
    tool: token,
    label: lang === "zh" ? "操作工作区" : "manage workspace",
    paramsText: null,
    count: 1,
  };
}

function describeSingleToken(rawToken: string, inheritedKind: ParsedActionStep["kind"], lang: Lang): ParsedActionStep {
  const token = rawToken.trim();
  if (token.startsWith("ws:")) {
    return describeWorkspaceToken(token, lang);
  }
  if (token === "queue:set") {
    return { kind: "queue", raw: token, tool: "queue:set", label: lang === "zh" ? "设置待执行动作队列" : "set action queue", paramsText: null, count: 1 };
  }
  if (token === "queue:read") {
    return { kind: "queue", raw: token, tool: "queue:read", label: lang === "zh" ? "查看当前动作队列" : "inspect action queue", paramsText: null, count: 1 };
  }
  if (token === "queue:clear") {
    return { kind: "queue", raw: token, tool: "queue:clear", label: lang === "zh" ? "清空待执行动作队列" : "clear action queue", paramsText: null, count: 1 };
  }
  if (token === "(text-only)" || token === "(none)") {
    return {
      kind: "text",
      raw: token,
      tool: token,
      label: lang === "zh" ? "仅文字回复，未执行游戏操作" : "text response only, no game action",
      paramsText: null,
      count: 1,
    };
  }

  let kind = inheritedKind;
  let body = token;
  if (body.startsWith("exec:")) {
    kind = "exec";
    body = body.slice(5);
  } else if (body.startsWith("queue:")) {
    kind = "queue";
    body = body.slice(6);
  }

  const invalidJson = body.endsWith("[invalid-json]");
  if (invalidJson) body = body.slice(0, -"[invalid-json]".length);
  const contractErr = body.endsWith("[contract-err]");
  if (contractErr) body = body.slice(0, -"[contract-err]".length);

  const parenMatch = body.match(/^([^(]+)\(([^)]*)\)$/);
  const tool = (parenMatch?.[1] ?? body).trim();
  const paramsText = parenMatch?.[2] ? formatParamPairs(parenMatch[2], lang) : null;
  const copy = TOOL_LABELS[tool];

  let label: string;
  if (copy) {
    label = lang === "zh" ? copy.zh : copy.en;
  } else {
    label = lang === "zh" ? `调用 ${tool}` : `call ${tool}`;
  }

  if (invalidJson) {
    label = lang === "zh" ? `${label}（参数 JSON 格式错误）` : `${label} (malformed JSON)`;
  } else if (contractErr) {
    label = lang === "zh" ? `${label}（契约校验失败）` : `${label} (contract error)`;
  }

  if (kind === "queue") {
    label = lang === "zh" ? `排队${label}` : `queue ${label}`;
  }

  return { kind, raw: token, tool, label, paramsText, count: 1 };
}

function collapseConsecutive(steps: ParsedActionStep[], lang: Lang): ParsedActionStep[] {
  const out: ParsedActionStep[] = [];
  for (const step of steps) {
    const prev = out[out.length - 1];
    if (prev && prev.tool === step.tool && prev.kind === step.kind && prev.paramsText === step.paramsText && step.kind !== "ws") {
      const nextCount = prev.count + 1;
      const copy = TOOL_LABELS[step.tool];
      const label = copy
        ? (lang === "zh"
          ? (copy.repeatZh ? copy.repeatZh(nextCount) : `${copy.zh} ×${nextCount}`)
          : (copy.repeatEn ? copy.repeatEn(nextCount) : `${copy.en} ×${nextCount}`))
        : `${prev.tool} ×${nextCount}`;
      out[out.length - 1] = { ...prev, count: nextCount, label };
    } else {
      out.push(step);
    }
  }
  return out;
}

export function parseAdapterActionSteps(raw: string, lang: Lang): ParsedActionStep[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "(none)" || trimmed === "(text-only)") {
    return [describeSingleToken(trimmed || "(none)", "text", lang)];
  }

  // Split top-level `+` segments while ignoring `+` inside parentheses such as ws:update(+1)
  const segments: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0 && ch === "+" && trimmed[i - 1] === " " && trimmed[i + 1] === " ") {
      segments.push(trimmed.slice(start, i).trim());
      start = i + 1;
    }
  }
  segments.push(trimmed.slice(start).trim());

  const expanded: ParsedActionStep[] = [];
  for (const seg of segments) {
    if (!seg) continue;
    const seqMatch = seg.match(/^seq:\[(.*)\]$/);
    if (seqMatch) {
      const inner = seqMatch[1] ?? "";
      const items = inner.split(/\s*(?:->|→)\s*/).map(s => s.trim()).filter(Boolean);
      for (const item of items) {
        expanded.push(describeSingleToken(item, "seq", lang));
      }
    } else {
      expanded.push(describeSingleToken(seg, "meta", lang));
    }
  }

  return collapseConsecutive(expanded, lang);
}

function capitalizeEn(text: string): string {
  const first = text[0];
  return first ? first.toUpperCase() + text.slice(1) : text;
}

export function summarizeAdapterAction(raw: string, lang: Lang): string {
  const steps = parseAdapterActionSteps(raw, lang);
  if (steps.length === 0) {
    return lang === "zh" ? "无有效动作输出" : "No valid action output";
  }

  const phrases = steps.map(s => (s.paramsText ? `${s.label}（${s.paramsText}）` : s.label));
  if (lang === "en") {
    const enPhrases = steps.map(s => (s.paramsText ? `${s.label} (${s.paramsText})` : s.label));
    const [p0, p1] = enPhrases;
    if (enPhrases.length === 1 && p0) return capitalizeEn(p0);
    if (enPhrases.length === 2 && p0 && p1) return capitalizeEn(`${p0}, then ${p1}`);
    const last = enPhrases[enPhrases.length - 1] ?? "";
    const head = enPhrases.slice(0, -1).join(", ");
    return capitalizeEn(`${head}, then ${last}`);
  }

  const [p0, p1, p2, p3] = phrases;
  if (phrases.length === 1 && p0) return p0;
  if (phrases.length === 2 && p0 && p1) return `先${p0}，再${p1}`;
  if (phrases.length === 3 && p0 && p1 && p2) return `先${p0}，接着${p1}，再${p2}`;
  if (phrases.length === 4 && p0 && p1 && p2 && p3) return `先${p0}，接着${p1}、${p2}，最后${p3}`;
  const head = phrases.slice(0, 3).join("、");
  return `依次${head}等 ${steps.length} 步操作`;
}
