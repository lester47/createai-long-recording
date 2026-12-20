/**
 * (c) 2026, Micro:bit Educational Foundation and contributors
 *
 * SPDX-License-Identifier: MIT
 */

export type PoseWorkerRequest =
  | { type: "init"; assetBase: string; modelPath: string }
  /**
   * A video frame to track, with its time on the performance.now() clock.
   * The bitmap is transferred and closed by the worker.
   */
  | { type: "frame"; bitmap: ImageBitmap; time: number }
  | { type: "close" };

export interface WorkerLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export type PoseWorkerResponse =
  | { type: "ready"; delegate: "GPU" | "CPU" }
  | { type: "error"; message: string }
  | {
      type: "result";
      time: number;
      /**
       * All 33 image landmarks, or null when no person was detected.
       */
      landmarks: WorkerLandmark[] | null;
      world: WorkerLandmark[] | null;
      error?: string;
    };
