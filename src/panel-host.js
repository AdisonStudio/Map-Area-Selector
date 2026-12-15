// Serialized by chrome.scripting.executeScript: this function must be self-contained.
export function mountPanel(panelUrl) {
  const stateKey = '__wgs84RectanglePanelV1';
  const existing = globalThis[stateKey];
  if (existing?.host?.isConnected && existing.url === panelUrl) {
    existing.expand();
    return;
  }
  existing?.destroy();
  const host = document.createElement('div');
  host.id = 'wgs84-rectangle-panel-host';
  host.style.cssText = 'all:initial!important;position:fixed!important;top:72px!important;right:20px!important;' +
    'width:min(460px,calc(100vw - 24px))!important;height:min(820px,calc(100dvh - 96px))!important;' +
    'z-index:2147483647!important;display:block!important;color-scheme:light!important;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const frame = document.createElement('iframe');
  frame.src = panelUrl;
  frame.title = '地圖範圍選取座標工具';
  frame.allow = 'clipboard-write';
  frame.style.cssText = 'display:block;width:100%;height:100%;border:0;border-radius:18px;background:white;' +
    'box-shadow:0 12px 48px #13281b44;';
  shadow.append(frame);
  const parsedUrl = new URL(panelUrl);
  const expectedOrigin = `${parsedUrl.protocol}//${parsedUrl.host}`;
  function expand() {
    host.style.setProperty('height', 'min(820px,calc(100dvh - 96px))', 'important');
    frame.contentWindow?.postMessage({ type: 'rectangle:expanded' }, expectedOrigin);
  }
  function destroy() {
    window.removeEventListener('message', onMessage);
    globalThis.__wgs84OverlayV1?.destroy();
    host.remove();
    delete globalThis[stateKey];
  }
  function onMessage(event) {
    if (event.source !== frame.contentWindow || event.origin !== expectedOrigin) return;
    if (event.data?.type === 'rectangle:close') destroy();
    if (event.data?.type === 'rectangle:collapse') host.style.setProperty('height', '64px', 'important');
    if (event.data?.type === 'rectangle:expand') expand();
  }
  window.addEventListener('message', onMessage);
  document.documentElement.append(host);
  globalThis[stateKey] = { host, frame, origin: expectedOrigin, url: panelUrl, expand, destroy };
}
