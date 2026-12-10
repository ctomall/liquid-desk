# LiquidDesk 架构与代码设计稿

| 项 | 内容 |
| --- | --- |
| 状态 | 草案 v0.1，供 lead 合并进工程 brief、提交技术评审团 |
| 作者 | Backend Architect（agent-1，受 lead 委派） |
| 日期 | 2026-12-09 |
| 范围 | 分层架构、模块边界、关键契约与类型、初始化/状态流、测试策略、阶段计划 |
| 非范围 | 产品功能细节、视觉稿、脚手架初始化、依赖安装、`contracts/` 与 stitch 产物的修改 |
| 硬约束 | ① 应用模块化；② 视觉 UI 契约化，所有视觉值来自 `contracts/tokens.json`；③ 桌面窗口式；④ macOS 27 透明液态玻璃风格，以 Apple Liquid Glass 为基准且必须可降级 |
| 默认栈 | Electron 45.x（实查 45.7.0）/ React 19 / TypeScript 5.x / Vite，pnpm；Zustand + 显式窗口生命周期状态机 |

> 阅读约定：`[待确认]` 表示尚未定值，评审前必须由 H 表指定负责人和截止时间；`[建议]` 表示本稿的架构提案，需评审确认后才能转为确定值。本稿不引用、不声称任何 stitch 已交付的图；视觉稿由 stitch 负责，本稿只定义其必须遵守的 token 契约与验收接口。
>
> **合并说明（2026-12-10）：** 本稿已被 lead 合并进 [`engineering-brief.md`](engineering-brief.md)。技术栈以 brief 的 **Electron 45.x（实查 45.7.0）** 为准；本文正文的 “Electron 38+” 是撰写时下限，不构成版本承诺。契约文件与门禁结果以 `contracts/`、`scripts/` 和 brief §1.4 为准。
>
> 交付边界：这是设计任务。除本文件外，不初始化 npm、不安装依赖、不生成界面视觉稿，也不修改 `docs/brief/engineering-brief.md`、`contracts/`、`docs/stitch/`。

---

## A. 一页结论

### A.1 可行性结论

**可行，但液态玻璃必须按“两级保真度”交付，不能把“真材质”作为 v1 的隐含前提。**

- **v1 必须交付（MUST）**：模块化骨架、token 契约、桌面多窗口、窗口生命周期状态机、跨窗口状态同步、持久化与恢复、`L0` 不透明降级 + `L1`（macOS `vibrancy` + CSS `backdrop-filter`）近似材质。该路径完全落在 Electron 的公开能力内。
- **v1 条件目标（SHOULD）**：`L2` 原生液态玻璃桥接。它需要 macOS 27 SDK、原生代码与额外的签名/公证/审核成本；必须独立做 spike、独立 go/no-go，不得阻塞 MUST 范围交付。
- **模块边界与视觉契约可以工程化强制**：依赖方向由 dependency-cruiser/ESLint/CI 拦截；视觉值由 token 生成物 + 硬编码扫描 + 契约测试拦截。这两项不能只靠 code review 的自觉。
- **产品定位不阻塞基础架构，但阻塞定稿**：首发场景、窗口类型、模块数量、首屏内容均待确认；本文用“通用多窗口模块容器”作为架构假设，避免提前绑定具体业务。

### A.2 三个关键风险

| # | 风险 | 为什么会发生 | 影响 | 缓解 | 残余风险 / 验收信号 |
| --- | --- | --- | --- | --- | --- |
| R1 | **液态玻璃保真度不足** | Electron 的 `BrowserWindow.vibrancy` 使用 macOS `NSVisualEffectView` 材质，是“毛玻璃”近似，不等同于 macOS 27 Liquid Glass 的动态折射、镜面高光、自适应着色与内容透镜效果；CSS `backdrop-filter` 主要作用于窗口内合成栈，不能可靠取样窗口后方的桌面。真材质需要 native bridge，可能触及公开 API 的能力边界或非公开 API 的审核风险。 | 视觉验收不通过、返工、评审对“液态玻璃”预期失控；若承诺 L2 却延期，会拖垮整体里程碑。 | 明确 `L0/L1/L2` 三层契约与验收线；先交付可降级的 L0/L1；P1 启动 native bridge spike、P3 内给出 go/no-go；L2 由 feature flag 控制并在打包配置中区分 Developer ID / MAS 渠道；所有材质参数由 token 统一驱动，避免两套视觉语言。 | L2 与系统原生效果仍可能存在可见差异；验收必须按“层级 + 场景”签字，而不是笼统说“像 Apple”。验收信号：三层材质矩阵截图评审通过、降级触发全部可复现、native bridge 决策报告完成。 |
| R2 | **透明窗口性能与稳定性** | 透明窗口叠加 `vibrancy`、`backdrop-filter`、大面积阴影和高分屏会产生额外离屏合成与过度绘制；多窗口、拖拽缩放、滚动内容会放大 GPU/CPU 开销，并可能触发发热、掉帧、内存上涨。Electron 在部分平台/版本对透明窗口的可缩放性和合成还有已知限制。 | 拖拽/缩放掉帧、首屏超预算、风扇噪音、电池续航下降；严重时窗口白屏或合成异常。 | 每个窗口只保留一个“玻璃根表面”，禁止在滚动内容上嵌套模糊；限制并发可见玻璃窗口数 [待确认，建议 3]；resize 期间冻结模糊/用静态快照；窗口遮挡时暂停动画与高频渲染；提供 L0 手动/自动降级；建立透明窗口专项性能门禁。 | 低端 Intel、外接 5K、低电量模式下的表现仍需实测 [待确认]；验收信号：拖拽/缩放 p95 帧时间、空闲 CPU、GPU 内存、3 窗口场景均达标。 |
| R3 | **契约与模块边界在交付压力下失效** | 硬编码一个十六进制颜色、一个 `12px` 圆角或一个 `200ms` 动画，短期最快；跨层直接 import 也能“先跑起来”。一旦破窗，token 单一来源和六层依赖方向会在几周内名存实亡。 | 直接违反四项硬约束中的两项；视觉不一致、主题/降级失效、回归范围失控、评审无法签字。 | 视觉值只允许经生成物进入代码；CI 做硬编码扫描与 token 漂移检查；依赖方向由 dependency-cruiser + ESLint + 分层测试三重拦截；例外必须登记 owner、原因、到期日；tokens 变更走 RFC + 版本号 + 视觉基线更新。 | 例外清单被滥用仍可能发生；需要每月审计并在评审中曝光。验收信号：种子违规 PR 被 CI 拦截、token 变更可追溯、无未登记例外。 |

**次级风险（不进入三强，但需要监控）**：多窗口共享状态的一致性（main 单写者 + revision 协议）、窗口恢复在显示器变化下的错位、原生桥崩溃导致整窗不可用。对应缓解分别见 E.2、D.4、C.9。

### A.3 需确认项（Top 5）

1. **产品定位与首发场景**：决定模块清单、窗口类型、首屏内容与验收场景，当前 `[待确认]`。
2. **macOS 最低支持版本、macOS 27 真机与 CI 可用性**：决定玻璃层级矩阵和发布门槛，当前 `[待确认]`。
3. **分发方式（Developer ID 公证 / Mac App Store）**：决定 native bridge 能否使用某些 API、是否需要双构建，当前 `[待确认]`。
4. **L2 原生玻璃桥的预算、owner 与排期**：决定“真材质”是否进入 v1，当前 `[待确认]`。
5. **基线机型与首屏/性能预算**：决定 D.5 和 F.5 的门禁数值，当前 `[待确认]`。

完整清单见 H。

### A.4 本次评审需要拍板的三件事

1. **接受交付边界**：`L0/L1` 是 v1 必须项；`L2` 是条件目标，必须先 spike、后承诺，且不得阻塞 MUST 范围。
2. **批准 native bridge spike 在 P1 启动**：只验证能力、性能与合规风险，不承诺上线；spike 结论进入 P3 的 go/no-go。
3. **确认 `contracts/tokens.json` 是唯一视觉源**：任何视觉例外必须走 RFC 和版本化，不接受“先硬编码、后补 token”。

技术栈按默认栈执行；ADR 争议与重访条件见附录 A，不改变正文的默认实现。

---

## B. 模块清单

### B.0 分层总则

六层是**逻辑层**，不是 npm 包边界，也不是进程边界。进程边界（main / preload / renderer）优先于层边界：同一层在不同进程中可以有不同的适配实现，但不得因此偷渡依赖。

1. **依赖只能指向更低层**；`services`、`state`、`windowing` 是三个互不依赖的 L2 peer。
2. **`contracts` 是叶子层**：只包含类型、schema、token 绑定、错误码、事件 map，不 import 任何上层，不读环境、不做 IO、不依赖 Electron/React/Zustand。
3. **`ui` 不接触平台**：不 import Electron、Node 内置模块、`services` 实现，不直接调用 IPC；用户意图以命令/回调形式交给 shell。
4. **副作用集中在 shell + services**：reducer、状态机、依赖解析都是纯函数；效果以描述符返回，由组合根执行。
5. **模块依赖以 manifest 为准**，不以 import 图为准；import 图由 dependency-cruiser 单独约束。二者都通过，模块才算合法。
6. **视觉值只有一条入口**：`contracts/tokens.json` → 生成物 → UI/原生桥；应用代码不出现颜色、圆角、阴影、模糊半径、动画时长等字面量。

**文字依赖图（箭头 = 依赖，指向被依赖方）：**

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

### B.1 `contracts`

- **职责**：跨进程、跨层共享契约的唯一来源。包括模块 manifest、服务 token、IPC 通道、窗口 spec/state、错误码、事件 map、token 类型与生成物绑定；维护 `contractVersion` 与兼容规则。
- **输入**：`contracts/tokens.json`（lead/设计所有）、IPC JSON Schema、模块契约定义、生成器配置。
- **输出**：TypeScript 类型、运行时校验器（或 schema 引用）、`tokens.generated.css`、`tokens.generated.ts`、`native-tokens.generated.json`、错误码表、契约测试用快照。
- **允许依赖**：仅 TypeScript 标准能力与结构化校验库 [待确认]；不得依赖上层。
- **禁止**：
  - import `core/services/state/windowing/ui`；
  - 读取 `process.env`、文件系统、网络、Electron API；
  - 在类型文件里写业务逻辑或可变单例；
  - 直接维护第二份视觉常量（所有视觉值只在 `tokens.json`）。
- **测试点**：token schema 与生成物 drift；IPC 请求/响应 schema 双向校验；错误码唯一性与分段合法性；事件 map 完整性；manifest schema；`contractVersion` 兼容矩阵；生成 CSS 的 token 覆盖率 100%。

### B.2 `core`

- **职责**：与平台无关的内核。模块注册表、manifest 校验、依赖图构建与拓扑排序、循环检测、生命周期编排、服务容器与 token 解析、事件总线、`Result`/错误工厂、能力探测抽象。
- **输入**：`ModuleManifest[]`、`ServiceDescriptor[]`、生命周期 hook、启动配置。
- **输出**：已解析的模块图、已实例化服务、生命周期状态、领域事件、结构化错误。
- **允许依赖**：`contracts`。
- **禁止**：
  - import Electron、Node 内置模块、React、Zustand、DOM；
  - 直接创建窗口、读写磁盘、发网络请求；
  - 包含任何具体业务规则或 UI 文案；
  - 在依赖解析中吞掉错误（必须返回可诊断的 `ErrorEnvelope`）。
