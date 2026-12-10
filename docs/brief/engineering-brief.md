# LiquidDesk 工程 Brief

> 模块化 · 视觉契约化 · 桌面窗口式 · macOS 27 透明液态玻璃
> 版本 **0.2.1（文档澄清稿）** · 2026-12-10 · 作者：Backend Architect（受 lead 委派）· 评审：Technical Review Team（架构 / 安全 / 验收边界）
> 完整架构论证见 [`architect-draft.md`](architect-draft.md)；契约代码见 [`contracts/`](../../contracts/README.md)。

| 项 | 内容 |
| --- | --- |
| 产品代号 | LiquidDesk（正式名称 [待确认 H-01]） |
| 一句话目标 | 用一套可强制的视觉与窗口契约，承载可插拔模块的 macOS 桌面工作台（会话 / 指标 / 任务 / 知识）。 |
| 交付形态 | Electron 桌面应用：主窗口 + 可拆出面板 + 模态对话框 + utility 窗口 |
| 评审状态 | **CONDITIONAL** — 三份独立评审已回；P0 已修，剩余条件见 §1.5 与 [`review-record.md`](../review/review-record.md) |
| 关键证据 | `npm run gate`：150 tokens / 19 contrast pairs / 12 变异自检全 PASS；stitch 验收器自检 7/7 PASS |

---

## 0. 工程上下文

缺失或未拍板的项用 `[待确认]` 保留，不得由实现者静默猜测后固化。

| 维度 | 当前结论 | 状态 |
| --- | --- | --- |
| 编程语言 | TypeScript 5.x（严格模式） | 建议，minor 版本 [待确认] |
| 框架 | Electron **45.x**（2026-12-10 `npm view electron version` 实查 **45.7.0**）+ React 19 + Vite | Electron 45 为当前 stable；启动时锁定精确版本 |
| UI 渲染 | Chromium（Electron 内置）；CSS Modules + 生成的 CSS 变量；不使用任意值 utility-first 作为主样式层 | ADR-006 |
| 状态管理 | Zustand（应用/视图状态）+ 手写强类型窗口 FSM（纯 reducer） | ADR-002 |
| 包管理 | pnpm workspace（v1 不拆独立 npm 包） | ADR-004 |
| 目标平台 | macOS 26+ 作为 L1 材质基线；**“macOS 27 液态玻璃”是视觉目标，不是已确认的公开 API** | [待确认 H-02] |
| 最低系统 | macOS 26 [待确认]；L0 可在更低版本完整可用 | [待确认 H-02] |
| 窗口形态 | 主窗口（单实例）+ 可停靠面板（窗口内 dock，可拆出为独立窗口）+ 模态对话框 + utility | 已定 |
| 产品形态 | **桌面应用（Electron）**：renderer 用 Web 技术渲染，但不是浏览器网页/SaaS；窗口 chrome、vibrancy、安装/OTA 都是桌面能力 | 已定；H-27 待确认是否改为 Web |
| 仓库路径 | `/home/pro/cto-crm`（业务代码为空，greenfield；已有契约/脚本/文档） | 已核实 |
| 入口文件（规划） | `apps/desktop/src/main/bootstrap.ts` → `preload/index.ts` → `renderer/bootstrap.tsx` | P1 创建 |
| 现有组件目录 | 无；现有可执行资产为 `contracts/`、`scripts/`、生成物 | 已核实 |
| 契约命令（已落地） | `npm run gate` = tokens:check + 10 类门禁 + 12 变异 + stitch 自检 7/7 | 已执行 PASS |
| 应用构建命令（规划） | `pnpm build:tokens && pnpm build`（P1 落地） | [待确认 P1] |
| 应用运行命令（规划） | `pnpm dev`（P1 落地） | [待确认 P1] |
| 设计输入 | stitch 交付目录 `stitch/`，清单 [`docs/stitch/handoff.json`](../stitch/handoff.json) | **PENDING** |
| 性能目标 | 冷启动 ≤1600ms、热启动 ≤1000ms；3 玻璃窗口拖拽/缩放 p95 帧 ≤16.7ms；首屏 JS ≤350KB gzip；tokens CSS ≤40KB gzip | 建议值，基线机型 [待确认 H-07] |
| 包体积 | macOS arm64 DMG ≤110MB、安装后 `.app` ≤260MB、增量更新 ≤40MB | [待确认] |
| 可访问性 | WCAG 2.2 AA 为设计目标；正文 4.5:1、大字号/非文字 3:1、命中区 ≥24px、全键盘可达、Reduce Transparency/Motion 降级 | [待确认 H-12] |
| 安全要求 | `contextIsolation`/`sandbox` 开、`nodeIntegration` 关、CSP、typed IPC + sender 校验、禁止远程内容、签名公证 | 已定原则 |
| 分发方式 | Developer ID 公证为主；MAS 是否并行 [待确认 H-03]，直接影响 native bridge 可行性 | [待确认 H-03] |
| 其他不可妥协 | ① 模块化 ② 视觉契约化 ③ 桌面窗口式 ④ macOS 27 液态玻璃风格；四项不得改名换义 | 已定 |

**当前仓库实际状态：** 已有契约、脚本、文档与零依赖 `package.json`（契约工具可跑）；没有应用依赖、没有可运行应用。任何“已实现/可运行”的说法都必须等 P1 骨架落地后用命令输出证明。

---

## 1. 一页结论

### 1.1 可行性

**可行，但必须把“真液态玻璃”拆成两级交付，不能把系统级真材质作为 v1 的隐含前提。**

- **v1 必须交付（MUST）**：六层模块骨架、token 单一来源与门禁、桌面多窗口与生命周期 FSM、main 单写者状态同步、持久化/恢复、**L0 不透明降级 + L1（macOS `vibrancy` + CSS 表面合成）**。全部落在 Electron 公开能力内。
- **v1 条件目标（SHOULD）**：**L2 原生液态玻璃桥**。需要 macOS 27 SDK、原生代码、签名/公证/渠道审核；必须独立 spike、独立 go/no-go，不阻塞 MUST。
- **可工程化强制**：模块边界由 dependency-cruiser/ESLint/CI 拦住；视觉值由 token 生成物 + 硬编码扫描 + 对比度门禁拦住。不能只靠 code review 的自觉。

**已知保真度缺口（必须写进验收口径）：** Electron `vibrancy` 是 macOS `NSVisualEffectView` 材质，不是 Liquid Glass 的动态折射/镜面高光；CSS `backdrop-filter` 只作用于窗口内合成栈，无法可靠取样窗口后方桌面。**L1 = 原生底材 + 窗口内表面合成，不是纯 CSS 复刻；v1 的验收是“L0/L1 视觉与性能达标”，不是“与系统原生逐像素一致”。**

### 1.2 三个关键风险

| # | 风险 | 触发原因 | 影响 | 缓解 | 残余风险 |
| --- | --- | --- | --- | --- | --- |
| R1 | 液态玻璃保真度不足 | Electron 材质 ≠ macOS 27 真材质；native bridge 可能受公开 API/审核限制 | 视觉验收返工、预期失控、里程碑被 L2 拖垮 | L0/L1 为 MUST，L2 独立 spike + feature flag + 双渠道构建；三层材质矩阵按场景签字 | 与系统原生仍有可见差异；需在 brief 中持续披露 |
| R2 | 透明窗口性能与稳定性 | 透明窗口叠 `vibrancy`/`backdrop-filter`/大面积阴影/高分屏，离屏合成与过度绘制放大 | 拖拽/缩放掉帧、发热、白屏、合成异常 | 每窗口仅一个玻璃根；禁止滚动内容内嵌模糊；并发玻璃窗口上限 3；resize 冻结模糊；遮挡暂停动画；L0 手动/自动降级；专项性能门禁 | 低端 Intel/外接 5K/低电量仍需实测 [待确认 H-07] |
| R3 | 契约在交付压力下失效 | 硬编码一个 hex/圆角/时长、跨层直接 import 短期最快 | 直接违反四项硬约束中的两项；主题/降级/回归失控 | 视觉值只经生成物；CI 硬编码扫描 + token 漂移 + 对比度门禁；依赖方向三重拦截；例外登记 owner/到期日 | 例外清单被滥用；需每月审计并在评审曝光 |

**次级风险：** 多窗口状态一致性（main 单写者 + revision 协议）、显示器变化导致窗口恢复错位、native bridge 崩溃拖垮整窗（隔离进程 + L1 降级）。

### 1.3 需要拍板的三件事

1. **接受两级交付边界**：L0/L1 是 v1 MUST；L2 先 spike 后承诺，不阻塞 MUST。
2. **批准 P1 启动 native bridge spike**：只验证能力/性能/合规，不承诺上线；P3 给 go/no-go。
3. **确认 `contracts/tokens.json` 是唯一视觉源**：任何视觉例外走 RFC + 版本化，不接受“先硬编码后补 token”。

### 1.4 已交付的可执行证据

