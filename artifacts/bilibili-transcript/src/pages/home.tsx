import { useState, useMemo, useEffect } from "react";
import { Search, Copy, Download, FileText, PlayCircle, Loader2, AlertCircle, Eye, Clock, Settings, KeyRound, ExternalLink, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useGetBilibiliVideoInfo, getGetBilibiliVideoInfoQueryKey, useGetBilibiliSubtitles, getGetBilibiliSubtitlesQueryKey } from "@workspace/api-client-react";
import { formatDuration, formatViews, generateSrt, generateTxt } from "@/lib/format";

const SESSDATA_KEY = "bilibili_sessdata";

function getApiErrorMessage(error: unknown): string | undefined {
  if (
    error !== null &&
    typeof error === "object" &&
    "data" in error &&
    error.data !== null &&
    typeof error.data === "object" &&
    "error" in error.data &&
    typeof (error.data as Record<string, unknown>).error === "string"
  ) {
    return (error.data as Record<string, unknown>).error as string;
  }
  return undefined;
}

export default function Home() {
  const { toast } = useToast();
  const [inputValue, setInputValue] = useState("");
  const [submittedInput, setSubmittedInput] = useState("");
  const [selectedTrackId, setSelectedTrackId] = useState<string>("");

  // SESSDATA settings
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sessdataDraft, setSessdataDraft] = useState("");
  const [sessdata, setSessdata] = useState<string>(() => {
    try { return localStorage.getItem(SESSDATA_KEY) ?? ""; } catch { return ""; }
  });

  const handleOpenSettings = () => {
    setSessdataDraft(sessdata);
    setSettingsOpen(true);
  };

  const handleSaveSettings = () => {
    const trimmed = sessdataDraft.trim();
    setSessdata(trimmed);
    try { localStorage.setItem(SESSDATA_KEY, trimmed); } catch { /* ignore */ }
    setSettingsOpen(false);
    toast({ title: trimmed ? "已保存 SESSDATA" : "已清除 SESSDATA", description: trimmed ? "后续字幕请求将携带您的登录凭证" : "将以匿名方式请求字幕" });
    // Trigger a re-fetch if we already have a video loaded
    if (submittedInput && bvid && cid) {
      setSubmittedInput("");
      setTimeout(() => setSubmittedInput(submittedInput), 50);
    }
  };

  const handleSearch = () => {
    if (!inputValue.trim()) return;
    setSubmittedInput(inputValue.trim());
    setSelectedTrackId("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") handleSearch();
  };

  const { 
    data: videoInfo, 
    isLoading: isLoadingVideo, 
    error: videoError,
    isError: isVideoError
  } = useGetBilibiliVideoInfo(
    { input: submittedInput },
    { query: { enabled: !!submittedInput, queryKey: getGetBilibiliVideoInfoQueryKey({ input: submittedInput }), retry: false } }
  );

  const bvid = videoInfo?.bvid;
  const cid = videoInfo?.cid?.toString();

  const subtitleParams = useMemo(() => ({
    bvid: bvid ?? "",
    cid: cid ?? "",
    ...(sessdata ? { sessdata } : {}),
  }), [bvid, cid, sessdata]);

  const {
    data: subtitlesResult,
    isLoading: isLoadingSubtitles,
    error: subtitlesError,
    isError: isSubtitlesError
  } = useGetBilibiliSubtitles(
    subtitleParams,
    {
      query: {
        enabled: !!(bvid && cid),
        queryKey: getGetBilibiliSubtitlesQueryKey(subtitleParams),
        retry: false
      }
    }
  );

  const tracks = subtitlesResult?.tracks || [];
  
  useEffect(() => {
    if (tracks.length > 0 && !selectedTrackId) {
      setSelectedTrackId(tracks[0].id.toString());
    }
  }, [tracks, selectedTrackId]);

  const activeTrack = useMemo(() => {
    return tracks.find(t => t.id.toString() === selectedTrackId) || tracks[0];
  }, [tracks, selectedTrackId]);

  const handleCopyText = () => {
    if (!activeTrack) return;
    navigator.clipboard.writeText(generateTxt(activeTrack.lines)).then(() => {
      toast({ title: "已复制", description: "全文已复制到剪贴板" });
    });
  };

  const handleDownloadTxt = () => {
    if (!activeTrack) return;
    const blob = new Blob([generateTxt(activeTrack.lines)], { type: "text/plain;charset=utf-8" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${videoInfo?.title || "transcript"}.txt` });
    a.click(); URL.revokeObjectURL(a.href);
  };

  const handleDownloadSrt = () => {
    if (!activeTrack) return;
    const blob = new Blob([generateSrt(activeTrack.lines)], { type: "text/plain;charset=utf-8" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${videoInfo?.title || "transcript"}.srt` });
    a.click(); URL.revokeObjectURL(a.href);
  };

  const openVideoAtTime = (time: number) => {
    if (!bvid) return;
    window.open(`https://www.bilibili.com/video/${bvid}?t=${Math.floor(time)}`, "_blank");
  };

  const hasSearchStarted = !!submittedInput;
  const showVideoInfo = !!videoInfo;
  const hasSubtitles = tracks.length > 0;
  const subtitlesFailed = isSubtitlesError || (showVideoInfo && !isLoadingSubtitles && !hasSubtitles);

  return (
    <div className="min-h-[100dvh] w-full bg-background text-foreground selection:bg-primary/20 selection:text-primary">
      <main className="max-w-4xl mx-auto px-4 py-12 md:py-20 flex flex-col gap-8">

        {/* Header */}
        <div className="flex flex-col items-center text-center space-y-4 relative">
          <button
            onClick={handleOpenSettings}
            title="设置 Bilibili 登录凭证"
            className="absolute right-0 top-0 p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
          >
            {sessdata
              ? <CheckCircle2 className="w-5 h-5 text-green-500" />
              : <Settings className="w-5 h-5" />
            }
          </button>
          <div className="inline-flex items-center justify-center p-3 bg-primary/10 rounded-2xl mb-2 text-primary">
            <PlayCircle className="w-10 h-10" />
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-foreground">
            B 站视频<span className="text-primary">字幕提取</span>
          </h1>
          <p className="text-muted-foreground text-lg max-w-lg">
            快速获取 Bilibili 视频的完整字幕文本。支持视频链接、BV 号或 AV 号。
          </p>
        </div>

        {/* Search Bar */}
        <div className="flex flex-col sm:flex-row gap-3 w-full max-w-2xl mx-auto">
          <div className="relative flex-1">
            <Input
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="粘贴 B 站视频链接或 BV 号..."
              className="h-14 pl-4 pr-12 text-lg rounded-xl border-border focus-visible:ring-primary shadow-sm"
              data-testid="input-url"
            />
            {inputValue && (
              <button
                onClick={() => setInputValue("")}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
              >
                ✕
              </button>
            )}
          </div>
          <Button
            onClick={handleSearch}
            disabled={!inputValue.trim() || isLoadingVideo}
            className="h-14 px-8 rounded-xl text-lg font-medium shadow-sm hover-elevate-2 transition-transform"
            data-testid="button-search"
          >
            {isLoadingVideo ? <Loader2 className="w-5 h-5 animate-spin" /> : "提取字幕"}
          </Button>
        </div>

        {/* Error States */}
        {isVideoError && (
          <Alert variant="destructive" className="max-w-2xl mx-auto w-full">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>获取视频信息失败</AlertTitle>
            <AlertDescription>
              {getApiErrorMessage(videoError) || "请检查链接或 BV 号是否正确，或稍后重试。"}
            </AlertDescription>
          </Alert>
        )}

        {isSubtitlesError && showVideoInfo && (
          <Alert variant="destructive" className="max-w-2xl mx-auto w-full">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>获取字幕失败</AlertTitle>
            <AlertDescription>
              {getApiErrorMessage(subtitlesError) || "该视频可能没有提供字幕。"}
            </AlertDescription>
          </Alert>
        )}

        {/* No-subtitles hint: show login prompt when not authenticated */}
        {subtitlesFailed && !sessdata && showVideoInfo && (
          <Alert className="max-w-2xl mx-auto w-full border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30">
            <KeyRound className="h-4 w-4 text-amber-600" />
            <AlertTitle className="text-amber-800 dark:text-amber-200">需要 Bilibili 登录凭证</AlertTitle>
            <AlertDescription className="text-amber-700 dark:text-amber-300">
              大多数视频的 AI 字幕需要登录才能读取。请
              <button onClick={handleOpenSettings} className="underline font-medium mx-1 hover:no-underline">
                配置 SESSDATA
              </button>
              后重新提取。
            </AlertDescription>
          </Alert>
        )}

        {/* Content Area */}
        {hasSearchStarted && !isVideoError && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full animate-in fade-in slide-in-from-bottom-4 duration-500">

            {/* Left Sidebar: Video Info */}
            <div className="lg:col-span-4 flex flex-col gap-6">
              {isLoadingVideo ? (
                <Card className="rounded-2xl border-border/50 shadow-sm overflow-hidden">
                  <Skeleton className="w-full aspect-video" />
                  <CardContent className="p-4 space-y-3">
                    <Skeleton className="h-6 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                    <div className="flex gap-2 pt-2">
                      <Skeleton className="h-4 w-16" />
                      <Skeleton className="h-4 w-16" />
                    </div>
                  </CardContent>
                </Card>
              ) : videoInfo ? (
                <Card className="rounded-2xl border-border/50 shadow-sm overflow-hidden bg-card hover:shadow-md transition-shadow">
                  <div className="relative aspect-video w-full bg-muted overflow-hidden group">
                    <img
                      src={videoInfo.cover.replace("http:", "https:")}
                      alt={videoInfo.title}
                      crossOrigin="anonymous"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-2 py-1 rounded font-mono backdrop-blur-sm">
                      {formatDuration(videoInfo.duration)}
                    </div>
                  </div>
                  <CardContent className="p-5 flex flex-col gap-3">
                    <h3 className="font-semibold text-lg line-clamp-2 leading-snug" title={videoInfo.title}>
                      {videoInfo.title}
                    </h3>
                    <div className="flex items-center text-sm text-muted-foreground">
                      <span className="font-medium text-foreground mr-3">{videoInfo.author}</span>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5" />
                        {formatViews(videoInfo.viewCount)}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(videoInfo.pubDate * 1000).toLocaleDateString()}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {/* Actions & Track Selector */}
              {showVideoInfo && !isLoadingSubtitles && hasSubtitles && (
                <div className="flex flex-col gap-4 sticky top-6">
                  {tracks.length > 1 && (
                    <div className="flex flex-col gap-2">
                      <label className="text-sm font-medium text-muted-foreground">选择语言</label>
                      <Select value={selectedTrackId} onValueChange={setSelectedTrackId}>
                        <SelectTrigger className="w-full h-11 rounded-xl">
                          <SelectValue placeholder="选择字幕语言" />
                        </SelectTrigger>
                        <SelectContent>
                          {tracks.map(t => (
                            <SelectItem key={t.id} value={t.id.toString()}>
                              {t.lanDoc}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    <Button variant="default" onClick={handleCopyText} className="w-full h-11 rounded-xl font-medium justify-start px-4" data-testid="button-copy">
                      <Copy className="w-4 h-4 mr-3 opacity-70" /> 复制全文
                    </Button>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="secondary" onClick={handleDownloadTxt} className="w-full h-11 rounded-xl font-medium" data-testid="button-dl-txt">
                        <FileText className="w-4 h-4 mr-2 opacity-70" /> 下载 TXT
                      </Button>
                      <Button variant="secondary" onClick={handleDownloadSrt} className="w-full h-11 rounded-xl font-medium" data-testid="button-dl-srt">
                        <Download className="w-4 h-4 mr-2 opacity-70" /> 下载 SRT
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Main: Transcript */}
            <div className="lg:col-span-8 flex flex-col h-full">
              {isLoadingSubtitles ? (
                <div className="space-y-4 p-6 rounded-2xl border border-border/50 bg-card/50">
                  <Skeleton className="h-4 w-1/4 mb-6" />
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="flex gap-4">
                      <Skeleton className="h-4 w-12 shrink-0" />
                      <Skeleton className="h-4 w-full" />
                    </div>
                  ))}
                </div>
              ) : showVideoInfo && !hasSubtitles && !isSubtitlesError ? (
                <div className="flex flex-col items-center justify-center p-12 text-center rounded-2xl border border-dashed border-border bg-muted/30">
                  <FileText className="w-12 h-12 text-muted-foreground/50 mb-4" />
                  <p className="text-muted-foreground font-medium mb-1">该视频没有可用的字幕</p>
                  {!sessdata && (
                    <p className="text-sm text-muted-foreground/70">
                      配置{" "}
                      <button onClick={handleOpenSettings} className="underline hover:no-underline text-primary">
                        SESSDATA
                      </button>
                      {" "}后可读取 AI 字幕
                    </p>
                  )}
                </div>
              ) : activeTrack ? (
                <div className="flex-1 bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden flex flex-col h-[600px] lg:h-auto lg:min-h-[600px]">
                  <div className="px-6 py-4 border-b border-border/50 bg-muted/20 flex justify-between items-center">
                    <span className="font-medium text-sm text-muted-foreground">
                      共 {activeTrack.lines.length} 句字幕
                    </span>
                  </div>
                  <div className="flex-1 overflow-y-auto p-4 scroll-smooth">
                    <div className="space-y-1">
                      {activeTrack.lines.map((line, i) => (
                        <div
                          key={i}
                          className="flex gap-4 p-2 rounded-lg hover:bg-muted/50 transition-colors group cursor-pointer"
                          onClick={() => openVideoAtTime(line.from)}
                          title="点击跳转到该时间"
                        >
                          <span className="text-xs font-mono text-primary/70 pt-1 shrink-0 group-hover:text-primary transition-colors">
                            [{formatDuration(line.from)}]
                          </span>
                          <span className="text-foreground/90 text-[15px] leading-relaxed group-hover:text-foreground transition-colors">
                            {line.content}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

          </div>
        )}
      </main>

      {/* Settings Dialog */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-primary" />
              配置 Bilibili 登录凭证
            </DialogTitle>
            <DialogDescription className="text-left space-y-2 pt-1">
              <span className="block">
                大多数视频的 AI 字幕需要您的 Bilibili 账号。填入 <code className="bg-muted px-1 rounded text-xs font-mono">SESSDATA</code> 后即可读取。
              </span>
              <span className="block text-xs">
                获取方式：登录 bilibili.com → F12 开发者工具 → Application → Cookies → 找到 <code className="bg-muted px-1 rounded font-mono">SESSDATA</code> 复制其 Value。
              </span>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium mb-1.5 block">SESSDATA</label>
              <Input
                value={sessdataDraft}
                onChange={(e) => setSessdataDraft(e.target.value)}
                placeholder="粘贴 SESSDATA 值..."
                className="font-mono text-sm"
                type="password"
              />
            </div>

            <a
              href="https://www.bilibili.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
            >
              <ExternalLink className="w-3 h-3" />
              前往 Bilibili 登录
            </a>
          </div>

          <DialogFooter className="flex gap-2 sm:gap-2">
            <Button
              variant="ghost"
              onClick={() => { setSessdataDraft(""); }}
              className="text-muted-foreground"
              disabled={!sessdataDraft}
            >
              清除
            </Button>
            <Button onClick={handleSaveSettings} className="flex-1">
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
