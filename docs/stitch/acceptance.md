# stitch 交付验收与消费 v1

> 验收原则：**脚本验结构，人工验设计，代码只消费通过验收的产物。**
> 未通过 G1/G2 的图不进入评审；未通过 G3 的图不进入实现。任何“先做、后补”都不接受。

---

## 0. 五道门

| 门 | 谁执行 | 判据 | 证据 |
| --- | --- | --- | --- |
| **G0 契约门** | 代码侧 CI | `validate-contracts.mjs` 全绿；token/UI/窗口契约一致 | 命令输出入档 |
| **G1 完整性门** | 代码侧脚本 | 屏幕/状态/组件/标注文件齐全；PNG 尺寸 = 逻辑尺寸 ×2 | `check-stitch-handoff.mjs` 输出 |
| **G2 token 门** | 代码侧脚本 | token map 全量、hex/alpha 零漂移；标注只引用已知 token | 同上 |
| **G3 设计门** | 设计 + 代码 + 无障碍评审 | 材质层级、可读性、macOS 原生感、状态合理性、L0 一致性 | 评审记录 + 签字 |
| **G4 消费门** | 代码侧 | 产物进入正确目录；代码按契约实现；视觉回归基线建立 | PR + 截图 |

G1/G2 任一失败 → 退回 stitch，不进入 G3。G3 失败 → 记录具体偏差条目，不允许“整体重画”掩盖问题。

## 1. 命令

```bash
# G0：契约自身
node --no-warnings scripts/validate-contracts.mjs

# G1/G2：stitch 交付
node --no-warnings scripts/check-stitch-handoff.mjs

# 验收器自检（证明它会拦人）
node --no-warnings scripts/check-stitch-handoff.mjs --self-test

# 指定仓库根（CI 或临时目录）
node --no-warnings scripts/check-stitch-handoff.mjs --root /path/to/repo
```

`check-stitch-handoff.mjs` 当前检查：

- `handoff.json` 列出的每个屏幕/状态是否存在，PNG IHDR 尺寸是否等于 `width×2 / height×2`；
- 每个组件的 `shots` 是否存在且是有效 PNG；
- `stitch/tokens/token-map.json` 是否覆盖全部颜色 token（25 个），并逐项比对 hex/alpha；
- 五份标注是否引用了未知 token、是否完全没有 token 引用。

它**不**检查：审美、层级是否好看、macOS 原生感、交互是否合理。这些在 G3。

## 2. G3 人工评审清单

评审人：设计 owner + 代码 owner；无障碍项由任一评审人按清单勾选。每项必须给“通过/不通过 + 证据位置”，不接受“感觉可以”。

### 2.1 材质与层级

- [ ] 每个窗口只有 **1 个玻璃根表面**；没有在滚动内容里再叠 backdrop-filter；面板/浮层是受控表面层。
- [ ] 同屏玻璃层 ≤3；第 2/3 层有明确的功能理由（如 popover 必须高于面板）。
- [ ] blur 半径只使用 24/28/36/40；没有随手写 20 或 32。
- [ ] 内描边可见但不抢戏；高光在顶部/左上，符合光源方向。
- [ ] 窗口非激活态（inactive）有区分，但正文仍可读。
- [ ] 没有“为了透明而透明”：内容区大面积留白不是靠降低文字透明度实现的。

### 2.2 可读性与无障碍

- [ ] 正文（13px）在实际表面上 ≥4.5:1；大字号（≥17px regular / 13px bold）≥3:1。
- [ ] 焦点环 3px、offset 2px，且在玻璃/不透明两种表面上都可见。
- [ ] 所有可点击目标 ≥24×24；“小图标 + 大热区”有明确热区标注。
- [ ] 不依赖颜色单独传达状态：status pill 有文字标签，不只靠色点。
- [ ] Reduce Transparency / Increase Contrast / Reduce Motion 的降级已画或在标注中定义。
- [ ] L0 稿与 L1 稿布局、字号、间距、交互位置完全一致，只换材质。

