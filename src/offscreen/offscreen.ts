import {
  EQ_FREQUENCIES,
  type AudioSettings,
  type Song,
} from '../lib/types';
import type { BgToOffscreenCommand, OffscreenToBgEvent } from '../lib/messages';

const mainAudio = document.getElementById('main-audio') as HTMLAudioElement;
const preloadAudio = document.getElementById('preload-audio') as HTMLAudioElement;

let currentTrack: Song | null = null;
let candidateUrls: string[] = [];
let candidateIndex = 0;
let pendingSeekTime = 0;
let isUsingCors = false;
let hasRequestedFreshUrl = false;
let lastTimeSentAt = 0;

// Web Audio API DSP graph (created lazily when EQ or Loudness Normalization is enabled)
let audioCtx: AudioContext | null = null;
let mediaSourceNode: MediaElementAudioSourceNode | null = null;
let eqFilters: BiquadFilterNode[] = [];
let compressorNode: DynamicsCompressorNode | null = null;
let makeupGainNode: GainNode | null = null;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

function emit(event: DistributiveOmit<OffscreenToBgEvent, 'target' | 'source'>) {
  chrome.runtime.sendMessage(
    {
      target: 'background',
      source: 'offscreen',
      ...event,
    } as OffscreenToBgEvent,
    () => {
      void chrome.runtime.lastError;
    },
  );
}

function ensureWebAudioGraph() {
  if (audioCtx) return;
  audioCtx = new AudioContext();
  mediaSourceNode = audioCtx.createMediaElementSource(mainAudio);

  eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
    const filter = audioCtx!.createBiquadFilter();
    filter.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
    filter.frequency.value = freq;
    filter.Q.value = 1.1;
    filter.gain.value = 0;
    return filter;
  });

  compressorNode = audioCtx.createDynamicsCompressor();
  compressorNode.threshold.value = -18;
  compressorNode.knee.value = 24;
  compressorNode.ratio.value = 4;
  compressorNode.attack.value = 0.003;
  compressorNode.release.value = 0.25;

  makeupGainNode = audioCtx.createGain();
  makeupGainNode.gain.value = 1;

  // Wire chain: source -> filters -> (compressor + gain OR bypass) -> destination
  let prev: AudioNode = mediaSourceNode;
  for (const filter of eqFilters) {
    prev.connect(filter);
    prev = filter;
  }
  prev.connect(compressorNode);
  compressorNode.connect(makeupGainNode);
  makeupGainNode.connect(audioCtx.destination);
}

function applyAudioSettings(settings: AudioSettings) {
  const needDsp = settings.eqEnabled || settings.normalizeLoudness;

  if (!needDsp && !audioCtx) {
    return;
  }

  if (needDsp) {
    ensureWebAudioGraph();
  }

  if (!audioCtx || !mediaSourceNode || !compressorNode || !makeupGainNode) return;
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }

  // Update 5-band EQ gains
  eqFilters.forEach((filter, idx) => {
    filter.gain.value = settings.eqEnabled ? (settings.eqGains[idx] ?? 0) : 0;
  });

  // Update loudness normalization (ratio 1 = transparent bypass, ratio 4 = active leveling)
  if (settings.normalizeLoudness) {
    compressorNode.threshold.value = -18;
    compressorNode.ratio.value = 4;
    makeupGainNode.gain.value = 1.38;
  } else {
    compressorNode.threshold.value = 0;
    compressorNode.ratio.value = 1;
    makeupGainNode.gain.value = 1;
  }
}

function updateMediaSession(track: Song | null) {
  if (!('mediaSession' in navigator) || !track) return;
  const artwork = track.cover
    ? ['96x96', '192x192', '512x512'].map((sizes) => ({
        src: track.cover,
        sizes,
        type: 'image/jpeg',
      }))
    : [];

  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.name,
    artist: track.singer,
    album: '电梓播放器 Pro',
    artwork,
  });
}

function updatePositionState() {
  if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
  const duration = Number.isFinite(mainAudio.duration) ? mainAudio.duration : 0;
  if (duration <= 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: mainAudio.playbackRate || 1,
      position: Math.min(mainAudio.currentTime || 0, duration),
    });
  } catch {
    // ignore
  }
}

function registerMediaSessionHandlers() {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.setActionHandler('play', () =>
    emit({ type: 'MEDIA_ACTION', action: 'play' }),
  );
  navigator.mediaSession.setActionHandler('pause', () =>
    emit({ type: 'MEDIA_ACTION', action: 'pause' }),
  );
  navigator.mediaSession.setActionHandler('nexttrack', () =>
    emit({ type: 'MEDIA_ACTION', action: 'next' }),
  );
  navigator.mediaSession.setActionHandler('previoustrack', () =>
    emit({ type: 'MEDIA_ACTION', action: 'prev' }),
  );
  navigator.mediaSession.setActionHandler('seekto', (details) => {
    if (typeof details.seekTime === 'number') {
      emit({ type: 'MEDIA_ACTION', action: 'seek', seekTime: details.seekTime });
    }
  });
}

registerMediaSessionHandlers();

async function startCandidate(index: number, useCors: boolean, autoPlay: boolean) {
  const url = candidateUrls[index];
  if (!url) return;

  isUsingCors = useCors;
  if (useCors) {
    mainAudio.crossOrigin = 'anonymous';
  } else {
    mainAudio.removeAttribute('crossOrigin');
  }

  mainAudio.src = url;
  mainAudio.load();

  if (autoPlay) {
    if (audioCtx && audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }
    try {
      await mainAudio.play();
    } catch (err) {
      // AbortError is normal if user skips quickly
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.warn('[offscreen] play() warning:', err);
    }
  }
}

