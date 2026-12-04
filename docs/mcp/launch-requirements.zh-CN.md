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
| 删除 | 一次可删多门课或多张卡片：勾选块、一句说明、红色的 Delete | 删除确认对话框的文案 |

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
| `confirm_delete` | 删除前给用户看要删的是什么（2026-12-01 起可以一次多门课或多张卡片） | 不写 |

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

### 第二个界面：编辑卡片（2026-12-01）

`card-edit` 已做好，源文件 `supabase/functions/_shared/views/card-edit.html`。

- 和草图一致：课程封面和"In 课程名"，Term、Definition、Explanation (optional) 三个字段，填好 AI 提议的内容，紫色 Save。保存后只有一行"French press saved in 课程名."，没有 Open the lesson（按 River 对选卡片界面的决定）。
- 原样保存：卡片和 AI 按新内容写的题目一起存（`update_card_with_practice`），不会留下过期题目。
- 用户先改了字再保存：AI 的题目是按它提议的文字写的，不再对得上，所以只存卡片（`update_card`），旧题目暂停，界面写"Its questions are paused until they’re rewritten for the new wording."，并告诉模型去走"更新题目"。
- 界面再次绘制时会重新读这张卡：已经是提议的内容就显示"is up to date"，不会重复保存；保存报错时也先核对，写进去了就不报错。
- 有了这个界面，`update_card` 和 `update_card_with_practice` 对模型隐藏。
- 各界面共用的部分（和宿主通信、样式、课程封面）放在 `views/shared/`，构建时插进每个页面。`card-drafts` 还是自己的一份，以后再改用共用的。
- 课程用图片封面时，这个界面里还显示颜色封面（改课程的界面已经能显示图片，这里以后再换）。

### 第三个界面：批量改课程和封面（2026-12-01）

River 定：卡片和课程的批量编辑都要有，先做课程（包括封面），一个做完再做下一个。`lesson-edits` 已做好，源文件 `supabase/functions/_shared/views/lesson-edits.html`。

- 和选卡片界面同一种交互：每门课是一块可以勾选的卡片，默认全勾，按"Save N lessons"保存勾上的。课程多于 6 门时显示"See all N"，打开全屏。
- 每块只显示会变的东西：改后的封面和名字；改名时下面划掉旧名；改描述时显示新描述，清空描述时划掉旧描述。只换封面的，就只有封面和课程名。
- 封面按 app 的画法：同样的渐变、同样的图标（构建时从 `components/iconArt.ts` 取，不会和 app 不一致）、语言课的文字符号；图片封面显示图片本身，图片加载不出来时显示这门课原本的颜色和图标。
- 保存后一行：保存的课程封面叠在一起，加"3 lessons saved."。没勾的视为不要，不再显示；保存失败的留在列表里，写明哪门没存上，可以重试。界面再次绘制时，已经存好的不再出现，全部存好时显示"These lessons are up to date."。
- 工具：`draft_lesson_edits` 起草（最多 20 门，名字、描述、封面），`update_lessons` 保存，每门单独成功或失败。原来直接保存的 `set_lesson_covers` 去掉了，封面图片也走起草：AI 给的图片（ChatGPT 生成的文件、其他工具的链接、自己画的 SVG）在起草时就下载、检查、存进用户自己的私有文件夹，界面用一小时有效的签名链接显示，用户保存后才成为封面。有一张图用不了，整个草稿不显示，告诉 AI 哪门课的图有什么问题。没被保存的图片，下次给这门课起草时，超过一天的会被清掉。
- 页面可以加载的图片只来自 MemQ 自己的存储地址（MCP Apps 的 `ui.csp.resourceDomains` 和 ChatGPT 的 `openai/widgetCSP`），别的地方都不行。
- 有了这个界面，`update_lessons` 对模型隐藏。`update_lesson` 还留给模型，用来改截止日期和课程类型（宿主会请用户批准）；改名、描述和封面它的说明里要求走起草。
- 起草标成只读：它会把图片放进用户的私有文件夹，但在用户保存前，用户能看到的任何东西都没有变。

