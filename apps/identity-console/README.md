# Identity Console（参考实现）

> 这是接真实 PostgreSQL API 的**参考控制台**，不是 stitch 生成的图，也不是最终 Electron 窗口。
> 用途：在 stitch 图回来前，先把 8 个页面的字段、层级、权限态和真实数据跑通，并留下可核对的截图。

## 页面

| 页面 | 内容 |
| --- | --- |
| 登录 / 首次改密 | 空白登录；`mustChangePassword` 时强制设置新密码；Bearer token 存 localStorage |
| 概览 | 用户/部门/岗位/角色/活跃会话；最近审计；角色分布；权限风险 |
| 用户 | 搜索、部门/岗位/角色、状态；右侧详情（角色 + scope、权限摘要） |
| 角色 | 角色列表；26 权限矩阵；系统角色只读；`company:create` 与 owner 的差异可见 |
| 组织 | 部门树（path/depth）、人数、岗位数；组织规则 |
| 岗位 | 岗位/部门/级别/在岗人数/状态 |
| 审计 | 时间/操作人/动作/资源/IP；点击看 detail JSON |
| AI | mock provider 会话、消息、工具目录、usage；不调用外部模型 |
| 暗色 | `?theme=dark`，同一套 tokens |

## 运行

```bash
# 默认库 liquid_desk_identity；先 seed（见 services/identity/README.md）
node services/identity/src/cli.mjs serve --port 4310 --db liquid_desk_identity
# 打开 http://127.0.0.1:4310/console/
# demo: demo / owner@demo.test / DemoPass!123
```

静态控制台与 API **同源**由 `services/identity/src/http.mjs` 提供：

- `/console/` → `apps/identity-console/index.html`
- `/console/tokens.css` → `apps/desktop/src/layers/contracts/generated/tokens.css`
- 其他 `/console/*` → 静态文件，路径限制在目录内
- `/api/*` 仍走原身份内核

## 截图

```bash
node scripts/render-identity-screenshots.mjs
```

- 启动测试库 `liquid_desk_identity_test`，reset + seed demo（8 部门/8 岗位/9 成员/自定义角色）。
- Chromium headless + Playwright core，1440×900 @2x。
- 产物：`/storage/artifacts/pro/identity-console-20261210/screens/`，28 张（基础 10 张 + 邀请用户/用户创建后/自定义角色/权限保存后/部门弹窗/部门创建后/岗位弹窗/岗位创建后）。
- 脚本断言：`scrollWidth === innerWidth`、无 console/page error、字体栈命中；当前结果 1440/1440、0 错误。

## 设计约束

- 视觉值来自 `contracts/tokens.json` 生成的 `tokens.css`；没有另起色板/圆角/字号。
- 页面用 38px titlebar + 240px sidebar + 44px toolbar + 24px gutters。
- 表格 36px 行高；状态 pill；权限矩阵用 `aria-pressed` 切换态。
- 中文使用系统回退（WenQuanYi Zen Hei 等），截图脚本不注入外部字体。

## 当前边界

- 已实现写路径：邀请/编辑用户、分配角色、停用用户、新建/编辑/移动/删除部门、新建/编辑/删除岗位、保存/编辑/删除自定义角色。
- 未实现：移除用户角色、角色 scope 变更、部门负责人字段、分页/完整筛选、Electron 打包。
- 自定义角色矩阵可保存；系统角色只读。
- 不是 Electron 打包；没有窗口 FSM/多窗口；不替代 `docs/stitch/` 的正式图。
- stitch 图仍未生成；在 stitch 回来后，以 `docs/stitch/identity-prompts.md` 的交付路径替换视觉，不改 API 契约。
