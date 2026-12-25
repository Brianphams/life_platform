"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  CheckCircle,
  Microphone,
  PauseCircle,
  PlayCircle,
  StopCircle,
  WarningCircle,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";

export type VoiceMetricsData = {
  durationSec: number;
  wordCount: number;
  wpm: number;
  wpmBand: "SLOW" | "IDEAL" | "FAST";
  fillerCount: number;
  fillerRate: number;
  topFillers: Array<{ word: string; count: number }>;
  pauseCount: number;
  silenceRatio: number;
  durationBand: "TOO_SHORT" | "IDEAL" | "TOO_LONG";
  deliveryScore: number;
  deliveryFeedback: string[];
};

export type VoiceMetaPayload = {
  durationSec: number;
  pauseCount: number;
  silenceRatio: number;
};

type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((ev: {
    resultIndex: number;
    results: ArrayLike<{
      isFinal: boolean;
      0: { transcript: string; confidence?: number };
    }>;
  }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const MAX_RECORD_SEC = 180; // 3 minutes max per interview answer
const WAVE_BARS = 20;
const TARGET_WAV_SAMPLE_RATE = 16_000;
const MAX_WAV_BYTES = 7.5 * 1024 * 1024;
const STOP_TAIL_GRACE_MS = 220;

function pickSupportedAudioMime(): string {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const m of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === "function" &&
      MediaRecorder.isTypeSupported(m)
    ) {
      return m;
    }
  }
  return "";
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Không đọc được dữ liệu âm thanh."));
    reader.readAsDataURL(blob);
  });
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(
      offset,
      clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff),
      true,
    );
    offset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function estimateLocalVoiceMetrics(
  transcript: string,
  meta: VoiceMetaPayload,
): VoiceMetricsData {
  const words = transcript.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const dur = Math.max(1, meta.durationSec);
  const wpm = Math.round((wordCount / dur) * 60);
  const wpmBand: VoiceMetricsData["wpmBand"] =
    wpm < 95 ? "SLOW" : wpm > 165 ? "FAST" : "IDEAL";
  return {
    durationSec: dur,
    wordCount,
    wpm,
    wpmBand,
    fillerCount: 0,
    fillerRate: 0,
    topFillers: [],
    pauseCount: meta.pauseCount,
    silenceRatio: meta.silenceRatio,
    durationBand: dur < 20 ? "TOO_SHORT" : dur > 165 ? "TOO_LONG" : "IDEAL",
    deliveryScore: 85,
    deliveryFeedback: [],
  };
}

/**
 * Decode recorded audio into a clean, peak-normalized 16 kHz Mono PCM WAV
 * with leading/trailing dead-silence trimming (preserving 150ms–200ms padding)
 * while measuring honest duration & pause metrics on the full original audio.
 */
