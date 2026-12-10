# Identity & Access 系统设计

> 目标：给 LiquidDesk 提供**公司 / 用户 / 角色 / 部门 / 岗位**的完整内核与权限控制，页面交给 stitch 出图，后端由 `services/identity` 提供。
> 本设计是页面与 API 的共同契约；不把页面提示词当实现，也不把 CRUD 当权限系统。

## 1. 目标与非目标

**目标**
- 多租户：所有数据按 `company_id` 隔离；平台管理员可跨公司运维。
- 组织：公司 → 部门树 → 岗位；用户归属部门并可兼岗位。
- 权限：角色 → 权限 code；用户角色带 `company/department` scope；deny-by-default。
- 安全：scrypt 密码、会话 token hash、审计、最后一个 owner 保护、越权授予拦截。
- 页面：7 个 admin 页面（概览/公司/用户/角色/组织/岗位/审计）由 stitch 按提示词出图。

**非目标（v1 不做）**
- 第三方 SSO/OIDC、MFA、SCIM、邮件邀请、密码找回。
- 字段级敏感数据脱敏、审批流、多级数据权限（ABAC 条件表达式）。
- 第三方插件/动态角色模板市场。
- 生产级 TLS/限流/CORS/密钥托管（在部署层补）。

## 2. 领域模型（ERD 文字版）

```text
companies 1─* departments（parent_id 自引用，path/depth 物化）
companies 1─* positions（department_id）
companies 1─* users（department_id, platform_admin）
companies 1─* roles 1─* role_permissions *─1 permissions
users *─* roles：user_roles（scope_type=company|department, scope_department_id）
users *─* positions：user_positions（is_primary）
users 1─* sessions
companies 1─* audit_logs
```

| 实体 | 关键约束 |
| --- | --- |
| Company | `slug` 全局唯一；`status=active/suspended` |
| Department | `(company_id,code)` 唯一；`path` 以 `/` 开头、`/` 结尾；移动重写子树 |
| Position | `(company_id,code)` 唯一；必须属于一个部门 |
| User | `(company_id,email)` 唯一；`platform_admin` 只给平台运维；删除=停用 |
| Role | `(company_id,code)` 唯一；系统角色不可编辑/删除 |
| UserRole | 同一 user/role/scope 唯一；department scope 必须有 dept |
| Session | token 只存 sha256；过期/撤销即失效 |
| Audit | 不可变追加；detail 不写密码/token |

## 3. 权限模型

### 3.1 权限目录（26）

`company:read/update/create`、`user:read/create/update/disable/delete/assign_role`、`role:read/create/update/delete/assign_permission`、`department:read/create/update/delete/move`、`position:read/create/update/delete`、`audit:read`、`permission:read`、`session:revoke`。

`company:create` 是平台级，owner 也不默认拥有；平台管理员绕过权限检查。

### 3.2 scope 语义

| scope | 判定 |
| --- | --- |
| company | 公司内所有资源 |
| department | 目标资源部门 path 以 scope 部门 path 开头（含子树） |
| 无匹配 | 拒绝 |

- 角色/权限/公司设置：必须 company scope。
- 用户列表/审计：按允许部门集合过滤；company scope 不限制。
- 部门树：department scope 只返回子树；company scope 返回整棵树。
- 授予角色：不能授予超出自身权限的角色；`owner` 只有 owner 可授予；最后一个 owner 不能移除/停用。

### 3.3 默认角色

| 角色 | 权限摘要 | 系统 |
| --- | --- | --- |
| owner | 公司内全部 | ✅ |
| company_admin | 同 owner，不含平台建公司 | ✅ |
| hr_admin | 用户/部门/岗位/角色查看/审计 | ✅ |
| auditor | 只读公司/用户/组织/审计 | ✅ |
| member | 基础只读目录 | ✅ |

## 4. API 契约

完整列表见 [`services/identity/README.md`](../../services/identity/README.md)。

- 认证：`POST /api/auth/login` → `{token,expiresAt,user}`；Bearer；`logout` 撤销。
- 公司：`GET/POST /api/companies`（平台）、`GET/PATCH /api/company`。
- 用户：列表/详情/创建/更新/停用；角色分配（company/department scope）；岗位分配。
- 角色：列表/创建/更新/删除/权限矩阵。
- 部门：树查询/创建/更新/移动/删除（非空拒绝）。
- 岗位：列表/创建/更新/删除（被用户使用拒绝）。
- 目录：`GET /api/permissions`。
- 审计：`GET /api/audit?action=&page=&limit=`。

