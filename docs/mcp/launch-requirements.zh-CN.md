# MemQ MCP 上线需求

更新：2026-11-24。本文记录要做成什么、已经定了什么、还有什么没定。实现进度和测试记录不在这里，见 [README.md](README.md)、[staging-plan.zh-CN.md](staging-plan.zh-CN.md)、[authorization-consistency.md](authorization-consistency.md) 和 [edge-function-coverage.zh-CN.md](edge-function-coverage.zh-CN.md)。

文中凡是标"未验证"的，都是只查了官方文档、没有实测的结论。平台规则变化很快，动手前应重新核对文末的来源。

## 1. 目标

用户在自己的 AI 应用里说想学什么，课程、卡片和练习题直接出现在 MemQ 里。练习题由对方的模型写，MemQ 服务端不调用模型。

目标是正式上线，不是原型。

## 2. 已定的决定

以下由 River 在 2026-11-24 确定。

| 决定 | 内容 |
| --- | --- |
| 首发客户端 | Claude 和 ChatGPT |
| ChatGPT 的接入方式 | 上架插件目录 |
| 对话内界面 | 硬要求。对话里不能只有气泡，要有可操作的界面，并尽量用 MemQ 的设计语言 |
| Skill | 提供几个基础 skill，用"/"调用 |
| 建课和加卡片 | 先看再存：AI 起草，用户在界面里勾选后点保存才写入 |
| 按钮形状 | 同一张卡片里的按钮形状和高度一致，全部是胶囊形 |
| 全屏界面的关闭 | 不带自己的关闭按钮，由宿主的顶栏负责 |
| 授权步骤 | 先登录，只同意一次 |
| 重复授权 | 同一应用再次授权时替换旧连接 |
| 首批 skill | 建课、加卡片、更新题目 |
| 写入和删除 | 工具只有界面能调用，模型不能直接调用 |
| 空状态 | 配吉祥物 |
| 深色下的主按钮 | 深紫色立体边保持不变 |

## 3. 接入方式

### Claude

- 所有套餐都能自己添加自定义连接器，Free 限一个。路径：Customize › Connectors › Add › Add custom connector。
- 连接由 Anthropic 的云端发起，服务必须是公网 HTTPS，端口只能是 443。
- 支持工具、提示词、资源和对话内界面。OAuth 支持动态注册和 CIMD。
- OAuth 回调地址：`https://claude.ai/api/mcp/auth_callback`。
- 也可以提交到 Claude 的目录，用户一键添加。付费套餐才能提交。默认是 Community 列表，Anthropic 可能升级为 Verified。

### ChatGPT

- 自己添加自定义 MCP：只有 Business、Enterprise、Edu 有完整功能，Pro 只读，Plus 和 Free 官方没有提。只支持网页端。
- 面向普通用户的路径是把 MemQ 作为插件提交到插件目录。一个插件可以包含一个 MCP 连接和若干 skill。
- 提交入口：platform.openai.com/plugins，需要通过验证的开发者身份。

## 4. 对话内界面

### 机制

用 MCP Apps，这是 MCP 的正式扩展。服务端提供一段 HTML，宿主把它嵌在对话里显示。ChatGPT 的官方文档写明它实现了这个开放标准，同一份界面可以在其他支持的宿主里运行。Claude 在网页、桌面和手机上都显示。

界面里的按钮可以直接调用我们的工具，不经过模型。也能往对话里发消息、打开外部链接。

### 两家的限制

| | Claude | ChatGPT |
| --- | --- | --- |
| 字体 | 用宿主提供的字体 | 禁止自定义字体，全屏也不行 |
| 背景、文字、边框 | 用宿主的颜色变量，必须支持深浅两种模式 | 不能改系统颜色，不要自定义渐变 |
| 品牌色 | 可用于强调和标识 | 可用于主按钮 |
| Logo | 图标只在特定条件下显示 | 由 ChatGPT 自动加，不能自己放 |
| 对话内卡片 | 最多 2 个按钮，不能内部滚动，不能有菜单和弹出层 | 最多 2 个主要操作，不能内部滚动 |
| 轮播 | 3–8 项 | 3–8 项 |

协议本身不强制这些，是两家的设计准则和上架审核在限制。

### 我们的设计规则

- 结构用宿主的字体和颜色，深色模式自动适配。Oswald 标题字体和荧光黄绿渐变带不进来。
- 用 MemQ 设计语言的地方：紫色主按钮和它底部的深色立体边、课程封面色块和图标、勾选框选中时的黄绿底加紫色边、胶囊形按钮、红色删除按钮、空状态的吉祥物。
- 紫色用作文字时，深色模式下换成浅紫 `#c59af0`，品牌紫在深色底上对比度不够。
- 手机上字号大一级，输入框和按钮高 48，勾选框 24。全屏时保存按钮固定在底部。
- 只放用户能据此行动的文字。不加"2 questions"这类标注，数量只出现一次。
- 交互沿用 app 里已有的，不另做一套。
- 宿主会给按钮套自己的默认样式。每个按钮的形状和颜色都要显式写死，并在两个宿主里各自截图核对。
- 不支持界面的应用里，工具照常返回文字结果。

