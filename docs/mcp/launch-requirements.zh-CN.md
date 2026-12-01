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
| 授权步骤 | 只同意一次。顺序是先在 broker 页同意，再登录，网站页静默通过 |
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
- 定价页写明 Free、Go、Plus、Pro 都能发现和使用插件。
- 插件的交互界面不对 Free 和 Go 开放。帮助页原话的意思是：这两个套餐可以发现插件，但用不了 plugin extensions，而对话内的交互界面属于 plugin extensions。所以在 ChatGPT 上，对话内界面只有 Plus 及以上能看到，Free 和 Go 只能走文字。
- 个人账号安装带 app 的插件后有权限设置，写入类操作会先弹一张批准卡片，用户可以选只允许这一次。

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

- 授权步骤：现在用户要在 broker 页同意一次，登录后在网站页再同意一次，第二次显示的是 broker 的注册名而不是对方应用的名字。改成只在 broker 页同意一次，显示应用名和权限范围，然后登录，网站页对 broker 静默通过。最初定的是先登录再同意，读代码后发现 OAuth 库要求登录这一步只能在同意之后，River 同意按库的顺序来。代价是同意那一刻还看不到登录的是哪个账号。静默通过是否被 Supabase 允许，未验证；Supabase 对同一用户和同一客户端的第二次授权本来就会直接跳转，要补的只是第一次。
- 同一应用重复授权：替换旧连接，并且要经过撤销协调器来做。Claude 每次重新添加连接器是否注册成新客户端，未验证；如果是，只能靠连接日期区分。

网站授权页现有文案"This connection may also access other data available to your account"是旧方案的说法，要改掉。

## 7. 工具设计

"先看再存"要求把起草和写入分开：

- 模型能调用的工具只负责读取、起草和展示界面。
- 写入和删除的工具设成只有界面能调用。这样真正写入必须由用户点按钮，"删除要明确确认"由界面保证，不依赖模型。
- 不支持界面的应用需要一套直接写入的工具作为退路。首发的两个宿主都走界面。

现有工具已经有只读、写入、删除的标注，两家审核都要求。现有代码里没有界面、skill 和提示词，这三块是新增工作。

### 已经做了的（2026-11-24）

工具从 14 个变成 21 个，写在 `supabase/functions/_shared/memqTools.ts`。

| 新工具 | 作用 | 写不写入 |
| --- | --- | --- |
| `draft_cards` | 起草卡片和题目给用户选，新课程和已有课程都用它；标出已有课程里重复的卡片 | 不写 |
| `draft_card_edit` | 提出对一张卡片的修改，连同按新内容写的题目 | 不写 |
| `update_card_with_practice` | 保存卡片修改，同时把它的题目换成新的 | 写 |
| `list_cards_needing_questions` | 列出没有当前题目的卡片：改过的，和从来没有题目的 | 不写 |
| `draft_question_update` | 展示哪些卡片要换题目；传空列表时确认"没有需要更新的" | 不写 |
| `replace_card_questions` | 把若干卡片的题目整批换掉 | 写 |
| `confirm_delete` | 删除前给用户看要删的是什么 | 不写 |

对应四个界面：`card-drafts`、`card-edit`、`question-update`、`delete-confirm`。建课和加卡片共用第一个。

两个写入工具背后各有一个新的数据库函数，在迁移 `20261124100000_add_mcp_replace_practice.sql` 里。它们在一个事务里完成：旧题目删掉、新题目写入，任何一道题不合格就全部不变。这条迁移和其他 MCP 迁移一样，只在本地和一次性测试库里跑过，没有上任何线上库。

起草工具返回两份内容：给模型的是一句简短说明，不重复卡片内容；给界面的是完整数据。

"写入工具只有界面能调用"的实现方式要注意两点：

- 只有在提供了界面的情况下才加这个标记。现在界面还没做，所以所有工具都对模型可见，对话可以纯文字走通：起草、问用户、再保存。界面做好后把页面传给 `createMemqServer`，标记自动生效。
- 这个标记是对宿主的请求，不是服务端能强制的。一次调用到达服务端时，分不出是模型发起的还是用户在界面里点的。所以它的效力取决于宿主是否遵守。删除工具原有的 `confirm` 参数继续保留。

还没有界面的写入操作：改课程名称、截止日期和封面（`update_lesson`），以及单独增删改一道题。界面生效后，这些在支持界面的宿主里将无法使用，要么补界面，要么接受。

