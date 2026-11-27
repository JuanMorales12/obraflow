"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDuration } from "@/lib/format";
import { useI18n } from "@/components/providers/i18n-provider";

interface AudioPlayerProps {
  seedKey: string;
  fileName: string;
  durationSec: number | null;
  url: string | null;
}

const BAR_COUNT = 64;

/** Deterministic bar heights (0.2–1) so each note keeps the same waveform. */
function waveform(seedKey: string): number[] {
  let seed = 0;
  for (const ch of seedKey) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const next = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let x = seed;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: BAR_COUNT }, (_, i) => {
    const envelope = 0.55 + 0.45 * Math.sin((i / BAR_COUNT) * Math.PI);
    return Math.max(0.18, Math.min(1, envelope * (0.35 + next() * 0.75)));
  });
}

/**
 * Minimal player: 28px play button, gray bars with the played part in ink,
 * tabular duration and a 1× / 1.5× rate toggle. Real files use an <audio>
 * element; notes without a bundled url animate the playhead only.
 */
export function AudioPlayer({ seedKey, fileName, durationSec, url }: AudioPlayerProps) {
  const { t } = useI18n();
  const audioRef = useRef<HTMLAudioElement>(null);
  const startedAtRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [loadedDuration, setLoadedDuration] = useState<number | null>(null);
  const [rate, setRate] = useState<1 | 1.5>(1);
  const bars = useMemo(() => waveform(seedKey), [seedKey]);
  const duration = loadedDuration ?? durationSec ?? 0;
  const simulated = !url;

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);

  useEffect(() => {
    if (!playing || !simulated || duration <= 0) return;
    const id = setInterval(() => {
      const elapsed = ((performance.now() - startedAtRef.current) / 1000) * rate;
      if (elapsed >= duration) {
        setPlaying(false);
        setProgress(0);
      } else {
        setProgress(elapsed / duration);
      }
    }, 80);
    return () => clearInterval(id);
  }, [playing, simulated, duration, rate]);

  const toggle = () => {
    if (simulated) {
      if (!playing) startedAtRef.current = performance.now() - (progress * duration * 1000) / rate;
      setPlaying((p) => !p);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.playbackRate = rate;
      void el.play().then(
        () => setPlaying(true),
        () => setPlaying(false),
      );
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const seek = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    setProgress(ratio);
    if (simulated) {
      startedAtRef.current = performance.now() - (ratio * duration * 1000) / rate;
    } else if (audioRef.current && duration > 0) {
      audioRef.current.currentTime = ratio * duration;
    }
  };

  const toggleRate = () => {
    const next: 1 | 1.5 = rate === 1 ? 1.5 : 1;
    if (simulated && playing) {
      const elapsed = progress * duration;
      startedAtRef.current = performance.now() - (elapsed * 1000) / next;
    }
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const played = Math.round(progress * BAR_COUNT);

  return (
    <div className="flex h-12 items-center gap-3 rounded-md border border-hairline px-2.5">
      {url ? (
        <audio
          ref={audioRef}
          src={url}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d)) setLoadedDuration(d);
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) setProgress(el.currentTime / el.duration);
          }}
          onEnded={() => {
            setPlaying(false);
            setProgress(0);
          }}
          className="hidden"
        />
      ) : null}
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? t.detail.pause : t.detail.play}
        title={simulated ? t.detail.seedAudio : undefined}
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ink text-white transition-colors hover:bg-ink-hover"
      >
        {playing ? <Pause size={12} fill="currentColor" aria-hidden /> : <Play size={12} fill="currentColor" className="ml-px" aria-hidden />}
      </button>
      <div
        role="slider"
        tabIndex={-1}
        aria-label={t.detail.playbackPosition}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(progress * duration)}
        onClick={seek}
        className="flex h-7 min-w-0 flex-1 cursor-pointer items-center justify-between gap-[2px] overflow-hidden"
      >
        {bars.map((h, i) => (
          <span
            key={i}
            className={cn("min-w-px max-w-[2px] flex-1 rounded-full", i < played ? "bg-ink" : "bg-wave")}
            style={{ height: `${Math.round(h * 24)}px` }}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={toggleRate}
        aria-label={t.detail.playbackRate}
        title={t.detail.playbackRate}
        className="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[11px] tabular-nums text-muted transition-colors hover:bg-subtle hover:text-ink"
      >
        {rate === 1 ? "1×" : "1.5×"}
      </button>
      <div className="flex shrink-0 flex-col items-end leading-tight">
        <span className="text-[12px] tabular-nums text-ink">
          {duration > 0 ? `${formatDuration(progress * duration)} / ${formatDuration(duration)}` : "—"}
        </span>
        <span className="max-w-[200px] truncate text-[11px] text-aux" title={simulated ? `${fileName} — ${t.detail.seedAudio}` : fileName}>
          {fileName}
        </span>
      </div>
    </div>
  );
}
