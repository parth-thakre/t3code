export interface FlipCoverScreen {
  readonly cover: boolean;
  readonly cameraBandHeight: number;
  readonly cameraShelf: boolean;
}

export const NO_FLIP_COVER: FlipCoverScreen = {
  cover: false,
  cameraBandHeight: 0,
  cameraShelf: false,
};

/**
 * One UI cycles cover apps through a full panel, a window fitted above the cameras and a column
 * under them; all are the cover. Only windows reaching the cameras (a Flip7's bottom ~20%) get a
 * band, as a share since One UI may scale. Only an emulator lets shape stand in for `coverDisplay`.
 */
export function deriveFlipCoverScreen(
  window: { readonly width: number; readonly height: number },
  coverDisplay: boolean | null,
  emulator: boolean,
): FlipCoverScreen {
  const aspect = window.height / window.width;
  const nearSquare = aspect >= 3 / 4 && aspect <= 4 / 3;
  const cover =
    coverDisplay ?? (emulator && nearSquare && window.width <= 400 && window.height <= 480);
  const cameraBandHeight = cover && aspect >= 1.07 ? Math.ceil(window.height * 0.21) : 0;
  return {
    cover,
    cameraBandHeight,
    // Only the full-panel window is wide enough to keep a strip clear left of the lenses.
    cameraShelf: cameraBandHeight > 0 && nearSquare,
  };
}