统一错误：

```json
{ "error": { "code": "ROLE_ESCALATION", "message": "不能授予超出自身权限的角色", "details": { "missing": ["audit:read"] } } }
```

## 5. 页面 → API 映射

| 页面 | 关键字段/动作 | API |
| --- | --- | --- |
| 身份概览 | 公司/用户/角色/部门/岗位计数、最近审计 | `/api/company`、`/api/users`、`/api/roles`、`/api/departments`、`/api/positions`、`/api/audit` |
| 公司管理（平台） | 公司列表、创建、停用 | `/api/companies`、`/api/company` |
| 用户 | 列表/筛选/创建/停用；详情含部门/岗位/角色 scope | `/api/users`、`/api/users/:id`、`.../disable`、`.../roles`、`.../positions` |
| 角色 | 角色列表、权限矩阵、自定义角色 | `/api/roles`、`/api/roles/:id/permissions` |
| 组织 | 部门树、创建/移动/删除、负责人/人数 | `/api/departments`、`.../move`、`/api/users?departmentId=` |
| 岗位 | 岗位列表、级别、所属部门、在岗人数 | `/api/positions`、`/api/users` |
| 审计 | 动作/actor/时间过滤、详情 | `/api/audit` |
| 权限目录 | 只读权限分组 | `/api/permissions` |

**权限态 UI：** 无权限的动作不渲染或 disabled，并给出原因；不允许“按钮能点但 API 403”作为常规体验。列表为空与无权限必须区分。

## 6. 审计与安全

- 所有写操作（公司/用户/角色/部门/岗位/角色分配/岗位分配/登录/登出）写 `audit_logs`。
- `detail_json` 只放 ID/字段名/范围，不放密码、token、用户原文。
- 密码 scrypt + 盐；session token 只存 hash；token 过期/撤销即失效。
- 平台管理员跨公司必须显式 `x-company-id`；普通用户传该头直接 403。
- 防止越权：scope 校验在领域层，不在 UI；最后 owner 保护；role escalation 拦截。
- v1 缺口：TLS、限流、CORS 白名单、MFA、邮件邀请、字段脱敏、审计保留期。

## 7. 模块框架接入

`feature.identity` 通过 manifest 接入：

- dependsOn `core.workbench`，requires `ld.workbench`，provides `ld.identity`。
- 路由：`overview/companies/users/roles/org/positions/audit`；nav slot；命令 `Cmd+Shift+U`；settings。
- permissions：`state:read/write`、`network`、`ui:slot`、`command:register`。
- 不直接 import 其他 feature；不创建 BrowserWindow；视觉值只来自 tokens。

## 8. 测试与验收

```bash
# 测试库必须是 _test 结尾（resetSchema 会 drop public schema）
node --test services/identity/test/identity.test.mjs   # 默认连接 liquid_desk_identity_test（socket/peer）
node services/identity/src/cli.mjs seed --db liquid_desk_identity
```

覆盖：登录/登出/密码错误；多租户隔离；RBAC allow/deny；部门 scope；角色越权；组织 CRUD/移动/冲突；系统角色不可删；审计；密码 hash；会话过期；最后 owner/部门环/非空删除/岗位占用。

**未执行：** macOS 真机、UI E2E、并发/压测、TLS/渗透测试；这些是 P1/P2 工作。会话列表/撤销与停用接口已纳入 13/13 测试。

## 9. 分阶段

| 阶段 | 交付 |
| --- | --- |
| IAM-1（本轮） | PostgreSQL 内核、API、13 测试、模块 manifest、页面提示词 |
| IAM-2 | 参考控制台已渲染并接真实 API，已打通邀请用户/建部门/建岗位/角色保存；完整编辑、Stitch 图替换、Electron 接入待做 |
| IAM-3 | 邮件邀请/找回密码/MFA、限流/TLS/CORS、审计导出与保留期 |

## 10. 关联

- 内核：[`services/identity/README.md`](../../services/identity/README.md)
- 页面提示词：[`docs/stitch/identity-prompts.md`](../stitch/identity-prompts.md)
- 模块框架：[`docs/module-framework.md`](../module-framework.md)
- 权限/窗口契约：[`contracts/`](../../contracts/README.md)