function sendStatus(isLoading: boolean) {
  emit({
    type: 'AUDIO_STATUS',
    isPlaying: !mainAudio.paused && !mainAudio.ended,
    isLoading,
    currentTime: Number.isFinite(mainAudio.currentTime) ? mainAudio.currentTime : 0,
    duration: Number.isFinite(mainAudio.duration) ? mainAudio.duration : 0,
  });
}

mainAudio.addEventListener('loadedmetadata', () => {
  if (pendingSeekTime > 0 && Number.isFinite(mainAudio.duration)) {
    mainAudio.currentTime = Math.min(pendingSeekTime, Math.max(0, mainAudio.duration - 0.5));
    pendingSeekTime = 0;
  }
  updatePositionState();
  sendStatus(false);
});

mainAudio.addEventListener('canplay', () => {
  sendStatus(false);
});

mainAudio.addEventListener('playing', () => {
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'playing';
  }
  updatePositionState();
  sendStatus(false);
});

mainAudio.addEventListener('pause', () => {
  if ('mediaSession' in navigator && !mainAudio.ended) {
    navigator.mediaSession.playbackState = 'paused';
  }
  sendStatus(false);
});

mainAudio.addEventListener('waiting', () => {
  sendStatus(true);
});

mainAudio.addEventListener('timeupdate', () => {
  const now = Date.now();
  if (now - lastTimeSentAt < 250) return;
  lastTimeSentAt = now;
  emit({
    type: 'AUDIO_TIME',
    currentTime: Number.isFinite(mainAudio.currentTime) ? mainAudio.currentTime : 0,
    duration: Number.isFinite(mainAudio.duration) ? mainAudio.duration : 0,
  });
});

mainAudio.addEventListener('ended', () => {
  emit({ type: 'AUDIO_ENDED' });
});

mainAudio.addEventListener('error', () => {
  if (!currentTrack) return;

  // Step 1: If CORS failed (e.g. an unproxied CDN edge node), immediately retry direct mode without crossOrigin
  if (isUsingCors && !audioCtx) {
    console.warn('[offscreen] CORS media error, retrying without crossOrigin...');
    void startCandidate(candidateIndex, false, true);
    return;
  }

  // Step 2: Try next backup URL or lower quality stream
  if (candidateIndex + 1 < candidateUrls.length) {
    candidateIndex += 1;
    console.warn('[offscreen] Switching to fallback audio URL #', candidateIndex);
    void startCandidate(candidateIndex, isUsingCors, true);
    return;
  }

  // Step 3: Ask background to invalidate cache & fetch fresh playurl once
  const needFreshUrl = !hasRequestedFreshUrl;
  hasRequestedFreshUrl = true;
  emit({
    type: 'AUDIO_ERROR',
    bvid: currentTrack.bvid,
    cid: currentTrack.cid,
    message: mainAudio.error?.message || '音频流加载失败',
    needFreshUrl,
  });
});

chrome.runtime.onMessage.addListener((msg: BgToOffscreenCommand, _sender, sendResponse) => {
  if (!msg || msg.target !== 'offscreen') return false;

  (async () => {
    switch (msg.type) {
      case 'LOAD_AND_PLAY': {
        currentTrack = msg.track;
        candidateUrls = msg.urls;
        candidateIndex = 0;
        hasRequestedFreshUrl = false;
        pendingSeekTime = msg.seekTime || 0;
        mainAudio.volume = msg.volume;
        mainAudio.muted = msg.muted;
        applyAudioSettings(msg.audio);
        updateMediaSession(msg.track);

        const wantCors = Boolean(
          audioCtx || msg.audio.eqEnabled || msg.audio.normalizeLoudness,
        );
        sendStatus(true);
        await startCandidate(0, wantCors, msg.autoPlay);
        break;
      }
      case 'PLAY': {
        if (audioCtx && audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        await mainAudio.play().catch(() => {});
        sendStatus(false);
        break;
      }
      case 'PAUSE': {
        mainAudio.pause();
        sendStatus(false);
        break;
      }
      case 'SEEK': {
        if (Number.isFinite(msg.time)) {
          mainAudio.currentTime = Math.max(0, msg.time);
          updatePositionState();
          sendStatus(false);
        }
        break;
      }
      case 'SET_VOLUME': {
        mainAudio.volume = Math.max(0, Math.min(1, msg.volume));
        mainAudio.muted = msg.muted;
        break;
      }
      case 'UPDATE_AUDIO_SETTINGS': {
        const hadAudioCtx = Boolean(audioCtx);
        applyAudioSettings(msg.audio);
        // If user just enabled DSP on an already-playing non-CORS element, reload seamlessly at current time
        if (
          !hadAudioCtx &&
          (msg.audio.eqEnabled || msg.audio.normalizeLoudness) &&
          !isUsingCors &&
          currentTrack &&
          candidateUrls[candidateIndex]
        ) {
          const wasPlaying = !mainAudio.paused;
          pendingSeekTime = mainAudio.currentTime || 0;
          await startCandidate(candidateIndex, true, wasPlaying);
        }
        break;
      }
      case 'PRELOAD_NEXT': {
        if (msg.url && preloadAudio.src !== msg.url) {
          preloadAudio.src = msg.url;
          preloadAudio.load();
        }
        break;
      }
      case 'STOP': {
        mainAudio.pause();
        mainAudio.removeAttribute('src');
        mainAudio.load();
        currentTrack = null;
        candidateUrls = [];
        sendStatus(false);
        break;
      }
    }
    sendResponse({ ok: true });
  })();

  return true;
});
