import type {
  ActiveQualityInfo,
  AudioQualityPref,
  BiliFavFolder,
  BiliSearchItem,
  PlayUrlResult,
  PlaylistSource,
  Song,
} from './types';
import { parseSourceUrl } from './parser';
import { getBiliUserInfo, signWbiParams } from './wbi';

const DEFAULT_HEADERS: Record<string, string> = {
  Accept: 'application/json, text/plain, */*',
};

export function normalizeHttps(url?: string): string {
  if (!url) return '';
  if (url.startsWith('//')) return `https:${url}`;
  return url.replace(/^http:\/\//i, 'https://');
}

export function stripHtmlTags(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function parseDurationString(raw: string | number | undefined): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.floor(raw));
  if (!raw || typeof raw !== 'string') return 0;
  const parts = raw.split(':').map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

async function fetchJson<T>(url: string, withCredentials = true): Promise<T> {
  const resp = await fetch(url, {
    credentials: withCredentials ? 'include' : 'omit',
    headers: DEFAULT_HEADERS,
  });
  const contentType = resp.headers.get('content-type') || '';
  const body = await resp.text();
  if (!contentType.includes('application/json') && !body.trim().startsWith('{')) {
    throw new Error(`Unexpected response from Bilibili (${resp.status}): ${body.slice(0, 120)}`);
  }
  const parsed = JSON.parse(body) as { code?: number; message?: string; msg?: string } & T;
  if (typeof parsed.code === 'number' && parsed.code !== 0) {
    throw new Error(parsed.message || parsed.msg || `Bilibili API error ${parsed.code}`);
  }
  return parsed;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const runners = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

// ---------- High-Quality Audio Stream Selection & Caching ----------

export interface DashStreamRaw {
  id?: number;
  baseUrl?: string;
  base_url?: string;
  backupUrl?: string[];
  backup_url?: string[];
  bandwidth?: number;
  codecs?: string;
}

export interface DashPlayData {
  dash?: {
    audio?: DashStreamRaw[];
    flac?: { display?: boolean; audio?: DashStreamRaw | null } | null;
    dolby?: { type?: number; audio?: DashStreamRaw[] | null } | null;
  };
}

interface StreamCandidate {
  urls: string[];
  quality: ActiveQualityInfo;
}

const STREAM_LABELS: Record<number, { label: string; defaultBitrate: number }> = {
  30251: { label: 'Hi-Res FLAC', defaultBitrate: 1411 },
  30250: { label: 'Dolby Atmos', defaultBitrate: 512 },
  30280: { label: '192K 高品质', defaultBitrate: 192 },
  30232: { label: '132K 标准', defaultBitrate: 132 },
  30216: { label: '64K 省流', defaultBitrate: 64 },
};

function collectUrls(s: DashStreamRaw): string[] {
  const raw = [
    s.baseUrl,
    s.base_url,
    ...(s.backupUrl || []),
    ...(s.backup_url || []),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (!item) continue;
    const https = normalizeHttps(item);
    if (!seen.has(https)) {
      seen.add(https);
      out.push(https);
    }
  }
  return out;
}

function buildStreamCandidate(s: DashStreamRaw, forceFlac = false): StreamCandidate | null {
  const urls = collectUrls(s);
  if (urls.length === 0) return null;
  const id = Number(s.id || (forceFlac ? 30251 : 30280));
  const codec = String(s.codecs || (forceFlac ? 'flac' : 'mp4a.40.2'));
  const isHiRes = forceFlac || id === 30251 || codec.toLowerCase().includes('flac');
  const meta = STREAM_LABELS[id];
  const bitrateKbps = s.bandwidth
    ? Math.round(Number(s.bandwidth) / 1000)
    : meta?.defaultBitrate || 192;

  return {
    urls,
    quality: {
      id,
      label: meta?.label || (isHiRes ? 'Hi-Res FLAC' : `${bitrateKbps}K`),
      codec,
      bitrateKbps,
      ext: isHiRes ? 'flac' : 'm4a',
      isHiRes,
    },
  };
}

export function selectBestAudioStream(
  data: DashPlayData,
  pref: AudioQualityPref = 'auto',
): PlayUrlResult {
  const candidates: StreamCandidate[] = [];

  if (data.dash?.flac?.audio) {
    const c = buildStreamCandidate(data.dash.flac.audio, true);
    if (c) candidates.push(c);
  }

  const audioList = [...(data.dash?.audio || [])].sort(
    (a, b) => Number(b.bandwidth || b.id || 0) - Number(a.bandwidth || a.id || 0),
  );

  for (const s of audioList) {
    const c = buildStreamCandidate(s, false);
    if (c) candidates.push(c);
  }

  if (candidates.length === 0) {
    throw new Error('No playable audio stream returned by Bilibili');
  }

  // Deduplicate by quality id keeping highest bandwidth per id
  const uniqueQualities: ActiveQualityInfo[] = [];
  const seenQuality = new Set<number>();
  for (const c of candidates) {
    if (!seenQuality.has(c.quality.id)) {
      seenQuality.add(c.quality.id);
      uniqueQualities.push(c.quality);
    }
  }

  let primaryIndex = 0;
  if (pref === 'auto' || pref === 'flac') {
    const flacIdx = candidates.findIndex((c) => c.quality.isHiRes);
    if (flacIdx >= 0) {
      primaryIndex = flacIdx;
    } else {
      const mp4aIdx = candidates.findIndex((c) => c.quality.codec.includes('mp4a'));
      primaryIndex = mp4aIdx >= 0 ? mp4aIdx : 0;
    }
  } else if (pref === 'high') {
    const idx =
      candidates.findIndex((c) => !c.quality.isHiRes && c.quality.id >= 30280) ??
      candidates.findIndex((c) => !c.quality.isHiRes);
    primaryIndex = idx >= 0 ? idx : 0;
  } else if (pref === 'medium') {
    const idx = candidates.findIndex((c) => c.quality.id === 30232);
    primaryIndex = idx >= 0 ? idx : Math.min(1, candidates.length - 1);
  } else if (pref === 'low') {
    primaryIndex = candidates.length - 1;
  }

  const primary = candidates[primaryIndex];
  const orderedUrls: string[] = [...primary.urls];
  const seen = new Set(orderedUrls);

  // Append fallback URLs from other streams (preferring standard AAC so browser can always decode)
  for (let i = 0; i < candidates.length; i++) {
    if (i === primaryIndex) continue;
    for (const u of candidates[i].urls) {
      if (!seen.has(u)) {
        seen.add(u);
        orderedUrls.push(u);
      }
    }
  }

  return {
    urls: orderedUrls,
    quality: primary.quality,
    allQualities: uniqueQualities,
  };
}

interface PlayUrlCacheEntry {
  result: PlayUrlResult;
  expiresAt: number;
}

const PLAYURL_TTL_MS = 90 * 60 * 1000;
const playUrlCache = new Map<string, PlayUrlCacheEntry>();
const inflightPlayUrl = new Map<string, Promise<PlayUrlResult>>();

export function invalidatePlayUrlCache(bvid: string, cid: string): void {
  for (const key of playUrlCache.keys()) {
    if (key.startsWith(`${bvid}:${cid}:`)) {
      playUrlCache.delete(key);
    }
  }
}

export async function fetchPlayUrl(
  bvid: string,
  cid: string,
  pref: AudioQualityPref = 'auto',
  forceRefresh = false,
): Promise<PlayUrlResult> {
  const cacheKey = `${bvid}:${cid}:${pref}`;
  if (!forceRefresh) {
    const cached = playUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  } else {
    playUrlCache.delete(cacheKey);
  }

  const existing = inflightPlayUrl.get(cacheKey);
  if (existing && !forceRefresh) {
    return existing;
  }

  const task = (async () => {
    let data: DashPlayData | undefined;
    try {
      const signed = await signWbiParams({
        bvid,
        cid,
        fnval: 4048,
        fnver: 0,
        fourk: 1,
        qn: 120,
      });
      const resp = await fetchJson<{ data?: DashPlayData }>(
        `https://api.bilibili.com/x/player/wbi/playurl?${signed}`,
      );
      data = resp.data;
    } catch {
      // Fallback to unsigned legacy endpoint
      const resp = await fetchJson<{ data?: DashPlayData }>(
        `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(bvid)}&cid=${encodeURIComponent(cid)}&fnval=4048&fnver=0&fourk=1&qn=120`,
      );
      data = resp.data;
    }

    if (!data) {
      throw new Error('Empty playurl response');
    }

    const result = selectBestAudioStream(data, pref);
    playUrlCache.set(cacheKey, {
      result,
      expiresAt: Date.now() + PLAYURL_TTL_MS,
    });
    return result;
  })();

  inflightPlayUrl.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightPlayUrl.delete(cacheKey);
  }
}

// ---------- Video, Search, Fav, Series, Collection ----------

interface VideoViewResponse {
  data?: {
    bvid: string;
    aid: number;
    title: string;
    pic: string;
    duration?: number;
    cid: number;
    owner?: { name?: string; mid?: number };
    pages?: Array<{
      cid: number;
      page: number;
      part: string;
      duration?: number;
    }>;
  };
}

function mapViewDataToSongs(data: NonNullable<VideoViewResponse['data']>): Song[] {
  const bvid = data.bvid;
  const singer = String(data.owner?.name || '未知 UP 主');
  const singerId = data.owner?.mid ?? '';
  const cover = normalizeHttps(data.pic);
  const pages = Array.isArray(data.pages) ? data.pages : [];

  if (pages.length <= 1) {
    const cid = String(pages[0]?.cid || data.cid || '');
    if (!cid) return [];
    return [
      {
        id: cid,
        bvid,
        cid,
        name: String(data.title || bvid),
        singer,
        singerId,
        cover,
        duration: Number(pages[0]?.duration || data.duration || 0),
        page: 1,
      },
    ];
  }

  return pages
    .map((p) => {
      const cid = String(p.cid || '');
      if (!cid) return null;
      return {
        id: cid,
        bvid,
        cid,
        name: String(p.part || data.title || bvid),
        singer,
        singerId,
        cover,
        duration: Number(p.duration || 0),
        page: p.page,
      } satisfies Song;
    })
    .filter(Boolean) as Song[];
}

export async function fetchVideoSongs(bvidOrAid: string, isAid = false): Promise<Song[]> {
  const param = isAid
    ? `aid=${encodeURIComponent(bvidOrAid)}`
    : `bvid=${encodeURIComponent(bvidOrAid)}`;
  const resp = await fetchJson<VideoViewResponse>(
    `https://api.bilibili.com/x/web-interface/view?${param}`,
  );
  if (!resp.data) return [];
  return mapViewDataToSongs(resp.data);
}

export async function resolveShortLink(shortUrl: string) {
  const resp = await fetch(shortUrl, {
    redirect: 'follow',
    credentials: 'omit',
  });
  const finalUrl = resp.url;
  const parsed = parseSourceUrl(finalUrl);
  if (parsed && parsed.type !== 'shortlink') {
    return parsed;
  }
  const html = await resp.text();
  const canonical = html.match(/https?:\/\/(?:www|space|m)\.bilibili\.com\/[^\s"'<>]+/i)?.[0];
  if (canonical) {
    const fromHtml = parseSourceUrl(canonical);
    if (fromHtml && fromHtml.type !== 'shortlink') {
      return fromHtml;
    }
  }
  throw new Error('无法解析该短链接');
}

export async function searchBilibiliVideos(
  keyword: string,
  page = 1,
): Promise<{ items: BiliSearchItem[]; numPages: number }> {
  const query = await signWbiParams({
    search_type: 'video',
    keyword,
    page,
    page_size: 20,
    order: 'totalrank',
  });
  const resp = await fetchJson<{
    data?: {
      numPages?: number;
      result?: Array<{
        bvid?: string;
        aid?: number;
        title?: string;
        author?: string;
        mid?: number;
        pic?: string;
        duration?: string;
        play?: number;
      }>;
    };
  }>(`https://api.bilibili.com/x/web-interface/wbi/search/type?${query}`);

  const list = resp.data?.result || [];
  const items: BiliSearchItem[] = list
    .filter((item) => Boolean(item.bvid))
    .map((item) => ({
      bvid: String(item.bvid),
      aid: Number(item.aid || 0),
      title: stripHtmlTags(String(item.title || '')),
      author: String(item.author || '未知 UP 主'),
      mid: Number(item.mid || 0),
      pic: normalizeHttps(item.pic),
      duration: parseDurationString(item.duration),
      play: Number(item.play || 0),
    }));

  return {
    items,
    numPages: Number(resp.data?.numPages || 1),
  };
}

interface FavListResponse {
  data?: {
    info?: { title?: string; media_count?: number };
    medias?: Array<{
      bvid?: string;
      title?: string;
      cover?: string;
      duration?: number;
      page?: number;
      upper?: { name?: string; mid?: number };
      ugc?: { first_cid?: number };
    }>;
  };
}

export async function fetchFavSongs(
  fid: string,
  onProgress?: (processed: number, total: number) => void,
): Promise<{ title: string; songs: Song[] }> {
  const firstPage = await fetchJson<FavListResponse>(
    `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${encodeURIComponent(fid)}&pn=1&ps=20&keyword=&order=mtime&type=0&tid=0&platform=web&jsonp=jsonp`,
  );
  const title = firstPage.data?.info?.title || `收藏夹 ${fid}`;
  const totalCount = Number(firstPage.data?.info?.media_count || 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / 20));

  const pageNumbers = Array.from({ length: Math.max(0, totalPages - 1) }, (_, idx) => idx + 2);
  const restPages = await mapWithConcurrency(pageNumbers, 4, (pn) =>
    fetchJson<FavListResponse>(
      `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${encodeURIComponent(fid)}&pn=${pn}&ps=20&keyword=&order=mtime&type=0&tid=0&platform=web&jsonp=jsonp`,
    ),
  );

  const allMedias = [firstPage, ...restPages].flatMap((p) => p.data?.medias || []);
  const total = allMedias.length;
  let processed = 0;

  const songGroups = await mapWithConcurrency(allMedias, 5, async (m) => {
    const bvid = String(m.bvid || '');
    if (!bvid) {
      processed += 1;
      onProgress?.(processed, total);
      return [] as Song[];
    }
    // Fast path: single-P video with first_cid already present — skips an extra /view request!
    if ((m.page ?? 1) === 1 && m.ugc?.first_cid) {
      const cid = String(m.ugc.first_cid);
      processed += 1;
      onProgress?.(processed, total);
      return [
        {
          id: cid,
          bvid,
          cid,
          name: String(m.title || bvid),
          singer: String(m.upper?.name || '未知 UP 主'),
          singerId: m.upper?.mid ?? '',
          cover: normalizeHttps(m.cover),
          duration: Number(m.duration || 0),
          page: 1,
        } satisfies Song,
      ];
    }

    const songs = await fetchVideoSongs(bvid).catch(() => [] as Song[]);
    processed += 1;
    onProgress?.(processed, total);
    return songs;
  });

  return { title, songs: songGroups.flat() };
}

interface SeriesResponse {
  data?: {
    archives?: Array<{ bvid?: string; title?: string }>;
    page?: { num?: number; size?: number; total?: number };
  };
}

export async function fetchSeriesSongs(
  mid: string,
  sid: string,
  onProgress?: (processed: number, total: number) => void,
): Promise<{ title: string; songs: Song[] }> {
  const bvids: string[] = [];
  let pn = 1;
  while (true) {
    const resp = await fetchJson<SeriesResponse>(
      `https://api.bilibili.com/x/series/archives?mid=${encodeURIComponent(mid)}&series_id=${encodeURIComponent(sid)}&only_normal=true&sort=desc&pn=${pn}&ps=30`,
    );
    const archives = resp.data?.archives || [];
    for (const a of archives) {
      if (a.bvid) bvids.push(String(a.bvid));
    }
    const total = Number(resp.data?.page?.total || 0);
    if (archives.length < 30 || (total > 0 && bvids.length >= total) || pn >= 25) {
      break;
    }
    pn += 1;
  }

  const uniqueBvids = Array.from(new Set(bvids));
  let processed = 0;
  const groups = await mapWithConcurrency(uniqueBvids, 5, async (bvid) => {
    const songs = await fetchVideoSongs(bvid).catch(() => [] as Song[]);
    processed += 1;
    onProgress?.(processed, uniqueBvids.length);
    return songs;
  });

  return {
    title: `合集列表 ${sid}`,
    songs: groups.flat(),
  };
}

interface CollectionResponse {
  data?: {
    meta?: { name?: string; total?: number };
    page?: { page_size?: number };
    archives?: Array<{ bvid?: string }>;
  };
}

export async function fetchCollectionSongs(
  mid: string,
  sid: string,
  onProgress?: (processed: number, total: number) => void,
): Promise<{ title: string; songs: Song[] }> {
  const first = await fetchJson<CollectionResponse>(
    `https://api.bilibili.com/x/polymer/web-space/seasons_archives_list?mid=${encodeURIComponent(mid)}&season_id=${encodeURIComponent(sid)}&sort_reverse=false&page_num=1&page_size=30`,
  );
  const title = first.data?.meta?.name || `合集 ${sid}`;
  const totalCount = Number(first.data?.meta?.total || 0);
  const pageSize = Number(first.data?.page?.page_size || 30);
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const pageNumbers = Array.from({ length: Math.max(0, totalPages - 1) }, (_, idx) => idx + 2);
  const rest = await mapWithConcurrency(pageNumbers, 4, (pn) =>
    fetchJson<CollectionResponse>(
      `https://api.bilibili.com/x/polymer/web-space/seasons_archives_list?mid=${encodeURIComponent(mid)}&season_id=${encodeURIComponent(sid)}&sort_reverse=false&page_num=${pn}&page_size=${pageSize}`,
    ),
  );

  const bvids = Array.from(
    new Set(
      [first, ...rest]
        .flatMap((r) => r.data?.archives || [])
        .map((a) => String(a.bvid || ''))
        .filter(Boolean),
    ),
  );

  let processed = 0;
  const groups = await mapWithConcurrency(bvids, 5, async (bvid) => {
    const songs = await fetchVideoSongs(bvid).catch(() => [] as Song[]);
    processed += 1;
    onProgress?.(processed, bvids.length);
    return songs;
  });

  return { title, songs: groups.flat() };
}

export async function fetchSongsBySource(
  source: PlaylistSource,
  onProgress?: (processed: number, total: number) => void,
): Promise<{ title: string; songs: Song[] }> {
  if (source.type === 'bvid' && source.bvid) {
    const songs = await fetchVideoSongs(source.bvid);
    onProgress?.(1, 1);
    return { title: songs[0]?.name || source.bvid, songs };
  }
  if (source.type === 'fav' && source.mid) {
    return fetchFavSongs(source.mid, onProgress);
  }
  if (source.type === 'series' && source.mid && source.sid) {
    return fetchSeriesSongs(source.mid, source.sid, onProgress);
  }
  if (source.type === 'collection' && source.mid && source.sid) {
    return fetchCollectionSongs(source.mid, source.sid, onProgress);
  }
  return { title: '未知来源', songs: [] };
}

export async function fetchMyBiliFavFolders(): Promise<BiliFavFolder[]> {
  const user = await getBiliUserInfo();
  if (!user.isLogin || !user.mid) return [];

  const resp = await fetchJson<{
    data?: {
      list?: Array<{
        id: number;
        fid: number;
        mid: number;
        title: string;
        media_count: number;
        cover?: string;
      }>;
    };
  }>(`https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=${user.mid}`);

  return (resp.data?.list || []).map((f) => ({
    id: f.id,
    fid: f.fid,
    mid: f.mid,
    title: f.title,
    mediaCount: f.media_count,
    cover: normalizeHttps(f.cover),
  }));
}
