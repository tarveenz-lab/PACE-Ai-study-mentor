import React, { useEffect, useRef, useState } from 'react';
import {
  FOLD_STATE_META,
  shouldFoldAnimate,
  type FoldSize,
  type FoldState,
} from '../../domain/foldStates';
import {
  DEFAULT_STANDALONE_FOLD_ASSETS,
  FOLD_BRAND_BOARD_SRC,
  type FoldStandaloneAssetMap,
} from './foldAssets';

export type FoldVariant = 'badge' | 'seamless';

export interface FoldProps {
  /** Behavioral state driven by FoldController or explicit static override */
  state: FoldState;
  /** Fixed pixel dimensions so state transitions never cause layout shift */
  size?: FoldSize;
  /** 'badge' keeps the framed circular medallion; 'seamless' feathers Fold organically into warm companion surfaces */
  variant?: FoldVariant;
  /** Render completely still regardless of state (e.g. during deep focus) */
  staticMode?: boolean;
  /** Enable or disable subtle CSS transitions and micro-motion */
  animated?: boolean;
  /** Optional drop-in standalone transparent per-state asset URLs */
  customAssets?: FoldStandaloneAssetMap;
  /** Optional additional wrapper classes */
  className?: string;
  /** Accessible label override; omit or pass decorative=true for purely accompanying instances */
  ariaLabel?: string;
  /** Mark decorative when screen-reader status is already spoken by adjacent UI */
  decorative?: boolean;
  /** Optional test ID for deterministic verification */
  testId?: string;
}

const SIZE_CLASSES: Record<FoldSize, string> = {
  xs: 'h-9 w-9',
  sm: 'h-12 w-12',
  md: 'h-[72px] w-[72px]',
  lg: 'h-[96px] w-[96px]',
};

const SPRITE_POSITION_CLASS: Record<FoldState, string> = {
  idle: 'fold-sprite-idle',
  listening: 'fold-sprite-listening',
  thinking: 'fold-sprite-thinking',
  speaking: 'fold-sprite-speaking',
  encouraging: 'fold-sprite-encouraging',
  resting: 'fold-sprite-resting',
};

const BACKDROP_CLASS: Record<FoldState, string> = {
  idle: 'bg-[#FEF6F3] border-[#EAE4DC]',
  listening: 'bg-[#FEF6F3] border-[#FFC94D]/70 ring-2 ring-[#FFC94D]/25',
  thinking: 'bg-[#FDFAF7] border-[#CDB8EA]/80 ring-2 ring-[#CDB8EA]/25',
  speaking: 'bg-[#FEF6F3] border-[#BFD3EE] ring-2 ring-[#BFD3EE]/35',
  encouraging: 'bg-[#FDFAF7] border-[#FFC94D]/80 ring-2 ring-[#FFC94D]/30',
  resting: 'bg-[#FBF0EC] border-[#EAE4DC] opacity-90',
};

const MOTION_CLASS: Record<FoldState, string> = {
  idle: 'fold-motion-idle',
  listening: 'fold-motion-listening',
  thinking: 'fold-motion-thinking',
  speaking: 'fold-motion-speaking',
  encouraging: 'fold-motion-encouraging',
  resting: '',
};

const SEAMLESS_MOTION_CLASS: Record<FoldState, string> = {
  idle: 'fold-motion-idle',
  listening: 'fold-seamless-listening',
  thinking: 'fold-seamless-thinking',
  speaking: 'fold-motion-speaking',
  encouraging: 'fold-motion-encouraging',
  resting: '',
};

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => setReduced(media.matches);
    handleChange();

    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', handleChange);
      return () => media.removeEventListener('change', handleChange);
    }
    media.addListener(handleChange);
    return () => media.removeListener(handleChange);
  }, []);

  return reduced;
}

/**
 * Reusable renderer for The Fold (locked Fold A / Classic identity).
 *
 * Renders the authentic claymorphism Fold A character using lightweight GPU-composited
 * CSS transforms/opacity only, with zero layout shift and full reduced-motion support.
 */
export const Fold: React.FC<FoldProps> = React.memo(
  ({
    state,
    size = 'md',
    variant = 'badge',
    staticMode = false,
    animated = true,
    customAssets,
    className = '',
    ariaLabel,
    decorative = false,
    testId = 'fold-character',
  }) => {
    const prefersReducedMotion = usePrefersReducedMotion();
    const isMotionActive = shouldFoldAnimate({
      state,
      animated,
      staticMode,
      prefersReducedMotion,
    });

    // Smooth 200ms cross-fade layer when Fold transitions between poses
    const lastStateRef = useRef<FoldState>(state);
    const [fadingPrevState, setFadingPrevState] = useState<FoldState | null>(null);

    useEffect(() => {
      if (lastStateRef.current !== state) {
        const previous = lastStateRef.current;
        lastStateRef.current = state;
        if (!prefersReducedMotion && animated && !staticMode) {
          setFadingPrevState(previous);
          const timer = window.setTimeout(() => setFadingPrevState(null), 220);
          return () => window.clearTimeout(timer);
        }
        setFadingPrevState(null);
      }
      return undefined;
    }, [state, prefersReducedMotion, animated, staticMode]);

    const renderPose = (poseState: FoldState) => {
      const src =
        customAssets?.[poseState] ?? DEFAULT_STANDALONE_FOLD_ASSETS[poseState] ?? null;
      if (src) {
        return (
          <img
            src={src}
            alt=""
            draggable={false}
            className="pointer-events-none h-full w-full object-contain"
          />
        );
      }
      return (
        <img
          src={FOLD_BRAND_BOARD_SRC}
          alt=""
          draggable={false}
          className={`pointer-events-none absolute max-w-none select-none ${SPRITE_POSITION_CLASS[poseState]}`}
        />
      );
    };

    const meta = FOLD_STATE_META[state];
    const resolvedAriaLabel = ariaLabel ?? meta.ariaStatus;
    const isSeamless = variant === 'seamless';
    const activeMotionClass = isSeamless
      ? SEAMLESS_MOTION_CLASS[state]
      : MOTION_CLASS[state];

    return (
      <div
        role={decorative ? undefined : 'img'}
        aria-label={decorative ? undefined : resolvedAriaLabel}
        aria-hidden={decorative ? true : undefined}
        data-testid={testId}
        data-fold-state={state}
        data-fold-size={size}
        data-fold-variant={variant}
        data-fold-animated={String(isMotionActive)}
        data-fold-reduced-motion={String(prefersReducedMotion)}
        className={`relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden transition-opacity duration-300 ${
          SIZE_CLASSES[size]
        } ${
          isSeamless
            ? `fold-seamless-mask ${state === 'resting' ? 'opacity-85' : 'opacity-100'}`
            : `rounded-full border shadow-2xs transition-[border-color,box-shadow,opacity] ${BACKDROP_CLASS[state]}`
        } ${className}`}
      >
        {/* Subtle inner motion layer (transform & opacity only — never alters outer layout box) */}
        <div
          className={`relative h-full w-full overflow-hidden ${
            isSeamless ? '' : 'rounded-full'
          } ${isMotionActive ? activeMotionClass : ''}`}
        >
          {fadingPrevState && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200"
            >
              {renderPose(fadingPrevState)}
            </div>
          )}
          <div className="relative h-full w-full opacity-100 transition-opacity duration-200">
            {renderPose(state)}
          </div>
        </div>

        {/* Gentle warm radial vignette only for framed badge variant */}
        {!isSeamless && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-black/4"
          />
        )}
      </div>
    );
  },
);

Fold.displayName = 'Fold';

