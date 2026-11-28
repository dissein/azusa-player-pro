export type ParsedInput =
  | { type: 'bvid'; bvid: string }
  | { type: 'aid'; aid: string }
  | { type: 'shortlink'; url: string }
  | { type: 'fav'; mid: string }
  | { type: 'series'; mid: string; sid: string }
  | { type: 'collection'; mid: string; sid: string }
  | { type: 'keyword'; keyword: string };

const DIGITS_RE = /^\d+$/;
const BVID_RE = /(BV[a-zA-Z0-9]{10})/;
const AID_RE = /(?:^|\/|\b)av(\d+)/i;
const B23_RE = /https?:\/\/(?:b23\.tv|bili2233\.cn)\/[a-zA-Z0-9]+/i;

export function extractBvid(raw: string): string | undefined {
  return raw.match(BVID_RE)?.[1];
}

export function parseSourceUrl(raw: string, baseUrl = 'https://www.bilibili.com/'): Exclude<ParsedInput, { type: 'keyword' }> | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const bvid = extractBvid(trimmed);
  if (bvid) {
    return { type: 'bvid', bvid };
  }

  const shortMatch = trimmed.match(B23_RE);
  if (shortMatch) {
    return { type: 'shortlink', url: shortMatch[0] };
  }

  if (DIGITS_RE.test(trimmed)) {
    return { type: 'fav', mid: trimmed };
  }

  const aidMatch = trimmed.match(AID_RE);
  if (aidMatch?.[1]) {
    return { type: 'aid', aid: aidMatch[1] };
  }

  try {
    const normalized =
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : trimmed.startsWith('space.bilibili.com') || trimmed.startsWith('www.bilibili.com') || trimmed.startsWith('m.bilibili.com')
          ? `https://${trimmed}`
          : trimmed;

    const url = new URL(normalized, baseUrl);
    const segments = url.pathname.split('/').filter(Boolean);

    if (url.hostname === 'b23.tv' || url.hostname === 'bili2233.cn') {
      return { type: 'shortlink', url: url.toString() };
    }

    if (url.hostname === 'space.bilibili.com') {
      const uid = segments[0];
      if (!uid || !DIGITS_RE.test(uid)) return undefined;

      if (segments[1] === 'favlist') {
        const fid = url.searchParams.get('fid');
        if (fid && DIGITS_RE.test(fid)) {
          return { type: 'fav', mid: fid };
        }
      }

      if (segments[1] === 'lists' && segments[2] && DIGITS_RE.test(segments[2])) {
        const sid = segments[2];
        const listType = url.searchParams.get('type');
        if (listType === 'series') return { type: 'series', mid: uid, sid };
        if (listType === 'season') return { type: 'collection', mid: uid, sid };
      }

      if (segments[1] === 'channel' && segments[2] === 'seriesdetail') {
        const sid = url.searchParams.get('sid');
        if (sid && DIGITS_RE.test(sid)) return { type: 'series', mid: uid, sid };
      }

      if (segments[1] === 'channel' && segments[2] === 'collectiondetail') {
        const sid = url.searchParams.get('sid');
        if (sid && DIGITS_RE.test(sid)) return { type: 'collection', mid: uid, sid };
      }
    }

    // Also support www.bilibili.com/medialist/detail/ml123456 or favlist?fid=123456
    const fidParam = url.searchParams.get('fid');
    if (fidParam && DIGITS_RE.test(fidParam)) {
      return { type: 'fav', mid: fidParam };
    }
    const mlMatch = url.pathname.match(/\/ml(\d+)/i);
    if (mlMatch?.[1]) {
      return { type: 'fav', mid: mlMatch[1] };
    }
  } catch {
    return undefined;
  }

  return undefined;
}

export function parseInput(raw: string): ParsedInput {
  const trimmed = raw.trim();
  const parsed = parseSourceUrl(trimmed);
  if (parsed) return parsed;
  return { type: 'keyword', keyword: trimmed };
}