### 第一个界面：选卡片（2026-11-24）

`card-drafts` 已做好，建课和往已有课程加卡片共用。源文件是 `supabase/functions/_shared/views/card-drafts.html`，改完运行 `npm run mcp:views` 生成 `memqViews.ts`，两个服务端都从这里取。

- 对话里：课程封面、课程名（或"Adding to 课程名"）、前三张卡片、Review all 和 Save N cards 两个按钮。
- Review all 请求全屏；宿主不提供全屏时，在原地展开完整列表。
- 完整列表沿用 app 导入页：课程输入框（输入时下拉匹配已有课程，否则就是新课程名）、Select all / Clear all、勾选行、已在课程里的卡片默认不勾并标注。
- 保存后显示"N cards saved in 课程名"和 Open the lesson，并悄悄告诉模型存了什么。Open the lesson 用 `memq://lessons/<id>`，没装 app 的设备上打不开。
- 防重复保存：界面每次绘制都会重新核对课程里已有的卡片；保存报错时也先核对，已经存进去的卡片不会再被勾上。

写入工具的隐藏规则改成按界面逐个生效：每个写入工具标明它从哪个界面保存，那个界面提供了，它才对模型隐藏。现在只有 `card-drafts`，所以只有建课和加卡片相关的四个写入工具被隐藏，编辑、换题、删除仍走模型。`update_lesson` 没有界面，一直留给模型，这一点和"写入只能通过界面"的决定不一致，要么以后补界面，要么接受。

### 在 Claude 里实测（2026-12-01）

用本机的一次性测试环境（临时数据库、测试账号、三个临时公网地址），在 River 的 Claude 桌面版里接上 MemQ Test 连接器测试，结果：

- 授权：Claude 自动注册、两步同意和登录都走通。
- 对话内界面：Claude 调用 `draft_cards` 后画出了选卡片界面，界面自己调用工具（核对已有卡片、读取课程列表）。
- 只有界面能写入：四个建课和加卡片的写入工具对 Claude 的模型不可见；界面里按 Save 调用 `add_cards_with_practice` 成功。Claude 没有弹出自己的批准，按一次就保存。
- 数据一致：界面显示保存 5 张，数据库里该课程从 3 张变 8 张，每张 2 道题。
- 服务端在 `serverInfo` 声明的图标出现在侧栏界面的标题栏。连接器列表的图标见未决事项 9。
- Claude 第一次把界面放进了侧栏；现在界面首次绘制时会请求回到对话里，River 确认它留在对话里。
- Claude 会一直用连接时保存的工具列表和页面，改动要删掉并重新添加连接器后才能看到，见未决事项 10。
- 发现并修复：当前版本 Supabase 不再接受 `offline_access` 范围，broker 改为只请求 `openid`。

界面根据实测调整过：卡片改成 1/2/3 列自适应的可勾选格子；课程名直接是可编辑的输入下拉框；去掉了 Open the lesson 按钮；宽卡片里的保存按钮靠右、按文字宽度显示，手机上仍是整行。

- 语言课（同日第二轮）：Claude 起草 6 个日语问候语，界面里保存成新课程（`create_lesson_with_practice`），数据库里是语言课、6 张卡、每张 2 道题，每张都有类型、读音和包含原词的例句。工具字段原先只有名字，没说怎么填；现在每个字段都写了 app 自己的生成器用的规则（`generate-vocab-terms`），语言课里每张卡都要有语言信息。实测后又补了两条：语言代码要带地区（Claude 给的是 `ja`，要 `ja-JP`），例句里不要括号翻译（Claude 在每句后加了英文翻译）。ChatGPT 起草的西班牙语课（`es`、例句后跟“— 英文翻译”）也是同样两处。这两条现在由服务端保证，不只靠说明：只有语言没有地区的代码补上常用地区（`es` → `es-ES`，`ja` → `ja-JP`，表里没有的语言照原样）；句子结束后再跟破折号或括号的例句会被退回，要求把翻译放进 explanation。
- 语言课还是知识课（River 2026-12-01 定）：AI 能判断就直接定，判断不了先问一句（是学这些词本身，还是了解这个主题）。对话里同时有语言内容和知识内容时也先问：一门课只能是一种，先做哪种，另一种之后再建一门。问的时候用 AI 自己的选项组件（宿主有的话），我们不另做；没有就问一句话。实测：同样的规则，ChatGPT 先问了（文字），Claude 没问直接起草。River 决定交给 AI 判断，起草界面不加类型开关。规则写一次，app 内聊天和 MCP 共用（`LESSON_KIND_RULE`）：学会使用一门语言的词、短语、语法算语言课；关于某种语言或国家的知识（历史、文化、语言学），以及只是碰巧用外语写的材料，算知识课。加进已有课程时一律用那门课的类型。
- 课程名（River 2026-12-01 定）：按卡片教的内容起名，要读懂对话或材料讲的是什么；不能用来源起名，比如 "English from Our Conversation"。规则写一次，app 内聊天和 MCP 共用（`LESSON_NAME_RULE`）。
- 注意：两次实测时测试服务用的还是启动时复制的旧工具，上面这些字段说明都还没被 Claude 或 ChatGPT 读到过。

