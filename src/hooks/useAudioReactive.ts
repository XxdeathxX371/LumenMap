import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isDesktopSystemAudioLoopbackAvailable,
  isNativeSystemAudioLoopbackAvailable,
  startNativeSystemAudioLoopback,
  stopNativeSystemAudioLoopback,
  subscribeNativeLoopbackAudio,
  subscribeNativeLoopbackState,
} from '../utils/nativeProjector';

export const AUDIO_BINS = 64;

export interface AudioLevels {
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  beat?: boolean;
  detectedBpm?: number | null;
  isActive?: boolean;
  /** 64 logarithmically spaced spectrum magnitudes (0..255), smoothed for Poweramp-style bars */
  spectrum?: Uint8Array;
  /** 64 time-domain waveform samples (0..255, centered at 128) */
  waveform?: Uint8Array;
}

function createZeroSpectrum(): Uint8Array {
  return new Uint8Array(AUDIO_BINS);
}

function createFlatWaveform(): Uint8Array {
  const arr = new Uint8Array(AUDIO_BINS);
  arr.fill(128);
  return arr;
}

export function useAudioReactive() {
  const [active, setActive] = useState(false);
  const [source, setSource] = useState<'mic' | 'file' | 'system' | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detectedBpm, setDetectedBpm] = useState<number | null>(null);

  const levelsRef = useRef<AudioLevels>({
    bass: 0,
    mid: 0,
    treble: 0,
    energy: 0,
    beat: false,
    detectedBpm: null,
    isActive: false,
    spectrum: createZeroSpectrum(),
    waveform: createFlatWaveform(),
  });
  const smoothSpecRef = useRef<Float32Array>(new Float32Array(AUDIO_BINS));
  const smoothWaveRef = useRef<Float32Array>(new Float32Array(AUDIO_BINS).fill(128));
  const bassBaselineRef = useRef<number>(0);
  const lastBeatAtRef = useRef<number>(0);
  const beatTimesRef = useRef<number[]>([]);
  const lastBpmEmitRef = useRef<number>(0);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number>(0);
  const nativeLoopbackActiveRef = useRef<boolean>(false);
  const nativeLoopbackUnsubsRef = useRef<Array<() => void>>([]);

  const cleanupNativeLoopback = useCallback((stopService: boolean) => {
    nativeLoopbackUnsubsRef.current.forEach((fn) => fn());
    nativeLoopbackUnsubsRef.current = [];
    if (stopService && nativeLoopbackActiveRef.current) {
      stopNativeSystemAudioLoopback();
    }
    nativeLoopbackActiveRef.current = false;
  }, []);

  const stop = useCallback(() => {
    cleanupNativeLoopback(true);
    cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      if (audioElRef.current.src.startsWith('blob:')) {
        URL.revokeObjectURL(audioElRef.current.src);
      }
      audioElRef.current.removeAttribute('src');
      audioElRef.current = null;
    }
    if (ctxRef.current) {
      ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    analyserRef.current = null;
    bassBaselineRef.current = 0;
    beatTimesRef.current = [];
    smoothSpecRef.current.fill(0);
    smoothWaveRef.current.fill(128);
    levelsRef.current = {
      bass: 0,
      mid: 0,
      treble: 0,
      energy: 0,
      beat: false,
      detectedBpm: null,
      isActive: false,
      spectrum: createZeroSpectrum(),
      waveform: createFlatWaveform(),
    };
    setDetectedBpm(null);
    setActive(false);
    setSource(null);
    setFileName(null);
  }, [cleanupNativeLoopback]);

  const startLoop = useCallback((analyser: AnalyserNode) => {
    const freqBins = new Uint8Array(analyser.frequencyBinCount);
    const timeBins = new Uint8Array(analyser.fftSize);
    const specOut = new Uint8Array(AUDIO_BINS);
    const waveOut = new Uint8Array(AUDIO_BINS);

    const sample = () => {
      analyser.getByteFrequencyData(freqBins);
      analyser.getByteTimeDomainData(timeBins);
      const len = freqBins.length;
      const bassEnd = Math.max(4, Math.floor(len * 0.1));
      const midEnd = Math.max(bassEnd + 4, Math.floor(len * 0.45));

      let bassSum = 0;
      let midSum = 0;
      let trebleSum = 0;
      for (let i = 0; i < bassEnd; i++) bassSum += freqBins[i];
      for (let i = bassEnd; i < midEnd; i++) midSum += freqBins[i];
      for (let i = midEnd; i < len; i++) trebleSum += freqBins[i];

      const bass = bassSum / (bassEnd * 255);
      const mid = midSum / ((midEnd - bassEnd) * 255);
      const treble = trebleSum / (Math.max(1, len - midEnd) * 255);
      const energy = Math.min(1, bass * 0.55 + mid * 0.3 + treble * 0.15);

      // Logarithmic mapping across FFT bins so low/mid/high bars all dance musically
      const smoothSpec = smoothSpecRef.current;
      const maxBin = Math.max(2, Math.floor(len * 0.78));
      for (let i = 0; i < AUDIO_BINS; i++) {
        const t0 = i / AUDIO_BINS;
        const t1 = (i + 1) / AUDIO_BINS;
        const idx0 = Math.min(maxBin - 1, Math.floor(Math.pow(t0, 1.65) * maxBin));
        const idx1 = Math.min(maxBin, Math.max(idx0 + 1, Math.ceil(Math.pow(t1, 1.65) * maxBin)));
        let peak = 0;
        for (let j = idx0; j < idx1; j++) {
          if (freqBins[j] > peak) peak = freqBins[j];
        }
        // Subtle treble tilt so high bars stay lively
        const boosted = Math.min(255, peak * (0.95 + t0 * 0.52));
        // Fast attack, smooth Poweramp-like decay
        const attack = boosted > smoothSpec[i] ? 0.68 : 0.24;
        smoothSpec[i] = smoothSpec[i] + (boosted - smoothSpec[i]) * attack;
        specOut[i] = Math.round(smoothSpec[i]);
      }

      // Downsample time-domain waveform cleanly into 64 points
      const smoothWave = smoothWaveRef.current;
      const wLen = timeBins.length;
      for (let i = 0; i < AUDIO_BINS; i++) {
        const srcIdx = Math.min(wLen - 1, Math.floor((i / AUDIO_BINS) * wLen));
        const raw = timeBins[srcIdx];
        smoothWave[i] = smoothWave[i] * 0.35 + raw * 0.65;
        waveOut[i] = Math.round(smoothWave[i]);
      }

      const baseline = bassBaselineRef.current * 0.92 + bass * 0.08;
      bassBaselineRef.current = baseline;
      const now = performance.now();
      const beatHit = bass > 0.22 && bass > baseline * 1.28 && now - lastBeatAtRef.current > 240;
      let nextDetectedBpm = levelsRef.current.detectedBpm ?? null;
      if (beatHit) {
        lastBeatAtRef.current = now;
        const recent = beatTimesRef.current.filter((t) => now - t < 6500);
        recent.push(now);
        beatTimesRef.current = recent.slice(-16);
        if (recent.length >= 4 && now - lastBpmEmitRef.current > 600) {
          const intervals: number[] = [];
          for (let i = 1; i < recent.length; i++) {
            const dt = recent[i] - recent[i - 1];
            if (dt >= 300 && dt <= 1050) intervals.push(dt);
          }
          if (intervals.length >= 3) {
            intervals.sort((a, b) => a - b);
            const medianMs = intervals[Math.floor(intervals.length / 2)];
            let est = Math.round(60000 / medianMs);
            while (est < 70) est *= 2;
            while (est > 180) est = Math.round(est / 2);
            nextDetectedBpm = est;
            lastBpmEmitRef.current = now;
            setDetectedBpm(est);
          }
        }
      }

      const prev = levelsRef.current;
      levelsRef.current = {
        bass: prev.bass * 0.55 + bass * 0.45,
        mid: prev.mid * 0.6 + mid * 0.4,
        treble: prev.treble * 0.6 + treble * 0.4,
        energy: prev.energy * 0.55 + energy * 0.45,
        beat: beatHit || now - lastBeatAtRef.current < 90,
        detectedBpm: nextDetectedBpm,
        isActive: true,
        spectrum: specOut,
        waveform: waveOut,
      };
      rafRef.current = requestAnimationFrame(sample);
    };
    rafRef.current = requestAnimationFrame(sample);
  }, []);

  const setupAnalyser = (ctx: AudioContext) => {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.68;
    analyser.minDecibels = -85;
    analyser.maxDecibels = -18;
    return analyser;
  };

  const startMic = useCallback(async () => {
    stop();
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone API unavailable on this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = setupAnalyser(ctx);
      src.connect(analyser);

      streamRef.current = stream;
      ctxRef.current = ctx;
      analyserRef.current = analyser;
      setSource('mic');
      setActive(true);
      startLoop(analyser);
    } catch {
      setError('Microphone access denied. Try loading an audio file instead.');
    }
  }, [startLoop, stop]);

  const startFile = useCallback(
    async (file: File) => {
      stop();
      setError(null);
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const url = URL.createObjectURL(file);
        const audio = new Audio(url);
        audio.loop = true;
        audio.crossOrigin = 'anonymous';
        const src = ctx.createMediaElementSource(audio);
        const analyser = setupAnalyser(ctx);
        src.connect(analyser);
        analyser.connect(ctx.destination);
        await audio.play();

        audioElRef.current = audio;
        ctxRef.current = ctx;
        analyserRef.current = analyser;
        setSource('file');
        setFileName(file.name);
        setActive(true);
        startLoop(analyser);
      } catch {
        setError('Could not play that audio file.');
      }
    },
    [startLoop, stop],
  );

  const startSystemAudio = useCallback(async () => {
    stop();
    setError(null);

    // 1) Native Android 10+ internal playback capture (Spotify / YouTube / apps)
    if (isNativeSystemAudioLoopbackAvailable()) {
      nativeLoopbackActiveRef.current = true;
      const unsubAudio = subscribeNativeLoopbackAudio((frame) => {
        const spec = Array.isArray(frame.spectrum)
          ? Uint8Array.from(frame.spectrum.slice(0, AUDIO_BINS))
          : createZeroSpectrum();
        const wave = Array.isArray(frame.waveform)
          ? Uint8Array.from(frame.waveform.slice(0, AUDIO_BINS))
          : createFlatWaveform();
        levelsRef.current = {
          bass: frame.bass ?? 0,
          mid: frame.mid ?? 0,
          treble: frame.treble ?? 0,
          energy: frame.energy ?? 0,
          beat: Boolean(frame.beat),
          isActive: true,
          spectrum: spec,
          waveform: wave,
        };
      });
      const unsubState = subscribeNativeLoopbackState((st) => {
        if (st.active) {
          setSource('system');
          setFileName('Android System Audio');
          setActive(true);
          setError(null);
        } else {
          cleanupNativeLoopback(false);
          setActive(false);
          setSource(null);
          setFileName(null);
          if (st.error) setError(st.error);
        }
      });
      nativeLoopbackUnsubsRef.current = [unsubAudio, unsubState];
      const started = startNativeSystemAudioLoopback();
      if (!started) {
        cleanupNativeLoopback(false);
        setError('Could not start Android system audio capture.');
      }
      return;
    }

    // 2) Electron Windows WASAPI loopback or desktop browser tab/system share
    const md = navigator.mediaDevices as MediaDevices & {
      getDisplayMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
    };
    if (!md?.getDisplayMedia) {
      setError('System / tab audio capture is not supported in this browser. Use Microphone or load an Audio File.');
      return;
    }
    try {
      const displayStream = await md.getDisplayMedia({
        video: true,
        audio: true,
      });
      const audioTracks = displayStream.getAudioTracks();
      if (audioTracks.length === 0) {
        displayStream.getTracks().forEach((t) => t.stop());
        setError('No audio track shared. Check "Share audio" when picking a tab or screen.');
        return;
      }
      // Stop unnecessary video capture track so only audio stays live
      displayStream.getVideoTracks().forEach((t) => t.stop());
      const audioOnlyStream = new MediaStream(audioTracks);
      audioTracks[0].addEventListener('ended', () => {
        stop();
      });

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(audioOnlyStream);
      const analyser = setupAnalyser(ctx);
      src.connect(analyser);

      streamRef.current = audioOnlyStream;
      ctxRef.current = ctx;
      analyserRef.current = analyser;
      setSource('system');
      setFileName(isDesktopSystemAudioLoopbackAvailable() ? 'System Audio Loopback' : 'Tab / System Audio');
      setActive(true);
      startLoop(analyser);
    } catch {
      setError('System audio share cancelled or unavailable. Try Microphone or an Audio File.');
    }
  }, [cleanupNativeLoopback, startLoop, stop]);

  useEffect(() => stop, [stop]);

  return {
    active,
    source,
    fileName,
    error,
    detectedBpm,
    levelsRef,
    startMic,
    startFile,
    startSystemAudio,
    stop,
  };
}
