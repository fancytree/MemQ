# 设置 Supabase Secrets

## 方法 1: 使用 Supabase CLI（推荐）

### 步骤 1: 链接项目
```bash
supabase login
supabase link --project-ref your-project-ref
```

### 步骤 2: 设置 Secrets
```bash
supabase secrets set OPENAI_API_KEY=your_openai_api_key_here
supabase secrets set OPENAI_MODEL=gpt-6-luna  # 可选
```

## 方法 2: 使用 Supabase Dashboard（更简单）

1. 登录 [Supabase Dashboard](https://app.supabase.com)
2. 选择你的项目
3. 进入 **Settings** → **Edge Functions** → **Secrets**
4. 添加以下 secrets：
   - `OPENAI_API_KEY`: 你的 OpenAI API Key
   - `OPENAI_MODEL`: `gpt-6-luna` (可选，默认为 gpt-6-luna)

## 发音（Azure Speech）

`speak` 函数用 Azure 的神经语音给卡片录音，需要两个 secret。不设也不会出错：函数会回答"未配置"，App 继续用手机自带语音。

1. 在 [Azure Portal](https://portal.azure.com) 创建一个 **Speech** 资源，定价层选 **Free F0**（到量即停，不会扣费）。
2. 在资源的 **Keys and Endpoint** 页面复制 KEY 1 和 Location/Region（例如 `eastasia`）。
3. 设置区域（本项目的资源在 `eastus`）：
   ```bash
   supabase secrets set AZURE_SPEECH_REGION=eastus
   ```
4. 设置密钥。先运行脚本，再去 Azure 页面点 KEY 1 的复制图标。脚本会等密钥出现在剪贴板里，向 Azure 验证通过后才写入，全程不显示密钥：
   ```bash
   sh scripts/set-azure-speech-key.sh
   ```
   不要先复制密钥再复制命令：后复制的命令会把剪贴板里的密钥顶掉。

密钥只放在 Supabase secrets 里，不要贴到聊天或代码中。

## 重要安全提示

⚠️ **请立即撤销刚才在聊天中分享的 API Key！**

1. 前往 [OpenAI API Keys](https://platform.openai.com/api-keys)
2. 找到对应的 API Key
3. 点击 "Revoke" 撤销它
4. 创建一个新的 API Key
5. 使用新 Key 设置 Supabase Secret

## 验证设置

部署函数后，可以通过日志验证环境变量是否正确加载：
```bash
supabase functions logs generate-questions
```

