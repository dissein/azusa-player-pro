import { md5 } from './md5';
import type { BiliUserInfo } from './types';

export const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
  27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
  37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
] as const;

interface WbiKeyState {
  imgKey: string;
  subKey: string;
  mixinKey: string;
  fetchedAt: number;
  user: BiliUserInfo;
}

const WBI_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const SESSION_KEY = 'azusa_wbi_cache';

let memoryWbiCache: WbiKeyState | null = null;
let inflightNavPromise: Promise<WbiKeyState> | null = null;

export function getMixinKey(orig: string): string {
  let result = '';
  for (const idx of MIXIN_KEY_ENC_TAB) {
    if (idx < orig.length) {
      result += orig[idx];
    }
  }
  return result.slice(0, 32);
}

export function extractWbiKeyFromUrl(url: string): string {
  const segment = url.slice(url.lastIndexOf('/') + 1);
  const dot = segment.indexOf('.');
  return dot >= 0 ? segment.slice(0, dot) : segment;
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase(),
  );
}

export function signParamsWithMixinKey(
  params: Record<string, string | number | boolean | undefined>,
  mixinKey: string,
  wts: number = Math.round(Date.now() / 1000),
): string {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    clean[k] = String(v).replace(/[!'()*]/g, '');
  }
  clean.wts = String(wts);

  const query = Object.keys(clean)
    .sort()
    .map((key) => `${encodeRfc3986(key)}=${encodeRfc3986(clean[key])}`)
    .join('&');

  const wRid = md5(query + mixinKey);
  return `${query}&w_rid=${wRid}`;
}

async function readSessionCache(): Promise<WbiKeyState | null> {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.session) {
      const res = await chrome.storage.session.get(SESSION_KEY);
      const cached = res[SESSION_KEY] as WbiKeyState | undefined;
      if (cached && Date.now() - cached.fetchedAt < WBI_CACHE_TTL_MS) {
        return cached;
      }
    }
  } catch {
    // ignore in non-extension environments
  }
  return null;
}

async function writeSessionCache(state: WbiKeyState): Promise<void> {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.session) {
      await chrome.storage.session.set({ [SESSION_KEY]: state });
    }
  } catch {
    // ignore
  }
}

export async function getWbiState(forceRefresh = false): Promise<WbiKeyState> {
  if (!forceRefresh && memoryWbiCache && Date.now() - memoryWbiCache.fetchedAt < WBI_CACHE_TTL_MS) {
    return memoryWbiCache;
  }

  if (!forceRefresh) {
    const sessionCached = await readSessionCache();
    if (sessionCached) {
      memoryWbiCache = sessionCached;
      return sessionCached;
    }
  }

  if (inflightNavPromise && !forceRefresh) {
    return inflightNavPromise;
  }

  inflightNavPromise = (async () => {
    const resp = await fetch('https://api.bilibili.com/x/web-interface/nav', {
      credentials: 'include',
      headers: { Accept: 'application/json, text/plain, */*' },
    });
    const json = (await resp.json()) as {
      code: number;
      data?: {
        isLogin?: boolean;
        uname?: string;
        mid?: number;
        vipStatus?: number;
        vip_label?: { text?: string };
        face?: string;
        wbi_img?: { img_url?: string; sub_url?: string };
      };
    };

    const wbiImg = json?.data?.wbi_img;
    if (!wbiImg?.img_url || !wbiImg?.sub_url) {
      throw new Error('Failed to fetch Bilibili WBI keys from /nav');
    }

    const imgKey = extractWbiKeyFromUrl(wbiImg.img_url);
    const subKey = extractWbiKeyFromUrl(wbiImg.sub_url);
    const mixinKey = getMixinKey(imgKey + subKey);

    const data = json.data;
    const faceUrl = data?.face
      ? data.face.startsWith('//')
        ? `https:${data.face}`
        : data.face.replace(/^http:/, 'https:')
      : undefined;

    const state: WbiKeyState = {
      imgKey,
      subKey,
      mixinKey,
      fetchedAt: Date.now(),
      user: {
        isLogin: Boolean(data?.isLogin),
        uname: data?.uname || '',
        mid: Number(data?.mid || 0),
        vipStatus: Number(data?.vipStatus || 0),
        vipLabel: data?.vip_label?.text || '',
        face: faceUrl,
      },
    };

    memoryWbiCache = state;
    await writeSessionCache(state);
    return state;
  })();

  try {
    return await inflightNavPromise;
  } finally {
    inflightNavPromise = null;
  }
}

export async function signWbiParams(
  params: Record<string, string | number | boolean | undefined>,
  forceRefresh = false,
): Promise<string> {
  const state = await getWbiState(forceRefresh);
  return signParamsWithMixinKey(params, state.mixinKey);
}

export async function getBiliUserInfo(forceRefresh = false): Promise<BiliUserInfo> {
  try {
    const state = await getWbiState(forceRefresh);
    return state.user;
  } catch {
    return { isLogin: false, uname: '', mid: 0, vipStatus: 0 };
  }
}
