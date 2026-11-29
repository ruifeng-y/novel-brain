# V1 UI Parity Matrix

> Status: V1 release closeout ledger, updated 2026-11-28.
> Authority: docs/ui/prototype-contract.md and docs/ui/v1-prototype-signoff.md.
> The signed-off V1 prototype baseline remains **18 prototype pages**: 17 production page contracts + one prototype-only state gallery. The nine M0 production pages have committed golden screenshots and author sign-off. The eight M1 acceptance pages have current formal Golden, required-state and leakage-scan evidence from #172, #174, #176 and #177.
>
> The post-V1 prototype workspace now contains **19 pages**: the signed V1 baseline plus `blueprint` for #291. The `blueprint` prototype and production page both have author four-viewport visual signoff. #292 implements the production route, real actions and four-viewport parity coverage against controlled Linux/Chromium Goldens.

## 1. Status and evidence semantics

| State | Meaning |
| --- | --- |
| prototype-signed | The prototype page/action/state contract has been signed off and has source screenshots. |
| prototype-waiting-signoff | The prototype page/action/state contract and four-viewport screenshots exist, but real author visual signoff is still required. Production implementation and downstream tickets remain blocked. |
| production-pending | The production route/page is not implemented or its required evidence is not complete. |
| production-built | Production route and real actions exist; full parity evidence is still pending. |
| parity-verified | Route, actions, API behavior, required states, four viewports, visual comparison and author language all pass. |
| deviation-approved | A specific deviation was accepted by the product owner and recorded with reason/scope/replacement baseline. |
| prototype-only | Demonstration-only surface; forbidden in production. |

Only parity-verified or deviation-approved production pages can pass the V1 UI release gate. A prototype test or prototype screenshot is not production evidence.
`deviation-approved` also requires an entry in `docs/ui/v1-ui-deviations.json` with product-owner approval, scope, rationale, replacement baseline, updated contract/matrix/signoff documents and reproducible evidence. Four production Goldens are still checked before release.
Dated notes later in this document record the status at that historical point. The page table is the current source of truth when an older note and the table differ.

## 2. Global contract

1. Prototype anchor, page actions, information hierarchy and required states are sourced from docs/ui/prototype-contract.md. Production API contracts are sourced from docs/technical/nestjs-backend-design.md and docs/technical/m0-protocol-freeze.md where the page is part of M0.
2. Every production page has exactly one primary page issue. Supporting issues own additional features/actions that appear on the same page; they do not replace the page's primary issue.
3. The primary feature ticket owns creation of its production parity spec at apps/web/e2e/parity/<page>.spec.ts. Supporting feature tickets add assertions to that same spec or linked feature specs. No page can be left without a named owner.
4. Prototype screenshot files are reference inputs only: prototype/screens/v1-baseline/<page>-<viewport>.png. The 1440 viewport is included alongside 1180/900/390.
5. Production golden output is expected at artifacts/ui/golden/<page>/<page>-<viewport>.png. The eight M1 acceptance pages have author visual sign-off and current formal baselines: #172 generated eight for entity-detail/foreshadows, #174 generated 20 representative production-state baselines for the other five pages, #176 generated eight normal/long work-overview baselines, and #177 generated four account-settings Key-error baselines.
6. Fixed fixture, Chromium version and font environment must be pinned. Each page must cover primary actions, actual API/Worker effects, failure/empty/loading/disabled/permission/partial/conflict/long states as applicable.
7. Every visible interactive control must cause a real state change or be explicitly listed in prototype_only inventory. Toast-only actions, fake API responses and static data do not pass. Per-page action/API/persistence evidence is registered in `docs/implementation/v1-action-evidence.json`.
8. 1440 / 1180 / 900 / 390 viewport coverage is required. No horizontal overflow; page shell, content order, primary action placement and responsive breakpoints must match the signed-off baseline.
9. Author-facing language must not expose Agent, Canon, Context Pack, P0–P4, 正史 or other internal implementation terms.
10. UI-001–UI-009 are global cross-cutting requirements. #104 owns the final V1-wide audit; #79 owns the M0 UI closeout; feature issues listed below own each page's production implementation and evidence.
11. Production visual comparison follows `docs/ui/production-visual-regression.md`: pinned Chromium/font environment, four viewport baselines, deterministic fixtures, bounded pixel-diff tolerance, CI artifacts and explicit author approval for baseline changes.

## 3. Page-level ownership and evidence ledger

In the columns below, the prototype screenshot path and production test/golden path are **required artifact locations**. The status column records which production artifacts and approvals currently exist.

