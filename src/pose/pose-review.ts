/**
 * (c) 2026, Micro:bit Educational Foundation and contributors
 *
 * SPDX-License-Identifier: MIT
 */
import { ActionData, RecordingData } from "../model";
import { median, PoseSummary } from "./pose-metrics";

/**
 * Role of an action, from the leading digit of its name (0-6), matching the
 * pxt-fh-coach extension's class rules.
 */
export type ActionRole =
  | "ready"
  | "correct"
  | "small"
  | "direction"
  | "shake"
  | "follow"
  | "other"
  | "unknown";

const roles: ActionRole[] = [
  "ready",
  "correct",
  "small",
  "direction",
  "shake",
  "follow",
  "other",
];

export const actionRole = (name: string): ActionRole => {
  const m = name.trim().match(/^[0-6０-６]/);
  if (!m) {
    return "unknown";
  }
  const c = m[0].charCodeAt(0);
  const digit = c >= 0xff10 ? c - 0xff10 : c - 0x30;
  return roles[digit];
};

export type FlagLevel = "error" | "warning";

export interface PoseFlag {
  level: FlagLevel;
  /**
   * Message id for the reason.
   */
  id: string;
  /**
   * Values for the message.
   */
  values?: Record<string, string | number>;
}

export interface ReviewedRecording {
  recording: RecordingData;
  /**
   * 1-based position in its action, counted from the newest recording as on
   * the data samples page.
   */
  number: number;
  summary?: PoseSummary;
  flags: PoseFlag[];
}

export interface ReviewedAction {
  action: ActionData;
  role: ActionRole;
  recordings: ReviewedRecording[];
}

/**
 * Typical values of the correct class, used as the reference for the rules.
 */
export interface Reference {
  count: number;
  wristPathSW: number;
  wristPeakSpeed: number;
  reversals: number;
  finishWristToOppShoulderSW: number;
  /**
   * Unit vector of the typical swing direction in the image.
   */
  direction?: [number, number];
}

/**
 * Rule thresholds. These are starting guesses to calibrate with real data.
 */
export const reviewThresholds = {
  /**
   * Fewer good correct samples than this and the label rules are skipped.
   */
  minReferenceSamples: 3,
  /**
   * A correct sample whose wrist path is below this fraction of the typical
   * correct path looks too small.
   */
  correctTooSmall: 0.6,
  /**
   * A "too small" sample whose wrist path is at least this fraction of the
   * typical correct path doesn't look small.
   */
  smallNotSmall: 0.85,
  /**
   * A ready sample with wrist path above this fraction of the typical
   * correct path contains a swing.
   */
  readyHasSwing: 0.5,
  /**
   * Swing direction within this many degrees of the typical correct
   * direction counts as the same direction.
   */
  sameDirectionDeg: 35,
  /**
   * A correct sample this many degrees or more from the typical direction is
   * flagged.
   */
  correctWrongDirectionDeg: 70,
  /**
   * Extra wrist/forearm reversals over the typical correct sample that look
   * like wrist flicking.
   */
  extraReversals: 2,
  /**
   * Finish further from the opposite shoulder than this multiple of the
   * typical correct finish looks incomplete.
   */
  followIncomplete: 1.4,
  /**
   * A "follow-through incomplete" sample within this multiple of the typical
   * correct finish looks complete.
   */
  followComplete: 1.1,
  /**
   * Robust z-score over which a sample differs a lot from its own class.
   */
  outlierZ: 3.5,
  /**
   * Classes with fewer usable samples than this skip the outlier check.
   */
  minOutlierSamples: 5,
};

const reversalsOf = (s: PoseSummary) =>
  (s.wristXReversals ?? 0) + (s.forearmAngVelReversals ?? 0);

const directionOf = (s: PoseSummary): [number, number] | undefined => {
  const dx = s.swingDxSW ?? 0;
  const dy = s.swingDySW ?? 0;
  const len = Math.hypot(dx, dy);
  return len > 0.2 ? [dx / len, dy / len] : undefined;
};

const angleBetween = (a: [number, number], b: [number, number]) =>
  (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) * 180) /
  Math.PI;

