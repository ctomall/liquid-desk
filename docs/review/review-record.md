# 技术评审记录

> **状态：CONDITIONAL（有条件通过）— v0.2.1 文档澄清稿；v0.2.0 评审基线不变，尚未重新送审。**
> 评审对象：LiquidDesk 工程 brief v0.1.0（评审基线）→ v0.2.0（处置稿）、契约层、stitch 交付契约。
> 评审团：Technical Review Team（Software Architect / Application Security Engineer / Reality Checker），三份独立结论已回。
> 结论：**没有一份评审给出 PASS；本记录不把 CONDITIONAL 写成 PASS。** P0 已处置，C1–C7 未关闭前不签字。

---

## 0. 评审基线与版本冻结

架构评审发现：brief 在评审期间被追加 §3.5.1「布局契约」（原 716 行 → 734 行），未升版本、review-record 仍为空。**这是流程 P0：评审对象在评审中漂移。** 处置方式不是解释，而是冻结版本并同时记录两个基线。

| 基线 | 对象 | sha256 | 说明 |
| --- | --- | --- | --- |
| **v0.1.0 评审基线** | `docs/brief/engineering-brief.md` | `55965e0396f3fed71f8d92d04a4a6e8bfdb0d69f7e02b8342e06a55158b15e61` | 架构评审实际读取的版本（含评审中追加的 §3.5.1） |
| **v0.2.0 处置基线** | `docs/brief/engineering-brief.md` | `7fc04887f3a85bed326c174d7f4b1007038e3a5ec540c8d507a51e4febed2a71` | 评审处置稿；P0 修复与 C1–C7 已写入 |
| **v0.2.1 文档澄清** | `docs/brief/engineering-brief.md` | `24122db27f88c376ee0c0e0dd60e5e2059afc52ae2c4e91b9f82d8b79ae8facc` | 2026-12-10：新增产品形态行 + H-27；不改契约/运行时；v0.2.0 仍是评审基线 |
| v0.2.0 处置基线 | `contracts/tokens.json` | `61986ea0820944aad845efda7adcea728078442f3cd5890ff677f3b06be601f9` | 150 tokens / contractVersion 2 |
| v0.2.0 处置基线 | `contracts/contrast.contract.json` | `8f6863a08e0fc9f5d9208310ccaf7407afdfcb99d4d4e656258e324a77c5723d` | 19 pairs / 3 exemptions |
| v0.2.0 处置基线 | `contracts/ui-contract.ts` | `a0e546e34d609587aebd2c2b21819d6154dca4888463a7cf086074bd1d4b64d0` | 14 components |
| v0.2.0 处置基线 | `contracts/window-contract.ts` | `778359bab168173b6aa45f0197a389f446b56643611496c5df77336a08af9152` | 4 roles / 11 triggers |
| v0.2.0 处置基线 | `contracts/window-fsm.ts` | `b555198a59b84797c3ab9f9e62959cbee096b5e4bd6f9fe6ee5b6e445ee1d2fd` | 32 transitions + `resolveGlassTier` |
| v0.2.0 工具基线 | `scripts/validate-contracts.mjs` | `0bfa6051135f658ead90242151c701f647e90517b89dc4c754fb93f06acd3cb1` | 10 类门禁 / 12 变异 |
| v0.2.0 工具基线 | `scripts/check-stitch-handoff.mjs` | `a014405a84e7183589c2a06d999ef27053bb60f19641433476b4aa4081ee9ef1` | 7 类 stitch 变异 |

**v0.2.1 尚未重新送审。** v0.2.0 是评审基线，v0.2.1 只是产品形态/H-27 的文档澄清（不改契约/运行时）；C6 仍要求对当前 hash 复核后才能改 PASS。任何后续语义改动必须升 v0.2.x、重跑 `npm run gate` 并更新本表。

---

## 1. 三份独立结论

| 角色 | 结论 | P0 | P1 | 主要关切 |
| --- | --- | --- | --- | --- |
| Application Security Engineer | **CONDITIONAL** | 0 | 6 | 安全契约仍是 prose；权限模型不可执行；对比度覆盖可绕过；诊断脱敏由 renderer 决定；StateAction/Patch 为 unknown；无威胁模型/认证密钥材料 |
| Reality Checker | **CONDITIONAL** | 3 | 9 | UI 契约覆盖不了 prompt（chart/table/toast/destructive）；stitch 验收器可被 4×4/无图标糊弄；窗口 FSM/降级只有散文；布局/role/断点矛盾；性能不可测 |
| Software Architect | **CONDITIONAL** | 0 设计 P0 + **1 流程 P0** | 12 | 评审对象中途变更；contracts 反向依赖 app 生成物；manifest/IPC 元数据缺失；role/spec 优先级；FSM 守卫竞态；dock/undock；59/150 token 未引用 |
| 汇总 | **CONDITIONAL** | 4（含流程） | 27（去重后约 20） | 方向成立、门禁真实，但安全/验收抓手未闭合 |

