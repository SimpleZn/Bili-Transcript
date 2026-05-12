// Extension service workers can set Referer and Origin in fetch() because
// they run in the browser process with declared host_permissions, unlike
// web pages where these controlled headers are silently blocked by browsers.
const BILIBILI_BASE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Referer': 'https://www.bilibili.com',
  'Origin': 'https://www.bilibili.com',
};

/**
 * Reads the user's Bilibili session cookies (SESSDATA, buvid3) using the
 * chrome.cookies API and returns them as a Cookie header string.
 * The user must be logged into Bilibili for SESSDATA to be present.
 */
async function getBilibiliCookieHeader() {
  const cookieNames = ['SESSDATA', 'buvid3', 'bili_jct'];
  const parts = [];
  for (const name of cookieNames) {
    try {
      const cookie = await chrome.cookies.get({ url: 'https://www.bilibili.com', name });
      if (cookie && cookie.value) {
        parts.push(`${name}=${cookie.value}`);
      }
    } catch {
      // Cookie may not exist — continue
    }
  }
  return parts.join('; ');
}

/** Build headers for a Bilibili API request, automatically including session cookies. */
async function buildHeaders() {
  const headers = { ...BILIBILI_BASE_HEADERS };
  const cookieHeader = await getBilibiliCookieHeader();
  if (cookieHeader) {
    headers['Cookie'] = cookieHeader;
  }
  return headers;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'FETCH_VIDEO_INFO') {
    fetchVideoInfo(message.bvid)
      .then(sendResponse)
      .catch((err) => sendResponse({ error: err.message }));
    return true;
  }

  if (message.type === 'FETCH_SUBTITLES') {
    fetchSubtitles(message.bvid, message.cid)
      .then(sendResponse)
      .catch((err) => sendResponse({ error: err.message }));
    return true;
  }
});

async function fetchVideoInfo(bvid) {
  const url = `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`;
  const headers = await buildHeaders();
  const resp = await fetch(url, { headers });
  const json = await resp.json();

  if (json.code !== 0 || !json.data) {
    const msg = json.code === -404 ? '视频不存在' : json.message || '获取视频信息失败';
    throw new Error(msg);
  }

  const d = json.data;
  return {
    bvid: d.bvid,
    title: d.title,
    author: d.owner.name,
    cover: d.pic,
    cid: d.cid,
    duration: d.duration,
  };
}

async function fetchSubtitles(bvid, cid) {
  const headers = await buildHeaders();

  const playerUrl = `https://api.bilibili.com/x/player/v2?bvid=${encodeURIComponent(bvid)}&cid=${encodeURIComponent(cid)}`;
  const playerResp = await fetch(playerUrl, { headers });
  const playerJson = await playerResp.json();

  if (playerJson.code !== 0 || !playerJson.data) {
    throw new Error(playerJson.message || '获取字幕列表失败');
  }

  const subtitleList = playerJson.data.subtitle?.subtitles ?? [];
  if (subtitleList.length === 0) {
    return { tracks: [] };
  }

  const tracks = await Promise.all(
    subtitleList.map(async (sub) => {
      try {
        const subtitleUrl = sub.subtitle_url.startsWith('//')
          ? `https:${sub.subtitle_url}`
          : sub.subtitle_url;
        const subResp = await fetch(subtitleUrl, { headers });
        const subJson = await subResp.json();
        return {
          id: sub.id,
          lan: sub.lan,
          lanDoc: sub.lan_doc,
          lines: (subJson.body ?? []).map((line) => ({
            from: line.from,
            to: line.to,
            content: line.content,
          })),
        };
      } catch {
        return { id: sub.id, lan: sub.lan, lanDoc: sub.lan_doc, lines: [] };
      }
    })
  );

  return { bvid, cid, tracks };
}