还没在 Claude 里测的：保存失败、手机版 Claude、ChatGPT；补过的两条规则还没在 Claude 里复测。

### 课程封面图（2026-12-01 加）

River 定：封面可以是图片，由用户自己的 AI 生成，能力看各家 AI；app 里也能自己上传并裁剪。

- 新工具 `set_lesson_covers`，一次最多 20 门课，每门单独成功或失败。图片三种来源：ChatGPT 自己生成的图（`openai/fileParams` 传文件）、AI 接的其他工具给的图片链接（https）、AI 自己写的 SVG（Claude 可以）。
- 服务端自己下载并按文件内容判断类型（PNG、JPEG、WebP、SVG），不超过 2 MB；链接只接受公网 https，每次跳转都重新检查，拒绝内网和本机地址。SVG 只保留图形、渐变和文字，脚本、外部引用、事件属性全部去掉，按保留的内容重新拼出。
- 存在私有存储 `lesson-covers`，每人只能读写自己的文件夹，靠签名链接读取，不公开。课程里记成 `v2:image:<路径>`，放在原来的 `cover_style` 字段；旧版 app 读不懂时会显示原来的颜色和图标，不会坏。数据库约束保证只能指向本人这门课文件夹里的文件。
- 这个工具还没有自己的界面，和 `update_lesson` 一样由 AI 直接调用，宿主会让用户批准。
- 预设封面同步成 app 的全集：12 种颜色、14 个知识图标、8 个语言符号。之前 MCP 和数据库只认 6 种颜色和 7 个图标。
- app：封面组件能显示图片和 SVG，加载时先显示颜色和图标；课程设置里可以上传照片，方形裁剪框，可以放大缩小（短边始终占满）、拖动，保存时才上传，替换或删课时删掉旧图。

模拟器（iPhone 17 Pro，iOS 26.1，测试账号）里验证过裁剪：短边占满裁剪框，最小缩放停在短边刚好占满，拖动到边缘就停，放大以框中心为准，裁出的预览和框里一致；改选颜色会换回颜色封面。没有按保存（使用中的数据库还没有存储桶）。

还没验证：ChatGPT 自己生成的图能不能通过文件参数传给工具（官方文档只写了用户上传的文件）；保存上传的封面和列表里显示图片封面；上线前需要把迁移 `20261201100000_add_lesson_cover_images.sql` 应用到生产库。

本地查看：启动 `mcp-views` 预览配置，打开 `/preview/mcp-views/`。那是一个模拟宿主，数据是假的，颜色只是近似值，不代表 Claude 或 ChatGPT 的真实样子。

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

- 界面和工具返回里不能出现价格、订阅或升级引导，也不能链接到结账页。MemQ 有 Pro 订阅，如果通过 MCP 建课会碰到免费额度，提示文案要另写。2026-11-24 查过数据库迁移：课程、卡片和题目上没有按订阅限制的策略或触发器，MCP 的建课函数里也没有额度检查，所以目前不会碰到。以后如果给这三张表加额度，要回来看这一条。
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

