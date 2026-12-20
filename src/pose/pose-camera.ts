/**
 * (c) 2026, Micro:bit Educational Foundation and contributors
 *
 * SPDX-License-Identifier: MIT
 */
import type {
  PoseWorkerRequest,
  PoseWorkerResponse,
  WorkerLandmark,
} from "./pose-worker-protocol";
import {
  Hand,
  PoseFrame,
  poseJointLandmarkIndex,
  poseJoints,
  PoseModel,
  RecordingPose,
  roundFrame,
  summarisePose,
} from "./pose-metrics";

/**
 * Camera and skeleton tracking for recording poses in sync with micro:bit
 * samples. Video is processed in the browser and never uploaded.
 *
 * Frames are timestamped on the performance.now() clock, the clock used for
 * micro:bit sample timestamps, so a recording window selects both.
 */

const assetBase = `${import.meta.env.BASE_URL}mediapipe`;
const modelPaths: Record<PoseModel, string> = {
  lite: `${assetBase}/models/pose_landmarker_lite.task`,
  full: `${assetBase}/models/pose_landmarker_full.task`,
};

/**
 * How much history to keep, enough for any recording window.
 */
const bufferMs = 15000;

export type PoseCameraStatus =
  | { type: "off" }
  | { type: "starting"; step: "permission" | "model" }
  | { type: "running"; delegate: "GPU" | "CPU" }
  | {
      type: "error";
      reason: "permission" | "no-camera" | "insecure" | "other";
      message?: string;
    };

export interface PoseCameraState {
  status: PoseCameraStatus;
  hand: Hand;
  model: PoseModel;
  deviceId: string;
  devices: { deviceId: string; label: string }[];
  mirror: boolean;
  fps: number;
  /**
   * Whether a person is in the latest frame, and their mean visibility.
   */
  person: { detected: boolean; visibility: number };
}

export interface LiveFrame {
  frame: PoseFrame & { time: number };
  /**
   * All 33 landmarks of the latest frame, for drawing.
   */
  landmarks?: { x: number; y: number; visibility?: number }[];
}

interface TimedFrame extends PoseFrame {
  /**
   * performance.now() time of the video frame.
   */
  time: number;
}

type Listener = () => void;

const settingsKey = "poseCameraSettings";

const loadSettings = (): Pick<
  PoseCameraState,
  "hand" | "model" | "deviceId" | "mirror"
> => {
  const defaults = {
    hand: "right" as Hand,
    model: "lite" as PoseModel,
    deviceId: "",
    mirror: true,
  };
  try {
    const saved = JSON.parse(
      localStorage.getItem(settingsKey) ?? "{}"
    ) as Partial<typeof defaults>;
    return {
      hand: saved.hand === "left" ? "left" : "right",
      model: saved.model === "full" ? "full" : "lite",
      deviceId: typeof saved.deviceId === "string" ? saved.deviceId : "",
      mirror: saved.mirror !== false,
    };
  } catch {
    return defaults;
  }
};

class PoseCamera {
  private state: PoseCameraState = {
    status: { type: "off" },
    ...loadSettings(),
    devices: [],
    fps: 0,
    person: { detected: false, visibility: 0 },
  };
  private listeners = new Set<Listener>();
  private frameListeners = new Set<(f: LiveFrame) => void>();
  private frames: TimedFrame[] = [];
  private latest: LiveFrame | undefined;
  private worker: Worker | undefined;
  private workerModel: PoseModel | undefined;
  private workerDelegate: "GPU" | "CPU" = "GPU";
  /**
   * A frame is with the worker; later video frames are skipped until it
   * answers, so tracking never falls behind.
   */
  private busy = false;
  private stream: MediaStream | undefined;
  private video: HTMLVideoElement | undefined;
  private running = false;
  private lastMediaTime = -1;
  private clock: RecordingPose["clock"] = "processing";
  private fpsCount = 0;
  private fpsStart = 0;
  private rafId = 0;

  getState = () => this.state;