```text
$ npm run gate
[1/10] tokens.schema.json ... PASS 150 tokens
[2/10] token 形状/命名/单位 ... PASS 150 tokens
[3/10] 尺度单调性与阈值 ... PASS space/radius/type/motion/layer
[4/10] 生成物漂移（tokens.css/ts/native + contracts/generated） ... PASS
[5/10] 半透明对比度门禁 ... PASS 19 pairs × 6 wallpapers × 2 themes
[6/10] 对比度覆盖（token ↔ pair ↔ slot） ... PASS 11 required / 3 exempt
[7/10] UI 组件契约 ... PASS 14 components
[8/10] 窗口/降级契约 ... PASS 4 roles
[9/10] 窗口状态机（FSM/玻璃解析） ... PASS 32 transitions
[10/10] 变异自检 ... PASS 12/12 mutations blocked
STITCH HANDOFF SELF-TEST PASS (7/7 mutations blocked)
CONTRACT VALIDATION PASS — 150 tokens, 19 contrast pairs, 12/12 mutations blocked
```

> 这证明的是“契约与门禁成立”，不是“应用已实现”。应用实现状态见 §6。

### 1.5 评审结论与处置（2026-12-10）

三份独立评审全部为 **CONDITIONAL**，没有一份是 PASS；本稿按“条件通过”处置，不粉饰：

| 评审角色 | 结论 | 主要问题 | 处置 |
| --- | --- | --- | --- |
| 安全（AppSec） | CONDITIONAL，无 P0，6 个 P1 | IPC/manifest/error 安全契约缺工件；权限模型不可执行；对比度覆盖可绕过；诊断导出由 renderer 决定脱敏；StateAction/Patch 为 unknown；无威胁模型 | 对比度覆盖已补（12 变异含覆盖缺口）；诊断脱敏改为 main 恒定；其余列入 H-17/H-18/H-19，P1 前关闭 |
| 验收边界（Reality Checker） | CONDITIONAL，3 个 P0 | UI 契约覆盖不了 prompt；stitch 验收器可被 4×4/无图标糊弄；窗口 FSM/降级只有散文 | 已补 chart/table/toast/button 槽位（14 组件）；验收器补图标/尺寸/contract 交叉校验（7/7）；新增 `window-fsm.ts` |
| 架构（Software Architect） | CONDITIONAL，无设计 P0；1 个流程 P0 | 评审对象中途新增 §3.5.1 未升版；contracts 反向依赖 app 生成物；manifest/IPC 元数据缺失；role/spec 与布局矛盾；FSM 守卫竞态 | 已升 v0.2.0 / contractVersion 2；`TokenName` 移到 `contracts/generated`；manifest 拆分与 IPC 元数据列 H-17；FSM 守卫/竞态已补 |

**流程 P0 的处置：** 架构评审发现 brief 在评审期间被追加 §3.5.1，导致评审基线漂移。处置不是“解释一下”，而是：① 升版本到 0.2.0 / contractVersion 2；② 在 [`review-record.md`](../review/review-record.md) 同时记录“v0.1.0 评审基线 hash”和“v0.2.0 处置后 hash”；③ 本稿不再在评审后静默改语义，任何后续变更走 v0.2.x 并重跑 `npm run gate`。

**尚未关闭的条件（不藏在正文里）：**

- **C1 安全契约工件**：`contracts/{ipc,module,errors,state}.ts` 与 gate 扩展；owner 安全+架构，截止 **2026-12-17**（P1 安全实现前）。
- **C2 信任/权限模型**：renderer 是否可信签名代码、permission 是声明还是边界；owner 架构+安全，截止 **2026-12-12**。
- **C3 威胁模型与认证/密钥**：资产/边界/STRIDE/Keychain 托管；owner 安全+产品，截止 **2026-12-15**。
- **C4 dock/undock 与窗口边界策略**：第 4 个玻璃窗口、第 9 个恢复窗口、dock/attach 是否 v1；owner 桌面+产品，截止 **2026-12-15**。
- **C5 性能测量协议**：基线机型、N≥20、冷/热定义、main 侧计时；owner 性能，截止 **2026-12-18**。
- **C6 v0.2.0 重新评审**：对 v0.2.0 hash 复核 + H 表实名会签；owner lead + 全体，截止 **2026-12-11**。
- **C7 token slot 语义角色/未引用审计/doc-ref lint**：防止 text token 填进 surface、附录再次漂移；owner lead，截止 **2026-12-18**。

**签字口径：** 本稿是“候选完成 + 证据 + 条件”，不是“最终裁决”。只有 C1–C7 关闭、`npm run gate` 复跑绿、review-record 写明基线 hash 后，才可写 PASS。

---

## 2. 模块清单与依赖图

### 2.1 分层总则

六层是**逻辑层**，不是 npm 包边界，也不是进程边界；进程边界（main/preload/renderer）优先于层边界。

1. 依赖只能指向更低层；`services`、`state`、`windowing` 是三个互不依赖的 L2 peer。
2. `contracts` 是叶子层：只放类型/schema/token 绑定/错误码/事件 map；不 import 上层，不读环境，不做 IO，不依赖 Electron/React/Zustand。
3. `ui` 不接触平台：不 import Electron/Node/services 实现，不直接调 IPC；用户意图以命令/回调交给 shell。
4. 副作用集中在 shell + services：reducer、状态机、依赖解析都是纯函数；效果以描述符返回，由组合根执行。
5. 模块依赖以 manifest 为准，import 图由 dependency-cruiser 单独约束；两者都过才算合法。
6. 视觉值只有一条入口：`contracts/tokens.json` → 生成物 → UI/native bridge；应用代码不出现颜色、圆角、阴影、模糊半径、动效时长等字面量。

### 2.2 依赖图（箭头 = 依赖，指向被依赖方）

```text
shell（main / preload / renderer 组合根）
  ├──► ui ──────────► windowing ──► core ──► contracts
  │                    ├──────────► core
  │                    └──────────► contracts
  ├──► state ──────────────────────► core ──► contracts
  ├──► windowing ──────────────────► core ──► contracts
  ├──► services ───────────────────► core ──► contracts
  └──► contracts

L2 peer 禁止互依赖：
services  ↛ state / windowing
state     ↛ services / windowing
windowing ↛ services / state
```

### 2.3 平台模块清单

| 模块 | 职责 | 输入 | 输出 | 允许依赖 | 禁止 | 测试点 |
| --- | --- | --- | --- | --- | --- | --- |
| `contracts` | 跨进程/跨层共享契约：manifest、service token、IPC、window spec/state、错误码、事件、token 类型/生成物 | `contracts/tokens.json`、IPC schema、模块契约 | TS 类型、运行时校验、tokens.css/ts/native、错误码表、契约快照 | 仅标准能力与结构化校验库 | import 上层；读 env/fs/网络/Electron；维护第二份视觉常量 | schema、生成物 drift、IPC 双向、错误码唯一、事件 map、token 覆盖率 |
| `core` | 模块注册表、manifest 校验、依赖图/拓扑/环检测、生命周期、服务容器、事件总线、Result/错误工厂 | `ModuleManifest[]`、service descriptor、启动配置 | 已解析模块图、已实例化服务、生命周期状态、领域事件 | `contracts` | import Electron/Node/React/Zustand/DOM；直接建窗/读写盘/发网络；吞错 | 拓扑确定性、缺失依赖/版本冲突/重复模块/环的报错路径、生命周期顺序/超时、补偿逆序、事件隔离 |
| `services` | 平台适配器：持久化、IPC transport、BrowserWindow adapter、native glass bridge、日志/遥测、时钟/ID | 端口接口、配置、core 上下文 | 端口实现、健康状态、指标、结构化错误 | `contracts`、`core` | import ui/state/windowing 实现；把 Electron 对象泄漏到 renderer；决定 UI 呈现 | 每个端口契约测试（真/假实现）、超时/重试/取消、sender 校验、native bridge 缺失/崩溃/超时、磁盘满/损坏、资源释放 |
| `state` | Zustand store 组合、切片、选择器、纯 reducer、持久化/迁移、乐观更新队列、跨窗口 patch | 已校验命令/事件、快照、迁移函数、注入端口 | 不可变快照、patch、选择器结果、持久化 envelope | `contracts`、`core` | import services 实现/windowing/ui/Electron/React；reducer 内 IO/时间/随机；localStorage 当权威 | reducer 纯度/不可变、切片隔离、迁移链、乐观回滚/重放、revision 缺口、选择器稳定性 |
| `windowing` | `WindowSpec` 校验、生命周期 FSM、窗口协调（singleton/父子/模态/焦点/z-order）、恢复计划、玻璃能力决策、效果描述符 | `WindowSpec`、FSM 事件、显示器/能力快照、`WindowSession` | 新 `WindowState`、`WindowEffect[]`、恢复计划、错误 | `contracts`、`core` | import ui/state/services 实现；直接调 BrowserWindow/screen/app；reducer 副作用；把焦点当生命周期状态 | 全状态 × 事件转移矩阵、非法转移不变、恢复不变量、显示器变化、崩溃重试上限、effect 顺序、并发恢复 |
| `ui` | React 组件、设计系统、窗口内容壳、无障碍、token 消费、模块 UI 贡献点（routes/slots）、加载/空/错误态 | contracts props、store selectors、窗口快照、token CSS vars、i18n 文案 | 渲染树、用户意图命令、可访问性语义 | `contracts`、`core`（纯工具）、`state` hook、`windowing` 快照类型 | import services/Electron/Node；直接 IPC/BroadcastChannel；硬编码视觉值；直接 import tokens.json；组件内建窗 | 组件契约、token lint、键盘/焦点、axe、三态、视觉回归、构建产物不含 Node API |
| `shell`（组合根，不计第七层） | main/preload/renderer 的 bootstrap 与唯一装配点：services → ports → state/windowing；IPC handler → core；启动失败 → 安全模式 | 全部六层 | 装配后的应用 | 全部六层 | 承载业务规则；在 bootstrap 做可被单测覆盖的领域逻辑；绕过端口直接操作窗口/磁盘 | 启动集成、DI 完整性、失败补偿、安全默认值、无业务逻辑（review） |

