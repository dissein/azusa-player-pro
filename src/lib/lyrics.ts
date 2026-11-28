import type { LyricCandidate, LyricLine } from './types';

export function cleanTitleForLyric(rawTitle: string): string {
  const title = String(rawTitle || '').trim();
  const quoted = title.match(/《([^》]+)》/);
  if (quoted?.[1]) return quoted[1].trim();

  return title
    .replace(/【[^】]*】/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*(?:cover|翻唱|live|mv|pv|off vocal|inst|纯音乐|高清|hi-res|flac)[^)]*\)/gi, ' ')
    .replace(/（[^）]*(?:翻唱|现场|纯享|完整版|高音质)[^）]*）/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || title;
}

function fixLegacyEncoding(raw = ''): string {
  const str = String(raw).replace(/\r\n/g, '\n');
  if (!/[??D???é]/.test(str)) return str;
  try {
    return decodeURIComponent(escape(str));
  } catch {
    return str;
  }
}

const TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

export function parseLrc(lrcText: string, transLrcText?: string): LyricLine[] {
  const parseSingle = (raw: string): Map<number, string> => {
    const lines = new Map<number, string>();
    for (const rawLine of raw.split(/\r?\n/)) {
      const timestamps: number[] = [];
      let match: RegExpExecArray | null;
      TIMESTAMP_RE.lastIndex = 0;
      while ((match = TIMESTAMP_RE.exec(rawLine)) !== null) {
        const min = Number(match[1]);
        const sec = Number(match[2]);
        const fracRaw = match[3] || '0';
        const ms = fracRaw.length === 3 ? Number(fracRaw) : Number(fracRaw.padEnd(2, '0')) * 10;
        timestamps.push(min * 60000 + sec * 1000 + ms);
      }
      if (timestamps.length === 0) continue;
      const content = rawLine.replace(TIMESTAMP_RE, '').trim();
      if (!content) continue;
      for (const ts of timestamps) {
        lines.set(ts, content);
      }
    }
    return lines;
  };

  const mainMap = parseSingle(lrcText || '');
  const transMap = transLrcText ? parseSingle(transLrcText) : new Map<number, string>();

  const result: LyricLine[] = [];
  for (const [timeMs, text] of mainMap.entries()) {
    let trans = transMap.get(timeMs);
    if (!trans && transMap.size > 0) {
      // Match nearest translation line within 400ms tolerance
      for (const [tMs, tText] of transMap.entries()) {
        if (Math.abs(tMs - timeMs) <= 400) {
          trans = tText;
          break;
        }
      }
    }
    result.push({ timeMs, text, trans });
  }

  return result.sort((a, b) => a.timeMs - b.timeMs);
}

export async function searchLyricCandidates(keyword: string): Promise<LyricCandidate[]> {
  const q = keyword.trim();
  if (!q) return [];

  const results: LyricCandidate[] = [];

  // 1. QQ Music Smartbox + Search Fallback
  try {
    const resp = await fetch(
      `https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key=${encodeURIComponent(q)}`,
    );
    const json = (await resp.json()) as {
      data?: { song?: { itemlist?: Array<{ mid: string; name: string; singer: string }> } };
    };
    const items = json.data?.song?.itemlist || [];
    for (const item of items) {
      if (!item.mid) continue;
      results.push({
        id: item.mid,
        source: 'qq',
        title: item.name,
        artist: item.singer,
        label: `[QQ] ${item.name} - ${item.singer}`,
      });
    }
  } catch {
    // ignore and try fallback
  }

  if (results.length === 0) {
    try {
      const resp = await fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          comm: { ct: '19', cv: '1859', uin: '0' },
          req: {
            method: 'DoSearchForQQMusicDesktop',
            module: 'music.search.SearchCgiService',
            param: { grp: 1, num_per_page: 12, page_num: 1, query: q, search_type: 0 },
          },
        }),
      });
      const json = (await resp.json()) as {
        req?: {
          data?: {
            body?: {
              song?: {
                list?: Array<{ mid: string; name: string; singer?: Array<{ name: string }> }>;
              };
            };
          };
        };
      };
      for (const item of json.req?.data?.body?.song?.list || []) {
        if (!item.mid) continue;
        const artist = item.singer?.map((s) => s.name).join('/') || '';
        results.push({
          id: item.mid,
          source: 'qq',
          title: item.name,
          artist,
          label: `[QQ] ${item.name} - ${artist}`,
        });
      }
    } catch {
      // ignore
    }
  }

  // 2. NetEase Cloud Music fallback / supplement
  try {
    const resp = await fetch(
      `https://music.163.com/api/search/get/web?s=${encodeURIComponent(q)}&type=1&limit=8`,
    );
    const json = (await resp.json()) as {
      result?: {
        songs?: Array<{ id: number; name: string; artists?: Array<{ name: string }> }>;
      };
    };
    for (const item of json.result?.songs || []) {
      const artist = item.artists?.map((a) => a.name).join('/') || '';
      results.push({
        id: String(item.id),
        source: 'netease',
        title: item.name,
        artist,
        label: `[网易云] ${item.name} - ${artist}`,
      });
    }
  } catch {
    // ignore
  }

  return results;
}

export async function fetchLyricByCandidate(
  candidate: LyricCandidate,
): Promise<{ lrc: string; transLrc?: string }> {
  if (candidate.source === 'qq') {
    const resp = await fetch(
      `https://i.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${encodeURIComponent(candidate.id)}&g_tk=5381&format=json&inCharset=utf8&outCharset=utf-8&nobase64=1`,
    );
    const json = (await resp.json()) as { lyric?: string; trans?: string };
    return {
      lrc: fixLegacyEncoding(json.lyric || ''),
      transLrc: json.trans ? fixLegacyEncoding(json.trans) : undefined,
    };
  }

  const resp = await fetch(
    `https://music.163.com/api/song/lyric?id=${encodeURIComponent(candidate.id)}&lv=1&tv=1`,
  );
  const json = (await resp.json()) as {
    lrc?: { lyric?: string };
    tlyric?: { lyric?: string };
  };
  return {
    lrc: json.lrc?.lyric || '',
    transLrc: json.tlyric?.lyric || undefined,
  };
}