- **测试点**：拓扑排序确定性；缺失依赖、版本冲突、重复模块、循环依赖的报错路径；生命周期顺序与超时；失败补偿逆序执行；事件订阅/退订/异常隔离；服务 token 重复提供与缺失解析；纯函数覆盖率。

### B.3 `services`

- **职责**：平台与基础设施适配器的实现。持久化、IPC transport、`BrowserWindow` 适配、原生玻璃桥、日志/遥测、时钟/ID、文件系统。只实现 `contracts` 中的端口，不承载业务规则。
- **输入**：端口接口、配置、`core` 提供的上下文。
- **输出**：端口实现、健康状态、指标、结构化错误。
- **允许依赖**：`contracts`、`core`。
- **禁止**：
  - import `ui`、`state`、`windowing` 的实现；
  - 直接操作 DOM 或 Zustand store；
  - 把 Electron 对象（`BrowserWindow`、`ipcMain`、`webContents`）泄漏到 renderer；
  - 在服务内部决定 UI 呈现或业务语义。
- **测试点**：每个端口的契约测试（真实适配器 + fake）；超时/重试/取消；IPC 序列化边界与 sender 校验；原生桥缺失/崩溃/超时；磁盘满、文件损坏、权限拒绝；遥测脱敏；资源释放。

### B.4 `state`

- **职责**：Zustand store 组合、应用切片、选择器、纯 reducer、持久化快照与迁移、乐观更新队列、跨窗口 patch 应用。只存 shell/会话级共享状态；业务模块状态以命名空间隔离，避免巨型全局 store。
- **输入**：已校验的命令/事件、持久化快照、迁移函数、注入的端口（不直接 import 实现）。
- **输出**：不可变状态快照、patch、选择器结果、持久化 envelope、错误。
- **允许依赖**：`contracts`、`core`。
- **禁止**：
  - import `services` 实现、`windowing`、`ui`、Electron、React；
  - 在 reducer 中做 IO、读时间/随机数、发 IPC；
  - 跨切片隐式写入或共享可变对象；
  - 使用 `localStorage` 作为权威持久化。
- **测试点**：reducer 纯函数与不可变性；切片隔离；迁移链（含拒绝降级）；乐观更新回滚与重放；revision 缺口处理；选择器稳定性与重渲染预算；持久化 envelope 校验。

### B.5 `windowing`

- **职责**：`WindowSpec` 校验、窗口生命周期 FSM、窗口协调（singleton、父子/模态、焦点与 z-order 策略）、恢复计划、玻璃能力决策、效果描述符生成。纯逻辑，不直接调用 Electron。
- **输入**：`WindowSpec`、FSM 事件、显示器/能力快照、持久化 `WindowSession`。
- **输出**：新的 `WindowState`、`WindowEffect[]`（materialize/load/show/hide/close/persist/broadcast/schedule）、恢复计划、错误。
- **允许依赖**：`contracts`、`core`。
- **禁止**：
  - import `ui`、`state`、`services` 实现；
  - 直接调用 `BrowserWindow`、`screen`、`app`；
  - 在 reducer 中执行副作用；
  - 把焦点状态混同为生命周期状态（焦点是元数据，不是 status）。
- **测试点**：全状态 × 事件转移矩阵；非法转移不改变状态；恢复不变量（在 workArea 内、模块存在、singleton 唯一）；显示器变化；崩溃重试上限；effect 顺序；关闭超时；恢复并发上限。

### B.6 `ui`

- **职责**：React 组件、设计系统、窗口内容壳、无障碍、token 消费、模块 UI 贡献点（routes/slots）、加载/空/错误态。
- **输入**：contracts 类型的 props、store 选择器、窗口快照、token CSS variables、i18n 文案。
- **输出**：渲染树、用户意图命令（经 shell）、可访问性语义。
- **允许依赖**：`contracts`、`core`（仅纯工具/类型）、`state`（hooks/selectors）、`windowing`（快照类型/纯选择器）。
- **禁止**：
  - import `services`、Electron、Node 内置模块、`fs`/`child_process`；
  - 直接调用 IPC 或 `BroadcastChannel`（经 shell 提供的端口）；
  - 硬编码任何视觉值；直接 import `tokens.json`（只能消费生成物/`var(--ld-*)`）；
  - 在组件中创建/关闭窗口（只发意图）。
- **测试点**：组件契约（props/schema）；token 使用 lint；键盘与焦点管理；`axe` 无障碍；加载/错误/空态；视觉回归（分层矩阵）；确保构建产物不含 Node API。

### B.7 组合根（shell，不计为第七层）

- **职责**：`main`、`preload`、`renderer` 的 bootstrap 与唯一装配点。把 `services` 实现注入 `windowing/state` 的端口，把 store 接到 UI，把 IPC handler 接到 core，把启动失败映射到安全模式/恢复窗口。
- **允许依赖**：全部六层。
- **禁止**：承载业务规则；在 bootstrap 中做可被单测覆盖的领域逻辑；绕过端口直接操作窗口或磁盘。
- **测试点**：启动集成测试；依赖注入完整性；启动失败补偿；安全默认值；无业务逻辑（review 检查）。

### B.8 依赖方向矩阵

| 消费者 \ 被依赖 | contracts | core | services | state | windowing | ui |
| --- | --- | --- | --- | --- | --- | --- |
| `contracts` | — | ❌ | ❌ | ❌ | ❌ | ❌ |
| `core` | ✅ | — | ❌ | ❌ | ❌ | ❌ |
| `services` | ✅ | ✅ | — | ❌ | ❌ | ❌ |
| `state` | ✅ | ✅ | ❌ | — | ❌ | ❌ |
| `windowing` | ✅ | ✅ | ❌ | ❌ | — | ❌ |
| `ui` | ✅ | ✅ | ❌ | ✅ | ✅ | — |
| `shell` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| `preload` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |

> `preload` 只允许引用 bridge 类型和最小运行时，不装配任何层；它的构建产物必须可以被安全审计。
>
> 矩阵只约束六层之间的 import；平台依赖另由进程规则约束：`main`/`preload` 允许使用 Electron 的必要 API（`app`、`BrowserWindow`、`contextBridge` 等），`renderer`/`ui` 禁止直接使用 Electron/Node。`preload` 的 Electron 使用面必须收敛到 bridge 文件并由安全评审。

### B.9 循环依赖反例与拦截

**反例（看似“顺手”，实际同时破坏 peer 隔离）：**

```ts
// ❌ src/layers/state/window.slice.ts
import { requestWindowClose } from '../windowing/coordinator';

export const createWindowSlice = (set) => ({
  closeWindow: (id: WindowId) => requestWindowClose(id), // 在 store action 里直接驱动窗口
});

// ❌ src/layers/windowing/coordinator.ts
import { useAppStore } from '../state/store';

export function requestWindowClose(id: WindowId) {
  const snapshot = useAppStore.getState().windows[id]; // 窗口层反向读 store
  // ...
}

// ❌ src/layers/state/store.ts
import { createWindowSlice } from './window.slice';
```

- 实际依赖环：`state/window.slice.ts → windowing/coordinator.ts → state/store.ts → state/window.slice.ts`。
- 同时违反两条规则：`state` 不得依赖 `windowing`；`windowing` 不得依赖 `state`。

**CI 拦截输出（示意）：**

```text
$ pnpm lint:boundaries
error no-circular: src/layers/state/window.slice.ts →
  src/layers/windowing/coordinator.ts →
  src/layers/state/store.ts →
  src/layers/state/window.slice.ts
error layer-peer-isolation: state → windowing
  (state may only import contracts, core)
error layer-peer-isolation: windowing → state
  (windowing may only import contracts, core)
✖ 3 dependency violations found
```

**正确做法：**

1. 把纯 `transitionWindow(state, event)` 留在 `windowing`；`state` 只存 `WindowSnapshot`，不反向调用窗口协调器。
2. 由 shell 订阅 store 的 `pendingWindowCommand`，再调用 `windowing` 的协调器；效果由 shell 执行。
3. 跨层共享的 DTO 放 `contracts`，不在两个 peer 之间互相 import。

**执行机制（三层防御）：**

- `dependency-cruiser`（或等价工具，[待确认]）在 PR 上检查 `no-circular` 和层级规则；配置按 `src/layers/<layer>` 生成 `from/to` 规则。
- ESLint `no-restricted-imports` 按目录追加禁入清单；`no-restricted-syntax` 拦截内联样式中的字面量。
- TypeScript 严格模式 + 可选 project references，先让类型层面的越层 import 变难；CI 仍以 dependency-cruiser 为准。
- 例外只能写入 `boundary-exceptions.json`，必须含 owner、理由、到期日（[建议] 最长 30 天）；无例外则 CI 直接失败。

---

## C. 目录结构、关键接口与类型定义

### C.1 规划目录结构（尚未创建）

```text
/home/pro/cto-crm/
├── apps/desktop/
│   ├── src/
│   │   ├── main/
│   │   │   ├── bootstrap.ts              # 单实例、协议、安全默认值、启动编排
│   │   │   ├── composition-root.ts       # 唯一装配点：services → ports → state/windowing
│   │   │   ├── ipc/
│   │   │   │   ├── register.ts           # 按契约注册 handler，逐通道校验
│   │   │   │   └── handlers/
│   │   │   ├── windows/
│   │   │   │   └── browser-window-adapter.ts
│   │   │   └── security/
│   │   │       ├── sender-guard.ts
│   │   │       └── csp.ts
│   │   ├── preload/
│   │   │   ├── index.ts                  # contextBridge，最小 allowlist
│   │   │   └── bridge.ts
│   │   ├── renderer/
│   │   │   ├── bootstrap.tsx
│   │   │   ├── shell/                    # 路由、窗口内容壳、错误边界
│   │   │   ├── windows/                  # 窗口级页面组合（不写业务）
│   │   │   └── styles/                   # 只引用生成的 tokens.css
│   │   ├── layers/
│   │   │   ├── contracts/
│   │   │   │   ├── module.ts
│   │   │   │   ├── service.ts
│   │   │   │   ├── ipc.ts
│   │   │   │   ├── window.ts
│   │   │   │   ├── store.ts
│   │   │   │   ├── errors.ts
│   │   │   │   ├── events.ts
│   │   │   │   ├── tokens.ts
│   │   │   │   └── generated/            # 只由生成器写入，禁止手改
│   │   │   ├── core/
│   │   │   │   ├── module-registry.ts
│   │   │   │   ├── dependency-graph.ts
│   │   │   │   ├── lifecycle.ts
│   │   │   │   ├── event-bus.ts
│   │   │   │   └── result.ts
│   │   │   ├── services/
│   │   │   │   ├── persistence/
│   │   │   │   ├── ipc-transport/
│   │   │   │   ├── window-adapter/
│   │   │   │   ├── glass-bridge/
│   │   │   │   ├── telemetry/
│   │   │   │   └── clock/
│   │   │   ├── state/
│   │   │   │   ├── store.ts
│   │   │   │   ├── slices/
│   │   │   │   ├── selectors.ts
│   │   │   │   ├── migrations/
│   │   │   │   ├── persistence.ts
│   │   │   │   └── optimistic.ts
│   │   │   ├── windowing/
│   │   │   │   ├── spec.ts
│   │   │   │   ├── state-machine.ts
│   │   │   │   ├── reducer.ts
│   │   │   │   ├── restore.ts
│   │   │   │   └── capability.ts
│   │   │   └── ui/
│   │   │       ├── design-system/
│   │   │       ├── components/
│   │   │       ├── surfaces/
│   │   │       ├── hooks/
│   │   │       ├── a11y/
│   │   │       └── styles/
│   │   └── shared/                       # 仅跨进程 DTO 再导出，不写逻辑
│   ├── tests/
│   │   ├── unit/ contract/ integration/ e2e/ visual/ perf/ security/
│   └── [vite.config.ts 等构建配置，后续阶段创建]
├── contracts/                            # lead 所有；本稿只读
│   ├── tokens.json
│   ├── ipc/*.schema.json
│   └── [待确认]
├── scripts/
│   ├── generate-tokens.[待确认]          # 生成 CSS/TS/native JSON
│   └── check-no-hardcoded-visuals.[待确认]
├── docs/
│   ├── brief/engineering-brief.md        # lead 所有，不修改
│   ├── brief/architect-draft.md          # 本文件
│   └── stitch/                           # stitch 所有，不修改
└── [pnpm-workspace.yaml、package.json 等由后续阶段创建；本稿不初始化]
```

