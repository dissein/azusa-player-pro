import {
  fetchPlayUrl,
  fetchSongsBySource,
  fetchVideoSongs,
  invalidatePlayUrlCache,
} from '../lib/bilibili';
import type {
  BgToOffscreenCommand,
  FullExtensionSnapshot,
  OffscreenToBgEvent,
  PortServerEvent,
  UiAction,
  UiToBgMessage,
} from '../lib/messages';
import { parseSourceUrl } from '../lib/parser';
import {
  DEFAULT_BVID,
  loadPlaybackSnapshot,
  loadPlaylists,
  loadUserSettings,
  parseImportedBackup,
  saveLyricEntry,
  savePlaybackSnapshot,
  savePlaylists,
  saveUserSettings,
} from '../lib/storage';
import {
  DEFAULT_USER_SETTINGS,
  type BiliUserInfo,
  type PlayMode,
  type PlayerState,
  type Playlist,
  type PlaylistSource,
  type RefreshProgress,
  type Song,
  type UserSettings,
} from '../lib/types';
import { getBiliUserInfo } from '../lib/wbi';

const SLEEP_ALARM_NAME = 'azusa_sleep_timer';
const CONTEXT_ROOT_PLAY = 'azusa_play_now';
const CONTEXT_ROOT_ADD = 'azusa_add_to_playlist';
const CONTEXT_PREFIX_ADD = 'azusa_add::';

const uiPorts = new Set<chrome.runtime.Port>();
const tabContextTargets = new Map<number, PlaylistSource>();

interface ContentToBgEvent {
  target: 'background';
  source: 'content';
  type: 'CONTEXT_TARGET_CHANGE';
  data?: { source?: PlaylistSource | null };
}

type BgIncomingMessage = UiToBgMessage | OffscreenToBgEvent | ContentToBgEvent;

let initialized = false;
let initPromise: Promise<void> | null = null;
let creatingOffscreenPromise: Promise<boolean> | null = null;
let lastSnapshotSaveAt = 0;

let playlists: Playlist[] = [];
let settings: UserSettings = { ...DEFAULT_USER_SETTINGS };
let biliUser: BiliUserInfo = { isLogin: false, uname: '', mid: 0, vipStatus: 0 };
let refreshProgress: RefreshProgress | null = null;
let sequentialQueueBeforeShuffle: Song[] = [];

const playerState: PlayerState = {
  queue: [],
  currentIndex: -1,
  currentTrack: null,
  isPlaying: false,
  isLoading: false,
  currentTime: 0,
  duration: 0,
  volume: 0.7,
  muted: false,
  playMode: 'order',
  qualityInfo: null,
  error: null,
  sleepTimerEnd: null,
};

function broadcast(event: PortServerEvent) {
  for (const port of uiPorts) {
    try {
      port.postMessage(event);
    } catch {
      uiPorts.delete(port);
    }
  }
}

function getSnapshot(): FullExtensionSnapshot {
  return {
    player: { ...playerState },
    playlists: [...playlists],
    settings: { ...settings },
    user: { ...biliUser },
    refreshProgress: refreshProgress ? { ...refreshProgress } : null,
  };
}

function persistSnapshot(force = false) {
  const now = Date.now();
  if (!force && now - lastSnapshotSaveAt < 5000) return;
  lastSnapshotSaveAt = now;
  void savePlaybackSnapshot({
    queue: playerState.queue,
    currentIndex: playerState.currentIndex,
    currentTime: playerState.currentTime,
    volume: playerState.volume,
    muted: playerState.muted,
    playMode: playerState.playMode,
  });
}

function notify(title: string, message: string) {
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icons/icon-128.png',
    title,
    message,
  });
}