  subscribe = (listener: Listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Called for every processed video frame.
   */
  subscribeFrames = (listener: (f: LiveFrame) => void) => {
    this.frameListeners.add(listener);
    return () => {
      this.frameListeners.delete(listener);
    };
  };

  getLatest = () => this.latest;

  getVideo = () => this.video;

  isRunning = () => this.running;

  private set(partial: Partial<PoseCameraState>) {
    this.state = { ...this.state, ...partial };
    const { hand, model, deviceId, mirror } = this.state;
    try {
      localStorage.setItem(
        settingsKey,
        JSON.stringify({ hand, model, deviceId, mirror })
      );
    } catch {
      // Settings are a convenience only.
    }
    this.listeners.forEach((l) => l());
  }

  setHand(hand: Hand) {
    this.set({ hand });
  }

  setMirror(mirror: boolean) {
    this.set({ mirror });
  }

  async setModel(model: PoseModel) {
    this.set({ model });
    if (this.running) {
      await this.restart();
    }
  }

  async setDevice(deviceId: string) {
    this.set({ deviceId });
    if (this.running) {
      await this.restart();
    }
  }

  private async restart() {
    this.stop();
    await this.start();
  }

  async listDevices() {
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices())
        .filter((d) => d.kind === "videoinput")
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${i + 1}`,
        }));
      this.set({ devices });
    } catch {
      // Device names are optional.
    }
  }

  private ensureWorker() {
    if (!this.worker) {
      this.worker = new Worker(new URL("./pose.worker.ts", import.meta.url), {
        type: "module",
      });
      this.worker.onmessage = (event: MessageEvent<PoseWorkerResponse>) => {
        const message = event.data;
        if (message.type === "result") {
          this.busy = false;
          this.handleResult(message.time, message.landmarks, message.world);
        }
      };
    }
    return this.worker;
  }

  private post(message: PoseWorkerRequest, transfer: Transferable[] = []) {
    this.ensureWorker().postMessage(message, transfer);
  }

  private async loadModel(): Promise<"GPU" | "CPU"> {
    const { model } = this.state;
    if (this.worker && this.workerModel === model) {
      return this.workerDelegate;
    }
    const worker = this.ensureWorker();
    const reply = new Promise<PoseWorkerResponse>((resolve) => {
      const listener = (event: MessageEvent<PoseWorkerResponse>) => {
        if (event.data.type === "ready" || event.data.type === "error") {
          worker.removeEventListener("message", listener);
          resolve(event.data);
        }
      };
      worker.addEventListener("message", listener);
    });
    this.post({
      type: "init",
      assetBase: new URL(assetBase, location.href).href,
      modelPath: new URL(modelPaths[model], location.href).href,
    });
    const response = await reply;
    if (response.type === "error") {
      this.workerModel = undefined;
      throw new Error(response.message);
    }
    if (response.type !== "ready") {
      throw new Error("Unexpected reply");
    }
    this.workerModel = model;
    this.workerDelegate = response.delegate;
    return response.delegate;
  }

  async start() {
    if (this.running || this.state.status.type === "starting") {
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.set({ status: { type: "error", reason: "insecure" } });
      return;
    }
    try {
      this.set({ status: { type: "starting", step: "permission" } });
      const video: MediaTrackConstraints = {
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
      };
      if (this.state.deviceId) {
        video.deviceId = { exact: this.state.deviceId };
      }
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video,
          audio: false,
        });
      } catch (e) {
        if (
          this.state.deviceId &&
          e instanceof Error &&
          e.name === "OverconstrainedError"
        ) {
          // The saved camera is gone; use the default one.
          delete video.deviceId;
          this.stream = await navigator.mediaDevices.getUserMedia({
            video,
            audio: false,
          });
          this.set({ deviceId: "" });
        } else {
          throw e;
        }
      }
      const el = this.ensureVideo();
      el.srcObject = this.stream;
      await el.play();
      void this.listDevices();
      this.set({ status: { type: "starting", step: "model" } });
      const delegate = await this.loadModel();
      this.running = true;
      this.frames = [];
      this.lastMediaTime = -1;
      this.busy = false;
      this.fpsStart = performance.now();
      this.fpsCount = 0;
      this.set({ status: { type: "running", delegate } });
      this.scheduleNext();
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      this.stop();
      this.set({
        status: {
          type: "error",
          reason:
            name === "NotAllowedError"
              ? "permission"
              : name === "NotFoundError" || name === "OverconstrainedError"
              ? "no-camera"
              : "other",
          message: e instanceof Error ? e.message : String(e),
        },
      });
    }
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = undefined;
    if (this.video) {
      this.video.srcObject = null;
    }
    this.latest = undefined;
    this.set({
      status: { type: "off" },
      fps: 0,
      person: { detected: false, visibility: 0 },
    });
  }

  private ensureVideo() {
    if (!this.video) {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      // Kept in the document (but invisible) so browsers keep decoding frames.
      v.setAttribute("aria-hidden", "true");
      Object.assign(v.style, {
        position: "fixed",
        left: "0",
        top: "0",
        width: "2px",
        height: "2px",
        opacity: "0",
        pointerEvents: "none",
      });
      document.body.appendChild(v);
      this.video = v;
    }
    return this.video;
  }

  private scheduleNext() {
    if (!this.running || !this.video) {
      return;
    }
    const v: HTMLVideoElement = this.video;
    if (typeof v.requestVideoFrameCallback === "function") {
      v.requestVideoFrameCallback((now, metadata) => {
        const capture = metadata.captureTime;
        if (typeof capture === "number" && capture > 0) {
          this.clock = "capture";
          this.process(capture, metadata.mediaTime);
        } else {
          this.clock = "presentation";
          this.process(metadata.presentationTime || now, metadata.mediaTime);
        }
        this.scheduleNext();
      });
    } else {
      this.rafId = requestAnimationFrame(() => {
        this.clock = "processing";
        this.process(performance.now(), v.currentTime);
        this.scheduleNext();
      });
    }
  }

  private process(time: number, mediaTime: number) {
    const v = this.video;
    if (!this.running || !v || this.busy || v.readyState < 2) {
      return;
    }
    if (mediaTime === this.lastMediaTime) {
      return;
    }
    this.lastMediaTime = mediaTime;
    this.busy = true;
    createImageBitmap(v).then(
      (bitmap) => {
        if (!this.running) {
          bitmap.close();
          this.busy = false;
          return;
        }
        this.post({ type: "frame", bitmap, time }, [bitmap]);
      },
      () => {
        this.busy = false;
      }
    );
  }

  private handleResult(
    time: number,
    landmarks: WorkerLandmark[] | null,
    worldLandmarks: WorkerLandmark[] | null
  ) {
    if (!this.running) {
      return;
    }
    const frame = buildFrame(landmarks, worldLandmarks, time);
    this.frames.push(frame);
    const cut = time - bufferMs;
    while (this.frames.length && this.frames[0].time < cut) {
      this.frames.shift();
    }
    this.latest = { frame, landmarks: landmarks ?? undefined };
    this.frameListeners.forEach((l) => l(this.latest!));
    this.fpsCount++;
    const now = performance.now();
    if (now - this.fpsStart > 1000) {
      const fps = (this.fpsCount * 1000) / (now - this.fpsStart);
      this.fpsCount = 0;
      this.fpsStart = now;
      let visibility = 0;
      if (frame.img) {
        for (let i = 2; i < frame.img.length; i += 3) {
          visibility += frame.img[i];
        }
        visibility /= poseJoints.length;
      }
      this.set({ fps, person: { detected: !!frame.img, visibility } });
    }
  }

  /**
   * The skeleton for a recording window, or undefined if the camera is off.
   */
  getRecordingPose(window: {
    start: number;
    end: number;
  }): RecordingPose | undefined {
    if (!this.running) {
      return undefined;
    }
    const frames = this.frames
      .filter((f) => f.time >= window.start && f.time < window.end)
      .map(({ time, img, world }) =>
        roundFrame({ t: time - window.start, img, world })
      );
    const { hand, model } = this.state;
    return {
      version: 1,
      hand,
      model,
      clock: this.clock,
      frames,
      summary: summarisePose(frames, hand),
    };
  }

  /**
   * Waits until the camera has processed frames up to the given time, so a
   * recording window's last frames are in. Gives up after the timeout.
   */
  async waitForFramesUntil(time: number, timeoutMs = 300) {
    const deadline = performance.now() + timeoutMs;
    while (
      this.running &&
      (this.frames[this.frames.length - 1]?.time ?? 0) < time &&
      performance.now() < deadline
    ) {
      await new Promise((r) => setTimeout(r, 20));
    }
  }
}

const buildFrame = (
  lm: WorkerLandmark[] | null,
  wl: WorkerLandmark[] | null,
  time: number
): TimedFrame => {
  if (!lm) {
    return { time, t: 0, img: null, world: null };
  }
  const img: number[] = [];
  const world: number[] = [];
  for (const j of poseJoints) {
    const p = lm[poseJointLandmarkIndex[j]];
    img.push(p.x, p.y, p.visibility ?? 0);
    if (wl) {
      const q = wl[poseJointLandmarkIndex[j]];
      world.push(q.x, q.y, q.z ?? 0);
    }
  }
  return { time, t: 0, img, world: wl ? world : null };
};

export const poseCamera = new PoseCamera();