### 2.4 产品模块清单（v1 建议）

| 模块 id | 职责 | 提供 | 依赖 | 激活 | 窗口 | UI 贡献 | 权限 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `core.workbench` | 主窗口壳、导航、布局、命令面板 | `ld.workbench` | core/windowing/state | onStartup | main | route `/`, slots `nav`, `toolbar` | state:read/write, window:create/control |
| `feature.sessions` | 会话列表、消息流、composer、上下文 | `ld.sessions` | core.workbench | onStartup | main route, panel | route `/sessions`, panel kind `session` | state:read/write, network |
| `feature.insights` | 指标卡、图表、明细表、筛选 | `ld.insights` | core.workbench | onDemand | main route | route `/insights` | state:read, network |
| `feature.tasks` | 任务/审批列表、详情、批量操作 | `ld.tasks` | core.workbench | onDemand | main route, dialog | route `/tasks` | state:read/write, network |
| `feature.knowledge` | 知识库浏览、搜索、引用 | `ld.knowledge` | core.workbench | onDemand | main route, panel | route `/knowledge` | state:read, fs:userData |
| `theme.liquid` | token profile、玻璃层级策略、L0 映射 | `ld.theme` | contracts | onStartup | — | theme provider | — |
| `integration.telemetry` | 脱敏指标、诊断导出 | `ld.telemetry` | core | onStartup（可选） | — | settings 面板 | state:read |

> 产品模块是 **v1 建议**，不是已确认范围；产品定位未拍板前不得据此锁死界面与文案。模块清单的架构价值在于证明 manifest/依赖/权限/窗口贡献点可承载真实业务。

### 2.5 依赖方向矩阵

| 消费者 \ 被依赖 | contracts | core | services | state | windowing | ui |
| --- | --- | --- | --- | --- | --- | --- |
| `contracts` | — | ❌ | ❌ | ❌ | ❌ | ❌ |
| `core` | ✅ | — | ❌ | ❌ | ❌ | ❌ |
| `services` | ✅ | ✅ | — | ❌ | ❌ | ❌ |
| `state` | ✅ | ✅ | ❌ | — | ❌ | ❌ |
| `windowing` | ✅ | ✅ | ❌ | ❌ | — | ❌ |
| `ui` | ✅ | ✅ | ❌ | ✅ | ✅ | — |
| `shell` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

`preload` 只允许引用 bridge 类型和最小运行时；`renderer` 禁止 Electron/Node 直接调用；`main` 持有权威状态、窗口、持久化与 IPC。

### 2.6 循环依赖反例与拦截

**反例：** `state/window.slice.ts` 直接 import `windowing/coordinator.ts`，coordinator 又 import `state/store.ts`，store import window.slice → 三文件环；同时违反 `state ↛ windowing` 与 `windowing ↛ state` 两条 peer 隔离规则。

**正确做法：** 纯 `transitionWindow` 留在 windowing；state 只存 `WindowSnapshot`；shell 订阅 `pendingWindowCommand` 后调用 coordinator；跨层 DTO 放 contracts。

**执行机制（三层防御）：**

- `dependency-cruiser` 在 PR 检查 `no-circular` 与按 `src/layers/<layer>` 生成的 from/to 规则。
- ESLint `no-restricted-imports` 按目录追加禁入清单；`no-restricted-syntax` 拦截内联样式字面量。
- TypeScript 严格模式 + 可选 project references；CI 以 dependency-cruiser 为准。
- 例外只写入 `boundary-exceptions.json`，必须含 owner、理由、到期日（建议 ≤30 天）；无例外则 CI 直接失败。

---

## 3. UI 契约草案

### 3.1 单一来源与生成链路

```text
contracts/tokens.json（唯一视觉源，150 tokens）
  ├─► generated/tokens.css            → UI 只允许 var(--ld-*)
  ├─► generated/tokens.ts             → TokenName 联合类型
  └─► generated/native-tokens.json    → native bridge 的 blur/tint/highlight 参数
```

实际路径：`apps/desktop/src/layers/contracts/generated/`。
生成命令：`node --no-warnings scripts/build-tokens.mjs`；漂移检测：`--check`。
契约门禁：`node --no-warnings scripts/validate-contracts.mjs`。

### 3.2 Design tokens（摘录，完整值见 tokens.json）

**颜色（light / dark，alpha 是契约的一部分）：**

| token | light | dark | 用途 |
| --- | --- | --- | --- |
| `ld.color.glass.scrim` | `#FFFFFF @30%` | `#000000 @38%` | 壁纸与玻璃之间的可读性底层 |
| `ld.color.glass.fill` | `#FFFFFF @58%` | `#0B0B0F @62%` | 窗口/侧栏玻璃根 |
| `ld.color.glass.raised` | `#FFFFFF @68%` | `#141418 @70%` | 面板/工具条 |
| `ld.color.glass.overlay` | `#FFFFFF @76%` | `#1B1B20 @78%` | 命令面板/对话框/toast |
| `ld.color.glass.stroke` | `#000000 @10%` | `#FFFFFF @14%` | 内描边 |
| `ld.color.glass.specular` | `#FFFFFF @60%` | `#FFFFFF @22%` | 顶部高光 |
| `ld.color.surface.opaque` | `#F2F2F7` | `#1C1C1E` | L0 不透明降级 |
| `ld.color.text.primary` | `#1D1D1F @94%` | `#F5F5F7 @96%` | 正文/标题 |
| `ld.color.text.secondary` | `#2C2C2E @86%` | `#E5E5EA @84%` | 次要信息 |
| `ld.color.text.tertiary` | `#3A3A3C @72%` | `#E5E5EA @62%` | 大字号辅助信息 |
| `ld.color.accent.fill` | `#0066CC` | `#A8C7FA` | 主操作 |
| `ld.color.accent.on` | `#FFFFFF` | `#001B3D` | 主操作文字 |
| `ld.color.accent.focusRing` | `#073C8E` | `#A8C7FA` | 焦点环 |
| `ld.color.status.success` | `#0A4A25` | `#6FD69A` | 成功 |
| `ld.color.status.warning` | `#5C3800` | `#F2C14E` | 警告 |
| `ld.color.status.danger` | `#7F1A12` | `#FF9E96` | 危险 |
| `ld.color.status.info` | `#073C8E` | `#A8C7FA` | 信息 |

**材质/圆角/间距/字号/动效：**

| 组 | 值 |
| --- | --- |
| blur | chrome 24 / panel 28 / popover 36 / overlay 40 px；saturation 1.6、brightness 1.03、noise 3.5% |
| radius | 0 / 8 / 10 / 14 / 16（window）/ 18（panel）/ 20（modal）/ 999 |
| space | 0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64 |
| type | 11, 12, 13, 15, 17, 20, 22, 28, 34 px；行高 14–42 px；weight 400/500/600/700 |
| motion | 0 / 90 / 160 / 240 / 320 ms；standard `cubic-bezier(0.2,0,0,1)`；spring 320/30/1 |
| shadow | window `0 18 48 -8 @18%`；panel `0 8 24 -4 @10%`；popover `0 16 40 -6 @22%`；control `0 1 3 0 @8%`（dark 加强） |
| layer | base 0 / chrome 10 / panel 20 / popover 30 / modal 40 / command 50 / tooltip 60 / toast 70 |
| a11y | body 4.5:1、large 3:1、non-text 3:1、target 24px、focus ring 3px + 2px offset |

### 3.3 半透明可读性门禁

**方法：** 对每个前景/表面对，按 `wallpaper → scrim → surface` 自底向上合成；前景带 alpha 时先与背景合成，再算 WCAG 对比度。取 6 张壁纸（黑、白、中灰、红、绿、蓝）× 2 主题的**最小值**作为通过值。阈值来自 `ld.a11y.*`，不写死在脚本里。

| 检查 | 结果 |
| --- | --- |
| 19 组 pair × 6 壁纸 × 2 主题 | **全部 PASS** |
| 正文最低 | 4.90:1（selection，dark） |
| 大字号最低 | 3.22:1（tertiary，light） |
| 焦点环最低 | 4.95:1（fill，light） |
| 变异测试 | 把正文 alpha 降到 0.2 → 门禁失败（证明不是摆设） |

**硬约束：** 不允许“在纯色背景上好看，换壁纸就糊”的稿；不允许用透明度做 disabled 之外的可读性妥协；L0 使用不透明表面，仍走同一套文字 token。

### 3.4 组件契约（14 个）

