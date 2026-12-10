# Identity & Access 内核

> 多租户身份/组织/权限内核：公司、部门、岗位、用户、角色、权限、会话、审计。
> **PostgreSQL 18 + pg 8.23.1**（无 ORM）+ `node:http` + `node:crypto`。它不是 UI；页面由 stitch 出图，API 由这里提供。

## 1. 快速开始

```bash
# 先建库（本机 peer 认证；测试库必须 _test 结尾）
sudo -u postgres createdb -O pro liquid_desk_identity
sudo -u postgres createdb -O pro liquid_desk_identity_test

# 初始化 demo 公司 + owner（默认库 liquid_desk_identity）
node services/identity/src/cli.mjs seed --company "Demo" --slug demo \
  --email owner@demo.test --password 'ChangeMe!123'

# 启动 HTTP 内核
node services/identity/src/cli.mjs serve --port 4310 --db liquid_desk_identity
# 控制台：http://127.0.0.1:4310/console/

# 健康检查
curl http://127.0.0.1:4310/api/health

# 测试
node --test services/identity/test/identity.test.mjs   # 默认连接 liquid_desk_identity_test（socket/peer）
```

Demo 密码仅本机验证；生产必须换密码/密钥，并加 TLS、限流、CORS 白名单、邮件邀请、MFA。非本机 peer 环境用 `DATABASE_URL=<postgres-connection-string>` 或 `PGHOST/PGUSER/PGDATABASE`。

## 2. 数据模型

```text
companies 1─* departments (parent_id 自引用树, path/depth 物化)
companies 1─* positions (department_id)
companies 1─* users (department_id, platform_admin)
companies 1─* roles 1─* role_permissions *─1 permissions
users *─* roles via user_roles (scope_type + scope_department_id)
users *─* positions via user_positions
users 1─* sessions
companies 1─* audit_logs
```

| 表 | 关键字段 |
| --- | --- |
| `companies` | id, name, slug, status |
| `departments` | id, company_id, parent_id, name, code, path, depth, status |
| `positions` | id, company_id, department_id, name, code, level, status |
| `users` | id, company_id, email, display_name, password_hash, status, platform_admin, department_id |
| `roles` | id, company_id, code, name, is_system |
| `permissions` | code, name, group_name |
| `role_permissions` | role_id, permission_code |
| `user_roles` | user_id, role_id, scope_type, scope_department_id |
| `user_positions` | user_id, position_id, is_primary |
| `sessions` | token_hash, user_id, company_id, expires_at, revoked_at |
| `audit_logs` | company_id, actor_user_id, action, resource_type/id, detail_json, ip |

**部门树**：`path` 形如 `/deptId/childId/`，`depth` 从 0 开始；移动部门会重写子树 path/depth，并拒绝移动到自己的子树。

## 3. 认证

- 登录：`POST /api/auth/login {email,password}`；单租户可省略 `companySlug` → `{token,expiresAt,user}`。
- Bearer token：`Authorization: Bearer <token>`；token 只存 SHA-256 hash，原始 token 不落库。
- 密码：scrypt（N=16384,r=8,p=1）+ 随机盐；不返回 hash。
- 强制改密：`must_change_password=true` 时仅允许 `me/logout/password`；改密撤销其他会话，写 `auth.password_change` 审计。
- 会话：默认 8h；`logout` 撤销；过期/停用/公司停用 → 401/403。
- 平台管理员可用 `x-company-id` 切换公司；普通用户禁止。

## 4. 权限模型

**权限 = code + scope。** 角色授予用户时选择 `scope_type`：

| scope | 含义 | 例子 |
| --- | --- | --- |
| `company` | 公司内全部资源 | owner/company_admin/hr_admin |
| `department` | 仅该部门及子树 | 部门 HR 只能管本部门 |

校验顺序：

