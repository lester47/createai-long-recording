/**
 * (c) 2026, Micro:bit Educational Foundation and contributors
 *
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from "vitest";
import { getDatasetJson } from "../makecode/generate-custom-scripts";
import { ActionData, RecordingData } from "../model";
import {
  Hand,
  PoseFrame,
  poseJoints,
  RecordingPose,
  summarisePose,
} from "./pose-metrics";
import { actionRole, reviewActions } from "./pose-review";

interface SwingOptions {
  /**
   * Wrist travel in shoulder widths.
   */
  size?: number;
  /**
   * Swing direction: 1 left to right in the image, -1 right to left.
   */
  direction?: 1 | -1;
  /**
   * Side-to-side wrist wobbles added during the swing.
   */
  wobble?: number;
  detected?: boolean;
  hand?: Hand;
}

const shoulderWidth = 0.2;

/**
 * A 2 s recording at 30 fps: still, then a swing in the middle, then still.
 */
const swingFrames = ({
  size = 3,
  direction = 1,
  wobble = 0,
  detected = true,
}: SwingOptions = {}): PoseFrame[] => {
  const frames: PoseFrame[] = [];
  for (let i = 0; i < 60; i++) {
    const t = (i * 1000) / 30;
    if (!detected) {
      frames.push({ t, img: null, world: null });
      continue;
    }
    // Swing progress 0..1 between 600 ms and 1300 ms, eased.
    const p = Math.min(1, Math.max(0, (t - 600) / 700));
    const e = (1 - Math.cos(p * Math.PI)) / 2;
    const w = wobble ? Math.sin(p * Math.PI * 2 * wobble) * 0.08 : 0;
    const wristX = 0.5 + direction * (e - 0.5) * size * shoulderWidth + w;
    const wristY = 0.6 - e * 0.1;
    const joints: Record<string, [number, number]> = {
      nose: [0.5, 0.2],
      l_shoulder: [0.4, 0.35],
      r_shoulder: [0.6, 0.35],
      l_elbow: [0.38, 0.5],
      r_elbow: [(0.6 + wristX) / 2, (0.35 + wristY) / 2 + 0.05],
      l_wrist: [0.38, 0.62],
      r_wrist: [wristX, wristY],
      l_index: [0.38, 0.65],
      r_index: [wristX, wristY + 0.02],
      l_hip: [0.43, 0.7],
      r_hip: [0.57, 0.7],
    };
    const img: number[] = [];
    const world: number[] = [];
    for (const j of poseJoints) {
      const [x, y] = joints[j];
      img.push(x, y, 0.95);
      // Roughly 2 m per image width.
      world.push((x - 0.5) * 2, (y - 0.6) * 2, 0);
    }
    frames.push({ t, img, world });
  }
  return frames;
};

const pose = (options: SwingOptions = {}): RecordingPose => {
  const frames = swingFrames(options);
  const hand = options.hand ?? "right";
  return {
    version: 1,
    hand,
    model: "lite",
    clock: "capture",
    frames,
    summary: summarisePose(frames, hand),
  };
};

let nextId = 0;
const recording = (options?: SwingOptions): RecordingData => ({
  id: `r${nextId++}`,
  data: { x: [], y: [], z: [] },
  createdAt: 0,
  duration: 2000,
  pose: options === undefined ? undefined : pose(options),
});

const action = (name: string, recordings: RecordingData[]): ActionData => ({
  id: name,
  name,
  icon: "Heart",
  recordings,
  createdAt: 0,
});

const correctRecordings = () => [
  recording({ size: 3 }),
  recording({ size: 3.2 }),
  recording({ size: 2.9 }),
  recording({ size: 3.1 }),
  recording({ size: 3 }),
];

const flagIds = (
  reviewed: ReturnType<typeof reviewActions>,
  actionIdx: number,
  recordingIdx: number
) => reviewed[actionIdx].recordings[recordingIdx].flags.map((f) => f.id);

