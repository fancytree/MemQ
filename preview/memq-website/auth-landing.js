// Links in MemQ's account emails (confirm sign-up, confirm a new email) end on
// this page when the app did not say where to go. They arrive with the outcome
// in the address after "#", and on success with a sign-in for that account.
// That sign-in is not used here: it is taken out of the address before anything
// else on the page runs, and the person is told what happened and sent to the app.
(() => {
  const hash = location.hash.slice(1);
  if (!/(^|&)(access_token|error|error_code|message)=/.test(hash)) return;
  const said = new URLSearchParams(hash);
  history.replaceState(null, '', location.pathname + location.search);

  let title = 'Email confirmed';
  let body = 'Open MemQ and sign in.';
  let openApp = true;
  if (said.get('error') || said.get('error_code')) {
    title = said.get('error_code') === 'otp_expired' ? 'This link has expired' : 'This link didn’t work';
    body = 'Open MemQ and ask for a new email.';
  } else if (!said.get('access_token') && said.get('message')) {
    title = 'One more step';
    body = 'Now open the link we sent to your other email address.';
    openApp = false;
  }

  const show = () => {
    const style = document.createElement('style');
    style.textContent = '.auth-landing{position:fixed;inset:0;z-index:20;display:grid;place-items:center;padding:20px;background:#301a5066}'
      + '.auth-landing-card{width:min(100%,420px);background:#fff;border-radius:28px;padding:32px;box-shadow:0 6px 0 #e5dfeb;color:#4b2c78;font-family:Geist,sans-serif}'
      + '.auth-landing-card h2{font:600 34px/1.1 Oswald,sans-serif;letter-spacing:-.02em;margin:0 0 10px}'
      + '.auth-landing-card p{font-size:16px;line-height:1.5;color:#795ba3;margin:0 0 26px}'
      + '.auth-landing-actions{display:flex;gap:10px;flex-wrap:wrap}'
      + '.auth-landing-actions .button{gap:16px;box-shadow:none}.auth-landing-actions .button:active{transform:none}'
      + '.auth-landing-close{min-height:58px;padding:0 22px;border:0;border-radius:40px;background:#f4f1f7;color:#4b2c78;font:700 15px Geist,sans-serif;cursor:pointer}';
    document.head.append(style);
    const veil = document.createElement('div');
    veil.className = 'auth-landing';
    veil.setAttribute('role', 'dialog');
    veil.setAttribute('aria-modal', 'true');
    veil.setAttribute('aria-labelledby', 'auth-landing-title');
    const card = document.createElement('div');
    card.className = 'auth-landing-card';
    const heading = document.createElement('h2');
    heading.id = 'auth-landing-title';
    heading.textContent = title;
    const text = document.createElement('p');
    text.textContent = body;
    const actions = document.createElement('div');
    actions.className = 'auth-landing-actions';
    if (openApp) {
      const open = document.createElement('a');
      open.className = 'button button-dark';
      open.href = 'memq://';
      open.textContent = 'Open MemQ';
      actions.append(open);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'auth-landing-close';
    close.textContent = openApp ? 'Stay here' : 'OK';
    close.addEventListener('click', () => veil.remove());
    actions.append(close);
    card.append(heading, text, actions);
    veil.append(card);
    document.body.append(veil);
    (actions.querySelector('a') || close).focus();
  };
  if (document.body) show();
  else document.addEventListener('DOMContentLoaded', show, { once: true });
})();
