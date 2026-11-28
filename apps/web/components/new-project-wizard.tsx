"use client";

import { ArrowLeft, LoaderCircle, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  BLUEPRINT_BUDGET_LIMITS,
  apiErrorSchema,
  type BlueprintEstimate,
  genrePackListResponseSchema,
  workResponseSchema,
  type GenrePackDefinition,
  type WorkCreateRequest,
  type WorkGenre,
  type WorkScaleTarget,
} from "@novel-brain/contracts";

import { getCsrfToken } from "../lib/csrf-client";
import { fetchBlueprintEstimate } from "../lib/blueprint-api";
import { ManuscriptImportPanel } from "./manuscript-import-panel";
import { SettingsImportPanel } from "./settings-import-panel";

type CreationMode = WorkCreateRequest["mode"] | "settings_import" | "manuscript_import";

const modeLabels: Array<{ value: CreationMode; label: string }> = [
  { value: "idea", label: "一句话想法" },
  { value: "blank", label: "空白作品" },
  { value: "template", label: "题材模板" },
  { value: "settings_import", label: "导入设定" },
  { value: "manuscript_import", label: "导入旧稿" },
];

const workScaleOptions: Array<{ value: WorkScaleTarget; label: string }> = [
  { value: "short", label: "短篇 · 3 到 10 万字" },
  { value: "medium", label: "中篇 · 30 到 50 万字" },
  { value: "long", label: "长篇 · 100 到 300 万字" },
  { value: "epic", label: "超长篇 · 1000 万字以上" },
];

const blueprintScaleOptions: Array<{ value: WorkScaleTarget; label: string }> = [
  { value: "short", label: "短篇 · 1 卷 / 12 章" },
  { value: "medium", label: "中篇 · 3 卷 / 36 章" },
  { value: "long", label: "长篇 · 5 卷 / 60 章" },
  { value: "epic", label: "超长篇 · 8 卷 / 96 章" },
];

const genreLabels: Record<WorkGenre, string> = {
  xianxia: "仙侠",
  history: "历史",
  urban: "都市",
};