function dedupeSongs(songs: Song[]): Song[] {
  const seen = new Set<string>();
  const out: Song[] = [];
  for (const s of songs) {
    if (!s?.id || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

function shuffleKeepingCurrent(queue: Song[], currentId?: string): Song[] {
  const copy = [...queue];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (currentId && copy.length > 1) {
    const idx = copy.findIndex((s) => s.id === currentId);
    if (idx > 0) {
      const [item] = copy.splice(idx, 1);
      copy.unshift(item);
    }
  }
  return copy;
}

async function ensureOffscreen(): Promise<{ created: boolean }> {
  const offscreenUrl = chrome.runtime.getURL('offscreen.html');
  // Check Chrome 116+ contexts API first
  if ('getContexts' in chrome.runtime) {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [offscreenUrl],
    });
    if (contexts.length > 0) {
      return { created: false };
    }
  } else if (await chrome.offscreen.hasDocument()) {
    return { created: false };
  }

  if (creatingOffscreenPromise) {
    await creatingOffscreenPromise;
    return { created: false };
  }

  creatingOffscreenPromise = (async () => {
    try {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
        justification: 'Background Bilibili audio playback with Web Audio EQ and MediaSession',
      });
      return true;
    } finally {
      creatingOffscreenPromise = null;
    }
  })();

  const created = await creatingOffscreenPromise;
  return { created };
}

async function sendToOffscreen(cmd: BgToOffscreenCommand): Promise<void> {
  await ensureOffscreen();
  try {
    await chrome.runtime.sendMessage(cmd);
  } catch {
    await new Promise((r) => setTimeout(r, 80));
    await chrome.runtime.sendMessage(cmd);
  }
}

async function prefetchNextTrack() {
  if (playerState.queue.length <= 1 || playerState.playMode === 'single') return;
  const nextIndex = (playerState.currentIndex + 1) % playerState.queue.length;
  const nextTrack = playerState.queue[nextIndex];
  if (!nextTrack) return;
  try {
    const res = await fetchPlayUrl(
      nextTrack.bvid,
      nextTrack.cid,
      settings.audio.qualityPref,
    );
    if (res.urls[0]) {
      await sendToOffscreen({
        target: 'offscreen',
        type: 'PRELOAD_NEXT',
        url: res.urls[0],
      });
    }
  } catch {
    // non-fatal prefetch failure
  }
}

async function playIndex(index: number, seekTime = 0, autoPlay = true, forceRefreshUrl = false) {
  if (index < 0 || index >= playerState.queue.length) return;
  const track = playerState.queue[index];
  playerState.currentIndex = index;
  playerState.currentTrack = track;
  playerState.currentTime = seekTime;
  playerState.duration = track.duration || 0;
  playerState.isLoading = true;
  playerState.isPlaying = autoPlay;
  playerState.error = null;
  broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
  persistSnapshot(true);

  try {
    const res = await fetchPlayUrl(
      track.bvid,
      track.cid,
      settings.audio.qualityPref,
      forceRefreshUrl,
    );
    // Guard against user switching tracks while playurl was resolving
    if (playerState.currentTrack?.id !== track.id) return;

    playerState.qualityInfo = res.quality;
    await sendToOffscreen({
      target: 'offscreen',
      type: 'LOAD_AND_PLAY',
      track,
      urls: res.urls,
      quality: res.quality,
      seekTime,
      autoPlay,
      volume: playerState.volume,
      muted: playerState.muted,
      audio: settings.audio,
    });
    broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
    void prefetchNextTrack();
  } catch (err) {
    if (playerState.currentTrack?.id !== track.id) return;
    playerState.isLoading = false;
    playerState.isPlaying = false;
    playerState.error = err instanceof Error ? err.message : '音频地址获取失败';
    broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
  }
}

async function handleTogglePlay() {
  if (!playerState.currentTrack) {
    if (playerState.queue.length > 0) {
      await playIndex(0, 0, true);
    }
    return;
  }

  const { created } = await ensureOffscreen();
  if (created) {
    // Offscreen was torn down by Chrome after 30s of pause; reload seamlessly at saved currentTime
    await playIndex(playerState.currentIndex, playerState.currentTime, true);
    return;
  }

  if (playerState.isPlaying) {
    await sendToOffscreen({ target: 'offscreen', type: 'PAUSE' });
  } else {
    await sendToOffscreen({ target: 'offscreen', type: 'PLAY' });
  }
}

