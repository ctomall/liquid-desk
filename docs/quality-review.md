# 开发技术文档质量评审

> 问题：**开发技术文档有没有设计好？**
> 结论：**架构/契约文档设计得好（8/10）；开发 onboarding 与文档治理还没闭环（5/10、4/10）；整体 PARTIAL，不能写“文档完成”。**
> 评审对象：`README.md`、`docs/`、`contracts/README.md`、`ota/README.md`；不含尚未交付的 stitch 视觉稿与未实现的应用代码。

## 1. 先给结论

| 维度 | 评分 | 判断 |
| --- | --- | --- |
| 入口与导航 | 7/10 | 有 root README、brief、review；**本次新增 docs/README 角色入口**，但仍缺每篇文档的 owner/更新日期 |
| 单一事实源 | 9/10 | tokens 唯一源 + 生成物 drift；brief 与 review 的 hash 一致；architect-draft 已标为附录 |
| 决策记录（ADR） | 5/10 | 决策在 brief 附录 + review record；**没有独立 ADR 文件**；本次补 ADR 索引/模板，历史 6 条仍只在附录 |
| 可执行命令 | 9/10 | `npm run gate` 10 类门禁 + 12 变异；`npm run ota:test` 7/7；evidence 已落盘 |
| 开发 onboarding | 5/10 | **本次新增 docs/development.md**；但 app 骨架不存在，`pnpm dev`/build 尚不可用 |
| 安全/威胁模型 | 4/10 | review record 有风险清单；**C1 安全契约、C3 威胁模型/认证密钥未写**，不能签字 |
| 变更治理 | 5/10 | v0.2.0 + hash + C1–C7；**无 doc-ref lint/CI、无 CHANGELOG、无 ADR 生命周期** |
| 证据链 | 9/10 | 命令输出、评审记录、远端 commit、账本记录均可复核 |

**一句话：** 这套文档能支撑“方案评审 + 契约开发”，但还不能支撑“新同学独立跑起来 + 安全验收 + 版本发布”。差的是**落地文档与治理**，不是架构叙事。

## 2. 八维证据

### 2.1 入口与导航（PARTIAL → 本次补入口）

- 已有：root [`README.md`](../README.md) 有交付状态、命令、边界；brief/review/contracts/stitch/ota 互相有链接。
- 缺口：没有“按角色读什么”的索引；新人不知道先看 brief 还是先跑 gate；没有每篇文档的 owner/更新日期。
- 本次修复：新增 [`docs/README.md`](README.md)（角色入口、状态图例、文档规则、缺口）、[`development.md`](development.md)（quickstart）。
- 剩余：每篇文档头部加 owner/updated/status 元数据（建议 H-26 一起做）。

### 2.2 单一事实源（PASS）

- `contracts/tokens.json` 是唯一视觉源；生成物 `apps/desktop/src/layers/contracts/generated/` 与 `contracts/generated/` 有 drift 门禁。
- 证据：`npm run tokens:check` + `validate-contracts` [4/10] PASS。
- brief 的 sha256 为 `7fc04887f3a85bed…`，review-record 中记录一致（`grep -c` 命中 2 处）。
- `architect-draft.md` 已标注“已合并、以 brief 为准”，避免第二事实源。

### 2.3 决策记录（PARTIAL）

- 已有：brief 附录 A 的 ADR-001…006；review-record 的 P0/P1 处置与 C1–C7。
- 缺口：没有独立 `docs/adr/NNNN-*.md`，无法按决策单独引用/废弃；ADR 没有 status/date/supersedes。
- 本次修复：新增 [`docs/adr/README.md`](adr/README.md)（索引 + 模板 + 规则），历史 6 条仍指向 brief 附录，待拆分。
- 风险：1519 行 architect-draft 与 824 行 brief 并存；文档读者可能引用旧结论。

### 2.4 可执行命令（PASS）

```text
npm run gate
[1/10] tokens.schema.json PASS 150 tokens
[5/10] 对比度门禁 PASS 19 pairs × 6 wallpapers × 2 themes
[7/10] UI 契约 PASS 14 components
[9/10] 窗口 FSM PASS 32 transitions
[12/12] 变异自检 PASS 12/12
CONTRACT VALIDATION PASS
STITCH HANDOFF SELF-TEST PASS (7/7)
npm run ota:test → tests 7 / pass 7
```

- 命令、预期输出、失败含义都写进 docs/development；不是“跑一下就知道”。
- 未执行项明确标注：tsc/ESLint/Playwright/macOS 真机/性能/axe。

### 2.5 开发 onboarding（PARTIAL）

- 本次新增 [`development.md`](development.md)：Node 版本、四条命令、目录、常用脚本、门禁证据、不要做、P1 起点、故障排查。
- 缺口：**没有可运行 app**；没有 package-lock/pnpm-workspace、没有 Electron 构建、没有 `pnpm dev`。文档必须明确这一点，不能把设计稿写成可运行项目。
- 结论：onboarding 文档现在“知道下一步做什么”，但还不能“clone 即运行”。

### 2.6 安全/威胁模型（FAIL）

- 已有：review-record 的安全 P1-1…P1-6 与 C1–C3；brief 有 IPC 元数据、sender、CSP、诊断脱敏规则。
- 缺口：
  - 没有 `docs/threat-model.md`（资产、信任边界、STRIDE、测试 ID）；
  - 没有 `contracts/{ipc,module,errors,state}.ts` 可执行契约；
  - 没有 Keychain/认证/密钥设计；
  - 没有 CI 签名/公证流程。
- 结论：安全文档是“有风险清单”，不是“可验收的安全设计”。C1/C3 关闭前不能写安全 PASS。

### 2.7 变更治理（PARTIAL）