> 以上为规划，当前仓库为空。除本文件外，本稿没有创建目录以外的任何工程文件；`contracts/`、`docs/stitch/`、`docs/brief/engineering-brief.md` 均未触碰。

**构建边界（Vite/pnpm，规划）：**

- `main`、`preload`、`renderer` 分别是独立构建目标，不共享运行时 bundle；`contracts` 只提供类型/生成物，不把校验器或 Node 代码打进 renderer。
- token 生成是构建前置步骤，生成失败则构建失败；生成的 CSS 必须在 renderer 入口执行前可用。
- renderer 按 manifest 生成**构建期 chunk 映射**，模块只能加载映射表中的本地 chunk；不做运行时远程加载。
- preload 产物保持最小、可审计；生产构建关闭 devtools/远程调试入口 [策略待确认]。
- 打包工具（electron-builder / Forge）与签名/公证流程 [待确认]；本稿不选型，只要求区分 Developer ID 与 MAS 渠道的玻璃能力开关。

### C.2 进程与层的映射

| 进程 | 可装配的层 | 明确禁止 | 说明 |
| --- | --- | --- | --- |
| `main` | `contracts`、`core`、`services`、`state`（权威宿主）、`windowing` + shell | React、DOM、`ui` 渲染 | 持有权威状态、窗口、持久化、IPC；不渲染 UI。 |
| `preload` | `contracts`（bridge 类型）+ 最小 bridge 运行时 | `core`/`state`/`windowing`/`ui`/`services` 实现、业务逻辑 | 只做 `contextBridge` 暴露；不读用户数据。 |
| `renderer` | `contracts`、`core`（纯工具）、`state`（视图 store）、`windowing`（快照/选择器）、`ui` + shell | Electron/Node、`services` 实现、直接 IPC | 通过 `window.liquidDesk` 的 typed bridge 与 main 通信。 |
| `shared` | 仅 DTO/常量再导出 | 任何运行时逻辑 | 避免形成“第七层”。 |

### C.3 `ModuleManifest` 与 `ServiceToken`

```ts
// layers/contracts/module.ts
import type { EventBus } from './events';
import type { Logger, ServiceKey, ServiceResolver } from './service';
import type { WindowPort } from './window';

export type ModuleId = string & { readonly __brand: 'ModuleId' };
export type SemVer = `${number}.${number}.${number}`;
export type ProcessKind = 'main' | 'preload' | 'renderer';
export type ActivationEvent = 'onStartup' | 'onWindow' | 'onCommand' | 'onDemand';

export type ModulePermission =
  | 'state:read'
  | 'state:write'
  | 'window:create'
  | 'window:control'
  | 'fs:userData'
  | 'network'
  | 'clipboard'
  | 'native:glass';

export interface ModuleDependency {
  readonly id: ModuleId;
  readonly range: string;          // semver range，v1 只允许每个模块一个版本
  readonly optional?: boolean;
}

export interface ModuleManifest {
  readonly id: ModuleId;
  readonly name: string;
  readonly version: SemVer;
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
    readonly routes?: readonly { id: string; role: string; load: () => Promise<unknown> }[];
    readonly slots?: readonly { id: string; componentId: string }[];
  };
  readonly restorableWindows?: readonly string[];
  readonly required?: boolean;      // 缺失时是否允许降级；核心模块必须为 true
}

export interface ModuleRegistration {
  readonly manifest: ModuleManifest;
  register(ctx: ModuleContext): void | Promise<void>;
  activate?(ctx: ModuleContext): void | Promise<void>;
  deactivate?(): void | Promise<void>;
}

export interface ModuleContext {
  readonly manifest: ModuleManifest;
  readonly services: ServiceResolver;
  readonly events: EventBus;
  readonly windows: WindowPort;
  readonly logger: Logger;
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

export interface ServiceResolver {
  resolve<T>(token: ServiceToken<T>): T;
  tryResolve<T>(token: ServiceToken<T>): T | undefined;
}

export interface ServiceContext {
  readonly events: EventBus;
  readonly logger: Logger;
  readonly config: Readonly<Record<string, unknown>>;
}

export interface Logger {
  debug(message: string, fields?: Readonly<Record<string, unknown>>): void;
  info(message: string, fields?: Readonly<Record<string, unknown>>): void;
  warn(message: string, fields?: Readonly<Record<string, unknown>>): void;
  error(message: string, fields?: Readonly<Record<string, unknown>>): void;
}
```

> `contracts` 内部允许 **type-only** 的相互引用（例如 `window.ts` 引用 `ModuleId`、`module.ts` 引用 `WindowPort`），但禁止产生运行时 import 环；生成物和运行时校验器不得引入上层依赖。
>
> `manifest.entry` 只允许指向随应用构建的本地 chunk，不允许 URL、绝对文件路径、运行时下载或 `eval` 远程代码。v1 的模块在构建时静态注册；main 只校验 manifest 与权限，renderer 只加载构建期映射表中的 chunk。

**内置服务 token（建议命名空间）：** `ld.persistence`、`ld.window`、`ld.ipc`、`ld.glass`、`ld.telemetry`、`ld.clock`。token 的字符串是契约的一部分，重命名需走 `contractVersion` 升级。

### C.4 IPC 通道契约

```ts
// layers/contracts/ipc.ts
import type { ErrorEnvelope } from './errors';
import type { DomainEvent } from './events';
import type { ModuleId, ModulePermission } from './module';
import type { SharedSliceId, StateDispatch, StateDispatchAck, StateSnapshot } from './store';
import type { CloseReason, WindowId, WindowSnapshot, WindowSpec } from './window';

export type SchemaRef = string;

export interface IpcContract<Req, Res> {
  readonly channel: IpcChannel;
  readonly requestSchema: SchemaRef;   // 指向 contracts/ipc/*.schema.json
  readonly responseSchema: SchemaRef;
  readonly timeoutMs: number;
  readonly idempotency: 'none' | 'required';
  readonly permission: ModulePermission;
}

export interface IpcInvokeMap {
  'ld:window:create': {
    request: { spec: WindowSpec; parentWindowId?: WindowId; reason: 'user' | 'restore' | 'module' };
    response: WindowSnapshot;
  };
  'ld:window:close': {
    request: { windowId: WindowId; reason: CloseReason };
    response: WindowSnapshot;
  };
  'ld:window:snapshot': {
    request: { windowId: WindowId };
    response: WindowSnapshot;
  };
  'ld:state:dispatch': {
    request: StateDispatch;
    response: StateDispatchAck;
  };
  'ld:state:sync': {
    request: { slice: SharedSliceId; sinceRevision: number };
    response: StateSnapshot;
  };
  'ld:lifecycle:renderer-ready': {
    request: { windowId: WindowId; firstPaintMs: number };
    response: { accepted: true };
  };
  'ld:diagnostics:export': {
    request: { redact: boolean };
    response: { path: string };       // 导出路径由 main 决定，renderer 不能指定
  };
}

export type IpcChannel = keyof IpcInvokeMap;
export type IpcRequest<C extends IpcChannel> = IpcInvokeMap[C]['request'];
export type IpcResponseData<C extends IpcChannel> = IpcInvokeMap[C]['response'];

export interface IpcContext {
  readonly windowId: WindowId;
  readonly moduleId: ModuleId | null;
  readonly correlationId: string;
}

// main 侧必须完整实现所有 channel，漏一个即类型错误
export type IpcHandlers = {
  [C in IpcChannel]: (request: IpcRequest<C>, ctx: IpcContext) => Promise<IpcResponseData<C>>;
};

export interface IpcEventMap {
  'ld:event:deliver': DomainEvent;
  'ld:window:changed': WindowSnapshot;
  'ld:state:patched': { slice: SharedSliceId; revision: number; patch: unknown };
}

export type IpcEventChannel = keyof IpcEventMap;

export interface IpcEnvelope<T> {
  readonly v: 1;
  readonly channel: IpcChannel | IpcEventChannel;
  readonly correlationId: string;
  readonly windowId: WindowId | null;
  readonly moduleId: ModuleId | null;
  readonly payload: T;
  readonly sentAt: string;
}

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ErrorEnvelope };

// preload 暴露给 renderer 的唯一 API（实现中按 channel allowlist 转发）
export interface PreloadBridge {
  readonly contractVersion: number;
  invoke<C extends IpcChannel>(
    channel: C,
    payload: IpcRequest<C>,
    opts?: { timeoutMs?: number; idempotencyKey?: string },
  ): Promise<IpcResult<IpcResponseData<C>>>;
  onEvent(listener: (event: DomainEvent) => void): () => void;
  readonly windowId: WindowId;
}
```

**通道规则：**

- 命名固定为 `ld:<domain>:<action>`，domain 仅允许 `window`、`state`、`event`、`module`、`glass`、`diagnostics`、`lifecycle`；不允许自由字符串。
- 所有 `invoke` 必须声明 timeout 和幂等策略；写操作必须带 `idempotencyKey`，main 按 key 去重 [建议 60 秒窗口]。
- **sender 校验不可省略**：main 依据 `event.senderFrame` / `webContents.id` 校验窗口归属、模块权限和 channel allowlist；renderer 传入的 `windowId` 只作为“声明”，最终以 sender 绑定的窗口为准。
- 未知 channel → `LD-IPC-01-001`；schema 不匹配 → `LD-IPC-01-002`；无权限 → `LD-IPC-40-001`；超时 → `LD-IPC-20-001`。
- `IpcEventMap` 只允许 main → renderer；renderer → main 一律用 `invoke` 命令，不走事件总线。
- preload 不暴露 `ipcRenderer`、不暴露通用 `send`/`on`；只暴露上面这个冻结对象。

### C.5 `WindowSpec`、`WindowState` 与显式状态机

