# AI 内核框架（v0.1）

> 目标：在 identity 内核里提供 provider 无关的 AI 控制面，先跑通结构、权限、审计和使用计量；**当前只有 mock adapter，不发起任何外部模型请求**。

## 分层

```text
Provider Registry   ai_providers / ai_models
        │
Tool Registry       AI_TOOLS（只读、按权限过滤，P1 执行器）
        │
Session / Message   ai_sessions → ai_messages
        │
Run / Usage         ai_runs → ai_usage
        │
HTTP / UI           /api/ai/* → apps/identity-console AI 页
```

| 层 | 当前实现 | 未来 |
| --- | --- | --- |
| provider | `mock`（`ai-provider-mock`） | OpenAI/Anthropic/本地 vLLM adapter |
| model | `mock-echo` | 模型目录/路由/上下文窗口 |
| tool | 3 个只读目录工具定义 | 需要审批的执行器、sandbox |
| session | 按 company/user 隔离 | 共享会话/分支 |
| message | user/assistant，token 估算 | 流式、附件、工具调用 |
| run/usage | 每次 mock 调用写 run/usage | 成本、预算、租户额度 |

## 权限

- `ai:read`：查看模型/会话/usage/tools。
- `ai:use`：创建会话、发送消息。
- `ai:manage`：跨用户会话管理（当前仅用于读）。
- owner/company_admin 通过系统角色获得；member 默认没有。
- 强制改密闸门同样作用于 `/api/ai/*`。

## API

| Method | Path | 权限 |
| --- | --- | --- |
| GET | `/api/ai/models` | ai:read |
| GET | `/api/ai/tools` | ai:read |
| GET/POST | `/api/ai/sessions` | ai:read / ai:use |
| GET | `/api/ai/sessions/:id` | ai:read（本人或 ai:manage） |
| POST | `/api/ai/sessions/:id/messages` | ai:use |
| GET | `/api/ai/usage` | ai:read（本人） |

## 数据

`ai_providers`、`ai_models`、`ai_sessions`、`ai_messages`、`ai_runs`、`ai_usage`。
所有 session/message/run/usage 带 `company_id`；会话还带 `user_id`，默认只能看自己的。

## 安全边界

- 当前 mock adapter 不联网，不接收 API key；不把模型 token 写日志。
- 真实 provider 必须新增 adapter：密钥只从部署环境/Secret 读取，不能进 DB 明文或前端。
- 工具执行器必须先过 identity 权限与 `ai:manage` 审批；当前只返回 tool 目录，不执行。
- 不做自动工具调用、RAG、向量库、MCP；这些是后续 ADR。

## 验收

```bash
node --test services/identity/test/identity.test.mjs   # 15/15（含 AI mock）
npm run gate
```

截图：`/storage/artifacts/pro/identity-console-20261210/screens/ai.png`（mock 会话、usage、provider 标注）。
