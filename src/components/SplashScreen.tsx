import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LUMENMAP_ICON_URL } from '../types/studio';

interface SplashScreenProps {
  disableAnimations?: boolean;
  customTitle?: string;
  customSubtitle?: string;
  skipSplash?: boolean;
  onFinish: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  disableAnimations = false,
  customTitle = 'LumenMap',
  customSubtitle = 'Projection Mapping Studio',
  skipSplash = false,
  onFinish,
}) => {
  const [progressStarted, setProgressStarted] = useState(disableAnimations);
  const [fadingOut, setFadingOut] = useState(false);
  const doneRef = useRef(false);
  const finishTimerRef = useRef<number | null>(null);

  const finishOnce = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onFinish();
  }, [onFinish]);

  const handleSkip = useCallback(() => {
    if (doneRef.current) return;
    if (disableAnimations || skipSplash) {
      finishOnce();
      return;
    }
    setFadingOut(true);
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
    }
    finishTimerRef.current = window.setTimeout(finishOnce, 220);
  }, [disableAnimations, finishOnce, skipSplash]);

  useEffect(() => {
    if (skipSplash) {
      finishOnce();
      return;
    }
    let rafId = 0;
    if (!disableAnimations) {
      rafId = window.requestAnimationFrame(() => {
        setProgressStarted(true);
      });
    }

    const fadeDelay = disableAnimations ? 260 : 1250;
    const totalDelay = disableAnimations ? 420 : 1650;

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, fadeDelay);

    finishTimerRef.current = window.setTimeout(() => {
      finishOnce();
    }, totalDelay);

    const onKeyDown = () => handleSkip();
    window.addEventListener('keydown', onKeyDown, { once: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.clearTimeout(fadeTimer);
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [disableAnimations, finishOnce, handleSkip, skipSplash]);

  if (skipSplash) return null;

  const trimmedTitle = customTitle.trim() || 'LumenMap';
  const isDefaultBrand = trimmedTitle.toLowerCase() === 'lumenmap';

  return (
    <div
      onClick={handleSkip}
      role="status"
      aria-label={`Loading ${trimmedTitle}`}
      className={`fixed inset-0 z-[100] flex cursor-pointer select-none flex-col items-center justify-center overflow-hidden bg-[#161424] ${
        disableAnimations ? '' : 'transition-opacity duration-[380ms] ease-out'
      } ${fadingOut ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
    >
      {/* Subtle ambient glow matching the official icon */}
      <div className="pointer-events-none absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-[#8B7CF6]/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-[#34D399]/10 blur-3xl" />

      <div
        className={`relative flex flex-col items-center ${
          disableAnimations ? '' : 'transition-all duration-500 ease-out'
        } ${
          progressStarted ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
        }`}
      >
        <div className="relative mb-6 flex items-center justify-center">
          <div className="pointer-events-none absolute inset-0 rounded-3xl bg-gradient-to-br from-[#8B7CF6]/35 to-[#34D399]/25 blur-xl" />
          <img
            src={LUMENMAP_ICON_URL}
            alt={`${trimmedTitle} icon`}
            className="relative h-24 w-24 rounded-3xl border border-white/10 object-cover shadow-2xl shadow-black/60 sm:h-28 sm:w-28"
          />
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {isDefaultBrand ? (
            <>
              Lumen
              <span className="bg-gradient-to-r from-[#8B7CF6] to-[#34D399] bg-clip-text text-transparent">
                Map
              </span>
            </>
          ) : (
            trimmedTitle
          )}
        </h1>
        <p className="mt-1.5 text-xs font-medium tracking-[0.2em] text-[#9E99B8] uppercase">
          {customSubtitle.trim() || 'Projection Mapping Studio'}
        </p>

        {/* Minimal loading progress bar */}
        <div className="mt-8 h-1 w-44 overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className={`h-full rounded-full bg-gradient-to-r from-[#8B7CF6] to-[#34D399] ${
              disableAnimations
                ? 'w-full'
                : `transition-[width] duration-[1200ms] ease-out ${
                    progressStarted ? 'w-full' : 'w-0'
                  }`
            }`}
          />
        </div>
      </div>

      <span className="absolute bottom-8 text-[11px] font-medium tracking-wide text-[#9E99B8]/60">
        Tap to skip
      </span>
    </div>
  );
};
