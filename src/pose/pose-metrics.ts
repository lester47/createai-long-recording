/**
 * (c) 2026, Micro:bit Educational Foundation and contributors
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Skeleton (pose) data recorded alongside each motion sample, and the
 * per-sample metrics used to check that a sample matches its label.
 * Ported from the forehand coach camera prototype (v2.1 camera.js).
 */

/**
 * MediaPipe Pose landmarks kept for each frame, in this order.
 */
export const poseJoints = [
  "nose",
  "l_shoulder",
  "r_shoulder",
  "l_elbow",
  "r_elbow",
  "l_wrist",
  "r_wrist",
  "l_index",
  "r_index",
  "l_hip",
  "r_hip",
] as const;
export type PoseJoint = (typeof poseJoints)[number];

export const poseJointLandmarkIndex: Record<PoseJoint, number> = {
  nose: 0,
  l_shoulder: 11,
  r_shoulder: 12,
  l_elbow: 13,
  r_elbow: 14,
  l_wrist: 15,
  r_wrist: 16,
  l_index: 19,
  r_index: 20,
  l_hip: 23,
  r_hip: 24,
};

export const poseBones: [PoseJoint, PoseJoint][] = [
  ["l_shoulder", "r_shoulder"],
  ["l_shoulder", "l_hip"],
  ["r_shoulder", "r_hip"],
  ["l_hip", "r_hip"],
  ["l_shoulder", "l_elbow"],
  ["l_elbow", "l_wrist"],
  ["r_shoulder", "r_elbow"],
  ["r_elbow", "r_wrist"],
  ["l_wrist", "l_index"],
  ["r_wrist", "r_index"],
];

export type Hand = "right" | "left";
export type PoseModel = "lite" | "full";

/**
 * One camera frame.
 */
export interface PoseFrame {
  /**
   * Milliseconds from the start of the recording window (same clock as the
   * micro:bit samples).
   */
  t: number;
  /**
   * Image coordinates, normalised 0-1 (x right, y down, not mirrored), as
   * [x, y, visibility] per joint in poseJoints order. Null when no person was
   * detected.
   */
  img: number[] | null;
  /**
   * World coordinates in metres with the hip centre as origin, [x, y, z] per
   * joint. Null when unavailable.
   */
  world: number[] | null;
}

export interface PoseSummary {
  frames: number;
  detectedFrames: number;
  detectedRatio: number;
  fps?: number;
  /**
   * "ok" or a reason the skeleton can't be relied on.
   */
  quality: PoseQuality;
  meanVisibility?: number;
  meanWristVisibility?: number;
  elbowMin?: number;
  elbowMax?: number;
  elbowRange?: number;
  shoulderRange?: number;
  /**
   * Wrist path length in shoulder widths.
   */
  wristPathSW?: number;
  wristRangeXSW?: number;
  wristRangeYSW?: number;
  /**
   * Peak wrist speed in m/s (world coordinates).
   */
  wristPeakSpeed?: number;
  wristPeakT?: number;
  swingStartT?: number;
  swingEndT?: number;
  swingDurationMs?: number;
  /**
   * Wrist displacement over the main swing, in shoulder widths (image x right,
   * y down).
   */
  swingDxSW?: number;
  swingDySW?: number;
  finishWristXSW?: number;
  finishWristYSW?: number;
  finishWristToOppShoulderSW?: number;
  finishElbowAngle?: number;
  wristXReversals?: number;
  wristYReversals?: number;
  forearmAngleRange?: number;
  forearmAngVelReversals?: number;
  shoulderLineRotation?: number;
  /**
   * The main swing starts at the first or ends at the last detected frame, so
   * the motion probably runs past the recording window.
   */
  swingAtEdge?: boolean;
}

export type PoseQuality = "ok" | "no-person" | "few-frames" | "wrist-hidden";

/**
 * Skeleton data stored with a recording.
 */
export interface RecordingPose {
  version: 1;
  hand: Hand;
  model: PoseModel;
  /**
   * Which video frame time the frames use: the camera capture time when the
   * browser reports it, otherwise when the frame was presented.
   */
  clock: "capture" | "presentation" | "processing";
  frames: PoseFrame[];
  summary: PoseSummary;
}

const r4 = (v: number) => Math.round(v * 10000) / 10000;
const r1 = (v: number) => Math.round(v * 10) / 10;

export const roundFrame = (f: PoseFrame): PoseFrame => ({
  t: Math.round(f.t),
  img: f.img ? f.img.map(r4) : null,
  world: f.world ? f.world.map(r4) : null,
});

type Vec = number[];

const jointIndex = (j: PoseJoint) => poseJoints.indexOf(j);

export const imgJoint = (f: PoseFrame, j: PoseJoint): Vec | undefined => {
  if (!f.img) {
    return undefined;
  }
  const i = jointIndex(j) * 3;
  return [f.img[i], f.img[i + 1], f.img[i + 2]];
};