1. 平台管理员直接通过（跨公司运维）。
2. 查 `user_roles → role_permissions` 得到 permission + scope。
3. 需要公司级动作（角色、权限、公司设置）→ 必须 company scope。
4. 部门资源 → company scope 或目标部门 path 以 scope 部门 path 开头。
5. 列表 → 按允许部门集合过滤；无 scope 返回空。
6. 授角色/建角色 → 不能超出自身权限；`owner` 只有 owner 可授予；最后一个 owner 不能移除/停用。

## 5. 默认角色

| role | 能力 |
| --- | --- |
| `owner` | 公司内全部（含用户/角色/组织/审计） |
| `company_admin` | 同 owner，但不含平台建公司 |
| `hr_admin` | 用户/部门/岗位/角色查看/审计 |
| `auditor` | 只读公司/用户/组织/审计 |
| `member` | 基础只读目录 |

系统角色不可编辑/删除；自定义角色可配权限，但受“不能授予超出自身权限”约束。

## 6. API

| Method | Path | 权限 |
| --- | --- | --- |
| POST | `/api/auth/login` | public |
| POST | `/api/auth/logout` | auth |
| GET | `/api/auth/me` | auth |
| GET/POST | `/api/companies` | platform admin |
| GET/PATCH | `/api/company` | company:read/update |
| GET/POST | `/api/users` | user:read/create |
| GET/PATCH/DELETE | `/api/users/:id` | user:read/update/delete |
| POST | `/api/users/:id/roles` | user:assign_role |
| DELETE | `/api/users/:id/roles/:assignmentId` | user:assign_role |
| POST | `/api/users/:id/positions` | user:update |
| GET | `/api/sessions` | session:revoke |
| DELETE | `/api/sessions/:id` | session:revoke |
| GET/POST | `/api/roles` | role:read/create |
| GET/PATCH/DELETE | `/api/roles/:id` | role:read/update/delete |
| PUT | `/api/roles/:id/permissions` | role:assign_permission |
| GET/POST | `/api/departments` | department:read/create |
| PATCH/DELETE | `/api/departments/:id` | department:update/delete |
| POST | `/api/departments/:id/move` | department:move |
| GET/POST | `/api/positions` | position:read/create |
| PATCH/DELETE | `/api/positions/:id` | position:update/delete |
| GET | `/api/permissions` | permission:read |
| GET | `/api/audit` | audit:read |
| GET/POST | `/api/ai/sessions` | ai:read / ai:use |
| GET | `/api/ai/models` | ai:read |
| POST | `/api/ai/sessions/:id/messages` | ai:use |
| GET | `/api/ai/usage` | ai:read |

错误统一 `{error:{code,message,details?}}`；常见 code：`AUTH_INVALID`、`FORBIDDEN`、`VALIDATION`、`CONFLICT`、`ROLE_ESCALATION`、`LAST_OWNER`、`DEPARTMENT_CYCLE`、`DEPARTMENT_NOT_EMPTY`、`POSITION_ASSIGNED`。

## 7. 安全边界（v1 未做）

- 无 TLS/反代、无限流、无 CORS 白名单、无 CSRF（Bearer 场景下仍建议加）。
- 无邮件邀请/找回密码/MFA/SSO/OIDC。
- 无软删除/回收站；用户删除是停用，部门/岗位删除要求空。
- 无字段级脱敏（手机号/身份证等）；当前只存 email。
- 无审计导出/保留期策略；生产需定义。
- 无数据库迁移版本表；当前 `CREATE IF NOT EXISTS`，生产需迁移框架。

## 8. 文件

```text
services/identity/src/
├── db.mjs          schema/权限目录/系统角色/种子
├── security.mjs    scrypt/session token
├── core.mjs        领域服务与权限校验
├── http.mjs        node:http 路由/认证/错误映射
└── cli.mjs         seed/serve
services/identity/test/identity.test.mjs
```

## 9. 与页面的关系

页面由 [`docs/stitch/identity-prompts.md`](../../docs/stitch/identity-prompts.md) 交给 stitch 生成；页面字段/动作/权限态与 API 对齐。**本服务不出图，也不把 API 当 UI 设计稿。**