界面上的按钮（River 2026-12-01 定）：卡片上的按钮不能有唇边。在对话里，MemQ 的界面本身就是一张卡片，所以所有界面的按钮都改成了扁平的，按下时变暗，不下沉。app 里课程设置封面区的"Upload a photo"也改成扁平的（`<Button flat />`）。

还没验证：在 Claude、ChatGPT 里实际显示（尤其签名链接的图片能不能加载）；ChatGPT 生成的图片能不能通过文件参数传进来。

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
- 解释（River 2026-12-01 定）：每张卡都要有一段解释，一两句、用学习者的语言，讲为什么重要、怎么用、或怎么和容易混的区分，不重复释义。练习时每道题的背面显示的就是这段卡片解释。题目不再单独要解释：原来 AI 写的题目解释存进数据库，但 app 从来不显示。规则写一次（`_shared/cardExplanation.ts`），MCP 工具、app 内聊天、`generate-terms`、`generate-vocab-terms` 共用；`generate-questions`、`generate-vocab-questions` 和 MCP 的题目不再生成解释。
- 注意：两次实测时测试服务用的还是启动时复制的旧工具，上面这些字段说明都还没被 Claude 或 ChatGPT 读到过。

还没在 Claude 里测的：保存失败、手机版 Claude、ChatGPT；补过的两条规则还没在 Claude 里复测。

### 课程封面图（2026-12-01 加）

River 定：封面可以是图片，由用户自己的 AI 生成，能力看各家 AI；app 里也能自己上传并裁剪。

- 原先的工具 `set_lesson_covers` 已由起草加保存代替（见“第三个界面”），下面关于图片的检查不变。图片三种来源：ChatGPT 自己生成的图（`openai/fileParams` 传文件）、AI 接的其他工具给的图片链接（https）、AI 自己写的 SVG（Claude 可以）。
- 服务端自己下载并按文件内容判断类型（PNG、JPEG、WebP、SVG），不超过 2 MB；链接只接受公网 https，每次跳转都重新检查，拒绝内网和本机地址。SVG 只保留图形、渐变和文字，脚本、外部引用、事件属性全部去掉，按保留的内容重新拼出。
- 存在私有存储 `lesson-covers`，每人只能读写自己的文件夹，靠签名链接读取，不公开。课程里记成 `v2:image:<路径>`，放在原来的 `cover_style` 字段；旧版 app 读不懂时会显示原来的颜色和图标，不会坏。数据库约束保证只能指向本人这门课文件夹里的文件。
- 预设封面同步成 app 的全集：12 种颜色、14 个知识图标、8 个语言符号。之前 MCP 和数据库只认 6 种颜色和 7 个图标。
- app：封面组件能显示图片和 SVG，加载时先显示颜色和图标；课程设置里可以上传照片，方形裁剪框，可以放大缩小（短边始终占满）、拖动，保存时才上传，替换或删课时删掉旧图。

模拟器（iPhone 17 Pro，iOS 26.1，测试账号）里验证过裁剪：短边占满裁剪框，最小缩放停在短边刚好占满，拖动到边缘就停，放大以框中心为准，裁出的预览和框里一致；改选颜色会换回颜色封面。没有按保存（使用中的数据库还没有存储桶）。

还没验证：ChatGPT 自己生成的图能不能通过文件参数传给工具（官方文档只写了用户上传的文件）；保存上传的封面和列表里显示图片封面；上线前需要把迁移 `20261201100000_add_lesson_cover_images.sql` 应用到生产库。

本地查看：启动 `mcp-views` 预览配置，打开 `/preview/mcp-views/`。那是一个模拟宿主，数据是假的，颜色只是近似值，不代表 Claude 或 ChatGPT 的真实样子。

### 第四个界面：批量删除（2026-12-01）

River 定：批量删除接在批量改课程之后做。`delete-confirm` 已做好，源文件 `supabase/functions/_shared/views/delete-confirm.html`。

