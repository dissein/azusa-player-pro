import type { PlayUrlResult, Song } from '../../lib/types';

export function formatDuration(seconds: number | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatPlayCount(count: number): string {
  if (!count || count < 0) return '0';
  if (count >= 10000) {
    return `${(count / 10000).toFixed(1)}万`;
  }
  return String(count);
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'azusa_audio';
}

export async function downloadTrackAudio(
  track: Song,
  getPlayUrl: (bvid: string, cid: string) => Promise<PlayUrlResult>,
): Promise<string> {
  const res = await getPlayUrl(track.bvid, track.cid);
  const url = res.urls[0];
  if (!url) throw new Error('无法获取音频流地址');

  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`下载请求失败 (${resp.status})`);
  const blob = await resp.blob();
  const ext = res.quality.ext || 'm4a';
  const filename = `${sanitizeFilename(track.name)}.${ext}`;

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return filename;
}
