# 模块框架：后期加功能不改核心

> 目标：**manifest 驱动的可增长模块结构**。后期按实际情况增加 `feature.*` 模块，只加模块目录 + 注册，不改 core shell、不复制 shell 逻辑。
> 非目标：v1 不做第三方动态插件市场、不做远程加载、不做热插拔；这些是 H-09 之后的独立议题。

## 1. 先分清“层”和“模块”

| 概念 | 作用 | 例子 |
| --- | --- | --- |
| 六层 | 横向技术分层，依赖方向固定 | contracts / core / services / state / windowing / ui |
| 模块 | 纵向业务切片，通过扩展点接入 shell | feature.sessions / feature.insights / feature.reports |

**增加功能模块不是增加第七层。** 模块只依赖 `contracts` + shell 提供的端口，不直接 import core/services 实现，也不 import 另一个 feature。

## 2. 模块类型

| kind | 作用 | 依赖规则 | 示例 |
| --- | --- | --- | --- |
| `core` | 壳/导航/布局/命令面板，必须 onStartup | 不依赖 feature；required=true | `core.workbench` |
| `feature` | 业务切片，按需激活 | 可依赖 core；**禁止 feature→feature** | `feature.sessions` |
| `theme` | token/profile/材质策略 | 可独立或依赖 core | `theme.liquid` |
| `integration` | 外部系统适配 | 可依赖 core；不承载 UI 业务 | `integration.telemetry` |

## 3. 八个扩展点

| 扩展点 | manifest 字段 | 运行时 | 约束 |
| --- | --- | --- | --- |
| 路由 | `contributes.routes[]` | `loaderId` → 页面 | 全局唯一；role=main/panel |
| 插槽 | `contributes.slots[]` | nav/toolbar/sidebar/statusbar | slot 只允许 4 个；order 整数 |
| 命令 | `contributes.commands[]` | 命令面板/快捷键 | 快捷键全局唯一 |
| 面板 | `contributes.panels[]` | dock/可拆出 panel | `windowId` 必须存在 |
| 设置 | `contributes.settings[]` | 设置页 section | order 排序 |
| 服务 | `contributes.services[]` | 依赖注入 token | token 全局唯一 provider |
| 事件 | `contributes.events[]` | 发布/订阅 | 类型非空；不能替代状态真相 |
| 窗口 | `contributes.windows[]` | window spec 模板 | `routeId` 必须存在；role 只允许 4 类 |

**贡献点全局键：** `contributionKey(moduleId, localId)`，例如 `feature.sessions/route:list`；模块内 id 只保证局部唯一，shell 做全局冲突检测。

## 4. Manifest 示例（feature.reports）

```json
{
  "id": "feature.reports",
  "name": "Reports",
  "version": "0.1.0",
  "contractVersion": 2,
  "kind": "feature",
  "entry": { "main": "index.ts", "renderer": "renderer/main.tsx" },
  "dependsOn": [{ "id": "core.workbench", "range": "^0.1.0" }],
  "provides": ["ld.reports"],
  "requires": ["ld.workbench"],
  "activation": ["onDemand"],
  "permissions": ["state:read", "ui:slot", "command:register"],
  "contributes": {
    "routes": [{ "id": "main", "role": "main", "loaderId": "reports.main" }],
    "slots": [{ "id": "nav", "slot": "nav", "order": 100, "loaderId": "reports.nav" }],
    "commands": [{ "id": "open", "title": "打开Reports", "loaderId": "reports.open" }],
    "panels": [],
    "settings": [],
    "services": [{ "token": "ld.reports", "lifetime": "singleton" }],
    "events": [],
    "windows": []
  }
}
```

**manifest 必须 JSON-safe**：不放函数、不放 React 组件、不放 loader。函数只在 `ModuleRuntimeRegistration.loaders` 里，由 main/renderer 注册表持有。

## 5. 运行时生命周期

```text
discover(registry.json)
  → schema validate
  → id/kind/contractVersion validate
  → build graph + cycle check
  → provider/requires resolve
  → register (sync, no IO)
  → activate (async, timeout; onStartup/onDemand/onCommand/onWindow)
  → deactivate（逆序，dispose）
```

- 核心模块失败 = 致命；可选 feature 失败 = 隔离并 degraded，不拖垮主窗。
- 可选依赖缺失只 warning，不阻断；required 缺失直接失败。
- 激活顺序由拓扑排序决定；同层按 module id 字典序，保证可复现。
- 模块失败不写坏全局状态；`register` 失败要回滚已注册的贡献点。