export const worldJoint = (f: PoseFrame, j: PoseJoint): Vec | undefined => {
  if (!f.world) {
    return undefined;
  }
  const i = jointIndex(j) * 3;
  return [f.world[i], f.world[i + 1], f.world[i + 2]];
};

export const angle3 = (a?: Vec, b?: Vec, c?: Vec): number | undefined => {
  if (!a || !b || !c) {
    return undefined;
  }
  const n = Math.min(a.length, b.length, c.length);
  const v1: number[] = [];
  const v2: number[] = [];
  for (let i = 0; i < n; i++) {
    v1.push(a[i] - b[i]);
    v2.push(c[i] - b[i]);
  }
  const d = v1.reduce((s, x, i) => s + x * v2[i], 0);
  const m = Math.hypot(...v1) * Math.hypot(...v2);
  return m
    ? (Math.acos(Math.max(-1, Math.min(1, d / m))) * 180) / Math.PI
    : undefined;
};

const dist2 = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dist3 = (a: Vec, b: Vec) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export const avg = (a: number[]) =>
  a.reduce((x, y) => x + y, 0) / (a.length || 1);
export const median = (a: number[]): number | undefined => {
  const b = a.filter((v) => Number.isFinite(v)).sort((x, y) => x - y);
  if (!b.length) {
    return undefined;
  }
  const mid = b.length >> 1;
  return b.length % 2 ? b[mid] : (b[mid - 1] + b[mid]) / 2;
};
const diff = (a: number[]) => a.slice(1).map((v, i) => v - a[i]);
const movAvg = (a: number[], k: number) =>
  a.map((_, i) => avg(a.slice(Math.max(0, i - k + 1), i + 1)));
const reversals = (v: number[], dead: number) => {
  let n = 0;
  let last = 0;
  for (const x of v) {
    const sg = x > dead ? 1 : x < -dead ? -1 : 0;
    if (sg && last && sg !== last) {
      n++;
    }
    if (sg) {
      last = sg;
    }
  }
  return n;
};
const unwrap = (a: number[]) => {
  const out = a.length ? [a[0]] : [];
  for (let i = 1; i < a.length; i++) {
    let d = a[i] - a[i - 1];
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    out.push(out[i - 1] + d);
  }
  return out;
};
const range = (a: number[]) => Math.max(...a) - Math.min(...a);

/**
 * Elbow angle (shoulder-elbow-wrist) of the hitting arm, in degrees.
 */
export const elbowAngle = (f: PoseFrame, hand: Hand) => {
  const s = hand === "left" ? "l_" : "r_";
  const get = f.world
    ? worldJoint
    : (fr: PoseFrame, j: PoseJoint) => imgJoint(fr, j)?.slice(0, 2);
  return angle3(
    get(f, `${s}shoulder` as PoseJoint),
    get(f, `${s}elbow` as PoseJoint),
    get(f, `${s}wrist` as PoseJoint)
  );
};

const shoulderAngle = (f: PoseFrame, hand: Hand) => {
  const s = hand === "left" ? "l_" : "r_";
  const get = f.world
    ? worldJoint
    : (fr: PoseFrame, j: PoseJoint) => imgJoint(fr, j)?.slice(0, 2);
  return angle3(
    get(f, `${s}hip` as PoseJoint),
    get(f, `${s}shoulder` as PoseJoint),
    get(f, `${s}elbow` as PoseJoint)
  );
};

const minDetectedFrames = 8;

/**
 * Summarise the skeleton of one recording.
 */
