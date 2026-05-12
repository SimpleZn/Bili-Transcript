import { SubtitleLine } from "@workspace/api-client-react/src/generated/api.schemas";

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function formatViews(count: number): string {
  if (count >= 10000) {
    return `${(count / 10000).toFixed(1)}万`;
  }
  return count.toString();
}

function formatSrtTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
}

export function generateSrt(lines: SubtitleLine[]): string {
  return lines.map((line, index) => {
    return `${index + 1}\n${formatSrtTime(line.from)} --> ${formatSrtTime(line.to)}\n${line.content}\n`;
  }).join("\n");
}

export function generateTxt(lines: SubtitleLine[]): string {
  return lines.map(l => l.content).join("\n");
}