async function handleNextTrack(fromEnded = false) {
  const len = playerState.queue.length;
  if (len === 0) return;

  if (fromEnded && playerState.playMode === 'single') {
    await playIndex(playerState.currentIndex, 0, true);
    return;
  }

  const nextIdx = playerState.currentIndex + 1;
  if (nextIdx >= len) {
    if (fromEnded && playerState.playMode === 'order') {
      playerState.isPlaying = false;
      playerState.currentTime = 0;
      broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
      persistSnapshot(true);
      return;
    }
    await playIndex(0, 0, true);
    return;
  }

  await playIndex(nextIdx, 0, true);
}

async function handlePrevTrack() {
  const len = playerState.queue.length;
  if (len === 0) return;
  if (playerState.currentTime > 4) {
    await handleSeek(0);
    return;
  }
  const prevIdx = (playerState.currentIndex - 1 + len) % len;
  await playIndex(prevIdx, 0, true);
}

async function handleSeek(time: number) {
  const clamped = Math.max(0, time);
  playerState.currentTime = clamped;
  const { created } = await ensureOffscreen();
  if (created && playerState.currentTrack) {
    await playIndex(playerState.currentIndex, clamped, playerState.isPlaying);
    return;
  }
  await sendToOffscreen({ target: 'offscreen', type: 'SEEK', time: clamped });
  broadcast({ type: 'TIME_UPDATE', currentTime: clamped, duration: playerState.duration });
  persistSnapshot(true);
}

async function setPlayMode(mode: PlayMode) {
  const currentId = playerState.currentTrack?.id;
  if (mode === 'shuffle' && playerState.playMode !== 'shuffle') {
    sequentialQueueBeforeShuffle = [...playerState.queue];
    playerState.queue = shuffleKeepingCurrent(playerState.queue, currentId);
    playerState.currentIndex = currentId
      ? playerState.queue.findIndex((s) => s.id === currentId)
      : 0;
  } else if (mode !== 'shuffle' && playerState.playMode === 'shuffle') {
    if (sequentialQueueBeforeShuffle.length > 0) {
      const existingIds = new Set(playerState.queue.map((s) => s.id));
      const restored = sequentialQueueBeforeShuffle.filter((s) => existingIds.has(s.id));
      const added = playerState.queue.filter((s) => !restored.some((r) => r.id === s.id));
      playerState.queue = [...restored, ...added];
      playerState.currentIndex = currentId
        ? Math.max(0, playerState.queue.findIndex((s) => s.id === currentId))
        : 0;
    }
  }
  playerState.playMode = mode;
  broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
  persistSnapshot(true);
}

let rebuildingMenus = false;
async function rebuildContextMenus() {
  if (rebuildingMenus) return;
  rebuildingMenus = true;
  try {
    await new Promise<void>((resolve) => {
      chrome.contextMenus.removeAll(() => {
        void chrome.runtime.lastError;
        resolve();
      });
    });

    const patterns = ['*://*.bilibili.com/*'];
    const createMenu = (opts: chrome.contextMenus.CreateProperties) =>
      new Promise<void>((resolve) => {
        chrome.contextMenus.create(opts, () => {
          void chrome.runtime.lastError;
          resolve();
        });
      });

    await createMenu({
      id: CONTEXT_ROOT_PLAY,
      title: '电梓 Pro：立即播放',
      contexts: ['page', 'link'],
      documentUrlPatterns: patterns,
    });

    await createMenu({
      id: CONTEXT_ROOT_ADD,
      title: '电梓 Pro：添加到歌单',
      contexts: ['page', 'link'],
      documentUrlPatterns: patterns,
    });

    for (const pl of playlists) {
      await createMenu({
        id: `${CONTEXT_PREFIX_ADD}${pl.id}`,
        parentId: CONTEXT_ROOT_ADD,
        title: pl.title,
        contexts: ['page', 'link'],
      });
    }
  } finally {
    rebuildingMenus = false;
  }
}

