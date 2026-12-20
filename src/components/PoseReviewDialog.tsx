/**
 * (c) 2026, Micro:bit Educational Foundation and contributors
 *
 * SPDX-License-Identifier: MIT
 */
import {
  Box,
  Button,
  HStack,
  Icon,
  IconButton,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalFooter,
  ModalHeader,
  Switch,
  Text,
  TextWrap,
  VStack,
} from "@microbit/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { RiDeleteBin2Line } from "react-icons/ri";
import { FormattedMessage, IntlShape, useIntl } from "react-intl";
import { drawPose } from "../pose/pose-draw";
import { RecordingPose } from "../pose/pose-metrics";
import {
  ActionRole,
  PoseFlag,
  ReviewedAction,
  ReviewedRecording,
  referenceForActions,
  reviewActions,
} from "../pose/pose-review";
import { useStore } from "../store";
import { untitledProjectName } from "../project-utils";
import { downloadDataString } from "../utils/fs-util";

interface PoseReviewDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

const thumbWidth = 128;
const thumbHeight = 96;

/**
 * Skeleton thumbnail: the frame at peak wrist speed with the whole wrist
 * path. Plays the recording in real time while hovered or focused.
 */
const PoseThumbnail = ({
  pose,
  label,
}: {
  pose: RecordingPose;
  label: string;
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(false);
  const detected = useMemo(
    () => pose.frames.filter((f) => f.img),
    [pose.frames]
  );
  const peak = useMemo(() => {
    const t = pose.summary.wristPeakT;
    return (
      detected.find((f) => t !== undefined && f.t >= t) ??
      detected[detected.length >> 1]
    );
  }, [detected, pose.summary.wristPeakT]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) {
      return;
    }
    const opts = { hand: pose.hand, mirror: true, background: "#1f2937" };
    if (!playing || detected.length < 2) {
      drawPose(canvas, peak, { ...opts, trail: detected });
      return;
    }
    const duration = detected[detected.length - 1].t + 300;
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const t = (performance.now() - start) % duration;
      const upTo = detected.filter((f) => f.t <= t);
      drawPose(canvas, upTo[upTo.length - 1] ?? detected[0], {
        ...opts,
        trail: upTo,
      });
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [detected, peak, playing, pose.hand]);

  return (
    <canvas
      ref={ref}
      width={thumbWidth}
      height={thumbHeight}
      tabIndex={0}
      role="img"
      aria-label={label}
      onMouseEnter={() => setPlaying(true)}
      onMouseLeave={() => setPlaying(false)}
      onFocus={() => setPlaying(true)}
      onBlur={() => setPlaying(false)}
      onClick={() => setPlaying((p) => !p)}
      style={{ borderRadius: "6px", cursor: "pointer", flexShrink: 0 }}
    />
  );
};

const flagText = (intl: IntlShape, flag: PoseFlag) => {
  const values = { ...flag.values };
  if (flag.id === "pose-flag-outlier" && typeof values.metrics === "string") {
    values.metrics = values.metrics
      .split(",")
      .map((id) => intl.formatMessage({ id }))
      .join("、");
  }
  return intl.formatMessage({ id: flag.id }, values);
};

const fmt = (v: number | undefined, digits = 2) =>
  v === undefined ? "—" : v.toFixed(digits);

