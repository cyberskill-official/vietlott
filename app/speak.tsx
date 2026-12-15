'use client';
// Mobile-first Vietnamese "read aloud" speaker:
// 1. Routes through iOS `navigator.audioSession.type = 'playback'` + synchronously unlocked Web Audio (`AudioContext`)
//    playing natural Vietnamese MP3 speech from `/api/tts` — works on iPhone even with the Silent Switch on,
//    on Samsung/Xiaomi Android phones without local `vi-VN` voices, in standalone PWAs, and in Zalo/Messenger WebViews.
// 2. Falls back offline to repaired Web Speech API (`speechSynthesis`) with GC protection, `voiceschanged` pre-warming,
//    queue resume, and race-free cancellation.
import { useEffect, useId, useState } from 'react';
import { normalizeSpokenVi } from '@/lib/speak_text';
import { Icon } from './icons';

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

type AudioSessionNavigator = Navigator & {
  audioSession?: { type: string };
};

let sharedAudioCtx: AudioContext | null = null;
const audioBufferCache = new Map<string, AudioBuffer>();
const MAX_CACHE_ITEMS = 24;

// Global references prevent iOS WebKit / Android Blink from garbage-collecting active playback mid-sentence.
let activeSource: AudioBufferSourceNode | null = null;
let activeHtmlAudio: HTMLAudioElement | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeAbort: AbortController | null = null;
let activeOwnerId: string | null = null;
let cancelTimer: ReturnType<typeof setTimeout> | null = null;
let cachedVoices: SpeechSynthesisVoice[] = [];

const listeners = new Set<() => void>();
function notifyListeners() {
  for (const fn of listeners) fn();
}

function setOwner(id: string | null) {
  activeOwnerId = id;
  notifyListeners();
}

function configurePlaybackSession() {
  if (typeof navigator === 'undefined') return;
  try {
    const nav = navigator as AudioSessionNavigator;
    if (nav.audioSession && nav.audioSession.type !== 'playback') {
      nav.audioSession.type = 'playback';
    }
  } catch {
    // Ignore on browsers that do not implement navigator.audioSession.
  }
}

/** Synchronously creates and unlocks Web Audio inside the user tap gesture (required by iOS Safari & mobile WebViews). */
function unlockAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as WebkitWindow).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new Ctor();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    // Play a 1-sample silent buffer synchronously in the gesture frame to unlock iOS audio output hardware.
    const silent = sharedAudioCtx.createBuffer(1, 1, 22050);
    const src = sharedAudioCtx.createBufferSource();
    src.buffer = silent;
    src.connect(sharedAudioCtx.destination);
    src.start(0);
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function stopSpeaking() {
  if (cancelTimer) {
    clearTimeout(cancelTimer);
    cancelTimer = null;
  }
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (activeSource) {
    try {
      activeSource.onended = null;
      activeSource.stop();
      activeSource.disconnect();
    } catch {}
    activeSource = null;
  }
  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.onended = null;
      activeHtmlAudio.onerror = null;
      activeHtmlAudio.pause();
      activeHtmlAudio.removeAttribute('src');
    } catch {}
    activeHtmlAudio = null;
  }
  activeUtterance = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      if (speechSynthesis.speaking || speechSynthesis.pending) {
        speechSynthesis.cancel();
      }
    } catch {}
  }
  if (activeOwnerId !== null) {
    setOwner(null);
  }
}

function pickVietnameseVoice(): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined' || !('speechSynthesis' in window))
    return undefined;
  const voices =
    cachedVoices.length > 0 ? cachedVoices : speechSynthesis.getVoices();
  if (voices.length > 0) cachedVoices = voices;
  return (
    voices.find((v) => v.lang.toLowerCase() === 'vi-vn' && v.localService) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('vi'))
  );
}

function speakWithWebSpeech(text: string, ownerId: string): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    setOwner(null);
    return false;
  }
  const normalized = normalizeSpokenVi(text);
  if (!normalized) {
    setOwner(null);
    return false;
  }

  const startUtterance = () => {
    try {
      speechSynthesis.resume();
    } catch {}
    const u = new SpeechSynthesisUtterance(normalized);
    u.lang = 'vi-VN';
    u.rate = 0.9;
    const v = pickVietnameseVoice();
    if (v) u.voice = v;
    u.onend = () => {
      if (activeUtterance === u) {
        activeUtterance = null;
        if (activeOwnerId === ownerId) setOwner(null);
      }
    };
    u.onerror = () => {
      if (activeUtterance === u) {
        activeUtterance = null;
        if (activeOwnerId === ownerId) setOwner(null);
      }
    };
    activeUtterance = u;
    speechSynthesis.speak(u);
  };

  try {
    // Calling cancel() synchronously right before speak() drops the new utterance on Android Chrome & iOS Safari.
    if (speechSynthesis.speaking || speechSynthesis.pending) {
      speechSynthesis.cancel();
      cancelTimer = setTimeout(() => {
        cancelTimer = null;
        if (activeOwnerId === ownerId) startUtterance();
      }, 50);
    } else {
      startUtterance();
    }
    return true;
  } catch {
    setOwner(null);
    return false;
  }
}

