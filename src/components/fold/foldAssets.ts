import type { FoldState } from '../../domain/foldStates';

/**
 * Locked Fold A / Classic brand board asset provided in the workspace.
 * Dimensions: 1536 x 1024 px.
 *
 * Asset-ready architecture:
 * - By default, each FoldState maps to its calibrated crop window on the locked Fold A brand board
 *   so the exact original claymorphism character is rendered without synthetic redrawing.
 * - When standalone transparent per-state assets (PNG / WebP / 3D renders) are ready, supply them
 *   via `DEFAULT_STANDALONE_FOLD_ASSETS` or the `customAssets` prop on `<Fold />` with zero refactor.
 */
export const FOLD_BRAND_BOARD_SRC =
  '/assets/aistudio/The_Fold__PACE_Mascot_Brand_Board_2d256c05.png';

export const FOLD_BOARD_DIMENSIONS = {
  width: 1536,
  height: 1024,
} as const;

export interface FoldSpriteCrop {
  /** Pixel center X on the 1536x1024 brand board */
  cx: number;
  /** Pixel center Y on the 1536x1024 brand board */
  cy: number;
  /** Square viewport size (in source board pixels) framing the Fold cleanly inside a circular medallion */
  box: number;
  /** Soft cream card backdrop matching that pose's region on the brand board */
  backdrop: string;
  /** Pose label from the locked brand board for audit clarity */
  sourcePose: string;
}

/**
 * Calibrated crops on the 1536x1024 locked Fold A Brand Board.
 * Each crop tightly centers the Fold creature inside a circular frame so floating board doodles
 * (such as corner accent marks or '?') fall cleanly outside the medallion radius.
 */
export const FOLD_SPRITE_CROPS: Record<FoldState, FoldSpriteCrop> = {
  idle: {
    cx: 515,
    cy: 188,
    box: 234,
    backdrop: '#FEF6F3',
    sourcePose: 'Turnaround — Front',
  },
  listening: {
    cx: 515,
    cy: 188,
    box: 226,
    backdrop: '#FEF6F3',
    sourcePose: 'Turnaround — Front (attentive lean)',
  },
  thinking: {
    cx: 344,
    cy: 506,
    box: 204,
    backdrop: '#FDFAF7',
    sourcePose: 'Expressions — Thinking',
  },
  speaking: {
    cx: 770,
    cy: 194,
    box: 214,
    backdrop: '#FEF6F3',
    sourcePose: 'Turnaround — 3/4 View',
  },
  encouraging: {
    cx: 123,
    cy: 499,
    box: 198,
    backdrop: '#FDFAF7',
    sourcePose: 'Expressions — Happy (pure Fold A silhouette)',
  },
  resting: {
    cx: 858,
    cy: 772,
    box: 152,
    backdrop: '#FBF0EC',
    sourcePose: 'In Different States — Resting',
  },
};

export type FoldStandaloneAssetMap = Partial<Record<FoldState, string>>;

/**
 * Drop-in override slot for future standalone transparent PNG/WebP renders per state.
 * Empty by default so the locked Fold A brand board sprite windows render directly.
 */
export const DEFAULT_STANDALONE_FOLD_ASSETS: FoldStandaloneAssetMap = {};

/**
 * Computes responsive percentage positioning to display an exact square crop from the
 * 1536x1024 brand board inside any square container size (xs / sm / md / lg) without distortion.
 */
export function computeSpriteImageStyle(crop: FoldSpriteCrop): {
  widthPct: number;
  heightPct: number;
  leftPct: number;
  topPct: number;
} {
  const scaleX = FOLD_BOARD_DIMENSIONS.width / crop.box;
  const scaleY = FOLD_BOARD_DIMENSIONS.height / crop.box;
  const cropLeft = crop.cx - crop.box / 2;
  const cropTop = crop.cy - crop.box / 2;

  return {
    widthPct: scaleX * 100,
    heightPct: scaleY * 100,
    leftPct: -(cropLeft / crop.box) * 100,
    topPct: -(cropTop / crop.box) * 100,
  };
}