```ts
// layers/contracts/window.ts
import type { ErrorEnvelope } from './errors';
import type { TokenId } from './tokens';
import type { ModuleId } from './module';

export type WindowId = string & { readonly __brand: 'WindowId' };
export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
export type Size = { readonly width: number; readonly height: number };
export type WindowRole = 'main' | 'panel' | 'dialog' | 'utility';
export type WindowActivation = 'onStartup' | 'onDemand';
export type CloseReason = 'user' | 'app-quit' | 'module' | 'crash' | 'restore-failed';
export type GlassTier = 'L0' | 'L1' | 'L2';
export type GlassPreference = 'auto' | GlassTier;

export interface GlassConfig {
  readonly preference: GlassPreference;
  readonly surfaceToken: TokenId;      // 语义 token，不是具体颜色/模糊值
  readonly material: 'sidebar' | 'under-window' | 'hud' | 'popover' | 'menu' | 'fullscreen-ui';
  readonly fallback: 'L1';
}

export interface WindowSpec {
  readonly id: WindowId;
  readonly moduleId: ModuleId;
  readonly role: WindowRole;
  readonly title: string;
  readonly route: string;
  readonly singleton: boolean;
  readonly bounds: Partial<Rect>;
  readonly minSize?: Size;             // 设计约束，须来自 token/模块配置，不写内联像素
  readonly resizable: boolean;
  readonly restorable: boolean;
  readonly restore: 'exact' | 'clamp' | 'default';
  readonly glass: GlassConfig;
  readonly chrome: 'hiddenInset' | 'hidden' | 'default';
  readonly parentId?: WindowId;
  readonly modal?: boolean;
  readonly activation: WindowActivation;
  readonly tokensProfile: string;
}

export interface WindowSession {
  readonly windowId: WindowId;
  readonly specId: WindowId;           // 与 WindowSpec.id 对应
  readonly bounds: Rect;
  readonly displayId: string | null;
  readonly wasVisible: boolean;
  readonly lastFocusedAt: string;
  readonly restoreAttempts: number;
}

export type WindowStatus =
  | 'declared' | 'materializing' | 'loading' | 'ready'
  | 'hidden' | 'closing' | 'closed' | 'failed';

interface WindowStateBase {
  readonly windowId: WindowId;
  readonly spec: WindowSpec;
  readonly revision: number;
  readonly bounds: Rect;
  readonly displayId: string | null;
  readonly focused: boolean;
  readonly updatedAt: string;
}

export type WindowState =
  | (WindowStateBase & { readonly status: 'declared' })
  | (WindowStateBase & { readonly status: 'materializing'; readonly attempt: number })
  | (WindowStateBase & { readonly status: 'loading'; readonly loadedAt: string | null })
  | (WindowStateBase & { readonly status: 'ready' })
  | (WindowStateBase & { readonly status: 'hidden' })
  | (WindowStateBase & { readonly status: 'closing'; readonly reason: CloseReason; readonly timeoutAt: string })
  | (WindowStateBase & { readonly status: 'closed'; readonly closedAt: string })
  | (WindowStateBase & { readonly status: 'failed'; readonly error: ErrorEnvelope; readonly retryable: boolean });

export type WindowEvent =
  | { readonly type: 'CREATE' }
  | { readonly type: 'MATERIALIZED' }
  | { readonly type: 'MATERIALIZE_FAILED'; readonly error: ErrorEnvelope }
  | { readonly type: 'RENDERER_READY'; readonly firstPaintMs: number }
  | { readonly type: 'LOAD_FAILED'; readonly error: ErrorEnvelope }
  | { readonly type: 'HIDE' }
  | { readonly type: 'SHOW' }
  | { readonly type: 'CLOSE_REQUEST'; readonly reason: CloseReason }
  | { readonly type: 'CLOSED' }
  | { readonly type: 'CLOSE_TIMEOUT' }
  | { readonly type: 'CRASH'; readonly error: ErrorEnvelope }
  | { readonly type: 'RETRY' }
  | { readonly type: 'DISMISS' }
  | { readonly type: 'FOCUS_CHANGED'; readonly focused: boolean };

export interface WindowSnapshot {
  readonly windowId: WindowId;
  readonly specId: WindowId;
  readonly status: WindowStatus;
  readonly bounds: Rect;
  readonly displayId: string | null;
  readonly focused: boolean;
  readonly revision: number;
}

export interface WindowPort {
  materialize(spec: WindowSpec): Promise<WindowSnapshot>;
  load(windowId: WindowId, route: string, safeMode: boolean): Promise<void>;
  show(windowId: WindowId): Promise<void>;
  hide(windowId: WindowId): Promise<void>;
  close(windowId: WindowId, reason: CloseReason): Promise<WindowSnapshot>;
  list(): Promise<readonly WindowSnapshot[]>;
  focus(windowId: WindowId): Promise<void>;
}
```

**状态转移表（事件 × 当前状态；`—` 表示非法，返回 `LD-WIN-10-004` 且状态不变）：**

| 事件 \ 状态 | declared | materializing | loading | ready | hidden | closing | failed | closed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `CREATE` | materializing | — | — | — | — | — | — | — |
| `MATERIALIZED` | — | loading | — | — | — | — | — | — |
| `MATERIALIZE_FAILED` | — | failed | — | — | — | — | — | — |
| `RENDERER_READY` | — | — | ready | — | — | — | — | — |
| `LOAD_FAILED` | — | — | failed | — | — | — | — | — |
| `HIDE` | — | — | — | hidden | hidden（幂等） | — | — | — |
| `SHOW` | — | — | — | ready（幂等） | ready | — | — | — |
| `CLOSE_REQUEST` | — | closing | closing | closing | closing | — | — | — |
| `CLOSED` | — | — | — | — | — | closed | — | — |
| `CLOSE_TIMEOUT` | — | — | — | — | — | closed（强制） | — | — |
| `CRASH` | — | — | failed | failed | failed | — | — | — |
| `RETRY` | — | — | — | — | — | — | materializing | — |
| `DISMISS` | closed | — | — | — | — | — | closed | — |
| `FOCUS_CHANGED` | 元数据 | 元数据 | 元数据 | 元数据 | 元数据 | 元数据 | 元数据 | — |

**不变量：**

1. `closed` 是终态，任何事件都不改变它；资源释放必须幂等。
2. 没有 `RENDERER_READY` 不得进入 `ready`；只有 `ready` 才允许可见（`hidden` 是已加载但不可见）。
3. `failed` 必须携带 `ErrorEnvelope` 和 `retryable`；`retryable = false` 时只允许 `DISMISS`。
4. 同一 `spec.singleton = true` 的窗口在任一时刻最多一个非 `closed` 实例。
5. 焦点（`focused`）和 z-order 是元数据，不得作为生命周期状态，避免“焦点变化触发窗口重建”。
6. 每次状态变化递增 `revision`；广播和持久化都带 revision，消费方拒绝旧 revision。

**reducer 与效果：**

```ts
// layers/windowing/reducer.ts
export type WindowEffect =
  | { readonly type: 'materialize'; readonly spec: WindowSpec; readonly attempt: number }
  | { readonly type: 'load'; readonly windowId: WindowId; readonly route: string; readonly safeMode: boolean }
  | { readonly type: 'show'; readonly windowId: WindowId }
  | { readonly type: 'hide'; readonly windowId: WindowId }
  | { readonly type: 'focus'; readonly windowId: WindowId }
  | { readonly type: 'close'; readonly windowId: WindowId; readonly force: boolean }
  | { readonly type: 'persist-session'; readonly session: WindowSession }
  | { readonly type: 'broadcast'; readonly snapshot: WindowSnapshot }
  | { readonly type: 'schedule'; readonly timer: 'load-timeout' | 'close-timeout'; readonly windowId: WindowId; readonly ms: number };

export type TransitionResult =
  | { readonly ok: true; readonly state: WindowState; readonly effects: readonly WindowEffect[] }
  | { readonly ok: false; readonly state: WindowState; readonly error: ErrorEnvelope };

export function transitionWindow(
  state: WindowState,
  event: WindowEvent,
  ctx: { readonly now: string; readonly safeMode: boolean; readonly maxRetries: number },
): TransitionResult;
```

- reducer 无 IO、无 `Date.now()`、无随机数；`now`、`safeMode`、`maxRetries` 由调用方注入。
- 效果顺序固定为：`close` → `hide` → `show` → `focus` → `persist-session` → `broadcast`；`schedule` 由协调器执行。
- `CRASH` 后 `RETRY` 的次数由 `attempt` 控制；超过 `maxRetries` 时 `retryable = false`。

### C.6 `AppStore` 切片

```ts
// layers/contracts/store.ts
import type { ErrorEnvelope } from './errors';
import type { GlassPreference, WindowId, WindowSnapshot } from './window';

export type SharedSliceId = 'preferences' | 'workspace' | 'notifications';

export interface BootSlice {
  readonly phase: 'booting' | 'degraded' | 'ready' | 'failed';
  readonly safeMode: boolean;
  readonly errors: readonly ErrorEnvelope[];
}

export interface WindowSlice {
  readonly windows: Readonly<Record<WindowId, WindowSnapshot>>;
  readonly order: readonly WindowId[];
  readonly activeWindowId: WindowId | null;
}

export interface PreferencesSlice {
  readonly theme: 'system' | 'light' | 'dark';
  readonly glass: GlassPreference;
  readonly reducedTransparency: boolean;
  readonly density: 'comfortable' | 'compact';
  readonly locale: string;
}

export interface NotificationSlice {
  readonly items: readonly {
    readonly id: string;
    readonly level: 'info' | 'warning' | 'error';
    readonly i18nKey: string;
    readonly createdAt: string;
  }[];
}

export interface PendingMutation<T = unknown> {
  readonly mutationId: string;
  readonly slice: SharedSliceId;
  readonly payload: T;
  readonly baseRevision: number;
  readonly optimistic: boolean;
  readonly enqueuedAt: string;
}

export interface MutationSlice {
  readonly pending: Readonly<Record<string, PendingMutation>>;
}

export type AppStore = BootSlice & WindowSlice & PreferencesSlice & NotificationSlice & MutationSlice;

export interface StateAction {
  readonly type: string;
  readonly payload: unknown;
}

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
  readonly error?: ErrorEnvelope;
}

export interface StateSnapshot {
  readonly slice: SharedSliceId;
  readonly revision: number;
  readonly schemaVersion: number;
  readonly value: unknown;
}

export interface StatePatch {
  readonly slice: SharedSliceId;
  readonly revision: number;
  readonly patch: unknown;          // RFC 6902 JSON Patch [库待确认]
  readonly sourceWindowId: string;
}
```

```ts
// layers/state/store.ts（示意）
import { create } from 'zustand';
import type { AppStore } from '../contracts/store';

export const useAppStore = create<AppStore>()((set) => ({
  phase: 'booting',
  safeMode: false,
  errors: [],
  windows: {},
  order: [],
  activeWindowId: null,
  theme: 'system',
  glass: 'auto',
  reducedTransparency: false,
  density: 'comfortable',
  locale: 'zh-CN',
  items: [],
  pending: {},
}));
```

**约束：**

- `AppStore` 只容纳 shell/会话级状态；业务模块通过 `createModuleStore` 创建命名空间 store，禁止往全局 store 里堆业务字段。
- 不使用 `zustand/persist` 作为权威持久化；main 的 persistence service 统一写盘，renderer 只接收快照与 patch。
- actions 只做纯状态变更，不调用服务；需要副作用时返回命令描述符，由 shell 的 effect runner 执行。
- `revision` 单调递增；窗口切片和共享切片分别维护 revision，避免一个切片阻塞另一个。

### C.7 `ErrorEnvelope` 与错误码分段

