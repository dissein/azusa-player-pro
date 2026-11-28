import { Crown, RefreshCw, Sparkles, UserCheck, Volume2 } from 'lucide-react';
import {
  EQ_FREQUENCIES,
  EQ_PRESETS,
  type AudioQualityPref,
  type AudioSettings,
  type BiliUserInfo,
  type EqPreset,
} from '../../lib/types';

interface AudioPanelProps {
  audio: AudioSettings;
  user: BiliUserInfo;
  onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  onRefreshUser: () => void;
}

const QUALITY_OPTIONS: Array<{
  value: AudioQualityPref;
  title: string;
  desc: string;
}> = [
  { value: 'auto', title: '自动最高', desc: '优先 Hi-Res FLAC，否则 192K AAC' },
  { value: 'flac', title: 'Hi-Res FLAC', desc: '无损音质（需 B 站大会员及片源支持）' },
  { value: 'high', title: '192K 高品质', desc: '高码率 AAC，加载极快且省流量' },
  { value: 'medium', title: '132K 标准', desc: '均衡音质与流量' },
  { value: 'low', title: '64K 极速省流', desc: '弱网环境秒加载' },
];

const FREQ_LABELS = ['60Hz', '230Hz', '910Hz', '3.6k', '14k'];

export function AudioPanel({
  audio,
  user,
  onUpdateAudio,
  onRefreshUser,
}: AudioPanelProps) {
  const applyPreset = (preset: Exclude<EqPreset, 'custom'>) => {
    onUpdateAudio({
      eqEnabled: preset !== 'flat',
      eqPreset: preset,
      eqGains: [...EQ_PRESETS[preset].gains] as [number, number, number, number, number],
    });
  };

  const handleBandChange = (idx: number, val: number) => {
    const next = [...audio.eqGains] as [number, number, number, number, number];
    next[idx] = val;
    onUpdateAudio({
      eqEnabled: true,
      eqPreset: 'custom',
      eqGains: next,
    });
  };

  return (
    <div className="space-y-4 text-sm">
      {/* Bilibili Account Status */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] p-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {user.face ? (
            <img
              src={user.face}
              alt={user.uname}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-full object-cover border border-white/15 shrink-0"
            />
          ) : (
            <div className="h-9 w-9 rounded-full bg-violet-500/15 flex items-center justify-center shrink-0">
              <UserCheck className="h-4 w-4 text-violet-400" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-medium truncate">
                {user.isLogin ? user.uname : '未检测到 B 站登录'}
              </span>
              {user.vipStatus === 1 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-pink-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-pink-400">
                  <Crown className="h-2.5 w-2.5" />
                  大会员
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {user.isLogin
                ? user.vipStatus === 1
                  ? '已解锁 Hi-Res FLAC 无损音频流与个人收藏夹'
                  : '已登录，可一键导入个人 B 站收藏夹'
                : '在任意标签页登录 bilibili.com 即可解锁更高音质'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefreshUser}
          title="刷新 B 站登录状态"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-black/5 dark:hover:bg-white/10 hover:text-violet-400 shrink-0"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* Audio Quality Selector */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          音频流音质偏好
        </div>
        <div className="grid grid-cols-1 gap-1.5">
          {QUALITY_OPTIONS.map((opt) => {
            const active = audio.qualityPref === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateAudio({ qualityPref: opt.value })}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                  active
                    ? 'border-violet-500/60 bg-violet-500/15 text-violet-600 dark:text-violet-200'
                    : 'border-black/10 dark:border-white/10 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold">{opt.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</div>
                </div>
                <div
                  className={`h-3.5 w-3.5 rounded-full border-2 ${
                    active ? 'border-violet-400 bg-violet-500' : 'border-slate-400/50'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Loudness Normalization */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] p-3 flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Volume2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
          <div>
            <div className="text-xs font-semibold">智能响度均衡 (DRC)</div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              平衡不同 UP 主视频音量忽大忽小的问题，防止切歌刺耳
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={audio.normalizeLoudness}
          onClick={() => onUpdateAudio({ normalizeLoudness: !audio.normalizeLoudness })}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
            audio.normalizeLoudness ? 'bg-violet-500' : 'bg-slate-400/40'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
              audio.normalizeLoudness ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* 5-Band EQ */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">5 段均衡器 (EQ)</span>
          <button
            type="button"
            role="switch"
            aria-checked={audio.eqEnabled}
            onClick={() => onUpdateAudio({ eqEnabled: !audio.eqEnabled })}
            className={`relative h-5 w-9 rounded-full transition-colors ${
              audio.eqEnabled ? 'bg-violet-500' : 'bg-slate-400/40'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                audio.eqEnabled ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(EQ_PRESETS) as Array<Exclude<EqPreset, 'custom'>>).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                audio.eqPreset === key
                  ? 'bg-violet-500 text-white'
                  : 'bg-black/5 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-violet-500/20'
              }`}
            >
              {EQ_PRESETS[key].label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-5 gap-2 pt-1">
          {EQ_FREQUENCIES.map((_, idx) => {
            const gain = audio.eqGains[idx] ?? 0;
            return (
              <div key={FREQ_LABELS[idx]} className="flex flex-col items-center gap-1">
                <span className="text-[10px] tabular-nums text-violet-400 font-medium">
                  {gain > 0 ? `+${gain.toFixed(1)}` : gain.toFixed(1)}
                </span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={gain}
                  onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                  className="h-20 w-1.5 cursor-pointer accent-violet-500"
                  style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                />
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  {FREQ_LABELS[idx]}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Global Shortcuts Hint */}
      <div className="rounded-xl border border-black/5 dark:border-white/5 px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
        <div className="font-medium text-slate-600 dark:text-slate-300">全局快捷键（任意网页可用）</div>
        <div className="grid grid-cols-2 gap-1">
          <span>播放/暂停：Alt+Shift+P</span>
          <span>侧边栏：Alt+Shift+S</span>
          <span>上一首：Alt+Shift+←</span>
          <span>下一首：Alt+Shift+→</span>
        </div>
      </div>
    </div>
  );
}
