# 自定义邮件发送人配置指南

## 当前配置

| 用途 | 邮箱 |
|------|------|
| 系统邮件（密码重置、注册确认等） | `noreply@riverstudio.cc` |
| 客服联系 | `support@riverstudio.cc` |

**邮件服务**：Zoho Mail (EU)
**DNS 管理**：Namecheap

## Supabase SMTP 配置

Supabase Dashboard → Settings → Authentication → SMTP Settings:

```
Sender Email: noreply@riverstudio.cc
Sender Name: MemQ
Host: smtp.zoho.eu
Port: 587
Username: admin@riverstudio.cc
Password: [Zoho 应用专用密码]
```

> Zoho 邮箱主账号是 `admin@riverstudio.cc`（用 GitHub 登录）；`noreply@` 和 `support@` 都是它的 alias，SMTP 认证一律用主账号。

## Zoho Mail 配置

### 应用专用密码

1. 登录 [Zoho Accounts](https://accounts.zoho.eu/home#security/security_pwd)
2. **Security** → **App Passwords** → **Generate New Password**
3. 应用名称填 `Supabase`，复制生成的密码

### Email Alias

`noreply@riverstudio.cc` 和 `support@riverstudio.cc` 都是 `admin@riverstudio.cc` 的 alias。

## Namecheap DNS 记录

确保以下 DNS 记录存在（Domain List → riverstudio.cc → Advanced DNS）：

**SPF 记录**：
```
Type: TXT
Host: @
Value: v=spf1 include:zoho.eu ~all
```

**DKIM 记录**：
从 Zoho 后台 Settings → Domain → Email Authentication → DKIM 获取。

## 自定义邮件模板

配置 SMTP 后，你还可以自定义邮件模板：

1. 在 Supabase Dashboard 中，进入 **Authentication** > **Email Templates**
2. 选择要自定义的模板：
   - **Confirm signup** - 注册确认邮件
   - **Reset Password** - 密码重置邮件
   - **Magic Link** - 魔法链接邮件
   - **Change Email Address** - 更改邮箱地址邮件
3. 自定义邮件内容，包括：
   - 邮件主题
   - 邮件正文
   - HTML 格式支持
   - 品牌颜色和 Logo

### 邮件模板变量

Supabase 提供以下模板变量：

- `{{ .SiteURL }}` - 网站 URL
- `{{ .ConfirmationURL }}` - 确认链接 URL
- `{{ .TokenHash }}` - 令牌哈希
- `{{ .Email }}` - 用户邮箱
- `{{ .RedirectTo }}` - 重定向 URL

### 密码重置邮件模板

在 Supabase Dashboard → Authentication → Email Templates → Reset Password 中配置：

```html
<h2>Reset Your Password</h2>
<p>Hello,</p>
<p>You requested to reset your MemQ account password. Click the link below to set a new password:</p>
<p>
  <a href="{{ .ConfirmationURL }}?redirect_to=memq://reset-password">
    Reset Password
  </a>
</p>
<p>If you did not request this, please ignore this email.</p>
<p>This link will expire in 24 hours.</p>
<p>— MemQ Team</p>
```

## 测试清单

- [ ] Supabase SMTP 配置完成（noreply@riverstudio.cc）
- [ ] 测试密码重置邮件发送
- [ ] 测试注册确认邮件发送
- [ ] 确认发件人显示为 `MemQ <noreply@riverstudio.cc>`
- [ ] 确认邮件进入收件箱而非垃圾箱
- [ ] Namecheap DNS 中 SPF/DKIM 记录正确

## 邮件模板与订阅欢迎邮件

- 认证邮件模板（注册确认、重置密码、更改邮箱）在 `supabase/templates/`，已装进 Supabase Dashboard → Authentication → Email Templates；主题写在各文件顶部注释里。
- "You're Pro now" 欢迎邮件由 edge function `revenuecat-webhook` 发送：RevenueCat 首次购买事件 → 查用户邮箱 → 经 `smtp.zoho.eu:465` 发出（Edge Functions 不能连 25/587）。
- 它需要的 secrets：`REVENUECAT_WEBHOOK_SECRET`（RevenueCat webhook 的 Authorization 填 `Bearer <secret>`）、`SMTP_PASSWORD`（Zoho 应用专用密码 "MemQ webhook"）。
- 每人只发一次，记录在表 `public.pro_welcome_emails`；删掉某人的行即可让其再收一次。
