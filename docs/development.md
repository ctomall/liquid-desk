# 开发 Quickstart（当前阶段）

> 现状：**契约/评审/OTA 工具链可跑；应用骨架未建。**
> 不要按“完整 Electron 项目”预期执行；本页告诉你现在能跑什么、不能跑什么、P1 从哪开始。

## 1. 环境

| 项 | 要求 |
| --- | --- |
| Node | **>= 22.18**（当前验证 24.22.3；`contracts/*.ts` 通过 Node type stripping 直接 import） |
| 包管理 | 当前无依赖；`npm` 即可。P1 应用阶段再引入 pnpm |
| 平台 | Linux/macOS 均可跑契约与 OTA 测试；macOS 真机/签名/公证未验证 |
| Git | 已初始化，分支 `main`，远端 `ctomall/liquid-desk` |

## 2. 先跑四条命令

```bash
node --version                 # 必须 >= 22.18
npm run gate                   # 契约门禁 + 模块校验 + stitch 自检
npm run ota:test               # OTA 7/7
npm run modules:validate       # 模块框架 + 11 变异
npm run identity:test          # 身份/权限内核 14/14
npm run identity:screenshots   # 参考控制台 28 张截图（需要 Chromium）
node scripts/create-module.mjs --self-test  # 模块生成器
node ota/src/cli.mjs --help    # OTA 命令
```

预期：

```text
CONTRACT VALIDATION PASS — 150 tokens, 19 contrast pairs, 12/12 mutations blocked
MODULE VALIDATION PASS
identity: 12 tests / 12 pass
desktop window-fsm: 4 tests / 4 pass
STITCH HANDOFF SELF-TEST PASS (7/7 mutations blocked)
ℹ tests 7
ℹ pass 7
```

`check-stitch-handoff.mjs` 默认运行仍会失败：stitch 尚未交付图，这是 **PENDING**，不是脚本 bug。

## 3. 目录

```text
contracts/            唯一契约层：tokens / 对比度 / 组件 / 窗口 / FSM
  generated/          由 build-tokens 生成，禁止手改
scripts/              token 生成、契约门禁、stitch 验收
apps/desktop/.../generated/  tokens.css/ts/native（应用侧生成物）
modules/               模块 manifest + 示例 + _template 脚手架
services/identity/     公司/用户/角色/部门/岗位/权限内核（PostgreSQL）
apps/identity-console/  参考控制台（真实 pg API；8 页（含 AI）+ 详情 + 暗色）
apps/desktop/           Electron 45.7 壳 + window-fsm + Xvfb 截图
scripts/render-identity-screenshots.mjs  Chromium 实拍截图
docs/                 文档入口、brief、评审、stitch、开发/质量
ota/                  manifest/签名/客户端/CLI/测试/release 模板
evidence/             已执行命令输出
```

## 4. 常用命令

```bash
npm run tokens         # 重新生成 tokens.css / tokens.ts / native-tokens.json / token-names.ts
npm run tokens:check   # 生成物漂移检查
npm run validate       # 10 类契约门禁 + 12 变异
npm run stitch:check   # stitch 交付验收（当前预期失败）
npm run stitch:selftest
npm run ota:test
npm run modules:validate
npm run modules:selftest
npm run identity:test
```

**改 token 的正确姿势：** 改 `contracts/tokens.json` → `npm run tokens` → `npm run validate` → 更新视觉基线。不要直接改生成物，也不要在组件里写死颜色/圆角/时长。

## 5. 门禁与证据

- 契约门禁：`evidence/contracts-validation.txt`
- stitch 自检：`evidence/stitch-handoff-selftest.txt`
- stitch 真实交付：`evidence/stitch-handoff-status.txt`（当前 PENDING）
- OTA：`node --test ota/test/ota.test.mjs`；测试覆盖签名篡改、错误公钥、制品篡改、端到端下载。
- 评审：`docs/review/review-record.md`；基线 hash 写在该文件 §0。

## 6. 不要做

- 不要在没有 app 构建/签名的情况下创建“可用”Release 或 `latest.json`。
- 不要把 `.github/workflows/*` 当普通文件推送：当前 token 无 `workflow` scope，GitHub 会拒绝；用模板或网页添加。
- 不要把 PAT 写进客户端/仓库；OTA 客户端只持公钥。
- 不要把 `docs/brief/architect-draft.md` 当最新事实源；它已被 brief 合并，只作附录。
- 不要为了过门禁改测试阈值/删用例；本轮门禁是 12+7 个变异，不是装饰。

## 7. P1 从哪开始

1. 在 `apps/desktop/` 初始化 Electron + React + TS + Vite（pnpm），并接入 `modules/registry.json` 的 build-time registry。
2. Identity API 客户端接 `services/identity`，先做登录/用户/角色/组织/岗位/审计/AI 8 页。
2. 接入 `contracts/generated/tokens.css` 与 `token-names.ts`，确保 UI 不硬编码视觉值。
3. 建 `main/preload/renderer` 骨架，BrowserWindow 只由 `services/window-adapter` 创建。
4. 接 dependency-cruiser + ESLint + typecheck；先拦种子违规，再写功能。
5. 按 brief §6 P1 退出标准验收：3 个示例模块、环依赖报错、L0 单窗口、首屏基线。

## 8. 故障排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `ERR_UNKNOWN_FILE_EXTENSION` / TS import 失败 | Node < 22.18 | 升级 Node；或预编译 contracts |
| `check-stitch-handoff` exit 1 | stitch 未交付 | 预期；先跑 `--self-test` 验证验收器 |
| `npm run tokens:check` 失败 | 生成物漂移 | `npm run tokens` 后重跑 |
| OTA `latest.json` 404 | 还没有真实 Release | 先完成 app 构建/签名/发布，不要伪造 |
| GitHub 拒绝 workflow 文件 | token 无 `workflow` scope | 用模板/网页添加或换 token |
