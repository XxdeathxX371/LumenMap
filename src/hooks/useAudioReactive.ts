import { useCallback, useEffect, useRef, useState } from 'react';

export interface AudioLevels {
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  beat?: boolean;
}

export function useAudioReactive() {
  const [active, setActive] = useState(false);
  const [source, setSource] = useState<'mic' | 'file' | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const levelsRef = useRef<AudioLevels>({ bass: 0, mid: 0, treble: 0, energy: 0, beat: false });
  const bassBaselineRef = useRef<number>(0);
  const lastBeatAtRef = useRef<number>(0);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number>(0);

  const stop = useCallback(() => {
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
    levelsRef.current = { bass: 0, mid: 0, treble: 0, energy: 0, beat: false };
    setActive(false);
    setSource(null);
    setFileName(null);
  }, []);

  const startLoop = useCallback((analyser: AnalyserNode) => {
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const sample = () => {
      analyser.getByteFrequencyData(bins);
      const len = bins.length;
      const bassEnd = Math.max(4, Math.floor(len * 0.1));
      const midEnd = Math.max(bassEnd + 4, Math.floor(len * 0.45));

      let bassSum = 0;
      let midSum = 0;
      let trebleSum = 0;
      for (let i = 0; i < bassEnd; i++) bassSum += bins[i];
      for (let i = bassEnd; i < midEnd; i++) midSum += bins[i];
      for (let i = midEnd; i < len; i++) trebleSum += bins[i];

      const bass = bassSum / (bassEnd * 255);
      const mid = midSum / ((midEnd - bassEnd) * 255);
      const treble = trebleSum / (Math.max(1, len - midEnd) * 255);
      const energy = Math.min(1, bass * 0.55 + mid * 0.3 + treble * 0.15);

      const baseline = bassBaselineRef.current * 0.92 + bass * 0.08;
      bassBaselineRef.current = baseline;
      const now = performance.now();
      const beatHit = bass > 0.24 && bass > baseline * 1.32 && now - lastBeatAtRef.current > 160;
      if (beatHit) {
        lastBeatAtRef.current = now;
      }

      const prev = levelsRef.current;
      levelsRef.current = {
        bass: prev.bass * 0.6 + bass * 0.4,
        mid: prev.mid * 0.65 + mid * 0.35,
        treble: prev.treble * 0.65 + treble * 0.35,
        energy: prev.energy * 0.6 + energy * 0.4,
        beat: beatHit || (now - lastBeatAtRef.current < 90),
      };
      rafRef.current = requestAnimationFrame(sample);
    };
    rafRef.current = requestAnimationFrame(sample);
  }, []);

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
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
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
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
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

  useEffect(() => stop, [stop]);

  return {
    active,
    source,
    fileName,
    error,
    levelsRef,
    startMic,
    startFile,
    stop,
  };
}
