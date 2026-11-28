import type {
  ActiveQualityInfo,
  AudioSettings,
  BiliUserInfo,
  PlayMode,
  PlayerState,
  Playlist,
  PlaylistSource,
  RefreshProgress,
  Song,
  UserSettings,
} from './types';

export interface FullExtensionSnapshot {
  player: PlayerState;
  playlists: Playlist[];
  settings: UserSettings;
  user: BiliUserInfo;
  refreshProgress: RefreshProgress | null;
}

export type UiAction =
  | { type: 'GET_SNAPSHOT' }
  | { type: 'PLAY_TRACK'; song: Song; queue?: Song[]; index?: number }
  | { type: 'PLAY_PLAYLIST'; playlistId: string; startIndex?: number }
  | { type: 'PLAY_INDEX'; index: number }
  | { type: 'TOGGLE_PLAY' }
  | { type: 'NEXT_TRACK' }
  | { type: 'PREV_TRACK' }
  | { type: 'SEEK'; time: number }
  | { type: 'SET_VOLUME'; volume: number }
  | { type: 'TOGGLE_MUTE' }
  | { type: 'SET_PLAY_MODE'; mode: PlayMode }
  | { type: 'ADD_TO_QUEUE'; songs: Song[]; playNext?: boolean }
  | { type: 'REMOVE_FROM_QUEUE'; index: number }
  | { type: 'REORDER_QUEUE'; fromIndex: number; toIndex: number }
  | { type: 'CLEAR_QUEUE' }
  | { type: 'SET_SLEEP_TIMER'; minutes: number | null }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<UserSettings> }
  | { type: 'UPDATE_AUDIO_SETTINGS'; patch: Partial<AudioSettings> }
  | { type: 'CREATE_PLAYLIST'; title: string; songs?: Song[]; source?: PlaylistSource }
  | { type: 'RENAME_PLAYLIST'; playlistId: string; title: string }
  | { type: 'DELETE_PLAYLIST'; playlistId: string }
  | { type: 'UPDATE_PLAYLIST_SONGS'; playlistId: string; songs: Song[] }
  | { type: 'ADD_SONGS_TO_PLAYLIST'; playlistId: string; songs: Song[] }
  | { type: 'REFRESH_PLAYLIST'; playlistId: string }
  | { type: 'IMPORT_BACKUP'; rawJson: string }
  | { type: 'REFRESH_BILI_USER' }
  | { type: 'GET_PLAY_URL'; bvid: string; cid: string };

export type UiToBgMessage = {
  target: 'background';
  action: UiAction;
};

export type PortServerEvent =
  | { type: 'FULL_SNAPSHOT'; data: FullExtensionSnapshot }
  | { type: 'PLAYER_STATE'; data: PlayerState }
  | { type: 'TIME_UPDATE'; currentTime: number; duration: number }
  | { type: 'PLAYLISTS_UPDATE'; data: Playlist[] }
  | { type: 'SETTINGS_UPDATE'; data: UserSettings }
  | { type: 'USER_UPDATE'; data: BiliUserInfo }
  | { type: 'REFRESH_PROGRESS'; data: RefreshProgress | null }
  | { type: 'TOAST'; severity: 'success' | 'warning' | 'error' | 'info'; message: string };

export type BgToOffscreenCommand =
  | {
      target: 'offscreen';
      type: 'LOAD_AND_PLAY';
      track: Song;
      urls: string[];
      quality: ActiveQualityInfo;
      seekTime?: number;
      autoPlay: boolean;
      volume: number;
      muted: boolean;
      audio: AudioSettings;
    }
  | { target: 'offscreen'; type: 'PLAY' }
  | { target: 'offscreen'; type: 'PAUSE' }
  | { target: 'offscreen'; type: 'SEEK'; time: number }
  | { target: 'offscreen'; type: 'SET_VOLUME'; volume: number; muted: boolean }
  | { target: 'offscreen'; type: 'UPDATE_AUDIO_SETTINGS'; audio: AudioSettings }
  | { target: 'offscreen'; type: 'PRELOAD_NEXT'; url: string }
  | { target: 'offscreen'; type: 'STOP' };

export type OffscreenToBgEvent =
  | {
      target: 'background';
      source: 'offscreen';
      type: 'AUDIO_STATUS';
      isPlaying: boolean;
      isLoading: boolean;
      currentTime: number;
      duration: number;
    }
  | {
      target: 'background';
      source: 'offscreen';
      type: 'AUDIO_TIME';
      currentTime: number;
      duration: number;
    }
  | { target: 'background'; source: 'offscreen'; type: 'AUDIO_ENDED' }
  | {
      target: 'background';
      source: 'offscreen';
      type: 'AUDIO_ERROR';
      bvid: string;
      cid: string;
      message: string;
      needFreshUrl: boolean;
    }
  | { target: 'background'; source: 'offscreen'; type: 'MEDIA_ACTION'; action: 'play' | 'pause' | 'next' | 'prev' | 'seek'; seekTime?: number };
