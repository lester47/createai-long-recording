/**
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from "vitest";
import {
  createDataWindow,
  currentDataWindow,
  dataWindowSeconds,
  legacyDataWindow,
} from "./project-utils";
import { getDataWindowFromActions } from "./store";
import { ActionData } from "./model";

const actionWithSamples = (n: number): ActionData => ({
  id: "a",
  name: "a",
  icon: "Heart",
  createdAt: 0,
  recordings: [
    {
      id: "r",
      createdAt: 0,
      data: {
        x: Array<number>(n).fill(0),
        y: Array<number>(n).fill(0),
        z: Array<number>(n).fill(0),
      },
    },
  ],
});

describe("recording duration", () => {
  it("keeps the original 1 second window", () => {
    expect(createDataWindow(1)).toBe(currentDataWindow);
  });

  it("creates a 3 second window", () => {
    expect(createDataWindow(3)).toEqual({
      duration: 2990,
      minSamples: 132,
      deviceSamplesPeriod: 20,
      deviceSamplesLength: 150,
    });
    expect(dataWindowSeconds(createDataWindow(3))).toBe(3);
  });

  it("uses the setting only for projects without recordings", () => {
    expect(getDataWindowFromActions([], 3)).toEqual(createDataWindow(3));
    expect(getDataWindowFromActions([actionWithSamples(50)], 3)).toBe(
      currentDataWindow
    );
    expect(getDataWindowFromActions([actionWithSamples(82)], 1)).toBe(
      legacyDataWindow
    );
    expect(getDataWindowFromActions([actionWithSamples(149)], 1)).toEqual(
      createDataWindow(3)
    );
  });
});
