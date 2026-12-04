# MCP broker 上线：断开连接的生产级做法

2026-12-01 起写。broker 是 Claude、ChatGPT 连 MemQ 时经过的那一层（`mcp-broker/`），正式地址定为 `memq-mcp.riverstudio.cc`。

## 为什么要改

原来能上公网的那条路，把每个连接的凭据存在 Cloudflare KV 里。KV 跨地区是"最终一致"的：在一个地方断开连接后，别的地方可能还读到旧记录，被断开的应用还能用一小段时间。所以它只能在打开测试专用开关时跑，不能给真实用户。

Codex 之前已经做好了强一致的版本（设计见 `authorization-consistency.md`），但锁在只能本地运行。这次把它变成正式路径。

## 现在的做法

- 每个连接一个 Durable Object（`GrantCoordinator`）。它是这个连接能不能用的唯一依据：断开时先在这里记下"已撤销"，之后从任何地方来的请求和刷新都会被拒。
- 上游（Supabase）的会话加密后存在这个对象里，不进 KV。
- 每个用户一个连接索引（`ConnectionIndex`），"已连接的应用"列表从这里读，不读 KV。
- 刷新按连接排队，同一时间只有一个刷新在进行；刷新途中被断开，刷新结果作废。

### 开关

`BROKER_COORDINATED=true` 是正式模式。它只在下面条件全部满足时启动，缺一个就返回 503，不会退回到不安全的路径：

- 公网 HTTPS 地址，上游也是托管的 HTTPS 地址；
- 绑定了 `GRANT_COORDINATORS` 和 `CONNECTION_INDEX`；
- 有合格的 `SESSION_ENCRYPTION_KEY`（32 字节，base64url）；
- Worker 开了 `global_fetch_strictly_public`（对外请求只能到公网）；
- 没有同时打开任何本地实验开关。

原来的 KV 路径仍然只能在本地，或打开 `BROKER_TEST_ONLY_ALLOW_EVENTUAL_CONSISTENCY` 的测试环境里跑。

### 同一个应用重新连接

按 River 2026-11-24 的决定，重新连接会替换旧连接。Claude、ChatGPT 每次添加连接器都会注册一个新的客户端，所以"同一个应用"的判断是：客户端相同，或者名字相同并且授权结果回传到完全相同的网站（`redirect_uri` 的来源）。回传地址冒充不了，名字单独不算数；本机地址和自定义协议的回传地址不参与替换。

替换发生在新连接第一次拿到令牌之后，不是在登录时：中途放弃登录的人不会丢掉原来的连接。只替换比新连接更早的连接，迟到完成的旧登录不会把新连接顶掉。旧连接撤销失败时留在列表里，由用户自己断开，不影响新连接。

代码：`src/sameApp.ts`、`src/replacePriorConnections.ts`。

## 上线前要做的（需要 River 的账号）

1. `riverstudio.cc` 的 DNS 已经转到 Cloudflare（2026-12-01）。等注册局生效、Cloudflare 显示 Active。
2. （2026-12-03 已完成，`memq-mcp-broker-production-oauth`。）在 Cloudflare 建 KV：`wrangler kv namespace create OAUTH_KV --env production`，把 ID 填进 `wrangler.jsonc` 的 `env.production`。
3. （2026-12-03 已完成，备份在这台 Mac 的钥匙串，名字 `memq-mcp-broker-SESSION_ENCRYPTION_KEY`。）生成会话密钥并存为 secret：`wrangler secret put SESSION_ENCRYPTION_KEY --env production`。密钥丢了，所有连接要重新连；换密钥前要先定轮换办法。
4. （2026-12-03 已完成，客户端 "MemQ for AI apps"，ID 已填。）Supabase 正式项目：打开 OAuth Server，授权页指向官网的 `/oauth/consent`（Supabase 把它接在 Site URL 后面，所以 Site URL 要是 `https://memq.riverstudio.cc`；Site URL 也决定邮件里的链接，改之前先确认），注册 broker 为客户端，回调地址 `https://memq-mcp.riverstudio.cc/oauth/callback`，把客户端 ID 填进 `SUPABASE_OAUTH_CLIENT_ID`。这是正式环境的登录配置，需要 River 同意。
5. （2026-12-03 已部署。）`wrangler deploy --env production`。
6. app 里填 `EXPO_PUBLIC_MCP_BROKER_URL=https://memq-mcp.riverstudio.cc` 和 `EXPO_PUBLIC_MCP_SERVER_URL=https://memq-mcp.riverstudio.cc/mcp`。

## 已经验证的

- 单元测试（broker 101 个）和 Workers 运行时测试（35 个），包括正式模式缺任何一个条件都拒绝启动、不能和本地实验同时打开、旧路径上不了公网。
- 本地端到端测试（`scripts/test-mcp-index-e2e.py`）：一次性的本地 Supabase 加本地 broker，跑完整的 OAuth、用户隔离、课程卡片题目、刷新、并发刷新、断开、待授权取消，以及重新连接替换旧连接。

## Cloudflare 测试版实测（2026-12-01）

测试版 broker 部署在 `memq-mcp-broker-staging.flyskytoo.workers.dev`，用正式模式（`BROKER_COORDINATED`），连一次性的本地测试库（临时隧道）。脚本检查 16 项全部通过：

- 连接、使用、出现在列表里；刷新后新令牌可用。
- 同一个刷新令牌同时刷新两次：一个 200、一个可重试的 503，只换了一次，连接仍可用。
- 同一个应用重新连接：旧连接被替换，旧令牌立刻 401，新连接可用。
- 断开后 1 秒内的 5 次请求全部 401，刷新被拒（400）；断开 B 不影响 A，B 从列表消失。

跨地区：River 在 Claude 里接上测试版并列出课程，然后从米兰（Cloudflare MXP）断开。之后 Claude 从 Anthropic 在美国弗吉尼亚的服务器发来的请求，经 Cloudflare 纽瓦克（EWR）和阿什本（IAD），全部 401，刷新返回 400 `Grant not found`，Claude 提示重新连接。断开在 14:01:52，Claude 下一次请求在 14:02:19，已被拒。

## 还没验证的

上面的测试版覆盖了断开、并发刷新和跨地区拒绝。还剩：

1. 在刷新的每个阶段断开（Workers 测试里覆盖了，托管环境没有逐一注入）。
2. ChatGPT 客户端（只测了 Claude）。
3. 成本、延迟、闹钟（alarm）在托管环境的真实送达、长期清理。

## 还要定的

- 旧的刷新令牌：现在用已经轮换掉的旧刷新令牌去撤销，仍然会断开当前连接（偏保守）。拿到旧令牌的人可以逼用户重连，但用不了连接。建议保持。
- 撤销记录（墓碑）一直保留，防止连接复活；保留多久、删账号时怎么清，还没定。删账号后连接会因为上游会话失效而用不了，但记录还在。
- 本地实验遗留的 `pending_revocations` 表不在正式路径上，上线前决定清掉还是迁移。