完整定义（props/states/tokenSlots/a11y）见 [`contracts/ui-contract.ts`](../../contracts/ui-contract.ts)。摘要：

| 组件 | 层 | 玻璃深度 | variants | 关键状态 | a11y 角色 |
| --- | --- | --- | --- | --- | --- |
| `windowFrame` | chrome | 1 | main/panel/dialog/utility | default / focus-visible / inactive | region |
| `glassPanel` | content | 2 | fill/raised/overlay | default | region |
| `toolbar` | content | 0 | window/panel/inline | default/hover/active/focus-visible/disabled | toolbar |
| `sidebar` | content | 1 | expanded/rail | + selected | navigation |
| `commandPalette` | overlay | 2 | default | + selected/loading/empty/error | dialog（焦点陷阱） |
| `dataCard` | content | 0 | metric/list/chart | loading/error/empty | region |
| `chart` | content | 0 | line/bar/sparkline | loading/empty/error | region |
| `table` | content | 0 | compact/comfortable | + selected/loading/empty/error | table |
| `button` | content | 0 | primary/secondary/ghost/destructive | default/hover/active/focus-visible/disabled/loading | button |
| `statusPill` | content | 0 | success/warning/danger/info/neutral | default | status |
| `textField` | content | 0 | default/search | + error | textbox |
| `dialog` | overlay | 2 | standard/destructive | focus-visible/loading/error | alertdialog（焦点陷阱） |
| `emptyState` | content | 0 | no-data/error/search-empty | default | status |
| `toast` | overlay | 1 | info/success/warning/danger | default | status |

**契约规则：**

- 每个组件至少 3 个 token slot；token slot 只能指向 `contracts/tokens.json` 中的 token。
- 交互组件必须声明 hover/active/focus-visible/disabled 四态；dialog 必须 `focusTrap: true`。
- 组件不直接 import tokens.json，只消费 `var(--ld-*)` 或生成的 `TokenName`。
- `glassDepth` 不得超过 `ld.material.glassMaxLayers = 3`；同一窗口只有一个玻璃根。

### 3.5 窗口契约

**角色与尺寸：**

| 角色 | singleton | resizable | modal | chrome | 默认玻璃 | 最小尺寸 | 默认尺寸 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| main | ✅ | ✅ | — | hiddenInset | L1 | 960×640 | 1280×800 |
| panel | — | ✅ | — | hidden | L1 | 320×240 | 420×560 |
| dialog | — | — | ✅ | hidden | L1 | 400×320 | 480×520 |
| utility | ✅ | ✅ | — | hidden | L1 | 280×180 | 360×240 |

**标题栏 / 拖拽：** 38px 高；红黄绿 leading，直径 12px、间距 8px、左 20px、上 14px；drag region 覆盖标题栏，`button/input/textarea/select/a/[contenteditable]/[data-no-drag]` 排除拖拽；双击标题栏 = zoom（跟随系统偏好）。

**焦点：** 初始焦点 = 第一个 tabbable；dialog/commandPalette 焦点陷阱；关闭后焦点回到触发元素；焦点环 3px + 2px offset。焦点是元数据，不是窗口生命周期状态。

**缩放：** 0.8–1.5、步进 0.1、重置 1、按窗口持久化、作用于 `webContents`；⌘0 / ⌘= / ⌘-。

**菜单与快捷键（节选）：** ⌘W 关闭、⌘M 最小化、⌘Q 退出、⌘, 设置、⌘K 命令面板、⌘⌥S 侧栏、⌘` 窗口循环、Ctrl+⌘F 全屏、Esc 关闭浮层、↑↓ 列表移动、↵ 确认。完整 19 条见 `window-contract.ts`，同 scope 内禁止冲突。

### 3.5.1 布局契约

布局不引入第二套像素常量：区域尺寸直接引用窗口/组件契约的 token slot；断点复用主窗口 min/default 宽度。

| 区域 | 尺寸来源 | 行为 |
| --- | --- | --- |
| titlebar | `ld.size.titlebarHeight`（38） | 固定；drag region；红黄绿 leading；不随内容滚动 |
| sidebar | `ld.size.sidebar.width`（240）/ `railWidth`（56） | 可折叠为 rail；自身独立滚动；窗口宽度 ≤960 时进入 compact |
| toolbar | `ld.size.toolbarHeight`（44） | 固定；不换行；不吸顶到 titlebar 之上 |
| content | padding `ld.space.s6`；max `ld.size.contentMaxWidth`；12 列；gutter `ld.space.s8` | 主滚动容器；卡片内不再嵌套滚动或模糊 |
| dock panel | 默认 `ld.size.panel.defaultWidth`（420）/ min 320 | 右侧停靠；最多 3 个；可拆出为 `panel` 窗口；拆出后 dock 不留空壳 |
| command palette | `ld.size.commandPalette.width`（640）/ maxHeight 480 | **窗内 overlay**；z = command；焦点陷阱 |
| dialog | `ld.size.dialog.width`（480）/ minHeight 320 | **独立 modal 窗口（role dialog）**，由父窗口居中；不是窗内 overlay；跨窗口 z-order 由 OS 管理 |
| toast | 组件 token | 窗内 overlay；z = toast；不遮挡标题栏控件；最多 3 条 |

**响应式规则：** 窗口宽度 ≤960 → sidebar 折叠为 rail、内容单列；961–1279 → 常规双列；≥1280 → 宽屏三列 + 侧栏展开。960 是最小宽度，因此 compact 可达；断点值来自 `ld.size.window.minWidth` / `defaultWidth`，不新增魔法数字。
**滚动规则：** content 是主滚动容器；sidebar、command palette 列表、table 各自独立滚动；禁止卡片套滚动、滚动内容内再叠 backdrop-filter。
**层级/焦点规则：** 同一窗口内 z 序 = base < chrome < panel < popover < modal < command < tooltip < toast；dialog 因是独立窗口，不参与窗内 z 序。焦点陷阱优先级 dialog > commandPalette；打开 dialog 时 commandPalette 必须关闭或暂停，同一时刻最多一个 trap。
**硬规则：** L0 与 L1 使用完全相同的布局尺寸，切材质不得引起 layout shift。

### 3.6 玻璃层级与降级矩阵

| 层级 | 实现 | 可用条件 | 保真度 | 验收线 |
| --- | --- | --- | --- | --- |
| **L2** 原生真材质 | 独立 Swift/XPC helper 调系统 Liquid Glass 材质（具体符号 [待确认]） | macOS 27 + bridge 可用 + 渠道允许 + feature flag | 最高，仍需逐场景比对 | spike 报告 + 法务/审核结论 + 3 场景并排截图；未过不进 v1 |
| **L1** scrim + vibrancy + CSS 表面 | `scrim` 底 + `BrowserWindow.vibrancy` + `visualEffectState` + CSS 表面/高光/内描边；窗口内 `backdrop-filter` 受控 | macOS 26+、GPU 可用、未触发无障碍降级 | 中等：毛玻璃接近，无动态折射 | 4 态截图 + 3 窗口 p95 帧达标 + token 命中 |
| **L0** 不透明降级 | 纯色/渐变表面 + token 阴影；无 vibrancy、无 backdrop-filter | 所有 macOS；Reduce Transparency / Increase Contrast / 低电量 / 软件渲染 / 非 macOS | 最低但完整可用 | 对比度全 PASS；L0 与 L1 布局/交互一致；真机截图 |

**降级触发（必须全部可复现）：** OS 版本不足、Reduce Transparency、Increase Contrast、低电量、软件渲染、GPU 黑名单、native bridge 缺失/崩溃/超时、渠道策略、用户偏好。
**规则：** 每窗口一个玻璃根；**玻璃根 = scrim + surface + specular，scrim 是契约层，不是实现自由裁量**（无 scrim 时 `text.secondary` 最低 3.65–3.69:1，必须判失败）；禁止嵌套 backdrop-filter；并发玻璃窗口上限 3；resize 时冻结模糊/用静态快照；窗口遮挡时暂停动画；降级发 `glass.capability` 事件一次，不刷屏。
**优先级：** `resolveGlassTier`（`contracts/window-fsm.ts`）按 **L0 > L1 > L2** 解析；任一 L0 触发（Reduce Transparency / Increase Contrast / 低电量 / 软件渲染 / GPU 黑名单 / OS 过旧 / 用户强制 L0）直接 L0；bridge 不可用才降 L1；L2 必须 bridge ready + OS 支持 + 渠道允许。11 个触发全部有纯函数分支与回归用例。

### 3.7 硬编码治理

- UI 只允许 `var(--ld-*)` 或 `token()`；颜色、圆角、间距、字号、行高、阴影、模糊、透明度、z-index、动效时长/缓动必须 token 化。
- 允许的结构性例外：`0`、`auto`、`100%`、`1fr` 等非审美值。
- CI：Stylelint 自定义规则 + ESLint `no-restricted-syntax` + `src/layers/ui` 文本扫描；命中即失败，不允许“先合并后补”。
- 例外登记 `boundary-exceptions.json`（owner/理由/到期日）；无例外则 CI 直接失败。
- token 变更：RFC → 版本递增 → 生成物 → 契约门禁 → 视觉基线更新；不得手改生成物。

---

## 4. 代码设计

### 4.1 目录结构（当前实际 + P1 规划）

```text
/home/pro/cto-crm/
├── contracts/                          # ✅ 已落地：唯一契约层
│   ├── tokens.json / tokens.schema.json
│   ├── contrast.contract.json
│   ├── ui-contract.ts / window-contract.ts
│   └── README.md
├── scripts/                            # ✅ 已落地：契约工具链
│   ├── build-tokens.mjs
│   ├── validate-contracts.mjs
│   ├── check-stitch-handoff.mjs
│   └── lib/{schema,color}.mjs
├── apps/desktop/src/layers/contracts/generated/   # ✅ 生成物
│   ├── tokens.css / tokens.ts / native-tokens.json
├── docs/
│   ├── brief/{engineering-brief.md,architect-draft.md}
│   ├── stitch/{handoff.json,handoff-manifest.md,prompt-pack.md,acceptance.md,token-map.template.json}
│   └── review/review-record.md
├── stitch/                             # ⏳ stitch 交付（PENDING）
└── [P1 创建] apps/desktop/
    ├── src/
    │   ├── main/{bootstrap,composition-root,ipc,windows,security}/
    │   ├── preload/{index,bridge}.ts
    │   ├── renderer/{bootstrap.tsx,shell,windows,styles}/
    │   ├── layers/{contracts,core,services,state,windowing,ui}/
    │   └── shared/                     # 仅 DTO 再导出
    ├── tests/{unit,contract,integration,e2e,visual,perf,security}/
    └── [vite.config.ts 等，P1 创建]