const usable = (s: PoseSummary | undefined): s is PoseSummary =>
  !!s && s.quality === "ok";

export const computeReference = (
  summaries: PoseSummary[]
): Reference | undefined => {
  const good = summaries.filter(usable);
  if (good.length < reviewThresholds.minReferenceSamples) {
    return undefined;
  }
  const dirs = good.map(directionOf).filter((d): d is [number, number] => !!d);
  let direction: [number, number] | undefined;
  if (dirs.length >= reviewThresholds.minReferenceSamples) {
    const mx = median(dirs.map((d) => d[0]))!;
    const my = median(dirs.map((d) => d[1]))!;
    const len = Math.hypot(mx, my);
    direction = len > 0 ? [mx / len, my / len] : undefined;
  }
  return {
    count: good.length,
    wristPathSW: median(good.map((s) => s.wristPathSW ?? 0))!,
    wristPeakSpeed: median(good.map((s) => s.wristPeakSpeed ?? 0))!,
    reversals: median(good.map(reversalsOf))!,
    finishWristToOppShoulderSW: median(
      good.map((s) => s.finishWristToOppShoulderSW ?? 0)
    )!,
    direction,
  };
};

const pct = (v: number) => Math.round(v * 100);

const qualityFlags = (s: PoseSummary | undefined): PoseFlag[] => {
  if (!s) {
    return [{ level: "warning", id: "pose-flag-no-pose" }];
  }
  switch (s.quality) {
    case "no-person":
      return [{ level: "error", id: "pose-flag-no-person" }];
    case "few-frames":
      return [
        {
          level: "error",
          id: "pose-flag-few-frames",
          values: { frames: s.detectedFrames },
        },
      ];
    case "wrist-hidden":
      return [{ level: "warning", id: "pose-flag-wrist-hidden" }];
  }
  const flags: PoseFlag[] = [];
  if (s.detectedRatio < 0.7) {
    flags.push({
      level: "warning",
      id: "pose-flag-low-detection",
      values: { percent: pct(s.detectedRatio) },
    });
  }
  if (s.swingAtEdge) {
    flags.push({ level: "warning", id: "pose-flag-swing-at-edge" });
  }
  return flags;
};

const labelFlags = (
  role: ActionRole,
  s: PoseSummary,
  ref: Reference
): PoseFlag[] => {
  const t = reviewThresholds;
  const flags: PoseFlag[] = [];
  const path = s.wristPathSW ?? 0;
  const ratio = ref.wristPathSW > 0 ? path / ref.wristPathSW : 1;
  const dir = directionOf(s);
  const dirAngle =
    dir && ref.direction ? angleBetween(dir, ref.direction) : undefined;
  const rev = reversalsOf(s);
  const finish = s.finishWristToOppShoulderSW ?? 0;
  const finishRatio =
    ref.finishWristToOppShoulderSW > 0
      ? finish / ref.finishWristToOppShoulderSW
      : 1;
  switch (role) {
    case "ready":
      if (ratio > t.readyHasSwing) {
        flags.push({
          level: "error",
          id: "pose-flag-ready-has-swing",
          values: { percent: pct(ratio) },
        });
      }
      break;
    case "correct":
      if (ratio < t.correctTooSmall) {
        flags.push({
          level: "error",
          id: "pose-flag-correct-too-small",
          values: { percent: pct(ratio) },
        });
      }
      if (dirAngle !== undefined && dirAngle >= t.correctWrongDirectionDeg) {
        flags.push({
          level: "error",
          id: "pose-flag-correct-direction",
          values: { degrees: Math.round(dirAngle) },
        });
      }
      if (rev >= ref.reversals + t.extraReversals) {
        flags.push({
          level: "warning",
          id: "pose-flag-correct-shake",
          values: { count: rev, typical: Math.round(ref.reversals) },
        });
      }
      if (finishRatio > t.followIncomplete) {
        flags.push({ level: "warning", id: "pose-flag-correct-follow" });
      }
      break;
    case "small":
      if (ratio >= t.smallNotSmall) {
        flags.push({
          level: "error",
          id: "pose-flag-small-not-small",
          values: { percent: pct(ratio) },
        });
      }
      break;
    case "direction":
      if (dirAngle !== undefined && dirAngle < t.sameDirectionDeg) {
        flags.push({
          level: "error",
          id: "pose-flag-direction-same",
          values: { degrees: Math.round(dirAngle) },
        });
      }
      break;
    case "shake":
      if (rev <= ref.reversals) {
        flags.push({
          level: "warning",
          id: "pose-flag-shake-none",
          values: { count: rev, typical: Math.round(ref.reversals) },
        });
      }
      break;
    case "follow":
      if (finishRatio <= t.followComplete) {
        flags.push({ level: "warning", id: "pose-flag-follow-complete" });
      }
      break;
  }
  return flags;
};

