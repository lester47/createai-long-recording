/**
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from "vitest";
import {
  clampRecordingDuration,
  createDataWindow,
  currentDataWindow,
  dataWindowSeconds,
  legacyDataWindow,
  recordingDurationOptions,
} from "./project-utils";
import { getDataWindowFromActions } from "./store";
import { ActionData } from "./model";

const actionWithSamples = (n: number, duration?: number): ActionData => ({
  id: "a",
  name: "a",
  icon: "Heart",
  createdAt: 0,
  recordings: [
    {
      id: "r",
      createdAt: 0,
      duration,
      data: {
        x: Array<number>(n).fill(0),
        y: Array<number>(n).fill(0),
        z: Array<number>(n).fill(0),
      },
    },
  ],
});

describe("recording duration", () => {
  it("offers 1.0 to 2.0 seconds in 0.1 second steps", () => {
    expect(recordingDurationOptions.map((s) => s.toFixed(1))).toEqual([
      "1.0",
      "1.1",
      "1.2",
      "1.3",
      "1.4",
      "1.5",
      "1.6",
      "1.7",
      "1.8",
      "1.9",
      "2.0",
    ]);
  });

  it("keeps the original 1 second window", () => {
    expect(createDataWindow(1)).toBe(currentDataWindow);
  });

  it.each([
    [1.5, 1490, 66, 75],
    [1.9, 1890, 83, 95],
    [2, 1990, 88, 100],
    [3, 2990, 132, 150],
  ])("creates a %s second window", (s, duration, minSamples, length) => {
    const w = createDataWindow(s);
    expect(w).toEqual({
      duration,
      minSamples,
      deviceSamplesPeriod: 20,
      deviceSamplesLength: length,
    });
    expect(dataWindowSeconds(w)).toBe(s);
  });

  it("clamps the setting for new recordings", () => {
    expect(clampRecordingDuration(undefined)).toBe(2);
    expect(clampRecordingDuration(3)).toBe(2);
    expect(clampRecordingDuration(0.5)).toBe(1);
    expect(clampRecordingDuration(1.3000001)).toBe(1.3);
  });

  it("uses the setting only for projects without recordings", () => {
    expect(getDataWindowFromActions([], 1.5)).toEqual(createDataWindow(1.5));
    expect(getDataWindowFromActions([], 3)).toEqual(createDataWindow(2));
  });

  it("uses the stored duration of recordings", () => {
    // Dropped samples must not change the window.
    expect(getDataWindowFromActions([actionWithSamples(70, 1490)], 2)).toEqual(
      createDataWindow(1.5)
    );
    expect(getDataWindowFromActions([actionWithSamples(50, 990)], 2)).toBe(
      currentDataWindow
    );
  });

  it("infers the window of recordings without a duration", () => {
    expect(getDataWindowFromActions([actionWithSamples(50)], 2)).toBe(
      currentDataWindow
    );
    expect(getDataWindowFromActions([actionWithSamples(82)], 2)).toBe(
      legacyDataWindow
    );
    // 3 second recordings from the earlier version of this fork.
    expect(getDataWindowFromActions([actionWithSamples(149)], 2)).toEqual(
      createDataWindow(3)
    );
  });
});

describe("recording duration in the store", () => {
  it.each([1, 1.5, 2])(
    "applies a %s second setting to the data window",
    async (seconds) => {
      const { useStore } = await import("./store");
      await useStore
        .getState()
        .setSettings({ recordingDurationSeconds: seconds });
      const { dataWindow, actions } = useStore.getState();
      expect(actions.some((a) => a.recordings.length > 0)).toBe(false);
      expect(dataWindow).toEqual(createDataWindow(seconds));
      expect(dataWindowSeconds(dataWindow)).toBe(seconds);
    }
  );
});