**格式：** `LD-<DOMAIN>-<CATEGORY:2位>-<SERIAL:3位>`，例如 `LD-WIN-10-004`。

```ts
// layers/contracts/errors.ts
export type ErrorDomain =
  | 'CORE'      // 模块图、生命周期、核心工具
  | 'WIN'       // 窗口 FSM、协调、恢复
  | 'SVC'       // 基础服务
  | 'STATE'     // store、迁移、乐观更新
  | 'UI'        // 渲染、token 消费、组件契约
  | 'GLASS'     // 原生玻璃桥、材质能力
  | 'PERSIST'   // 持久化、备份、校验
  | 'IPC'       // 通道、sender、安全
  | 'MOD';      // manifest、模块契约

export type ErrorCode = `LD-${ErrorDomain}-${number}${number}-${number}${number}${number}`;
export type ErrorSeverity = 'info' | 'warn' | 'error' | 'fatal';

export interface ErrorEnvelope {
  readonly code: ErrorCode;
  readonly domain: ErrorDomain;
  readonly severity: ErrorSeverity;
  readonly retriable: boolean;
  readonly i18nKey: string;
  readonly userMessage: string;        // 已本地化、已脱敏，可直接展示
  readonly technicalMessage: string;   // 内部排查用，不得含密钥、token、用户原文
  readonly moduleId?: string;
  readonly windowId?: string;
  readonly correlationId: string;
  readonly occurredAt: string;
  readonly cause?: { readonly name: string; readonly message: string }; // 生产环境不含 stack
  readonly details?: Readonly<Record<string, string | number | boolean>>;
  readonly recovery?: {
    readonly action: 'retry' | 'reload' | 'safe-mode' | 'dismiss';
    readonly i18nKey: string;
  };
}

export type Result<T, E = ErrorEnvelope> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };
```

**域与类别分段：**

| 段 | 含义 | 示例 |
| --- | --- | --- |
| `CORE` | 模块注册/解析/生命周期 | `LD-CORE-30-001` manifest 版本冲突 |
| `WIN` | 窗口状态机/恢复/焦点策略 | `LD-WIN-10-004` 非法状态转移 |
| `SVC` | 服务初始化/健康检查 | `LD-SVC-20-001` 服务启动超时 |
| `STATE` | store/revision/迁移 | `LD-STATE-30-001` 迁移链缺失 |
| `UI` | 渲染/token/组件契约 | `LD-UI-01-001` 未知 token 引用 |
| `GLASS` | 原生桥/能力降级 | `LD-GLASS-20-001` 桥接调用超时 |
| `PERSIST` | 写盘/校验/备份 | `LD-PERSIST-30-002` 拒绝降级迁移 |
| `IPC` | 通道/sender/权限 | `LD-IPC-40-001` 未授权 sender |
| `MOD` | manifest/依赖/权限 | `LD-MOD-30-001` contractVersion 不兼容 |

类别：`01–09` 校验/契约解析；`10–19` 生命周期/状态机；`20–29` IO/超时/崩溃；`30–39` 兼容/迁移；`40–49` 权限/安全；`50–59` 资源/背压；`60–69` 用户取消；`90–99` 未知。序列号在域内唯一，由契约测试保证。

**规则：** UI 只展示 `userMessage` 与 `recovery`；不得展示 `technicalMessage`/`cause` 原文。日志必须带 `correlationId`；跨进程错误保留原始 `code`，不重新编号。

### C.8 事件总线

```ts
// layers/contracts/events.ts
import type { ErrorEnvelope } from './errors';
import type { GlassCapability } from './tokens';
import type { ModuleId } from './module';
import type { SharedSliceId } from './store';
import type { WindowSnapshot } from './window';

export interface EventSource {
  readonly process: 'main' | 'renderer' | 'native';
  readonly moduleId?: ModuleId;
  readonly windowId?: string;
}

export interface DomainEvent<TType extends string = string, TPayload = unknown> {
  readonly id: string;
  readonly type: TType;
  readonly version: number;
  readonly payload: TPayload;
  readonly source: EventSource;
  readonly correlationId: string;
  readonly occurredAt: string;
}

export interface AppEventMap {
  'module.registered': { readonly moduleId: ModuleId; readonly version: string };
  'module.activated': { readonly moduleId: ModuleId; readonly durationMs: number };
  'window.changed': { readonly snapshot: WindowSnapshot };
  'state.patched': { readonly slice: SharedSliceId; readonly revision: number; readonly patch: unknown };
  'error.raised': { readonly error: ErrorEnvelope };
  'glass.capability': { readonly capability: GlassCapability };
}

export interface EventBus {
  publish<K extends keyof AppEventMap>(
    type: K,
    payload: AppEventMap[K],
    opts?: { readonly correlationId?: string; readonly source?: EventSource },
  ): DomainEvent<K, AppEventMap[K]>;

  subscribe<K extends keyof AppEventMap>(
    type: K,
    handler: (event: DomainEvent<K, AppEventMap[K]>) => void,
  ): () => void;

  subscribeAll(handler: (event: DomainEvent) => void): () => void;
}
```

**语义：**

- 进程内：同一 publisher 的 `publish` 按 FIFO 同步派发；订阅者抛错被隔离并转成 `error.raised`；重入 publish 进入队列，避免递归。
- 跨进程：仅 main → renderer 投递，at-most-once；按 `event.id` 去重 [建议 60 秒]；不重放历史。
- 事件不是状态真相：状态以 revision 快照/patch 为准；事件消费者必须幂等。
- 单事件 payload 上限 [建议 64KB]；大对象走持久化/服务引用，不塞进事件。
- telemetry 事件必须经过脱敏白名单，不得携带用户原文或密钥。

### C.9 视觉 token 契约与液态玻璃保真度

**强制链路：**

```text
contracts/tokens.json（唯一视觉源，lead/设计所有）
  ├─► tokens.generated.css      → UI 只允许 var(--ld-*)
  ├─► tokens.generated.ts       → TokenId 类型 + 解析表
  └─► native-tokens.generated.json → native bridge 的 blur/tint/highlight 参数
```

**建议的 token 分组**（具体 schema、命名和值由 lead/设计确认，当前 `[待确认]`）：`meta.version`、`color.*`（语义角色，亮/暗两套）、`typography.*`、`spacing.*`、`radius.*`、`elevation.*`、`motion.duration/easing`、`glass.*`（blur/saturation/tint/border/specular/noise/shadow）、`window.*`（clear-color、chrome metrics）。语义 token 只引用 primitive token，不允许组件私建第二套色板；主题、密度、玻璃层级通过 token profile 切换，不在组件里写条件颜色。

```ts
// layers/contracts/tokens.ts
import type { GlassPreference, GlassTier } from './window';

export type TokenId = `ld.${string}.${string}`;

export interface TokenResolver {
  cssVar(id: TokenId): `var(--${string})`;
  value(id: TokenId): string | number;
  glassProfile(profile: string): Readonly<Record<string, string | number>>;
}

export interface GlassCapability {
  readonly tier: GlassTier;
  readonly requested: GlassPreference;
  readonly reason:
    | 'supported'
    | 'os-too-old'
    | 'reduce-transparency'
    | 'increase-contrast'
    | 'low-power'
    | 'software-rendering'
    | 'gpu-blacklist'
    | 'native-bridge-missing'
    | 'native-bridge-crashed'
    | 'native-bridge-timeout'
    | 'policy-disallows-native'
    | 'user-preference';
}

export interface GlassBridgePort {
  probe(): Promise<GlassCapability>;
  apply(windowId: string, tokens: Readonly<Record<string, string | number>>): Promise<void>;
  clear(windowId: string): Promise<void>;
}
```

**三层材质契约与降级：**

| 层级 | 实现 | 可用条件 | 保真度 | 主要风险 | 验收线 |
| --- | --- | --- | --- | --- | --- |
| `L0` 不透明降级 | 纯色/渐变表面 + token 化阴影；无 `vibrancy`、无 `backdrop-filter` | 所有 macOS；Reduce Transparency、Increase Contrast、低电量、软件渲染、非 macOS | 最低，但必须完整可用 | 被误认为“设计退步” | 对比度、可读性、布局、交互与 L1 完全一致；视觉基线单独审核 |
| `L1` scrim + 系统 vibrancy 近似 | `scrim` + `BrowserWindow.vibrancy` + `visualEffectState` + CSS `backdrop-filter` 的受控组合 | macOS 26+ 默认；GPU 可用；未触发无障碍降级 | 中等：毛玻璃质感接近，但无 Liquid Glass 的动态折射/镜面高光 | 双重模糊、性能、材质与系统不一致 | 在目标机型上达到 F.5 性能预算；亮/暗/激活/非激活四态评审通过 |
| `L2` 原生桥真材质 | 独立 Swift/XPC helper 调用系统 Liquid Glass API（具体符号与可用性 [待确认]） | macOS 27 + 原生桥可用 + 渠道允许 + feature flag | 最高，但仍需与 Apple 系统控件逐场景比对 | 公开 API 能力边界、私有 API 审核、崩溃、打包复杂度 | spike 报告 + 法务/审核结论 + 3 场景视觉比对；未通过则不进入 v1 |

**组合规则：**

- 每个窗口只有一个玻璃根表面；禁止在玻璃根内部对滚动内容再叠 `backdrop-filter`，防止双重模糊和合成爆炸。
- **关键限制：CSS `backdrop-filter` 的 backdrop 是窗口内的合成栈，不能可靠取样窗口后方的桌面内容；窗口后方的模糊必须由 `vibrancy`/native material 提供。** 因此 L1 是“原生底材 + 窗口内表面模糊”的组合，不是纯 CSS 复刻；这一差异必须写入保真度缺口，不能被视觉稿掩盖。
- 玻璃参数（blur、saturation、tint alpha、border、specular highlight、noise、shadow）全部来自 token；native bridge 读取同一份生成参数，避免 CSS 与原生两套视觉。
- 玻璃层级由 `GlassCapability` 决定，不由组件自行判断；`preference` 是用户意图，`tier` 是实际能力，UI 必须显示降级原因 [待确认是否展示]。
- 触发降级：系统版本不足、Reduce Transparency、Increase Contrast、Reduce Motion（动效）、低电量模式、软件渲染/GPU 黑名单、native bridge 缺失或崩溃。降级必须发 `glass.capability` 事件并记录一次即可，不刷屏。
- **已知保真度缺口（必须写进工程 brief）**：Electron `vibrancy` 不是 Liquid Glass；CSS 只能近似窗口内表面，无法复刻窗口后方的动态折射；真材质依赖 native bridge，且可能受公开 API/审核限制。v1 的可接受标准是“L0/L1 视觉与性能达标”，不是“与系统原生逐像素一致”。

**硬编码治理：**

- UI 代码只允许 `var(--ld-*)` 或 `token()` 辅助函数；颜色、圆角、间距、字号、行高、阴影、模糊、透明度、z-index、动画时长/缓动均必须 token 化。
- 允许的结构性例外仅限 `0`、`auto`、`100%`、`1fr` 等非审美值；任何具体像素/颜色/时长必须进 token。
- CI：Stylelint 自定义规则 + ESLint `no-restricted-syntax` + 对 `src/layers/ui` 的文本扫描；命中即失败，不允许“先合并后补”。
- token 变更：RFC → 版本号递增 → 生成物更新 → 视觉基线更新 → 契约测试通过；不得手改生成文件。

