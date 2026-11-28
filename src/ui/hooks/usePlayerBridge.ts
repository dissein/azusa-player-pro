import { useCallback, useEffect, useRef, useState } from 'react';
import type { PortServerEvent, UiAction, UiToBgMessage } from '../../lib/messages';
import {
  DEFAULT_USER_SETTINGS,
  type BiliUserInfo,
  type PlayUrlResult,
  type PlayerState,
  type Playlist,
  type RefreshProgress,
  type UserSettings,
} from '../../lib/types';

export interface ToastNotice {
  id: number;
  severity: 'success' | 'warning' | 'error' | 'info';
  message: string;
}

const INITIAL_PLAYER: PlayerState = {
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

const INITIAL_USER: BiliUserInfo = {
  isLogin: false,
  uname: '',
  mid: 0,
  vipStatus: 0,
};

export function usePlayerBridge() {
  const [ready, setReady] = useState(false);
  const [player, setPlayer] = useState<PlayerState>(INITIAL_PLAYER);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [user, setUser] = useState<BiliUserInfo>(INITIAL_USER);
  const [refreshProgress, setRefreshProgress] = useState<RefreshProgress | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (severity: ToastNotice['severity'], message: string) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), severity, message });
      toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
    },
    [],
  );

  // Sync Tailwind dark/light class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
    }
  }, [settings.theme]);

  useEffect(() => {
    let disposed = false;
    let port: chrome.runtime.Port | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      try {
        port = chrome.runtime.connect({ name: 'ui' });
      } catch {
        reconnectTimer = window.setTimeout(connect, 500);
        return;
      }

      port.onMessage.addListener((event: PortServerEvent) => {
        if (disposed) return;
        switch (event.type) {
          case 'FULL_SNAPSHOT':
            setPlayer(event.data.player);
            setPlaylists(event.data.playlists);
            setSettings(event.data.settings);
            setUser(event.data.user);
            setRefreshProgress(event.data.refreshProgress);
            setReady(true);
            break;
          case 'PLAYER_STATE':
            setPlayer(event.data);
            break;
          case 'TIME_UPDATE':
            setPlayer((prev) => ({
              ...prev,
              currentTime: event.currentTime,
              duration: event.duration > 0 ? event.duration : prev.duration,
            }));
            break;
          case 'PLAYLISTS_UPDATE':
            setPlaylists(event.data);
            break;
          case 'SETTINGS_UPDATE':
            setSettings(event.data);
            break;
          case 'USER_UPDATE':
            setUser(event.data);
            break;
          case 'REFRESH_PROGRESS':
            setRefreshProgress(event.data);
            break;
          case 'TOAST':
            showToast(event.severity, event.message);
            break;
        }
      });

      port.onDisconnect.addListener(() => {
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 400);
        }
      });
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      port?.disconnect();
    };
  }, [showToast]);

  const dispatch = useCallback(async <T = unknown>(action: UiAction): Promise<T> => {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        { target: 'background', action } satisfies UiToBgMessage,
        (resp?: { ok: boolean; data?: T; error?: string }) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          if (!resp?.ok) {
            reject(new Error(resp?.error || '操作失败'));
            return;
          }
          resolve(resp.data as T);
        },
      );
    });
  }, []);

  const getPlayUrl = useCallback(
    (bvid: string, cid: string) =>
      dispatch<PlayUrlResult>({ type: 'GET_PLAY_URL', bvid, cid }),
    [dispatch],
  );

  return {
    ready,
    player,
    playlists,
    settings,
    user,
    refreshProgress,
    toast,
    showToast,
    dispatch,
    getPlayUrl,
  };
}
