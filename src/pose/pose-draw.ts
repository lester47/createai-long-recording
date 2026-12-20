/**
 * (c) 2026, Micro:bit Educational Foundation and contributors
 *
 * SPDX-License-Identifier: MIT
 */
import {
  Hand,
  imgJoint,
  PoseFrame,
  poseBones,
  poseJoints,
} from "./pose-metrics";

export interface DrawOptions {
  hand: Hand;
  mirror: boolean;
  /**
   * Earlier frames whose hitting wrist is drawn as a trail.
   */
  trail?: PoseFrame[];
  /**
   * Draw this video frame underneath.
   */
  video?: HTMLVideoElement;
  /**
   * Background colour when there's no video.
   */
  background?: string;
}

/**
 * Draws a skeleton frame onto a canvas, fitted to the canvas.
 */
export const drawPose = (
  canvas: HTMLCanvasElement,
  frame: PoseFrame | undefined,
  { hand, mirror, trail, video, background }: DrawOptions
) => {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }
  const W = canvas.width;
  const H = canvas.height;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (mirror) {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }
  if (video && video.readyState >= 2) {
    ctx.drawImage(video, 0, 0, W, H);
  } else if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, W, H);
  }
  const s = hand === "left" ? "l_" : "r_";
  const wrist = `${s}wrist` as const;
  if (trail && trail.length > 1) {
    ctx.strokeStyle = "rgba(250,204,21,.9)";
    ctx.lineWidth = Math.max(2, W / 160);
    ctx.beginPath();
    let started = false;
    for (const f of trail) {
      const p = imgJoint(f, wrist);
      if (!p) {
        continue;
      }
      if (started) {
        ctx.lineTo(p[0] * W, p[1] * H);
      } else {
        ctx.moveTo(p[0] * W, p[1] * H);
        started = true;
      }
    }
    ctx.stroke();
  }
  if (frame?.img) {
    const lw = Math.max(2, W / 110);
    for (const [a, b] of poseBones) {
      const pa = imgJoint(frame, a)!;
      const pb = imgJoint(frame, b)!;
      const hitting =
        a.startsWith(s) &&
        b.startsWith(s) &&
        !a.includes("hip") &&
        !b.includes("hip");
      ctx.strokeStyle = hitting ? "#f97316" : "#38bdf8";
      ctx.lineWidth = hitting ? lw * 1.5 : lw;
      ctx.globalAlpha = Math.min(pa[2], pb[2]) < 0.3 ? 0.35 : 1;
      ctx.beginPath();
      ctx.moveTo(pa[0] * W, pa[1] * H);
      ctx.lineTo(pb[0] * W, pb[1] * H);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const j of poseJoints) {
      const p = imgJoint(frame, j)!;
      ctx.fillStyle = j.startsWith(s) ? "#fde047" : "#e0f2fe";
      ctx.beginPath();
      ctx.arc(p[0] * W, p[1] * H, lw * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
};