### C.10 其他关键端口（摘要）

| 端口 | 方法（摘要） | 说明 |
| --- | --- | --- |
| `PersistencePort` | `load(envelopeSchema)`, `saveAtomic()`, `backup()`, `quarantine()` | main 独占；renderer 不可直接调用。 |
| `WindowPort` | `materialize(spec)`, `load()`, `show()`, `hide()`, `close()`, `focus()` | 由 `windowing` 产生效果，`services/window-adapter` 执行。 |
| `IpcPort` | `registerHandlers()`, `sendToWindow()`, `validateSender()` | 只允许白名单通道；sender 绑定窗口。 |
| `TelemetryPort` | `event()`, `metric()`, `flush()` | 默认关闭/本地缓冲，外发策略 [待确认]。 |
| `ClockPort` | `now()`, `monotonic()` | 便于测试注入，禁止业务代码直接 `Date.now()`。 |

---

## D. 初始化流程

### D.1 总时序：main → preload → renderer

```text
main                                      preload                  renderer
 │ app.whenReady / single instance lock     │                        │
 │ contractVersion gate                     │                        │
 │ load config + crash marker               │                        │
 │ registry: manifests → graph → resolve    │                        │
 │ services init (persistence → capability  │                        │
 │   → window adapter → IPC → telemetry)    │                        │
 │ restore plan                             │                        │
 │ create BrowserWindow(show:false) ───────►│ contextBridge          │
 │                                          │── window.liquidDesk ──►│ bootstrap
 │                                          │                        │ tokens.css 已先行
 │                                          │                        │ hydrate + mount
 │◄──────────── ld:lifecycle:renderer-ready ─────────────────────────│
 │ FSM: loading → ready                     │                        │
 │ show + focus + emit window.changed       │                        │
```

**步骤约束：**

1. **main 先完成契约门禁与服务装配，再创建任何窗口。** 契约版本不兼容时直接弹原生对话框并退出，不把坏状态交给 renderer。
2. **preload 先于页面脚本执行。** 只暴露冻结的 `window.liquidDesk`；不读用户数据、不做业务判断、不暴露 `ipcRenderer`。
3. **renderer 先加载生成的 token CSS，再挂载 React。** 避免首帧使用默认样式后再闪变；窗口在 `show: false` 状态下创建，渲染稳定后才显示。
4. **renderer 发出 `renderer-ready` 后，main 才把 FSM 推进到 `ready` 并显示窗口。** 任何一方超时都进入失败/恢复路径，不留下不可见僵尸窗口。
5. **安全默认值在任何窗口创建前设置**：`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`、`webSecurity: true`，禁止 `remote`，禁止任意导航和新窗口，CSP 在生产环境收紧 [具体指令待确认]。

**窗口创建参数（关键项，值来自 token/配置）：**

```ts
const windowTokens: TokenResolver = createTokenResolver();
// 仅 services/window-adapter 内部；shell 只调用 windowPort.materialize(spec)
const win = new BrowserWindow({
  show: false,
  transparent: true,
  // 透明清屏色同样来自 token；bootstrap 不写颜色字面量
  backgroundColor: String(windowTokens.value('ld.color.surface.clear')),
  vibrancy: resolveVibrancy(spec.glass),       // 仅 macOS；L0 时省略
  visualEffectState: 'followWindow',
  titleBarStyle: spec.chrome,
  webPreferences: {
    preload: preloadPath,
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true,
    backgroundThrottling: true,
  },
});
```

> 注：窗口的**位置与尺寸**属于用户会话状态，不属于视觉设计 token；窗口 chrome（标题栏、圆角、材质、间距、阴影）以及透明清屏色必须 token 化。`minSize` 这类设计约束应从 token/模块配置读取，不得在 bootstrap 里写魔法数字。

### D.2 模块注册与依赖解析

**算法：**

1. 收集内置 manifest（v1 为静态注册；动态插件不在范围）。
2. 校验 schema：ID 唯一、semver 合法、`contractVersion` 在支持区间、permission 合法。
3. 为每个 `dependsOn` 建边：按 range 匹配可用版本；v1 **每个模块只允许一个版本**，不做多版本共存。
4. 用 Kahn 拓扑排序；同层按 module id 字典序决定顺序，保证构建可复现。排序结束后仍有剩余节点，说明存在环或依赖环的节点；用 DFS 从剩余节点提取完整环路径并报错。
5. 校验 `provides` / `requires`：每个 required token 必须有唯一 provider；重复 provider 默认失败，除非 manifest 显式声明 `allowOverride`（v1 不建议开放）。
6. 按拓扑顺序实例化服务、执行 `register`（同步、不 IO）与 `activate`（异步、带超时）。核心模块失败 = 致命；可选模块失败 = 隔离并降级。
7. 激活顺序记录到事件 `module.activated`；关闭时按逆序执行 `deactivate` 与 `dispose`。

**失败分类：**

| 类型 | 例子 | 处理 |
| --- | --- | --- |
| 致命 | contracts 版本不兼容、核心模块缺失、依赖图有环、服务 token 无 provider | 原生错误对话框 + 退出；退出码 [待确认规范] |
| 可降级 | 可选模块缺依赖、可选服务初始化失败、native glass 不可用 | 隔离模块/降级材质，进入 degraded；UI 用 token 化 banner 提示 |
| 可恢复 | renderer 加载失败、窗口恢复越界、持久化文件损坏 | 重试一次 → 恢复窗口/安全模式；不无限循环 |

**确定性要求：** 同一组 manifest 在相同版本下必须产生相同的拓扑顺序和相同的错误顺序；依赖解析不能依赖文件系统遍历顺序或 `Promise` 完成顺序。

### D.3 失败回滚与安全模式

**补偿栈（与初始化顺序相反）：**

| 初始化步骤 | 补偿动作 |
| --- | --- |
| 获取单实例锁 | 进程退出时释放；不在失败时强行二次抢锁 |
| 注册 IPC handler | `ipcMain.removeHandler`，按注册表精确移除 |
| 创建 BrowserWindow | `destroy()`，清理事件监听与 session 引用 |
| 初始化服务 | 逆序 `dispose()`，每个服务有超时 |
| 加载持久化 | 不写回半成品；关闭文件句柄；保留原文件 |
| 注册模块 | 逆序 `deactivate()`；标记隔离 |
| 启动 telemetry/flush | 停止定时器，缓冲丢弃或本地落盘 [策略待确认] |

**策略：**

- **renderer 崩溃**：FSM → `failed`；同一窗口在 [建议 60 秒] 内最多重试 1 次；再次失败进入安全模式，显示恢复窗口（禁用 L2、可选模块、默认布局、导出诊断）。
- **native bridge 崩溃/超时**：隔离桥进程，降级到 L1；发 `glass.capability` 与 `error.raised`；不阻塞主窗口。
- **持久化损坏**：校验 checksum/JSON schema；失败则隔离为 `.corrupt.<timestamp>`，加载默认值，通知用户；不得静默覆盖。
- **启动超时**：每个阶段有超时预算；超时后中止后续阶段，展示恢复窗口或原生对话框，不留下半初始化进程。
- **安全模式触发**：连续崩溃标记（[建议 2 次/60 秒]）或启动时按住修饰键 [待确认]；安全模式本身必须可被测试覆盖。

### D.4 窗口恢复

1. 读取并迁移 `WindowSession[]`；校验窗口对应的 manifest/route 仍存在。
2. 依据 `screen.getAllDisplays()` 匹配 `displayId`；找不到则选择与旧 bounds 重叠面积最大的显示器，再不行用主显示器。
3. 按 `restore` 策略处理：`exact` 保留；`clamp` 收进 `workArea` 且保留最小可见区域 [建议 96×96，token 化]；`default` 用 spec 默认 bounds。
4. 过滤 `restorable = false` 的窗口；`wasVisible = false` 的窗口默认不恢复，是否保留隐藏会话 [待确认]。
5. 限制并发恢复数量 [待确认，建议 2] 和总恢复数量 [待确认，建议 8]，避免首屏争抢 GPU/CPU。
6. 逐个 `materialize → load → ready → show`；只有主窗口或上次最后聚焦的窗口抢焦点，其余不抢。
7. 持久化时机：move/resize 去抖 [建议 500ms]、hide/show、close、应用进入后台；恢复失败要记录 `restoreAttempts`，超过阈值回退默认布局。

**边界情况：** 显示器拔插、分辨率变化、全屏窗口、跨屏负坐标、窗口大于 workArea、同一 spec 多实例、恢复过程中用户手动关闭。每种都要有单测或集成测试。

### D.5 首屏预算

定义：从进程启动到主窗口“可见、tokens 已应用、材质层级已确定、可交互”的时间。以下为**建议预算**，最终数值由 H-07 的基线机型确认。

| 阶段 | 测量点 | 建议预算（P95） | 超时动作 |
| --- | --- | --- | --- |
| main ready | `app.whenReady` → 核心服务可用 | ≤ 400ms | 记录；超过 2s 进入恢复路径 |
| 依赖解析 | manifest 收集 → 拓扑完成 | ≤ 120ms | 记录；环路/缺失按 D.2 处理 |
| 持久化加载 | 读取 + 迁移 + 校验 | ≤ 150ms（可与窗口创建并行） | 损坏则隔离并加载默认值 |
| 窗口创建 → DOM ready | `BrowserWindow` 创建 → `dom-ready` | ≤ 600ms | 重试一次；仍失败进入恢复窗口 |
| token 应用 + React mount | CSS 可用 → 首次有意义绘制 | ≤ 250ms | 记录 long task；不阻塞 show 超过 3s |
| ready → visible | `renderer-ready` → `show()` | ≤ 200ms | 直接 show 骨架 + 错误提示，不空等 |
| **冷启动总计** | 进程启动 → 可交互 | **≤ 1600ms** | 性能门禁失败，阻断发布 |
| **热启动总计** | 已有缓存 → 可交互 | **≤ 1000ms** | 同上 |
| 关键 JS | 首屏同步/初始 chunk | ≤ 350KB gzip | 构建预算失败 |
| 生成 CSS | tokens CSS | ≤ 40KB gzip | 构建预算失败 |
| 初始模块 | 首屏激活的 feature 模块 | ≤ 3 个 | 超出需评审 |

**测量方式：** main 与 renderer 共用 `correlationId`，在 `performance.mark` / 自定义 trace 中打点；构建产物做体积断言；真实设备跑 F.5。预算不是“跑分”，是发布门禁。

---

## E. 状态流

### E.1 单向数据流

```text
用户意图
  → dispatch(command)                  // UI 只发意图，不改权威状态
  → 契约校验（schema + 权限 + revision）
  → 纯 reducer（state/windowing）
  → 新快照（revision + 1）
  → selectors → React 渲染
        ↘ effect/command runner（shell）→ service/port → 结果事件 → reducer
```

规则：

- UI 不直接写共享状态；所有写操作经 action/command，校验失败返回 `ErrorEnvelope`。
- reducer 不读时间、不读随机、不发 IO；`now`、`id` 由调用方注入。
- 选择器必须稳定；禁止在 render 中创建新对象导致无意义重渲染。
- 错误统一走 `ErrorEnvelope`；UI 不解析字符串错误。
- 模块状态隔离：`state/modules/<moduleId>` 只被该模块的 UI 订阅；跨模块共享走 contracts 定义的服务或事件。

