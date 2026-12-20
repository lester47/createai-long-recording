/**
 * (c) 2026, Micro:bit Educational Foundation and contributors
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Runs MediaPipe pose tracking off the main thread, so skeleton tracking
 * never delays the micro:bit samples (they're timestamped as they arrive on
 * the main thread).
 */
import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import type {
  PoseWorkerRequest,
  PoseWorkerResponse,
} from "./pose-worker-protocol";

// MediaPipe posts usage statistics (not images) to this host. Block it so the
// camera feature makes no outside requests.
const blockedHosts = ["odml.pa.googleapis.com"];
const nativeFetch = self.fetch.bind(self);
self.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  try {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
        ? input.href
        : input.url,
      self.location.href
    );
    if (blockedHosts.includes(url.hostname)) {
      return Promise.reject(new TypeError("Blocked MediaPipe telemetry"));
    }
  } catch {
    // Not a URL we can parse; let fetch handle it.
  }
  return nativeFetch(input, init);
};

let landmarker: PoseLandmarker | undefined;
let lastTimestamp = 0;

const post = (message: PoseWorkerResponse) => self.postMessage(message);

const init = async (assetBase: string, modelPath: string) => {
  landmarker?.close();
  landmarker = undefined;
  // The ES module build of the WASM loader, as module workers can't
  // importScripts.
  const vision = await FilesetResolver.forVisionTasks(
    `${assetBase}/wasm`,
    true
  );
  let lastError: unknown;
  for (const delegate of ["GPU", "CPU"] as const) {
    try {
      landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: modelPath, delegate },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      return delegate;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Could not create PoseLandmarker");
};

self.onmessage = async (event: MessageEvent<PoseWorkerRequest>) => {
  const message = event.data;
  switch (message.type) {
    case "init": {
      try {
        const delegate = await init(message.assetBase, message.modelPath);
        post({ type: "ready", delegate });
      } catch (e) {
        post({
          type: "error",
          message: e instanceof Error ? e.message : String(e),
        });
      }
      break;
    }
    case "frame": {
      const { bitmap, time } = message;
      if (!landmarker) {
        bitmap.close();
        post({ type: "result", time, landmarks: null, world: null });
        return;
      }
      // MediaPipe needs strictly increasing timestamps.
      const timestamp = Math.max(time, lastTimestamp + 0.001);
      lastTimestamp = timestamp;
      try {
        const result = landmarker.detectForVideo(bitmap, timestamp);
        const lm = result.landmarks?.[0];
        const wl = result.worldLandmarks?.[0];
        post({
          type: "result",
          time,
          landmarks: lm
            ? lm.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility }))
            : null,
          world: wl ? wl.map((p) => ({ x: p.x, y: p.y, z: p.z })) : null,
        });
      } catch (e) {
        post({
          type: "result",
          time,
          landmarks: null,
          world: null,
          error: e instanceof Error ? e.message : String(e),
        });
      } finally {
        bitmap.close();
      }
      break;
    }
    case "close": {
      landmarker?.close();
      landmarker = undefined;
      break;
    }
  }
};
