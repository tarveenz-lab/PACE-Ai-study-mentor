import React, { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, Play, RefreshCw } from 'lucide-react';
import type { MentorLocalizedCopy } from '../../domain/mentorUx';
import type { VoiceCaptureMode } from '../../domain/voiceStateMachine';

interface MentorOverflowMenuProps {
  copy: MentorLocalizedCopy;
  captureMode: VoiceCaptureMode;
  showCaptureModeToggle: boolean;
  onChangeCaptureMode: (mode: VoiceCaptureMode) => void;
  onOpenReplan: () => void;
  onStartOpenSession: () => void;
}

/**
 * Houses secondary Mentor utilities (Replan, Open Study Session, and optional
 * speech capture engine override) behind a clean 44x44px menu button so the
 * conversation canvas stays uncluttered.
 */
export const MentorOverflowMenu: React.FC<MentorOverflowMenuProps> = ({
  copy,
  captureMode,
  showCaptureModeToggle,
  onChangeCaptureMode,
  onOpenReplan,
  onStartOpenSession,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={copy.moreOptionsLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        data-testid="mentor-overflow-btn"
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#454B59] transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4355D6]"
      >
        <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          data-testid="mentor-overflow-menu"
          className="absolute right-0 top-full z-50 mt-1.5 w-64 rounded-2xl border border-[#E7E5E0] bg-white p-2 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onStartOpenSession();
            }}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1E2554] transition-colors hover:bg-[#F8F7F4]"
          >
            <Play
              className="h-3.5 w-3.5 shrink-0 fill-current text-[#4355D6]"
              aria-hidden="true"
            />
            <span>{copy.startSessionMenuLabel}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpenReplan();
            }}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1E2554] transition-colors hover:bg-[#F8F7F4]"
          >
            <RefreshCw
              className="h-3.5 w-3.5 shrink-0 text-[#4355D6]"
              aria-hidden="true"
            />
            <span>{copy.replanMenuLabel}</span>
          </button>

          {showCaptureModeToggle && (
            <div className="mt-1.5 border-t border-[#F0EDE6] px-2 pt-2.5 pb-1">
              <p className="px-1 text-[11px] font-medium text-[#646A7A]">
                {copy.speechModeTitle}
              </p>
              <div
                role="group"
                aria-label={copy.speechModeTitle}
                className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-[#F4F3EF] p-1 text-[11px]"
              >
                <button
                  type="button"
                  onClick={() => onChangeCaptureMode('auto')}
                  className={`min-h-[36px] rounded-lg px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                    captureMode !== 'recorder'
                      ? 'bg-white text-[#1E2554] shadow-2xs'
                      : 'text-[#646A7A] hover:text-[#1A1D26]'
                  }`}
                >
                  {copy.liveSpeechLabel}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeCaptureMode('recorder')}
                  className={`min-h-[36px] rounded-lg px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                    captureMode === 'recorder'
                      ? 'bg-white text-[#1E2554] shadow-2xs'
                      : 'text-[#646A7A] hover:text-[#1A1D26]'
                  }`}
                >
                  {copy.recordTranscribeLabel}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