const RecordingRow = ({
  item,
  actionName,
  onDelete,
}: {
  item: ReviewedRecording;
  actionName: string;
  onDelete: () => void;
}) => {
  const intl = useIntl();
  const { summary, flags, recording } = item;
  const hasError = flags.some((f) => f.level === "error");
  const hasWarning = flags.length > 0;
  return (
    <HStack
      alignItems="flex-start"
      gap={3}
      css={{
        p: 2,
        borderRadius: "md",
        borderWidth: "1px",
        borderColor: hasError
          ? "red.300"
          : hasWarning
          ? "orange.300"
          : "gray.200",
        bg: hasError ? "red.50" : hasWarning ? "orange.50" : "white",
      }}
    >
      {recording.pose ? (
        <PoseThumbnail
          pose={recording.pose}
          label={intl.formatMessage(
            { id: "pose-review-thumbnail-label" },
            { action: actionName, number: item.number }
          )}
        />
      ) : (
        <Box
          css={{
            width: `${thumbWidth}px`,
            height: `${thumbHeight}px`,
            bg: "gray.100",
            borderRadius: "md",
            flexShrink: 0,
          }}
        />
      )}
      <VStack alignItems="flex-start" gap={1} css={{ flexGrow: 1 }}>
        <Text css={{ fontWeight: "bold", fontSize: "sm" }}>
          <FormattedMessage
            id="pose-review-sample"
            values={{
              number: item.number,
              time: new Date(recording.createdAt).toLocaleTimeString(),
            }}
          />
        </Text>
        {summary && summary.quality === "ok" && (
          <Text css={{ fontSize: "xs", color: "gray.700" }}>
            <FormattedMessage
              id="pose-review-metrics"
              values={{
                detected: Math.round(summary.detectedRatio * 100),
                path: fmt(summary.wristPathSW),
                speed: fmt(summary.wristPeakSpeed),
                reversals:
                  (summary.wristXReversals ?? 0) +
                  (summary.forearmAngVelReversals ?? 0),
                finish: fmt(summary.finishWristToOppShoulderSW),
                elbow: fmt(summary.elbowRange, 0),
              }}
            />
          </Text>
        )}
        {flags.length === 0 ? (
          <Text css={{ fontSize: "sm", color: "green.700" }}>
            <FormattedMessage id="pose-review-ok" />
          </Text>
        ) : (
          flags.map((f) => (
            <Text
              key={f.id}
              css={{
                fontSize: "sm",
                color: f.level === "error" ? "red.700" : "orange.700",
              }}
            >
              {f.level === "error" ? "✕ " : "! "}
              {flagText(intl, f)}
            </Text>
          ))
        )}
      </VStack>
      <IconButton
        variant="ghost"
        size="sm"
        aria-label={intl.formatMessage(
          { id: "pose-review-delete" },
          { action: actionName, number: item.number }
        )}
        onPress={onDelete}
      >
        <Icon as={RiDeleteBin2Line} />
      </IconButton>
    </HStack>
  );
};

const roleMessageId = (role: ActionRole) => `pose-role-${role}`;