### 2.3 macOS 桌面感

- [ ] 红黄绿位置/尺寸/间距正确；不与 toolbar 控件重叠。
- [ ] drag region 覆盖标题栏；输入框、按钮、链接等交互元素明确排除拖拽。
- [ ] 菜单/快捷键提示（⌘K、⌘W、⌘,）与 `window-contract.ts` 一致。
- [ ] 窗口圆角 16px；面板 18px；没有把网页卡片语言直接搬进桌面窗口。
- [ ] 双击标题栏行为、全屏/缩放策略在标注中有说明。

### 2.4 状态完整性

- [ ] 每个交互组件至少有 hover / active / focus-visible / disabled 四态；`handoffShots` 与 `ui-contract` 交叉校验通过。
- [ ] `dataCard` 的四态（default/loading/empty/error）都画了；loading 无 shimmer。
- [ ] `commandPalette` 的空结果态有说明和下一步动作。
- [ ] `dialog` destructive 态不靠大面积红色恐吓，只强调危险动作。
- [ ] toast 不遮挡窗口控件，不无限堆叠。

### 2.5 token 一致性

- [ ] token map 与 `contracts/tokens.json` 零漂移。
- [ ] 标注里所有视觉属性都有 `ld.` token 引用；没有“#0066CC 左右”这种描述。
- [ ] 没有新增色板、渐变、发光、emoji 图标。
- [ ] 字体只用了九个字号档位；圆角只用了八个档位。

## 3. 消费方式（代码侧）

1. **不把 stitch PNG 打进应用包。** 它们是设计输入与评审证据，不是运行时资产。
2. 图标从 `stitch/assets/icons/*.svg` 导入前，必须：
   - 确认 `viewBox`、`currentColor`、无内联 `fill` 硬编码；
   - 用 token 着色，不在 SVG 内写死品牌色；
   - 与 `ld.size.iconSize` / `ld.size.iconSizeLarge` 对齐。
3. 视觉稿只作为实现目标：代码按 `contracts/tokens.json` 生成 CSS 变量；
   不按截图“吸色”，不把截图坐标当布局常量。
4. 实现完成后，用 Playwright + 确定性截图建立**代码自己的**视觉回归基线
   （固定 locale/timezone/DPR、禁用动画、mock 数据）；stitch 图用于人工比对，
   不直接作为逐像素基线（渲染栈不同，直接比对会制造假失败）。
5. 首个可运行版本必须做 **L1 → L0 降级**双基线；L0 不是“没做完”，是正式交付形态。
6. 任何 stitch 图与 token 冲突：以 `contracts/tokens.json` 为准，退回设计修正；
   代码侧不得“先按图写死、回头再补 token”。

## 4. 签字与退回

| 角色 | 签字内容 | 未签后果 |
| --- | --- | --- |
| 设计 owner | G3 材质/层级/状态/品牌一致性 | 不进入实现 |
| 代码 owner | G1/G2 脚本通过 + 可实现性 | 不进入实现 |
| 无障碍评审 | 对比度/焦点/命中区/降级 | 不发布 |
| 产品 owner | 屏幕范围与文案 | 范围冻结前不排期 |

**退回规则：** 一次退回必须给出 `handoff.json` 中的文件路径 + 具体偏差 + 期望值。
不接受“整体不够高级”“再通透一点”这类不可执行反馈；这类反馈先转成 token/层级条目。

## 5. 当前状态（2026-12-10）

- G0：**PASS**（150 tokens / 19 contrast pairs / 12 变异自检）
- G1/G2：**PENDING**（stitch 尚未交付；验收器自检 7/7 PASS）
- G3：**PENDING**
- G4：**PENDING**

交付后把本文件的 G1–G4 状态改为实际结果，并附命令输出与评审记录路径。不得在未运行脚本时写 PASS。
