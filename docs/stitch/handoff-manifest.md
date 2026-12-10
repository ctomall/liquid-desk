# stitch 交付契约 v1（视觉稿 / 切图 / token / 标注）

> 角色边界：**stitch 只负责出图与视觉标注；Backend Architect 只负责代码设计与契约。**
> 双方都不替代对方产出。stitch 的图不是“参考图”，而是必须按本契约交付、可被脚本验收的工程输入。
>
> 本契约对应的唯一视觉源：[`contracts/tokens.json`](../../contracts/tokens.json)（v0.2.0，contractVersion 2）。
> 机器可读清单：[`handoff.json`](handoff.json)。验收脚本：[`scripts/check-stitch-handoff.mjs`](../../scripts/check-stitch-handoff.mjs)。

---

## 1. 交付目录与命名

所有产物落在仓库 `stitch/`（与 `contracts/` 平级），不得混入 `apps/` 或 `docs/`：

```text
stitch/
├── screens/
│   ├── command-center/{light,dark,l0}@2x.png
│   ├── session-panel/{light,dark}@2x.png
│   ├── insights-canvas/{light,dark}@2x.png
│   └── overlays/{light,dark}@2x.png
├── components/
│   ├── windowFrame/{default,inactive}@2x.png
│   ├── glassPanel/default@2x.png
│   ├── toolbar/default@2x.png
│   ├── sidebar/{default,collapsed}@2x.png
│   ├── commandPalette/{default,empty}@2x.png
│   ├── dataCard/{default,loading,empty,error}@2x.png
│   ├── chart/{default,loading,empty,error}@2x.png
│   ├── table/{default,loading,empty,error}@2x.png
│   ├── button/{default,hover,active,focus-visible,disabled,loading}@2x.png
│   ├── statusPill/{success,warning,danger,info,neutral}@2x.png
│   ├── textField/{default,focus-visible,error,disabled}@2x.png
│   ├── dialog/{default,destructive}@2x.png
│   ├── emptyState/{no-data,error}@2x.png
│   └── toast/{info,success,warning,danger}@2x.png
├── tokens/
│   └── token-map.json
├── annotations/
│   ├── command-center.md
│   ├── session-panel.md
│   ├── insights-canvas.md
│   ├── overlays.md
│   └── components.md
└── assets/
    └── icons/*.svg
```

- 屏幕图按 **2x 像素**交付：`1440×900` 逻辑尺寸 → `2880×1800` PNG；`420×560` → `840×1120`。
- 组件图不强制逻辑尺寸，但必须保持同一缩放比例（建议 2x）与透明背景可选；PNG 必须可被解析。
- 图标只收 SVG（`currentColor`，无内联栅格图、无 emoji）。
- 文件名全小写 kebab-case；状态名与本文、`handoff.json`、UI 契约完全一致，不允许 `focus` / `focus-visible` 混用。

## 2. 屏幕清单

| id | 逻辑尺寸 | 状态 | 说明 |
| --- | --- | --- | --- |
| `command-center` | 1440×900 | light / dark / **l0** | 主窗口：hiddenInset 标题栏 + 侧栏 + 工具栏 + 模块卡片网格；L0 为不透明降级稿 |
| `session-panel` | 420×560 | light / dark | 可停靠/可拆出的会话面板：消息流 + 输入区 + 上下文条 |
| `insights-canvas` | 1440×900 | light / dark | 指标画布：筛选、图表、明细表、状态胶囊 |
| `overlays` | 1440×900 | light / dark | 主窗口上叠加命令面板（640×480）+ 确认对话框（480）+ toast，展示层级与焦点 |

**参考壁纸（评审固定件，不是产品 token）：** 亮色 `#E8EDF7 → #C9D5EA` 对角渐变；暗色 `#1B2433 → #0B0F18`。所有透明材质必须在两种壁纸上都可读；不接受只在纯色背景上成立的效果图。

## 3. 组件状态矩阵

组件契约的完整定义（props / variants / states / tokenSlots / a11y）见
[`contracts/ui-contract.ts`](../../contracts/ui-contract.ts)。stitch 必须绘制的状态以 `handoff.json` 为准：