```

**构建边界：** main/preload/renderer 分别构建，不共享运行时 bundle；contracts 只提供类型/生成物；token 生成是构建前置，失败则构建失败；renderer 只加载构建期 chunk 映射，不做远程模块加载；preload 产物最小可审计。

### 4.2 模块与依赖注入

```ts
// layers/contracts/module.ts
export type ModuleId = string & { readonly __brand: 'ModuleId' };
export type ProcessKind = 'main' | 'preload' | 'renderer';
export type ActivationEvent = 'onStartup' | 'onWindow' | 'onCommand' | 'onDemand';
export type ModulePermission =
  | 'state:read' | 'state:write' | 'window:create' | 'window:control'
  | 'fs:userData' | 'network' | 'clipboard' | 'native:glass';

export interface ModuleDependency {
  readonly id: ModuleId;
  readonly range: string;
  readonly optional?: boolean;
}

export interface ModuleManifest {
  readonly id: ModuleId;
  readonly name: string;
  readonly version: `${number}.${number}.${number}`;
  readonly contractVersion: number;
  readonly kind: 'core' | 'feature' | 'theme' | 'integration';
  readonly entry: Partial<Record<ProcessKind, string>>;
  readonly dependsOn: readonly ModuleDependency[];
  readonly optionalDependsOn?: readonly ModuleDependency[];
  readonly provides: readonly ServiceKey[];
  readonly requires: readonly ServiceKey[];
  readonly activation: readonly ActivationEvent[];
  readonly permissions: readonly ModulePermission[];
  readonly ui?: {
    // manifest 必须 JSON 可序列化：只存 id，不存函数
    readonly routes?: readonly { id: string; role: string; loaderId: string }[];
    readonly slots?: readonly { id: string; componentId: string }[];
  };
  readonly restorableWindows?: readonly string[];
  readonly required?: boolean;
}

// 运行时注册：唯一允许函数的地方；loader 与 manifest 的 loaderId 1:1
export interface ModuleRuntimeRegistration {
  readonly manifest: ModuleManifest;
  readonly ui?: UiContribution;
  register(ctx: ModuleContext): void | Promise<void>;
  activate?(ctx: ModuleContext): void | Promise<void>;
  deactivate?(): void | Promise<void>;
}

export interface UiContribution {
  readonly loaders: Readonly<Record<string, () => Promise<unknown>>>;
}
```

```ts
// layers/contracts/service.ts
declare const serviceTokenType: unique symbol;
export type ServiceKey = `${string}.${string}`;

export interface ServiceToken<T> {
  readonly key: ServiceKey;
  readonly [serviceTokenType]?: T;
}
export function defineServiceToken<T>(key: ServiceKey): ServiceToken<T> {
  return Object.freeze({ key }) as ServiceToken<T>;
}

export interface ServiceDescriptor<T> {
  readonly token: ServiceToken<T>;
  readonly lifetime: 'singleton' | 'window' | 'transient';
  readonly create: (ctx: ServiceContext) => T | Promise<T>;
  readonly dispose?: (instance: T) => void | Promise<void>;
}
```

**解析规则：** 静态 manifest（JSON-safe）→ schema/版本/权限校验 → 建边 → Kahn 拓扑（同层按 id 字典序）→ 剩余节点用 DFS 提取环路径 → `provides/requires` 唯一性 → 按拓扑 `register`（同步、不 IO）/`activate`（异步、带超时）→ 关闭逆序 deactivate/dispose。核心模块失败 = 致命；可选模块失败 = 隔离并 degraded。

### 4.3 IPC 契约

```ts
export interface IpcInvokeMap {
  'ld:window:create': {
    request: { spec: WindowSpec; parentWindowId?: WindowId; reason: 'user' | 'restore' | 'module' };
    response: WindowSnapshot;
  };
  'ld:window:close': { request: { windowId: WindowId; reason: CloseReason }; response: WindowSnapshot };
  'ld:window:snapshot': { request: { windowId: WindowId }; response: WindowSnapshot };
  'ld:state:dispatch': { request: StateDispatch; response: StateDispatchAck };
  'ld:state:sync': { request: { slice: SharedSliceId; sinceRevision: number }; response: StateSnapshot };
  'ld:lifecycle:renderer-ready': {
    request: { windowId: WindowId; firstPaintMs: number };
    response: { accepted: true };
  };
  'ld:window:control': {
    request: { windowId: WindowId; action: 'minimize' | 'zoom' | 'hide' | 'show' | 'focus' | 'cycle' };
    response: WindowSnapshot;
  };
  'ld:diagnostics:export': { request: { correlationId: string }; response: { exported: true } };
}

export type IpcChannel = keyof IpcInvokeMap;
export interface IpcContext {
  readonly windowId: WindowId;
  readonly moduleId: ModuleId | null;
  readonly correlationId: string;
}
```

**逐通道元数据（实现不得自行决定）：**

| channel | permission | timeout | idempotency | 备注 |
| --- | --- | --- | --- | --- |
| `ld:window:create` | `window:create` | 5s | required | main 覆盖 role/chrome/glass 等特权字段，只接受模块声明 |
| `ld:window:close` | `window:control` | 5s | required | sender 绑定窗口优先于请求里的 windowId |
| `ld:window:snapshot` | `window:control` | 2s | none | 只能查 sender 自己的窗口 |
| `ld:window:control` | `window:control` | 2s | required | minimize/zoom/hide/show/focus/cycle |
| `ld:state:dispatch` | `state:write` | 3s | required | 每 slice ACL + action allowlist |
| `ld:state:sync` | `state:read` | 3s | none | 每窗口限流，防 sync 风暴 |
| `ld:lifecycle:renderer-ready` | 无（窗口自身） | 3s | none | 只允许 sender 自己的窗口 |
| `ld:diagnostics:export` | `diagnostics:export` | 30s | required | main 恒定脱敏；路径由 main 原生保存对话框决定，不回传 |

**身份与权限：** main 在创建窗口时通过 `additionalArguments` 注入可信 `windowId` 与激活期发放的 module capability；preload 不把 renderer 传入的 `windowId/moduleId` 当身份；`IpcContext.moduleId` 来自 capability，不来自请求体；`window:create` 的 `spec.id/role/chrome/glass` 由 main 按 manifest 校验并覆盖。**诊断导出没有 `redact` 参数**：脱敏是 main 的固定行为，不是调用方可选项；响应不返回文件路径。
**通用规则：** 命名 `ld:<domain>:<action>`；写操作带 `idempotencyKey`（main 去重 60s，去重表有容量上限）；未知通道/ schema 不匹配/无权限/超时分别映射 `LD-IPC-01-001/01-002/40-001/20-001`；preload 只暴露冻结的 allowlist API，不暴露 `ipcRenderer`。

### 4.4 窗口状态机

```ts
export type WindowStatus =
  | 'declared' | 'materializing' | 'loading' | 'ready'
  | 'hidden' | 'closing' | 'closed' | 'failed';

export type WindowEvent =
  | { type: 'CREATE' }
  | { type: 'MATERIALIZED' }
  | { type: 'MATERIALIZE_FAILED'; error: ErrorEnvelope }
  | { type: 'RENDERER_READY'; firstPaintMs: number }
  | { type: 'LOAD_FAILED'; error: ErrorEnvelope }
  | { type: 'HIDE' } | { type: 'SHOW' }
  | { type: 'CLOSE_REQUEST'; reason: CloseReason }
  | { type: 'CLOSED' } | { type: 'CLOSE_TIMEOUT' }
  | { type: 'CRASH'; error: ErrorEnvelope } | { type: 'RETRY' }
  | { type: 'DISMISS' }
  | { type: 'FOCUS_CHANGED'; focused: boolean };

