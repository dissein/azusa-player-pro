import { Disc3 } from 'lucide-react';

interface AmbientCoverProps {
  src?: string;
  alt?: string;
  sizeClass?: string;
  isPlaying?: boolean;
  glow?: boolean;
}

export function AmbientCover({
  src,
  alt = 'cover',
  sizeClass = 'w-14 h-14',
  isPlaying = false,
  glow = true,
}: AmbientCoverProps) {
  return (
    <div className={`relative shrink-0 ${sizeClass}`}>
      {glow && src && (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 h-full w-full scale-110 rounded-xl object-cover blur-xl opacity-45 transition-opacity duration-500 ${
            isPlaying ? 'opacity-60' : 'opacity-30'
          }`}
        />
      )}
      <div className="relative h-full w-full overflow-hidden rounded-xl border border-black/10 dark:border-white/10 bg-slate-200 dark:bg-obsidian-800 shadow-lg flex items-center justify-center">
        {src ? (
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          <Disc3 className="h-1/2 w-1/2 text-violet-400/70" />
        )}
      </div>
    </div>
  );
}