## 6. 依赖规则（硬约束）

1. **feature 不得依赖 feature。** 共享走 `contracts`、service token、event；不要 import `../feature.x`。
2. feature 可依赖 `core`/`integration`/`theme`（按 manifest range），不能依赖 `services/state/ui` 实现。
3. `provides` 与 `contributes.services` 必须一致；`requires` 必须有唯一 provider。
4. 依赖图必须无环；可选依赖缺失允许，但必须登记 warning。
5. 模块不创建 BrowserWindow；需要窗口时用 `window:create` 权限 + `contributes.windows`，由 windowing 执行。
6. 视觉值只来自 `contracts/tokens.json`；模块里不写死颜色/圆角/时长。

## 7. 权限（deny-by-default）

| 权限 | 允许 |
| --- | --- |
| `state:read/write` | 读写声明的 slice；不直接读别人 state |
| `window:create/control` | 通过 windowing 端口创建/控制窗口 |
| `ui:slot` | 向 4 个 slot 注入 |
| `command:register` | 注册命令面板项 |
| `network` | 受控网络端口；不允许直连任意地址 |
| `fs:userData` | 仅 userData 子路径（建议只给 integration） |
| `clipboard` | 显式用户动作 |
| `native:glass` | 仅 glass bridge；feature 默认不授 |

v1 只支持随应用签名发布的内置模块；第三方插件/权限沙箱不在 v1（H-09）。

## 8. 后期加模块：6 步

```bash
# 1. 生成（默认 feature；core/theme 手工维护）
node scripts/create-module.mjs --id feature.reports --name Reports --out modules --register

# 2. 改 manifest：依赖/权限/扩展点
# 3. 实现 renderer/main.tsx、nav.tsx、command.ts
# 4. 跑模块校验
npm run modules:validate

# 5. 跑全量门禁
npm run gate

# 6. 在 app 的 build-time module registry 里注册 entry（P1 app 骨架接入后）
```

生成器自测：`node scripts/create-module.mjs --self-test`（7 个文件）；校验器自测 11 个变异（重复 ID、未知依赖、环、feature→feature、未知权限、重复贡献点、缺失 service、未知 slot、版本不匹配、缺 core、快捷键冲突）。

## 9. 目录模板

```text
modules/<module-id>/
├── manifest.json       # 扩展点/依赖/权限；JSON-safe
├── README.md
├── index.ts            # ModuleRuntimeRegistration + loaders
├── renderer/
│   ├── main.tsx        # route
│   ├── nav.tsx         # slot
│   └── command.ts      # command
└── test.mjs
```

示例模块（只有 manifest，不是已实现代码）：`core.workbench`、`feature.sessions`、`feature.insights`、`theme.liquid`、`feature.identity`；见 [`modules/registry.json`](../modules/registry.json)。

## 10. 什么时候拆模块

| 信号 | 拆模块 | 只扩展现有模块 |
| --- | --- | --- |
| 有独立生命周期/激活时机 | ✅ | |
| 有独立权限/数据边界 | ✅ | |
| 有独立 owner/发布节奏 | ✅ | |
| 只是同一业务的新页面 | | ✅ |
| 与现有模块强共享状态 | | ✅（先抽 service/event） |

**不要一个页面一个模块。** 模块是边界，不是路由分组。

## 11. 反模式

- feature 直接 import 另一个 feature。
- manifest 里塞函数/React 组件/loader。
- 用全局 store 当跨模块总线。
- 模块自己 `new BrowserWindow` 或直接调 IPC。
- 把 token 值复制到模块 CSS/TSX。
- 用文件系统遍历顺序决定激活顺序。
- 在 v1 承诺第三方热插拔/远程模块。

## 12. 验收与路线

```bash
npm run modules:validate   # 6 示例模块 + 11 变异
npm run modules:selftest   # validator + generator 自测
npm run gate               # 契约 + 模块 + stitch 自检
```

- **M1（本轮）**：契约、示例 manifest、清单校验、生成器、文档。
- **M2（P1）**：app 骨架接入 registry、loaders、贡献点注册、失败隔离；两个真实 feature 模块。
- **M3（H-09 之后）**：第三方插件沙箱/签名/权限；不在 v1。

验收标准：新增一个 `feature.*` 模块只改 `modules/` + registry，不改 `contracts/core`；校验器能拦住 11 类错误；生成器能产出可校验的 manifest；文档能指导新人按 6 步接入。