export type WindowEffect =
  | { type: 'materialize'; spec: WindowSpec; attempt: number }
  | { type: 'load'; windowId: WindowId; route: string; safeMode: boolean }
  | { type: 'show' | 'hide' | 'focus'; windowId: WindowId }
  | { type: 'close'; windowId: WindowId; force: boolean }
  | { type: 'persist-session'; session: WindowSession }
  | { type: 'broadcast'; snapshot: WindowSnapshot }
  | { type: 'schedule'; timer: 'load-timeout' | 'close-timeout'; windowId: WindowId; ms: number }
  | { type: 'abort-materialize'; windowId: WindowId };

export function transitionWindow(
  state: WindowState,
  event: WindowEvent,
  ctx: { now: string; safeMode: boolean; maxRetries: number },
): TransitionResult;
```

**转移表（事件 × 状态；`—` = 非法，返回 `LD-WIN-10-004` 且状态不变；`*` = 带 `retryable && attempt < maxRetries` 守卫）：**

| 事件 \ 状态 | declared | materializing | loading | ready | hidden | closing | failed | closed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CREATE | materializing | — | — | — | — | — | — | — |
| MATERIALIZED | — | loading | — | — | — | — | — | — |
| MATERIALIZE_FAILED | — | failed | — | — | — | — | — | — |
| RENDERER_READY | — | — | ready | — | — | — | — | — |
| LOAD_FAILED | — | — | failed | — | — | — | — | — |
| HIDE | — | — | — | hidden | hidden | — | — | — |
| SHOW | — | — | — | ready | ready | — | — | — |
| CLOSE_REQUEST | — | closing | closing | closing | closing | — | closing | — |
| CLOSED | — | — | — | — | — | closed | — | — |
| CLOSE_TIMEOUT | — | — | — | — | — | closed | — | — |
| CRASH | — | failed | failed | failed | failed | closed | — | — |
| RETRY | — | — | — | — | — | — | materializing* | — |
| DISMISS | closed | closed | closed | — | — | — | closed | — |
| FOCUS_CHANGED | 元数据 | 元数据 | 元数据 | 元数据 | 元数据 | 元数据 | 元数据 | — |

**不变量：** `closed` 终态且资源释放幂等；没有 `RENDERER_READY` 不得进 `ready`；只有 `ready` 可可见；`failed` 必须带 `ErrorEnvelope` 与 `retryable`；同 singleton 窗口最多一个非 closed 实例；焦点/z-order 是元数据；每次变化递增 revision，消费方拒绝旧 revision。

**可执行契约：** 状态/事件/32 条合法转移/9 条不变量/`resolveGlassTier` 已落在 [`contracts/window-fsm.ts`](../../contracts/window-fsm.ts)，CI 校验集合、守卫与优先级；运行时 reducer 由同一张表生成，**未列出的 (status, event) 即非法**，返回 `LD-WIN-10-004` 且状态不变。
**必须显式处理的守卫/竞态：** ① `RETRY` 仅 `failed && retryable && attempt < maxRetries`；② `materializing/loading` 收到 `CLOSE_REQUEST` 必须强制销毁并忽略迟到的 `MATERIALIZED/RENDERER_READY`（`abort-materialize` 效果幂等）；③ `materializing` 的 `CRASH` 合法到 `failed`，`closing` 的 `CRASH` 合法到 `closed`；④ `FOCUS_CHANGED` 不得改变状态；⑤ 两个窗口用同一 `baseRevision` dispatch 时，**拒绝 stale 写入**（`LD-STATE-30-003`）并让调用方 sync，不做 LWW 静默覆盖。

### 4.5 状态与错误

```ts
// 每 slice 一个 discriminated union；未知 type/额外字段一律拒绝（additionalProperties:false）
export type StateAction =
  | { readonly type: 'preferences.setTheme'; readonly payload: { readonly theme: 'system' | 'light' | 'dark' } }
  | { readonly type: 'preferences.setGlass'; readonly payload: { readonly glass: 'auto' | 'L0' | 'L1' | 'L2' } }
  | { readonly type: 'workspace.rename'; readonly payload: { readonly id: string; readonly title: string } }
  | { readonly type: 'workspace.reorder'; readonly payload: { readonly ids: readonly string[] } };

export interface StateDispatch {
  readonly slice: SharedSliceId;
  readonly action: StateAction;
  readonly baseRevision: number;
  readonly mutationId: string;
  readonly optimistic?: unknown;
}
export interface StateDispatchAck {
  readonly accepted: boolean;
  readonly revision: number;
  readonly mutationId: string; // 重试/去重必须能对上，不能只回 revision
  readonly error?: ErrorEnvelope;
}
export interface StatePatch {
  readonly slice: SharedSliceId;
  readonly revision: number;
  // 只允许 add/replace/remove；path 必须命中 per-slice allowlist；
  // 显式拒绝 __proto__/constructor/prototype；payload ≤64KB
  readonly patch: readonly { readonly op: 'add' | 'replace' | 'remove'; readonly path: string; readonly value?: unknown }[];
  readonly sourceWindowId: string;
}

export interface ErrorEnvelope {
  readonly code: ErrorCode; // LD-<DOMAIN>-<CATEGORY:2><SERIAL:3>
  readonly domain: ErrorDomain;
  readonly severity: 'info' | 'warn' | 'error' | 'fatal';
  readonly retriable: boolean;
  readonly i18nKey: string;
  readonly userMessage: string;
  readonly technicalMessage: string; // 不含密钥/token/用户原文
  readonly moduleId?: string;
  readonly windowId?: string;
  readonly correlationId: string;
  readonly occurredAt: string;
  readonly cause?: { readonly name: string; readonly message: string }; // 生产不含 stack
  readonly details?: Readonly<Record<string, string | number | boolean>>;
  readonly recovery?: {
    readonly action: 'retry' | 'reload' | 'safe-mode' | 'dismiss';
    readonly i18nKey: string;
  };
}
```

**状态流：** UI 只发意图 → 契约校验（schema/权限/revision）→ 纯 reducer → 新快照（revision+1）→ selectors → React；副作用由 shell 的 effect runner 执行，结果事件回到 reducer。**main 单写者**：renderer 的 Zustand 只是视图副本；dispatch 带 `baseRevision` 与 `mutationId`；patch 只接受 `localRevision+1`，缺口立即 `ld:state:sync` 拉全量；**stale baseRevision 一律拒绝（`LD-STATE-30-003`）并返回当前 revision，不做“最后写入获胜”的静默覆盖**；v1 不做 CRDT。
**校验规则：** StateDispatch/StatePatch 使用与 main 相同的 schema；未知 action type、额外字段、越权 path、超过 64KB 的 payload 全部拒绝且 revision 不变；patch 操作只允许 add/replace/remove，显式拒绝 `__proto__|constructor|prototype`；ack 必须回传 `mutationId`。
**持久化：** main 独占；临时文件 + fsync + rename 原子替换；保留 2 份备份；每 slice `schemaVersion`，迁移纯函数、先备份再迁移；文件版本高于支持范围 → 只读模式 + `LD-PERSIST-30-002`；不存密钥/token/cookie，敏感数据走 Keychain。
**乐观更新：** 重命名/排序/展开/本地偏好允许；删除/覆盖/批量/权限/外部副作用不允许；重试复用 `mutationId`，main 去重。

### 4.6 初始化流程

```text
main                                      preload                  renderer
 │ single instance lock / app.whenReady     │                        │
 │ contractVersion gate                     │                        │
 │ load config + crash marker               │                        │
 │ manifests → graph → resolve              │                        │
 │ services: persistence → capability →     │                        │
 │   window adapter → IPC → telemetry       │                        │
 │ restore plan                             │                        │
 │ windowPort.materialize(spec) ───────────►│ contextBridge          │
 │                                          │── window.liquidDesk ──►│ bootstrap
 │                                          │                        │ tokens.css 先行
 │                                          │                        │ hydrate + mount
 │◄──────────── ld:lifecycle:renderer-ready ─────────────────────────│
 │ FSM loading → ready；show + focus + emit │                        │