### 五个流程

草图在画布 <https://claude.ai/artifact/ENyCz9wDZgFRG1ipzkoQnD>，四组各五块：桌面浅色、桌面深色、手机浅色、手机深色。画布目前只有 River 能打开。

| 流程 | 界面 | 沿用 app 里的什么 |
| --- | --- | --- |
| 建课 | 对话内卡片预览三张；全屏逐张勾选；保存后提供"Open the lesson" | 导入页的"Check and save" |
| 加卡片 | 同上，标题换成"Adding to 课程名"；全屏顶部可换课程；已有的卡片默认不勾并标注 | 导入页和课程名称输入框 |
| 更新题目 | 只列出改过的卡片和一个按钮，不逐条展示题目 | app 里从不向用户展示题目 |
| 编辑卡片 | Term、Definition、Explanation 三个字段，保存时自动带上重写的题目 | 卡片编辑表单 |
| 删除 | 标题、说明、Cancel 和红色的 Delete | 删除确认对话框 |

题目过期有两个来源。用户在 app 里手动改了卡片，才需要"更新题目"这个流程。用户在对话里让 AI 改卡片时，改卡片和重写题目在同一次保存里完成，不应该产生过期题目。

## 5. Skill

现状是三种机制并存：

- 插件里打包 skill：现在两边都能用。Claude 在输入框打"/"选择，文档写了网页和桌面，手机没写；需要付费套餐并打开代码执行。ChatGPT 里是输入"@"，不是"/"。
- MCP 服务端直接提供 skill：2026 年 9 月定稿，宿主还在陆续支持。
- MCP 提示词：Claude 的连接器支持，在对话里怎么呈现没有查到文档。

采用第一种：skill 写一份，分别打包进 Claude 插件和 ChatGPT 插件。两边的 skill 都是一个文件夹加一份带 `name` 和 `description` 的 `SKILL.md`，ChatGPT 的文档写明基于 agentskills.io 的开放格式。同一份能否不改直接用在两边，未验证。

ChatGPT 的帮助文档说 skill 目前面向 Business、Enterprise、Edu。所以 skill 只能是加分项，核心流程只靠工具和界面就要走得通。ChatGPT 插件可以配最多三条起始提示，每条不超过 128 个字符，作为替代入口。

首批三个：建课、加卡片、更新题目。"在聊天里考我"需要读写学习进度，超出当前权限范围，首批不做。

## 6. 授权与权限

硬约束：

- 权限只到课程、卡片、练习题，不能碰进度、聊天、资料、订阅和删号。
- 对方应用拿不到 Supabase 凭据，只拿 broker 自己签发的令牌。
- 断开连接后立即在所有地区失效，协调服务不可用时一律拒绝。
- 删除要明确确认，删课程会连带删卡片。
- 批量写入要么全成功要么全回滚，卡片改过后旧题作废。
- 选择题存 5–6 个选项、练习时显示 4 个，每个选项最多 60 个显示单位，中日韩字符算 2。

授权流程定了两点：

- 授权步骤：现在用户要在 broker 页同意一次，登录后在网站页再同意一次，第二次显示的是 broker 的注册名而不是对方应用的名字。改成先登录，网站页对 broker 静默通过，回到 broker 页做唯一一次同意，显示应用名、登录账号和权限范围。静默通过是否被 Supabase 允许，未验证。
- 同一应用重复授权：替换旧连接，并且要经过撤销协调器来做。Claude 每次重新添加连接器是否注册成新客户端，未验证；如果是，只能靠连接日期区分。

网站授权页现有文案"This connection may also access other data available to your account"是旧方案的说法，要改掉。

## 7. 工具设计

"先看再存"要求把起草和写入分开：

- 模型能调用的工具只负责读取、起草和展示界面。
- 写入和删除的工具设成只有界面能调用。这样真正写入必须由用户点按钮，"删除要明确确认"由界面保证，不依赖模型。
- 不支持界面的应用需要一套直接写入的工具作为退路。首发的两个宿主都走界面。

现有工具已经有只读、写入、删除的标注，两家审核都要求。现有代码里没有界面、skill 和提示词，这三块是新增工作。

## 8. 上架材料