| Page ID | Prototype anchor | Production route | Milestone | Primary page issue | Supporting feature issues | Action / API contract source | Required page states | Prototype reference screenshots | Production Playwright parity spec | Production golden artifacts | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| auth | #auth | /login · /register · /forgot-password · /reset-password | M0→M1 | #68 | #141, #69 | auth/password/session; M0 Protocol Freeze §5.1 | loading / error / disabled / permission / rate-limit / session-expired | `prototype/screens/v1-baseline/auth-{390,900,1180,1440}.png` | `apps/web/e2e/parity/auth.spec.ts` | `artifacts/ui/golden/auth/auth-{390,900,1180,1440}.png` | parity-verified |
| dashboard | #dashboard | /workspace | M0 | #70 | 97, 142, 222, 245 | works list/search/status/genre/word-count/recent filters, archive/restore/trash/purge and persisted main-line metrics; WorksModule API | loading / empty / error / disabled / long | `prototype/screens/v1-baseline/dashboard-{390,900,1180,1440}.png` | `apps/web/e2e/parity/dashboard.spec.ts` | `artifacts/ui/golden/dashboard/dashboard-{390,900,1180,1440}.png` | parity-verified |
| new-project | #new-project | /workspace/new-project | M0→M1/M2 | #70 | 71, 72, 84, 92, 126, 127, 223, 293 | five creation entries, three genre templates and import workflows; idea-only blueprint estimate/default budget/assumptions; Works/Import/GenrePack/BlueprintEstimate APIs | loading / error / partial / disabled / long / conflict | `prototype/screens/v1-baseline/new-project-{390,900,1180,1440}.png` | `apps/web/e2e/parity/new-project.spec.ts` | `artifacts/ui/golden/new-project/new-project-{390,900,1180,1440}.png` | parity-verified |
| blueprint | #blueprint | /workspace/[workId]/blueprint | Post-V1 | #292 | #291, #290 | review/draft patch/budget/retry/cancel/confirm; Blueprint API and durable job status | running / waiting_model_config / budget_paused / failed / waiting_review / confirmed / cancelled / loading / empty / partial / long / conflict / disabled / readonly | `prototype/screens/v1-baseline/blueprint-{390,900,1180,1440}.png` | `apps/web/e2e/parity/blueprint.spec.ts`（#292） | `artifacts/ui/golden/blueprint/blueprint-{390,900,1180,1440}.png`（#292） | parity-verified；原型与生产四档均已签收，真实 API/Worker 生命周期、草稿编辑、预算/重试/取消/确认、冲突与只读状态、作者语言、泄漏扫描和正常 PR CI 均通过 |
| work-overview | #work-overview | /workspace/[workId]/overview | M0→M1 | #70 | 90, 97, 119, 148, 176, 224, 293 | work overview/readiness/progress/style baselines, blueprint completion/first-chapter entry, cross-volume drift and volume audit; Works/Jobs/Style/VolumeAudit/Blueprint APIs | loading / empty / error / partial / readonly / archived / long | `prototype/screens/v1-baseline/work-overview-{390,900,1180,1440}.png` | `apps/web/e2e/parity/work-overview.spec.ts`, `apps/web/e2e/parity/readiness.spec.ts`, `apps/web/e2e/parity/m1-closeout.spec.ts` | `artifacts/ui/golden/work-overview/work-overview-{390,900,1180,1440}.png`; `artifacts/ui/golden/work-overview/work-overview-long-{390,900,1180,1440}.png`; `artifacts/ui/golden/work-overview/work-overview-blueprint-complete-{390,900,1180,1440}.png` | parity-verified |
| bible | #bible | /workspace/[workId]/bible | M0→M1/M2 | #143 | 73, 84, 87, 90, 92, 174, 225 | nine-card generation/edit/lock/readiness/world-rules/versions/change-requests/unlock across three genres; StoryBible API | loading / empty / error / locked / proposal / partial / conflict / long | `prototype/screens/v1-baseline/bible-{390,900,1180,1440}.png` | `apps/web/e2e/parity/bible.spec.ts`, `apps/web/e2e/parity/m1-closeout.spec.ts` | `artifacts/ui/golden/bible/bible-{390,900,1180,1440}.png` | parity-verified |
| settings | #settings | /workspace/[workId]/settings | M0→M1/M2 | #144 | 74, 84, 92, 106–108, 90, 174, 226 | seven setting domains, typed CRUD and genre pack version switching; Canon/domain/GenrePack APIs | loading / empty / error / disabled / locked / proposal / long | `prototype/screens/v1-baseline/settings-{390,900,1180,1440}.png` | `apps/web/e2e/parity/settings.spec.ts`, `apps/web/e2e/parity/m1-closeout.spec.ts` | `artifacts/ui/golden/settings/settings-{390,900,1180,1440}.png` | parity-verified |
| outline | #outline | /workspace/[workId]/outline | M0→M1 | #145 | 75, 146–148, 90, 174, 227 | chapter brief/readiness, five-level outline, volume contracts, scene cards and golden-three; Planning/Chapters APIs | loading / empty / error / locked / partial / long | `prototype/screens/v1-baseline/outline-{390,900,1180,1440}.png` | `apps/web/e2e/parity/outline.spec.ts`, `apps/web/e2e/parity/m1-closeout.spec.ts` | `artifacts/ui/golden/outline/outline-{390,900,1180,1440}.png` | parity-verified |
| foreshadows | #foreshadows | /workspace/[workId]/foreshadows | M1 | #146 | 145, 117, 121, 90, 174, 228 | plot/foreshadow/character-arc ledger; Planning APIs | loading / empty / error / disabled / long | `prototype/screens/v1-baseline/foreshadows-{390,900,1180,1440}.png` | `apps/web/e2e/parity/foreshadows.spec.ts`, `apps/web/e2e/parity/m1-closeout.spec.ts` | `artifacts/ui/golden/foreshadows/foreshadows-{390,900,1180,1440}.png` | parity-verified |
| writing | #writing | /workspace/[workId]/write | M0→M1 | #76 | 75, 77, 78, 109–119, 148, 90, 174, 229 | chapter editor/version baseline, generation/context/facts/review/submit, nine writing actions, new chapter, append-only version restore and selection-scoped rewrite, critic findings, targeted revision rounds/diffs and author feedback; Chapters/Generation/Review/Quality/Revision/WritingAction APIs | loading / empty / error / disabled / partial / conflict / long | `prototype/screens/v1-baseline/writing-{390,900,1180,1440}.png` | `apps/web/e2e/parity/writing.spec.ts`, `apps/web/e2e/parity/readiness.spec.ts`, `apps/web/e2e/parity/m1-closeout.spec.ts` | `artifacts/ui/golden/writing/writing-{390,900,1180,1440}.png` | parity-verified |
| batch | #batch | /workspace/[workId]/batch | M2 | #152 | 91 (package), 151, 93, 97, 109–115, 149, 150, 230 | batch plan discovery, start/pause/resume/cancel/retry controls, on-demand cost report and review queue; Jobs/Review APIs | loading / empty / error / partial / disabled / long / paused / failed | `prototype/screens/v1-baseline/batch-{390,900,1180,1440}.png` | `apps/web/e2e/parity/batch.spec.ts` | `artifacts/ui/golden/batch/batch-{390,900,1180,1440}.png` | parity-verified |
| changes | #changes | /workspace/[workId]/changes | M2 | #120 | 121–125, 97, 231 | change request lifecycle, append-only rollback, branch creation, object comparison and selective merge; Changes/Version APIs | loading / error / conflict / partial / disabled / stale-version | `prototype/screens/v1-baseline/changes-{390,900,1180,1440}.png` | `apps/web/e2e/parity/changes.spec.ts` | `artifacts/ui/golden/changes/changes-{390,900,1180,1440}.png` | parity-verified |
| export-publish | #export-publish | /workspace/[workId]/export | M3 | #129 | 130, 131, 232 | export receipt/manifest, publish checks, reader preview, AI metadata and moderation appeal; Export/Moderation APIs | loading / empty / error / partial / expired / long | `prototype/screens/v1-baseline/export-publish-{390,900,1180,1440}.png` | `apps/web/e2e/parity/export-publish.spec.ts` | `artifacts/ui/golden/export-publish/export-publish-{390,900,1180,1440}.png` | parity-verified |
| work-settings | #work-settings | /workspace/[workId]/work-settings | M1 | #142 | 134, 233 | cover/tags/status/copy/archive/trash; Works APIs | loading / error / disabled / permission / readonly / confirmation | `prototype/screens/v1-baseline/work-settings-{390,900,1180,1440}.png` | `apps/web/e2e/parity/work-settings.spec.ts` | `artifacts/ui/golden/work-settings/work-settings-{390,900,1180,1440}.png` | parity-verified |
| entity-detail | #entity-detail | /workspace/[workId]/settings?column=<column>&entityId=<entityId> | M1 | #106 | 74, 92, 107, 108, 144, 90, 174, 234 | entity/relationship/knowledge/resource state with genre-specific level labels; domain/GenrePack APIs | loading / empty / error / disabled / locked / proposal / long | `prototype/screens/v1-baseline/entity-detail-{390,900,1180,1440}.png` | `apps/web/e2e/parity/entity-detail.spec.ts`, `apps/web/e2e/parity/m1-closeout.spec.ts` | `artifacts/ui/golden/entity-detail/entity-detail-{390,900,1180,1440}.png` | parity-verified |
| account-settings | #account-settings | /workspace/settings · /workspace/settings/account | M0→M1/M3 | #69 | 141, 134, 90, 174, 177, 235 | provider/model configuration, pen names, sessions, account export/delete; Users/ModelConfig APIs | loading / error / invalid-key / disabled / permission / partial / rate-limit | `prototype/screens/v1-baseline/account-settings-{390,900,1180,1440}.png` | `apps/web/e2e/parity/account-settings.spec.ts`, `apps/web/e2e/parity/m1-closeout.spec.ts` | `artifacts/ui/golden/account-settings/account-settings-{390,900,1180,1440}.png`; `artifacts/ui/golden/account-settings/account-settings-key-error-{390,900,1180,1440}.png` | parity-verified |
| help | #help | /help | M3 | #131 | 104 | help/FAQ content and navigation; static content contract | static / empty / error | `prototype/screens/v1-baseline/help-{390,900,1180,1440}.png` | `apps/web/e2e/parity/help.spec.ts` | `artifacts/ui/golden/help/help-{390,900,1180,1440}.png` | parity-verified |
| legal | #legal | /legal/* | M3 | #131 | 104 | privacy/terms/AI disclosure/appeal content; static + moderation contract | static / error | `prototype/screens/v1-baseline/legal-{390,900,1180,1440}.png` | `apps/web/e2e/parity/legal.spec.ts` | `artifacts/ui/golden/legal/legal-{390,900,1180,1440}.png` | parity-verified |
| states | `#states` | none — excluded from production | prototype-only | — | — | prototype state gallery only | normal / empty / loading / error / disabled / permission / partial / long / locked / readonly / conflict | `prototype/screens/v1-baseline/states-{390,900,1180,1440}.png` | — | — | prototype-only |