1. 普通 ChatGPT 套餐能否使用带写入功能的插件。2026-11-24 查到的情况见第 3 节：四个个人套餐都能用插件，写入有批准卡片。但没有哪一页按套餐写明写入是否可用，仍需实测。
2. 上架前怎么在 ChatGPT 里实测。官方两页互相矛盾：定价页写 Plus 和 Pro 有"Create & share Plugins"和"Developer mode (beta)"；自定义 MCP 的帮助页写完整功能只给 Business、Enterprise、Edu，Pro 只读，没有提 Plus。入口在 chatgpt.com/plugins 页面右上角的 Add 菜单里，不在设置里，2026-11-14 那次看的是设置页。2026-11-24 在 River 的 Plus 账号上实际看过：Add 菜单有 Create plugin、Upload plugin archive、Add custom MCP server 三项，Add custom MCP server 的表单能打开，要填名称、服务地址和 OAuth，底部按钮是 Create as a plugin。表单上没有写只读之类的限制。当时没有填写也没有提交，所以 Plus 下写入工具能否真的被调用、界面能否显示，还要等有了可访问的服务地址再测。另有一条不需要 ChatGPT 套餐的路：platform.openai.com 的 API Playground 可以接入 MCP 服务并看原始日志，但它不显示界面。
3. ChatGPT 全屏时是否提供关闭按钮。如果不提供，要按宿主分别处理。
4. 界面按钮触发删除时，宿主会不会再弹一次自己的确认。
5. Claude 手机端能否用"/"。
6. app 里删除卡片的现成文案。
7. 卡片超过四五张时，更新题目的流程需要全屏列表，还没有画。
8. 画布上的草图没有在真实宿主里渲染过，宿主的底色和字体是近似值。
9. Claude 连接器列表里的图标从哪里来。2026-12-01 实测：服务端在 `serverInfo.icons` 声明的图标（已做，128px PNG 内嵌）只用在全屏或侧栏界面的标题栏和 Artifacts 页，列表里显示的是"连接器的图标"。测试地址在 `trycloudflare.com` 下，列表显示的是 Cloudflare 的图标；broker 已经在自己的 `/favicon.ico`、`/favicon.png` 和首页提供 MemQ 图标，但重新添加连接器后 Claude 没有向这个地址请求过图标，说明它按域名从别处取。所以上线时连接器地址必须在 MemQ 自己的域名下，并且该域名的网站要提供 MemQ 图标；能否显示要等有了正式域名才能确认。
10. Claude 什么时候重新拿工具列表和界面页面。2026-12-01 实测：连接之后，Claude 在新对话里直接调用工具，不再请求工具列表，也不再读取界面页面，而是用连接时保存的那一份，所以之后改的界面它看不到；服务端已经声明不缓存（ttlMs 0），没有用。重新添加连接器后才会拿新的。上线后的含义：用户可能长时间看到旧版界面，所以每一版都要能单独使用，而且工具结果的格式变化时，旧版界面也要能画出来。服务端已让任何旧版本的页面地址都返回当前页面。Claude 是否会隔一段时间自己刷新，未知。
11. 网站页对 broker 静默通过是否被 Supabase 允许。不允许的话，"只同意一次"要换一种做法。
12. Claude 每次重新添加连接器是否注册成新客户端。如果是，系统认不出是同一个应用，替换不会发生。

读现有代码时发现的（2026-11-24）：

1. broker 用的 OAuth 库在接口说明里写明，跳去第三方登录这一步"只能在同意之后调用"。"先登录、再同意"和它的顺序相反，所以授权顺序改成了先同意、再登录，见第 6 节。
2. 代码里没有可以上线的授权路径。带撤销协调器的那条路被限制为只能在本地地址运行；另一条路把上游凭据存在最终一致的 KV 里，文档明确说不能给真实用户用。
3. `feature/mcp` 比 `upgrade/expo-sdk-57` 落后 27 个提交，没有导入页和它的"Check and save"，而对话内界面要沿用的正是那套交互。已在 2026-11-24 合并进来。合并时发现主开发分支把工具从 MCP 传输层里拆了出来，放在 `supabase/functions/_shared/memqTools.ts`，和 app 内的聊天共用。以后改工具改这个文件；broker 里的两份副本由 `mcp-broker/scripts/sync-tools.mjs` 生成，不要手改。
4. Claude 的插件包要求放在公开的 GitHub 仓库里。skill 和插件包需要一个单独的公开仓库。
5. 写入工具"只有界面能调用"是通过界面扩展的元数据声明的。不支持界面的应用会忽略这个声明，写入工具对模型仍然可见，所以退路不需要另写一套工具。未在真实宿主里验证。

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