async function init() {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const [loadedPlaylists, loadedSettings, snap, user] = await Promise.all([
      loadPlaylists(),
      loadUserSettings(),
      loadPlaybackSnapshot(),
      getBiliUserInfo(),
    ]);

    playlists = loadedPlaylists;
    settings = loadedSettings;
    biliUser = user;

    playerState.queue = snap.queue;
    playerState.currentIndex = snap.currentIndex;
    playerState.currentTrack =
      snap.currentIndex >= 0 && snap.queue[snap.currentIndex]
        ? snap.queue[snap.currentIndex]
        : null;
    playerState.currentTime = snap.currentTime;
    playerState.duration = playerState.currentTrack?.duration || 0;
    playerState.volume = snap.volume;
    playerState.muted = snap.muted;
    playerState.playMode = snap.playMode;
    sequentialQueueBeforeShuffle = [...snap.queue];

    // Lazy-hydrate default playlist if empty on first install
    if (playlists.length === 1 && playlists[0].id === 'fav-default' && playlists[0].songs.length === 0) {
      fetchVideoSongs(DEFAULT_BVID)
        .then(async (songs) => {
          if (songs.length > 0 && playlists[0]?.id === 'fav-default' && playlists[0].songs.length === 0) {
            playlists[0] = { ...playlists[0], songs, updatedAt: Date.now() };
            await savePlaylists(playlists);
            if (playerState.queue.length === 0) {
              playerState.queue = songs;
              playerState.currentIndex = 0;
              playerState.currentTrack = songs[0];
              playerState.duration = songs[0].duration || 0;
              broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
            }
            broadcast({ type: 'PLAYLISTS_UPDATE', data: [...playlists] });
          }
        })
        .catch(() => {});
    }

    await rebuildContextMenus();
    initialized = true;
  })();

  try {
    await initPromise;
  } finally {
    initPromise = null;
  }
}