- 已有：v0.2.0 / contractVersion 2、基线 hash、C1–C7、H-01…H-26、评审记录不写 PASS。
- 缺口：
  - 没有 doc-ref lint（token 名/章节/快捷键交叉检查）；
  - 没有 CI 文档检查/GitHub Actions（workflow 文件因 `workflow` scope 未激活）；
  - 没有 CHANGELOG/发布说明模板；
  - ADR 没有生命周期；
  - 文档没有 owner/updated 元数据。
- 结论：机制方向对，执行未闭环。

### 2.8 证据链（PASS）

- `evidence/contracts-validation.txt`、`evidence/stitch-handoff-selftest.txt`、`evidence/stitch-handoff-status.txt`。
- `docs/review/review-record.md` 记录三份评审、P0 处置、hash、C1–C7。
- 远端仓库 <https://github.com/ctomall/liquid-desk>，commit `d806c8f`；token 未入库。
- PUA 台账 #890 / line 891（上一轮 OTA 交付），rating null。

## 3. 发现项（按文档影响排序）

| # | 发现 | 影响 | 处置 |
| --- | --- | --- | --- |
| D1 | 无 docs 入口/角色路径 | 新人不知道读哪篇 | **本次修复**：docs/README |
| D2 | 无开发 quickstart/命令解释 | clone 后无法推进 | **本次修复**：development.md |
| D3 | 无威胁模型/认证密钥 | 安全验收不可签 | OPEN C3 / H-19 |
| D4 | IPC/manifest/error/state 无可执行契约 | 权限/错误码不可测 | OPEN C1 / H-17 |
| D5 | ADR 只在 brief 附录 | 决策不可单独引用 | PARTIAL：ADR 索引/模板已加；6 条待拆分 |
| D6 | 无 doc-ref lint/CI | 章节/token/快捷键会漂移 | OPEN H-26 |
| D7 | architect-draft 与 brief 并存 1519 行 | 旧结论被误引 | 已标附录；建议归档/拆 ADR |
| D8 | 无 CHANGELOG/发布说明 | 发布不可追溯 | OPEN（低优） |
| D9 | stitch 视觉稿未交付 | 设计验收无法开始 | PENDING（外部） |
| D10 | OTA workflow 未激活 | 不能自动发布 | OPEN（token `workflow` scope） |
| D11 | H 表 owner 是角色非实名 | C6 会签未完成 | OPEN C6 |
| D12 | 文档无 owner/updated 元数据 | 过期无人认领 | 建议随 H-26 一起做 |
| D13 | 未单列“桌面 vs 网页”产品形态 | 读者误以为是网页系统 | **本次修复**：product-form.md + H-27 |
| D14 | 无“后期加模块”框架/示例/生成器 | 每加功能都可能改 core | **本次新增**：module-framework + 6 示例 + 校验/生成器；app 接入待 P1 |
| D15 | 无身份/权限内核与公司/部门/岗位模型 | 页面只能画壳，权限不可执行 | **本次新增**：services/identity + 14 测试 + 8 页提示词；UI 接入待 IAM-2 |
| D16 | 只有提示词，没有可看的真实页面 | stitch 未回时无法验证布局/权限态 | **本次新增**：apps/identity-console + 28 张 Chromium 截图 + 完整写路径；Stitch 图仍 PENDING |
| D17 | 无真实桌面壳/窗口状态机 | 浏览器页不能证明 Electron 窗口 | **本次新增**：Electron 45.7 + desktop tests 7/7 + Xvfb 7 张；maximize 未验收 |
| D19 | 内核无 AI 框架边界 | AI 只能外挂脚本，无租户/权限/审计 | **本次新增**：ai_providers/models/sessions/messages/runs/usage + mock adapter + AI 页；真实 provider/RAG/tool 执行未做 |
| D18 | 无打包/签名/OTA 安装链路 | 窗口跑起来但发不出去 | Linux unpacked + AppImage ✅；OTA 检查/下载/验签 ✅；app.asar + AppImage 文件替换 ✅；完整 relaunch/签名/公证 ❌ |

## 4. 验收结论

**“设计好了”要分两层：**

- **架构/契约/评审文档：是。** 结构、单一来源、可执行门禁、证据链都成立；brief + review + contracts + ota 能支撑 P1 开发。
- **开发技术文档：还不完整。** 缺威胁模型、可执行 IPC/模块/错误契约、文档 lint、ADR 生命周期、CHANGELOG；app 未实现，onboarding 只能写到“下一步”。

**综合：PARTIAL（架构文档 8/10，开发文档 5/10，治理 4/10）。** 不建议对外说“技术文档已完成”；可以说“方案与契约文档可评审，开发落地文档在补”。

## 5. 下一步（带 owner/截止）

| 动作 | Owner | 截止 |
| --- | --- | --- |
| 写 `docs/threat-model.md`（资产/边界/STRIDE/测试 ID） | 安全 + 产品 | 2026-12-15 |
| 落 `contracts/{ipc,module,errors,state}.ts` + gate | 架构 + 安全 | 2026-12-17 |
| doc-ref lint + 文档 owner/updated | lead | 2026-12-12 |
| 拆分 ADR-001…006 到 `docs/adr/` | lead | 2026-12-18 |
| 加 CHANGELOG/发布说明模板 | 发布 owner | 2026-12-18 |
| stitch 视觉交付 | 设计/stitch | 2026-12-12 |
| 激活 OTA workflow（workflow scope/网页） | lead + 用户 | 2026-12-11 |

## 6. 复跑证据

```bash
find docs contracts ota -type f | sort
wc -l docs/brief/engineering-brief.md docs/review/review-record.md ota/README.md
npm run gate
npm run ota:test
# Markdown 链接检查：全仓 0 断链（本次审计脚本）
```