describe("summarisePose", () => {
  it("reports when no person is in view", () => {
    const s = summarisePose(swingFrames({ detected: false }), "right");
    expect(s.quality).toBe("no-person");
    expect(s.detectedRatio).toBe(0);
  });

  it("measures the swing", () => {
    const s = summarisePose(swingFrames({ size: 3 }), "right");
    expect(s.quality).toBe("ok");
    expect(s.detectedRatio).toBe(1);
    expect(s.fps).toBeCloseTo(30, 0);
    // Travel is 3 shoulder widths plus a little vertical movement.
    expect(s.wristPathSW).toBeGreaterThan(3);
    expect(s.wristPathSW).toBeLessThan(3.5);
    expect(s.swingDxSW).toBeGreaterThan(2.5);
    expect(s.wristPeakT).toBeGreaterThan(800);
    expect(s.wristPeakT).toBeLessThan(1100);
    expect(s.swingAtEdge).toBe(false);
  });

  it("sees the swing direction", () => {
    const s = summarisePose(swingFrames({ direction: -1 }), "right");
    expect(s.swingDxSW).toBeLessThan(-2.5);
  });

  it("counts wrist wobbles as reversals", () => {
    const smooth = summarisePose(swingFrames(), "right");
    const shaky = summarisePose(swingFrames({ wobble: 4 }), "right");
    expect(shaky.wristXReversals!).toBeGreaterThan(smooth.wristXReversals! + 2);
  });
});

describe("actionRole", () => {
  it("reads the leading digit, including full-width digits", () => {
    expect(actionRole("1正手正確")).toBe("correct");
    expect(actionRole(" 2太小")).toBe("small");
    expect(actionRole("３方向錯誤")).toBe("direction");
    expect(actionRole("0預備動作")).toBe("ready");
    expect(actionRole("waving")).toBe("unknown");
  });
});

describe("reviewActions", () => {
  it("passes samples that match their labels", () => {
    const reviewed = reviewActions([
      action("1正確", correctRecordings()),
      action("2太小", [recording({ size: 1 })]),
      action("3方向錯誤", [recording({ direction: -1 })]),
    ]);
    for (const a of reviewed) {
      for (const r of a.recordings) {
        expect(r.flags).toEqual([]);
      }
    }
  });

  it("flags samples whose skeleton doesn't match the label", () => {
    const reviewed = reviewActions([
      action("1正確", [...correctRecordings(), recording({ size: 1 })]),
      action("2太小", [recording({ size: 3 })]),
      action("3方向錯誤", [recording({ size: 3 })]),
      action("0預備", [recording({ size: 3 })]),
      action("4手腕亂甩", [recording({ size: 3 })]),
    ]);
    expect(flagIds(reviewed, 0, 5)).toContain("pose-flag-correct-too-small");
    expect(flagIds(reviewed, 1, 0)).toEqual(["pose-flag-small-not-small"]);
    expect(flagIds(reviewed, 2, 0)).toEqual(["pose-flag-direction-same"]);
    expect(flagIds(reviewed, 3, 0)).toEqual(["pose-flag-ready-has-swing"]);
    expect(flagIds(reviewed, 4, 0)).toEqual(["pose-flag-shake-none"]);
  });

  it("flags a correct sample swung the other way", () => {
    const reviewed = reviewActions([
      action("1正確", [...correctRecordings(), recording({ direction: -1 })]),
    ]);
    expect(flagIds(reviewed, 0, 5)).toContain("pose-flag-correct-direction");
  });

  it("flags camera problems and missing skeletons without a reference", () => {
    const reviewed = reviewActions([
      action("1正確", [recording({ detected: false }), recording()]),
    ]);
    expect(flagIds(reviewed, 0, 0)).toEqual(["pose-flag-no-person"]);
    expect(flagIds(reviewed, 0, 1)).toEqual(["pose-flag-no-pose"]);
  });
});

describe("getDatasetJson", () => {
  it("leaves skeletons out of MakeCode projects", () => {
    const actions = [action("1正確", [recording({ size: 3 })])];
    const json = JSON.parse(getDatasetJson({ data: actions })) as {
      data: ActionData[];
    };
    expect(json.data[0].recordings[0].pose).toBeUndefined();
    expect(json.data[0].recordings[0].duration).toBe(2000);
    // The store's actions keep their skeleton.
    expect(actions[0].recordings[0].pose).toBeDefined();
  });
});
