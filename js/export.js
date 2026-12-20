import { createScreen, playFile } from './player.js';

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** 產生可獨立播放、不連外的單一 HTML 檔。 */
export function buildHtml({ title, meta, base64 }) {
  const bg = meta.light ? '#fff' : '#000';
  return `<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
html, body { margin: 0; height: 100%; background: ${bg}; color: ${meta.light ? '#000' : '#fff'}; }
#screen { position: relative; width: 100%; height: 100%; overflow: hidden; }
</style>
</head>
<body>
<div id="screen" title="點一下暫停或繼續"><noscript>播放需要開啟 JavaScript。</noscript></div>
<script type="text/plain" id="frames">${base64}</script>
<script>
${createScreen.toString()}
${playFile.toString()}
playFile(createScreen, ${JSON.stringify(meta).replace(/</g, '\\u003c')}, document.getElementById('frames').textContent)
  .catch(() => { document.getElementById('screen').textContent = '這個瀏覽器版本太舊，無法播放。請更新後再試。'; });
</script>
</body>
</html>
`;
}