> 2026-11-28：#291 增加 `#blueprint` 故事蓝图审阅页原型，覆盖生成中、等待模型配置、预算暂停、失败、待确认、已确认、已取消和冲突，并同时提供空、部分、长内容、禁用和只读页面状态。原型展示每卷三幕、12 章和 24 张含 POV/地点/时间/节拍/信息释放的场景卡，未生成章节明确为“等待生成”；确认交互进入原型专用的“蓝图已完成 / 开始写第一章”总览过渡态。四档截图位于 `prototype/screens/v1-baseline/blueprint-{390,900,1180,1440}.png`；`prototype/tests/parity.spec.ts` 校验状态切换、必填项“不适用 + 理由”、必须解决冲突阻断和四档关键区域无裁切。作者已明确确认签收，该行提升为 `prototype-signed`；#292 在 PR #299 合并关闭 #291 后解除阻塞。
>
> 2026-11-28：#292 落地 `/workspace/[workId]/blueprint` 生产页，接入 Blueprint GET、draft PATCH、预算、重试、取消与确认 API；页面覆盖生成中轮询、等待模型配置、预算暂停、失败、待确认、已确认、已取消、冲突、加载、空、错误、部分、长内容、禁用与只读状态。`apps/web/e2e/parity/blueprint.spec.ts` 已覆盖真实 Worker/API 持久化、候选编辑保存、必填项“不适用 + 理由”、确认失败恢复、确认成功进入总览，以及 390 / 900 / 1180 / 1440 四档无横向溢出/关键区域无裁切和截图附件。当前仅追加待签收生产候选证据；正式 Goldens 必须由受控 Linux/Chromium 生成，且作者完成四档生产视觉签收前保持 `production-built`，不得解除 #293 阻塞。
>
> 2026-11-28：#292 的受控 Linux `update_golden` 运行 [Production CI #46131986193](https://github.com/ruifeng-y/novel-brain/actions/runs/46131986193) 生成 `blueprint-{390,900,1180,1440}.png` 及受新增作品导航影响的 17 张既有页面壳层候选 Golden。作者已确认四档蓝图与受影响壳层无异议；正常 PR Production CI [46135666145](https://github.com/ruifeng-y/novel-brain/actions/runs/46135666145) 7/7 通过后，该行提升为 `parity-verified`。签收记录见 `docs/ui/v1-prototype-signoff.md`。
>
> 2026-11-28：#293 将 idea 创建接入 `GET /api/v1/blueprint-estimates`，在创建前展示 token、费用、默认预算和 assumptions；估算优先使用当前可用规划模型配置的单价，价格不可用时回退到 M0 单价并在 assumptions 中说明。预算覆盖继续由服务端 schema 校验 `20,000..600,000` token 与 `0.10..10.00` 元，客户端只做提交前边界反馈。idea 创建后进入蓝图审阅；空白、模板、设定导入与旧稿导入保持原有规模和跳转语义。蓝图确认后，work-overview 显示“蓝图已完成”，仅第一章仍为空的 planned 状态时主操作显示“开始写第一章”，之后恢复“继续写作”。blueprint ready/failed/model-config/budget 通知已改为作者可读文案并验证不含私密内容。`apps/web/e2e/parity/new-project.spec.ts`、`work-overview.spec.ts` 与 `blueprint.spec.ts` 已覆盖新增语义、错误恢复和四档无溢出。受控 Linux/Chromium `update_golden` 运行 [46149704802](https://github.com/ruifeng-y/novel-brain/actions/runs/46149704802) 生成并纳入 new-project 四张与 work-overview 完成态四张 Golden；作者已逐档签收，正常 PR Production CI [46152485055](https://github.com/ruifeng-y/novel-brain/actions/runs/46152485055) 在 `a84ed32` 上全绿。
>
> 2026-11-29：PR #303 修复 `/workspace/settings/account` 被 `AppShell` 误解析为作品路由的问题。只有共享 `uuidV7Schema` 校验通过的作品 ID 才进入作品上下文；静态账号设置页不再显示“当前作品”导航，旧错误链接 `/workspace/settings/overview` 回退 `/workspace`。正常 Linux 回归 [Production CI #46238588273](https://github.com/ruifeng-y/novel-brain/actions/runs/46238588273) 生成两组共 8 张账号设置实际截图，确认除错误导航移除及主体上移 75px（390）/58px（900、1180、1440）外无布局漂移。更新后的 Goldens 已进入候选 PR；作者完成四档视觉签收前该 PR 不得 merge。
>
> 2026-11-11：作者完成 M1 页面视觉方向签收，覆盖 work-overview、bible、settings、entity-detail、outline、foreshadows、writing、account-settings 的 390 / 900 / 1180 / 1440 四档。签收记录见 `docs/ui/v1-prototype-signoff.md`；#172 生成 entity-detail 与 foreshadows 的 8 张当前正式 Golden；#174 生成其余五页 20 张代表性生产状态 Golden，生成证据为 [Production CI #42948984698](https://github.com/ruifeng-y/novel-brain/actions/runs/42948984698)；#176 生成 work-overview 正常态与长内容态 8 张当前正式 Golden；#177 生成 account-settings 4 张 Key 错误态 Golden。WORK-009 的全站作品与平行版本切换一致性仍由 #95、#123 跟踪。
>
> #145 将 outline 扩展为五层大纲、卷契约和场景卡；当前生产布局已完成作者视觉签收，自动化 Golden 比较由 #174 补齐。
>
> entity-detail 按原型保持独立整页，而不是设定中心右侧详情栏：页面结构为返回按钮、档案 Hero、左侧五段目录和右侧分区内容，URL 使用 `?column=<column>&entityId=<entityId>` 保留可回退的详情状态。
>
> 2026-11-07 M1 结构审计修复了 work-overview（补回三列 Hero、统计卡、最近章节、快捷入口）和 settings（补回搜索、状态筛选、最近更新）的未授权结构漂移；详细对照见 `docs/ui/m1-parity-audit.md`。两页当前布局已完成作者视觉签收；work-overview 的自动 Golden 比较由 #176 补齐，settings 由 #174 补齐。
>
> #146 为 outline 增加剧情账本视图，并新建 foreshadows 生产页；两页均已完成作者视觉签收。foreshadows 的四档 Golden 与 `loading` 状态已由 #172、#174 补齐。

