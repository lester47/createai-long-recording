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
  NativeSelectField,
  Switch,
  Text,
  TextWrap,
  VStack,
} from "@microbit/ui";
import { useEffect, useRef } from "react";
import { RiCloseLine } from "react-icons/ri";
import { FormattedMessage, useIntl } from "react-intl";
import { poseCamera, PoseCameraStatus } from "../pose/pose-camera";
import { useLivePoseCanvas, usePoseCamera } from "../pose/pose-hooks";
import { Hand, PoseModel } from "../pose/pose-metrics";

interface PoseCameraPanelProps {
  onClose: () => void;
}

const statusMessage = (
  status: PoseCameraStatus
): { id: string; values?: Record<string, string> } => {
  switch (status.type) {
    case "off":
      return { id: "pose-status-off" };
    case "starting":
      return {
        id:
          status.step === "permission"
            ? "pose-status-permission"
            : "pose-status-model",
      };
    case "running":
      return {
        id: "pose-status-running",
        values: { delegate: status.delegate },
      };
    case "error":
      return {
        id: `pose-status-error-${status.reason}`,
        values: { message: status.message ?? "" },
      };
  }
};

/**
 * Floating camera preview and settings for recording skeletons with samples.
 */
const PoseCameraPanel = ({ onClose }: PoseCameraPanelProps) => {
  const intl = useIntl();
  const state = usePoseCamera();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useLivePoseCanvas(canvasRef);
  const isRunning = state.status.type === "running";
  const isStarting = state.status.type === "starting";

  useEffect(() => {
    void poseCamera.listDevices();
  }, []);

  return (
    <Box
      role="region"
      aria-label={intl.formatMessage({ id: "pose-panel-label" })}
      css={{
        position: "fixed",
        right: "16px",
        top: "88px",
        zIndex: 20,
        width: "340px",
        maxWidth: "calc(100vw - 32px)",
        bg: "white",
        borderRadius: "lg",
        boxShadow: "lg",
        borderWidth: "1px",
        borderColor: "gray.200",
        p: 3,
      }}
    >
      <VStack alignItems="stretch" gap={2}>
        <HStack justifyContent="space-between">
          <Text css={{ fontWeight: "bold" }}>
            <FormattedMessage id="pose-panel-title" />
          </Text>
          <IconButton
            variant="ghost"
            size="sm"
            aria-label={intl.formatMessage({ id: "pose-panel-hide" })}
            onPress={onClose}
          >
            <Icon as={RiCloseLine} />
          </IconButton>
        </HStack>
        <Box
          css={{
            position: "relative",
            bg: "gray.800",
            borderRadius: "md",
            overflow: "hidden",
            aspectRatio: "4 / 3",
          }}
        >
          <canvas
            ref={canvasRef}
            style={{
              width: "100%",
              height: "100%",
              display: isRunning ? "block" : "none",
            }}
          />
          {!isRunning && (
            <Text
              css={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "white",
                textAlign: "center",
                p: 4,
                fontSize: "sm",
              }}
            >
              <FormattedMessage id="pose-panel-placeholder" />
            </Text>
          )}
        </Box>
        <Text
          role="status"
          css={{
            fontSize: "sm",
            color: state.status.type === "error" ? "red.600" : "gray.700",
          }}
        >
          <TextWrap>
            <FormattedMessage {...statusMessage(state.status)} />
          </TextWrap>
          {isRunning && (
            <TextWrap>
              {" · "}
              <FormattedMessage
                id="pose-live-info"
                values={{
                  fps: state.fps.toFixed(0),
                  detected: state.person.detected ? "yes" : "no",
                  visibility: Math.round(state.person.visibility * 100),
                }}
              />
            </TextWrap>
          )}
        </Text>
        <Button
          variant={isRunning ? "secondary" : "primary"}
          isDisabled={isStarting}
          onPress={() =>
            isRunning ? poseCamera.stop() : void poseCamera.start()
          }
        >
          <FormattedMessage
            id={isRunning ? "pose-camera-stop" : "pose-camera-start"}
          />
        </Button>
        <NativeSelectField
          id="poseHand"
          label={intl.formatMessage({ id: "pose-hand" })}
          labelPosition="side"
          value={state.hand}
          onChange={(e) => poseCamera.setHand(e.currentTarget.value as Hand)}
        >
          <option value="right">
            {intl.formatMessage({ id: "pose-hand-right" })}
          </option>
          <option value="left">
            {intl.formatMessage({ id: "pose-hand-left" })}
          </option>
        </NativeSelectField>
        <NativeSelectField
          id="poseModel"
          label={intl.formatMessage({ id: "pose-model" })}
          labelPosition="side"
          value={state.model}
          disabled={isStarting}
          onChange={(e) =>
            void poseCamera.setModel(e.currentTarget.value as PoseModel)
          }
        >
          <option value="lite">
            {intl.formatMessage({ id: "pose-model-lite" })}
          </option>
          <option value="full">
            {intl.formatMessage({ id: "pose-model-full" })}
          </option>
        </NativeSelectField>
        {state.devices.length > 1 && (
          <NativeSelectField
            id="poseDevice"
            label={intl.formatMessage({ id: "pose-device" })}
            labelPosition="side"
            value={state.deviceId}
            disabled={isStarting}
            onChange={(e) => void poseCamera.setDevice(e.currentTarget.value)}
          >
            <option value="">
              {intl.formatMessage({ id: "pose-device-default" })}
            </option>
            {state.devices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label}
              </option>
            ))}
          </NativeSelectField>
        )}
        <Switch
          isSelected={state.mirror}
          onChange={(mirror) => poseCamera.setMirror(mirror)}
          labelPosition="start"
        >
          <FormattedMessage id="pose-mirror" />
        </Switch>
        <Text css={{ fontSize: "xs", color: "gray.600" }}>
          <FormattedMessage id="pose-privacy" />
        </Text>
      </VStack>
    </Box>
  );
};

export default PoseCameraPanel;