### E.2 跨窗口同步

**权威模型：main 单写者。** renderer 的 Zustand 是视图副本，不是权威源。

```text
Window A                         main (authority)                    Window B
   │ dispatch(slice, action,        │                                  │
   │  baseRevision, mutationId) ───►│ validate schema/permission       │
   │                               │ reducer → revision++             │
   │                               │ persist (write-behind)           │
   │◄──── ack(revision,error?) ────│                                  │
   │                               │ broadcast patch ────────────────►│
   │ apply authoritative patch     │                                  │ apply if revision+1
   │ (reconcile optimistic)        │                                  │ gap → request snapshot
```

- **消息形状**：`StateDispatch` 带 `slice`、`action`、`baseRevision`、`mutationId`、可选 optimistic payload；`StateDispatchAck` 返回 `accepted`、新 `revision`、可选错误；`StatePatch` 带 `slice`、`revision`、patch、来源窗口。
- **顺序**：main 对每个 slice 串行处理；renderer 串行发送；patch 带 revision，接收方只接受 `localRevision + 1`；出现缺口立即 `ld:state:sync` 拉全量快照，不猜测。
- **冲突**：v1 采用单写者 + 最后写入获胜（按 main 接收顺序），不做 CRDT、不做多人协同；多人/多设备语义 [待确认]。
- **BroadcastChannel**：仅用于**非权威、低风险**的同源窗口提示（例如拖拽幽灵、存在感、焦点提示），消息前缀 `ld-hint:`；不得修改持久化状态，不得替代 main 广播。跨 partition 不可用；跨进程/跨窗口的可用性依赖 Electron/Chromium 版本，不能作为权威通道，必须有 IPC 回退；是否启用由 feature flag 控制 [待确认]。
- **背压**：main 对每个窗口的 dispatch 队列设上限 [建议 100]；超限返回 `LD-IPC-50-001`，renderer 降频并提示。
- **重连/重载**：renderer 重载后先 `ld:state:sync`，再恢复订阅；不假设内存中的旧 revision 仍有效。

### E.3 乐观更新与回滚

| 操作类型 | 是否允许乐观 | 理由 |
| --- | --- | --- |
| 重命名、排序、展开/折叠、本地偏好 | ✅ | 可逆、低风险、对延迟敏感 |
| 删除、覆盖、批量变更 | ❌（或需确认） | 不可逆或影响面大 |
| 权限、审批、付款、外部副作用 | ❌ | 必须服务端/权威确认，不能先展示成功 |
| 窗口布局、主题、玻璃层级偏好 | ✅ | 本地可回滚；但玻璃层级仍以能力探测为准 |

**流程：**

1. 生成 `mutationId`，保存 `baseRevision` 与受影响键的基准快照。
2. 本地应用乐观 patch，标记 `pending`。
3. main 接受 → 用权威 patch 替换；`pending` 移除。
4. main 拒绝/超时 → 回滚到最近权威快照，按顺序重放仍有效的 pending mutation；若 baseRevision 已过期且无法重放，丢弃并提示。
5. 所有重试复用同一 `mutationId`；main 按幂等键去重，避免重复副作用。

**测试点：** 接受、拒绝、超时、乱序、缺口、重载后重放、两个窗口同时改同一键、回滚期间收到新 patch。

### E.4 持久化与迁移

```ts
// 持久化 envelope（示意）
interface PersistedEnvelope<T> {
  readonly schemaVersion: number;
  readonly appVersion: string;
  readonly revision: number;
  readonly savedAt: string;
  readonly checksum: string;
  readonly payload: T;
}
```

- **位置**：`app.getPath('userData')/state/` [待确认具体目录]；renderer 的 `localStorage` 不作为权威存储。
- **写入**：main 独占；临时文件 + fsync + rename 原子替换；保留最近 2 份备份；写失败不破坏旧文件。
- **迁移**：每个 slice 维护 `schemaVersion`；迁移函数纯函数、按版本顺序执行；启动时先备份再迁移；迁移失败隔离文件并加载默认值。
- **降级保护**：文件版本高于当前应用支持的最大版本时，进入只读模式并报 `LD-PERSIST-30-002`，不尝试“猜”字段。
- **expand-and-contract**：新增字段先双读/默认值，确认所有窗口升级后再删除旧字段；窗口恢复与状态迁移分开，避免一次启动同时做两件高风险操作。
- **安全**：持久化文件不存密钥、token、cookie；敏感数据走系统钥匙串（main 访问），renderer 不接触。日志与诊断导出必须脱敏。
- **退出**：`before-quit` 触发 flush，带超时；未完成写入不得阻塞退出超过 [建议 2s]，但要留下可恢复的上一次快照。

### E.5 错误到 UI 的映射

| 错误类别 | UI 呈现 | 恢复动作 |
| --- | --- | --- |
| 可重试（网络/超时） | 局部 inline 错误 + 重试 | `retry` |
| 需要重载（renderer 状态损坏） | 窗口级错误面板 | `reload` |
| 能力缺失（玻璃/服务） | 降级提示条 | `safe-mode` / 忽略 |
| 权限/安全 | 阻断式提示，不发敏感细节 | `dismiss` |
| 致命启动失败 | 原生对话框 | 退出或安全模式 |

所有错误展示使用 `i18nKey`，`correlationId` 可复制给支持人员；不展示 stack。

---

## F. 测试策略

### F.1 测试层级与拦截目标

| 层级 | 工具 | 范围 | 拦什么 | 运行时机 | 阻断 |
| --- | --- | --- | --- | --- | --- |
| 单元 | Vitest | core 图算法、窗口 FSM、reducer、迁移、token 解析 | 逻辑错误、边界、非法转移 | 每次 PR | ✅ |
| 契约 | Vitest + JSON Schema + 生成物校验 | manifest、IPC、错误码、事件 map、tokens 生成物 | 契约漂移、类型/schema 不一致、硬编码 | 每次 PR | ✅ |
| 集成 | Vitest + Electron headless / node 集成夹具 | 服务装配、IPC 往返、持久化、模块解析 | 接线错误、序列化、权限、超时 | PR 冒烟 + nightly 全量 | ✅ |
| E2E | Playwright（Electron） | 启动、窗口生命周期、恢复、多窗口同步、安全模式、崩溃恢复 | 用户可见流程回归 | PR 核心路径 + nightly 全量 | ✅ |
| 视觉回归 | Playwright + 确定性截图/像素对比 | L0/L1（未来 L2）、亮/暗、激活/非激活、无障碍降级 | token 映射、降级、布局回归 | P3 建立基线；nightly | ✅ |
| 性能 | 自定义 trace + `app.getAppMetrics` + 构建体积 | 冷/热启动、3 窗口、拖拽/缩放、空闲 | 首屏、帧时间、内存、GPU 回归 | nightly + 发布门禁 | ✅ |
| 安全 | 静态检查 + IPC fuzz + Electron checklist | contextIsolation、CSP、sender、导航、依赖 | 权限绕过、注入、远程内容 | PR + 发布 | ✅ |
| 无障碍 | axe + 键盘脚本 | 焦点、对比度、降级可读性 | 键盘陷阱、对比度不足 | PR 子集 + nightly | ✅ |

### F.2 分层测试映射

| 层 | 单元重点 | 契约重点 | 集成重点 |
| --- | --- | --- | --- |
| `contracts` | 纯类型无法单测的部分用 schema 样例 | 生成物 drift、schema 双向、错误码唯一 | 与真实 IPC/生成器联调 |
| `core` | 拓扑、环、生命周期、事件顺序 | manifest 兼容矩阵 | 服务容器装配、失败补偿 |
| `services` | 适配器内部逻辑 | 端口契约（真/假实现一致） | 磁盘/原生桥/IPC 真实边界 |
| `state` | reducer、迁移、回滚 | store 快照 schema | 持久化往返、跨窗口 patch |
| `windowing` | 全转移矩阵、恢复不变量 | WindowSpec/State schema | 窗口适配器 + 显示器变化 |
| `ui` | 纯组件/选择器 | token 使用、props 契约 | 真实 renderer + bridge mock |

### F.3 门禁分层

- **PR 必过**：typecheck、ESLint（含边界/硬编码）、unit、contract、核心 E2E 冒烟、安全静态检查。任何一项失败不得合并。
- **Nightly**：全量 E2E、视觉矩阵、性能、chaos（renderer/native bridge/磁盘/显示器）、无障碍全量。
- **Release**：全部门禁 + 迁移演练 + 安全评审 + 代码签名/公证冒烟 + 性能基线对比 + 视觉基线签字。
- 基线更新（视觉/性能）必须由 owner 批准并记录原因；禁止为了让 PR 通过而放宽阈值或删除用例。

### F.4 视觉回归细节

- **确定性**：固定 locale/timezone、禁用动画与光标闪烁、固定窗口尺寸/DPR、mock 动态数据（时间、头像、随机列表）、等待 fonts + tokens + 首帧稳定后再截图。
- **矩阵**：`L0/L1`（`L2` 可用后加入）× 亮/暗 × 激活/非激活 × Reduce Transparency / Increase Contrast / Reduce Motion × 默认/最小/宽窗口 × 加载/空/错误态。
- **对比**：逐像素差异比例 [建议 ≤0.1%]；对时钟、用户头像等动态区域做 mask；差异图归档，便于定位是 token 还是布局回归。
- **边界**：视觉回归只验证“token → 渲染”的一致性和降级正确性，不替代设计验收；stitch 未交付前不生成“设计基线”，P3 首次建立基线需设计/lead 确认。
- **基线路径**：[待确认]；基线更新需附 before/after 与变更原因。

### F.5 性能门禁

- **场景**：冷启动、热启动、打开 3 个玻璃窗口、拖拽/缩放、玻璃列表滚动、窗口遮挡 60 秒空闲、关闭/恢复。
- **指标**：首屏各阶段耗时、renderer-ready、p95 帧时间、long task 数、RSS、GPU 内存、空闲 CPU、崩溃/无响应次数。
- **阈值**：D.5 的预算；相对基线回退 >10% 失败 [建议]；基线设备 [待确认]。低电量/软件渲染场景单独记录，不与默认场景混算。
- **工具**：Electron `app.getAppMetrics()`、`performance` API、Chromium tracing、macOS Instruments；CI 机器必须与基线机型同档 [待确认]。
- **门禁策略**：nightly 生成趋势；release 阻断；性能失败必须附 profile 与归因，不接受“机器抖动”作为唯一解释。

### F.6 安全与无障碍的最低检查

- **安全**：`contextIsolation/sandbox/nodeIntegration` 断言；CSP 生产配置；禁止远程内容与任意导航；IPC payload fuzz（超长、类型混淆、越权 windowId）；sender 校验；依赖审计；native bridge 输入边界与签名。
- **无障碍**：全键盘可达；焦点可见且不被玻璃背景吞掉；L0 下对比度达标；Reduce Motion 关闭非必要动效；错误提示可被读屏获取。

---

## G. 分阶段计划（4 个阶段）

> **估算假设**：1 名架构/lead + 2 名前端 + 1 名 macOS/原生（部分投入）+ 1 名 QA（部分投入）；团队规模、并行度、产品范围均 [待确认]。人日为工程估算，不含视觉设计、stitch 出图、法务/审核等待时间。

### P1 契约与地基（建议 2 周）

