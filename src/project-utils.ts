/**
 * (c) 2024, Micro:bit Educational Foundation and contributors
 *
 * SPDX-License-Identifier: MIT
 */
import { MakeCodeProject } from "@microbit/makecode-embed";
import { v4 as uuid } from "uuid";
import { filenames, generateProject } from "./makecode/utils";
import { ActionData, OldActionData } from "./model";

export const untitledProjectName = "Untitled";

export const validateProjectName = (name: string): boolean => {
  return name.trim().length > 0;
};

export interface DataWindow {
  duration: number; // Duration of recording
  minSamples: number; // minimum number of samples for reliable detection (when detecting actions)
  deviceSamplesPeriod: number;
  deviceSamplesLength: number;
}

// Exported for testing.
export const currentDataWindow: DataWindow = {
  duration: 990,
  minSamples: 44,
  deviceSamplesPeriod: 20, // Default value for accelerometer period.
  deviceSamplesLength: 50, // Number of samples required at 20 ms intervals for 1 second of data.
};

/**
 * Recording lengths (in seconds) offered in the settings dialog:
 * 1.0 to 2.0 seconds in 0.1 second steps.
 * The micro:bit samples the accelerometer every 20 ms, so each 0.1 second
 * adds 5 samples per axis to the window the model sees.
 */
export const recordingDurationOptions: number[] = Array.from(
  { length: 11 },
  (_, i) => (10 + i) / 10
);
export const defaultRecordingDurationSeconds = 2;
const minRecordingDurationSeconds = 1;
const maxNewRecordingDurationSeconds = 2;
// Older projects made with this fork may have recordings up to 10 seconds
// long. They still open with their own window.
const maxRecordingDurationSeconds = 10;

const samplesPerSecond = 1000 / currentDataWindow.deviceSamplesPeriod;

const roundToTenth = (seconds: number) => Math.round(seconds * 10) / 10;

/**
 * Recording length for new recordings: the setting snapped to one of
 * `recordingDurationOptions`.
 */
export const clampRecordingDuration = (seconds: number | undefined): number =>
  seconds === undefined || !Number.isFinite(seconds)
    ? defaultRecordingDurationSeconds
    : Math.min(
        maxNewRecordingDurationSeconds,
        Math.max(minRecordingDurationSeconds, roundToTenth(seconds))
      );

/**
 * Data window for a recording of the given length in seconds (to 0.1 s).
 * One second gives exactly `currentDataWindow`, so projects made with the
 * original app are unaffected.
 */
export const createDataWindow = (seconds: number): DataWindow => {
  const s = Math.min(
    maxRecordingDurationSeconds,
    Math.max(minRecordingDurationSeconds, roundToTenth(seconds))
  );
  if (s === 1) {
    return currentDataWindow;
  }
  const deviceSamplesLength = Math.round(s * samplesPerSecond);
  return {
    duration: Math.round(s * 1000) - 10,
    // Same tolerance for dropped samples as the 1 second window (88%).
    minSamples: Math.floor(
      (currentDataWindow.minSamples / currentDataWindow.deviceSamplesLength) *
        deviceSamplesLength
    ),
    deviceSamplesPeriod: currentDataWindow.deviceSamplesPeriod,
    deviceSamplesLength,
  };
};

/** Recording length in seconds (to 0.1 s) for a data window. */
export const dataWindowSeconds = (dataWindow: DataWindow): number =>
  Math.max(1, roundToTenth((dataWindow.duration + 10) / 1000));

export const legacyDataWindow: DataWindow = {
  duration: 1800,
  minSamples: 80,
  deviceSamplesPeriod: 25,
  deviceSamplesLength: 80,
};

export const createUntitledProject = (): MakeCodeProject => ({
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  header: {
    target: "microbit",
    targetVersion: "7.1.2",
    name: untitledProjectName,
    meta: {},
    editor: "blocksprj",
    pubId: "",
    pubCurrent: false,
    _rev: null,
    id: "45a3216b-e997-456c-bd4b-6550ddb81c4e",
    recentUse: 1726493314,
    modificationTime: 1726493314,
    cloudUserId: null,
    cloudCurrent: false,
    cloudVersion: null,
    cloudLastSyncTime: 0,
    isDeleted: false,
    githubCurrent: false,
    saveId: null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any,
  ...generateProject(
    untitledProjectName,
    { data: [] },
    undefined,
    currentDataWindow,
    false
  ),
});

export const migrateLegacyActionDataAndAssignNewIds = (
  actions: OldActionData[] | ActionData[]
): ActionData[] => {
  return actions.map((a) => {
    if (Object.prototype.hasOwnProperty.call(a, "ID")) {
      return {
        name: a.name,
        id: uuid(),
        icon: a.icon,
        requiredConfidence: a.requiredConfidence,
        recordings: (a as OldActionData).recordings.map((r) => ({
          id: uuid(),
          data: r.data,
          createdAt: r.ID,
        })),
        createdAt: (a as OldActionData).ID,
      };
    }
    // Assign new unique ids to actions and recordings.
    // This is required if the user imports the same dataset / project twice.
    return {
      ...a,
      id: uuid(),
      recordings: a.recordings.map((r) => ({
        ...r,
        id: uuid(),
      })),
    } as ActionData;
  });
};

export const renameProject = (
  project: MakeCodeProject,
  name: string
): MakeCodeProject => {
  const pxtString = project.text?.[filenames.pxtJson];
  const pxt = JSON.parse(pxtString ?? "{}") as Record<string, unknown>;

  return {
    ...project,
    header: project.header
      ? {
          ...project.header,
          name,
        }
      : undefined,
    text: {
      ...project.text,
      [filenames.pxtJson]: JSON.stringify({
        ...pxt,
        name,
      }),
    },
  };
};