三份评审均明确区分了“已执行”与“建议未执行”；本记录保留该区分，不把设计评审写成实现验收。应用层、E2E、macOS 真机、性能、视觉基线、依赖审计均**未执行**。

---

## 2. P0 处置

| # | 来源 | P0 | 处置 | 证据 |
| --- | --- | --- | --- | --- |
| P0-1 | Reality R-01 | UI 契约覆盖不了 prompt：chart/table/toast/destructive 缺 token/组件 | **已修**：新增 `chart`/`table` 两个组件契约（14 组件）；toast 补 4 个 tone slot；button 补 destructive surface/on；chart 系列色复用可访问的 link/status token，并注明“不能只靠颜色” | `contracts/ui-contract.ts`；validator [7/10] 14 components PASS；`handoffShots` 覆盖 |
| P0-2 | Reality R-02 | stitch 验收器可被 4×4 组件图/无图标/删 shots 通过 | **已修**：验收器从 `handoffShots` 派生必交项，交叉校验 `ui-contract`；图标 SVG 检查 viewBox/currentColor/无内联 hex；组件图最小 64×24；contractVersion 比对；自检 4→7 个变异 | `scripts/check-stitch-handoff.mjs`；`STITCH HANDOFF SELF-TEST PASS (7/7)` |
| P0-3 | Reality R-03 | 窗口 FSM/降级只有散文，role/fallback/reason 漂移 | **已修**：新增 `contracts/window-fsm.ts`：8 状态 × 14 事件、32 条合法转移、9 条不变量、`resolveGlassTier` 纯函数（L0 > L1 > L2）；补 RETRY 守卫、materializing/closing CRASH、abort-materialize、stale revision 拒绝 | validator [9/10] 32 transitions PASS；draft `workspace`/`fallback`/`reason`/`clear-color` 已修 |
| P0-4 | Architect 流程 P0 | 评审对象中途变更，基线漂移 | **已处置**：升 v0.2.0 / contractVersion 2；本记录同时记录 v0.1.0 评审 hash 与 v0.2.0 处置 hash；明确“v0.2.0 未重新送审，不得写 PASS” | 本文件 §0；brief §1.5 |

**P0 结论：** 4 个 P0 均有对应处置与可复跑证据；但 P0-1 的“系列色复用 status/link”是设计取舍，需 G3 设计评审确认，不是代码层可以自证。

---

## 3. P1 处置

### 3.1 安全评审 P1

| # | 问题 | 处置 | 状态/条件 |
| --- | --- | --- | --- |
| S-P1-1 | IPC/manifest/error/state 安全契约缺工件，gate 不覆盖 | brief 已补逐通道元数据、静态 manifest/运行时 loader 拆分、StateAction union/JSON Patch allowlist；可执行契约文件仍未建 | **OPEN — C1 / H-17**（2026-12-17） |
| S-P1-2 | 权限模型无 moduleId 派生/执行机制；window→module 矛盾 | brief 改为 main 注入可信 windowId + activation capability，`window:create` 特权字段由 main 覆盖；仍缺 scoped bridge 实现与 channel→permission 机器表 | **OPEN — C2 / H-18**（2026-12-12） |
| S-P1-3 | 对比度门禁可被新增 token/槽位绕过 | 新增“对比度覆盖”门禁：语义色 + 组件文字/焦点槽必须入 pair 或登记豁免；新增 `selection` pair；移除 `text-link` pair 的变异会被抓；自检 9→12 | **FIXED**（12/12 mutations） |
| S-P1-4 | 诊断导出脱敏由 renderer 决定 | `ld:diagnostics:export` 删除 `redact` 参数；main 恒定脱敏；响应不返回路径；brief §4.3 明文 | **FIXED（文档/契约层）**；实现待 P1 |
| S-P1-5 | StateAction/JSON Patch 为 unknown | brief 补 discriminated union + additionalProperties:false + 只允许 add/replace/remove + 拒绝 `__proto__/constructor/prototype` + 64KB 上限；可执行 schema 待 C1 | **PARTIAL — C1** |
| S-P1-6 | 无威胁模型/认证密钥材料 | 未写威胁模型；H-19 明确资产/边界/STRIDE/Keychain 与测试映射 | **OPEN — C3 / H-19**（2026-12-15） |