async function handleUiAction(action: UiAction): Promise<unknown> {
  await init();

  switch (action.type) {
    case 'GET_SNAPSHOT':
      return getSnapshot();

    case 'PLAY_TRACK': {
      const baseQueue = action.queue ? dedupeSongs(action.queue) : playerState.queue;
      let targetQueue = [...baseQueue];
      let idx = targetQueue.findIndex((s) => s.id === action.song.id);

      if (idx === -1) {
        targetQueue = [action.song, ...targetQueue];
        idx = 0;
      }

      sequentialQueueBeforeShuffle = [...targetQueue];
      if (playerState.playMode === 'shuffle') {
        targetQueue = shuffleKeepingCurrent(targetQueue, action.song.id);
        idx = targetQueue.findIndex((s) => s.id === action.song.id);
      }

      playerState.queue = targetQueue;
      await playIndex(Math.max(0, idx), 0, true);
      return { ok: true };
    }

    case 'PLAY_PLAYLIST': {
      const pl = playlists.find((p) => p.id === action.playlistId);
      if (!pl || pl.songs.length === 0) return { ok: false };
      const startIndex = Math.max(0, Math.min(action.startIndex ?? 0, pl.songs.length - 1));
      const targetSong = pl.songs[startIndex];
      sequentialQueueBeforeShuffle = [...pl.songs];
      const nextQueue =
        playerState.playMode === 'shuffle'
          ? shuffleKeepingCurrent(pl.songs, targetSong.id)
          : [...pl.songs];
      playerState.queue = nextQueue;
      const playAt = nextQueue.findIndex((s) => s.id === targetSong.id);
      await playIndex(Math.max(0, playAt), 0, true);
      return { ok: true };
    }

    case 'PLAY_INDEX': {
      await playIndex(action.index, 0, true);
      return { ok: true };
    }

    case 'TOGGLE_PLAY':
      await handleTogglePlay();
      return { ok: true };

    case 'NEXT_TRACK':
      await handleNextTrack(false);
      return { ok: true };

    case 'PREV_TRACK':
      await handlePrevTrack();
      return { ok: true };

    case 'SEEK':
      await handleSeek(action.time);
      return { ok: true };

    case 'SET_VOLUME': {
      playerState.volume = Math.max(0, Math.min(1, action.volume));
      if (playerState.volume > 0 && playerState.muted) {
        playerState.muted = false;
      }
      broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
      persistSnapshot(true);
      const { created } = await ensureOffscreen();
      if (!created) {
        await sendToOffscreen({
          target: 'offscreen',
          type: 'SET_VOLUME',
          volume: playerState.volume,
          muted: playerState.muted,
        });
      }
      return { ok: true };
    }

    case 'TOGGLE_MUTE': {
      playerState.muted = !playerState.muted;
      broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
      persistSnapshot(true);
      const { created } = await ensureOffscreen();
      if (!created) {
        await sendToOffscreen({
          target: 'offscreen',
          type: 'SET_VOLUME',
          volume: playerState.volume,
          muted: playerState.muted,
        });
      }
      return { ok: true };
    }

    case 'SET_PLAY_MODE':
      await setPlayMode(action.mode);
      return { ok: true };

    case 'ADD_TO_QUEUE': {
      const incoming = dedupeSongs(action.songs);
      if (incoming.length === 0) return { added: 0 };
      const existingIds = new Set(playerState.queue.map((s) => s.id));
      const toAdd = incoming.filter((s) => !existingIds.has(s.id));

      if (action.playNext && playerState.currentIndex >= 0) {
        const insertAt = playerState.currentIndex + 1;
        playerState.queue = [
          ...playerState.queue.slice(0, insertAt),
          ...toAdd,
          ...playerState.queue.slice(insertAt),
        ];
      } else {
        playerState.queue = [...playerState.queue, ...toAdd];
      }

      broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
      persistSnapshot(true);
      return { added: toAdd.length };
    }

    case 'REMOVE_FROM_QUEUE': {
      if (action.index < 0 || action.index >= playerState.queue.length) return { ok: false };
      const removingCurrent = action.index === playerState.currentIndex;
      const nextQueue = playerState.queue.filter((_, idx) => idx !== action.index);
      playerState.queue = nextQueue;

      if (nextQueue.length === 0) {
        playerState.currentIndex = -1;
        playerState.currentTrack = null;
        playerState.isPlaying = false;
        playerState.currentTime = 0;
        playerState.duration = 0;
        await sendToOffscreen({ target: 'offscreen', type: 'STOP' });
      } else if (removingCurrent) {
        const nextIdx = Math.min(action.index, nextQueue.length - 1);
        await playIndex(nextIdx, 0, playerState.isPlaying);
      } else if (action.index < playerState.currentIndex) {
        playerState.currentIndex -= 1;
      }

      broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
      persistSnapshot(true);
      return { ok: true };
    }

    case 'REORDER_QUEUE': {
      const { fromIndex, toIndex } = action;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= playerState.queue.length ||
        toIndex >= playerState.queue.length
      ) {
        return { ok: false };
      }
      const activeId = playerState.currentTrack?.id;
      const copy = [...playerState.queue];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      playerState.queue = copy;
      if (activeId) {
        playerState.currentIndex = copy.findIndex((s) => s.id === activeId);
      }
      broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
      persistSnapshot(true);
      return { ok: true };
    }

    case 'CLEAR_QUEUE': {
      playerState.queue = [];
      playerState.currentIndex = -1;
      playerState.currentTrack = null;
      playerState.isPlaying = false;
      playerState.currentTime = 0;
      playerState.duration = 0;
      await sendToOffscreen({ target: 'offscreen', type: 'STOP' });
      broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
      persistSnapshot(true);
      return { ok: true };
    }

    case 'SET_SLEEP_TIMER': {
      await chrome.alarms.clear(SLEEP_ALARM_NAME);
      if (action.minutes && action.minutes > 0) {
        const when = Date.now() + action.minutes * 60_000;
        playerState.sleepTimerEnd = when;
        chrome.alarms.create(SLEEP_ALARM_NAME, { when });
      } else {
        playerState.sleepTimerEnd = null;
      }
      broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
      return { ok: true };
    }

    case 'UPDATE_SETTINGS': {
      settings = { ...settings, ...action.patch };
      await saveUserSettings(settings);
      broadcast({ type: 'SETTINGS_UPDATE', data: { ...settings } });
      return { ok: true };
    }

    case 'UPDATE_AUDIO_SETTINGS': {
      const prevPref = settings.audio.qualityPref;
      settings = {
        ...settings,
        audio: { ...settings.audio, ...action.patch },
      };
      await saveUserSettings(settings);
      broadcast({ type: 'SETTINGS_UPDATE', data: { ...settings } });

      if (action.patch.qualityPref && action.patch.qualityPref !== prevPref && playerState.currentTrack) {
        await playIndex(playerState.currentIndex, playerState.currentTime, playerState.isPlaying, true);
      } else {
        const { created } = await ensureOffscreen();
        if (!created) {
          await sendToOffscreen({
            target: 'offscreen',
            type: 'UPDATE_AUDIO_SETTINGS',
            audio: settings.audio,
          });
        }
      }
      return { ok: true };
    }

    case 'CREATE_PLAYLIST': {
      const newPl: Playlist = {
        id: `fav-${crypto.randomUUID()}`,
        title: action.title.trim() || '新建歌单',
        songs: dedupeSongs(action.songs || []),
        source: action.source,
        updatedAt: Date.now(),
      };
      playlists = [...playlists, newPl];
      settings = { ...settings, selectedPlaylistId: newPl.id };
      await Promise.all([savePlaylists(playlists), saveUserSettings(settings), rebuildContextMenus()]);
      broadcast({ type: 'PLAYLISTS_UPDATE', data: [...playlists] });
      broadcast({ type: 'SETTINGS_UPDATE', data: { ...settings } });
      return newPl;
    }

    case 'RENAME_PLAYLIST': {
      const title = action.title.trim();
      if (!title) return { ok: false };
      playlists = playlists.map((p) =>
        p.id === action.playlistId ? { ...p, title, updatedAt: Date.now() } : p,
      );
      await Promise.all([savePlaylists(playlists), rebuildContextMenus()]);
      broadcast({ type: 'PLAYLISTS_UPDATE', data: [...playlists] });
      return { ok: true };
    }

    case 'DELETE_PLAYLIST': {
      playlists = playlists.filter((p) => p.id !== action.playlistId);
      if (settings.selectedPlaylistId === action.playlistId) {
        settings = { ...settings, selectedPlaylistId: playlists[0]?.id || null };
        await saveUserSettings(settings);
        broadcast({ type: 'SETTINGS_UPDATE', data: { ...settings } });
      }
      await Promise.all([savePlaylists(playlists), rebuildContextMenus()]);
      broadcast({ type: 'PLAYLISTS_UPDATE', data: [...playlists] });
      return { ok: true };
    }

    case 'UPDATE_PLAYLIST_SONGS': {
      const deduped = dedupeSongs(action.songs);
      playlists = playlists.map((p) =>
        p.id === action.playlistId ? { ...p, songs: deduped, updatedAt: Date.now() } : p,
      );
      await savePlaylists(playlists);
      broadcast({ type: 'PLAYLISTS_UPDATE', data: [...playlists] });
      return { ok: true };
    }

    case 'ADD_SONGS_TO_PLAYLIST': {
      const pl = playlists.find((p) => p.id === action.playlistId);
      if (!pl) return { added: 0 };
      const existing = new Set(pl.songs.map((s) => s.id));
      const newOnes = dedupeSongs(action.songs).filter((s) => !existing.has(s.id));
      if (newOnes.length === 0) return { added: 0 };

      playlists = playlists.map((p) =>
        p.id === action.playlistId
          ? { ...p, songs: [...newOnes, ...p.songs], updatedAt: Date.now() }
          : p,
      );
      await savePlaylists(playlists);
      broadcast({ type: 'PLAYLISTS_UPDATE', data: [...playlists] });
      return { added: newOnes.length };
    }

    case 'REFRESH_PLAYLIST': {
      const target = playlists.find((p) => p.id === action.playlistId);
      if (!target?.source || refreshProgress?.running) return { ok: false };

      refreshProgress = {
        playlistId: target.id,
        running: true,
        processed: 0,
        total: 0,
        failedCount: 0,
      };
      broadcast({ type: 'REFRESH_PROGRESS', data: { ...refreshProgress } });

      try {
        const res = await fetchSongsBySource(target.source, (processed, total) => {
          refreshProgress = {
            playlistId: target.id,
            running: true,
            processed,
            total,
            failedCount: 0,
          };
          broadcast({ type: 'REFRESH_PROGRESS', data: { ...refreshProgress } });
        });
        const merged = dedupeSongs(res.songs);
        playlists = playlists.map((p) =>
          p.id === target.id ? { ...p, songs: merged, updatedAt: Date.now() } : p,
        );
        await savePlaylists(playlists);
        broadcast({ type: 'PLAYLISTS_UPDATE', data: [...playlists] });
        broadcast({
          type: 'TOAST',
          severity: 'success',
          message: `已从原始来源同步 ${merged.length} 首歌曲`,
        });
      } catch (err) {
        broadcast({
          type: 'TOAST',
          severity: 'error',
          message: err instanceof Error ? err.message : '来源同步失败',
        });
      } finally {
        refreshProgress = null;
        broadcast({ type: 'REFRESH_PROGRESS', data: null });
      }
      return { ok: true };
    }

    case 'IMPORT_BACKUP': {
      const parsed = parseImportedBackup(action.rawJson);
      const existingMap = new Map(playlists.map((p) => [p.id, p]));
      for (const importedPl of parsed.playlists) {
        const prev = existingMap.get(importedPl.id);
        if (prev) {
          existingMap.set(importedPl.id, {
            ...importedPl,
            songs: dedupeSongs([...importedPl.songs, ...prev.songs]),
          });
        } else {
          existingMap.set(importedPl.id, importedPl);
        }
      }
      playlists = Array.from(existingMap.values());
      await Promise.all([
        savePlaylists(playlists),
        rebuildContextMenus(),
        ...Object.values(parsed.lyrics).map((l) => saveLyricEntry(l)),
      ]);
      broadcast({ type: 'PLAYLISTS_UPDATE', data: [...playlists] });
      broadcast({
        type: 'TOAST',
        severity: 'success',
        message: `成功导入 ${parsed.playlists.length} 个歌单`,
      });
      return { count: parsed.playlists.length };
    }

    case 'REFRESH_BILI_USER': {
      biliUser = await getBiliUserInfo(true);
      broadcast({ type: 'USER_UPDATE', data: { ...biliUser } });
      return biliUser;
    }

    case 'GET_PLAY_URL': {
      const res = await fetchPlayUrl(action.bvid, action.cid, settings.audio.qualityPref);
      return res;
    }
  }
}

