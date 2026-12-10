# stitch Prompt Pack v1

> 用途：把这份文件里的 prompt 直接喂给 stitch（Google Stitch 或同等的 UI 生成工具），产出
> `docs/stitch/handoff-manifest.md` 要求的视觉稿。**stitch 只出图；代码与 token 由本仓库负责。**
> 工具版本、2x 导出能力、是否支持 Figma 交接：[待确认：stitch 操作者，D+2]。
>
> 固定输入（每次会话都附上）：
> - 颜色底稿：[`token-map.template.json`](token-map.template.json)
> - 组件/窗口契约：[`contracts/ui-contract.ts`](../../contracts/ui-contract.ts)、[`contracts/window-contract.ts`](../../contracts/window-contract.ts)
> - 本文件 §1 的 Master Prompt + 对应屏幕 prompt + §4 负向 prompt

---

## 0. 不可协商项（先读）

1. **这是桌面应用窗口，不是网站、不是移动 App、不是登录页。** 画面里只有应用窗口，不画 macOS 菜单栏、不画 Dock、不画浏览器 chrome。
2. **色彩只能来自下方 palette。** 不新增紫、粉、青、霓虹；不用渐变文字；不用发光边框。
3. **玻璃层最多 3 层，且不能玻璃叠玻璃再模糊。** 主窗口一个玻璃根表面；卡片是内容面，不是第二层毛玻璃。
4. **文字必须可读。** 正文 ≥4.5:1，大字号 ≥3:1；不接受“为了通透把正文调成 40% 透明度”。
5. **控件尺寸 ≥24px 命中区；焦点环 3px、offset 2px，必须可见。**
6. **不画“未来感 HUD”。** macOS 27 Liquid Glass 的关键词是克制、材质、层级、边缘高光，不是科幻。

## 1. Master Prompt（复制整段）

```text
You are a senior macOS product designer. Design a native-feeling desktop application UI for "LiquidDesk", a modular workbench for technical leads. The app has four modules: Sessions (AI conversations), Insights (metrics), Tasks, and Knowledge.

Platform and canvas:
- A single macOS application window, 1440 x 900 logical pixels, landscape.
- Frameless-looking window with a 38 px hidden-inset title bar, traffic lights on the left (12 px circles, 8 px gap, 20 px left inset, 14 px top inset). Do not draw the macOS menu bar or Dock.
- Desktop app, not a website, not mobile. No browser chrome, no URL bar.

Visual language:
- macOS 27 Liquid Glass: translucent material, background blur, subtle specular edge highlight, soft inner stroke, restrained depth. Calm and precise, like a professional tool.
- No neon, no purple/pink gradients, no glow, no glassmorphism clichés, no floating 3D blobs, no oversized rounded cards.
- At most three translucent layers in one window. The window is the only glass root; content cards are mostly opaque/quiet surfaces.

Exact palette (light / dark). Use only these colors; do not invent or approximate:
- glass scrim: #FFFFFF 30% / #000000 38%
- glass fill: #FFFFFF 58% / #0B0B0F 62%
- glass raised: #FFFFFF 68% / #141418 70%
- glass overlay: #FFFFFF 76% / #1B1B20 78%
- stroke: #000000 10% / #FFFFFF 14%
- specular edge: #FFFFFF 60% / #FFFFFF 22%
- text primary: #1D1D1F 94% / #F5F5F7 96%
- text secondary: #2C2C2E 86% / #E5E5EA 84%
- text tertiary: #3A3A3C 72% / #E5E5EA 62%
- text disabled: #3A3A3C 40% / #E5E5EA 36%
- text link: #073C8E / #A8C7FA
- accent / primary action: #0066CC / #A8C7FA (dark uses #001B3D text on accent)
- accent hover: #0059B3 / #C2D8FF; accent pressed: #004C99 / #8FB6F5
- focus ring: #073C8E / #A8C7FA
- success: #0A4A25 / #6FD69A; warning: #5C3800 / #F2C14E; danger: #7F1A12 / #FF9E96; info: #073C8E / #A8C7FA
- selection fill: #0066CC 24% / #A8C7FA 28%; selection text: #1D1D1F 94% / #F5F5F7 96%
- tint ambient: #DCE9FF 14% / #4C6FFF 10%
- opaque fallback surface: #F2F2F7 / #1C1C1E; clear: #000000 0% / #000000 0%

Type and spacing:
- SF Pro / PingFang SC. Sizes only: 11, 12, 13, 15, 17, 20, 22, 28, 34 px.
- Spacing scale: 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Corner radii: controls 8, fields 10, cards 14, window 16, panels 18, modals 20.
- Shadows: window 0 18 48 -8 (18% black), panel 0 8 24 -4 (10%), popover 0 16 40 -6 (22%). Keep them subtle.
- Blur: chrome 24 px, panel 28 px, popover 36 px, overlay 40 px; saturation 160%, brightness 103%.

Layout:
- 240 px sidebar on the left; 44 px toolbar above the content; 16 px content padding.
- Clear hierarchy: window chrome > sidebar > toolbar > content > overlay. No card inside a card inside a card.
- Use realistic Chinese UI copy, no lorem ipsum, no placeholder avatars with random photos.

Deliverable: one high-fidelity screen, 1440 x 900, at 2x export. Keep all text legible. Do not include any code, HTML, or CSS in the image.
```