async function normalizeRecordingToWav(
  rawBlob: Blob,
  fallbackMime: string,
  fallbackMeta: VoiceMetaPayload,
): Promise<{ blob: Blob; mimeType: string; voiceMeta: VoiceMetaPayload }> {
  if (typeof window === "undefined") {
    return { blob: rawBlob, mimeType: fallbackMime, voiceMeta: fallbackMeta };
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  const OfflineCtx =
    window.OfflineAudioContext ||
    (
      window as unknown as {
        webkitOfflineAudioContext?: typeof OfflineAudioContext;
      }
    ).webkitOfflineAudioContext;

  if (!AudioCtx || !OfflineCtx) {
    return { blob: rawBlob, mimeType: fallbackMime, voiceMeta: fallbackMeta };
  }

  let decodeCtx: AudioContext | null = null;
  try {
    const arrayBuf = await rawBlob.arrayBuffer();
    decodeCtx = new AudioCtx();
    const decoded = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
    const exactDur = Math.max(0.5, decoded.duration);
    const targetFrames = Math.max(
      1,
      Math.ceil(exactDur * TARGET_WAV_SAMPLE_RATE),
    );
    if (targetFrames * 2 + 44 > MAX_WAV_BYTES) {
      return {
        blob: rawBlob,
        mimeType: fallbackMime,
        voiceMeta: {
          ...fallbackMeta,
          durationSec: Math.round(exactDur * 10) / 10,
        },
      };
    }

    const offline = new OfflineCtx(1, targetFrames, TARGET_WAV_SAMPLE_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    const pcm = new Float32Array(rendered.getChannelData(0));

    const frameSize = Math.round(TARGET_WAV_SAMPLE_RATE * 0.1);
    const frameRms: number[] = [];
    let peak = 0;
    for (let start = 0; start < pcm.length; start += frameSize) {
      const end = Math.min(pcm.length, start + frameSize);
      let sumSq = 0;
      for (let i = start; i < end; i++) {
        const s = pcm[i];
        const abs = Math.abs(s);
        if (abs > peak) peak = abs;
        sumSq += s * s;
      }
      frameRms.push(Math.sqrt(sumSq / Math.max(1, end - start)));
    }

    const sortedRms = [...frameRms].sort((a, b) => a - b);
    const noiseFloor =
      sortedRms[Math.floor(sortedRms.length * 0.15)] ?? 0.003;
    const speechThreshold = Math.max(0.006, Math.min(0.025, noiseFloor * 2.4));

    let silentFrames = 0;
    let speechStarted = false;
    let quietStreak = 0;
    let pauseCount = 0;
    let firstSpeechFrame = -1;
    let lastSpeechFrame = -1;
    for (let idx = 0; idx < frameRms.length; idx++) {
      const rms = frameRms[idx];
      if (rms < speechThreshold) {
        silentFrames += 1;
        if (speechStarted) {
          quietStreak += 1;
          if (quietStreak === 15) pauseCount += 1;
        }
      } else {
        speechStarted = true;
        quietStreak = 0;
        if (firstSpeechFrame < 0) firstSpeechFrame = idx;
        lastSpeechFrame = idx;
      }
    }

    if (peak > 0.004 && peak < 0.72) {
      const gain = Math.min(8, 0.84 / peak);
      for (let i = 0; i < pcm.length; i++) {
        pcm[i] = Math.max(-0.98, Math.min(0.98, pcm[i] * gain));
      }
    }

    // Trim long dead-air silence at the very beginning/end while keeping 200ms natural margins
    let finalPcm = pcm;
    if (firstSpeechFrame >= 0 && lastSpeechFrame >= firstSpeechFrame) {
      const padFrames = 2; // 200ms margin
      const startSample = Math.max(0, (firstSpeechFrame - padFrames) * frameSize);
      const endSample = Math.min(
        pcm.length,
        (lastSpeechFrame + 1 + padFrames) * frameSize,
      );
      if (endSample - startSample >= TARGET_WAV_SAMPLE_RATE * 0.4) {
        finalPcm = pcm.subarray(startSample, endSample);
      }
    }

    const wavBlob = encodeMonoWav(finalPcm, TARGET_WAV_SAMPLE_RATE);
    const silenceRatio =
      frameRms.length > 0
        ? Math.round((silentFrames / frameRms.length) * 100) / 100
        : fallbackMeta.silenceRatio;

    return {
      blob: wavBlob,
      mimeType: "audio/wav",
      voiceMeta: {
        durationSec: Math.max(1, Math.round(exactDur * 10) / 10),
        pauseCount,
        silenceRatio,
      },
    };
  } catch {
    return { blob: rawBlob, mimeType: fallbackMime, voiceMeta: fallbackMeta };
  } finally {
    if (decodeCtx) {
      decodeCtx.close().catch(() => {});
    }
  }
}

export function VoiceRecorder({
  industry,
  level,
  skillTag,
  disabled,
  stopSignal = 0,
  onBeforeRecord,
  onRecordingStateChange,
  onLiveTranscript,
  onTranscribed,
  onSwitchToText,
}: {
  industry: string;
  level: string;
  skillTag: string;
  disabled?: boolean;
  stopSignal?: number;
  onBeforeRecord?: () => void;
  onRecordingStateChange?: (recording: boolean, micEnergy: number) => void;
  onLiveTranscript?: (text: string) => void;
  onTranscribed: (payload: {
    transcript: string;
    voiceMeta: VoiceMetaPayload;
    voiceMetrics: VoiceMetricsData;
    piiRedacted?: string[];
  }) => void;
  onSwitchToText: () => void;
}) {
  const [browserSpeechSupported, setBrowserSpeechSupported] = useState(false);
  const [engine, setEngine] = useState<"browser" | "gemini">("gemini");
  const [state, setState] = useState<
    "idle" | "recording" | "paused" | "transcribing" | "ready"
  >("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [bars, setBars] = useState<number[]>(() => new Array(WAVE_BARS).fill(14));
  const [livePreview, setLivePreview] = useState("");
  const [playbackUrl, setPlaybackUrl] = useState<string>("");
  const [micLowHint, setMicLowHint] = useState(false);
  const [warning, setWarning] = useState("");
  const [error, setError] = useState("");
  const [transcribeNotice, setTranscribeNotice] = useState("");
  const [canRetryTranscribe, setCanRetryTranscribe] = useState(false);
  const [canContinueWithGemini, setCanContinueWithGemini] = useState(false);
  const appendPrefixRef = useRef("");

  // Detect browser SpeechRecognition on client mount & proactively avoid known network-blocked browsers (Brave / WebView / broken session)
  useEffect(() => {
    const supported = Boolean(getSpeechRecognitionCtor());
    setBrowserSpeechSupported(supported);
    if (!supported) return;

    let brokenInSession = false;
    try {
      brokenInSession = window.sessionStorage.getItem("hmb_browser_stt_unavailable") === "1";
    } catch {
      // ignore storage errors
    }
    const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
    const isInAppWebView = /FBAN|FBAV|Instagram|Line|Zalo|Messenger/i.test(ua);
    if (brokenInSession || isInAppWebView) {
      setEngine("gemini");
      return;
    }

    setEngine("browser");
    const navAny = navigator as unknown as { brave?: { isBrave?: () => Promise<boolean> } };
    if (navAny?.brave?.isBrave) {
      navAny.brave
        .isBrave()
        .then((isBrave) => {
          if (isBrave) setEngine("gemini");
        })
        .catch(() => {});
    }
  }, []);

  // Shared refs
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const meterRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedRef = useRef(0);
  const pauseCountRef = useRef(0);

  // Browser SpeechRecognition refs (Desktop + Android/iOS mobile-safe)
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const wantListeningRef = useRef(false);
  const finalSegmentsRef = useRef<string[]>([]);
  const interimTextRef = useRef("");
  const lastFinalNormRef = useRef("");
  const lastFinalAtRef = useRef(0);
  const lastResultAtRef = useRef(0);
  const consecutiveErrorsRef = useRef(0);

  // Gemini MediaRecorder refs
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const stoppingRef = useRef(false);
  const lastRecordingRef = useRef<{
    blob: Blob;
    mimeType: string;
    voiceMeta: VoiceMetaPayload;
  } | null>(null);
  const totalSamplesRef = useRef(0);
  const silentSamplesRef = useRef(0);
  const speechStartedRef = useRef(false);
  const currentSilenceTicksRef = useRef(0);
  const maxLiveRmsRef = useRef(0);

  const stopTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterRef.current) {
      clearInterval(meterRef.current);
      meterRef.current = null;
    }
    if (tailTimerRef.current) {
      clearTimeout(tailTimerRef.current);
      tailTimerRef.current = null;
    }
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const releaseMedia = useCallback(() => {
    stopTimers();
    wantListeningRef.current = false;
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.onstop = null;
        recorderRef.current.ondataavailable = null;
        recorderRef.current.stop();
      } catch {
        // ignore
      }
      recorderRef.current = null;
    }
    if (speechRecRef.current) {
      try {
        speechRecRef.current.onend = null;
        speechRecRef.current.onerror = null;
        speechRecRef.current.onresult = null;
        speechRecRef.current.abort();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      analyserRef.current = null;
    }
  }, [stopTimers]);

  useEffect(() => {
    return () => releaseMedia();
  }, [releaseMedia]);

  // Immediately stop & release microphone whenever parent submits/grades or disables the recorder
  const forceStopMicrophone = useCallback(() => {
    cancelledRef.current = true;
    stoppingRef.current = false;
    wantListeningRef.current = false;
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.onstop = null;
        rec.ondataavailable = null;
        rec.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    releaseMedia();
    finalSegmentsRef.current = [];
    interimTextRef.current = "";
    setLivePreview("");
    setElapsedSec(0);
    elapsedRef.current = 0;
    setBars(new Array(WAVE_BARS).fill(14));
    setState((prev) => (prev === "recording" || prev === "paused" ? "idle" : prev));
  }, [releaseMedia]);

  const prevStopSignalRef = useRef(stopSignal);
  useEffect(() => {
    if (stopSignal !== prevStopSignalRef.current) {
      prevStopSignalRef.current = stopSignal;
      forceStopMicrophone();
    }
  }, [stopSignal, forceStopMicrophone]);

  useEffect(() => {
    if (disabled && (state === "recording" || state === "paused")) {
      forceStopMicrophone();
    }
  }, [disabled, state, forceStopMicrophone]);

  useEffect(() => {
    if (!onRecordingStateChange) return;
    if (state === "recording") {
      const avg =
        bars.length > 0
          ? bars.reduce((s, b) => s + Number(b || 0), 0) / (bars.length * 100)
          : 0.3;
      onRecordingStateChange(true, Math.max(0.1, Math.min(1, avg)));
    } else {
      onRecordingStateChange(false, 0);
    }
  }, [state, bars, onRecordingStateChange]);

  useEffect(() => {
    return () => {
      if (playbackUrl) URL.revokeObjectURL(playbackUrl);
    };
  }, [playbackUrl]);

  // ============================================================================
  // MODE 1: DIRECT BROWSER SPEECH RECOGNITION (vi-VN, REAL-TIME, MOBILE-SAFE)
  // ============================================================================
  const finalizeBrowserSpeech = useCallback(
    (cancel = false) => {
      wantListeningRef.current = false;
      stopTimers();
      const rec = speechRecRef.current;
      if (rec) {
        try {
          rec.onend = null;
          rec.onerror = null;
          rec.onresult = null;
          if (cancel) rec.abort();
          else rec.stop();
        } catch {
          // ignore
        }
        speechRecRef.current = null;
      }

      if (cancel) {
        finalSegmentsRef.current = [];
        interimTextRef.current = "";
        setLivePreview("");
        setElapsedSec(0);
        elapsedRef.current = 0;
        setBars(new Array(WAVE_BARS).fill(14));
        setState("idle");
        setWarning("");
        setError("");
        return;
      }

      const fullTranscript = [
        ...finalSegmentsRef.current,
        interimTextRef.current.trim(),
      ]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      const durationSec = Math.max(1, elapsedRef.current);
      const voiceMeta: VoiceMetaPayload = {
        durationSec,
        pauseCount: pauseCountRef.current,
        silenceRatio: 0.12,
      };

      setBars(new Array(WAVE_BARS).fill(14));
      if (!fullTranscript) {
        setWarning(
          "Chưa nghe thấy lời nói rõ ràng từ micro. Bạn hãy thử nói lại gần micro hơn hoặc chuyển sang chế độ Ghi âm.",
        );
        setState("idle");
        return;
      }

      const metrics = estimateLocalVoiceMetrics(fullTranscript, voiceMeta);
      setLivePreview(fullTranscript);
      setState("ready");
      setTranscribeNotice(
        `Đã ghi nhận trực tiếp ${formatDotNumber(metrics.wordCount)} từ trong ${formatDotNumber(durationSec)} giây (~${formatDotNumber(metrics.wpm)} từ/phút). Bạn có thể xem lại bên dưới rồi bấm chấm điểm ngay!`,
      );
      onTranscribed({
        transcript: fullTranscript,
        voiceMeta,
        voiceMetrics: metrics,
      });
    },
    [onTranscribed, stopTimers],
  );

  function startBrowserSpeech() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setEngine("gemini");
      void startGeminiRecording();
      return;
    }

    onBeforeRecord?.();
    setError("");
    setWarning("");
    setTranscribeNotice("");
    setLivePreview("");
    setCanRetryTranscribe(false);
    setCanContinueWithGemini(false);
    appendPrefixRef.current = "";

    finalSegmentsRef.current = [];
    interimTextRef.current = "";
    lastFinalNormRef.current = "";
    lastFinalAtRef.current = 0;
    lastResultAtRef.current = Date.now();
    consecutiveErrorsRef.current = 0;
    elapsedRef.current = 0;
    pauseCountRef.current = 0;
    setElapsedSec(0);
    wantListeningRef.current = true;

    const getCapturedText = () =>
      [...finalSegmentsRef.current, interimTextRef.current.trim()]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

    const detachRec = () => {
      const active = speechRecRef.current;
      if (active) {
        try {
          active.onend = null;
          active.onerror = null;
          active.onresult = null;
          active.abort();
        } catch {
          // ignore
        }
        speechRecRef.current = null;
      }
    };

    const createAndStart = () => {
      if (!wantListeningRef.current) return;
      const rec = new Ctor();
      rec.lang = "vi-VN";
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      speechRecRef.current = rec;

      rec.onresult = (ev) => {
        consecutiveErrorsRef.current = 0;
        try {
          window.sessionStorage.removeItem("hmb_browser_stt_unavailable");
        } catch {
          // ignore
        }
        const now = Date.now();
        if (lastResultAtRef.current > 0 && now - lastResultAtRef.current > 1800) {
          pauseCountRef.current += 1;
        }
        lastResultAtRef.current = now;

        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const item = ev.results[i];
          const text = String(item?.[0]?.transcript || "").trim();
          if (!text) continue;
          if (item.isFinal) {
            // Android Chrome duplicate-result guard: skip identical consecutive isFinal bursts
            const norm = text.toLowerCase().replace(/\s+/g, " ");
            const isDup =
              norm === lastFinalNormRef.current &&
              now - lastFinalAtRef.current < 2200;
            if (!isDup) {
              finalSegmentsRef.current.push(text);
              lastFinalNormRef.current = norm;
              lastFinalAtRef.current = now;
            }
          } else {
            interim += (interim ? " " : "") + text;
          }
        }
        interimTextRef.current = interim;

        const combined = getCapturedText();
        setLivePreview(combined);
        if (combined) onLiveTranscript?.(combined);

        // Gently animate waveform bars on live speech activity
        setBars((prev) => [
          ...prev.slice(1),
          Math.min(92, 32 + ((combined.length * 11) % 58)),
        ]);
      };

      rec.onerror = (ev) => {
        const code = String(ev?.error || "");
        if (code === "no-speech" || code === "aborted") {
          // Benign pause on mobile/desktop — let onend auto-restart smoothly
          return;
        }

        if (code === "audio-capture") {
          wantListeningRef.current = false;
          detachRec();
          stopTimers();
          setError(
            "Không tìm thấy micro hoặc micro đang bị ứng dụng khác sử dụng. Bạn hãy kiểm tra lại thiết bị đầu vào rồi thử lại.",
          );
          setState("idle");
          return;
        }

        if (code === "not-allowed") {
          wantListeningRef.current = false;
          detachRec();
          stopTimers();
          setError(
            "Trình duyệt đang chặn quyền Micro. Hãy cấp quyền Micro trên thanh địa chỉ rồi bấm nói lại, hoặc chuyển sang nhập chữ.",
          );
          setState("idle");
          return;
        }

        // Network / browser cloud-speech blocked (Edge, Brave, Cốc Cốc, corporate proxy) / unsupported vi-VN
        if (
          code === "network" ||
          code === "service-not-allowed" ||
          code === "language-not-supported"
        ) {
          const capturedSoFar = getCapturedText();
          const immediateFailure = !capturedSoFar && elapsedRef.current <= 3;

          if (immediateFailure || consecutiveErrorsRef.current >= 1) {
            wantListeningRef.current = false;
            detachRec();
            stopTimers();
            try {
              window.sessionStorage.setItem("hmb_browser_stt_unavailable", "1");
            } catch {
              // ignore
            }
            setEngine("gemini");

            if (!capturedSoFar) {
              // Zero-friction seamless switch straight into Gemini Audio recording!
              setError("");
              setWarning(
                code === "language-not-supported"
                  ? "Trình duyệt chưa hỗ trợ nhận diện tiếng Việt trực tiếp — đã tự động chuyển sang chế độ Ghi âm để bạn nói ngay."
                  : "Trình duyệt này đang không kết nối được nhận diện trực tiếp — đã tự động chuyển sang chế độ Ghi âm để bạn nói liền mạch.",
              );
              setState("idle");
              void startGeminiRecording(true);
              return;
            }

            // Mid-speech interruption: preserve 100% of captured text & offer 1-click Gemini continuation (append mode)!
            const durationSec = Math.max(1, elapsedRef.current);
            const voiceMeta: VoiceMetaPayload = {
              durationSec,
              pauseCount: pauseCountRef.current,
              silenceRatio: 0.12,
            };
            const metrics = estimateLocalVoiceMetrics(capturedSoFar, voiceMeta);
            appendPrefixRef.current = capturedSoFar;
            setLivePreview(capturedSoFar);
            onLiveTranscript?.(capturedSoFar);
            onTranscribed({
              transcript: capturedSoFar,
              voiceMeta,
              voiceMetrics: metrics,
            });
            setError("");
            setCanContinueWithGemini(true);
            setWarning(
              `Nhận diện trực tiếp vừa bị gián đoạn — đã giữ trọn ${metrics.wordCount} từ bạn vừa nói. Bạn có thể bấm "Nói tiếp" để bổ sung hoặc chấm điểm ngay.`,
            );
            setState("ready");
            return;
          }

          consecutiveErrorsRef.current += 1;
          return;
        }

        consecutiveErrorsRef.current += 1;
        if (consecutiveErrorsRef.current >= 2) {
          wantListeningRef.current = false;
          detachRec();
          stopTimers();
          const capturedSoFar = getCapturedText();
          setEngine("gemini");
          if (capturedSoFar) {
            appendPrefixRef.current = capturedSoFar;
            onLiveTranscript?.(capturedSoFar);
            setCanContinueWithGemini(true);
            setWarning(
              "Đã lưu tạm phần bạn vừa nói và chuyển sang chế độ Ghi âm để ổn định hơn.",
            );
            setState("ready");
          } else {
            setWarning(
              "Đã tự động chuyển sang chế độ Ghi âm để bạn tiếp tục nói ổn định hơn.",
            );
            setState("idle");
            void startGeminiRecording(true);
          }
        }
      };

      rec.onend = () => {
        // Commit any lingering interim phrase before auto-restarting across Android/iOS pause
        if (interimTextRef.current.trim()) {
          const tail = interimTextRef.current.trim();
          const norm = tail.toLowerCase().replace(/\s+/g, " ");
          if (norm !== lastFinalNormRef.current) {
            finalSegmentsRef.current.push(tail);
            lastFinalNormRef.current = norm;
            lastFinalAtRef.current = Date.now();
          }
          interimTextRef.current = "";
        }
        if (wantListeningRef.current && elapsedRef.current < MAX_RECORD_SEC) {
          const backoffMs = consecutiveErrorsRef.current > 0 ? 550 : 180;
          restartTimerRef.current = setTimeout(() => {
            if (!wantListeningRef.current) return;
            try {
              createAndStart();
            } catch {
              finalizeBrowserSpeech(false);
            }
          }, backoffMs);
        }
      };

      try {
        rec.start();
      } catch {
        wantListeningRef.current = false;
        detachRec();
        stopTimers();
        setEngine("gemini");
        setWarning(
          "Không thể mở nhận diện trực tiếp trên trình duyệt này — đã tự động chuyển sang chế độ Ghi âm.",
        );
        setState("idle");
        void startGeminiRecording(true);
      }
    };

    createAndStart();
    setState("recording");

    timerRef.current = setInterval(() => {
      if (!wantListeningRef.current) return;
      elapsedRef.current += 1;
      setElapsedSec(elapsedRef.current);
      if (elapsedRef.current >= MAX_RECORD_SEC) {
        finalizeBrowserSpeech(false);
      }
    }, 1000);

    // Subtle idle pulse so user clearly sees microphone is actively listening
    meterRef.current = setInterval(() => {
      if (!wantListeningRef.current) return;
      const idleMs = Date.now() - lastResultAtRef.current;
      const h = idleMs < 900 ? 45 + ((Date.now() / 70) % 40) : 16 + ((Date.now() / 160) % 14);
      setBars((prev) => [...prev.slice(1), Math.round(h)]);
    }, 140);
  }

  // ============================================================================
  // MODE 2: RECORD NORMALIZED 16KHZ WAV -> GEMINI AUDIO STT
  // ============================================================================
  async function transcribeBlob(
    blob: Blob,
    mimeType: string,
    voiceMeta: VoiceMetaPayload,
  ) {
    setState("transcribing");
    setWarning("");
    setError("");
    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await accountRequest("interview/voice/transcribe", "POST", {
        audioBase64,
        mimeType,
        durationSec: voiceMeta.durationSec,
        pauseCount: voiceMeta.pauseCount,
        silenceRatio: voiceMeta.silenceRatio,
        industry,
        level,
        skillTag,
      });

      if (!res?.ok || !res?.transcript) {
        setWarning(
          res?.lowAudioWarning ||
            "Chưa nghe rõ giọng nói trong đoạn ghi âm. Bạn có thể nghe lại bên dưới hoặc thử nói lại gần micro hơn.",
        );
        setCanRetryTranscribe(Boolean(lastRecordingRef.current));
        setState("idle");
        return;
      }

      setState("ready");
      setCanRetryTranscribe(false);
      setCanContinueWithGemini(false);
      const prefix = appendPrefixRef.current.trim();
      const mergedTranscript = prefix
        ? `${prefix} ${String(res.transcript).trim()}`.replace(/\s+/g, " ").trim()
        : String(res.transcript);
      appendPrefixRef.current = "";
      const finalMetrics = prefix
        ? estimateLocalVoiceMetrics(mergedTranscript, voiceMeta)
        : res.voiceMetrics;
      setTranscribeNotice(
        prefix
          ? `Đã nối tiếp lời nói (tổng ${formatDotNumber(finalMetrics?.wordCount || 0)} từ). Bạn có thể xem lại rồi bấm chấm điểm!`
          : `Đã chuyển trọn lời nói bằng AI (${formatDotNumber(res.voiceMetrics?.wordCount || 0)} từ · ${formatDotNumber(Math.round(voiceMeta.durationSec))} giây · ${formatDotNumber(res.voiceMetrics?.wpm || 0)} từ/phút). Bạn có thể xem lại bên dưới rồi bấm chấm điểm!`,
      );
      onTranscribed({
        transcript: mergedTranscript,
        voiceMeta,
        voiceMetrics: finalMetrics,
        piiRedacted: Array.isArray(res.piiRedacted) ? res.piiRedacted : [],
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể chuyển giọng nói lúc này. Bạn có thể thử lại hoặc nhập chữ.",
      );
      setCanRetryTranscribe(Boolean(lastRecordingRef.current));
      setState("idle");
    }
  }

  const stopGeminiRecording = useCallback(
    (cancel = false) => {
      if (stoppingRef.current && !cancel) return;
      cancelledRef.current = cancel;
      const rec = recorderRef.current;

      if (cancel) {
        stoppingRef.current = false;
        stopTimers();
        if (rec && rec.state !== "inactive") {
          try {
            rec.stop();
          } catch {
            // ignore
          }
        }
        releaseMedia();
        chunksRef.current = [];
        setState("idle");
        setElapsedSec(0);
        elapsedRef.current = 0;
        setMicLowHint(false);
        setBars(new Array(WAVE_BARS).fill(14));
        setWarning("");
        setError("");
        return;
      }

      if (!rec || rec.state === "inactive") {
        releaseMedia();
        setState("idle");
        return;
      }

      stoppingRef.current = true;
      stopTimers();
      setState("transcribing");

      const finishStop = () => {
        try {
          if (rec.state === "recording") {
            try {
              rec.requestData();
            } catch {
              // ignore
            }
          }
          if (rec.state !== "inactive") {
            rec.stop();
          } else {
            stoppingRef.current = false;
            releaseMedia();
          }
        } catch {
          stoppingRef.current = false;
          releaseMedia();
          setState("idle");
        }
      };

      if (rec.state === "recording") {
        tailTimerRef.current = setTimeout(finishStop, STOP_TAIL_GRACE_MS);
      } else {
        finishStop();
      }
    },
    [releaseMedia, stopTimers],
  );

  async function startGeminiRecording(preserveNotice = false) {
    if (disabled) return;
    onBeforeRecord?.();
    setError("");
    if (!preserveNotice) setWarning("");
    setTranscribeNotice("");
    setMicLowHint(false);
    setCanRetryTranscribe(false);
    setLivePreview("");
    cancelledRef.current = false;
    stoppingRef.current = false;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(
        "Trình duyệt này chưa hỗ trợ ghi âm micro. Bạn hãy chuyển sang chế độ nhập chữ hoặc mở bằng Chrome / Edge / Safari mới nhất.",
      );
      return;
    }

    if (playbackUrl) {
      URL.revokeObjectURL(playbackUrl);
      setPlaybackUrl("");
    }
    lastRecordingRef.current = null;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;

      const mimeType = pickSupportedAudioMime();
      const options: MediaRecorderOptions = {};
      if (mimeType) options.mimeType = mimeType;
      options.audioBitsPerSecond = 96_000;

      let rec: MediaRecorder;
      try {
        rec = new MediaRecorder(stream, options);
      } catch {
        rec = new MediaRecorder(stream);
      }
      recorderRef.current = rec;
      chunksRef.current = [];
      elapsedRef.current = 0;
      totalSamplesRef.current = 0;
      silentSamplesRef.current = 0;
      speechStartedRef.current = false;
      currentSilenceTicksRef.current = 0;
      pauseCountRef.current = 0;
      maxLiveRmsRef.current = 0;
      setElapsedSec(0);

      try {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (Ctx) {
          const ctx = new Ctx();
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
        }
      } catch {
        // graceful degrade
      }

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      rec.onstop = () => {
        stoppingRef.current = false;
        const wasCancelled = cancelledRef.current;
        const fallbackDurationSec = Math.max(1, elapsedRef.current);
        const totalSamples = Math.max(1, totalSamplesRef.current);
        const fallbackSilenceRatio =
          Math.round((silentSamplesRef.current / totalSamples) * 100) / 100;
        const fallbackPauseCount = pauseCountRef.current;

        const finalMime = rec.mimeType || mimeType || "audio/webm";
        const rawBlob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        releaseMedia();
        setMicLowHint(false);

        if (wasCancelled) return;
        if (rawBlob.size < 512) {
          setWarning(
            "Đoạn ghi âm quá ngắn. Hãy bấm micro và trình bày rõ ràng hơn.",
          );
          setState("idle");
          return;
        }

        void (async () => {
          const prepared = await normalizeRecordingToWav(rawBlob, finalMime, {
            durationSec: fallbackDurationSec,
            pauseCount: fallbackPauseCount,
            silenceRatio: fallbackSilenceRatio,
          });
          lastRecordingRef.current = prepared;
          const localUrl = URL.createObjectURL(prepared.blob);
          setPlaybackUrl(localUrl);
          await transcribeBlob(
            prepared.blob,
            prepared.mimeType,
            prepared.voiceMeta,
          );
        })();
      };

      rec.start();
      setState("recording");

      timerRef.current = setInterval(() => {
        if (recorderRef.current?.state !== "recording") return;
        elapsedRef.current += 1;
        setElapsedSec(elapsedRef.current);
        if (elapsedRef.current >= 3 && maxLiveRmsRef.current < 0.01) {
          setMicLowHint(true);
        }
        if (elapsedRef.current >= MAX_RECORD_SEC) {
          stopGeminiRecording(false);
        }
      }, 1000);

      meterRef.current = setInterval(() => {
        if (recorderRef.current?.state !== "recording") return;
        const analyser = analyserRef.current;
        if (!analyser) {
          setBars((prev) =>
            prev.map((_, idx) => 22 + ((idx * 13 + elapsedRef.current * 17) % 45)),
          );
          return;
        }
        const buf = new Uint8Array(analyser.fftSize);
        analyser.getByteTimeDomainData(buf);
        let sumSq = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / buf.length);
        if (rms > maxLiveRmsRef.current) maxLiveRmsRef.current = rms;
        if (rms >= 0.012) setMicLowHint(false);
        totalSamplesRef.current += 1;

        if (rms < 0.008) {
          silentSamplesRef.current += 1;
          if (speechStartedRef.current) {
            currentSilenceTicksRef.current += 1;
            if (currentSilenceTicksRef.current === 15) {
              pauseCountRef.current += 1;
            }
          }
        } else {
          speechStartedRef.current = true;
          currentSilenceTicksRef.current = 0;
        }

        const levelPct = Math.min(96, Math.max(12, Math.round(rms * 460)));
        setBars((prev) => [...prev.slice(1), levelPct]);
      }, 100);
    } catch (err: unknown) {
      releaseMedia();
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError(
          "Trình duyệt đang chặn quyền truy cập Micro. Hãy bấm biểu tượng ổ khóa trên thanh địa chỉ để cho phép Micro, hoặc chuyển sang nhập chữ.",
        );
      } else if (name === "NotFoundError") {
        setError(
          "Không tìm thấy thiết bị Micro trên máy này. Hãy cắm tai nghe có mic hoặc chuyển sang chế độ nhập chữ.",
        );
      } else {
        setError(
          "Không thể khởi động Micro lúc này. Hãy thử lại hoặc chuyển sang nhập chữ.",
        );
      }
      setState("idle");
    }
  }

  function handleStart() {
    if (disabled) return;
    if (engine === "browser") {
      appendPrefixRef.current = "";
      setCanContinueWithGemini(false);
      startBrowserSpeech();
    } else {
      if (!canContinueWithGemini) appendPrefixRef.current = "";
      void startGeminiRecording(false);
    }
  }

  function handleStop(cancel = false) {
    if (engine === "browser") finalizeBrowserSpeech(cancel);
    else stopGeminiRecording(cancel);
  }

  function togglePause() {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === "recording") {
      rec.pause();
      setState("paused");
    } else if (rec.state === "paused") {
      rec.resume();
      setState("recording");
    }
  }

  const pct = Math.min(100, Math.round((elapsedSec / MAX_RECORD_SEC) * 100));
  const inIdealZone = elapsedSec >= 45 && elapsedSec <= 150;
  const isActive = state === "recording" || state === "paused" || state === "transcribing";

  const statusLabel =
    state === "recording"
      ? "Đang ghi âm trực tiếp…"
      : state === "paused"
        ? "Đang tạm dừng ghi âm"
        : state === "transcribing"
          ? "AI đang chuyển giọng nói thành văn bản…"
          : state === "ready"
            ? "Đã ghi nhận câu trả lời"
            : "Sẵn sàng nói câu trả lời";

  const statusTone =
    state === "recording"
      ? "is-live"
      : state === "paused"
        ? "is-paused"
        : state === "transcribing"
          ? "is-busy"
          : state === "ready"
            ? "is-ready"
            : "is-idle";

  return (
    <div
      className={`voice-studio-card ${isActive ? "is-active" : "is-idle"}`}
      aria-label="Ghi âm trả lời phỏng vấn bằng giọng nói"
    >
      {/* Top Studio Status & Engine Selector Bar */}
      <div className="voice-studio-bar">
        <div className={`voice-studio-badge ${statusTone}`}>
          <span className={`voice-studio-dot ${statusTone}`} aria-hidden="true" />
          <span>{statusLabel}</span>
        </div>

        <div className="voice-studio-meta">
          {browserSpeechSupported && (state === "idle" || state === "ready") && (
            <div
              className="voice-studio-seg"
              role="group"
              aria-label="Chọn chế độ nhận diện giọng nói"
            >
              <button
                type="button"
                className={`voice-studio-seg-btn ${engine === "browser" ? "is-active" : ""}`}
                onClick={() => {
                  setEngine("browser");
                  setError("");
                  setWarning("");
                }}
              >
                Trực tiếp
              </button>
              <button
                type="button"
                className={`voice-studio-seg-btn ${engine === "gemini" ? "is-active" : ""}`}
                onClick={() => {
                  setEngine("gemini");
                  setError("");
                  setWarning("");
                }}
              >
                Ghi âm
              </button>
            </div>
          )}

          <span className={`voice-studio-timer ${inIdealZone ? "is-ideal" : ""}`}>
            {formatClock(elapsedSec)} / 03:00
          </span>
        </div>
      </div>

      {/* Centered Studio Action & Equalizer Stage */}
      <div className="voice-studio-stage">
        {state === "idle" || state === "ready" ? (
          <>
            <div className="voice-studio-controls">
              <button
                type="button"
                className="voice-studio-mic-cta"
                disabled={disabled}
                onClick={handleStart}
              >
                <span className="voice-studio-mic-icon" aria-hidden="true">
                  <Microphone size={18} weight="fill" />
                </span>
                <span>
                  {canContinueWithGemini && engine === "gemini"
                    ? "Nói tiếp"
                    : state === "ready"
                      ? "Ghi âm lại câu trả lời"
                      : engine === "browser"
                        ? "Bắt đầu nói câu trả lời"
                        : "Ghi âm"}
                </span>
              </button>

              {engine === "gemini" && canRetryTranscribe && lastRecordingRef.current && (
                <button
                  type="button"
                  className="voice-studio-ghost-btn"
                  disabled={disabled}
                  onClick={() => {
                    const saved = lastRecordingRef.current;
                    if (saved) {
                      void transcribeBlob(saved.blob, saved.mimeType, saved.voiceMeta);
                    }
                  }}
                >
                  <ArrowCounterClockwise size={15} /> Chuyển chữ lại
                </button>
              )}
            </div>

            {engine === "browser" && (
              <p className="voice-studio-hint">
                Nói tự nhiên 45–150 giây theo khung STAR — giọng nói của bạn sẽ tự động chuyển thành văn bản ngay bên dưới.
              </p>
            )}
          </>
        ) : state === "recording" || state === "paused" ? (
          <>
            <div className="voice-studio-eq" aria-hidden="true">
              {bars.map((h, i) => (
                <span
                  key={i}
                  className={`voice-studio-eq-bar ${state === "recording" ? "is-live" : ""}`}
                  style={{ height: `${state === "recording" ? h : 16}%` }}
                />
              ))}
            </div>

            <div className="voice-studio-progress-wrap">
              <div className="voice-progress-track">
                <div className="voice-ideal-zone" />
                <div className="voice-progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <div className="voice-studio-progress-scale">
                <span>0:00</span>
                <span>Khung lý tưởng 0:45 – 2:30</span>
                <span>3:00</span>
              </div>
            </div>

            <div className="voice-studio-controls">
              <button
                type="button"
                className="voice-studio-stop-btn"
                onClick={() => handleStop(false)}
              >
                <StopCircle size={17} weight="fill" />
                <span>{engine === "browser" ? "Hoàn tất & Lưu lời nói" : "Dừng & Chuyển chữ"}</span>
              </button>
              {engine === "gemini" && (
                <button
                  type="button"
                  className="voice-studio-ghost-btn"
                  onClick={togglePause}
                >
                  {state === "paused" ? (
                    <>
                      <PlayCircle size={16} /> Tiếp tục
                    </>
                  ) : (
                    <>
                      <PauseCircle size={16} /> Tạm dừng
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                className="voice-studio-ghost-btn"
                onClick={() => handleStop(true)}
              >
                <ArrowCounterClockwise size={15} /> Hủy
              </button>
            </div>
          </>
        ) : (
          <div className="voice-studio-busy">
            <span className="voice-studio-dot is-busy" aria-hidden="true" />
            <span>Đang chuẩn hóa âm thanh sang văn bản tiếng Việt…</span>
          </div>
        )}
      </div>

      {engine === "browser" && state === "recording" && (
        <div className="voice-studio-live-caption" role="status" aria-live="polite">
          <span className="voice-studio-live-label">Bản ghi trực tiếp</span>
          <p>{livePreview || "Hãy bắt đầu trình bày câu trả lời của bạn…"}</p>
        </div>
      )}

      {engine === "gemini" && state === "recording" && micLowHint && (
        <p role="status" className="voice-warn-note">
          <WarningCircle size={15} weight="fill" /> Âm lượng micro đang khá nhỏ — hãy nói gần micro hơn.
        </p>
      )}

      {engine === "gemini" && playbackUrl && state !== "recording" && state !== "paused" && (
        <div className="voice-playback-row">
          <span>Nghe lại bản thu</span>
          <audio controls src={playbackUrl} preload="metadata" />
        </div>
      )}

      {transcribeNotice && (
        <p role="status" className="voice-ok-note">
          <CheckCircle size={15} weight="fill" /> {transcribeNotice}
        </p>
      )}

      {warning && (
        <p role="status" className="voice-warn-note">
          <WarningCircle size={15} weight="fill" /> {warning}
        </p>
      )}

      {error && (
        <div role="alert" className="voice-err-box">
          <p>{error}</p>
          {engine === "browser" && (
            <button
              type="button"
              className="voice-studio-ghost-btn"
              onClick={() => {
                setEngine("gemini");
                setError("");
              }}
            >
              Chuyển sang chế độ Ghi âm
            </button>
          )}
        </div>
      )}
    </div>
  );
}