// Port connections from Popup / Side Panel / Full Page App
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'ui') return;
  uiPorts.add(port);

  init().then(() => {
    try {
      port.postMessage({ type: 'FULL_SNAPSHOT', data: getSnapshot() } satisfies PortServerEvent);
    } catch {
      uiPorts.delete(port);
    }
  });

  port.onDisconnect.addListener(() => {
    uiPorts.delete(port);
  });
});

// Unified message router
chrome.runtime.onMessage.addListener((msg: BgIncomingMessage, sender, sendResponse) => {
  if (!msg || msg.target !== 'background') return false;

  if (!('source' in msg)) {
    handleUiAction(msg.action)
      .then((res) => sendResponse({ ok: true, data: res }))
      .catch((err) =>
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      );
    return true;
  }

  if (msg.source === 'content' && msg.type === 'CONTEXT_TARGET_CHANGE') {
    const tabId = sender.tab?.id;
    if (typeof tabId === 'number') {
      const src = msg.data?.source;
      if (src) {
        tabContextTargets.set(tabId, src);
      } else {
        tabContextTargets.delete(tabId);
      }
    }
    return false;
  }

  if (msg.source === 'offscreen') {
    init().then(async () => {
      switch (msg.type) {
        case 'AUDIO_STATUS': {
          playerState.isPlaying = msg.isPlaying;
          playerState.isLoading = msg.isLoading;
          playerState.currentTime = msg.currentTime;
          if (msg.duration > 0) playerState.duration = msg.duration;
          broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
          persistSnapshot(!msg.isPlaying);
          break;
        }
        case 'AUDIO_TIME': {
          playerState.currentTime = msg.currentTime;
          if (msg.duration > 0) playerState.duration = msg.duration;
          broadcast({
            type: 'TIME_UPDATE',
            currentTime: msg.currentTime,
            duration: playerState.duration,
          });
          persistSnapshot(false);
          break;
        }
        case 'AUDIO_ENDED': {
          await handleNextTrack(true);
          break;
        }
        case 'AUDIO_ERROR': {
          invalidatePlayUrlCache(msg.bvid, msg.cid);
          if (msg.needFreshUrl && playerState.currentTrack?.id === msg.cid) {
            await playIndex(playerState.currentIndex, playerState.currentTime, true, true);
          } else {
            playerState.isLoading = false;
            playerState.isPlaying = false;
            playerState.error = msg.message;
            broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
          }
          break;
        }
        case 'MEDIA_ACTION': {
          if (msg.action === 'play' || msg.action === 'pause') {
            await handleTogglePlay();
          } else if (msg.action === 'next') {
            await handleNextTrack(false);
          } else if (msg.action === 'prev') {
            await handlePrevTrack();
          } else if (msg.action === 'seek' && typeof msg.seekTime === 'number') {
            await handleSeek(msg.seekTime);
          }
          break;
        }
      }
    });
    return false;
  }

  return false;
});

