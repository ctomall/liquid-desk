# Identity & Access — stitch 页面提示词

> 流程：本文件给 stitch 出图；图回来后按 [`docs/identity/system-design.md`](../identity/system-design.md) 的字段/权限映射实现。
> **stitch 只出图，不写代码；本文不声称图已生成。** Stitch 图仍为 **PENDING**；现有参考实现见 [`apps/identity-console/README.md`](../../apps/identity-console/README.md)，截图在 `/storage/artifacts/pro/identity-console-20261210/screens/`。
> 视觉源：`contracts/tokens.json`（v0.2.0，contractVersion 2）；组件：`contracts/ui-contract.ts`。

## 0. 共同约束（每个 prompt 都带）

- 1440×900 桌面应用窗口（当前产品形态）；hiddenInset 标题栏、38px、红黄绿 leading。
- 如果用浏览器版：去掉 traffic lights 与 drag region，换成 44px 页面 header；内容/间距/颜色不变。
- 只用既有组件：windowFrame / sidebar / toolbar / dataCard / table / statusPill / button / textField / dialog / toast / emptyState / commandPalette / chart。
- 选择器（部门/角色/岗位）用 **命令面板式 picker**（点击字段弹出 commandPalette），不要自造下拉菜单。
- 权限矩阵的开关用 **button 的 aria-pressed 切换态**（allow=primary，deny=ghost），不自造 checkbox 颜色。
- 权限态：无权限的写操作 **隐藏或 disabled 并给原因**；不能渲染“能点但会 403”的按钮。
- 列表必须画：loading 骨架、空态、错误态（三种都要，至少给 users/roles/audit 各一张）。
- 文案用真实中文，不要 lorem ipsum；数据要自洽（部门/岗位/角色数量对得上）。
- 颜色/圆角/间距/字号/动效只来自 tokens；不新增紫/粉渐变、发光、玻璃叠玻璃、假 traffic lights。
- 表格行高 36px；按钮高度 32px；命中区 ≥24px；焦点环 3px + 2px offset。

## 1. Master Prompt

```text
You are a senior macOS product designer. Design the "Identity & Access" admin console for LiquidDesk, a modular desktop workbench.

Canvas: 1440 x 900 desktop application window. 38 px hidden-inset title bar, traffic lights on the left (12 px circles, 8 px gap, 20 px left, 14 px top). 240 px sidebar, 44 px toolbar, 24 px content gutters. If a browser version is requested, replace title bar with a 44 px page header and omit traffic lights; content and tokens stay the same.

Visual language: macOS 27 Liquid Glass, calm and precise. Use only the design system tokens: glass fill/raised/overlay, text primary/secondary, accent #0066CC (dark #A8C7FA), focus #073C8E (dark #A8C7FA), status success #0A4A25 / #6FD69A, warning #5C3800 / #F2C14E, danger #7F1A12 / #FF9E96, info #073C8E / #A8C7FA. No new colors, no neon, no purple gradients.

Typography: SF Pro / PingFang SC; sizes 11/12/13/15/17/20/22/28/34. Radius: control 8, field 10, card 14, window 16, panel 18, modal 20. Shadows: window/panel/popover/control only. One glass root per window; no nested blur.

Data realism: a B2B company with 42 users, 8 departments, 12 positions, 5 roles (owner, company_admin, hr_admin, auditor, member), 29 permissions. Use Chinese UI copy.

Permission-aware UI: hide or disable actions the current role cannot perform, and show a short reason on hover/focus. Do not draw buttons that would 403.
```

## 2. 页面 prompt

### 2.1 `identity-overview`

```text
Screen: Identity overview, 1440 x 900.

Sidebar: 工作台, 会话, 指标, 任务, 知识, 身份与权限 (selected). Selected item uses selection tint, 8 px radius.

Toolbar: title "身份与权限"; search field placeholder "搜索用户、角色或部门…"; right: "邀请用户" primary button (visible only with user:create); notification icon.

Content:
- Row 1: five metric cards: 用户 42, 部门 8, 岗位 12, 角色 5, 活跃会话 18. Each 14 px radius, 16 px padding, value 28 px, label 11 px secondary.
- Row 2 left (8 cols): "最近审计" table with 6 rows: 时间, 操作人, 动作, 资源, IP; status pill for success/failure. 36 px rows.
- Row 2 right (4 cols): "权限风险" panel with 3 rows: 2 个 owner、1 个部门无负责人、3 个停用用户; each has a status pill (warning/info).
- Row 3: a compact "角色分布" horizontal bar list (owner 1, company_admin 2, hr_admin 1, auditor 2, member 36); no rainbow colors, use accent/secondary.

Empty/loading/error states for the audit table. No decorative background illustrations.
```

### 2.2 `identity-users`

