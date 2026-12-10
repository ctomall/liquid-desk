# contracts/ — 唯一契约层

> 这一层是“视觉值、组件行为、窗口行为”的唯一来源。应用代码只能消费生成物与类型，
> 不允许在组件里出现第二个色板、第二套圆角或“先写死再补 token”。

## 文件

| 文件 | 作用 | 谁改 |
| --- | --- | --- |
| [`tokens.json`](tokens.json) | 唯一视觉源：颜色/材质/圆角/间距/字号/动效/阴影/层级/a11y | lead + 设计，RFC 后改 |
| [`tokens.schema.json`](tokens.schema.json) | tokens 的机器可读 schema（递归 token/group） | 随 tokens 结构变更 |
| [`contrast.contract.json`](contrast.contract.json) | 半透明表面可读性门禁：19 组前景/表面 + 6 张最差壁纸 | lead + 无障碍评审 |
| [`ui-contract.ts`](ui-contract.ts) | 14 个组件的 props / variants / states / tokenSlots / a11y | lead + 前端 + 设计 |
| [`window-contract.ts`](window-contract.ts) | 4 类窗口、标题栏、拖拽、焦点、缩放、菜单、快捷键、L0/L1/L2 降级 | lead + 桌面端 |
| [`window-fsm.ts`](window-fsm.ts) | 8 状态 × 14 事件、合法转移、RETRY 守卫、`resolveGlassTier` 纯函数 | lead + 桌面端 |
| [`module-framework.ts`](module-framework.ts) | 模块 manifest / 8 扩展点 / 权限 / contributionKey 契约 | lead + 架构 |
| [`module-manifest.schema.json`](module-manifest.schema.json) | 模块 manifest 的 JSON Schema | lead + 架构 |

## 生成链路

```text
contracts/tokens.json
  ├─► apps/desktop/src/layers/contracts/generated/tokens.css    # 只允许 var(--ld-*)
  ├─► apps/desktop/src/layers/contracts/generated/tokens.ts     # TokenName 联合类型
  └─► apps/desktop/src/layers/contracts/generated/native-tokens.json  # native bridge 参数
```

生成物**禁止手改**。改 token 后必须：

```bash
npm run tokens
npm run validate
```

CI 用 `node scripts/build-tokens.mjs --check` 做漂移检测；生成物与源不一致直接失败。

## 规则

1. **语义命名**：`ld.<group>.<role>`，不出现 `blue1`、`bigRadius` 这类无语义命名。
2. **颜色必须带 alpha**：半透明材质的安全依赖“叠层 + 最差壁纸”计算，不能只写 hex。
3. **组件不直接 import tokens.json**：只能消费生成物/`var(--ld-*)`；`ui-contract.ts` 只引用 token id。
4. **新增 token 的准入**：
   - 至少被一个组件契约或窗口契约使用；
   - 通过对比度门禁（若用于文字/焦点/控件边界）；
   - 不引入与现有档位重复的值；
   - 记录变更原因与影响面。
5. **删除/重命名 token**：属于破坏性变更，必须提升 `meta.contractVersion`，并给出迁移说明。
6. **例外**：不允许在组件里写“临时例外”；确需例外时登记到 `boundary-exceptions.json`（P1 建立），含 owner、理由、到期日，最长 30 天。
7. **窗口尺寸**：位置/尺寸是用户会话状态，不是视觉 token；但 min/default 尺寸、标题栏、拖拽区、圆角、阴影必须 token 化。
8. **原生桥**：L2 玻璃参数从 `native-tokens.json` 读取，禁止在 Swift 侧再写一套颜色/模糊值。

## 版本

- 当前：`tokens.json@0.2.0`、`contractVersion 1`、状态 `draft-for-review`。
- `0.x`：评审期，允许破坏性调整；冻结后进入 `1.0.0`。
- 每次变更：RFC（问题/方案/影响/回滚）→ 版本递增 → 生成物更新 → 契约门禁 → 视觉基线更新。

## 校验覆盖

`scripts/validate-contracts.mjs` 执行 10 类检查：

1. tokens.schema.json 结构校验
2. token 命名/类型/单位/主题完整性
3. 尺度单调性与阈值（space/radius/type/motion/layer/shadow/a11y）
4. 生成物漂移
5. 半透明对比度（19 pairs × 6 wallpapers × 2 themes）
6. UI 组件契约（token 引用、状态覆盖、a11y、玻璃层级）
7. 窗口/降级契约（角色尺寸、标题栏、快捷键、L0/L1/L2 触发）
8. 窗口 FSM（8 状态 × 14 事件、32 条合法转移、RETRY 守卫、玻璃解析优先级）
9. 对比度覆盖（语义色/组件文字槽必须入 pair 或登记豁免）
10. 变异自检（12 个负例，证明门禁会拦人）

`scripts/validate-modules.mjs` 另跑模块框架校验：manifest schema、依赖图/环、feature→feature、扩展点/服务/权限、贡献点冲突；11 个变异 + 生成器 7 文件自测。