## 2. 屏幕 Prompt

### 2.1 `command-center`（主窗口，light/dark/l0）

```text
Screen: command-center, main window, 1440 x 900.

Title bar: 38 px, hidden inset, three traffic lights at left. Window title "LiquidDesk" in 13 px semibold, centered or leading after traffic lights. No toolbar buttons in the title bar area.

Sidebar (240 px, glass fill): product mark "LiquidDesk" at top; navigation items with 16 px icons and 13 px labels: 工作台, 会话, 指标, 任务, 知识. Selected item uses the selection tint and a 8 px radius, not a solid blue block. Bottom: account row and 设置.

Toolbar (44 px, raised glass): a search field with placeholder "搜索会话、指标或命令…" and a ⌘K hint; right side: 新建, 布局, 通知 icon with a small badge.

Content: a 12-column grid of modules, 24 px gutters:
- Row 1: four compact metric cards (活跃会话 12, P95 延迟 240 ms, 本周 Token 2.4M, 待处理 3). Cards are quiet surfaces with 14 px radius, small label 11 px secondary, value 28 px primary, trend 11 px.
- Row 2 left (8 columns): a panel titled "正在运行" listing 3 rows with status pills: aurora-sync 正常, ingest-v2 警告, design-review 失败. Each row 36 px high, with a subtle separator.
- Row 2 right (4 columns): a narrow panel "最近会话" with 3 conversation rows and timestamps.
- Row 3: a thin activity strip or a compact chart, optional; keep it calm.

Use the light palette on a soft blue-gray desktop wallpaper (visible only through the glass, not as a decorative background inside the window).
```

Dark 版本追加：

```text
Same screen and layout, dark appearance. Use the dark palette. The desktop wallpaper behind the window is deep navy. Keep text contrast; do not make the whole UI black — glass surfaces are #0B0B0F at 62% with a 14% white stroke and a subtle top specular.
```

L0 版本追加：

```text
Same screen, accessibility fallback. Set the window and all panels to the opaque surface (#F2F2F7 light / #1C1C1E dark), remove blur and transparency entirely, keep the same layout, spacing, typography, and focus ring. Increase stroke contrast slightly. This must look intentional, not broken.
```

### 2.2 `session-panel`（可拆出面板，light/dark）

```text
Screen: session-panel, a detached utility window, 420 x 560.

Chrome: 38 px hidden-inset title bar with traffic lights; title "会话 · aurora-sync" at 13 px. A small "..." menu at trailing edge.

Content:
- Context strip: 2-3 chips (模型 sonnet, 上下文 42%, 分支 main), 11 px secondary.
- Message thread: alternating user/assistant messages. Assistant messages use quiet raised surfaces; user messages use a subtle accent-tinted surface. No bubbles with large tails; keep it macOS-like.
- A tool-call row with an icon, "读取 contracts/tokens.json", and a 正常 status pill.
- Composer at bottom: 44 px, rounded 10 px, placeholder "输入消息，Enter 发送…", a send button using accent. Show a focus ring on the composer.
- Empty state is not shown on this screen; this is an active conversation.

Style: one glass root, no nested blur. Keep the thread readable over a blurred wallpaper.
```

### 2.3 `insights-canvas`（指标画布，light/dark）

