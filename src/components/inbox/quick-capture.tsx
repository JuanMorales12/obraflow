"use client";

import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { FileAudio, ImageIcon, Loader2, Mic, X } from "lucide-react";
import { AUDIO_EXTENSIONS, AUDIO_MIME_TYPES } from "@/lib/ai/schema";
import { useI18n } from "@/components/providers/i18n-provider";
import { useDemo } from "@/components/providers/demo-store";
import { Button, Kbd } from "@/components/ui/primitives";

const AUDIO_ACCEPT = [...AUDIO_EXTENSIONS, "audio/*"].join(",");

function isAudioFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return (
    AUDIO_EXTENSIONS.some((ext) => name.endsWith(ext)) ||
    (AUDIO_MIME_TYPES as readonly string[]).includes(file.type.toLowerCase())
  );
}

function Attachment({ icon, name, onRemove, removeLabel }: { icon: "audio" | "photo"; name: string; onRemove: () => void; removeLabel: string }) {
  const Icon = icon === "audio" ? FileAudio : ImageIcon;
  return (
    <span className="inline-flex h-6 max-w-full items-center gap-1.5 rounded-md border border-hairline bg-white pl-2 pr-1 text-[12px] text-secondary">
      <Icon size={12} strokeWidth={1.75} className="shrink-0 text-muted" aria-hidden />
      <span className="truncate">{name}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        className="flex size-4 items-center justify-center rounded-[4px] text-aux hover:bg-subtle hover:text-ink"
      >
        <X size={12} aria-hidden />
      </button>
    </span>
  );
}

/** Quiet composer at the bottom of the inbox list: type a note or attach audio/photo. */
export function QuickCapture() {
  const { t } = useI18n();
  const { processNote } = useDemo();
  const [text, setText] = useState("");
  const [audio, setAudio] = useState<File | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const audioInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  const onAudio = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;
    if (!isAudioFile(file)) {
      setError(t.capture.invalidAudio);
      return;
    }
    setError(null);
    setAudio(file);
  };

  const onPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError(t.capture.invalidPhoto);
      return;
    }
    setError(null);
    setPhoto(file);
  };

  const submit = async () => {
    if (busy) return;
    if (!audio && text.trim().length < 3) {
      setError(t.capture.emptyInput);
      return;
    }
    setError(null);
    setBusy(true);
    const ok = await processNote({ text, audio, photo });
    setBusy(false);
    if (ok) {
      setText("");
      setAudio(null);
      setPhoto(null);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div className="shrink-0 border-t border-hairline bg-white px-3 pb-3 pt-2.5">
      <label htmlFor="quick-capture" className="mb-1.5 block text-[11px] font-medium text-muted">
        {t.capture.label}
      </label>
      <textarea
        id="quick-capture"
        rows={2}
        value={text}
        maxLength={4000}
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={onKeyDown}
        placeholder={t.capture.placeholder}
        aria-label={t.capture.textareaLabel}
        className="block w-full resize-none rounded-md border border-hairline bg-white px-2.5 py-1.5 text-[13px] leading-snug text-ink placeholder:text-aux"
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-aux">
        <span>{t.capture.examplesLabel}:</span>
        {t.capture.examples.map((example, i) => (
          <span key={example} className="inline-flex items-center gap-1.5">
            {i > 0 ? <span aria-hidden>·</span> : null}
            <button
              type="button"
              onClick={() => setText(example)}
              className="rounded-[3px] text-muted underline-offset-2 hover:text-ink hover:underline"
            >
              {example}
            </button>
          </span>
        ))}
      </div>

      {audio || photo ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {audio ? (
            <Attachment icon="audio" name={audio.name} onRemove={() => setAudio(null)} removeLabel={t.capture.remove(audio.name)} />
          ) : null}
          {photo ? (
            <Attachment icon="photo" name={photo.name} onRemove={() => setPhoto(null)} removeLabel={t.capture.remove(photo.name)} />
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-1.5 text-[12px] text-reject">
          {error}
        </p>
      ) : null}

      <div className="mt-2 flex items-center gap-1">
        <input ref={audioInput} type="file" accept={AUDIO_ACCEPT} onChange={onAudio} className="hidden" tabIndex={-1} aria-hidden />
        <input ref={photoInput} type="file" accept="image/*" onChange={onPhoto} className="hidden" tabIndex={-1} aria-hidden />
        <Button variant="ghost" size="sm" onClick={() => audioInput.current?.click()} title={t.capture.attachAudioLabel}>
          <Mic size={14} strokeWidth={1.75} aria-hidden />
          {t.capture.attachAudio}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => photoInput.current?.click()} title={t.capture.attachPhotoLabel}>
          <ImageIcon size={14} strokeWidth={1.75} aria-hidden />
          {t.capture.attachPhoto}
        </Button>
        <span className="ml-auto hidden items-center text-[11px] text-aux min-[1100px]:inline-flex">
          <Kbd>{t.capture.submitHint}</Kbd>
        </span>
        <Button size="sm" onClick={() => void submit()} disabled={busy} className="ml-1.5">
          {busy ? <Loader2 size={12} className="animate-spin" aria-hidden /> : null}
          {busy ? t.capture.processing : t.capture.process}
        </Button>
      </div>
    </div>
  );
}