| 材料 | Claude 目录 | ChatGPT 插件目录 |
| --- | --- | --- |
| 公网 HTTPS 的 MCP 地址 | 需要，端口 443 | 需要，稳定地址 |
| OAuth | 需要 | 需要，支持动态注册、CIMD 或预注册 |
| 域名验证 | 没有提 | 需要，在 `/.well-known/openai-apps-challenge` 放验证文件 |
| 开发者身份验证 | 付费套餐即可提交 | 需要个人或企业验证 |
| 隐私政策 | 需要 | 需要 |
| 服务条款、支持页 | 需要支持联系方式 | 都需要，必须是 HTTPS |
| 公开说明文档 | 需要，帮助中心文章即可 | 没有提 |
| 测试账号 | Verified 审核时提供 | 需要，不能有验证码或短信确认 |
| 测试用例 | 自测每个工具 | 5 个正向、3 个反向 |
| 演示视频 | 没有提 | 需要 |
| 图标 | 需要 | 需要，方形，至少 48×48 |
| 界面截图 | 3–5 张 PNG，至少 1000 宽，不接受视频和 GIF | 没有找到要求 |

两家都没有给审核时长。

## 9. ChatGPT 上架带来的约束

- 界面和工具返回里不能出现价格、订阅或升级引导，也不能链接到结账页。MemQ 有 Pro 订阅，如果通过 MCP 建课会碰到免费额度，提示文案要另写。会不会碰到，还没有查代码。
- 名称不能带"MCP"或"Plugin"。
- 内容要适合 13 岁以上的用户，不能专门面向 13 岁以下。
- 插件必须在桌面和手机上都能可靠运行，包括界面。
- 上架审核会核对声明的外部域名和界面的实际行为，声明要尽量窄。

## 10. 上线前的工程门槛

来自现有文档，详情见开头列出的四份文件。

- broker 没有部署，正式库的 OAuth 关着，MCP 迁移没有上正式库。
- 正式环境的 `delete-account` 等函数很可能还没有拒绝 OAuth 令牌的防护。
- 跨地区的撤销一致性没有验证。现在的方案是本地实验，依赖锁定在 1.2.4 的 provider 内部行为。
- ChatGPT 没有测过。
- 测试用的 Supabase 项目 `memq-mcp-staging` 还在，占着一个免费名额。

## 11. 未决和未验证

目前没有等 River 定的事项。下面都是需要查证或实测的：

1. 普通 ChatGPT 套餐能否使用带写入功能的插件。官方只说取决于套餐、工作区、地区和功能。这是上架这条路最大的不确定。
2. 上架前怎么在 ChatGPT 里实测。文档没有写需要什么套餐，River 的 Plus 账户里找不到添加自定义 MCP 的入口，可能需要 Business 工作区。
3. ChatGPT 全屏时是否提供关闭按钮。如果不提供，要按宿主分别处理。
4. 界面按钮触发删除时，宿主会不会再弹一次自己的确认。
5. Claude 手机端能否用"/"。
6. app 里删除卡片的现成文案。
7. 卡片超过四五张时，更新题目的流程需要全屏列表，还没有画。
8. 画布上的草图没有在真实宿主里渲染过，宿主的底色和字体是近似值。
9. 网站页对 broker 静默通过是否被 Supabase 允许。不允许的话，"只同意一次"要换一种做法。
10. Claude 每次重新添加连接器是否注册成新客户端。如果是，系统认不出是同一个应用，替换不会发生。

## 12. 来源

- [Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-developer-mode-apps-and-full-mcp-client-support-in-chatgpt)
- [Plugins in ChatGPT](https://help.openai.com/articles/20001256)
- [Skills in ChatGPT](https://help.openai.com/en/articles/20001066-skills-in-chatgpt)
- [Upload and submit your plugin](https://developers.openai.com/plugins/deploy/submission.md)
- [Remote MCP server review requirements](https://developers.openai.com/plugins/deploy/app-review.md)
- [ChatGPT plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines.md)
- [Build UI for ChatGPT plugins](https://developers.openai.com/plugins/build/chatgpt-ui.md)
- [ChatGPT UI guidelines](https://developers.openai.com/apps-sdk/concepts/ui-guidelines)
- [MCP Apps overview](https://modelcontextprotocol.io/extensions/apps/overview.md)
- [MCP Skills extension overview](https://modelcontextprotocol.io/extensions/skills/overview.md)
- [Claude custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
- [Claude: building connectors](https://claude.com/docs/connectors/building)
- [Claude MCP Apps: design guidelines](https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.md)
- [Claude MCP Apps: external links](https://claude.com/docs/connectors/building/mcp-apps/external-links.md)
- [Claude connector review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
- [Claude directory publishing](https://claude.com/docs/directory/publish.md)
- [Claude skills overview](https://claude.com/docs/skills/overview.md)
- [Claude plugins overview](https://claude.com/docs/plugins/overview.md)
