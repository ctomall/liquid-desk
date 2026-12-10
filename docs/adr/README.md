# ADR（Architecture Decision Records）

> 当前历史决策在 [engineering-brief 附录 A](../brief/engineering-brief.md#附录-aadr-摘要)：
> ADR-001 容器（Electron 45.x）、ADR-002 状态（Zustand + 手写 FSM）、ADR-003 原生桥（Swift/XPC）、
> ADR-004 模块打包、ADR-005 插件范围、ADR-006 样式方案。
>
> 本目录是后续独立 ADR 的落点；历史 6 条暂未拆分，避免在评审后制造第二事实源。

## 规则

1. 一个决策一个文件：`NNNN-kebab-title.md`，四位序号，不复用。
2. 必填：Status（proposed/accepted/superseded/deprecated）、Date、Owner、Context、Decision、Consequences、Alternatives、Verification。
3. 决策变更不改旧文，新增 ADR 并在旧文标 `Superseded by ADR-NNNN`。
4. ADR 只记录“为什么”，实现细节放 brief/contracts；不要复制 token 值。
5. 与 review-record 的 C1–C7 冲突时，以未关闭条件为准，不得用 ADR 绕过安全门。

## 模板

```markdown
# ADR-NNNN: <title>

- Status: proposed
- Date: YYYY-MM-DD
- Owner: <role>
- Supersedes: <ADR or none>
- Superseded by: <none>

## Context
<问题、约束、证据>

## Decision
<决定>

## Consequences
<正面/负面/风险>

## Alternatives
<被否方案及原因>

## Verification
<命令/测试/评审条件>
```

## 待拆分

| ADR | 当前落点 | 拆分 owner | 截止 |
| --- | --- | --- | --- |
| ADR-001 容器 | brief 附录 A | 架构 | 2026-12-18 |
| ADR-002 状态 | brief 附录 A | 架构 | 2026-12-18 |
| ADR-003 原生桥 | brief 附录 A | 架构 + 安全 | 2026-12-18 |
| ADR-004 模块打包 | brief 附录 A | 架构 | 2026-12-18 |
| ADR-005 插件范围 | brief 附录 A | 架构 + 产品 | 2026-12-18 |
| ADR-006 样式 | brief 附录 A | 前端 + 设计 | 2026-12-18 |
