import { useEffect, useMemo, useRef, useState } from 'react';
import { Languages, Loader2, Minus, Music2, Plus, Search, X } from 'lucide-react';
import {
  cleanTitleForLyric,
  fetchLyricByCandidate,
  parseLrc,
  searchLyricCandidates,
} from '../../lib/lyrics';
import { getSavedLyric, saveLyricEntry } from '../../lib/storage';
import type { LyricCandidate, Song } from '../../lib/types';

interface LyricViewProps {
  track: Song | null;
  currentTime: number;
  fontSize: number;
  showTrans: boolean;
  onSeek: (time: number) => void;
  onChangeFontSize: (size: number) => void;
  onToggleTrans: () => void;
}

export function LyricView({
  track,
  currentTime,
  fontSize,
  showTrans,
  onSeek,
  onChangeFontSize,
  onToggleTrans,
}: LyricViewProps) {
  const [lrc, setLrc] = useState('');
  const [transLrc, setTransLrc] = useState<string | undefined>(undefined);
  const [offsetMs, setOffsetMs] = useState(0);
  const [candidates, setCandidates] = useState<LyricCandidate[]>([]);
  const [selectedLabel, setSelectedLabel] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const scrollBoxRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const userScrollingUntil = useRef(0);

  // Load saved or auto-fetched lyric whenever track changes
  useEffect(() => {
    if (!track) {
      setLrc('');
      setTransLrc(undefined);
      setCandidates([]);
      return;
    }

    let cancelled = false;
    (async () => {
      setLoading(true);
      const saved = await getSavedLyric(track.id);
      if (cancelled) return;

      const defaultQuery = cleanTitleForLyric(track.name);
      setSearchQuery(defaultQuery);

      if (saved?.lrc) {
        setLrc(saved.lrc);
        setTransLrc(saved.transLrc);
        setOffsetMs(saved.offsetMs || 0);
        setSelectedLabel(saved.candidateLabel || '');
        setLoading(false);
        return;
      }

      setOffsetMs(0);
      setLrc('');
      setTransLrc(undefined);
      setSelectedLabel('');

      try {
        const list = await searchLyricCandidates(defaultQuery);
        if (cancelled) return;
        setCandidates(list);
        if (list[0]) {
          const fetched = await fetchLyricByCandidate(list[0]);
          if (cancelled) return;
          setLrc(fetched.lrc);
          setTransLrc(fetched.transLrc);
          setSelectedLabel(list[0].label);
          await saveLyricEntry({
            songId: track.id,
            lrc: fetched.lrc,
            transLrc: fetched.transLrc,
            offsetMs: 0,
            candidateLabel: list[0].label,
          });
        }
      } catch {
        // ignore network errors
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [track?.id]);

  const parsedLines = useMemo(() => parseLrc(lrc, transLrc), [lrc, transLrc]);

  const activeIndex = useMemo(() => {
    if (parsedLines.length === 0) return -1;
    const ms = currentTime * 1000 + offsetMs;
    let idx = -1;
    for (let i = 0; i < parsedLines.length; i++) {
      if (parsedLines[i].timeMs <= ms) idx = i;
      else break;
    }
    return idx;
  }, [parsedLines, currentTime, offsetMs]);

  useEffect(() => {
    if (activeIndex < 0) return;
    if (Date.now() < userScrollingUntil.current) return;
    const el = lineRefs.current[activeIndex];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIndex]);

  const nudgeOffset = async (deltaMs: number) => {
    const next = offsetMs + deltaMs;
    setOffsetMs(next);
    if (track) {
      await saveLyricEntry({
        songId: track.id,
        lrc,
        transLrc,
        offsetMs: next,
        candidateLabel: selectedLabel,
      });
    }
  };

  const handleManualSearch = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    setLoading(true);
    try {
      const list = await searchLyricCandidates(q);
      setCandidates(list);
    } finally {
      setLoading(false);
    }
  };

  const handlePickCandidate = async (candidate: LyricCandidate) => {
    if (!track) return;
    setLoading(true);
    try {
      const fetched = await fetchLyricByCandidate(candidate);
      setLrc(fetched.lrc);
      setTransLrc(fetched.transLrc);
      setSelectedLabel(candidate.label);
      setSearchOpen(false);
      await saveLyricEntry({
        songId: track.id,
        lrc: fetched.lrc,
        transLrc: fetched.transLrc,
        offsetMs,
        candidateLabel: candidate.label,
      });
    } finally {
      setLoading(false);
    }
  };

  if (!track) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-400">
        <Music2 className="h-8 w-8 text-violet-400/50" />
        <span>选择一首歌曲开始播放即可查看同步歌词</span>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 min-h-0">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-black/5 dark:border-white/5 bg-black/[0.03] dark:bg-white/[0.04] px-2.5 py-1.5 text-[11px] shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void nudgeOffset(-500)}
            title="歌词提前 0.5 秒"
            className="rounded px-1.5 py-0.5 bg-black/5 dark:bg-white/10 hover:bg-violet-500/20"
          >
            -0.5s
          </button>
          <span className="tabular-nums text-slate-400 px-1">
            {offsetMs === 0 ? '0ms' : `${offsetMs > 0 ? '+' : ''}${offsetMs}ms`}
          </span>
          <button
            type="button"
            onClick={() => void nudgeOffset(500)}
            title="歌词延后 0.5 秒"
            className="rounded px-1.5 py-0.5 bg-black/5 dark:bg-white/10 hover:bg-violet-500/20"
          >
            +0.5s
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleTrans}
            title="显示/隐藏翻译歌词"
            className={`rounded p-1 ${
              showTrans
                ? 'bg-violet-500/20 text-violet-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Languages className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeFontSize(Math.max(12, fontSize - 1))}
            title="缩小字号"
            className="rounded p-1 text-slate-400 hover:text-slate-200"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeFontSize(Math.min(28, fontSize + 1))}
            title="放大字号"
            className="rounded p-1 text-slate-400 hover:text-slate-200"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            title="手动搜歌词（QQ音乐 + 网易云）"
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
              searchOpen
                ? 'bg-violet-600 text-white'
                : 'bg-black/5 dark:bg-white/10 hover:bg-violet-500/20'
            }`}
          >
            <Search className="h-3 w-3" />
            换歌词
          </button>
        </div>
      </div>

      {/* Manual Lyric Search Popover */}
      {searchOpen && (
        <div className="rounded-xl border border-violet-500/30 bg-black/[0.04] dark:bg-obsidian-850 p-2.5 space-y-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleManualSearch();
              }}
              placeholder="输入歌名或歌手搜歌词..."
              className="flex-1 min-w-0 rounded-lg border border-black/10 dark:border-white/10 bg-transparent px-2.5 py-1 text-xs focus:border-violet-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleManualSearch()}
              className="rounded-lg bg-violet-600 px-2.5 py-1 text-xs text-white"
            >
              搜
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="p-1 text-slate-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="max-h-36 overflow-y-auto space-y-1">
            {candidates.map((c) => (
              <button
                key={`${c.source}-${c.id}`}
                type="button"
                onClick={() => void handlePickCandidate(c)}
                className={`w-full truncate rounded-lg px-2 py-1 text-left text-[11px] hover:bg-violet-500/20 ${
                  selectedLabel === c.label ? 'bg-violet-500/20 text-violet-300' : ''
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Synced Lyrics List */}
      <div
        ref={scrollBoxRef}
        onWheel={() => {
          userScrollingUntil.current = Date.now() + 3000;
        }}
        onTouchStart={() => {
          userScrollingUntil.current = Date.now() + 3000;
        }}
        className="flex-1 min-h-0 overflow-y-auto px-2 py-6 space-y-3 text-center"
      >
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
            正在匹配歌词...
          </div>
        ) : parsedLines.length === 0 ? (
          <div className="py-10 space-y-2 text-xs text-slate-400">
            <p>暂未找到歌词（纯音乐或需手动搜索）</p>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="rounded-lg bg-violet-500/15 px-3 py-1.5 text-violet-400 hover:bg-violet-500/25"
            >
              手动搜索歌词
            </button>
          </div>
        ) : (
          parsedLines.map((line, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={`${line.timeMs}-${idx}`}
                ref={(el) => {
                  lineRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => onSeek(Math.max(0, (line.timeMs - offsetMs) / 1000))}
                style={{ fontSize: `${active ? fontSize + 2 : fontSize}px` }}
                className={`block w-full rounded-lg px-2 py-1 transition-all duration-200 leading-relaxed ${
                  active
                    ? 'font-bold text-violet-500 dark:text-violet-300 scale-[1.02]'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <div>{line.text}</div>
                {showTrans && line.trans && (
                  <div className="text-[0.82em] opacity-80 mt-0.5">{line.trans}</div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
