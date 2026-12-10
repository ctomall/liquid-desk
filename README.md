# LiquidDesk — 工程契约与方案

> 模块化 · 视觉 UI 契约化 · 桌面窗口式 · macOS 27 透明液态玻璃
> 文档入口：[`docs/README.md`](docs/README.md) · 当前设计的是**桌面应用（Electron）**，不是浏览器网页系统（见 [`docs/product-form.md`](docs/product-form.md)）。
> 当前是**设计/契约交付**，不是可运行应用。应用骨架从 P1 开始。

## 现在有什么

| 交付 | 文件 | 状态 |
| --- | --- | --- |
| 工程 brief（六段 + 待确认表） | [`docs/brief/engineering-brief.md`](docs/brief/engineering-brief.md) | **CONDITIONAL**（评审已回） |
| 架构论证（A–H 附录） | [`docs/brief/architect-draft.md`](docs/brief/architect-draft.md) | 已合并 |
| 唯一视觉源（150 tokens） | [`contracts/tokens.json`](contracts/tokens.json) | 可执行 |
| 对比度门禁（19 pairs） | [`contracts/contrast.contract.json`](contracts/contrast.contract.json) | 全 PASS |
| 14 个组件契约 | [`contracts/ui-contract.ts`](contracts/ui-contract.ts) | 可执行 |
| 模块框架（8 扩展点/生成器/清单校验） | [`docs/module-framework.md`](docs/module-framework.md) | 5 示例模块 + 11 变异 PASS |
| 身份/权限内核（公司/用户/角色/部门/岗位） | [`services/identity/README.md`](services/identity/README.md) | 12/12 测试；页面提示词 PENDING |
| 4 类窗口 + 降级契约 | [`contracts/window-contract.ts`](contracts/window-contract.ts) | 可执行 |
| token 生成物 | [`apps/desktop/src/layers/contracts/generated/`](apps/desktop/src/layers/contracts/generated/tokens.css) | 自动生成 |
| stitch 交付契约 | [`docs/stitch/handoff-manifest.md`](docs/stitch/handoff-manifest.md) | stitch PENDING |
| stitch prompt pack | [`docs/stitch/prompt-pack.md`](docs/stitch/prompt-pack.md) | 可用 |
| stitch 验收器 | [`scripts/check-stitch-handoff.mjs`](scripts/check-stitch-handoff.mjs) | 自检 7/7 |
| OTA 发布/校验管线 | [`ota/README.md`](ota/README.md) | 本地 7/7 测试；仓库已建，workflow 模板待激活 |
| 技术评审记录 | [`docs/review/review-record.md`](docs/review/review-record.md) | CONDITIONAL（C1–C7） |

## 一条命令验证契约

```bash
npm run gate   # tokens:check + 契约门禁 + 模块校验 + identity 12/12 + desktop 7/7 + stitch 7/7
```

契约层已实际运行通过（证据：[`evidence/contracts-validation.txt`](evidence/contracts-validation.txt)）。stitch 尚未交付，`check-stitch-handoff.mjs` 默认运行失败是预期状态，不是缺陷。

## 文件边界

```text
contracts/    唯一契约层：视觉 token、对比度、组件、窗口；只能经生成物进入代码
scripts/      token 生成、契约门禁、stitch 验收；零依赖，可在本地/CI 跑（CI 配置待 H-20 授权）
docs/brief/   工程 brief 与架构论证
docs/stitch/  stitch 交付清单、prompt、验收与 token 底稿
stitch/       stitch 的实际交付（PENDING，不在本仓库当前范围）
evidence/     已执行命令的输出，供评审复核
```

## 角色边界

- **stitch**：出视觉稿、切图、token 表、组件状态图、标注；不写代码、不定 token。
- **Backend Architect / lead**：模块架构、接口、窗口/状态/错误/测试设计、UI 契约的代码映射；不出视觉稿。
- **Technical Review Team**：架构 / 安全 / 验收边界评审；结论落 [`docs/review/review-record.md`](docs/review/review-record.md)。

## 下一步

1. 评审团给出 PASS/CONDITIONAL/FAIL 与阻断项；lead 处置并更新 brief。
2. stitch 按 [`prompt-pack.md`](docs/stitch/prompt-pack.md) 出图，按 [`acceptance.md`](docs/stitch/acceptance.md) 过 G1/G2/G3。
3. P1：初始化 pnpm/Electron 骨架，接入 token 生成与 dependency-cruiser，落地 L0 单窗口。
4. OTA：按 [`ota/README.md`](ota/README.md) 生成密钥、接入 app 构建与平台签名，再启用 `.github/workflows/release-ota.yml`。

## 未做的事（避免误读）

- 没有 `package.json`、没有可运行应用、没有 E2E 结果。
- 没有生成界面视觉稿；`docs/stitch/prompt-pack.md` 是给 stitch 的输入，不是成品图。
- 没有声称 macOS 27 公开 API 一定可用；L2 是条件目标，先 spike 后承诺。
