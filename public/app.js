'use strict';
const $ = id => document.getElementById(id);
const name = decodeURIComponent(location.pathname.slice(1));
$('open').addEventListener('submit', e => { e.preventDefault(); location.href = '/' + encodeURIComponent($('name').value); });
async function refresh() {
  const result = await fetch('/api/' + encodeURIComponent(name));
  const data = await result.json();
  $('status').textContent = data.error || '';
  $('upload').hidden = data.status !== 'available';
  $('download').hidden = data.status !== 'ready';
  if (data.status === 'ready') {
    const expiry = data.policy === 'download' ? 'Deleted after download; expires after 7 days.' : 'Expires ' + new Date(data.expiresAt).toLocaleString();
    $('status').textContent = `${data.filename} — ${data.size.toLocaleString()} bytes. ${expiry}`;
    $('download').href = '/download/' + encodeURIComponent(name);
  } else if (data.status === 'uploading') $('status').textContent = 'Upload in progress. Please check again shortly.';
  else if (data.status === 'unavailable') $('status').textContent = 'This exchange is being cleared. Please try again shortly.';
}
if (name) {
  $('open').hidden = true; $('name').value = name; $('box').hidden = false; $('title').textContent = name;
  refresh().catch(() => { $('status').textContent = 'Could not load exchange.'; });
}
$('upload').addEventListener('submit', e => {
  e.preventDefault(); $('file').click();
});
$('file').addEventListener('change', () => {
  const file = $('file').files[0]; if (!file) return;
  $('file').value = '';
  $('progress').value = 0;
  $('send').disabled = true; $('progress').hidden = false; $('status').textContent = 'Uploading…';
  const xhr = new XMLHttpRequest(); xhr.open('PUT', '/' + encodeURIComponent(name));
  xhr.setRequestHeader('X-F1lehub-Filename', encodeURIComponent(file.name));
  xhr.setRequestHeader('X-F1lehub-Expiry', document.querySelector('[name="expiry"]:checked').value);
  xhr.upload.onprogress = event => { if (event.lengthComputable) $('progress').value = 100 * event.loaded / event.total; };
  xhr.upload.onload = () => { $('status').textContent = 'Saving to Telegram…'; };
  xhr.onload = async () => { $('send').disabled = false; $('progress').hidden = true; if (xhr.status === 201) await refresh(); else { try { $('status').textContent = JSON.parse(xhr.responseText).error; } catch { $('status').textContent = 'Upload failed.'; } } };
  xhr.onerror = () => { $('send').disabled = false; $('status').textContent = 'Upload failed or connection lost.'; };
  xhr.send(file);
});