export function NewProjectWizard() {
  const router = useRouter();
  const idempotencyKey = useRef<string | null>(null);
  const [mode, setMode] = useState<CreationMode>("idea");
  const [title, setTitle] = useState("");
  const [idea, setIdea] = useState("");
  const [penName, setPenName] = useState("");
  const [genre, setGenre] = useState<WorkGenre>("xianxia");
  const [scaleTarget, setScaleTarget] = useState<WorkScaleTarget>("long");
  const [chapterLengthTarget, setChapterLengthTarget] = useState(3000);
  const [templateKey, setTemplateKey] = useState<WorkGenre>("xianxia");
  const [estimate, setEstimate] = useState<BlueprintEstimate | null>(null);
  const [estimateLoading, setEstimateLoading] = useState(false);
  const [estimateError, setEstimateError] = useState("");
  const [estimateReloadKey, setEstimateReloadKey] = useState(0);
  const [budgetTokens, setBudgetTokens] = useState("");
  const [budgetCostCny, setBudgetCostCny] = useState("");
  const [packs, setPacks] = useState<GenrePackDefinition[]>([]);
  const [packsLoading, setPacksLoading] = useState(true);
  const [packsError, setPacksError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/v1/genre-packs", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(await readError(response, "题材包加载失败。"));
        }
        return genrePackListResponseSchema.parse(await response.json()).data;
      })
      .then((items) => {
        if (!cancelled) {
          setPacks(latestGenrePacks(items));
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setPacksError(caught instanceof Error ? caught.message : "题材包加载失败。");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPacksLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (mode !== "idea") {
      setEstimate(null);
      setEstimateLoading(false);
      setEstimateError("");
      return;
    }
    const controller = new AbortController();
    setEstimateLoading(true);
    setEstimateError("");
    void fetchBlueprintEstimate(
      {
        genre,
        scaleTarget,
        chapterLengthTarget,
      },
      controller.signal,
    )
      .then((data) => {
        if (controller.signal.aborted) {
          return;
        }
        setEstimate(data);
        setBudgetTokens(String(data.defaultBudget.maxTokens));
        setBudgetCostCny(data.defaultBudget.maxCostCny.toFixed(2));
      })
      .catch((caught) => {
        if (controller.signal.aborted) {
          return;
        }
        setEstimate(null);
        setEstimateError(caught instanceof Error ? caught.message : "开书蓝图预算加载失败。");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setEstimateLoading(false);
        }
      });
    return () => controller.abort();
  }, [chapterLengthTarget, estimateReloadKey, genre, mode, scaleTarget]);

  async function createWork(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "settings_import" || mode === "manuscript_import") {
      return;
    }
    setBusy(true);
    setError("");
    idempotencyKey.current ??= crypto.randomUUID();
    try {
      if (mode === "template" && packs.length === 0) {
        throw new Error(packsError || "题材包尚未加载完成，请稍后重试。");
      }
      const csrfToken = await getCsrfToken();
      const common = {
        title,
        ...(penName.trim() ? { penName: penName.trim() } : {}),
        genre,
        scaleTarget,
        chapterLengthTarget,
      };
      const payload: WorkCreateRequest =
        mode === "idea"
          ? {
              mode,
              idea,
              ...common,
              blueprintBudget: parseBlueprintBudget(
                estimate,
                estimateLoading,
                budgetTokens,
                budgetCostCny,
              ),
            }
          : mode === "template"
            ? { mode, templateKey, ...common }
            : { mode, ...common };
      const response = await fetch("/api/v1/works", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": csrfToken,
          "idempotency-key": idempotencyKey.current,
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        throw new Error(await readError(response));
      }
      const work = workResponseSchema.parse(await response.json()).data;
      router.push(`/workspace/${work.id}/${mode === "idea" ? "blueprint" : "overview"}`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "作品创建失败。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="page-head">
        <div>
          <p className="eyebrow">新建作品</p>
          <h1>把一个想法，长成一本书</h1>
          <p className="page-sub">先说你最想讲的那句话，剩下的可以边写边补。</p>
        </div>
        <Link className="btn btn-ghost" href="/workspace">
          <ArrowLeft size={15} aria-hidden="true" />
          返回工作台
        </Link>
      </section>

      <section className="mode-switch" aria-label="新建作品入口">
        {modeLabels.map((item) => (
          <button
            aria-pressed={mode === item.value}
            className={mode === item.value ? "active" : ""}
            key={item.value}
            onClick={() => {
              setMode(item.value);
              setError("");
            }}
            type="button"
          >
            {item.label}
          </button>
        ))}
      </section>

      {mode === "settings_import" ? (
        <SettingsImportPanel
          chapterLengthTarget={chapterLengthTarget}
          genre={genre}
          onCreated={(workId) => {
            router.push(`/workspace/${workId}/overview`);
            router.refresh();
          }}
          penName={penName}
          scaleTarget={scaleTarget}
          setChapterLengthTarget={setChapterLengthTarget}
          setGenre={setGenre}
          setPenName={setPenName}
          setScaleTarget={setScaleTarget}
          setTitle={setTitle}
          title={title}
        />
      ) : mode === "manuscript_import" ? (
        <ManuscriptImportPanel
          chapterLengthTarget={chapterLengthTarget}
          genre={genre}
          onCreated={(workId) => {
            router.push(`/workspace/${workId}/overview`);
            router.refresh();
          }}
          penName={penName}
          scaleTarget={scaleTarget}
          setChapterLengthTarget={setChapterLengthTarget}
          setGenre={setGenre}
          setPenName={setPenName}
          setScaleTarget={setScaleTarget}
          setTitle={setTitle}
          title={title}
        />
      ) : (
        <div className="creation-layout">
          <form className="panel creation-form" onSubmit={createWork}>
            <div className="panel-head">
              <div>
                <span className="panel-kicker">故事起点</span>
                <h2>先把方向定下来</h2>
              </div>
              <span className="badge">{modeLabels.find((item) => item.value === mode)?.label}</span>
            </div>

            <label className="auth-field">
              <span>书名</span>
              <input
                maxLength={120}
                onChange={(event) => setTitle(event.target.value)}
                required
                value={title}
              />
            </label>

            {mode === "idea" ? (
              <label className="creation-field">
                <span>故事灵感</span>
                <textarea
                  minLength={10}
                  onChange={(event) => setIdea(event.target.value)}
                  placeholder="例如：一个被宗门抛弃的杂役，靠吞噬记忆的古书爬上仙途。"
                  required
                  rows={6}
                  value={idea}
                />
              </label>
            ) : null}

            {mode === "template" ? (
              <label className="auth-field">
                <span>题材模板</span>
                <select
                  disabled={packsLoading || packs.length === 0}
                  onChange={(event) => {
                    const next = event.target.value as WorkGenre;
                    setTemplateKey(next);
                    setGenre(next);
                  }}
                  value={templateKey}
                >
                  {packs.length === 0 ? (
                    <option value={templateKey}>
                      {packsLoading ? "题材包加载中…" : "题材包不可用"}
                    </option>
                  ) : (
                    packs.map((pack) => (
                      <option key={pack.key} value={pack.key}>
                        {pack.label} · {String(pack.fields.world ?? "")}
                      </option>
                    ))
                  )}
                </select>
              </label>
            ) : null}

            <div className="creation-field-grid">
              <label className="auth-field">
                <span>笔名</span>
                <input
                  maxLength={50}
                  onChange={(event) => setPenName(event.target.value)}
                  placeholder="默认使用账号显示名"
                  value={penName}
                />
              </label>
              <label className="auth-field">
                <span>题材</span>
                <select
                  onChange={(event) => setGenre(event.target.value as WorkGenre)}
                  value={genre}
                >
                  <option value="xianxia">仙侠</option>
                  <option value="history">历史</option>
                  <option value="urban">都市</option>
                </select>
              </label>
              <label className="auth-field">
                <span>故事规模</span>
                <select
                  onChange={(event) => setScaleTarget(event.target.value as WorkScaleTarget)}
                  value={scaleTarget}
                >
                  {(mode === "idea" ? blueprintScaleOptions : workScaleOptions).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="auth-field">
                <span>章节字数</span>
                <input
                  max={10000}
                  min={1000}
                  onChange={(event) => setChapterLengthTarget(Number(event.target.value))}
                  required
                  type="number"
                  value={chapterLengthTarget}
                />
              </label>
            </div>

            {packsError ? <div className="model-notice danger">{packsError}</div> : null}
            {mode === "idea" ? (
              <section className="creation-estimate" aria-labelledby="creation-estimate-title">
                <div className="panel-head">
                  <div>
                    <span className="panel-kicker">开书蓝图预算</span>
                    <h3 id="creation-estimate-title">开书蓝图预算</h3>
                  </div>
                  {estimateLoading ? (
                    <span className="badge">
                      <LoaderCircle className="spin" size={12} aria-hidden="true" />
                      正在估算
                    </span>
                  ) : estimate ? (
                    <span className="badge">
                      {estimate.planned.volumes} 卷 / {estimate.planned.chapters} 章 /{" "}
                      {estimate.planned.scenes} 场景
                    </span>
                  ) : null}
                </div>
                {estimateLoading && !estimate ? (
                  <p className="creation-estimate-state">正在计算开书蓝图规模与预算。</p>
                ) : estimateError ? (
                  <div className="creation-estimate-error" role="alert">
                    <span>{estimateError}</span>
                    <button
                      className="text-btn small"
                      onClick={() => setEstimateReloadKey((current) => current + 1)}
                      type="button"
                    >
                      重试
                    </button>
                  </div>
                ) : estimate ? (
                  <>
                    <div className="creation-estimate-metrics">
                      <div>
                        <span>预计用量</span>
                        <strong>预计 {formatInteger(estimate.estimatedTokens)} Token</strong>
                      </div>
                      <div>
                        <span>预计费用</span>
                        <strong>预计 {formatCurrency(estimate.estimatedCostCny)}</strong>
                      </div>
                      <div>
                        <span>默认预算</span>
                        <strong>
                          默认上限 {formatInteger(estimate.defaultBudget.maxTokens)} Token /{" "}
                          {formatCurrency(estimate.defaultBudget.maxCostCny)}
                        </strong>
                      </div>
                    </div>
                    <div className="creation-budget-fields">
                      <label className="auth-field">
                        <span>Token 上限</span>
                        <input
                          max={BLUEPRINT_BUDGET_LIMITS.maxTokens}
                          min={BLUEPRINT_BUDGET_LIMITS.minTokens}
                          onChange={(event) => {
                            setBudgetTokens(event.target.value);
                            setError("");
                          }}
                          onInvalid={(event) => {
                            event.preventDefault();
                            setError("Token 上限必须在 20,000 到 600,000 之间。");
                          }}
                          step={1_000}
                          type="number"
                          value={budgetTokens}
                        />
                      </label>
                      <label className="auth-field">
                        <span>费用上限（元）</span>
                        <input
                          max={BLUEPRINT_BUDGET_LIMITS.maxCostCny}
                          min={BLUEPRINT_BUDGET_LIMITS.minCostCny}
                          onChange={(event) => {
                            setBudgetCostCny(event.target.value);
                            setError("");
                          }}
                          onInvalid={(event) => {
                            event.preventDefault();
                            setError("费用上限必须在 0.10 元到 10.00 元之间。");
                          }}
                          step={0.01}
                          type="number"
                          value={budgetCostCny}
                        />
                      </label>
                    </div>
                    <ul className="creation-estimate-assumptions">
                      {estimate.assumptions.map((assumption) => (
                        <li key={assumption}>{authorFacingAssumption(assumption)}</li>
                      ))}
                    </ul>
                    <small>
                      这里只估算首轮开书蓝图，不代表作品最终全书规模。模型调用前若预计超预算，任务会暂停并保留检查点。
                    </small>
                  </>
                ) : null}
              </section>
            ) : null}
            {error ? <div className="model-notice danger">{error}</div> : null}

            <div className="model-form-actions">
              <button
                className="btn btn-primary"
                disabled={
                  busy ||
                  (mode === "idea" && (estimateLoading || !estimate || Boolean(estimateError)))
                }
                type="submit"
              >
                {busy ? (
                  <LoaderCircle className="spin" size={15} aria-hidden="true" />
                ) : (
                  <Plus size={15} aria-hidden="true" />
                )}
                {mode === "idea" ? "创建并生成故事蓝图" : "创建作品并进入总览"}
              </button>
            </div>
          </form>

          <aside className="panel creation-preview">
            <div className="panel-head">
              <div>
                <span className="panel-kicker">创建预览</span>
                <h2>{title || "你的下一本书"}</h2>
              </div>
              <Sparkles size={18} aria-hidden="true" />
            </div>
            <div className="creation-cover">
              <small>
                {genreLabel(genre)} · {scaleLabel(scaleTarget)}
              </small>
              <strong>{title || "故事蓝图"}</strong>
              <p>
                {mode === "idea"
                  ? idea || "先写下一句最想讲的故事。"
                  : mode === "blank"
                    ? "空白起步，不预设任何故事事实。"
                    : templatePreview(packs, templateKey)}
              </p>
            </div>
            <ul className="creation-checklist">
              <li>创建后自动建立主创作线</li>
              <li>写入初始版本</li>
              <li>总览显示准备度和规模目标</li>
            </ul>
          </aside>
        </div>
      )}
    </>
  );
}

async function readError(response: Response, fallback = "作品创建失败。"): Promise<string> {
  const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data.error.message : fallback;
}

function genreLabel(genre: WorkGenre): string {
  return genreLabels[genre];
}

function latestGenrePacks(packs: GenrePackDefinition[]): GenrePackDefinition[] {
  const latest = new Map<WorkGenre, GenrePackDefinition>();
  for (const pack of packs) {
    if (!latest.has(pack.key) || latest.get(pack.key)!.version < pack.version) {
      latest.set(pack.key, pack);
    }
  }
  return ["xianxia", "history", "urban"].flatMap((key) => {
    const pack = latest.get(key as WorkGenre);
    return pack ? [pack] : [];
  });
}

function templatePreview(packs: GenrePackDefinition[], templateKey: WorkGenre): string {
  const pack = packs.find((candidate) => candidate.key === templateKey);
  return pack ? `${pack.label} · ${String(pack.fields.world ?? "")}` : "题材包加载中…";
}

function scaleLabel(scale: WorkScaleTarget): string {
  return scale === "short"
    ? "短篇"
    : scale === "medium"
      ? "中篇"
      : scale === "long"
        ? "长篇"
        : "超长篇";
}

function parseBlueprintBudget(
  estimate: BlueprintEstimate | null,
  loading: boolean,
  tokenValue: string,
  costValue: string,
) {
  if (loading) {
    throw new Error("开书蓝图预算仍在计算，请稍后重试。");
  }
  if (!estimate) {
    throw new Error("开书蓝图预算不可用，请先重试估算。");
  }
  const maxTokens = Number(tokenValue);
  const maxCostCny = Number(costValue);
  if (
    !Number.isInteger(maxTokens) ||
    maxTokens < BLUEPRINT_BUDGET_LIMITS.minTokens ||
    maxTokens > BLUEPRINT_BUDGET_LIMITS.maxTokens
  ) {
    throw new Error("Token 上限必须是 20,000 到 600,000 之间的整数。");
  }
  if (
    !Number.isFinite(maxCostCny) ||
    maxCostCny < BLUEPRINT_BUDGET_LIMITS.minCostCny ||
    maxCostCny > BLUEPRINT_BUDGET_LIMITS.maxCostCny
  ) {
    throw new Error("费用上限必须在 0.10 元到 10.00 元之间。");
  }
  return {
    maxTokens,
    maxCostCny: Number(maxCostCny.toFixed(2)),
  };
}

function authorFacingAssumption(assumption: string): string {
  const scale = /^按(.+)题材和(.+)规模估算$/u.exec(assumption);
  if (scale) {
    const label = genreLabels[scale[1] as WorkGenre];
    if (label) {
      return `按${label}的开书蓝图基线估算`;
    }
  }
  return assumption;
}

function formatInteger(value: number): string {
  return value.toLocaleString("zh-CN");
}

function formatCurrency(value: number): string {
  return `¥${value.toFixed(2)}`;
}
