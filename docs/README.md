# 文档入口（Documentation Map）

> 先看这一页，再按角色进入。**当前设计的是桌面应用（Electron），不是浏览器网页系统**；边界见 [product-form](product-form.md)。
> 本文档集是 **设计/契约交付**，不是可运行应用的完成报告。
> 单一事实源：契约以 `contracts/tokens.json` 为准；评审结论以 `docs/review/review-record.md` 为准；OTA 以 `ota/README.md` 为准。

## 1. 按角色读

| 角色 | 阅读顺序 | 你会得到 |
| --- | --- | --- |
| 产品 / 评审 | [engineering-brief](brief/engineering-brief.md) → [review-record](review/review-record.md) → [quality-review](quality-review.md) | 可行性、范围、P0 处置、C1–C7 条件、文档质量结论 |
| 架构 / 后端 | brief §2/§4 → [module-framework](module-framework.md) → [identity 系统设计](identity/system-design.md) → [contracts/README](../contracts/README.md) → [window-fsm.ts](../contracts/window-fsm.ts) | 六层边界、模块扩展点、身份/权限内核、窗口/状态设计 |
| 前端 / 设计 | [tokens.json](../contracts/tokens.json) → [ui-contract.ts](../contracts/ui-contract.ts) → [identity prompts](stitch/identity-prompts.md) → [stitch handoff](stitch/handoff-manifest.md) → [acceptance](stitch/acceptance.md) | 视觉值、组件 props/状态、身份页面提示词、stitch 验收 |
| 安全 / 合规 | [review-record](review/review-record.md) → C1/C2/C3 → [contracts/README](../contracts/README.md) | 已识别风险、未关闭安全条件、禁止事项 |
| 发布 / 运维 | [ota/README](../ota/README.md) → [release template](../ota/release-ota.workflow.yml) → [development](development.md) | OTA manifest/签名/客户端校验、发布流程、已知阻断 |
| 新人开发 | [development](development.md) → [contracts/README](../contracts/README.md) → [engineering-brief](brief/engineering-brief.md) | 环境、命令、目录、门禁、从哪开始 |

## 2. 文档状态

| 文档 | 状态 | 说明 |
| --- | --- | --- |
| [engineering-brief](brief/engineering-brief.md) | **CONDITIONAL v0.2.1** | 六段设计 + P0 处置 + C1–C7；v0.2.1 仅文档澄清 |
| [review-record](review/review-record.md) | **CONDITIONAL** | 三份独立评审、hash 基线、未关闭条件 |
| [product-form](product-form.md) | 说明文档 | 桌面 Electron，不是浏览器网页系统；H-27 待确认 |
| [module-framework](module-framework.md) | **框架 v1 可执行** | 6 示例模块 / 8 扩展点 / 11 变异 / 生成器；app 接入待 P1 |
| [identity 内核](identity/system-design.md) | **内置可执行** | 公司/用户/角色/部门/岗位/权限/审计；15/15 测试；首页/改密已截图 |
| [identity 控制台](../apps/identity-console/README.md) | **参考实现已渲染** | 8 页（含 AI）+ 用户/审计详情 + 暗色；28 张实拍截图；Stitch 图仍 PENDING |
| [Electron 桌面壳](../apps/desktop/README.md) | **单模块多窗口已跑** | 每模块独立窗口、关闭/重开、Liquid Glass CSS 回退；macOS vibrancy 未真机验收 |
| [打包 / OTA](desktop-release.md) | **Linux 包 + OTA 链路** | unpacked 275MB + AppImage 120MB；OTA 验签/下载/app.asar apply；AppImage 文件替换/签名/公证未做 |
| [architect-draft](brief/architect-draft.md) | 附录/历史稿 | 已被 brief 合并；技术栈以 brief 的 Electron 45.x 为准 |
| [contracts/README](../contracts/README.md) | 可执行 | 150 tokens / 14 组件 / 19 对比度对 / 32 转移 |
| [stitch handoff](stitch/handoff-manifest.md) | 契约就绪 / 视觉 **PENDING** | stitch 尚未交付图；验收器 7/7 自检 |
| [ota/README](../ota/README.md) | 发布/校验管线 **可执行** | 7/7 测试；真实 Release 与自动安装未完成 |
| [quality-review](quality-review.md) | 本次新增 | 八维文档体检结论与缺口 |

状态含义：**可执行** = 有命令与测试证据；**CONDITIONAL** = 有未关闭条件；**PENDING** = 外部交付未到；**附录/历史稿** = 不作为当前事实源。

## 3. 命令（先跑，再看文档）

```bash
npm run gate        # token 漂移 + 契约门禁 + 模块校验 + identity 15/15 + desktop 7/7 + stitch 7/7
npm run ota:test    # OTA manifest/签名/客户端 7/7
node ota/src/cli.mjs --help
```

当前仓库**没有可运行 app**；`npm run gate` 与 `npm run ota:test` 是已存在的真实门禁。不要编造 `pnpm dev` 已可运行。

## 4. 文档规则

1. **单一来源**：视觉值只改 `contracts/tokens.json`；生成物 `apps/.../generated/` 与 `contracts/generated/` 禁止手改。
2. **先证据后结论**：任何“已完成/已通过”必须附命令输出、文件路径或评审记录；没有证据就写 `[待确认]`/`PENDING`。
3. **版本与 hash**：brief/契约变更走 v0.2.x；评审对象要写 sha256；不要评审后静默改语义。
4. **角色边界**：stitch 出图，架构出代码设计；文档不得替对方产出。
5. **链接健康**：提交前跑一次 Markdown 链接检查；全仓 Markdown 链接检查 0 断链。
6. **未关闭项**：C1–C7 与 H 表是唯一 backlog；不要在正文里写“后续补”而不给 owner/日期。

## 5. 当前明确的缺口

- **H-27**：产品形态（桌面 vs 网页）待拍板；默认桌面，改 Web 需重写窗口/OTA 契约。
- **C1**：`contracts/{ipc,module,errors,state}.ts` 与 gate 扩展未落；brief 只有元数据表。
- **C3**：威胁模型/认证/密钥文档未写；安全验收不能签字。
- **H-25/H-26**：token slot 语义角色、未引用 token 审计、doc-ref lint 未落。
- **模块框架**：契约/校验/生成器已落；app 的 build-time registry 与 loaders 接入待 P1（不是文档缺口）。
- **Identity 页面**：参考控制台已接真实 pg API 并渲染出 28 张截图；Stitch 图仍未交付，生产级表单/Electron 接入待 IAM-2。
- **stitch**：视觉稿/切图未交付；当前只有契约、prompt、验收器。
- **OTA**：无 app 构建/签名/公证；GitHub Actions workflow 因 token 无 `workflow` scope 未激活，模板在 `ota/release-ota.workflow.yml`。

## 6. 文档体检

八维评分、证据与下一步见 [quality-review.md](quality-review.md)。结论先说：**架构/契约文档 8/10，开发 onboarding 5/10，文档治理 5/10；整体 PARTIAL，不能写“文档已设计完成”。**