async function playCloudTts(
  rawText: string,
  ownerId: string,
  ctx: AudioContext | null,
  signal: AbortSignal,
): Promise<boolean> {
  const normalized = normalizeSpokenVi(rawText);
  if (!normalized) return false;
  const ttsUrl = `/api/tts?q=${encodeURIComponent(normalized)}`;

  if (ctx) {
    let decoded = audioBufferCache.get(normalized);
    if (!decoded) {
      const res = await fetch(ttsUrl, { signal });
      if (!res.ok) return false;
      const bytes = await res.arrayBuffer();
      if (signal.aborted) return true;
      decoded = await ctx.decodeAudioData(bytes.slice(0));
      if (audioBufferCache.size >= MAX_CACHE_ITEMS) {
        const oldest = audioBufferCache.keys().next().value;
        if (oldest) audioBufferCache.delete(oldest);
      }
      audioBufferCache.set(normalized, decoded);
    }
    if (signal.aborted || activeOwnerId !== ownerId) return true;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const source = ctx.createBufferSource();
    source.buffer = decoded;
    source.connect(ctx.destination);
    source.onended = () => {
      if (activeSource === source) {
        activeSource = null;
        if (activeOwnerId === ownerId) setOwner(null);
      }
    };
    activeSource = source;
    source.start(0);
    return true;
  }

  if (typeof Audio !== 'undefined') {
    const audio = new Audio(ttsUrl);
    audio.preload = 'auto';
    activeHtmlAudio = audio;
    audio.onended = () => {
      if (activeHtmlAudio === audio) {
        activeHtmlAudio = null;
        if (activeOwnerId === ownerId) setOwner(null);
      }
    };
    audio.onerror = () => {
      if (activeHtmlAudio === audio) {
        activeHtmlAudio = null;
      }
      if (activeOwnerId === ownerId) setOwner(null);
    };
    await audio.play();
    return true;
  }

  return false;
}

export function say(text: string, ownerId = 'imperative') {
  const clean = text.trim();
  if (!clean) return;

  if (activeOwnerId === ownerId) {
    stopSpeaking();
    return;
  }

  stopSpeaking();
  configurePlaybackSession();
  const ctx = unlockAudioContext();
  const abort = new AbortController();
  activeAbort = abort;
  setOwner(ownerId);

  // When offline, skip the network hop and speak immediately via local engine.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    speakWithWebSpeech(clean, ownerId);
    return;
  }

  void playCloudTts(clean, ownerId, ctx, abort.signal)
    .then((ok) => {
      if (!ok && !abort.signal.aborted && activeOwnerId === ownerId) {
        speakWithWebSpeech(clean, ownerId);
      }
    })
    .catch(() => {
      if (!abort.signal.aborted && activeOwnerId === ownerId) {
        speakWithWebSpeech(clean, ownerId);
      }
    });
}

function canPlaySpeech(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as WebkitWindow;
  return Boolean(
    window.AudioContext ||
      w.webkitAudioContext ||
      typeof Audio !== 'undefined' ||
      'speechSynthesis' in window,
  );
}

/** Icon button by default; with children it is a text link or pill button. Tapping again while speaking stops playback. */
export function SpeakButton({
  text,
  label,
  className,
  children,
}: {
  text: () => string;
  label: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const id = useId();
  const [can, setCan] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setCan(canPlaySpeech());
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        cachedVoices = speechSynthesis.getVoices();
        const onVoices = () => {
          try {
            cachedVoices = speechSynthesis.getVoices();
          } catch {}
        };
        speechSynthesis.addEventListener?.('voiceschanged', onVoices);
        return () => {
          speechSynthesis.removeEventListener?.('voiceschanged', onVoices);
        };
      } catch {}
    }
  }, []);

  useEffect(() => {
    const sync = () => setSpeaking(activeOwnerId === id);
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
      if (activeOwnerId === id) stopSpeaking();
    };
  }, [id]);

  if (!can) return null;
  const baseCls = className ?? (children ? 'linkish' : 'iconbtn sm');
  const fullCls = `${baseCls}${speaking ? ' is-speaking' : ''}`;
  return (
    <span className="speak-wrap">
      <button
        className={fullCls}
        type="button"
        onClick={() => say(text(), id)}
        aria-label={children ? undefined : label}
        aria-pressed={speaking}
        title={speaking ? 'Đang đọc — chạm để dừng' : label}
      >
        {children ? (
          speaking ? (
            <>
              <Icon name="speak" size={16} /> Đang đọc…
            </>
          ) : (
            children
          )
        ) : (
          <Icon name="speak" />
        )}
      </button>
      {speaking && !children && (
        <span className="speak-status" aria-hidden="true">
          Đang đọc…
        </span>
      )}
      <span className="sr-only" aria-live="polite">
        {speaking ? 'Đang đọc' : ''}
      </span>
    </span>
  );
}