- 和前两个批量界面同一种交互：每门课或每张卡片是一块可以勾选的卡片，默认全勾，红色按钮"Delete N lessons"/"Delete N cards"删勾上的，取消勾选的就留下。多于 6 个时显示"See all N"，打开全屏。只有一个时不显示勾选框，按钮写"Delete lesson"/"Delete card"。
- 课程显示封面和会一起删掉的卡片数（"12 cards"、"No cards"）。卡片显示词条和释义，按所在课程分组，组头是小封面和课程名；卡片可以来自好几门课。
- 按钮上方一句说明，用 app 课程设置里删除对话框的说法："These lessons and their cards will be permanently deleted." 只有一门时用单数，卡片是"These cards will be permanently deleted."。
- 删完一行："3 lessons deleted." 或"<名字> deleted."，并悄悄告诉模型删了哪些、留下了几个。删除报错时留在列表里可以重试，同时重新核对，已经删掉的不再出现。界面再次绘制时也核对，全都不在了就显示"Already deleted."。
- 工具：`confirm_delete` 改成一次最多 20 门课（`lesson_ids`）或 100 张卡片（`card_ids`），两种不能混在一次里。原来一次删一个的 `delete_lesson`、`delete_card` 换成 `delete_lessons`、`delete_cards`，一次删完，返回删掉的和找不到的；别人的课或卡片算找不到，不会删。删课程时，这门课存储里的封面图片（包括没保存的草稿图）一起清掉。
- 有了这个界面，`delete_lessons` 和 `delete_cards` 对模型隐藏；不显示界面的宿主里，模型先问用户，再调用它们。`confirm: true` 参数保留。
- 只在本地预览里验证过（浅色、深色、手机、全屏、失败重试、再次绘制）。两个端到端脚本（`mcp-broker/scripts/test-local-broker.py`、`scripts/test-mcp-oauth.py`）已改成新工具，但本地数据库没开，没有跑。卡片跨课程删除时按所在课程的所有者核对，靠的是 `lessons!inner` 关联查询，这一点也要等本地数据库跑过才算确认。

### 第五个界面：挪卡片和合并课程（2026-12-01）

River 定：做"挪动卡片"，合并课程用它来做，不用"复制再删除"。复制再删除会丢掉学习进度：每张卡的复习阶段、下次复习时间和答题记录都挂在卡片上，删卡片时一起删。挪动只改卡片属于哪门课，卡片还是那一张，进度、答题记录和练习题都跟着走；改所属课程不会让题目过期（题目只在词条、释义、说明或语言信息变了时才过期）。`card-moves` 已做好，源文件 `supabase/functions/_shared/views/card-moves.html`。

- 顶部是目标课程的封面和"Moving to <课程名>"；合并时是"Merging B into A"。
- 每张卡片一块勾选块，默认全勾；目标课程里已经有同名词条的卡片默认不勾，标"Already in this lesson"（和加卡片界面一样）。卡片来自不止一门课时，按来源课程分组，组头写"From <课程名>"。紫色按钮"Move N cards"，多于 6 张时有"See all N"。
- 挪完一行："6 cards moved to A."。合并时下面再问一次要不要删掉 B："B has no cards left." 或 "B still has 1 card. Deleting the lesson deletes it too."，按钮是"Keep it"和红色的"Delete lesson"。删了就写"6 cards moved to A, and B deleted."。
- 挪动失败时可以重试，并重新核对；界面再次绘制时，已经在目标课程里的卡片不再出现，全都挪过去了就显示"Already moved."。
- 工具：`draft_card_moves` 起草，可以给卡片（最多 100 张，可来自多门课），也可以给一整门课（`from_lesson_id`，最多 500 张，用来合并）；`move_cards` 一次最多 500 张，一条语句完成，要么全挪，要么都不挪；别人的卡片算找不到，已经在目标课程里的原样留下。
- 只能在同类课程之间挪：语言课卡片的发音、例句、朗读语言在知识课里没有地方放，反过来知识课卡片在语言课里缺这些信息。不同类的会被拒绝，并说明原因。
- 有了这个界面，`move_cards` 对模型隐藏。合并后删 B 是界面直接调 `delete_lessons`，用户已经在同一个界面里按了红色按钮，不再弹删除确认界面。
- 只在本地预览里验证过（浅色、深色、手机、全屏、失败重试、合并后删除和保留、再次绘制）。数据库里的行级权限要求卡片移到的课程也属于本人，按权限规则应该成立，但要等本地数据库跑过才算确认。