### 3.2 架构评审 P1

| # | 问题 | 处置 | 状态/条件 |
| --- | --- | --- | --- |
| A-P1-01 | 契约单一来源漂移（workspace/clear-color/L1/§4.6） | 删除 workspace；`ld.color.surface.clear` 补 token；L1 改 macOS 26+；§4.6→§4.4；版本升 0.2.0 | **FIXED**；doc-ref lint 仍欠（H-26） |
| A-P1-02 | contracts 反向 import app 生成物 | `TokenName` 改由 `contracts/generated/token-names.ts` 生成；ui/window 契约 import contracts 内生成物；drift 纳入 gate | **FIXED** |
| A-P1-03 | 对比度依赖未入契约的 scrim，无 scrim 时 3.65–3.69:1 | window glass 补 `scrim`/`surface`；brief 写明“玻璃根 = scrim + surface + specular”；无 scrim 视为失败；对比度覆盖门禁 | **FIXED（契约/门禁）**；L1 真机采样待 P3 |
| A-P1-04 | tokenSlots 无语义角色；59/150 未引用；行高/缓动/字体缺口 | 新增 chart/table 的 lineHeight slot，chart 补字体/行高；仍未给 slot 加 role，也未做未引用审计 | **OPEN — C7 / H-25**（2026-12-18） |
| A-P1-05 | role 契约 vs WindowSpec 优先级未定义 | brief 写明 `window:create` 特权字段由 main 覆盖；但 `validateWindowSpec` 纯函数与字段优先级表未落 | **PARTIAL — C4 / H-21** |
| A-P1-06 | §3.5.1 四处矛盾（dialog/z/断点/滚动） | 改为：dialog = 独立 modal 窗口；command palette = 窗内 overlay；z 序明确；断点 ≤960/961–1279/≥1280；滚动容器明确 | **FIXED** |
| A-P1-07 | FSM 守卫/竞态缺口 | `window-fsm.ts` 补 RETRY guard、materializing/loading close、closing CRASH→closed、FOCUS_CHANGED 元数据、abort-materialize；brief 写明 stale revision 拒绝 | **FIXED（契约）**；运行时单测待 P2 |
| A-P1-08 | IPC 通道面不全；moduleId/windowId 无可信来源 | brief 补 `ld:window:control` 与逐通道元数据表；身份改 main 注入；可执行 IPC 契约仍待 C1 | **PARTIAL — C1** |
| A-P1-09 | manifest 权限模型不可执行 | 拆静态 `ModuleManifest`（JSON-safe）与 `ModuleRuntimeRegistration`（loader）；permission→channel 机器表未落 | **PARTIAL — C1/C2** |
| A-P1-10 | dock/undock 无生命周期；跨窗口模块状态无通道 | 未定义 PanelHost/attach-detach；H-21 要求 P2 前定 v1 是否做 | **OPEN — C4 / H-21**（2026-12-15） |
| A-P1-11 | stitch 输入不一致（shots/icons/palette/⌘N/padding） | `handoffShots` 交叉校验；icons 检查；palette 补到 25 色；`Cmd+N` 入契约；statusPill padding 改 8px；chart/table 入契约 | **FIXED（契约）**；真实交付待 stitch |
| A-P1-12 | 性能预算不可验收 | 未建 harness；H-22 定基线机/N≥20/main 侧计时 | **OPEN — C5 / H-22**（2026-12-18） |

### 3.3 验收评审 P1（R-04…R-09）

| # | 问题 | 处置 | 状态 |
| --- | --- | --- | --- |
| R-04 | 对比度与组件槽位解耦；scrim 无消费者 | 同 A-P1-03：覆盖门禁 + scrim 契约 + window slot；`selection` 补 pair | **FIXED（契约/门禁）**；真机待 P3 |
| R-05 | prompt/template 是第二/第三份视觉值，无 drift 门禁 | token 模板改由 tokens 生成并纳入 build drift；prompt palette 补全 25 色；prompt 仍是文本副本，自动 drift 门禁未做 | **PARTIAL — H-23** |
| R-06 | manifest/IPC/error/state 契约不完整 | 同 S-P1-1/A-P1-09；brief 已补元数据/union/ack mutationId；契约文件待 C1 | **PARTIAL — C1** |
| R-07 | shell 直建 BrowserWindow / 双 adapter / root contracts 规则豁免 | brief 写明唯一所有者在 services/window-adapter；shell 只发 effect；D.1 片段标注为 adapter 内部；CI 规则仍待 H-20 | **PARTIAL — H-20** |
| R-08 | 仓库无 git/package/tsconfig/CI | 已加零依赖 `package.json`、`engines >=22.18`、`.nvmrc`、`npm run gate`；未 `git init`、未建 CI（需用户授权） | **PARTIAL — H-20** |
| R-09 | 待确认项无实名 owner/日期 | H-01..H-26 全部给角色 owner + ISO 日期；H-05/H-14 标记关闭；实名仍待会签 | **PARTIAL — C6** |