// Global keyboard shortcuts
chrome.commands.onCommand.addListener(async (command) => {
  await init();
  if (command === 'toggle-play') {
    await handleTogglePlay();
  } else if (command === 'next-track') {
    await handleNextTrack(false);
  } else if (command === 'prev-track') {
    await handlePrevTrack();
  } else if (command === 'open-sidepanel') {
    const win = await chrome.windows.getLastFocused();
    if (win.id !== undefined) {
      await chrome.sidePanel.open({ windowId: win.id }).catch(() => {});
    }
  }
});

// Sleep timer alarm
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== SLEEP_ALARM_NAME) return;
  await init();
  playerState.sleepTimerEnd = null;
  if (playerState.isPlaying) {
    await sendToOffscreen({ target: 'offscreen', type: 'PAUSE' }).catch(() => {});
  }
  broadcast({ type: 'PLAYER_STATE', data: { ...playerState } });
  notify('定时停止已触发', '电梓播放器 Pro 已暂停播放');
});

// Bilibili context menu click handler
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  await init();
  const menuId = String(info.menuItemId || '');
  const isPlayNow = menuId === CONTEXT_ROOT_PLAY;
  const isAddToPl = menuId.startsWith(CONTEXT_PREFIX_ADD);
  if (!isPlayNow && !isAddToPl) return;

  const rawUrl = info.linkUrl || info.pageUrl;
  const parsed =
    (rawUrl ? parseSourceUrl(rawUrl) : undefined) ||
    (typeof tab?.id === 'number' ? tabContextTargets.get(tab.id) : undefined);

  if (!parsed || parsed.type === 'shortlink' || parsed.type === 'aid') {
    notify('无法识别 B 站资源', '请在 B 站视频、收藏夹或合集链接上右键');
    return;
  }

  try {
    const res = await fetchSongsBySource(parsed as PlaylistSource);
    if (res.songs.length === 0) {
      notify('未获取到音频', '目标链接未包含可播放的视频');
      return;
    }

    if (isPlayNow) {
      await handleUiAction({
        type: 'PLAY_TRACK',
        song: res.songs[0],
        queue: res.songs.length > 1 ? res.songs : undefined,
      });
      notify('开始播放', `${res.songs[0].name}${res.songs.length > 1 ? ` 等 ${res.songs.length} 首` : ''}`);
    } else {
      const playlistId = menuId.slice(CONTEXT_PREFIX_ADD.length);
      const targetPl = playlists.find((p) => p.id === playlistId);
      const result = (await handleUiAction({
        type: 'ADD_SONGS_TO_PLAYLIST',
        playlistId,
        songs: res.songs,
      })) as { added: number };
      notify('已添加到歌单', `已向「${targetPl?.title || '歌单'}」新增 ${result.added} 首歌曲`);
    }
  } catch (err) {
    notify('操作失败', err instanceof Error ? err.message : '获取 B 站资源失败');
  }
});

chrome.runtime.onInstalled.addListener(() => {
  void init();
});

void init();