```text
Screen: insights-canvas, main content area 1440 x 900 (same window shell as command-center).

Layout:
- Toolbar with a title "指标" and a time range control (近 24 小时) plus 导出.
- Top row: 3 KPI cards (请求量 128.4k, 错误率 0.42%, P95 延迟 240 ms).
- Main chart panel: a line chart of latency over 24 hours, two series (p50, p95), thin 1.5 px lines using the chart token slots (link / success / warning / danger); no arbitrary colors, no area gradient fills. Grid lines very subtle.
- Right panel: a bar chart of sessions by module, 4 bars max; values labeled.
- Bottom: a compact table (会话, 模块, 状态, 耗时) with 5 rows, status pills, 36 px row height.

Data must look plausible and consistent; no random rainbow colors. Status colors only from the palette.
```

### 2.4 `overlays`（命令面板 + 对话框 + toast，light/dark）

```text
Screen: overlays, 1440 x 900, showing the command-center dimmed behind.

1) Command palette: centered, 640 px wide, max 480 px high, overlay glass, 20 px radius, soft popover shadow. Search field at top (44 px), placeholder "输入命令或搜索…". List 6 commands with icon, label, shortcut: 新建会话 ⌘N, 切换主题, 打开设置 ⌘,, 导出诊断, 切换侧栏 ⌘⌥S, 重载窗口. First row selected with selection tint. Footer hint: ↑↓ 选择 · ↵ 执行 · esc 关闭.
2) Dialog: 480 px wide, centered, overlay glass, title "删除该会话？", body "此操作不可撤销。会话记录与关联的上下文将被永久删除。", two buttons: 取消 (secondary) and 删除 (destructive). Focus ring visible on the destructive button.
3) Toast: top-center or bottom-center, one line: "已复制链接", info tone, 12 px icon, 13 px text, subtle popover shadow. Do not cover traffic lights.

Show clear z-order and dimming; the background content should be visibly de-emphasized, not blacked out.
```

## 3. 状态扩展 Prompt

```text
Using the existing command-center design, produce a component state sheet for the button component at 2x:
- primary, secondary, ghost, destructive
- default, hover, active, focus-visible, disabled, loading
Keep the same 32 px height, 13 px medium label, 8 px radius. Focus-visible uses a 3 px #073C8E ring with 2 px offset. Disabled must remain readable; do not use opacity below 40%. Arrange as a clean grid with labels beneath each state.
```

```text
Using the existing design, produce a component state sheet for dataCard: default, loading (skeleton, no shimmer), empty (icon + 1 line + optional action), error (inline message + retry). Keep 14 px radius and 16 px padding. No large illustrations.
```

```text
Using the existing design, produce a component sheet for statusPill: success, warning, danger, info, neutral. 24 px height, 999 px radius, 12 px text, 8 px horizontal padding. Use only the status colors from the palette; neutral uses secondary text color on raised glass.
```

（其余组件按 `handoff.json` 的 shots 逐个生成；每次只改一个组件，避免模型一次性重画全局。）

## 4. 负向 Prompt（每次追加）

```text
Avoid: purple or pink gradients, neon glow, glassmorphism blobs, 3D floating objects, rainbow charts, oversized 28 px+ corner radii, card-inside-card-inside-card, heavy drop shadows, blurred text, decorative background illustrations inside the window, emoji icons, fake macOS menu bar, browser chrome, mobile status bar, login/signup screens, lorem ipsum, random avatar photos, more than 3 translucent layers, solid blue selected rows, gradients on text.
```

## 5. QA / 修复 Prompt

```text
Audit the current design against this checklist and return a numbered list of deviations only (no praise):
1. Any color not in the exact palette?
2. Any text below 4.5:1 contrast against its actual surface?
3. More than 3 translucent layers, or blur nested inside a card?
4. Corner radii outside 8/10/14/16/18/20/999?
5. Font sizes outside 11/12/13/15/17/20/22/28/34?
6. Any control smaller than 24 px hit area?
7. Is the focus ring visible on the focused element?
8. Traffic lights positioned correctly (20 px left, 14 px top, 12 px, 8 px gap)?
9. Any invented icon style or emoji?
10. In L0, is the layout identical with opaque surfaces?

Then fix only the listed deviations, keep everything else unchanged.
```

## 6. 交付前自检（stitch 操作者）

- [ ] 4 个屏幕 × 状态齐全，PNG 为 2x 尺寸（脚本会读 IHDR 校验）
- [ ] 14 个组件的 shots 与 `handoff.json` 一致
- [ ] 颜色 token 表全量回填，未改值
- [ ] 5 份标注文件写清 token、层级、焦点、降级
- [ ] `node --no-warnings scripts/check-stitch-handoff.mjs` 输出 `STITCH HANDOFF PASS`
- [ ] 人工评审通过（见 [`acceptance.md`](acceptance.md)），设计/代码双方签字
