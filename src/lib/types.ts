export type AudioQualityPref = 'auto' | 'flac' | 'high' | 'medium' | 'low';

export interface ActiveQualityInfo {
  id: number;
  label: string;
  codec: string;
  bitrateKbps: number;
  ext: 'flac' | 'm4a';
  isHiRes: boolean;
}

export type EqPreset =
  | 'flat'
  | 'vocal'
  | 'bass'
  | 'acoustic'
  | 'late-night'
  | 'custom';

export interface AudioSettings {
  qualityPref: AudioQualityPref;
  normalizeLoudness: boolean;
  eqEnabled: boolean;
  eqPreset: EqPreset;
  /** 5 bands: 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz (-12 to +12 dB) */
  eqGains: [number, number, number, number, number];
}

export type PlayMode = 'order' | 'loop' | 'single' | 'shuffle';

export interface Song {
  id: string;
  bvid: string;
  cid: string;
  name: string;
  singer: string;
  singerId?: string | number;
  cover: string;
  duration?: number;
  page?: number;
  addedAt?: number;
}

export interface PlaylistSource {
  type: 'bvid' | 'fav' | 'series' | 'collection';
  bvid?: string;
  mid?: string;
  sid?: string;
}

export interface Playlist {
  id: string;
  title: string;
  songs: Song[];
  source?: PlaylistSource;
  updatedAt: number;
}

export interface PlayerState {
  queue: Song[];
  currentIndex: number;
  currentTrack: Song | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  playMode: PlayMode;
  qualityInfo: ActiveQualityInfo | null;
  error: string | null;
  sleepTimerEnd: number | null;
}

export interface UserSettings {
  theme: 'dark' | 'light';
  lyricFontSize: number;
  showLyricTrans: boolean;
  audio: AudioSettings;
  selectedPlaylistId: string | null;
}

export interface BiliUserInfo {
  isLogin: boolean;
  uname: string;
  mid: number;
  vipStatus: number;
  vipLabel?: string;
  face?: string;
}

export interface BiliFavFolder {
  id: number;
  fid: number;
  mid: number;
  title: string;
  mediaCount: number;
  cover?: string;
}

export interface BiliSearchItem {
  bvid: string;
  aid: number;
  title: string;
  author: string;
  mid: number;
  pic: string;
  duration: number;
  play: number;
}

export interface LyricLine {
  timeMs: number;
  text: string;
  trans?: string;
}

export interface LyricCandidate {
  id: string;
  source: 'qq' | 'netease';
  title: string;
  artist: string;
  label: string;
}

export interface SavedLyricEntry {
  songId: string;
  lrc: string;
  transLrc?: string;
  offsetMs: number;
  candidateLabel?: string;
}

export interface PlayUrlResult {
  urls: string[];
  quality: ActiveQualityInfo;
  allQualities: ActiveQualityInfo[];
}

export interface RefreshProgress {
  playlistId: string;
  running: boolean;
  processed: number;
  total: number;
  failedCount: number;
}

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;

export const EQ_PRESETS: Record<
  Exclude<EqPreset, 'custom'>,
  { label: string; gains: [number, number, number, number, number] }
> = {
  flat: { label: '原声', gains: [0, 0, 0, 0, 0] },
  vocal: { label: '人声清唱', gains: [-2, 1, 3.5, 4, 1.5] },
  bass: { label: '低音增强', gains: [5.5, 3.5, 0, 0.5, 1.5] },
  acoustic: { label: '木吉他/现场', gains: [2, 1, 1.5, 3, 2.5] },
  'late-night': { label: '深夜柔和', gains: [-1.5, 1.5, 2, 0.5, -2.5] },
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  qualityPref: 'auto',
  normalizeLoudness: false,
  eqEnabled: false,
  eqPreset: 'flat',
  eqGains: [0, 0, 0, 0, 0],
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: 'dark',
  lyricFontSize: 17,
  showLyricTrans: true,
  audio: DEFAULT_AUDIO_SETTINGS,
  selectedPlaylistId: null,
};
