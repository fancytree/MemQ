// The "Welcome to MemQ" email. Generated from supabase/templates/welcome.html
// (the design source, minus its leading comment); handler_test.ts fails if they drift.

export const WELCOME_SUBJECT = 'Welcome to MemQ';

export const WELCOME_HTML = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>Welcome to MemQ</title>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;700&family=Oswald:wght@600&display=swap" rel="stylesheet">
<style>
  :root { color-scheme: light; supported-color-schemes: light; }
  body { margin: 0; padding: 0; }
  a { color: #6c3cbc; }
  @media (max-width: 560px) {
    .shell { width: 100% !important; }
    .card { padding: 32px 24px 28px !important; }
    .headline { font-size: 34px !important; line-height: 38px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:#fcfced;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Turn what you’re learning into cards that come back right before you’d forget them.&#8202;&#847;&#8202;&#847;&#8202;&#847;&#8202;&#847;&#8202;&#847;&#8202;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fcfced;">
  <tr>
    <td align="center" style="padding:40px 16px 48px;">
      <table role="presentation" class="shell" width="520" cellpadding="0" cellspacing="0" border="0" style="width:520px;max-width:520px;">

        <!-- Wordmark -->
        <tr>
          <td style="padding:0 8px 24px;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:28px;line-height:32px;font-weight:700;letter-spacing:-1.8px;color:#4b2c78;">
            memq<span style="font-size:17px;line-height:17px;vertical-align:top;color:#6c3cbc;letter-spacing:0;">&#10033;</span>
          </td>
        </tr>

        <!-- Card -->
        <tr>
          <td class="card" style="background:#ffffff;border:1px solid #e5dfeb;border-bottom:5px solid #e5dfeb;border-radius:24px;padding:40px 40px 32px;">
            <img src="https://mem-q.vercel.app/img/email-icon.png" width="64" height="64" alt="MemQ" style="display:block;width:64px;height:64px;border:0;border-radius:16px;">

            <h1 class="headline" style="margin:28px 0 0;font-family:Oswald,'Arial Narrow',Arial,sans-serif;font-weight:600;font-size:40px;line-height:44px;letter-spacing:-1.6px;color:#4b2c78;">
              Welcome to MemQ.
            </h1>

            <p style="margin:14px 0 0;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:16px;line-height:24px;color:#4b2c78;">
              Turn anything you&rsquo;re learning into cards. MemQ brings each one back right before you&rsquo;d forget it.
            </p>

            <!-- Button -->
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 0;">
              <tr>
                <td style="background:#6c3cbc;border-bottom:5px solid #4b2c78;border-radius:40px;">
                  <a href="https://apps.apple.com/app/id6757248312" style="display:inline-block;padding:17px 30px;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:40px;">Open MemQ&nbsp;&nbsp;&#8599;</a>
                </td>
              </tr>
            </table>

            <p style="margin:32px 0 0;padding-top:20px;border-top:1px solid #eeeaf2;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:13px;line-height:20px;color:#795ba3;">
              Stuck on something? Reply to this email &mdash; a person reads every one.
            </p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:28px 8px 0;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:12px;line-height:20px;color:#795ba3;">
            MemQ &middot; A little learning, every day.<br>
            <a href="https://mem-q.vercel.app/help-center.html" style="color:#795ba3;">Help</a>&nbsp;&middot;&nbsp;<a href="https://mem-q.vercel.app/privacy-policy.html" style="color:#795ba3;">Privacy</a>&nbsp;&middot;&nbsp;<a href="mailto:support@riverstudio.cc" style="color:#795ba3;">support@riverstudio.cc</a>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>
`;

export const WELCOME_TEXT = `Welcome to MemQ.

Turn anything you're learning into cards. MemQ brings each one back right before you'd forget it.

Open MemQ: https://apps.apple.com/app/id6757248312

Stuck on something? Reply to this email - a person reads every one.

MemQ - A little learning, every day.
Help: https://mem-q.vercel.app/help-center.html
`;