| 组件 | 必交状态/变体 | 关键要求 |
| --- | --- | --- |
| `windowFrame` | default / inactive | 红黄绿在 leading、直径与间距按 token；inactive 降低强调但文字仍可读 |
| `glassPanel` | default | 只允许一个玻璃根表面；内部滚动区不得再叠模糊 |
| `toolbar` | default | 44px 高，图标 16px，命中区 ≥24px |
| `sidebar` | default / collapsed | 240px / 56px；选中态用 selection token，不用自定义蓝色 |
| `commandPalette` | default / empty | 640px 宽、模态层级、焦点环可见、空结果态有说明 |
| `dataCard` | default / loading / empty / error | 四态都必须有；错误态不得用红色大面积铺底 |
| `chart` | default / loading / empty / error | 系列色只允许 link/status token；图例/标签必须同时表达系列，不能只靠颜色 |
| `table` | default / loading / empty / error | 表头不得另起玻璃层；只允许一个滚动容器；选中态用 selection token |
| `button` | default / hover / active / focus-visible / disabled / loading | 主按钮文字对比度 ≥4.5:1；disabled 不靠透明度糊弄 |
| `statusPill` | success / warning / danger / info / neutral | 只使用 status token；不得自造语义色 |
| `textField` | default / focus-visible / error / disabled | 焦点环 3px + 2px offset；placeholder 不得当 label |
| `dialog` | default / destructive | 模态焦点陷阱；destructive 仅强调危险动作 |
| `emptyState` | no-data / error | 有标题、说明、可选动作；不出现插画式大图 |
| `toast` | info / success / warning / danger | 单行可读；不遮挡窗口控件；不自动堆叠超过 3 条 |

## 4. token 集成（硬约束）

1. **所有颜色、透明度、模糊、圆角、阴影、间距、字号、动效必须来自 `contracts/tokens.json`。**
   stitch 不得新增色板、不得“近似取色”、不得使用 token 之外的高亮/发光/渐变。
2. `stitch/tokens/token-map.json` 由设计侧按下面格式交付，代码侧逐项对比：
   ```json
   {
     "contractVersion": 1,
     "colors": {
       "ld.color.glass.fill": {
         "light": { "hex": "#FFFFFF", "alpha": 0.58 },
         "dark": { "hex": "#0B0B0F", "alpha": 0.62 }
       }
     }
   }
   ```
   颜色 token 必须**全量**出现；缺项、多项、hex/alpha 任一不一致都判失败。可直接以
   [`token-map.template.json`](token-map.template.json) 为底稿回填，但不得改值来“迁就”图。
3. 图层上限：同一窗口最多 **3 层玻璃**（`ld.material.glassMaxLayers = 3`）；禁止玻璃叠玻璃再加模糊。
4. 可读性：正文对比度 ≥4.5:1，大字号 ≥3:1，非文字控件边界/焦点 ≥3:1。验收以
   `contracts/contrast.contract.json` 的最差壁纸计算为准，不以肉眼“看起来还行”为准。
5. 字体：SF Pro / PingFang SC 回退链；字号只允许 11/12/13/15/17/20/22/28/34 九个档位。
6. 圆角只允许 0/8/10/14/16/18/20/999；阴影只用 `window/panel/popover/control` 四档。

## 5. 标注规范

每个屏幕一份标注，必须回答：

- 该屏用到的 token id（至少：表面、文字、描边、圆角、阴影、模糊、间距、字号）；
- 玻璃层级（0/1/2/3）与“为什么不是更多层”；
- 窗口控件安全区（红黄绿位置、drag region、不可拖拽交互元素）；
- 焦点顺序（Tab 序列）与初始焦点；
- 降级说明：哪些元素在 L0 变成不透明、哪些信息在 Reduce Transparency 下仍必须可见；
- 与契约不一致之处：只能写“无”，或列出 `[待确认]` 项并指明负责人/截止时间。

标注里引用 token 必须用 `ld.` 全名；脚本会拒绝未知 token。**不接受截图里画个圈、文字里写“蓝色”这种标注。**

## 6. 验收方式

```bash
# 契约本身必须绿
node --no-warnings scripts/validate-contracts.mjs

# stitch 交付验收（未交付时失败是预期的；交付后必须 0 problem）
node --no-warnings scripts/check-stitch-handoff.mjs

# 验收器自身的拦截能力（4 个变异）
node --no-warnings scripts/check-stitch-handoff.mjs --self-test
```

脚本检查：文件齐全、屏幕/组件 PNG 尺寸、`handoffShots` 与 `ui-contract` 交叉校验、图标 SVG（viewBox/currentColor/无内联 hex）、token map 全量一致、标注 token 引用合法。它仍不检查审美/层级质量，G3 人工评审是唯一内容门。
脚本不替代人工视觉评审：层级、可读性、macOS 原生感、状态合理性仍需设计/代码双方签字，见
[`acceptance.md`](acceptance.md)。

## 7. 版本与变更

- 本契约 `v2` 对应 `contracts/tokens.json@0.2.0` / `contractVersion 2`。
- 任何 token 变更：RFC → 版本递增 → 重新生成 `tokens.css/ts/native` → 更新 stitch 底稿 → 视觉基线重签。
- 已交付的 stitch 图不因 token 小改而重画；由代码侧按新 token 重渲染后做视觉回归比对。**图是输入，运行时渲染才是真相。**
