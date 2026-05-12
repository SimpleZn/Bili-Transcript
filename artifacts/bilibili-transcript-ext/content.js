(function () {
  'use strict';

  if (document.getElementById('bili-transcript-ext-root')) return;

  function getBvid() {
    const match = location.pathname.match(/\/video\/(BV[a-zA-Z0-9]+)/i);
    return match ? match[1] : null;
  }

  let currentBvid = getBvid();
  if (!currentBvid) return;

  // --- Helpers ---

  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function generateTxt(lines) {
    return lines.map((l) => l.content).join('\n');
  }

  function generateSrt(lines) {
    function srtTime(sec) {
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = Math.floor(sec % 60);
      const ms = Math.floor((sec % 1) * 1000);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
    }
    return lines
      .map((line, i) => `${i + 1}\n${srtTime(line.from)} --> ${srtTime(line.to)}\n${line.content}`)
      .join('\n\n');
  }

  function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function seekVideo(seconds) {
    const video = document.querySelector('video');
    if (video) video.currentTime = seconds;
  }

  // --- Shadow DOM Setup ---

  const host = document.createElement('div');
  host.id = 'bili-transcript-ext-root';
  host.style.cssText = 'all: initial; position: fixed; z-index: 2147483647;';
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; }

    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }

    /* Floating trigger button */
    #trigger {
      position: fixed;
      right: 16px;
      top: 50%;
      transform: translateY(-50%);
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: #fb7299;
      border: none;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 2px 12px rgba(251, 114, 153, 0.45);
      transition: transform 0.2s, box-shadow 0.2s;
      z-index: 2147483646;
      color: #fff;
    }
    #trigger:hover {
      transform: translateY(-50%) scale(1.1);
      box-shadow: 0 4px 18px rgba(251, 114, 153, 0.55);
    }
    #trigger[data-open="true"] {
      background: #e05580;
    }
    #trigger-tooltip {
      position: fixed;
      right: 68px;
      top: 50%;
      transform: translateY(-50%);
      background: rgba(0,0,0,0.75);
      color: #fff;
      font-size: 12px;
      padding: 4px 8px;
      border-radius: 4px;
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.15s;
    }
    #trigger:hover ~ #trigger-tooltip {
      opacity: 1;
    }

    /* Side panel */
    #panel {
      position: fixed;
      top: 0;
      right: 0;
      width: 380px;
      height: 100vh;
      background: #fff;
      border-left: 1px solid #e8e8e8;
      box-shadow: -4px 0 20px rgba(0,0,0,0.1);
      display: flex;
      flex-direction: column;
      transform: translateX(100%);
      transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      z-index: 2147483645;
      overflow: hidden;
    }
    #panel.open {
      transform: translateX(0);
    }

    /* Panel header */
    #panel-header {
      padding: 14px 16px;
      border-bottom: 1px solid #f0f0f0;
      display: flex;
      align-items: center;
      gap: 10px;
      background: #fff;
      flex-shrink: 0;
    }
    #panel-header .logo {
      width: 22px;
      height: 22px;
      color: #fb7299;
      flex-shrink: 0;
    }
    #panel-title {
      flex: 1;
      font-size: 14px;
      font-weight: 600;
      color: #333;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    #close-btn {
      width: 28px;
      height: 28px;
      border: none;
      background: none;
      cursor: pointer;
      color: #999;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 6px;
      flex-shrink: 0;
      transition: background 0.15s, color 0.15s;
    }
    #close-btn:hover {
      background: #f5f5f5;
      color: #333;
    }

    /* Language selector */
    #lang-bar {
      padding: 10px 16px;
      border-bottom: 1px solid #f0f0f0;
      flex-shrink: 0;
      display: none;
    }
    #lang-bar.visible { display: flex; align-items: center; gap: 8px; }
    #lang-label { font-size: 12px; color: #888; white-space: nowrap; }
    #lang-select {
      flex: 1;
      height: 30px;
      border: 1px solid #e0e0e0;
      border-radius: 6px;
      padding: 0 8px;
      font-size: 13px;
      color: #333;
      background: #fafafa;
      cursor: pointer;
      outline: none;
    }
    #lang-select:focus { border-color: #fb7299; }

    /* Action bar */
    #action-bar {
      padding: 10px 16px;
      border-bottom: 1px solid #f0f0f0;
      display: none;
      gap: 6px;
      flex-shrink: 0;
    }
    #action-bar.visible { display: flex; }
    .action-btn {
      flex: 1;
      height: 32px;
      border-radius: 6px;
      border: 1px solid #fb7299;
      cursor: pointer;
      font-size: 12px;
      font-weight: 500;
      transition: background 0.15s, color 0.15s;
      white-space: nowrap;
    }
    .action-btn.primary {
      background: #fb7299;
      color: #fff;
      border-color: #fb7299;
    }
    .action-btn.primary:hover { background: #e05580; }
    .action-btn.secondary {
      background: #fff;
      color: #fb7299;
    }
    .action-btn.secondary:hover { background: #fff0f4; }

    /* Subtitle list */
    #subtitle-list {
      flex: 1;
      overflow-y: auto;
      padding: 8px 0;
    }
    #subtitle-list::-webkit-scrollbar { width: 4px; }
    #subtitle-list::-webkit-scrollbar-track { background: transparent; }
    #subtitle-list::-webkit-scrollbar-thumb { background: #e0e0e0; border-radius: 2px; }

    .subtitle-item {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 8px 16px;
      cursor: pointer;
      transition: background 0.12s;
      border-radius: 0;
    }
    .subtitle-item:hover { background: #fff5f8; }
    .subtitle-item:hover .sub-time { color: #fb7299; }
    .sub-time {
      font-size: 11px;
      font-family: 'SF Mono', 'Consolas', monospace;
      color: #bbb;
      flex-shrink: 0;
      padding-top: 2px;
      min-width: 40px;
      transition: color 0.12s;
    }
    .sub-text {
      font-size: 14px;
      color: #333;
      line-height: 1.5;
    }

    /* State views */
    #state-view {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 32px 24px;
      text-align: center;
    }
    .state-icon { color: #fb7299; }
    .state-title { font-size: 15px; font-weight: 600; color: #333; }
    .state-desc { font-size: 13px; color: #888; line-height: 1.5; }

    .spinner {
      width: 32px;
      height: 32px;
      border: 3px solid #fde0ea;
      border-top-color: #fb7299;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }

    #subtitle-list { display: none; }
    #subtitle-list.visible { display: block; }
  `;
  shadow.appendChild(style);

  // --- Trigger button ---

  const trigger = document.createElement('button');
  trigger.id = 'trigger';
  trigger.setAttribute('aria-label', '字幕提取');
  trigger.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="2"/>
      <path d="M7 15h4M15 15h2M7 11h2M13 11h4"/>
    </svg>`;
  shadow.appendChild(trigger);

  const tooltip = document.createElement('div');
  tooltip.id = 'trigger-tooltip';
  tooltip.textContent = '提取字幕';
  shadow.appendChild(tooltip);

  // --- Side panel ---

  const panel = document.createElement('div');
  panel.id = 'panel';
  panel.setAttribute('role', 'complementary');
  panel.setAttribute('aria-label', '字幕面板');
  panel.innerHTML = `
    <div id="panel-header">
      <svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="2" y="4" width="20" height="16" rx="2"/>
        <path d="M7 15h4M15 15h2M7 11h2M13 11h4"/>
      </svg>
      <span id="panel-title">字幕提取</span>
      <button id="close-btn" aria-label="关闭面板">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" stroke-width="2.5">
          <path d="M18 6L6 18M6 6l12 12"/>
        </svg>
      </button>
    </div>
    <div id="lang-bar">
      <span id="lang-label">语言</span>
      <select id="lang-select" aria-label="字幕语言"></select>
    </div>
    <div id="action-bar">
      <button class="action-btn primary" id="btn-copy">复制全文</button>
      <button class="action-btn secondary" id="btn-txt">下载 TXT</button>
      <button class="action-btn secondary" id="btn-srt">下载 SRT</button>
    </div>
    <div id="state-view">
      <div class="spinner"></div>
      <div class="state-title">正在加载…</div>
    </div>
    <div id="subtitle-list"></div>
  `;
  shadow.appendChild(panel);

  // --- State ---

  let isOpen = false;
  let tracks = [];
  let activeTrackIndex = 0;
  let videoTitle = '字幕';
  let loaded = false;
  let loading = false;

  const $ = (id) => shadow.getElementById(id);

  // --- Render ---

  function renderStateLoading(msg) {
    $('state-view').innerHTML = `
      <div class="spinner"></div>
      <div class="state-title">${msg}</div>`;
    $('state-view').style.display = 'flex';
    $('subtitle-list').classList.remove('visible');
    $('lang-bar').classList.remove('visible');
    $('action-bar').classList.remove('visible');
  }

  function renderStateError(title, desc) {
    $('state-view').innerHTML = `
      <svg class="state-icon" xmlns="http://www.w3.org/2000/svg" width="40" height="40"
        viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="12" cy="12" r="10"/>
        <path d="M12 8v4M12 16h.01"/>
      </svg>
      <div class="state-title">${title}</div>
      <div class="state-desc">${desc}</div>`;
    $('state-view').style.display = 'flex';
    $('subtitle-list').classList.remove('visible');
    $('lang-bar').classList.remove('visible');
    $('action-bar').classList.remove('visible');
  }

  function renderStateEmpty() {
    $('state-view').innerHTML = `
      <svg class="state-icon" xmlns="http://www.w3.org/2000/svg" width="40" height="40"
        viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <rect x="2" y="4" width="20" height="16" rx="2"/>
        <path d="M8 12h8"/>
      </svg>
      <div class="state-title">暂无字幕</div>
      <div class="state-desc">该视频没有可用的字幕轨道</div>`;
    $('state-view').style.display = 'flex';
    $('subtitle-list').classList.remove('visible');
    $('lang-bar').classList.remove('visible');
    $('action-bar').classList.remove('visible');
  }

  function renderSubtitles() {
    const track = tracks[activeTrackIndex];
    if (!track || track.lines.length === 0) {
      renderStateEmpty();
      return;
    }

    $('state-view').style.display = 'none';
    $('action-bar').classList.add('visible');

    const list = $('subtitle-list');
    list.innerHTML = '';
    track.lines.forEach((line) => {
      const item = document.createElement('div');
      item.className = 'subtitle-item';
      item.innerHTML = `
        <span class="sub-time">[${formatTime(line.from)}]</span>
        <span class="sub-text">${escapeHtml(line.content)}</span>`;
      item.addEventListener('click', () => seekVideo(line.from));
      list.appendChild(item);
    });
    list.classList.add('visible');
  }

  function renderTrackSelector() {
    if (tracks.length <= 1) {
      $('lang-bar').classList.remove('visible');
      return;
    }
    const sel = $('lang-select');
    sel.innerHTML = '';
    tracks.forEach((t, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = t.lanDoc || t.lan;
      sel.appendChild(opt);
    });
    sel.value = String(activeTrackIndex);
    $('lang-bar').classList.add('visible');
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // --- Data fetching ---

  function loadSubtitles() {
    if (loading) return;
    const bvid = getBvid() || currentBvid;
    if (!bvid) return;
    loading = true;
    currentBvid = bvid;
    renderStateLoading('正在获取视频信息…');

    chrome.runtime.sendMessage({ type: 'FETCH_VIDEO_INFO', bvid }, (videoInfo) => {
      if (chrome.runtime.lastError || videoInfo?.error) {
        const msg = videoInfo?.error || chrome.runtime.lastError?.message || '未知错误';
        renderStateError('获取视频信息失败', msg);
        loading = false;
        return;
      }

      const title = videoInfo.title || bvid;
      videoTitle = title;
      $('panel-title').textContent = title;

      renderStateLoading('正在加载字幕…');

      chrome.runtime.sendMessage(
        { type: 'FETCH_SUBTITLES', bvid: videoInfo.bvid, cid: String(videoInfo.cid) },
        (subtitlesResult) => {
          loading = false;
          loaded = true;

          if (chrome.runtime.lastError || subtitlesResult?.error) {
            const msg = subtitlesResult?.error || chrome.runtime.lastError?.message || '未知错误';
            renderStateError('获取字幕失败', msg);
            return;
          }

          tracks = subtitlesResult.tracks || [];
          if (tracks.length === 0) {
            renderStateEmpty();
            return;
          }
          activeTrackIndex = 0;
          renderTrackSelector();
          renderSubtitles();
        }
      );
    });
  }

  // --- Panel open/close ---

  function openPanel() {
    isOpen = true;
    panel.classList.add('open');
    trigger.dataset.open = 'true';

    const w = panel.offsetWidth || 380;
    document.body.style.transition = 'margin-right 0.3s cubic-bezier(0.4,0,0.2,1)';
    document.body.style.marginRight = `${w}px`;

    trigger.style.right = `${w + 16}px`;
    tooltip.style.right = `${w + 68}px`;

    if (!loaded && !loading) loadSubtitles();
  }

  function closePanel() {
    isOpen = false;
    panel.classList.remove('open');
    trigger.dataset.open = 'false';
    document.body.style.marginRight = '';
    trigger.style.right = '16px';
    tooltip.style.right = '68px';
  }

  // --- Event listeners ---

  trigger.addEventListener('click', () => {
    isOpen ? closePanel() : openPanel();
  });

  $('close-btn').addEventListener('click', closePanel);

  $('lang-select').addEventListener('change', (e) => {
    activeTrackIndex = parseInt(e.target.value, 10);
    renderSubtitles();
  });

  $('btn-copy').addEventListener('click', () => {
    const track = tracks[activeTrackIndex];
    if (!track) return;
    navigator.clipboard.writeText(generateTxt(track.lines)).then(() => {
      const btn = $('btn-copy');
      const original = btn.textContent;
      btn.textContent = '已复制！';
      setTimeout(() => { btn.textContent = original; }, 1500);
    });
  });

  $('btn-txt').addEventListener('click', () => {
    const track = tracks[activeTrackIndex];
    if (!track) return;
    downloadFile(generateTxt(track.lines), `${videoTitle}.txt`, 'text/plain;charset=utf-8');
  });

  $('btn-srt').addEventListener('click', () => {
    const track = tracks[activeTrackIndex];
    if (!track) return;
    downloadFile(generateSrt(track.lines), `${videoTitle}.srt`, 'text/plain;charset=utf-8');
  });

  // Handle Bilibili SPA navigation (URL changes without full page reload)
  let lastBvid = currentBvid;
  const navObserver = new MutationObserver(() => {
    const newBvid = getBvid();
    if (newBvid && newBvid !== lastBvid) {
      lastBvid = newBvid;
      currentBvid = newBvid;
      loaded = false;
      loading = false;
      tracks = [];
      activeTrackIndex = 0;
      $('panel-title').textContent = '字幕提取';
      $('subtitle-list').innerHTML = '';
      $('subtitle-list').classList.remove('visible');
      $('lang-bar').classList.remove('visible');
      $('action-bar').classList.remove('visible');
      if (isOpen) loadSubtitles();
    }
  });
  navObserver.observe(document.querySelector('title') || document.head, { subtree: true, characterData: true, childList: true });
})();
