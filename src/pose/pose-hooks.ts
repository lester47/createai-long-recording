/**
 * (c) 2026, Micro:bit Educational Foundation and contributors
 *
 * SPDX-License-Identifier: MIT
 */
import { RefObject, useEffect, useSyncExternalStore } from "react";
import { poseCamera } from "./pose-camera";
import { drawPose } from "./pose-draw";
import { PoseFrame } from "./pose-metrics";

export const usePoseCamera = () =>
  useSyncExternalStore(poseCamera.subscribe, poseCamera.getState);

const trailMs = 1200;

/**
 * Draws the live camera image and skeleton onto a canvas while mounted.
 */
export const useLivePoseCanvas = (
  canvasRef: RefObject<HTMLCanvasElement | null>
) => {
  useEffect(() => {
    const trail: (PoseFrame & { time: number })[] = [];
    return poseCamera.subscribeFrames(({ frame }) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        return;
      }
      const video = poseCamera.getVideo();
      if (video && video.videoWidth) {
        const width = canvas.clientWidth || 320;
        const height = Math.round(
          (width * video.videoHeight) / video.videoWidth
        );
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
      }
      trail.push(frame);
      while (trail.length && trail[0].time < frame.time - trailMs) {
        trail.shift();
      }
      const { hand, mirror } = poseCamera.getState();
      drawPose(canvas, frame, { hand, mirror, trail, video });
    });
  }, [canvasRef]);
};
