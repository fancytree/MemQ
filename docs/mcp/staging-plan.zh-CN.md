# MemQ MCP 测试环境计划

## 环境

1. 创建独立的 Supabase 测试项目（或确认账户支持后使用持久测试分支），只使用示例账号和数据。先检查现有迁移与线上结构的差异；不要直接运行 `reset_all_tables.sql`，也不要复制真实用户数据。
2. 为 MCP 创建独立的 Cloudflare Worker 和 KV 命名空间，并使用独立的 HTTPS 测试地址。测试与正式环境使用不同的项目、地址、凭据、OAuth 客户端及存储。
3. 为测试项目配置 Supabase OAuth 客户端及回调地址，并部署测试版授权页。授权服务先保持关闭；核对测试资源和回调后，再仅在测试环境启用。
4. 为测试版应用配置独立的 Supabase 地址和 MCP 地址；连接管理功能只在测试构建开启。

## 验证顺序

1. 在测试数据库应用经审查的结构变更，验证迁移历史、现有 RLS 和两个测试账号的数据隔离。
2. 使用测试账号完成网页登录、同意与拒绝授权、刷新和撤销；验证 MCP 令牌不能直接用于 Supabase 的其他账户接口。
3. 分别从 ChatGPT、Claude 和 Gemini 测试发现服务、连接、创建/编辑/删除课程与卡片、生成和保存题目。记录各客户端支持情况和其自身的确认流程。
4. 验证每道选择题保存 5–6 个选项，而练习只显示正确答案及随机抽取的三个干扰项。测试空课程、少量卡片、较长内容和卡片修改时的旧题处理。
5. 验证手机端 Connected apps 查看和断开连接，及不同客户端互不干扰。测试并发刷新、撤销后的访问、错误恢复，以及多区域存储一致性。
6. 汇总实际结果后再制定生产部署步骤；在安全检查、客户端兼容和权限审查完成前，不开放正式连接。

## 尚待确认

- Supabase 组织的可用项目配额、分支功能和可能的费用。
- Cloudflare 账户及可用的 HTTPS 测试域名。
- 三个目标客户端各自的账户、地区和自定义 MCP 功能可用性。
- 线上数据库迁移历史与已部署函数的完整清单；本地代码不是线上权限的证明。

2026-11-13 只读检查：Supabase 账户中可见当前 MemQ 项目和一个未启用的其他产品项目，没有已识别的 MemQ 测试项目；不要复用后者。Cloudflare CLI 的登录已过期。仓库的迁移目录含未编号的基础结构文件和会删除表的 `reset_all_tables.sql`，因此不能直接把整个目录当作可安全重放的初始化方案；应先整理并验证测试库基线和迁移顺序。

基线核对：仓库中 `lessons`、`terms` 和 `questions` 的建表定义出现在 `reset_all_tables.sql` 内，该文件先执行 `DROP TABLE ... CASCADE`；现有 `supabase/tests/mcp_fixture.sql` 只是用于隔离测试的简化结构，并不代表正式库。`create_srs_schema.sql` 又依赖已经存在的 `terms`。因此，需要先只读导出正式库的结构、约束、策略和迁移记录，与仓库逐项比对，再生成不包含用户数据或破坏性重置的测试基线；不能用简化 fixture 代替完整应用环境。

已准备 `supabase/tests/mcp_staging_core.sql`，仅用于全新空白测试项目中的 MCP 核心表验证：包含课程、卡片和题目、所有权策略及基本关联，不含完整应用所需的资料、进度、存储和其他功能。它在任一目标表已存在时拒绝运行，不可用于正式项目。`./scripts/test-mcp-staging-core.sh` 在一次性本地数据库验证该脚本可与相关 MCP 迁移依次执行，且第二次执行会被拒绝；它还使用本地 Auth 用户记录验证外键、所有权、原子回滚和题目操作。测试中身份通过模拟 JWT 声明注入，并非真实登录；真实 Supabase 登录及两用户权限仍需在测试项目验证。完整应用测试仍需要完整基线。

后续检查：Cloudflare 已登录，账户中未发现现有 KV 命名空间。Supabase 只读结构导出尝试因数据库主机名解析失败而终止，未取得基线；管理台会话也已过期，需重新登录后继续核对。未创建测试资源或改动正式数据。