> #147 在 outline 增加黄金三章候选比较、作者选择、六维失败阻断、例外理由和锁定后风格基线。生产动作与 `apps/web/e2e/parity/golden-three.spec.ts` 四档视口证据已落地，当前布局已完成作者视觉签收。
>
> 2026-11-16：#134 在 account-settings 补齐已签原型中的账号导出、导出凭证门禁、注销和 30 天恢复；“恢复期内”和“部分清理失败”沿用该页既有 `disabled/partial` 状态分类。作者已确认 8 张 Linux candidate 为正式 Golden。当前 release status 以页面表为准，仍需逐动作证据和最终正常 PR CI。
>
> 2026-11-17：#130 已补齐 `export-publish` 的真实导出与下载、确定性发布检查、目录/元数据/读者预览、发布文案、stale 与重新生成流程；`apps/web/e2e/parity/export-publish.spec.ts` 覆盖四档视口、过期恢复、源变化后重新生成和租户隔离。作者已确认 `artifacts/ui/candidates/m3-130-export-publish/` 的四张候选为正式 Golden；Linux/Chromium 正式文件由 [Production CI #44019894890](https://github.com/ruifeng-y/novel-brain/actions/runs/44019894890) 生成并写入 `artifacts/ui/golden/export-publish/`。当前 release status 以页面表为准，仍需逐动作证据和最终正常 PR CI。
>
> 2026-11-17：#131 在 `export-publish` 增加 AI 标识证据、内容安全规则版本、证据和申诉/撤回状态机，并新增 `help`、`legal` 生产路由。作者确认 `artifacts/ui/candidates/m3-131/` 的 12 张 Linux/Chromium 候选为正式 Golden；生成证据为 [Production CI #44045578715](https://github.com/ruifeng-y/novel-brain/actions/runs/44045578715)。当时三页均进入 `parity-verified`；后续 #104 审计因缺少 `help` 真实路由错误态证据将其降为 `production-built`，当前状态以矩阵为准。
>
> #162 将黄金三章拆为两阶段：候选只固定第 1 章，作者选定后登记第 2、3 章续写，续写节点存在后才允许锁定；`apps/web/e2e/parity/golden-three.spec.ts` 已覆盖该门禁。
>
> outline 的“规划张力（0–100）”字段已由作者批准保留：它用于驱动张力曲线、观察章节/场景节奏起伏，不是质量评分。原型节点编辑器和 V1 需求字段清单已同步补入该字段；生产标签与帮助文案同步为“规划张力”。
>
> 2026-11-07：outline 结构审计补回左侧卷列表、中央卷章节列表和黄金三章页内区块，移除黄金三章第 5 个 tab；章节/场景编辑表单仍留在中央以保证宽度，右侧保留准备度/新增节点。当前生产布局已由作者完成视觉签收，自动化 Golden 比较由 #174 补齐。
>
> outline 的账本视图生产为三列总览（剧情线 / 伏笔 / 人物弧），原型为三个子 tab；当前生产实现已由作者完成视觉签收，不再作为待决项。
>
> #117 在 writing 增加真实“检查本章”、六维证据、结构化 Finding、P0/P1 门禁和 P2/P3 忽略理由/恢复生命周期。`apps/web/e2e/parity/writing.spec.ts` 已覆盖四档视口，当前布局已纳入 M1 Golden 签收。
>
> #119 在 work-overview 增加声线/文风基线批准与跨卷趋势，在 writing 增加单章漂移、证据定位和成长依据。`apps/web/e2e/parity/work-overview.spec.ts` 与 `apps/web/e2e/parity/writing.spec.ts` 已覆盖四档视口，两页当前布局均已完成作者视觉签收；work-overview 的自动 Golden 比较由 #176 补齐，writing 由 #174 补齐。
> #118 在 writing 增加低中风险问题选择、定向修订轮次、前后差异、未解决项和作者接受/拒绝/再改写反馈。`apps/web/e2e/parity/writing.spec.ts` 已覆盖两轮边界外的真实修订与事实提交门禁反例，当前布局已纳入 M1 Golden 签收。
>
> 2026-11-07：writing 右侧信息区已按原型改为 9 个 tab（编辑建议 / 本章参考 / 连续性 / 伏笔 / 事实 / 人物 / 质量 / 生成 / 版本），所有 tab 仍消费真实 API；伏笔和人物 tab 新增读取 `/ledger`、`/entities`。左侧卷导航/搜索和顶部题材规则条已补齐；原型题材切换按钮属于演示内容，不进入生产。编辑建议 tab 复用真实质量/修订面板，当前生产布局已由作者完成视觉签收，自动化 Golden 比较由 #174 补齐。
>
> #90 在 work-overview 增加真实卷末审计：选择卷、运行审计、定位章节/账本证据、记录作者通过或要求修改。`apps/web/e2e/parity/m1-closeout.spec.ts` 对 bible/settings/entity-detail/outline/foreshadows/writing/work-overview/account-settings 做四档视口、作者语言和溢出检查。作者视觉签收已记录；#172、#174、#176 与 #177 已补齐八个 M1 页面的自动 Golden 和必需状态证据。
>
> #92 为 new-project 增加仙侠/架空历史/都市三题材模板，为 settings 增加题材包版本切换，开放历史/都市故事圣经生成，并让 entity-detail 的力量层级文案随题材变化。作者已确认 new-project、settings、bible、entity-detail 的四档视觉签收；四个页面使用当前正式 Golden 完成真实生产回归。当前 release status 以页面表为准，仍需逐动作证据和最终正常 PR CI。
>
> 2026-11-12：#97 完成站内通知数据、API、Worker 事件写入和 AppShell 右侧通知抽屉。`apps/web/e2e/parity/notifications.spec.ts` 使用真实数据库/API 覆盖未读数、单条已读、全部已读和 390/900/1180/1440 四档空态；Batch 四档候选图位于 `artifacts/ui/candidates/m2-97-batch/`。通知入口不替代 batch、changes、dashboard 或 work-overview 的页面 Golden；相关正式 Golden 和作者视觉签收仍未完成。
>
> 2026-11-12：#94–#96 完成修改中心、平行版本逐对象摘取、中文搜索和分块导入。`apps/web/e2e/parity/changes.spec.ts` 已生成 changes 四档正式 Golden，并覆盖当前作品/全部作品中文搜索、冲突、部分失败、禁用应用、旧版本拒绝与逐对象决策；作者视觉签收已记录。
>
> 2026-11-12：作者确认 Batch 四档视觉方向；`apps/web/e2e/parity/batch.spec.ts` 已生成 `artifacts/ui/golden/batch/batch-{390,900,1180,1440}.png` 正式 Golden，并覆盖审核队列、暂停、失败、成本硬停、部分失败与四档无横向溢出。
>
> 2026-11-20：#230 完成 batch 的 7 个必需动作、任务控制、按需成本报告和审核持久化证据。作者确认 `artifacts/ui/candidates/m3-230-batch/` 四张受控 Linux/Chromium 候选为正式 Golden；正式文件已更新。正常 PR Production CI [44731154154](https://github.com/ruifeng-y/novel-brain/actions/runs/44731154154) 与 Deployment Smoke [44731154093](https://github.com/ruifeng-y/novel-brain/actions/runs/44731154093) 通过后，页面提升为 `parity-verified`。
>
> 2026-11-20：#231 完成 changes 的 7 个必需动作、修改生命周期、append-only 回滚、平行版本创建和逐对象摘取证据。受控 Linux 运行 [44745195527](https://github.com/ruifeng-y/novel-brain/actions/runs/44745195527) 生成的四档候选哈希与现有正式 Golden 完全一致，因此无需新增视觉基线。正常 PR Production CI [44748955254](https://github.com/ruifeng-y/novel-brain/actions/runs/44748955254) 与 Deployment Smoke [44748955239](https://github.com/ruifeng-y/novel-brain/actions/runs/44748955239) 通过后，页面提升为 `parity-verified`。
>
> 2026-11-20：#232 完成 export-publish 的 7 个必需动作证据，覆盖导出 receipt/manifest、真实文件下载与 checksum/响应头、固定发布预览、文案复制、worker 过期清理、内容安全申诉和持久化重新导出。正常 PR Production CI [44763155194](https://github.com/ruifeng-y/novel-brain/actions/runs/44763155194) 的 check/playwright 与 Deployment Smoke [44763153754](https://github.com/ruifeng-y/novel-brain/actions/runs/44763153754) 通过；现有四档 Golden 无需更新，页面提升为 `parity-verified`。
>
> 2026-11-20：#233 完成 work-settings 的 9 个必需动作证据，覆盖设置、标签、状态、封面、保守复制、归档恢复、回收站和导出后永久删除。正常 PR Production CI [44773690891](https://github.com/ruifeng-y/novel-brain/actions/runs/44773690891) 的 check/playwright 与 Deployment Smoke [44773691156](https://github.com/ruifeng-y/novel-brain/actions/runs/44773691156) 通过；现有四档 Golden 无需更新，页面提升为 `parity-verified`。
>
> 2026-11-21：#234 完成 entity-detail 的 7 个必需动作证据，覆盖人物编辑、关系、带章节有效期的角色认知、正文/章纲/POV/伏笔/故事圣经/事实反向引用、提案、锁定和版本历史。来源引用接口使用游标分页并由页面动作触发；角色认知写入支持幂等重放；原始状态键不再进入作者界面。现有四档 Golden 在该文本修正下仍满足正式比较容差，无需更新。最终正常 PR Production CI [44892673559](https://github.com/ruifeng-y/novel-brain/actions/runs/44892673559)、Prototype Parity [44892673586](https://github.com/ruifeng-y/novel-brain/actions/runs/44892673586) 与 Deployment Smoke [44892673403](https://github.com/ruifeng-y/novel-brain/actions/runs/44892673403) 通过，页面提升为 `parity-verified`。
>
> 2026-11-21：#235 完成 account-settings 的 13 个必需动作证据，覆盖模型配置创建/测试/编辑/删除、资料、笔名、单设备/全部设备退出、账号导出、注销与恢复。模型配置、资料、笔名、会话、导出凭证、删除状态和恢复后账号状态均通过真实 API GET 回读；第二设备由真实登录 API 创建，导出包在存在 dummy Key 的账号上验证秘密字段排除；笔名创建支持幂等重放及软删除后重放。现有四档 Golden 无需更新。最终正常 PR Production CI [44899778462](https://github.com/ruifeng-y/novel-brain/actions/runs/44899778462) 与 Deployment Smoke [44899778435](https://github.com/ruifeng-y/novel-brain/actions/runs/44899778435) 通过，页面提升为 `parity-verified`。
>
> 2026-11-24：#238 完成 UI-001..UI-009 与总 traceability 收口。17 个生产页均有 `parity-verified` 行、四档 production Golden 和 owner Playwright spec；15 个非静态页面的 action contract/evidence 均无 pending。机器账本为 `docs/implementation/m3-238-ui-capability-evidence.json`，release gate 会查询当前 HEAD 的完整成功 Production CI，最终运行和 head 记录在 PR 证据中。该记录不替代 #104 的人工质量、真实 Provider smoke 和最终发布 CI 决定。
>
> 2026-11-18：#142 完成 `work-settings` 的作品设置、复制、归档恢复、回收站、封面上传与定时清理；作者确认四档生产布局。390px actual 来自 [Production CI #44124021122](https://github.com/ruifeng-y/novel-brain/actions/runs/44124021122)，其余 `work-settings` Linux/Chromium Golden 由 [Production CI #44138638764](https://github.com/ruifeng-y/novel-brain/actions/runs/44138638764) 的受控 `update_golden` 运行生成。当前 release status 以页面表为准；逐动作证据和最终正常 PR CI 通过前保持 `production-built`。
>
> 2026-11-18：#104 将 `auth.spec.ts` 纳入直接的 390 / 900 / 1180 / 1440 `toHaveScreenshot` 与 `prototype_only` 扫描。`auth` 仍为 `production-built`，直到最终正常 PR 的 Linux/Chromium CI 通过；17 个生产页面均具备页面所有者 spec、四档生产 Golden 和作者语言/泄漏门禁。全局发布状态仍由真实人工质量证据和 release checklist 决定。
>
> 2026-11-19：#220 增加生产 `/help` 路由级 Playwright 测试：通过真实浏览器运行时异常触发 `error.tsx`，恢复运行时后点击“重新加载”回到帮助内容，并覆盖四档无横向溢出、作者语言和 prototype_only 扫描。targeted Playwright 已本地通过；测试未注入 HTML，也未增加生产测试开关。正常 PR Production CI [44356549065](https://github.com/ruifeng-y/novel-brain/actions/runs/44356549065) 的 `check`、`playwright`、`parity` 和 Deployment Smoke 全部通过后，`help` 提升为 `parity-verified`。
> 2026-11-19：#222 将 dashboard 的 7 个必需动作绑定到真实 API 响应和持久化结果，并覆盖加载更多禁用态、卡片管理弹窗、键盘焦点、归档/恢复、回收站恢复、真实 Worker 导出凭证、30 天保留期及永久删除后的分支/章节/版本/导出收据清理。正常 PR Production CI [44468417146](https://github.com/ruifeng-y/novel-brain/actions/runs/44468417146) 与 Deployment Smoke [44468417121](https://github.com/ruifeng-y/novel-brain/actions/runs/44468417121) 通过，action evidence 提升为 `verified`。页面仍保持 `production-built`：#245 跟踪 §5.8 的最近编辑/字数筛选及作品卡片进度、字数、质量分、未回收伏笔指标。
> 2026-11-19：#245 补齐 dashboard 的状态/题材/最近编辑/字数筛选及主线总字数、章节进度、质量分、未回收伏笔和最近编辑时间。指标定义见 `docs/implementation/m3-245-dashboard-metrics.md`；API integration 14/14、owner Playwright 9/9 通过。作者确认 `artifacts/ui/candidates/m3-245-dashboard/` 四张 Linux/Chromium 候选为正式 Golden。正常 PR Production CI [44502900100](https://github.com/ruifeng-y/novel-brain/actions/runs/44502900100)、Deployment Smoke [44502899883](https://github.com/ruifeng-y/novel-brain/actions/runs/44502899883) 与 Prototype Parity [44502900204](https://github.com/ruifeng-y/novel-brain/actions/runs/44502900204) 通过，页面提升为 `parity-verified`。
>
> 2026-11-19：#223 完成 new-project 七个必需动作的真实 API 与持久化证据：想法、空白、题材模板、设定导入、旧稿导入、冲突裁决和主创作线蓝图均通过 owner Playwright 断言持久化作品、设定实体、冲突选择、章节顺序及正文。targeted Playwright 13/13 通过；正常 PR Production CI [44514912820](https://github.com/ruifeng-y/novel-brain/actions/runs/44514912820) 与 Deployment Smoke [44514912829](https://github.com/ruifeng-y/novel-brain/actions/runs/44514912829) 通过后，页面提升为 `parity-verified`。
>
> 2026-11-19：#224 完成 work-overview 七个必需动作的真实 API 与持久化证据：继续写作、待处理任务、最近修改、跨卷文风趋势、卷末审计、卷末签收和创作线切换均通过 owner Playwright 与 API 回读断言。targeted Playwright 4/4、完整 owner 语义测试和 Linux Golden 回归通过；正常 PR Production CI [44532653293](https://github.com/ruifeng-y/novel-brain/actions/runs/44532653293) 与 Deployment Smoke [44532653451](https://github.com/ruifeng-y/novel-brain/actions/runs/44532653451) 通过后，页面提升为 `parity-verified`。
>
> 2026-11-19：#225 完成 bible 九个必需动作的真实 API 与持久化证据：九卡生成、卡片编辑、准备度检查、缺失卡片补全、结构化世界铁律、锁定、版本历史、锁定修改请求和解锁均通过 owner Playwright 与持久化回读断言；修改请求使用同一幂等键重放并验证旧值/新值。targeted Playwright 九动作测试、完整 owner 语义测试、四档 Linux Golden 与作者语言扫描通过；正常 PR Production CI [44554877251](https://github.com/ruifeng-y/novel-brain/actions/runs/44554877251) 与 Deployment Smoke [44554877179](https://github.com/ruifeng-y/novel-brain/actions/runs/44554877179) 通过后，页面提升为 `parity-verified`。
>
> 2026-11-20：#226 完成 settings 十个必需动作的真实 API 与持久化证据：设定创建/编辑/删除、人物关系、地图、力量体系、时间线、自定义字段、提案裁决和题材包版本切换均从生产控件触发，并通过实体、领域、字段列表和作品详情回读。正常 PR Production CI [44573477468](https://github.com/ruifeng-y/novel-brain/actions/runs/44573477468) 与 Deployment Smoke [44573478266](https://github.com/ruifeng-y/novel-brain/actions/runs/44573478266) 通过后，页面提升为 `parity-verified`。
>
> 2026-11-20：#227 完成 outline 11 个必需动作的真实 API 与持久化证据：节点创建/编辑、树状/看板/张力/账本视图、卷契约、场景卡、黄金三章选择、排序和锁定均从生产控件触发，并通过后续 GET 或专用接口回读。正常 PR Production CI [44676510957](https://github.com/ruifeng-y/novel-brain/actions/runs/44676510957) 与 Deployment Smoke [44676510790](https://github.com/ruifeng-y/novel-brain/actions/runs/44676510790) 通过后，页面提升为 `parity-verified`。
>
> 2026-11-20：#228 完成 foreshadows 九个必需动作的真实 API 与持久化证据：创建、编辑、埋设、推进、回收、失败回收、放弃、延期和重新检查均从生产控件触发。检查结果与持久化逾期记录 ID 绑定，避免只断言一次 GET。正常 PR Production CI [44694419586](https://github.com/ruifeng-y/novel-brain/actions/runs/44694419586) 与 Deployment Smoke [44694419654](https://github.com/ruifeng-y/novel-brain/actions/runs/44694419654) 通过后，页面提升为 `parity-verified`。
>
> 2026-11-20：#229 完成 writing 18 个必需动作的真实 API 与持久化证据：生成、新章节、续写、整章改写、扩写、缩写、改视角、补钩子、标题、摘要、选区改写、检查、事实确认/驳回、章节批准、事实提交、旧版恢复和版本保存均有 owner spec 断言。章节 rollback 修复为读取目标正文并追加新版本节点。作者确认 `artifacts/ui/candidates/m3-229-writing/` 四档 Golden；正常 PR Production CI [44710611123](https://github.com/ruifeng-y/novel-brain/actions/runs/44710611123) 与 Deployment Smoke [44710611232](https://github.com/ruifeng-y/novel-brain/actions/runs/44710611232) 通过后，页面提升为 `parity-verified`。
>
> 2026-11-19：#221 完成 `auth` 七个必需动作的 API 与持久化证据绑定：每个 UI 动作等待真实 POST 响应，注册/登录/重置密码后验证 `/api/v1/auth/me`，退出后携带旧 session cookie 验证 401。正常 PR Production CI 与独立 Deployment Smoke 均通过；绿色运行链接记录在 issue #221。