---

## 4. 当前门禁证据（实际执行）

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

PASS  合法交付通过
PASS  token 漂移被抓
PASS  未知 token 标注被抓
PASS  图标缺失被抓
PASS  伪造状态图被抓
PASS  4×4 占位组件图被抓
PASS  组件契约缺失被抓
STITCH HANDOFF SELF-TEST PASS (7/7 mutations blocked)
CONTRACT VALIDATION PASS — 150 tokens, 19 contrast pairs, 12/12 mutations blocked
```

**未执行：** tsc/ESLint/Stylelint/dependency-cruiser、Electron/Playwright、macOS 真机、axe、性能 trace、安全 fuzz、签名公证、依赖审计。上述全部是 P1–P4 的工作，不在本记录里冒充已完成。

---

## 5. 未关闭条件（签字 blocking）

| # | 条件 | 阻塞什么 | 负责人（角色） | 截止 |
| --- | --- | --- | --- | --- |
| **C1** | 安全契约工件：`contracts/{ipc,module,errors,state}.ts` + gate 扩展 | 权限/IPC/错误码/状态动作可执行 | 架构 + 安全 | 2026-12-17 |
| **C2** | 信任/权限模型：renderer 可信边界、capability、scoped bridge | S-P1-2 的安全结论；第三方插件边界 | 架构 + 安全 | 2026-12-12 |
| **C3** | 威胁模型/认证/密钥：STRIDE、Keychain、测试 ID | 安全验收签字 | 安全 + 产品 | 2026-12-15 |
| **C4** | 窗口边界与 dock 策略：第 4 玻璃窗、第 9 恢复窗、dock/undock 是否 v1、role/spec 优先级 | 窗口测试期望值；A-P1-05/10 | 桌面 + 产品 | 2026-12-15 |
| **C5** | 性能测量协议：基线机、N≥20、冷/热定义、main 侧计时 | 1600/1000ms 与 16.7ms 可判性 | 性能 | 2026-12-18 |
| **C6** | 对 v0.2.0 hash 重新评审 + H 表实名会签 | 本记录从 CONDITIONAL 改 PASS | lead + 全体 | 2026-12-11 |
| **C7** | token slot 语义角色 + 未引用 token 审计 + doc-ref lint | A-P1-04/A-P1-01 闭环 | lead | 2026-12-18 |

---

## 6. 完整性与反作弊声明

1. **没有削弱门禁来“通过”。** 变异测试从 9 个增加到 12 个，stitch 自检从 4 个增加到 7 个；新增的覆盖门禁会抓“新增正文色不入 pair”这类此前的绕过。
2. **没有修改 CI/verifier 边界。** 未创建 GitHub Actions、未 `git init`、未改权限；H-20 涉及 CI/仓库基线，必须在用户授权后执行。任何 CI 改动都不属于本次评审处置。
3. **没有把设计稿写成实现结果。** brief 明确标注应用层未实现；没有 E2E/性能/视觉基线/macOS 真机证据，也没有声称 stitch 已交付。
4. **评审对象已冻结。** v0.1.0 与 v0.2.0 的 hash 均记录在案；v0.2.0 未重新送审，不能写 PASS。
5. **角色边界未被越过。** stitch 未被代替出图；架构侧未被要求写视觉稿；评审团未被要求改代码。

---

## 7. 签字结论

**CONDITIONAL（有条件通过）。** 方向、契约机制与门禁成立，4 个 P0 已处置；但 C1–C7 未关闭，且 v0.2.0 尚未重新送审。

- 同意进入 **P1 非安全相关的契约/骨架准备**（tokens/生成物/依赖方向/文档 lint），不代表同意冻结发布。
- 不同意把本记录或 brief 写成“已通过评审”；不同意在 C1–C3 关闭前开始 P1 安全实现；不同意在 C4/C5 关闭前承诺窗口/性能验收。
- 下一次评审对象：v0.2.0 hash `7fc04887f3a85bed326c174d7f4b1007038e3a5ec540c8d507a51e4febed2a71`（或更新后的 v0.2.x），必须重跑 `npm run gate` 并附输出。

**记录人：** lead（汇总三份独立评审，不替代评审团签字）
**日期：** 2026-12-10