### 第六个界面：批量改卡片（2026-12-01）

River 定的批量编辑第二部分。`card-edits` 已做好，源文件 `supabase/functions/_shared/views/card-edits.html`。一门课里一次改多张卡片；只改一张还是用原来的 `card-edit`，那里可以直接改文字。

- 和批量改课程同一种交互：顶部是课程封面和"In 课程名"，每张卡片一块勾选块，默认全勾，紫色按钮"Save N cards"，多于 6 张时有"See all N"。
- 每块只显示会变的东西：新词条（改名时划掉旧的）；新释义，下面划掉旧释义；新说明写成"Explanation · …"，删掉说明时划掉旧的；语言课改的字段逐行写出，比如"Example · …""Pronunciation · …"（叫法和 app 卡片编辑器一致）。没变的字段不显示。
- 每张卡片连同 AI 按新内容写的题目一起保存，不会留下过期题目。每张单独成功或失败：失败的留在列表里可以重试；起草后卡片在 app 里又被改过的，不能再按这份草稿保存，从列表里拿掉，写"X changed since this edit was written. Ask again for new edits."，也告诉模型。
- 保存后一行："5 cards saved in 课程名."。界面再次绘制时，已经存好的不再出现，全部存好时显示"These cards are up to date."。
- 工具：`draft_card_edits` 起草（一门课，最多 20 张，题目合计最多 100 道），只保留真的变了的字段，语言信息只留不同的那几项，没有变化的卡片去掉；`update_cards_with_practice` 保存，每张卡片走原有的数据库函数（改卡片和换题目在一个事务里），保存前核对草稿时的版本号。不需要新迁移。
- 有了这个界面，`update_cards_with_practice` 对模型隐藏。
- 只在本地预览里验证过（浅色、深色、手机、全屏、知识课、语言课、失败、再次绘制）。

### 第七个界面：更新题目（2026-12-01）

最后一个界面。`question-update` 已做好，源文件 `supabase/functions/_shared/views/question-update.html`。题目跟不上卡片时用：用户在 app 里改了卡片，或卡片从来没有题目。

- 按草图：只列卡片，不显示题目（app 里从不给用户看题目）。顶部是课程封面和"3 cards in 课程名 get new questions."，每张卡片一块（词条和释义，没有勾选框），一个紫色按钮"Save questions"。多于 6 张时有"See all N"，打开全屏列表（第 11 节第 7 条说的全屏列表就是这个）。
- 一次全部保存，要么都存上，要么都不存，和 `replace_card_questions` 一致。
- 保存后一行："New questions saved for 3 cards in 课程名."。
- 界面每次绘制时用 `list_cards_needing_questions` 核对：已经有新题的卡片拿掉；起草后又被改过的卡片也拿掉，写"Moka changed since its questions were written. Ask again for new ones."，并告诉模型重新读。全都处理过了就显示"Every card’s questions are up to date."。保存报错时也核对一遍。
- `draft_question_update` 给界面的课程信息加了封面。

至此七个界面都做好了：`card-drafts`、`card-edit`、`card-edits`、`lesson-edits`、`question-update`、`delete-confirm`、`card-moves`。第八个 `lesson-list` 见下。只在本地预览里验证过。

River 定了（2026-12-01）：`add_practice_questions`（给卡片加题）、`replace_practice_question`（改一道题）、`delete_practice_question`（删一道题）留给模型，不从界面保存。更新题目界面不调用它们；留着它们，用户在练习里发现一道题有错时，可以直接让 AI 改或删这一道。跟 `update_lesson` 一样，由宿主请用户批准每次调用。

### 第八、九个界面：查看课程和课程详情（2026-12-03）

River 在 Claude 里问"把所有咖啡相关的课程列出来"，AI 用 `list_lessons` 读完用文字回答。River 定：查看课程也要有界面，查看全部课程也一样。

