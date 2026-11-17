export function setupPanel() {
  const value = new URL(location.href).searchParams.get('tab');
  const tabId = value !== null && /^\d+$/.test(value) ? Number(value) : null;
  if (window.parent === window || tabId === null || !Number.isSafeInteger(tabId)) return null;
  const $ = id => document.getElementById(id);
  $('panel-bar').hidden = false;
  let collapsed = false;
  let parentOrigin;
  try { parentOrigin = new URL(document.referrer).origin; }
  catch { parentOrigin = '*'; } // Only non-sensitive resize/close signals go to this frame's parent.
  const notify = type => window.parent.postMessage({ type }, parentOrigin);
  function showExpanded() {
    collapsed = false;
    document.body.classList.remove('collapsed');
    $('panel-content').hidden = false;
    $('collapse-panel').textContent = '−';
    $('collapse-panel').setAttribute('aria-label', '收合面板');
    $('collapse-panel').title = '收合面板';
  }
  $('collapse-panel').addEventListener('click', () => {
    if (collapsed) { showExpanded(); notify('rectangle:expand'); return; }
    collapsed = true;
    document.body.classList.add('collapsed');
    $('panel-content').hidden = true;
    $('collapse-panel').textContent = '+';
    $('collapse-panel').setAttribute('aria-label', '展開面板');
    $('collapse-panel').title = '展開面板';
    notify('rectangle:collapse');
  });
  $('close-panel').addEventListener('click', () => notify('rectangle:close'));
  window.addEventListener('message', event => {
    if (event.source !== window.parent || (parentOrigin !== '*' && event.origin !== parentOrigin)) return;
    if (event.data?.type === 'rectangle:expanded') showExpanded();
    if (event.data?.type === 'rectangle:overlay-status' && typeof event.data.text === 'string') {
      $('overlay-status').textContent = event.data.text;
    }
  });
  return tabId;
}
