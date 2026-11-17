import { defineRpc } from "@getpaseo/plugin";
import { useCallback, useEffect, useRef } from "react";
import { z } from "zod";
import {
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import type { PavraData } from "./data";
import {
  buildPhoneRegistrationPayload,
  canAcceptPhoneCommand,
  defaultExecutePhoneCommand,
  handleNativePhoneOverlayActionEvent,
  normalizePhoneObservation,
  phoneCommandSchema,
  phoneEmergencyStopRpc,
  phonePollCommandRpc,
  phoneRegisterRpc,
  phoneReportCommandResultRpc,
  resolveCommandStepDescription,
  runPhoneWorkerIteration,
  subscribeNativePhoneOverlayEvents,
  subscribePhoneEmergencyStop,
  usePhoneControlStore,
  type OptionalNativePhoneModule,
  type PhoneCommandExecutionOutput,
  type PhoneQueuedCommand,
  type PhoneRpcInvoker,
} from "./phone-control";
import { usePavraView } from "./store";

export {
  buildPhoneRegistrationPayload,
  defaultExecutePhoneCommand,
  handleNativePhoneOverlayActionEvent,
  normalizePhoneObservation,
  phoneCommandSchema,
  phoneEmergencyStopRpc,
  phonePollCommandRpc,
  phoneRegisterRpc,
  phoneReportCommandResultRpc,
  resolveCommandStepDescription,
  runPhoneWorkerIteration,
  subscribeNativePhoneOverlayEvents,
  type PhoneCommandExecutionOutput,
  type PhoneQueuedCommand,
  type PhoneRpcInvoker,
};

export const PHONE_RELAY_SAVER_RTT_MS = 350;

export interface PhoneStreamProfileInput {
  isRelay?: boolean;
  rttMs?: number;
  forceLowBandwidth?: boolean;
}

export interface PhoneStreamProfile {
  profile: "lan_hd" | "relay_saver";
  maxWidth: number;
  jpegQuality: number;
  pollIntervalMs: number;
}

export function resolvePhoneStreamProfile(input: PhoneStreamProfileInput = {}): PhoneStreamProfile {
  const highLatency = (input.rttMs ?? 0) > PHONE_RELAY_SAVER_RTT_MS;
  const useSaver = Boolean(input.isRelay) || Boolean(input.forceLowBandwidth) || highLatency;
  if (useSaver) {
    return {
      profile: "relay_saver",
      maxWidth: 540,
      jpegQuality: 40,
      pollIntervalMs: 2500,
    };
  }
  return {
    profile: "lan_hd",
    maxWidth: 720,
    jpegQuality: 70,
    pollIntervalMs: 1200,
  };
}

function resolvePayloadQuality(payload: Record<string, unknown>, fallback: number): number {
  if (typeof payload.jpegQuality === "number") return payload.jpegQuality;
  if (typeof payload.quality === "number") return payload.quality;
  return fallback;
}

export async function executeAdaptivePhoneCommand(
  command: PhoneQueuedCommand,
  streamInput: PhoneStreamProfileInput,
  nativeModuleOverride?: OptionalNativePhoneModule | null,
): Promise<PhoneCommandExecutionOutput> {
  const stream = resolvePhoneStreamProfile(streamInput);
  const existingPayload = command.payload ?? {};
  const maxWidth =
    typeof existingPayload.maxWidth === "number" ? existingPayload.maxWidth : stream.maxWidth;
  const jpegQuality = resolvePayloadQuality(existingPayload, stream.jpegQuality);
  const maxLongEdge =
    typeof existingPayload.maxLongEdge === "number"
      ? existingPayload.maxLongEdge
      : Math.round((maxWidth * 16) / 9);

  const enrichedCommand: PhoneQueuedCommand = {
    ...command,
    payload: {
      ...existingPayload,
      streamProfile: stream.profile,
      maxWidth,
      jpegQuality,
      quality: jpegQuality,
      maxLongEdge,
    },
  };
  const output = await defaultExecutePhoneCommand(enrichedCommand, nativeModuleOverride);
  return {
    ...output,
    ...(output.observation
      ? {
          observation: {
            ...output.observation,
            streamProfile: stream.profile,
            maxWidth,
            jpegQuality,
          },
        }
      : {}),
    result: {
      ...(output.result ?? { ok: output.ok }),
      streamProfile: stream.profile,
      maxWidth,
      jpegQuality,
    },
  };
}

export interface UsePhoneControlWorkerOptions {
  serverId?: string;
  data?: Pick<PavraData, "invoke" | "call">;
  isRelay?: boolean;
  pollWaitMs?: number;
  forceLowBandwidth?: boolean;
}

export function usePhoneControlWorker(optionsOrServerId?: string | UsePhoneControlWorkerOptions) {
  const normalizedOptions: UsePhoneControlWorkerOptions =
    typeof optionsOrServerId === "string"
      ? { serverId: optionsOrServerId }
      : (optionsOrServerId ?? {});

  const fallbackCoordinatorId = usePavraView((state) => state.coordinatorId);
  const resolvedServerId = normalizedOptions.serverId ?? fallbackCoordinatorId;
  const client = useHostRuntimeClient(resolvedServerId);
  const connected = useHostRuntimeIsConnected(resolvedServerId);
  const snapshot = useHostRuntimeSnapshot(resolvedServerId);
  const isRelay =
    normalizedOptions.isRelay !== undefined
      ? normalizedOptions.isRelay
      : snapshot?.activeConnection?.type === "relay";

  const enabled = usePhoneControlStore((state) => state.enabled);
  const deviceId = usePhoneControlStore((state) => state.deviceId);
  const deviceName = usePhoneControlStore((state) => state.deviceName);
  const privilegeChannel = usePhoneControlStore((state) => state.privilegeChannel);
  const privilegeStatus = usePhoneControlStore((state) => state.privilegeStatus);
  const allowRelayControl = usePhoneControlStore((state) => state.allowRelayControl);
  const outwardConfirmTier = usePhoneControlStore((state) => state.outwardConfirmTier);
  const paused = usePhoneControlStore((state) => state.paused);
  const onMainScreenTakeover = usePhoneControlStore((state) => state.onMainScreenTakeover);

  const lastRttMsRef = useRef<number | undefined>(undefined);
  const forceLowBandwidth = normalizedOptions.forceLowBandwidth;

  const invokeRpc = useCallback<PhoneRpcInvoker>(
    async (name, payload) => {
      const isLongPoll =
        name === phonePollCommandRpc.name &&
        typeof payload.waitMs === "number" &&
        payload.waitMs > 0;
      const startedAt = Date.now();
      if (client && connected) {
        const out = await client.invokePluginRpc("pavra", name, payload);
        if (!isLongPoll) {
          lastRttMsRef.current = Math.max(0, Date.now() - startedAt);
        }
        return out;
      }
      if (normalizedOptions.data?.invoke) {
        const dynamicContract = defineRpc({
          name,
          input: z.record(z.string(), z.unknown()),
          output: z.unknown(),
        });
        const out = await normalizedOptions.data.invoke(dynamicContract, payload);
        if (!isLongPoll) {
          lastRttMsRef.current = Math.max(0, Date.now() - startedAt);
        }
        return out;
      }
      throw new Error("Coordinator client is not connected.");
    },
    [client, connected, normalizedOptions.data],
  );

  const canInvoke = Boolean((client && connected) || normalizedOptions.data?.invoke);
  const canAcceptCommands = canAcceptPhoneCommand({
    isRelay,
    allowRelayControl,
    enabled,
    paused,
  });

  const registerNow = useCallback(async () => {
    if (!canInvoke || !enabled) return false;
    const state = usePhoneControlStore.getState();
    if (!canAcceptPhoneCommand({ isRelay, allowRelayControl: state.allowRelayControl, enabled })) {
      return false;
    }
    try {
      await invokeRpc(phoneRegisterRpc.name, buildPhoneRegistrationPayload(state, isRelay));
      return true;
    } catch {
      return false;
    }
  }, [canInvoke, enabled, invokeRpc, isRelay]);

  const triggerEmergencyStop = useCallback(async () => {
    const currentDeviceId = usePhoneControlStore.getState().deviceId;
    usePhoneControlStore.getState().triggerEmergencyStop();
    if (!canInvoke) return;
    try {
      await invokeRpc(phoneEmergencyStopRpc.name, {
        deviceId: currentDeviceId,
        reason: "Hardware emergency stop triggered by user",
      });
    } catch {
      // Best-effort RPC notification.
    }
  }, [canInvoke, invokeRpc]);

  const invokeRpcRef = useRef(invokeRpc);
  invokeRpcRef.current = invokeRpc;
  const canInvokeRef = useRef(canInvoke);
  canInvokeRef.current = canInvoke;

  useEffect(() => {
    const unsubEmergency = subscribePhoneEmergencyStop(() => {
      if (!canInvokeRef.current) return;
      const currentDeviceId = usePhoneControlStore.getState().deviceId;
      void invokeRpcRef
        .current(phoneEmergencyStopRpc.name, {
          deviceId: currentDeviceId,
          reason: "Hardware emergency stop triggered by user",
        })
        .catch(() => undefined);
    });
    const unsubNativeOverlay = subscribeNativePhoneOverlayEvents();
    return () => {
      unsubEmergency();
      unsubNativeOverlay();
    };
  }, []);

  useEffect(() => {
    if (!enabled || !canInvoke) return;
    if (!canAcceptPhoneCommand({ isRelay, allowRelayControl, enabled, paused: false })) {
      return;
    }
    void registerNow();
  }, [
    allowRelayControl,
    canInvoke,
    deviceId,
    deviceName,
    enabled,
    isRelay,
    onMainScreenTakeover,
    outwardConfirmTier,
    paused,
    privilegeChannel,
    privilegeStatus.activeChannel,
    privilegeStatus.overlayPermissionGranted,
    privilegeStatus.ready,
    privilegeStatus.virtualDisplayId,
    registerNow,
  ]);

  useEffect(() => {
    if (!enabled || !canInvoke || !canAcceptCommands) return;
    let cancelled = false;
    const isCancelled = () => cancelled;
    const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

    void (async () => {
      while (!isCancelled()) {
        try {
          const outcome = await runPhoneWorkerIteration({
            invokeRpc,
            isRelay,
            waitMs: normalizedOptions.pollWaitMs ?? 12000,
            executeCommand: (command) =>
              executeAdaptivePhoneCommand(command, {
                isRelay,
                rttMs: lastRttMsRef.current,
                forceLowBandwidth,
              }),
          });
          if (isCancelled()) break;
          if (
            outcome.status === "disabled" ||
            outcome.status === "paused" ||
            outcome.status === "relay_blocked"
          ) {
            break;
          }
          const activeStream = resolvePhoneStreamProfile({
            isRelay,
            rttMs: lastRttMsRef.current,
            forceLowBandwidth,
          });
          await sleep(outcome.status === "idle" ? activeStream.pollIntervalMs : 150);
        } catch {
          if (isCancelled()) break;
          await sleep(1500);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    canAcceptCommands,
    canInvoke,
    enabled,
    forceLowBandwidth,
    invokeRpc,
    isRelay,
    normalizedOptions.pollWaitMs,
  ]);

  const streamProfile = resolvePhoneStreamProfile({
    isRelay,
    rttMs: lastRttMsRef.current,
    forceLowBandwidth,
  });

  return {
    enabled,
    isRelay,
    canAcceptCommands,
    streamProfile,
    registerNow,
    triggerEmergencyStop,
  };
}