- 新工具 `show_lessons`：不传参数显示全部课程（最新的 50 门），传 `lesson_ids` 只显示这几门，按给的顺序。界面是 `lesson-list`。
- `list_lessons` 不画界面，留给 AI 自己读（建课前查重、合并前找课程）。宿主每次调用带界面的工具都会画界面，所以不能给 `list_lessons` 加界面，否则 AI 每次悄悄查一下，对话里就冒出一个列表。
- 每门课沿用 app 课程库的卡片：封面、课程名、描述（两行），下面一行是卡片数（没有卡片写"No cards yet"）和截止日期（"5 days left""Due tomorrow""Ended 30 Nov"，跟 app 同一套说法）。
- 不显示学习进度：连接的权限只到课程、卡片、练习题（第 6 节）。
- 多于 6 门时有"See all N"打开全屏。没有课程时显示"No lessons yet."，并让 AI 提出帮忙建一门。
- 操作（River 2026-12-03 定，同日改）：界面往对话里发消息时，Claude 会先提醒用户"Use caution before running this prompt"。这是 Claude 的保护，不能也不应绕开。所以分开：
  - 不需要 AI 的操作在界面里直接做，先确认再调工具：打开课程（`show_lesson`）、改名和描述（`update_lessons`）、删除课程或卡片（`delete_lessons`、`delete_cards`）、移动卡片（`move_cards`）、合并课程（`draft_card_moves` 找出重复，`move_cards`，再 `delete_lessons`）。做完后界面重新读一遍显示的内容，并告诉 AI 用户做了什么（`ui/update-model-context`，每次带上之前所有的记录，因为宿主只保留最新一条）。
  - 需要 AI 写内容的才发消息：+ Add lesson（`draft_cards` 新课）、+ Add cards（`draft_cards`）、编辑卡片（`draft_card_edit`、`draft_card_edits`，要重写练习题）、换封面（`draft_lesson_edits`，要画图）。发消息时把 lesson_id、card_ids 一起告诉 AI。
- 两个界面是同一个程序（`views/shared/lessons-app.js`）：`lesson-list` 从课程列表开始，`lesson-detail` 从一门课开始，都能来回切换。
- 课程列表：
  - 最上面"+ Add lesson"。每门课左边有勾选框，点课程本身在界面里打开它。
  - 勾选后下方一行：左边是选中的名字或"N lessons"和"Clear"，右边是操作。一门：铅笔（改名）、垃圾桶。两门以上："New covers"（AI）、"Merge"、垃圾桶。
- 一门课（第九个界面 `lesson-detail`，或从列表打开）：
  - 左上"‹ All lessons"回到列表。封面、名称、描述（三行），名称右边是铅笔（改名）和垃圾桶（删除课程）；下面是卡片数和截止日期，再下面"+ Add cards"。
  - 卡片点哪里都是勾选。勾选后：铅笔（编辑卡片，AI）、"Move"、垃圾桶。
  - 卡片显示最新的 200 张；多于 6 张有"See all N"打开全屏。
- 确认画面：
  - 删除：沿用删除界面的格子和 app 自己的说法（"This lesson and its cards will be permanently deleted."），Cancel 和红色的删除按钮。
  - 移动：选一门同类的课（语言课只能移到语言课），Cancel 和 Move。
  - 合并：选留下哪门课；其他课的卡片移进去，它已有的不移，其他课删除。语言课和知识课不能合并。
  - 改名：名称和描述两个输入框，标签旁显示长度（60 和 240，中日韩字符算两个，跟 app 一样），"New cover"交给 AI，Cancel 和 Save。
- 图标和文字（River 2026-12-03 定）：编辑是铅笔，删除是红色垃圾桶，悬停和读屏说出全名；需要说明的保留文字：Add lesson、Add cards、See all N、Merge、Move、New covers。图标按钮和文字按钮一样高（44）。
- 界面在时，AI 不再用文字重复列出课程。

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
6. app 里删除的现成文案。已解决：用课程设置里删除对话框的说法，见第四个界面。
7. 卡片超过四五张时，更新题目的流程需要全屏列表。已做：多于 6 张时有"See all N"，见第七个界面。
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
