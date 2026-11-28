import {
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_USER_SETTINGS,
  type PlayMode,
  type Playlist,
  type SavedLyricEntry,
  type Song,
  type UserSettings,
} from './types';

export interface PlaybackSnapshot {
  queue: Song[];
  currentIndex: number;
  currentTime: number;
  volume: number;
  muted: boolean;
  playMode: PlayMode;
}

const KEYS = {
  PLAYLISTS: 'azusa_pro_playlists',
  SETTINGS: 'azusa_pro_settings',
  SNAPSHOT: 'azusa_pro_playback_snapshot',
  LYRICS: 'azusa_pro_lyrics',
} as const;

export const DEFAULT_BVID = 'BV1wr4y1v7TA';

function createDefaultPlaylist(): Playlist {
  return {
    id: 'fav-default',
    title: 'Azusa 默认歌单',
    songs: [],
    source: { type: 'bvid', bvid: DEFAULT_BVID },
    updatedAt: Date.now(),
  };
}

export async function loadPlaylists(): Promise<Playlist[]> {
  const res = await chrome.storage.local.get(KEYS.PLAYLISTS);
  const lists = res[KEYS.PLAYLISTS] as Playlist[] | undefined;
  if (Array.isArray(lists) && lists.length > 0) {
    return lists;
  }
  const initial = [createDefaultPlaylist()];
  await chrome.storage.local.set({ [KEYS.PLAYLISTS]: initial });
  return initial;
}

export async function savePlaylists(playlists: Playlist[]): Promise<void> {
  await chrome.storage.local.set({ [KEYS.PLAYLISTS]: playlists });
}

export async function loadUserSettings(): Promise<UserSettings> {
  const res = await chrome.storage.local.get(KEYS.SETTINGS);
  const saved = res[KEYS.SETTINGS] as Partial<UserSettings> | undefined;
  return {
    ...DEFAULT_USER_SETTINGS,
    ...saved,
    audio: {
      ...DEFAULT_AUDIO_SETTINGS,
      ...(saved?.audio || {}),
    },
  };
}

export async function saveUserSettings(settings: UserSettings): Promise<void> {
  await chrome.storage.local.set({ [KEYS.SETTINGS]: settings });
}

export async function loadPlaybackSnapshot(): Promise<PlaybackSnapshot> {
  const res = await chrome.storage.local.get(KEYS.SNAPSHOT);
  const snap = res[KEYS.SNAPSHOT] as Partial<PlaybackSnapshot> | undefined;
  return {
    queue: Array.isArray(snap?.queue) ? snap.queue : [],
    currentIndex: typeof snap?.currentIndex === 'number' ? snap.currentIndex : -1,
    currentTime: typeof snap?.currentTime === 'number' ? snap.currentTime : 0,
    volume: typeof snap?.volume === 'number' ? snap.volume : 0.7,
    muted: Boolean(snap?.muted),
    playMode: snap?.playMode || 'order',
  };
}

export async function savePlaybackSnapshot(snapshot: PlaybackSnapshot): Promise<void> {
  await chrome.storage.local.set({ [KEYS.SNAPSHOT]: snapshot });
}

export async function getSavedLyric(songId: string): Promise<SavedLyricEntry | null> {
  const res = await chrome.storage.local.get(KEYS.LYRICS);
  const map = (res[KEYS.LYRICS] as Record<string, SavedLyricEntry> | undefined) || {};
  return map[songId] || null;
}

export async function saveLyricEntry(entry: SavedLyricEntry): Promise<void> {
  const res = await chrome.storage.local.get(KEYS.LYRICS);
  const map = (res[KEYS.LYRICS] as Record<string, SavedLyricEntry> | undefined) || {};
  map[entry.songId] = entry;
  await chrome.storage.local.set({ [KEYS.LYRICS]: map });
}

export interface AzusaProExportBundle {
  version: 3;
  exportedAt: string;
  playlists: Playlist[];
  settings?: UserSettings;
  lyrics?: Record<string, SavedLyricEntry>;
}

export async function exportAllData(): Promise<AzusaProExportBundle> {
  const [playlists, settings, lyricsRes] = await Promise.all([
    loadPlaylists(),
    loadUserSettings(),
    chrome.storage.local.get(KEYS.LYRICS),
  ]);
  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    playlists,
    settings,
    lyrics: (lyricsRes[KEYS.LYRICS] as Record<string, SavedLyricEntry>) || {},
  };
}

interface LegacyAzusaSong {
  id?: string | number;
  bvid?: string;
  name?: string;
  singer?: string;
  singerId?: string | number;
  cover?: string;
  lyric?: string;
  lyricOffset?: number;
}

interface LegacyAzusaList {
  info?: { id?: string; title?: string; source?: Playlist['source'] };
  songList?: LegacyAzusaSong[];
}

export function parseImportedBackup(rawText: string): {
  playlists: Playlist[];
  lyrics: Record<string, SavedLyricEntry>;
  settings?: Partial<UserSettings>;
} {
  const data = JSON.parse(rawText) as Record<string, unknown>;

  // Format 1: Azusa Player Pro v3 backup
  if (data.version === 3 && Array.isArray(data.playlists)) {
    return {
      playlists: data.playlists as Playlist[],
      lyrics: (data.lyrics as Record<string, SavedLyricEntry>) || {},
      settings: data.settings as Partial<UserSettings> | undefined,
    };
  }

  // Format 2: Legacy Azusa Player v2.x backup (MyFavList + FavList-* + LyricMappings)
  if (Array.isArray(data.MyFavList)) {
    const ids = data.MyFavList as string[];
    const playlists: Playlist[] = [];

    for (const id of ids) {
      const list = data[id] as LegacyAzusaList | undefined;
      if (!list?.info) continue;
      const songs: Song[] = (list.songList || [])
        .filter((s) => s.bvid && s.id)
        .map((s) => ({
          id: String(s.id),
          bvid: String(s.bvid),
          cid: String(s.id),
          name: String(s.name || s.bvid),
          singer: String(s.singer || '未知 UP 主'),
          singerId: s.singerId,
          cover: String(s.cover || '').replace(/^http:\/\//i, 'https://'),
        }));

      playlists.push({
        id: String(list.info.id || id),
        title: String(list.info.title || '导入歌单'),
        songs,
        source: list.info.source,
        updatedAt: Date.now(),
      });
    }

    const lyrics: Record<string, SavedLyricEntry> = {};
    if (Array.isArray(data.LyricMappings)) {
      for (const item of data.LyricMappings as Array<{
        id?: string | number;
        lrc?: string;
        lrcOffset?: number;
      }>) {
        if (!item?.id) continue;
        const songId = String(item.id);
        lyrics[songId] = {
          songId,
          lrc: String(item.lrc || ''),
          offsetMs: Number(item.lrcOffset || 0),
        };
      }
    }

    return { playlists, lyrics };
  }

  throw new Error('无法识别的歌单备份 JSON 格式');
}
