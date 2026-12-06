import { describe, expect, it } from "vite-plus/test";

import { deriveFlipCoverScreen } from "./flip-cover-layout";

describe("Flip cover screen", () => {
  it.each([
    { name: "Flip7 cover", screen: { width: 361, height: 399 }, cover: true, cameraBandHeight: 84 },
    {
      name: "Flip5/6 cover",
      screen: { width: 360, height: 374 },
      cover: true,
      cameraBandHeight: 0,
    },
    {
      name: "Flip7 main display",
      screen: { width: 411, height: 960 },
      cover: false,
      cameraBandHeight: 0,
    },
    {
      name: "Flip7 cover, fitted above the cameras",
      screen: { width: 361, height: 319 },
      cover: true,
      cameraBandHeight: 0,
    },
    {
      name: "split screen on the Flip7 main display",
      screen: { width: 411, height: 478 },
      cover: false,
      cameraBandHeight: 0,
    },
    { name: "tablet", screen: { width: 800, height: 1280 }, cover: false, cameraBandHeight: 0 },
  ])("$name, judged by window size on the emulator", ({ screen, cover, cameraBandHeight }) => {
    expect(deriveFlipCoverScreen(screen, null, true)).toMatchObject({ cover, cameraBandHeight });
  });

  it("never judges a real phone by shape alone", () => {
    // A split-screen or freeform window on any phone can have the cover's shape.
    expect(deriveFlipCoverScreen({ width: 361, height: 399 }, null, false)).toEqual({
      cover: false,
      cameraBandHeight: 0,
      cameraShelf: false,
    });
    expect(deriveFlipCoverScreen({ width: 393, height: 430 }, null, false).cover).toBe(false);
  });

  it("trusts Samsung's cover display over window size", () => {
    // One UI's size-compat window for a portrait-locked app on Parth's Flip7 cover.
    expect(deriveFlipCoverScreen({ width: 474, height: 523 }, true, false)).toEqual({
      cover: true,
      cameraBandHeight: 110,
      cameraShelf: true,
    });
    // Fitted above the cameras: still the cover, with no band.
    expect(deriveFlipCoverScreen({ width: 474, height: 419 }, true, false)).toEqual({
      cover: true,
      cameraBandHeight: 0,
      cameraShelf: false,
    });
    // The phone-shaped column runs under the cameras but has no room beside them.
    expect(deriveFlipCoverScreen({ width: 295, height: 524 }, true, false)).toEqual({
      cover: true,
      cameraBandHeight: 111,
      cameraShelf: false,
    });
    // A split-screen window on the 480 dpi main display has the cover's shape.
    expect(deriveFlipCoverScreen({ width: 360, height: 400 }, false, true).cover).toBe(false);
  });

  it("keeps the band clear of the lenses the Flip7 skin masks", () => {
    // The skin masks the lenses from 843 px down the 1048 px panel: 321 of 399 dp.
    expect(
      399 - deriveFlipCoverScreen({ width: 361, height: 399 }, true, false).cameraBandHeight,
    ).toBeLessThanOrEqual(Math.floor((843 / 1048) * 399));
  });
});
