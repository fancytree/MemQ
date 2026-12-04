# MCP OAuth：Edge Function 授权检查清单

更新：2026-11-16。此表记录 worktree 候选代码与隔离项目测试，**不代表正式项目已部署相同代码**。正式 Supabase OAuth 目前应保持关闭；在逐项核实之前，不能将下面的测试结果当成完整授权边界。

| 入口 | 候选代码检查 | 隔离项目真实 OAuth 测试 |
| --- | --- | --- |
| `delete-account` | 验证用户后拒绝 OAuth session | 已测拒绝 OAuth，直接登录可删除临时账号 |
| `chat-history` | 验证用户后拒绝 OAuth session | 已测拒绝 OAuth，直接登录可读示例聊天 |
| `update-term-progress` | 验证用户后拒绝 OAuth session | 已测拒绝 OAuth，直接登录可写示例进度 |
| `chat-extractor`、`generate-terms`、`generate-vocab-terms`、`process-file` | `isDirectAppRequest` 验证用户并拒绝 OAuth session | 已测拒绝 OAuth；直接登录到达空输入校验，未运行生成或文件处理 |
| `generate-questions`、`generate-vocab-questions` | `checkQuestionAccess` 验证用户、拒绝 OAuth session，按用户读取卡片 | 尚未托管实测；请求先检查 OpenAI 密钥，缺少密钥会在检查身份前返回错误 |
| `grade-answer` | `verifyDirectUser` 验证用户并拒绝 OAuth session | 尚未托管实测；请求先检查 OpenAI 密钥 |
| `chat-thread-messages`、`chat-delete-thread`、`chat-assistant` | 验证用户后拒绝 OAuth session | 尚未托管实测 |
| `mcp` | 独立 MCP 入口，按自身配置和身份验证规则处理 | 需要结合最终 broker 部署方案单独验证 |
| `generate-terms-from-topic` | 仓库内是示例函数；未发现实际业务授权逻辑 | 尚未确认正式部署及其用途 |
| `verify-purchase` | 正式项目函数清单中有此项，仓库中未找到源码 | 未审查，不能推断是否拒绝 OAuth |

上线前需逐项对照正式函数清单、实际部署版本和调用方式；对候选函数以真实 OAuth 与直接登录分别测试，覆盖成功路径和拒绝路径。对缺失源码的函数先取得可审查实现，再验证其权限；不得仅依据 `verify_jwt` 推断它拒绝 OAuth。上述表格只涉及 Edge Functions，仍须检查数据库、Storage、Auth 等独立入口。

测试操作及清理记录见 [隔离测试计划](staging-plan.zh-CN.md)。所有生产迁移、正式函数和 broker 部署仍需遵守用户当前限制。