**交付物**

- `contracts`：ModuleManifest、ServiceToken、IPC、WindowSpec/State、ErrorEnvelope、EventBus、token 类型与版本规则。
- token 生成链路：`tokens.json` → CSS/TS/native JSON；硬编码扫描；生成物 drift 测试。
- `core`：注册表、依赖图、拓扑/环检测、生命周期、事件总线、Result。
- 边界执行：dependency-cruiser + ESLint + 分层矩阵接入 CI。
- 骨架：main/preload/renderer 启动、L0 单窗口、安全默认值、单实例锁。
- ADR-001~006 评审记录；native bridge spike 启动：技术预研、验收标准与风险清单。

**退出标准**

- 3 个示例模块（core + feature + theme）可解析并按确定顺序激活；构造环依赖时 CI/单测给出完整环路径。
- 种子违规 import 与硬编码颜色/圆角/时长均被 CI 拦截；无未登记例外。
- 骨架窗口可启动、可关闭；L0 视觉完全来自 token；首屏基线测量完成。
- contracts/unit 测试全绿；安全默认值断言通过。

**预估**：18–22 人日。

### P2 窗口系统与状态闭环（建议 3 周）

**交付物**

- 窗口 FSM 全量转移 + 协调器 + BrowserWindow adapter；创建/关闭/隐藏/显示/焦点/singleton/父子窗口。
- 窗口恢复：显示器匹配、clamp、恢复预算、失败回退、崩溃重试。
- main 权威状态 + renderer 视图 store；dispatch/ack/patch/sync；乐观更新与回滚；幂等键。
- 持久化：原子写、备份、迁移、损坏隔离；`before-quit` flush。
- 安全模式/恢复窗口；renderer 崩溃、IPC 超时、磁盘异常的降级路径。

**退出标准**

- E2E 覆盖窗口生命周期、显示器变化后的恢复、两个窗口并发修改无丢失更新。
- kill renderer 后能恢复或进入安全模式，不出现僵尸窗口/无限重启。
- 迁移夹具（旧版本 → 新版本）通过；降级拒绝路径有测试。
- 错误码、日志 correlationId、关键事件可追踪。

**预估**：26–32 人日。

### P3 液态玻璃材质与降级（建议 2.5 周）

**交付物**

- 玻璃能力探测 + `L0/L1` 实现；token 化 blur/tint/highlight/shadow；Reduce Transparency/Contrast/Motion 降级。
- `L2` native bridge spike 收口：最小窗口应用材质、性能/崩溃/审核风险报告、go/no-go 建议。
- 透明窗口性能专项：3 窗口、拖拽/缩放、遮挡、空闲；profile 与优化。
- 视觉回归矩阵首次基线（L0/L1）；设计/lead 签字。

**退出标准**

- 所有降级触发可复现，且 L0 与 L1 的布局/交互一致；无“透明但不可读”场景。
- 3 窗口场景达到 D.5 预算；拖拽/缩放无持续掉帧；空闲 CPU 达标。
- native bridge spike 有明确结论（可行/不可行/有条件可行）与后续 ADR；不把 L2 作为 v1 的隐含承诺。
- 视觉基线经设计确认，未用未交付的 stitch 图冒充。

**预估**：24–30 人日（含 spike 约 5 人日）。

### P4 硬化、可观测与评审（建议 2 周）

**交付物**

- 安全硬化：CSP、sender 校验、IPC fuzz、导航限制、依赖审计；native bridge 输入校验。
- 无障碍：键盘/焦点/对比度/降级；axe 接入。
- 可观测性：启动阶段指标、窗口/材质指标、错误聚合、诊断导出（脱敏）。
- 失败注入：renderer/native bridge/磁盘满/显示器拔插/损坏 state。
- 发布门禁：性能/视觉/迁移/安全全接入；RC 与评审材料。

**退出标准**

- 所有 PR/nightly/release 门禁绿；无阻断级/严重级缺陷；性能与视觉基线签字。
- 安全 checklist 通过；无未登记的高风险项。
- 迁移演练与回滚预案完成；RC 可安装、可恢复、可导出诊断。
- 技术评审团签字，遗留风险进入 H/风险登记册。

**预估**：18–24 人日。

### 总计与关键路径

| 阶段 | 人日 | 建议日历（3 人并行） | 关键依赖 |
| --- | --- | --- | --- |
| P1 契约与地基 | 18–22 | 2 周 | tokens/contracts owner 确认 |
| P2 窗口与状态 | 26–32 | 3 周 | P1 契约冻结 |
| P3 玻璃与降级 | 24–30 | 2.5 周 | P2 窗口稳定；macOS 27 设备 |
| P4 硬化与评审 | 18–24 | 2 周 | P3 性能/视觉基线 |
| **合计** | **86–108 人日** | **约 9.5–10 周** | 不含产品功能模块与设计出图 |

**关键路径**：tokens/contracts 冻结 → 窗口 FSM + 状态同步 → L1 性能 → native bridge 决策 → 发布门禁。任何一项延期都会顺延 P3/P4；建议 P1 就启动 native bridge 的技术预研，但不要在 P1 承诺上线。

---

## H. 待确认项表

> 关闭规则：评审会上逐项指定 owner 与截止时间；未关闭项不得进入依赖它的阶段；阻塞项必须在工程 brief 中显式标注。未知值一律保持 `[待确认]`，不得由实现者猜测后静默固化。

| # | 项 | 影响 | 负责人 | 截止时间 |
| --- | --- | --- | --- | --- |
| H-01 | 产品定位、首发场景、目标用户 | 决定模块清单、窗口类型、首屏内容、验收场景 | [待确认] | [待确认] |
| H-02 | macOS 最低支持版本；macOS 27 真机/CI 可用性 | 决定玻璃层级矩阵、测试成本、发布门槛 | [待确认] | [待确认] |
| H-03 | 分发方式（Developer ID 公证 / MAS / 双渠道） | 决定 native bridge 可用 API、审核风险、构建矩阵 | [待确认] | [待确认] |
| H-04 | L2 原生玻璃桥的预算、owner、是否进入 v1 | 决定保真度上限与 P3/P4 排期 | [待确认] | [待确认] |
| H-05 | `tokens.json` 的 schema、版本策略与变更流程 | 决定视觉契约能否强制执行 | lead（`contracts/` 所有者） | [待确认] |
| H-06 | 视觉验收标准与 stitch 交付物清单 | 决定 L0/L1/L2 验收线、视觉基线 | stitch（交付）/ 设计（验收）[待确认] | [待确认] |
| H-07 | 基线机型、GPU/内存档位、性能预算最终值 | 决定 D.5/F.5 门禁，影响是否支持 Intel/低端机 | [待确认] | [待确认] |
| H-08 | 首发窗口数量上限、多显示器/多 Space 要求 | 决定窗口协调、恢复、玻璃并发上限 | [待确认] | [待确认] |
| H-09 | 模块来源：仅内置，还是允许第三方插件 | 决定沙箱、签名、权限、供应链安全 | [待确认] | [待确认] |
| H-10 | 持久化位置、备份策略、是否加密 | 决定隐私合规、迁移与恢复方案 | [待确认] | [待确认] |
| H-11 | 遥测/日志是否外发、保留期与脱敏规则 | 决定可观测性与合规 | [待确认] | [待确认] |
| H-12 | i18n 范围与无障碍等级（是否 WCAG 2.2 AA） | 决定 UI 契约、文案、验收 | [待确认] | [待确认] |
| H-13 | 是否支持 Intel Mac / Universal Binary | 决定构建、测试矩阵与性能预算 | [待确认] | [待确认] |
| H-14 | 技术评审团组成、评审日期与签字标准 | 决定里程碑与 brief 合并节奏 | [待确认] | [待确认] |
| H-15 | 团队规模、并行度、QA/原生投入 | 决定 G 的人日与日历估算 | [待确认] | [待确认] |
| H-16 | 崩溃上报/更新通道方案 | 决定安全模式、诊断导出、发布运维 | [待确认] | [待确认] |

---

## 附录 A：技术栈与 ADR 争议

正文按默认栈设计；以下争议不改变正文，只作为评审记录和未来重访条件。

| ADR | 本稿决定 | 争议与代价 | 重访条件 |
| --- | --- | --- | --- |
| ADR-001 桌面容器 | Electron 45.x（实查 45.7.0） | 相比 Tauri，包体、内存、启动成本更高；但 macOS 窗口材质、原生桥、Node 生态和多窗口能力更成熟，当前风险更低。 | 若 L2 桥不可行、包体成为首要约束，或团队明确转向 Rust/Tauri，重新评估。 |
| ADR-002 状态与窗口机 | Zustand 管应用状态；窗口生命周期用手写、强类型的纯 reducer 状态机 | XState 的可视化和层次状态更强，但引入运行时、包体和类型复杂度；当前窗口状态数量有限，纯 reducer 更可测、更可控。 | 状态超过约 20 个 [建议]、出现并行状态/历史状态，或需要可视化调试时，评估 XState。 |
| ADR-003 原生玻璃桥 | 优先“独立 Swift/XPC helper”而非把原生代码直接塞进 Node-API addon | helper 可隔离崩溃、独立签名和降级；代价是 IPC 延迟与打包复杂度。最终实现方式 `[待确认]`。 | spike 证明 XPC 延迟或生命周期不可接受时，改 Node-API addon。 |
| ADR-004 模块打包 | v1 采用应用内六层目录 + manifest；暂不拆成独立 npm 包 | 拆包会增加版本、构建和发布协调成本；当前团队规模和模块数量不足以证明必要。 | 模块需要独立发布、独立团队 ownership，或构建时间显著恶化时，迁移到 pnpm workspace packages。 |
| ADR-005 插件模型 | v1 只支持随应用签名发布的内置模块；第三方动态插件不在范围内 | 动态插件需要沙箱、权限、签名、供应链安全，成本远高于模块化本身。 | 产品明确需要扩展市场，且安全模型与签名链路就绪时再设计。 |
| ADR-006 样式方案 | CSS Modules + 生成式 CSS custom properties；不使用允许任意值的 utility-first 方案作为主样式层 | Tailwind 类名可读性好，但任意值容易绕过 token；CSS Modules 更容易做静态扫描和组件级契约。 | 设计系统稳定、token 覆盖足够且能强制禁用 arbitrary values 时，可局部引入。 |

---

## 附录 B：交付自检

| 检查项 | 结果 |
| --- | --- |
| A–H 全部覆盖 | ✅ |
| 未知项使用 `[方括号占位符]`；提案/估算值显式标注 | ✅（`[待确认]` / `[建议]` / “建议”） |
| 未声称或引用 stitch 已交付图 | ✅ 全文无此类声明 |
| 未修改 `docs/brief/engineering-brief.md` | ✅ |
| 未修改 `contracts/` | ✅ |
| 未修改 `docs/stitch/` | ✅ |
| 未初始化 npm / 未安装依赖 | ✅ |
| 未生成界面视觉稿 | ✅ |
| 本稿新增文件 | 仅 `docs/brief/architect-draft.md` |

**一句话结论**：LiquidDesk 在默认栈上可行，但必须把“真液态玻璃”拆成条件目标，把 `L0/L1` 降级、token 单一来源、模块边界 CI 和透明窗口性能门禁作为 v1 的硬交付；否则四项硬约束会在第一个迭代末同时失守。