资源条件：管理台显示当前组织使用 Free 计划，项目创建表单可打开，且要求设置数据库密码。Supabase 文档称 Free 计划最多可有两个活跃免费项目、暂停项目不计入该限额；项目列表中的另一个产品显示为 `INACTIVE`，但应在实际创建前确认它是否属于暂停状态以及账户其他组织占用情况，不能仅凭列表推断一定有空余配额。不要为了测试升级计划或启用收费附加服务。参考 [Supabase 计费说明](https://supabase.com/docs/guides/platform/billing-on-supabase)。

用户确认目前没有可用的免费项目额度。备选方案是在全新隔离的本地 Supabase 项目中仅创建示例账号与数据，再临时提供 HTTPS 地址供目标客户端测试。Cloudflare Quick Tunnel 是一种开发测试选项，地址是临时公开的，知道地址的人可访问服务；停止隧道后地址失效，不能用作正式部署。[Quick Tunnel 文档](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

最初检查时 `cloudflared` 不在 PATH；随后为隔离测试取得了临时副本。2026-11-15 再次确认该副本存在且可执行，但这不代表临时隧道正在运行。现有 broker 对非本地地址要求 HTTPS 上游，因此不能仅把本地 Worker 暴露出去就假定 OAuth 可用。需要为全新隔离项目安排可验证的 HTTPS 上游和回调，匹配 Supabase OAuth 的重定向配置，确认浏览器能完成登录，再验证目标客户端对临时域名的接受情况。不能复用已运行的用户本地项目或现有测试账户，也不能把该方案当作多地区强一致性或生产安全验证。

独立本地准备已验证：以本文件所述 MCP 核心测试结构和最新本地迁移启动新的 Supabase 项目，并在独立 Worker 中运行 OAuth 测试，覆盖测试账号注册、授权同意/拒绝、课程和卡片操作、两用户隔离、刷新与逐客户端撤销。并发刷新测试只验证至少一条连接仍可用，不能证明强一致性。完成后已关闭并删除本次临时项目；现有用户本地项目未关闭。尚未开放公网地址或测试真实外部客户端。

2026-11-14：用户选择临时公开测试地址后，另建了全新的本地测试库与临时 Worker，并通过临时 HTTPS 隧道连接。公网 HTTP 测试已覆盖注册、OAuth、两用户隔离、课程/卡片/题目操作、刷新和撤销；浏览器中示例账号能登录并到达确认授权，模拟客户端回调因没有启动本地接收器而未在浏览器完成。为适配本地 HTTP 转发，临时 Worker 副本重建了公开请求 URL，这不是生产部署配置。尚未验证 ChatGPT、Claude 或 Gemini；本地 Worker 和隧道停止后地址失效，不用于真实数据。当前环境故意启用了测试专用的最终一致性覆盖，不具备生产级撤销保证。

管理台重新登录后，只读查询了六张核心表的字段：正式 `lessons` 有 `is_vocab_mode` 和 `learning_mode`，尚无 `cover_style`；`terms` 有 `language_data`，尚无 `content_revision`；`questions` 尚无 `source_revision`。用户进度和资料表也存在。该查询仅查看字段元数据，没有读取用户行；约束、策略、触发器和完整迁移历史仍需核对，因此尚不足以生成完整测试基线。

进一步只读核对三张学习表：`lessons.user_id` 关联 `auth.users`，`terms.lesson_id` 和 `questions.term_id` 分别关联上级表，删除均级联；课程模式限定为 `language` 或 `knowledge`。三张表各有一条面向 `authenticated` 的 `ALL` 策略，依据课程所有者限定访问；目录中的 `with_check` 显示为空，按 PostgreSQL 对 `ALL` 策略的规则使用其 `USING` 条件。正式行为仍需在测试项目用不同用户实际验证。已有本地简化 fixture 没有完整复刻上述全部约束，不能直接当作正式库基线。触发器、其他表、授权配置和完整迁移历史仍未完成核对。

只读查询 `supabase_migrations.schema_migrations` 显示正式项目有 12 条版本记录，最后一条为 `20261020141000_add_learning_mode_to_lessons`；本地 2026-11-13 的封面和 MCP 迁移均不在其中。此前经用户批准手动应用的订阅权限修复也没有迁移记录，后续必须对照实际权限与迁移历史处理，不能以记录缺失推断修复未生效。以上只核对了迁移记录和部分核心表，不代表已完成全库结构导出。

授权存储的上线限制：目前的 OAuth provider 从 Workers KV 读取令牌并通过删除 KV 记录撤销连接。Cloudflare 文档说明 KV 跨地区读取是最终一致的，旧值可能继续被缓存；据此推断，单地区本地测试通过不能证明撤销会立即在所有地区生效。同一授权的并发刷新也不能仅靠 KV 获得事务保证。上线前需要设计并验证强一致的授权状态检查与刷新协调，并确保所有受保护请求和撤销路径都经过该机制；单独串行化写入但继续从 KV 缓存读取并不足以证明立即撤销。[Cloudflare KV 一致性说明](https://developers.cloudflare.com/kv/concepts/how-kv-works/)

本地依赖检查进一步确认：当前 provider 的令牌验证直接读取 `token:{userId}:{grantId}:{id}`，撤销时删除该前缀下的令牌和授权记录；刷新回调可获得稳定的 `userId` 和 `grantId`。因此设计强一致方案时，必须同时覆盖令牌读取、撤销和同一授权的刷新，不能只在应用的 Connected apps 页面加状态判断。上述检查针对当前安装的依赖版本，升级后应重新核对。

官方参考：[Supabase 多环境](https://supabase.com/docs/guides/deployment/managing-environments)、[Supabase 分支](https://supabase.com/docs/guides/deployment/branching)、[Cloudflare KV 环境隔离](https://developers.cloudflare.com/kv/reference/environments/)。
# 客户端入口复核（2026-11-14）

已在当前登录的 ChatGPT Plus 账户检查「Settings → Plugins」：页面提供插件目录和已安装插件管理，但未显示自定义 MCP 服务器或开发者模式入口。因此无法从该账户完成 ChatGPT 真实客户端连接验证。这个结果只描述当前账户和当时看到的界面，不代表所有账户或其他客户端均不支持。临时服务的脚本测试不应作为真实客户端验证的替代。

2026-11-15：Claude 的[自定义连接器说明](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)列出个人账户的 Customize → Connectors → Add custom connector 路径，并支持自动注册 OAuth 客户端。远程连接由 Claude 的云端发起，服务必须可从公网访问；本机地址不能作为真实客户端测试地址。该信息来自官方文档，尚未验证当前账户能否完成连接。测试时应使用独立示例账户、明确选择自动注册并在结束后移除临时连接器，不得接入真实 MemQ 数据。

同日实际客户端测试：另建本地隔离 Supabase、示例账号、测试 broker、临时 HTTPS 隧道和授权页，Claude 使用 DCR 完成发现、PKCE 授权及登录，调用工具读取空课程、创建一门中文课程及一张卡片和三道练习题，再编辑课程和卡片、分别删除卡片及课程。独立数据库核对到两道选择题分别存有 6 和 5 个中文选项；删除后 Claude 再次读取为空。每次工具调用由测试人员单次允许，临时连接器随后断开并移除，测试服务和独立数据库停止，真实数据未接入。测试使用临时反向代理及最终一致性测试开关，不证明正式环境可安全启用，也未验证多区域撤销、Claude CIMD、ChatGPT 或 Gemini。

测试发现：编辑卡片后旧题被标记过期，但 Claude 认为内容仍正确便没有重存；这些题仍会被练习界面排除。工具描述已在本地明确提示旧题不可用以及需要保存到当前版本；该提示调整尚未重新通过真实客户端测试，不能视为完整的自动修复。

Gemini 客户端条件（2026-11-15）：[Gemini Apps 官方说明](https://support.google.com/gemini/answer/17209137?hl=en-45)目前要求个人 Google 账号、年满 18 岁、位于美国、开启 Gemini 活动记录，并仅支持英文界面；自定义 MCP 在网页端添加后才能在网页或手机端使用。具体账号是否具备入口尚未验证。Gemini Enterprise 是另一种产品，其 OAuth 注册与 Streamable HTTP 配置要求不同，不能把企业文档当成个人 Gemini 测试通过的证据。


本地真实令牌补充验证：`scripts/test-mcp-index-e2e.py` 在一次性项目中创建六张代表性的简化个人数据测试表，运行 `review_events` 的真实迁移并应用候选限制策略，再通过本地 Supabase OAuth Server 完成 PKCE 授权。测试确认签发的令牌包含预期 `client_id`：直接登录用户可访问自己的测试数据，OAuth 令牌无法读写六张简化表，也无法读取或插入学习记录；`review_days` 对 OAuth 令牌不返回学习记录，而同一轮 broker 流程仍能管理课程、卡片和题目。这仅覆盖上述测试表及函数，不代表线上全部表、Auth API、存储、视图或函数已隔离，也不代表候选策略已经或可以直接上线。

使用上述独立项目的真实 OAuth 令牌再次验证了 Auth 边界：该令牌可以更新测试账户的 Auth 用户元数据。数据库 RLS 不覆盖 Auth API；broker 不向 MCP 客户端交出上游令牌，但这仍是上线上游凭据保护和授权范围审查的必要条件，不能仅凭个人数据表策略通过就启用服务。

2026-11-16：经用户授权暂停 Mono 后，确认 River 组织为 Free，并新建独立项目 `memq-mcp-staging`（`cvgwgxtewfxmhglpwtba`，`us-east-2`）。项目创建时使用随机数据库密码，保存在 worktree 内权限为 0600 的 git 忽略文件 `mcp-broker/.dev.vars.staging`，不要将其提交或输出。通过管理 API 在确认目标为空后依次执行 `mcp_staging_core.sql` 和六个 20261113 MCP 测试迁移；这是直接执行 SQL，**没有写入 Supabase 迁移历史**。只读核对三张核心表均开启 RLS，七个预期函数存在。该项目是精简的测试结构，不代表正式库完整结构；还未配置托管 OAuth、测试账号、候选其他表策略或测试 Worker。正式项目未执行这些迁移。

2026-11-16 托管测试：在上述独立项目中创建两个临时示例账号并以密码真实登录；第一位用户通过 `mcp_create_lesson` 创建课程和卡片，第二位用户不能读取课程或卡片，也不能修改课程或删除卡片。两位临时账号在测试结束后删除（测试数据通过外键级联清理）。此测试覆盖直接登录令牌和核心课程、卡片 RLS；不覆盖 OAuth 令牌、其他表、题目或生产数据库。

2026-11-16 托管 OAuth 探测：在测试项目暂时启用 OAuth，尝试用临时账号和客户端验证 PKCE；流程遇到 HTTP 404，未能完成，失败位置仍需定位。恢复 OAuth 开关时，未带授权路径的请求失败；补带 `/oauth/consent` 后成功关闭。随后只读确认 `oauth_server_enabled=false`、动态注册关闭。授权路径仍配置为 `/oauth/consent`，它没有对应的托管页面；测试清理未报告临时账号或客户端遗留。未改变正式项目。

2026-11-16 托管 OAuth 重试：启用测试项目 OAuth 后等待 discovery 端点就绪，再使用临时用户和手动注册的公开客户端，完成 PKCE 授权与令牌交换；令牌包含预期 client_id，并可在隔离库创建课程、由同一用户的直接登录读取。尝试用该 OAuth 令牌更新示例用户 metadata 返回 401 或 403（本地 Supabase 测试曾允许，行为存在环境差异）。测试结束后删除临时用户和客户端，确认 OAuth 与动态注册均关闭。此验证没有经过 broker、真实 LLM 客户端或生产库，也没有验证其他个人数据表。

2026-11-16 托管题目隔离测试：使用两个临时直接登录账号，第一位用户通过 `mcp_create_lesson_with_practice` 保存六选项选择题和填空题；第二位用户无法读取、修改或删除这些题目。测试结束后两个账号已删除。该测试验证托管测试结构和直接登录令牌，不证明生产库或 OAuth 题目隔离。

2026-11-16 托管 OAuth 双用户隔离测试：在独立测试项目中临时启用 OAuth，分别为两个示例用户执行 PKCE 并验证令牌的用户与客户端标识。用户 A 使用 OAuth 令牌创建课程、卡片及两道练习题；用户 B 的 OAuth 令牌无法读取该课程或题目，也不能修改或删除题目、删除课程。测试后删除两个临时用户和客户端，并确认 OAuth、动态注册均关闭。此结果只覆盖隔离项目的精简核心表和直接 Supabase OAuth 令牌，不代表 broker 或生产库验证通过。

2026-11-16 正式库只读元数据盘点：运行 `mcp_security_inventory_json.sql`，未读取应用数据或对象列表。`public` 中有 13 张表，均开启 RLS，包括当前线上已有的 `review_events`；对 anon 或 authenticated 可执行的 public SECURITY DEFINER 函数中仅见触发器函数 `handle_new_user`。已确认 `storage.objects` 的 `Public can read PDFs` 策略面向 public，其 SELECT 条件仅为 `bucket_id = pdfs`，与只允许本人读取的策略同时存在；已有只读记录也显示该桶为 public。没有读取任何 PDF，也没有更改线上策略。元数据还显示 authenticated 对上述 public 表具有 TRUNCATE 权限；RLS 不约束 TRUNCATE，但这本身不证明通过 OAuth/PostgREST 有可调用的执行路径，需结合函数及连接权限继续审查。上述结果不是对 Edge Functions、Auth API 或所有外部接口的完整验证。

2026-11-16 审计脚本修正：管理 API 的只读角色通过 `information_schema.table_privileges` 查不到部分真实 ACL；例如该视图未返回 lessons 的 TRUNCATE 授权，而 PostgreSQL ACL 明确包含 anon 和 authenticated。两份只读审计脚本已改为读取 `pg_catalog.aclexplode`；重新执行 JSON 审计时能看到该授权，本地数据库审计回归通过。此结果仍不证明客户端存在可执行 TRUNCATE 的 API 路径。

2026-11-16 托管学习记录测试：在 `memq-mcp-staging` 应用了仓库的 `20261115130000_add_review_events.sql` 和 staging-only OAuth 候选策略；测试库此时仅有候选策略列出的 `review_events`，其余个人表缺失。使用真实登录和 OAuth PKCE：直接登录可插入、读取自己的学习记录并调用 `review_days`；同一用户 OAuth 令牌无法读取或插入记录，汇总返回空。测试用户与客户端已删除，OAuth 已关闭。迁移通过管理 API 直接执行，没有登记迁移历史；未对正式库执行。

同日正式库只读函数扫描：anon 或 authenticated 可执行的 4 个 public 函数中，3 个返回 trigger，另一个是 SECURITY INVOKER 的 `review_days`；函数定义中未直接匹配 TRUNCATE，PL/pgSQL 函数中未匹配动态 EXECUTE。该字符串扫描不能排除间接调用、其他 schema、Edge Functions 或其他接口。

2026-11-16 托管 Auth scope 对照：同一临时用户的直接登录令牌可以更新其示例 metadata；分别以 `openid offline_access` 和 `openid profile email offline_access` 完成 PKCE 的 OAuth 令牌调用同一 PUT 接口均返回 HTTP 403，直接登录再次读取确认 marker 未被 OAuth 修改。测试用户、客户端已清理，OAuth 已关闭。此结论仅适用于当前托管项目与测试 scope，不推断所有 Auth 配置或未来版本；本地测试仍观察到允许更新。

2026-11-16 托管 OAuth 与本地 MCP 工具联测：通过测试项目实际 PKCE 取得示例用户令牌，在本机内存中调用 `createMemqServer` 的 MCP 处理器，使用该令牌访问托管测试库。中文课程及六选项题目的创建、课程/卡片编辑、旧题标记过期、按新修订更新题目以及题目/卡片/课程删除均通过；临时用户和客户端已清理，测试 OAuth 已关闭。此测试未启动或部署 broker，也未调用真实 LLM 客户端或生产 Edge Function，不能证明跨地区授权撤销。

2026-11-16 托管个人数据权限测试：依据正式库只读字段和策略信息，在隔离项目应用 `mcp_personal_schema_fixture.sql` 以及 staging-only OAuth 候选策略；fixture 覆盖 profiles.id、聊天线程/消息关联和进度外键等代表性结构，不是完整正式库克隆。先用本地模拟 JWT 测试，再用托管 Supabase 实际 PKCE 令牌验证六张个人表：直接登录可读取示例行，OAuth 不能读取或新增；带筛选条件的有实际内容变化的更新和删除不会改变示例行，课程访问仍可用。首次托管请求缺少筛选导致 Data API 返回 HTTP 400，已定位并在重试中修正。临时用户、客户端已删除，OAuth 已关闭；正式库未变更。该结果不覆盖生产的完整约束、触发器、存储、Edge Functions 和 broker。

2026-11-16：新增 `scripts/test-mcp-personal-schema.sh`，在一次性本地 Postgres 中复跑代表性个人表和候选 RLS 测试。脚本等待数据库与 Auth 角色就绪后执行，并在结束时清理容器；JWT 声明在本地模拟，不替代托管 OAuth 测试。

2026-11-16 托管直接登录兼容性：应用候选限制策略后，临时直接登录用户可以创建六类代表性个人记录；每日进度、卡片进度、聊天线程及消息支持原有更新操作，三类原本允许删除的进度/消息记录可删除。测试检查返回行和修改值，结束后删除临时账号。该验证针对测试 fixture 的策略和列权限，不证明完整正式 App 流程兼容。

2026-11-16 正式 Edge Function 只读检查：管理 API 列出 14 个 ACTIVE 函数，包括 delete-account、update-term-progress 和聊天接口，均配置 `verify_jwt=true`。JWT 校验本身不能证明拒绝 OAuth 客户端。对 delete-account 的已部署 ESZIP 做只读标识搜索：能找到删除入口、getUser 和 deleteUser，但在删除执行前未找到 `client_id`、本地的 `isDirectUserSession` 或对应拒绝文案；这提示当前部署包可能未包含本地防护，字符串搜索不能排除其他防护或替代实现。未调用删除接口或修改部署。只读 Auth 配置确认正式 OAuth server 和动态注册均关闭。上线前需逐个审查实际部署版本，在隔离环境验证 OAuth 对敏感函数被拒绝，再单独规划与审批部署。

2026-11-16 托管敏感函数测试：仅向 `memq-mcp-staging` 临时部署当前 worktree 的 `delete-account` 和共享直接登录检查，确认测试函数 `verify_jwt=true`。对隔离测试用户，真实 OAuth 令牌调用返回 403 且响应为函数内的 connected-app 拒绝提示，账号仍存在；另一临时用户的直接登录令牌成功删除该账号。随后删除其余临时账号、OAuth 客户端及测试函数，关闭 OAuth；只读复核函数不存在且 OAuth 与动态注册关闭。此测试验证本地候选代码，不能证明正式部署已有该防护；正式项目未调用或部署函数。

2026-11-16 托管敏感函数扩展测试：仅向独立测试项目临时部署 worktree 中的 `chat-history`、`update-term-progress` 及其共享代码，确认两者 `verify_jwt=true`。真实 OAuth 令牌调用均返回函数内 403 限制提示，且未产生示例进度；同一用户直接登录可读取示例聊天并保存示例进度。测试结束删除临时用户、客户端及两个函数，只读确认函数已移除、OAuth 与动态注册关闭。该测试不证明正式部署的函数版本具有同样防护，也不覆盖其他 Edge Functions。

2026-11-16 托管生成与文件入口授权测试：在确认隔离项目没有已有函数后，临时部署当前 worktree 的 `chat-extractor`、`generate-terms`、`generate-vocab-terms`、`process-file`，并确认四者均开启网关 JWT 校验。用临时用户及真实 OAuth PKCE 令牌分别调用四个入口，均收到函数内 `Unauthorized` 的 HTTP 401；同一用户直接登录令牌携带空请求体时，四者均到达输入验证并返回 HTTP 400。空请求不会触发模型或文件处理服务。本测试只验证入口的身份区分，不验证生成或文件处理功能，也不能证明正式项目已部署相同防护。测试后删除临时用户、OAuth 客户端和四个函数，复核函数列表为空且 OAuth 与动态注册关闭。正式项目和 MCP broker 均未部署。