const csvCell = (v: string | number | boolean | undefined) => {
  if (v === undefined) {
    return "";
  }
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const summaryColumns = [
  "frames",
  "detectedFrames",
  "detectedRatio",
  "fps",
  "quality",
  "meanVisibility",
  "meanWristVisibility",
  "elbowMin",
  "elbowMax",
  "elbowRange",
  "shoulderRange",
  "wristPathSW",
  "wristRangeXSW",
  "wristRangeYSW",
  "wristPeakSpeed",
  "wristPeakT",
  "swingStartT",
  "swingEndT",
  "swingDurationMs",
  "swingDxSW",
  "swingDySW",
  "finishWristXSW",
  "finishWristYSW",
  "finishWristToOppShoulderSW",
  "finishElbowAngle",
  "wristXReversals",
  "wristYReversals",
  "forearmAngleRange",
  "forearmAngVelReversals",
  "shoulderLineRotation",
  "swingAtEdge",
] as const;

const toCsv = (intl: IntlShape, reviewed: ReviewedAction[]) => {
  const head = [
    "action",
    "role",
    "sample",
    "recordingId",
    "createdAt",
    "hasPose",
    "hand",
    ...summaryColumns,
    "flags",
  ];
  const lines = [head.join(",")];
  for (const a of reviewed) {
    for (const r of a.recordings) {
      const s = r.summary;
      lines.push(
        [
          a.action.name,
          a.role,
          r.number,
          r.recording.id,
          new Date(r.recording.createdAt).toISOString(),
          r.recording.pose ? 1 : 0,
          r.recording.pose?.hand,
          ...summaryColumns.map((k) => s?.[k]),
          r.flags.map((f) => flagText(intl, f)).join(" / "),
        ]
          .map(csvCell)
          .join(",")
      );
    }
  }
  return "\ufeff" + lines.join("\n");
};

/**
 * Lists every sample with its skeleton and flags samples whose skeleton
 * doesn't match the label, so they can be deleted or re-recorded.
 */
const PoseReviewDialog = ({ isOpen, onClose }: PoseReviewDialogProps) => {
  const intl = useIntl();
  const actions = useStore((s) => s.actions);
  const projectName = useStore(
    (s) => s.project.header?.name ?? untitledProjectName
  );
  const deleteActionRecording = useStore((s) => s.deleteActionRecording);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const reviewed = useMemo(() => reviewActions(actions), [actions]);
  const reference = useMemo(() => referenceForActions(actions), [actions]);
  const all = reviewed.flatMap((a) => a.recordings);
  const withPose = all.filter((r) => r.recording.pose).length;
  const flagged = all.filter((r) =>
    r.flags.some((f) => f.id !== "pose-flag-no-pose")
  ).length;
  const hasCorrectClass = reviewed.some((a) => a.role === "correct");

  const exportCsv = () =>
    downloadDataString(
      toCsv(intl, reviewed),
      `${projectName}-pose-summary.csv`,
      "text/csv",
      `${projectName} pose summary`
    );

  return (
    <Modal isOpen={isOpen} onClose={onClose} size={{ base: "full", md: "3xl" }}>
      <ModalHeader>
        <FormattedMessage id="pose-review-title" />
      </ModalHeader>
      <ModalCloseButton />
      <ModalBody>
        <VStack alignItems="stretch" gap={4}>
          <Text>
            <FormattedMessage
              id="pose-review-summary"
              values={{ total: all.length, withPose, flagged }}
            />
          </Text>
          <Text css={{ fontSize: "sm", color: "gray.700" }}>
            {reference ? (
              <FormattedMessage
                id="pose-review-reference"
                values={{
                  count: reference.count,
                  path: reference.wristPathSW.toFixed(2),
                  speed: reference.wristPeakSpeed.toFixed(2),
                }}
              />
            ) : (
              <FormattedMessage
                id={
                  hasCorrectClass
                    ? "pose-review-no-reference"
                    : "pose-review-no-correct-class"
                }
              />
            )}
          </Text>
          <Text css={{ fontSize: "xs", color: "gray.600" }}>
            <FormattedMessage id="pose-review-help" />
          </Text>
          <Switch
            isSelected={onlyFlagged}
            onChange={setOnlyFlagged}
            labelPosition="start"
          >
            <FormattedMessage id="pose-review-only-flagged" />
          </Switch>
          {reviewed.map((a) => {
            const rows = onlyFlagged
              ? a.recordings.filter((r) => r.flags.length > 0)
              : a.recordings;
            return (
              <VStack key={a.action.id} alignItems="stretch" gap={2}>
                <Text as="h3" css={{ fontWeight: "bold" }}>
                  <TextWrap>{`${a.action.name || "—"} `}</TextWrap>
                  <Text
                    as="span"
                    css={{ fontWeight: "normal", color: "gray.600" }}
                  >
                    <FormattedMessage id={roleMessageId(a.role)} />
                  </Text>
                </Text>
                {rows.length === 0 ? (
                  <Text css={{ fontSize: "sm", color: "gray.600" }}>
                    <FormattedMessage id="pose-review-none" />
                  </Text>
                ) : (
                  rows.map((r) => (
                    <RecordingRow
                      key={r.recording.id}
                      item={r}
                      actionName={a.action.name}
                      onDelete={() =>
                        void deleteActionRecording(a.action.id, r.recording.id)
                      }
                    />
                  ))
                )}
              </VStack>
            );
          })}
        </VStack>
      </ModalBody>
      <ModalFooter css={{ justifyContent: "space-between" }}>
        <Button
          variant="secondary"
          onPress={exportCsv}
          isDisabled={!all.length}
        >
          <FormattedMessage id="pose-review-export" />
        </Button>
        <Button variant="primary" onPress={onClose}>
          <FormattedMessage id="close-action" />
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default PoseReviewDialog;
