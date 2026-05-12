import { Router, type IRouter } from "express";
import {
  GetBilibiliVideoInfoQueryParams,
  GetBilibiliSubtitlesQueryParams,
} from "@workspace/api-zod";

const router: IRouter = Router();

const BILIBILI_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Referer: "https://www.bilibili.com",
  Origin: "https://www.bilibili.com",
};

/**
 * Parse a Bilibili input (URL, BV ID, or AV ID) into a BV ID string.
 * Returns null if it cannot be parsed.
 */
function parseBvid(input: string): { bvid?: string; aid?: number } | null {
  const trimmed = input.trim();

  // Full URL: https://www.bilibili.com/video/BVxxxxxx
  const urlBvMatch = trimmed.match(/bilibili\.com\/video\/(BV[a-zA-Z0-9]+)/);
  if (urlBvMatch) return { bvid: urlBvMatch[1] };

  const urlAvMatch = trimmed.match(/bilibili\.com\/video\/av(\d+)/i);
  if (urlAvMatch) return { aid: parseInt(urlAvMatch[1], 10) };

  // Bare BV ID
  const bvMatch = trimmed.match(/^(BV[a-zA-Z0-9]+)$/i);
  if (bvMatch) return { bvid: bvMatch[1] };

  // Bare AV ID: av123456 or just 123456
  const avMatch = trimmed.match(/^(?:av)?(\d+)$/i);
  if (avMatch) return { aid: parseInt(avMatch[1], 10) };

  return null;
}

/** Format seconds into HH:MM:SS or MM:SS */
function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

// GET /api/bilibili/video-info?input=...
router.get("/bilibili/video-info", async (req, res): Promise<void> => {
  const parsed = GetBilibiliVideoInfoQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "缺少必要参数 input" });
    return;
  }

  const parsed_id = parseBvid(parsed.data.input);
  if (!parsed_id) {
    res.status(400).json({ error: "无效的 Bilibili 链接、BV号或AV号" });
    return;
  }

  try {
    let url: string;
    if (parsed_id.bvid) {
      url = `https://api.bilibili.com/x/web-interface/view?bvid=${parsed_id.bvid}`;
    } else {
      url = `https://api.bilibili.com/x/web-interface/view?aid=${parsed_id.aid}`;
    }

    const response = await fetch(url, { headers: BILIBILI_HEADERS });
    const json = (await response.json()) as {
      code: number;
      message: string;
      data?: {
        bvid: string;
        aid: number;
        title: string;
        pic: string;
        owner: { mid: number; name: string };
        duration: number;
        desc: string;
        cid: number;
        pubdate: number;
        stat: { view: number; like: number };
      };
    };

    if (json.code !== 0 || !json.data) {
      const msg = json.code === -404 ? "视频不存在" : json.message || "获取视频信息失败";
      res.status(json.code === -404 ? 404 : 400).json({ error: msg });
      return;
    }

    const d = json.data;
    res.json({
      bvid: d.bvid,
      aid: d.aid,
      title: d.title,
      cover: d.pic,
      author: d.owner.name,
      authorMid: d.owner.mid,
      duration: d.duration,
      description: d.desc || "",
      cid: d.cid,
      pubDate: d.pubdate,
      viewCount: d.stat.view,
      likeCount: d.stat.like,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch Bilibili video info");
    res.status(500).json({ error: "获取视频信息时发生错误，请稍后重试" });
  }
});

// GET /api/bilibili/subtitles?bvid=BVxxx&cid=xxx
router.get("/bilibili/subtitles", async (req, res): Promise<void> => {
  const parsed = GetBilibiliSubtitlesQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "缺少必要参数 bvid 或 cid" });
    return;
  }

  const { bvid, cid, sessdata } = parsed.data;

  try {
    // Build headers — include SESSDATA cookie when provided so Bilibili returns
    // AI-generated subtitles (which require authentication).
    const headers: Record<string, string> = { ...BILIBILI_HEADERS };
    if (sessdata) {
      headers["Cookie"] = `SESSDATA=${encodeURIComponent(sessdata)}`;
    }

    // Step 1: Get player info which contains subtitle list
    const playerUrl = `https://api.bilibili.com/x/player/v2?bvid=${bvid}&cid=${cid}`;
    const playerResp = await fetch(playerUrl, { headers });
    const playerJson = (await playerResp.json()) as {
      code: number;
      message: string;
      data?: {
        subtitle?: {
          subtitles: Array<{
            id: number;
            lan: string;
            lan_doc: string;
            subtitle_url: string;
          }>;
        };
      };
    };

    if (playerJson.code !== 0 || !playerJson.data) {
      res.status(400).json({ error: playerJson.message || "获取字幕列表失败" });
      return;
    }

    const subtitleList = playerJson.data.subtitle?.subtitles ?? [];

    if (subtitleList.length === 0) {
      res.status(404).json({ error: "该视频没有可用字幕" });
      return;
    }

    // Step 2: Fetch each subtitle track content
    const tracks = await Promise.all(
      subtitleList.map(async (sub) => {
        try {
          // Bilibili subtitle URLs start with // (protocol-relative)
          const subtitleUrl = sub.subtitle_url.startsWith("//")
            ? `https:${sub.subtitle_url}`
            : sub.subtitle_url;

          const subResp = await fetch(subtitleUrl, { headers });
          const subJson = (await subResp.json()) as {
            body: Array<{ from: number; to: number; content: string }>;
          };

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
          return {
            id: sub.id,
            lan: sub.lan,
            lanDoc: sub.lan_doc,
            lines: [],
          };
        }
      })
    );

    res.json({
      bvid,
      cid,
      tracks,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch Bilibili subtitles");
    res.status(500).json({ error: "获取字幕时发生错误，请稍后重试" });
  }
});

export default router;
