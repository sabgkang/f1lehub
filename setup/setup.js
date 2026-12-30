'use strict';
const token = location.hash.slice(1); history.replaceState(null, '', location.pathname);
const form = document.getElementById('form'), value = document.getElementById('value'), status = document.getElementById('status'), label = document.getElementById('label'), button = document.getElementById('submit');
let stage = 'phone';
if (!token) { status.textContent = 'Missing setup token. Open the complete URL printed in the terminal.'; button.disabled = true; }
form.addEventListener('submit', async event => {
  event.preventDefault(); button.disabled = true; status.textContent = 'Contacting Telegram…';
  try {
    const res = await fetch('./api/' + stage, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Setup-Token': token }, body: JSON.stringify({ value: value.value }) });
    const data = await res.json();
    if (!res.ok) { status.textContent = data.error || 'Request failed.'; if (data.stage) stage = data.stage; }
    else { stage = data.stage; value.value = ''; status.textContent = stage === 'code' ? (data.delivery === 'app' ? 'Check the Telegram app on your phone for the code.' : 'Check your Telegram app or phone for the code.') : stage === 'password' ? 'Enter your Telegram two-step verification password.' : 'Login complete. Open the f1lehub home page.'; }
    label.textContent = stage === 'phone' ? 'Phone number (international format)' : stage === 'code' ? 'Telegram verification code' : 'Two-step verification password';
    value.type = stage === 'password' ? 'password' : 'tel'; value.autocomplete = stage === 'password' ? 'current-password' : stage === 'code' ? 'one-time-code' : 'tel';
    button.textContent = stage === 'phone' ? 'Send code' : 'Continue'; form.hidden = stage === 'done';
  } catch { status.textContent = 'Cannot reach the setup service.'; }
  button.disabled = false;
});