/**
 * Metrics compared within a class to find samples unlike the rest.
 */
const outlierMetrics: (keyof PoseSummary)[] = [
  "wristPathSW",
  "wristPeakSpeed",
  "swingDurationMs",
  "elbowRange",
  "finishWristToOppShoulderSW",
];

export const outlierMetricMessageIds: Partial<
  Record<keyof PoseSummary, string>
> = {
  wristPathSW: "pose-metric-wrist-path",
  wristPeakSpeed: "pose-metric-peak-speed",
  swingDurationMs: "pose-metric-swing-duration",
  elbowRange: "pose-metric-elbow-range",
  finishWristToOppShoulderSW: "pose-metric-finish",
};

const outliers = (summaries: (PoseSummary | undefined)[]) => {
  const result = summaries.map(() => [] as (keyof PoseSummary)[]);
  const good = summaries
    .map((s, i) => ({ s, i }))
    .filter((x): x is { s: PoseSummary; i: number } => usable(x.s));
  if (good.length < reviewThresholds.minOutlierSamples) {
    return result;
  }
  for (const key of outlierMetrics) {
    const vals = good.map(({ s }) => s[key] as number | undefined);
    const nums = vals.filter((v): v is number => typeof v === "number");
    const med = median(nums);
    if (med === undefined) {
      continue;
    }
    const mad = median(nums.map((v) => Math.abs(v - med)));
    // Floor the spread so near-identical samples don't flag tiny differences.
    const spread = Math.max((mad ?? 0) * 1.4826, Math.abs(med) * 0.1, 1e-6);
    good.forEach(({ i }, k) => {
      const v = vals[k];
      if (
        typeof v === "number" &&
        Math.abs(v - med) / spread > reviewThresholds.outlierZ
      ) {
        result[i].push(key);
      }
    });
  }
  return result;
};

/**
 * Check every recording's skeleton against its label.
 */
export const reviewActions = (actions: ActionData[]): ReviewedAction[] => {
  const withRoles = actions.map((action) => ({
    action,
    role: actionRole(action.name),
  }));
  const correct = withRoles.filter((a) => a.role === "correct");
  const ref = computeReference(
    correct.flatMap((a) =>
      a.action.recordings
        .map((r) => r.pose?.summary)
        .filter((s): s is PoseSummary => !!s)
    )
  );
  return withRoles.map(({ action, role }) => {
    const recordings = action.recordings;
    const summaries = recordings.map((r) => r.pose?.summary);
    const out = outliers(summaries);
    return {
      action,
      role,
      recordings: recordings.map((recording, i) => {
        const summary = summaries[i];
        const flags = qualityFlags(summary);
        if (usable(summary) && ref) {
          flags.push(...labelFlags(role, summary, ref));
        }
        if (out[i].length) {
          flags.push({
            level: "warning",
            id: "pose-flag-outlier",
            values: {
              metrics: out[i]
                .map((k) => outlierMetricMessageIds[k] ?? k)
                .join(","),
            },
          });
        }
        return { recording, number: i + 1, summary, flags };
      }),
    };
  });
};

export const referenceForActions = (actions: ActionData[]) =>
  computeReference(
    actions
      .filter((a) => actionRole(a.name) === "correct")
      .flatMap((a) => a.recordings.map((r) => r.pose?.summary))
      .filter((s): s is PoseSummary => !!s)
  );