export const summarisePose = (frames: PoseFrame[], hand: Hand): PoseSummary => {
  const det = frames.filter((f) => f.img);
  const out: PoseSummary = {
    frames: frames.length,
    detectedFrames: det.length,
    detectedRatio: frames.length ? r4(det.length / frames.length) : 0,
    quality: "ok",
  };
  if (frames.length > 1) {
    const span = (frames[frames.length - 1].t - frames[0].t) / 1000;
    if (span > 0) {
      out.fps = r1((frames.length - 1) / span);
    }
  }
  if (det.length < minDetectedFrames) {
    out.quality = det.length ? "few-frames" : "no-person";
    return out;
  }
  const s = hand === "left" ? "l_" : "r_";
  const o = hand === "left" ? "r_" : "l_";
  const wristJ = `${s}wrist` as PoseJoint;
  const elbowJ = `${s}elbow` as PoseJoint;
  const oppShoulderJ = `${o}shoulder` as PoseJoint;
  const img = (f: PoseFrame, j: PoseJoint) => imgJoint(f, j)!;

  out.meanVisibility = r4(
    avg(det.map((f) => avg(poseJoints.map((j) => img(f, j)[2]))))
  );
  out.meanWristVisibility = r4(avg(det.map((f) => img(f, wristJ)[2])));
  if (out.meanWristVisibility < 0.5) {
    out.quality = "wrist-hidden";
  }
  const sw =
    median(det.map((f) => dist2(img(f, "l_shoulder"), img(f, "r_shoulder")))) ||
    1e-3;

  const ea = det
    .map((f) => elbowAngle(f, hand))
    .filter((v): v is number => v !== undefined);
  const sa = det
    .map((f) => shoulderAngle(f, hand))
    .filter((v): v is number => v !== undefined);
  if (ea.length) {
    out.elbowMin = r1(Math.min(...ea));
    out.elbowMax = r1(Math.max(...ea));
    out.elbowRange = r1(range(ea));
  }
  if (sa.length) {
    out.shoulderRange = r1(range(sa));
  }

  // Wrist in image coordinates, in shoulder widths so distance to the camera
  // doesn't matter.
  const wx = det.map((f) => img(f, wristJ)[0] / sw);
  const wy = det.map((f) => img(f, wristJ)[1] / sw);
  let path = 0;
  for (let i = 1; i < det.length; i++) {
    path += Math.hypot(wx[i] - wx[i - 1], wy[i] - wy[i - 1]);
  }
  out.wristPathSW = r4(path);
  out.wristRangeXSW = r4(range(wx));
  out.wristRangeYSW = r4(range(wy));

  // Wrist speed: world coordinates (m/s) when available, else shoulder
  // widths per second.
  const speed = det.map((f, i) => {
    if (i === 0) {
      return 0;
    }
    const p = det[i - 1];
    const dt = (f.t - p.t) / 1000;
    if (dt <= 0 || dt > 0.5) {
      return 0;
    }
    const a = worldJoint(f, wristJ);
    const b = worldJoint(p, wristJ);
    return a && b
      ? dist3(a, b) / dt
      : Math.hypot(wx[i] - wx[i - 1], wy[i] - wy[i - 1]) / dt;
  });
  const smooth = movAvg(speed, 3);
  let pk = 0;
  smooth.forEach((v, i) => {
    if (v > smooth[pk]) {
      pk = i;
    }
  });
  out.wristPeakSpeed = r4(smooth[pk]);
  out.wristPeakT = Math.round(det[pk].t);
  const thr = smooth[pk] * 0.3;
  let a = pk;
  let b = pk;
  while (a > 0 && smooth[a - 1] > thr) a--;
  while (b < det.length - 1 && smooth[b + 1] > thr) b++;
  // smooth[i] describes the move from frame i-1 to i, so the swing starts at
  // the frame before a.
  const start = Math.max(0, a - 1);
  out.swingStartT = Math.round(det[start].t);
  out.swingEndT = Math.round(det[b].t);
  out.swingDurationMs = Math.round(det[b].t - det[start].t);
  out.swingDxSW = r4(wx[b] - wx[start]);
  out.swingDySW = r4(wy[b] - wy[start]);
  out.swingAtEdge = smooth[pk] > 0 && (a <= 1 || b >= det.length - 1);

  // Finish: wrist relative to the shoulder centre and the opposite shoulder.
  const fe = det[b];
  const ls = img(fe, "l_shoulder");
  const rs = img(fe, "r_shoulder");
  const mid = [(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2];
  const fw = img(fe, wristJ);
  out.finishWristXSW = r4((fw[0] - mid[0]) / sw);
  out.finishWristYSW = r4((fw[1] - mid[1]) / sw);
  out.finishWristToOppShoulderSW = r4(dist2(fw, img(fe, oppShoulderJ)) / sw);
  const fea = elbowAngle(fe, hand);
  if (fea !== undefined) {
    out.finishElbowAngle = r1(fea);
  }

  // Wrist flicking: direction reversals of the wrist and the forearm.
  out.wristXReversals = reversals(movAvg(diff(wx), 3), 0.02);
  out.wristYReversals = reversals(movAvg(diff(wy), 3), 0.02);
  const fa = unwrap(
    det.map((f) => {
      const w = img(f, wristJ);
      const e = img(f, elbowJ);
      return (Math.atan2(w[1] - e[1], w[0] - e[0]) * 180) / Math.PI;
    })
  );
  out.forearmAngleRange = r1(range(fa));
  out.forearmAngVelReversals = reversals(movAvg(diff(fa), 3), 2);

  // Body rotation: change in the shoulder line angle.
  const shl = unwrap(
    det.map((f) => {
      const l = img(f, "l_shoulder");
      const r = img(f, "r_shoulder");
      return (Math.atan2(r[1] - l[1], r[0] - l[0]) * 180) / Math.PI;
    })
  );
  out.shoulderLineRotation = r1(range(shl));
  return out;
};