```

**窗口所有权：** `BrowserWindow` 的唯一所有者在 `services/window-adapter`；shell 只执行 `WindowEffect` 并调用 `WindowPort`，bootstrap 不直接 `new BrowserWindow`。D.1 里出现 `new BrowserWindow` 的片段是 adapter 的内部实现，不是 shell 的装配代码；CI 用 dependency-cruiser 禁止 `main/bootstrap` 直接 import Electron 窗口类。

**安全默认值在任何窗口创建前设置：** `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`、`webSecurity: true`、`webviewTag: false`、`allowRunningInsecureContent: false`、禁止 `remote`；`setWindowOpenHandler` 一律 deny；`will-navigate` 只允许应用自身 origin；`setPermissionRequestHandler` 默认全拒（按需白名单）；生产关闭 devtools/远程调试。
**生产 CSP 基线：** `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' [待确认 H-03 的 API 域]; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'`。CSP 以响应头注入，不用 meta 兜底；E2E 断言内联脚本被拦。
**启动失败：** 契约版本不兼容/核心模块缺失/依赖环 → 原生对话框 + 退出；可选模块失败 → degraded；renderer 崩溃 → failed，60s 内最多重试 1 次，再失败进安全模式；持久化损坏 → 隔离 `.corrupt.<ts>` + 默认值 + 用户提示；每阶段超时预算见 §6 性能门禁。
**窗口恢复：** 校验 manifest/route 仍存在 → 按 `displayId` 匹配，找不到选重叠面积最大的显示器，再不行主显示器 → `exact/clamp/default` → 过滤 `restorable=false` / `wasVisible=false`（策略见 H-21）→ 并发 ≤2、总数 ≤8 → 只有主窗口或上次最后聚焦窗口抢焦点 → move/resize 去抖 500ms 持久化。

### 4.7 测试策略

| 层级 | 工具 | 范围 | 拦什么 | 时机 | 阻断 |
| --- | --- | --- | --- | --- | --- |
| 单元 | Vitest | core 图算法、窗口 FSM、reducer、迁移、token 解析 | 逻辑/边界/非法转移 | 每次 PR | ✅ |
| 契约 | Vitest + schema + 生成物 | manifest、IPC、错误码、事件 map、tokens 生成物 | 契约漂移、硬编码 | 每次 PR | ✅ |
| 集成 | Vitest + Electron headless/夹具 | 服务装配、IPC 往返、持久化、模块解析 | 接线/序列化/权限/超时 | PR 冒烟 + nightly | ✅ |
| E2E | Playwright (Electron) | 启动、窗口生命周期、恢复、多窗口同步、安全模式、崩溃恢复 | 用户可见流程回归 | PR 核心 + nightly 全量 | ✅ |
| 视觉回归 | Playwright + 确定性截图 | L0/L1、亮/暗、激活/非激活、无障碍降级 | token 映射/降级/布局回归 | P3 建基线；nightly | ✅ |
| 性能 | trace + `app.getAppMetrics` + 构建体积 | 冷/热启动、3 窗口、拖拽/缩放、空闲 | 首屏/帧时间/内存/GPU 回归 | nightly + release | ✅ |
| 安全 | 静态检查 + IPC fuzz + Electron checklist | contextIsolation/CSP/sender/导航/依赖 | 权限绕过/注入/远程内容 | PR + release | ✅ |
| 无障碍 | axe + 键盘脚本 | 焦点/对比度/降级可读性 | 键盘陷阱/对比度不足 | PR 子集 + nightly | ✅ |

**视觉回归确定性：** 固定 locale/timezone/DPR、禁用动画/光标、mock 动态数据、等 fonts/tokens/首帧稳定；矩阵 = L0/L1 × light/dark × active/inactive × Reduce Transparency/Increase Contrast/Reduce Motion × 默认/最小/宽 × loading/empty/error；逐像素差异 ≤0.1%（动态区域 mask）；stitch 图不作为逐像素基线。

### 4.8 性能与安全门禁

- **启动预算（P95）：** main ready ≤400ms；依赖解析 ≤120ms；持久化 ≤150ms（可与建窗并行）；窗口创建→DOM ready ≤600ms；token+React mount ≤250ms；ready→visible ≤200ms；冷启动 ≤1600ms；热启动 ≤1000ms。
- **运行预算：** 3 玻璃窗口拖拽/缩放 p95 帧 ≤16.7ms；long task ≤50ms；空闲 CPU ≤3%；崩溃/无响应 = 0；RSS/GPU 上限 [待确认 H-07]。
- **构建预算：** 首屏 JS ≤350KB gzip；tokens CSS ≤40KB gzip；首屏激活 feature 模块 ≤3。
- **安全：** CSP、sender 绑定、IPC payload fuzz、导航限制、依赖审计、native bridge 输入边界与签名；日志/诊断脱敏；密钥只进 Keychain。

---

## 5. stitch 交付清单与验收

### 5.1 stitch 必须交付

| 交付物 | 位置 | 格式 | 验收 |
| --- | --- | --- | --- |
| 4 个屏幕 × 状态 | `stitch/screens/<id>/<state>@2x.png` | PNG @2x（2880×1800 / 840×1120） | 存在、尺寸正确 |
| 14 个组件、43 张状态图 | `stitch/components/<id>/<state>@2x.png` | PNG（每张 ≥64×24） | 覆盖 `handoff.json` 的 shots；与 `handoffShots` 交叉校验 |
| 颜色 token 表 | `stitch/tokens/token-map.json` | JSON，25 个颜色全量 | 与 tokens.json 零漂移 |
| 标注 | `stitch/annotations/*.md` | Markdown | token 引用合法、层级/焦点/降级写清 |
| 图标 | `stitch/assets/icons/*.svg` | SVG `currentColor` | 无硬编码颜色、viewBox 正确 |
| 机器清单 | `docs/stitch/handoff.json` | JSON | 由本仓库维护，stitch 不改结构 |

### 5.2 验收命令与门

```bash
node --no-warnings scripts/validate-contracts.mjs          # G0：契约自身
node --no-warnings scripts/check-stitch-handoff.mjs        # G1/G2：交付完整性与 token
node --no-warnings scripts/check-stitch-handoff.mjs --self-test  # 验收器自检 7/7
```

- **G0**：当前 **PASS**（150 tokens / 19 pairs / 12 mutations）。
- **G1/G2**：当前 **PENDING**（stitch 未交付；验收器自检 7/7 PASS，覆盖图标/尺寸/contract 交叉校验）。
- **G3**：人工评审（材质/层级/可读性/macOS 感/状态完整性），清单见 [`acceptance.md`](../stitch/acceptance.md)。
- **G4**：代码消费（图标、token、视觉回归基线），P1 后执行。

**消费规则：** stitch PNG 不打进应用包；代码按 tokens 生成 CSS，不按截图吸色；图标转 SVG 后必须 token 着色；首个可运行版本建立 L1/L0 双视觉基线； stitch 图只作人工比对，不作逐像素基线。

### 5.3 与 stitch 的协作边界

- stitch **不写代码、不定 token、不改本契约**；只出视觉稿、切图、token 表、状态图、标注。
- 架构侧**不替代 stitch 出图**；本文所有界面描述都是契约与验收语言，不是视觉稿。
- 视觉稿与 token 冲突：以 token 为准，退回设计修正；代码不得“先按图写死后补 token”。

---

## 6. 分阶段实施计划与验收标准

### 6.1 阶段计划

> 估算假设：1 名架构/lead + 2 名前端 + 1 名 macOS/原生（部分）+ 1 名 QA（部分）；团队规模/并行度 [待确认 H-15]。人日不含视觉设计、stitch 出图、法务/审核等待。

| 阶段 | 建议周期 | 交付物 | 退出标准 | 人日 |
| --- | --- | --- | --- | --- |
| **P1 契约与地基** | 2 周 | tokens 生成链路、contracts/core、依赖边界 CI、main/preload/renderer 骨架、L0 单窗口、安全默认值、ADR；native bridge spike 启动 | 3 个示例模块可解析并按确定顺序激活；构造环依赖给出完整环路径；种子违规 import/硬编码被 CI 拦截；L0 单窗口可启动/关闭；首屏基线测量 | 18–22 |
| **P2 窗口与状态** | 3 周 | 窗口 FSM 全量 + coordinator + BrowserWindow adapter、恢复、main 权威状态、dispatch/ack/patch/sync、乐观更新、持久化/迁移、安全模式 | E2E 覆盖生命周期/显示器变化/双窗口并发无丢失；kill renderer 可恢复或进安全模式；迁移夹具通过；错误码/correlationId 可追踪 | 26–32 |
| **P3 玻璃与降级** | 2.5 周 | L0/L1 实现、token 化 blur/tint/highlight/shadow、Reduce Transparency/Contrast/Motion、L2 spike 收口、透明窗口性能专项、视觉基线 | 所有降级触发可复现；L0/L1 布局/交互一致；3 窗口达性能预算；bridge spike 有 go/no-go；视觉基线经设计确认 | 24–30 |
| **P4 硬化与评审** | 2 周 | 安全硬化、无障碍、可观测性、失败注入、发布门禁、RC 与评审材料 | PR/nightly/release 门禁绿；无阻断/严重缺陷；安全 checklist 通过；迁移演练与回滚预案完成；评审团签字 | 18–24 |
| **合计** | **约 9.5–10 周** | — | — | **86–108 人日** |

**关键路径：** tokens/contracts 冻结 → 窗口 FSM + 状态同步 → L1 性能 → native bridge 决策 → 发布门禁。P1 就启动 bridge 预研，但不在 P1 承诺上线。

### 6.2 验收标准对照（对应任务书六条）

| # | 验收标准 | 证据 | 状态 |
| --- | --- | --- | --- |
| 1 | 模块边界清晰：职责/输入输出/依赖限制/测试点 | §2.3/2.4 表；§2.5 矩阵；`dependency-cruiser` + 种子违规用例（P1） | 设计完成，CI 待 P1 |
| 2 | UI 契约完整：stitch 能出图、代码能实现、视觉值无重复硬编码 | `tokens.json` 150 项；`ui-contract.ts` 14 组件；`contrast` 19 组；生成物 + 变异自检 12/12 | **PARTIAL**：契约层 PASS；硬编码扫描与安全契约 C1 待补 |
| 3 | 窗口行为可验证：打开/关闭/缩放/多窗口/降级有明确规则 | §4.4 转移表 + `window-fsm.ts`（32 转移/守卫）；§3.5 窗口契约；§3.6 L0/L1/L2；P2 E2E | 设计完成；E2E 待 P2 |
| 4 | 代码设计可落地：目录/接口/初始化/计划可直接开发 | §4.1–4.8；P1 退出标准；C1 安全契约待补 | PARTIAL：骨架待 P1，安全契约工件待 C1 |
| 5 | 通过 Technical Review Team 评审；未决项标注负责人/截止 | 三份独立评审 + [`review-record.md`](../review/review-record.md)；§7 H 表 | **CONDITIONAL**：P0 已修，C1–C7 未关闭 |
| 6 | 四项硬约束不被改名换义 | §0 末行；全文以模块化/契约化/桌面窗口/液态玻璃为骨架 | **PASS** |

### 6.3 发布门

- PR 必过：typecheck、ESLint（边界/硬编码）、unit、contract、核心 E2E 冒烟、安全静态检查。
- Nightly：全量 E2E、视觉矩阵、性能、chaos（renderer/bridge/磁盘/显示器）、无障碍全量。
- Release：全部门禁 + 迁移演练 + 安全评审 + 签名/公证冒烟 + 性能基线对比 + 视觉基线签字。
- 基线更新必须 owner 批准并记录原因；禁止为过 PR 放宽阈值或删用例。

---

## 7. 待确认项（负责人 / 截止）

> 关闭规则：评审会逐项指定 owner 与截止；未关闭项不得进入依赖它的阶段；阻塞项必须在 brief 中显式标注。下表的“建议”需在会上确认，确认后去掉“建议”二字。

| # | 项 | 影响 | 负责人（角色，待会签） | 截止 |
| --- | --- | --- | --- | --- |
| H-01 | 产品定位、首发场景、目标用户、正式名称 | 模块清单/窗口类型/首屏/验收场景 | 产品 owner | 2026-12-11 |
| H-02 | macOS 最低版本；macOS 27 真机/CI/SDK 可用性 | 玻璃层级矩阵、测试成本、发布门槛 | 桌面端 owner | 2026-12-12 |
| H-03 | 分发方式（Developer ID / MAS / 双渠道） | native bridge 可用 API、审核风险、构建矩阵 | 发布 owner | 2026-12-12 |
| H-04 | L2 原生玻璃桥预算/owner/是否进 v1 | 保真度上限与 P3/P4 排期 | 架构 owner | 2026-12-15 |
| H-05 | tokens schema/版本策略/变更流程 | 视觉契约能否强制执行 | lead | **已关闭 2026-12-10**（v0.2.0 / contractVersion 2） |
| H-06 | 视觉验收标准与 stitch 交付物清单 | L0/L1/L2 验收线、视觉基线 | 设计 owner + stitch | 2026-12-12 |
| H-07 | 基线机型、GPU/内存档位、性能预算最终值 | 性能门禁、是否支持 Intel/低端机 | 性能 owner | 2026-12-15 |
| H-08 | 首发窗口数量上限、多显示器/多 Space 要求 | 窗口协调/恢复/玻璃并发上限 | 桌面端 owner | 2026-12-15 |
| H-09 | 仅内置模块还是允许第三方插件 | 沙箱/签名/权限/供应链安全 | 架构 owner + 安全 | 2026-12-17 |
| H-10 | 持久化位置/备份/是否加密 | 隐私合规、迁移与恢复 | 安全 owner | 2026-12-17 |
| H-11 | 遥测/日志是否外发、保留期与脱敏 | 可观测性与合规 | 安全 owner | 2026-12-17 |
| H-12 | i18n 范围与无障碍等级（WCAG 2.2 AA?） | UI 契约、文案、验收 | 设计 owner + 无障碍 | 2026-12-15 |
| H-13 | 是否支持 Intel Mac / Universal Binary | 构建、测试矩阵与性能预算 | 发布 owner | 2026-12-17 |
| H-14 | 技术评审团组成、评审日期与签字标准 | 里程碑与 brief 合并节奏 | lead | **已关闭 2026-12-10**（三份独立评审已回） |
| H-15 | 团队规模、并行度、QA/原生投入 | 人日与日历估算 | 项目 owner | 2026-12-11 |
| H-16 | 崩溃上报/更新通道方案 | 安全模式、诊断导出、发布运维 | 发布 owner | 2027-01-15 |
| **H-17** | 安全契约工件：`contracts/{ipc,module,errors,state}.ts` + gate 扩展 | IPC/权限/错误码/状态动作是否可执行 | 架构 owner + 安全 | 2026-12-17 |
| **H-18** | 信任/权限模型：renderer 是否可信签名代码；permission 是声明还是边界 | P1-2 的安全结论；第三方插件边界 | 架构 owner + 安全 | 2026-12-12 |
| **H-19** | 威胁模型、认证与密钥（Keychain/access control） | 安全验收能否签字；凭据托管 | 安全 owner + 产品 | 2026-12-15 |
| **H-20** | 仓库基线：git init、CI、tsconfig strict、dependency-cruiser | 回滚/变更追溯/PR 门禁 | lead | 2026-12-12 |
| **H-21** | 窗口边界策略：第 4 个玻璃窗、第 9 个恢复窗、dock/undock 是否 v1 | 窗口测试期望值；面板生命周期 | 桌面端 owner + 产品 | 2026-12-15 |
| **H-22** | 性能测量协议：基线机型、N≥20、冷/热定义、main 侧计时 | 1600/1000ms 与 16.7ms 是否可判 | 性能 owner | 2026-12-18 |
| **H-23** | prompt/token 单一来源生成：palette 与 template 的 drift 门禁 | 文档中的第二份视觉值 | 设计 owner + lead | 2026-12-12 |
| **H-24** | 精确版本锁定：Electron / React / TS minor | 构建可复现 | 架构 owner | 2026-12-11 |
| **H-25** | token slot 语义角色 + 未引用 token 审计（行高/缓动/字体等） | 防止把 text token 填进 surface、59/150 未引用 | lead | 2026-12-18 |
| **H-26** | doc-ref lint：token 名、章节引用、重复类型名 | 防止附录/正文再次漂移 | lead | 2026-12-12 |
| **H-27** | 产品形态确认：桌面 Electron vs 网页系统；若改 Web，需重写窗口/布局/OTA 契约 | 影响整个架构与验收 | 产品 owner + 架构 | 2026-12-11 |

> “负责人”是角色而非实名；评审会逐项会签。H-05/H-14 已关闭；H-17/H-18/H-19 是安全评审的关闭条件，未关闭前不得进入 P1 安全实现；H-20 涉及 `git init`/CI，需用户授权后执行。

---

## 附录 A：ADR 摘要

| ADR | 决定 | 代价 | 重访条件 |
| --- | --- | --- | --- |
| ADR-001 容器 | Electron 45.x（实查 45.7.0） | 包体/内存/启动成本高于 Tauri | L2 不可行、包体成首要约束、团队转 Rust/Tauri |
| ADR-002 状态 | Zustand + 手写窗口 FSM | 无 XState 可视化/层次状态 | 状态 >20 或出现并行/历史状态 |
| ADR-003 原生桥 | 独立 Swift/XPC helper，隔离崩溃 | IPC 延迟、打包复杂度 | spike 证明延迟/生命周期不可接受 → Node-API addon |
| ADR-004 模块打包 | 应用内六层目录 + manifest，不拆 npm 包 | 模块不能独立发布 | 需独立发布/独立团队/构建显著恶化 |
| ADR-005 插件 | v1 只支持随应用签名发布的内置模块 | 无第三方生态 | 扩展市场 + 安全模型/签名链路就绪 |
| ADR-006 样式 | CSS Modules + 生成 CSS 变量 | 不如 utility-first 写起来快 | 设计系统稳定且能禁用 arbitrary values |

## 附录 B：评审与证据

- 技术评审记录：[`docs/review/review-record.md`](../review/review-record.md)（三份独立评审 + P0 处置 + C1–C7 条件）。
- 契约验收：[`scripts/validate-contracts.mjs`](../../scripts/validate-contracts.mjs)；证据命令见 §1.4。
- stitch 验收：[`scripts/check-stitch-handoff.mjs`](../../scripts/check-stitch-handoff.mjs)；自检 7/7。
- 完整架构论证：[`architect-draft.md`](architect-draft.md)（A–H 全覆盖，含循环依赖、错误码分段、恢复边界、16 项待确认）。

## 附录 C：本 brief 未做的事

- 未初始化应用依赖、未生成可运行应用（P1）；契约工具已 `package.json`（无依赖，`npm run gate` 可跑）。
- 未生成任何界面视觉稿（stitch 负责）；未声称 stitch 已交付。
- 未把 L2 写成 v1 承诺；未假设 macOS 27 公开 API 一定存在。
- 未用“感觉可行”替代证据：契约层已跑门禁，应用层状态明确标 PENDING。
