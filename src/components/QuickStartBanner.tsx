import React from 'react';
import { ArrowRight, X } from 'lucide-react';

interface QuickStartBannerProps {
  onDismiss: () => void;
  onStepConnect: () => void;
  onStepAddShape: () => void;
  onStepWarp: () => void;
}

export const QuickStartBanner: React.FC<QuickStartBannerProps> = ({
  onDismiss,
  onStepConnect,
  onStepAddShape,
  onStepWarp,
}) => {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-2xl items-center gap-2 rounded-2xl border border-[#34D399]/35 bg-[#242136]/95 px-3 py-2 shadow-xl">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-[#F1EFFA] sm:text-xs">
          <button
            type="button"
            onClick={onStepConnect}
            className="whitespace-nowrap rounded-md px-1.5 py-0.5 transition-colors hover:bg-white/10 hover:text-[#34D399]"
          >
            <span className="mr-1 font-mono text-[#34D399]">1.</span>Connect projector
          </button>
          <ArrowRight className="h-3 w-3 shrink-0 text-[#9E99B8]" aria-hidden="true" />
          <button
            type="button"
            onClick={onStepAddShape}
            className="whitespace-nowrap rounded-md px-1.5 py-0.5 transition-colors hover:bg-white/10 hover:text-[#34D399]"
          >
            <span className="mr-1 font-mono text-[#34D399]">2.</span>Add a shape
          </button>
          <ArrowRight className="h-3 w-3 shrink-0 text-[#9E99B8]" aria-hidden="true" />
          <button
            type="button"
            onClick={onStepWarp}
            className="whitespace-nowrap rounded-md px-1.5 py-0.5 transition-colors hover:bg-white/10 hover:text-[#34D399]"
          >
            <span className="mr-1 font-mono text-[#34D399]">3.</span>Drag corners onto your wall
          </button>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss quick-start guide"
          className="ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#9E99B8] transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