```text
Screen: User management, 1440 x 900.

Toolbar: "用户" title; search; filters: 部门, 状态 (active/disabled), 角色; right: "邀请用户" primary button.

Content:
- Table (12 cols): 用户 (initials 24 px circle + name + email, 13 px), 部门, 岗位, 角色 (max 2 chips + "+N"), 状态 pill, 最近登录, 操作.
- 8 realistic rows; one disabled user with muted row; one department-scoped HR user.
- Right detail drawer 420 px (open on row selection): avatar initials, name, email, status; sections 组织 (部门/岗位), 角色 (role chip + scope "公司"/"部门：研发"), 权限摘要 (4-6 codes), actions: 编辑, 分配角色, 停用 (danger ghost). No password field.
- Actions hidden/disabled based on permission: 邀请 user:create; 编辑 user:update; 停用 user:disable; 分配角色 user:assign_role.

States: loading skeleton rows, empty "还没有用户" with invite action (if allowed), error inline + retry, no-results state. 36 px rows, no card-in-card.
```

### 2.3 `identity-roles`

```text
Screen: Role & permission matrix, 1440 x 900.

Left column 280 px: role list: owner, company_admin, hr_admin, auditor, member, plus custom "dept_hr". System roles show a lock icon and "系统角色"; custom show edit.
Right: selected role header (name, code, description, scope chip), permission matrix grouped by 公司/用户/角色/部门/岗位/审计. Each row: permission name + code 11 px secondary + toggle cell. Toggle cell is a compact button with aria-pressed: allow=primary tinted, deny=ghost. 26 rows total; 6 visible groups with counts.
Bottom bar: 取消 / 保存权限 (disabled if system role); "不能授予超出自身权限" inline warning when applicable.
For department-scoped role: scope selector shows 公司 / 部门; department picker opens a command palette.
States: read-only system role, dirty state, save error, empty custom roles. No rainbow matrix.
```

### 2.4 `identity-org`

```text
Screen: Organization / department tree, 1440 x 900.

Left panel 360 px: department tree with expand/collapse, department name, member count, leader avatar initials. Root "LiquidDesk" with children 研发/产品/设计/市场/销售/人力/财务/运营. One nested child under 研发: 平台组.
Right detail: department name, code, parent, leader, headcount, positions list (3 rows), member preview (5 rows), actions 编辑/移动/删除 (danger; disabled if not empty). Move dialog: parent picker via command palette, warning "不能移动到自己的子树".
Toolbar: "组织" title, search departments, "新建部门" primary.
States: empty department, loading skeleton, delete-blocked error.
```

### 2.5 `identity-positions`

```text
Screen: Positions, 1440 x 900.

Toolbar: "岗位" title, search, department filter, "新建岗位".
Table: 岗位, 部门, 级别 (P5/P6/P7), 在岗人数, 状态, 操作. 7 rows: 后端工程师/前端工程师/产品经理/设计师/销售经理/HRBP/财务.
Right detail drawer: name, code, department, level, assigned users (3), actions 编辑/删除 (delete disabled if assigned).
States: empty, loading, delete-blocked.
```

### 2.6 `identity-companies`

```text
Screen: Companies (platform admin only), 1440 x 900.

A subtle banner: "平台管理员视图 · 可切换公司" with a company picker.
Table: 公司, slug, 状态, 用户数, 角色数, 创建时间, 操作. 3 realistic companies.
Toolbar: "公司" title, search, "新建公司" primary.
Create dialog 480 px: 公司名, slug, owner email, owner password (masked), 状态; warning "owner 将获得公司全部权限". Actions 取消/创建.
States: empty, loading, conflict error (slug 已存在), permission-denied placeholder for non-platform users.
```

### 2.7 `identity-audit`

```text
Screen: Audit log, 1440 x 900.

Toolbar: "审计日志" title; filters 动作 (login/user.create/role.set_permissions/department.move), 操作人, 时间范围, 结果; export button (disabled if no audit:read).
Table: 时间, 操作人 (name + email 11 px), 动作, 资源, IP, 结果 pill. 10 rows; one denied event (403 FORBIDDEN).
Row click opens dialog 640 px with resource id, actor, IP/UA, detail JSON in 12 px mono; no password/token/用户原文.
States: empty range, loading, error. No fake "system logs" outside audit.
```

## 3. 负向 prompt（每次追加）

```text
Avoid: purple/pink gradients, neon glow, glassmorphism blobs, 3D objects, rainbow permission matrix, oversized radii, card-inside-card-inside-card, heavy shadows, blurred text, fake macOS menu bar, browser chrome, mobile status bar, emoji icons, random avatars/photos, lorem ipsum, more than 3 translucent layers, solid blue selected rows, checkbox grids with invented colors, buttons that look enabled but are forbidden.
```

## 4. 交付与验收

| 交付 | 路径 | 验收 |
| --- | --- | --- |
| 8 屏 × light/dark（至少 users/roles/audit 三态） | `stitch/identity/<screen>/<state>@2x.png` | 尺寸 2880×1800；token map 零漂移 |
| 组件状态 | `stitch/identity/components/...` | 与 `handoffShots` 对齐 |
| 标注 | `stitch/identity/annotations/<screen>.md` | token/权限态/字段/空错载三态写清 |
| token 表 | `stitch/identity/tokens/token-map.json` | 25 色全量，零漂移 |

验收沿用 [`acceptance.md`](acceptance.md) 的 G1/G2/G3；G1/G2 脚本需先把 identity 屏加进 `handoff.json`（当前尚未加，避免把未交付图当已验收）。**图未回之前，页面状态是 PENDING，不是完成。**