## 4. UI issue ownership rules

- Primary page issue must update this row as implementation progresses: production-pending → production-built → parity-verified (or deviation-approved).
- Supporting feature issues must add action/API/state evidence to the page spec and must not declare the whole page parity-verified on their own.
- Package issues #85/#88/#89/#94/#95/#96/#98–#103 integrate cross-page work; they are not substitutes for primary leaf owners.
- #104 is the global closeout for the 17 signed V1 production page rows; #79 closes the M0 subset. #291 owns the post-V1 blueprint prototype and #292 owns its production row; neither may borrow V1 signoff for the new page.
- Entity detail is a full-page state inside the Settings route, selected by `?column=<column>&entityId=<entityId>`; it is not a separate route. It remains a distinct page contract/state surface because the prototype contains a separately testable page panel.
- states is prototype-only and does not count as a production route or release page.

## 5. Page completion checklist

A page cannot transition to parity-verified until all applicable checks pass:

1. Production route loads with the correct authenticated/unauthenticated shell, selected work and selected branch context.
2. Every primary action invokes the real API/Worker contract and produces a persistent, observable result.
3. Loading, empty, error, disabled, permission, partial, conflict, locked, long-content and stale-version states are tested where applicable; each has a clear recovery path.
4. Playwright exercises the page's primary actions and gate transitions against deterministic integration fixtures.
5. The page spec runs at 1440, 1180, 900 and 390 and asserts no horizontal overflow.
6. Production screenshots are captured from a real running production page using the fixed browser/font environment and compared against prototype references.
7. Author signs off the initial production golden; subsequent visual drift is CI-blocking unless a deviation is approved.
8. Author-language scan and prototype_only leakage scan pass.
9. Page issue links the run, screenshots, route, API contracts and sign-off record.

