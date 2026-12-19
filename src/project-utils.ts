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
 * Recording lengths (in seconds) offered in the settings dialog.
 * The micro:bit samples the accelerometer every 20 ms, so each extra second
 * adds 50 samples per axis to the window the model sees.
 */
export const recordingDurationOptions = [1, 2, 3, 4, 5, 6, 8, 10] as const;
export const defaultRecordingDurationSeconds = 3;
export const maxRecordingDurationSeconds = 10;

const samplesPerSecond = 1000 / currentDataWindow.deviceSamplesPeriod;

/**
 * Data window for a recording of the given length in seconds.
 * One second gives exactly `currentDataWindow`, so existing projects are
 * unaffected.
 */
export const createDataWindow = (seconds: number): DataWindow => {
  const s = Math.min(
    maxRecordingDurationSeconds,
    Math.max(1, Math.round(seconds))
  );
  if (s === 1) {
    return currentDataWindow;
  }
  return {
    duration: s * 1000 - 10,
    // Same tolerance for dropped samples as the 1 second window (88%).
    minSamples: Math.floor(
      (currentDataWindow.minSamples / currentDataWindow.deviceSamplesLength) *
        s *
        samplesPerSecond
    ),
    deviceSamplesPeriod: currentDataWindow.deviceSamplesPeriod,
    deviceSamplesLength: s * samplesPerSecond,
  };
};

/** Recording length in whole seconds for a data window. */
export const dataWindowSeconds = (dataWindow: DataWindow): number =>
  Math.max(1, Math.round(dataWindow.duration / 1000));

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
