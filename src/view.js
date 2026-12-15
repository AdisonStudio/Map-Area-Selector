import { coordinateText } from './export.js';
const $ = id => document.getElementById(id);
export function showStatus(message, kind = 'success') {
  $('status').textContent = message;
  $('status').dataset.kind = kind;
}
function coordinateRow(id, name, point, copy) {
  const row = document.createElement('div');
  row.className = 'coordinate-row';
  const label = document.createElement('span');
  label.className = 'corner-id';
  label.textContent = id;
  const coords = document.createElement('code');
  coords.textContent = coordinateText(point);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-button result-action';
  button.textContent = '複製';
  button.setAttribute('aria-label', `複製${name}`);
  button.addEventListener('click', () => copy(coordinateText(point)));
  row.append(label, coords, button);
  return row;
}
export function render(model, copy) {
  $('result').hidden = false;
  // Same "lat, lon" text as the corners; it pastes straight back into the latitude field or Google Maps search.
  $('center').replaceChildren(coordinateRow('中心', '中心座標', model.input, copy));
  $('corners').replaceChildren(...model.corners.map(p => coordinateRow(p.id, `角點 ${p.id}`, p, copy)));
  const scale = 56 / Math.max(...model.corners.map(p => Math.max(Math.abs(p.east), Math.abs(p.north))));
  const positions = model.corners.map(p => [210 + p.east * scale, 90 - p.north * scale]);
  $('outline').setAttribute('points', positions.map(p => p.join(',')).join(' '));
  const t = model.input.bearing * Math.PI / 180;
  const tip = [210 + Math.sin(t) * 26, 90 - Math.cos(t) * 26];
  const left = [tip[0] - Math.sin(t + .5) * 8, tip[1] + Math.cos(t + .5) * 8];
  const right = [tip[0] - Math.sin(t - .5) * 8, tip[1] + Math.cos(t - .5) * 8];
  $('axis').setAttribute('d', `M210 90 L${tip} M${left} L${tip} L${right}`);
  $('corner-labels').replaceChildren();
  positions.forEach(([x, y], i) => {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    const dx = x - 210, dy = y - 90, radius = Math.hypot(dx, dy);
    text.setAttribute('x', String(x + dx / radius * 13));
    text.setAttribute('y', String(y + dy / radius * 13));
    text.textContent = model.corners[i].id;
    $('corner-labels').append(text);
  });
  const n = value => value.toLocaleString('zh-TW', { maximumFractionDigits: 4 });
  $('summary').textContent = `${n(model.input.length)} × ${n(model.input.width)} m · ${model.input.bearing}° · 投影面積 ${n(model.planarArea / 10000)} ha`;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    $('manual-copy').hidden = true;
    showStatus('已複製。座標順序為緯度、經度。');
  } catch (error) {
    $('manual-copy').hidden = false;
    $('copy-text').value = text;
    $('copy-text').focus();
    $('copy-text').select();
    showStatus(`無法自動複製（${error.message}）。資料已選取，請按 Ctrl+C 或 ⌘C。`, 'error');
  }
}

export function download(text, filename, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  showStatus(`已送出 ${filename} 下載，請在瀏覽器下載清單確認。`);
}