## 6. Prototype baseline regression

Prototype regression remains useful as a separate design-contract test:

```bash
cd prototype
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm test:parity
```

Test source: prototype/tests/parity.spec.ts. The current prototype suite is documented as 74 tests across 19 pages and four viewports. It validates the prototype, not the future production application.

## 7. Production parity entry points

The owning page issue creates its parity spec at apps/web/e2e/parity/<page>.spec.ts and adds a documented command to run it. The expected screenshot output root is artifacts/ui/golden/. Do not commit empty placeholder images or copy prototype screenshots into the production golden folder. If the production package path changes, update this contract before implementation proceeds; do not silently rename or omit the evidence.

## 8. M0 closeout evidence

`apps/web/e2e/parity/m0-closeout.spec.ts` runs the full author journey and a consolidated M0 page pass at 390, 900, 1180 and 1440. The active Golden comparisons in that pass cover auth, dashboard and new-project. account-settings, work-overview, bible, settings, outline and writing are exercised for route, author language and overflow but use attachment screenshots in the current pass. The historical Linux/Chromium M0 baseline evidence is [Production CI #42005502769](https://github.com/ruifeng-y/novel-brain/actions/runs/42005502769).

The nine M0 pages received their initial author approval on 2026-11-05 and their 36 production golden files are committed. Pages changed after that closeout must satisfy the current page row and active comparison requirements; the historical M0 signoff does not override later evidence gaps. Automation alone does not approve future baseline changes.

## 9. M1 closeout evidence

`apps/web/e2e/parity/m1-closeout.spec.ts` covers the integrated M1 author loop and the eight M1 acceptance pages at 390, 900, 1180 and 1440. The page specs add normal `toHaveScreenshot` comparisons including the production routes, page titles, primary actions, representative states, author language and no-horizontal-overflow checks.

#172 adds eight current formal M1 Golden files under `artifacts/ui/golden/entity-detail/` and `artifacts/ui/golden/foreshadows/`; #174 adds 20 representative production-state baselines for bible/settings/outline/writing/account-settings; #176 adds eight normal/long work-overview baselines; #177 adds four account-settings Key-error baselines. The #174 generation evidence is [Production CI #42948984698](https://github.com/ruifeng-y/novel-brain/actions/runs/42948984698).

The author approved the visual direction of the eight M1 acceptance pages on 2026-11-10. #174 completed active comparisons, current formal files, the `foreshadows` loading state and structured `prototype_only` leakage evidence for `entity-detail`. A page becomes `parity-verified` only after the final normal Linux PR run and the per-action persistence audit pass. Automation alone does not approve future baseline changes.
