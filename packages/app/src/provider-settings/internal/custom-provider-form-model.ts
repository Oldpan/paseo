import type {
  MutableDaemonConfigPatch,
  MutableDaemonProviderConfig,
  MutableDaemonProviderConfigPatch,
} from "@getpaseo/protocol/messages";

export const BUILTIN_EXTENDS_PROVIDERS = [
  "claude",
  "codex",
  "opencode",
  "pi",
  "omp",
  "copilot",
] as const;

export const CUSTOM_PROVIDER_EXTENDS_VALUES = [...BUILTIN_EXTENDS_PROVIDERS, "acp"] as const;

export type BuiltinExtendsProvider = (typeof BUILTIN_EXTENDS_PROVIDERS)[number];
export type CustomProviderExtends = (typeof CUSTOM_PROVIDER_EXTENDS_VALUES)[number];
export type CustomProviderPresetId = "claude-endpoint" | "codex-endpoint" | "acp-command";
export type CustomProviderModelTarget = "additional" | "replace";

export const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9-]*$/;
const SENSITIVE_ENV_KEY_PATTERN = /(?:KEY|TOKEN|SECRET|PASSWORD)/i;

export interface CustomProviderPreset {
  id: CustomProviderPresetId;
  extends: CustomProviderExtends;
  envKeys: readonly string[];
}

export const CUSTOM_PROVIDER_PRESETS: readonly CustomProviderPreset[] = [
  {
    id: "claude-endpoint",
    extends: "claude",
    envKeys: ["ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY"],
  },
  {
    id: "codex-endpoint",
    extends: "codex",
    envKeys: ["OPENAI_BASE_URL", "OPENAI_API_KEY"],
  },
  {
    id: "acp-command",
    extends: "acp",
    envKeys: [],
  },
] as const;

const ALL_PRESET_ENV_KEYS = new Set<string>(
  CUSTOM_PROVIDER_PRESETS.flatMap((preset) => preset.envKeys),
);
const RESERVED_PROVIDER_IDS = new Set<string>(CUSTOM_PROVIDER_EXTENDS_VALUES);

export function isSensitiveEnvKey(key: string): boolean {
  return SENSITIVE_ENV_KEY_PATTERN.test(key.trim());
}

export function isCustomProviderExtends(value: unknown): value is CustomProviderExtends {
  return (
    typeof value === "string" &&
    (CUSTOM_PROVIDER_EXTENDS_VALUES as readonly string[]).includes(value)
  );
}

export function presetForExtends(extendsValue: CustomProviderExtends): CustomProviderPreset | null {
  return CUSTOM_PROVIDER_PRESETS.find((preset) => preset.extends === extendsValue) ?? null;
}

export interface ParsedCommandArgv {
  argv: string[];
  error: "unterminated_quote" | null;
}

/**
 * Splits a shell-like command line into an argv array, honoring single and double quotes.
 * Double quotes support escaping `"` and `\`.
 */
export function parseCommandArgv(input: string): ParsedCommandArgv {
  const argv: string[] = [];
  let current = "";
  let inToken = false;
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote === "'") {
      if (ch === "'") {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (quote === '"') {
      if (ch === "\\") {
        const next = input[i + 1];
        if (next === '"' || next === "\\") {
          current += next;
          i += 1;
        } else {
          current += ch;
        }
      } else if (ch === '"') {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      inToken = true;
      continue;
    }

    if (/\s/.test(ch)) {
      if (inToken) {
        argv.push(current);
        current = "";
        inToken = false;
      }
      continue;
    }

    current += ch;
    inToken = true;
  }

  if (quote !== null) {
    return { argv: [], error: "unterminated_quote" };
  }

  if (inToken) {
    argv.push(current);
  }

  return { argv: argv.filter((arg) => arg.length > 0), error: null };
}

export function formatCommandArgv(argv: readonly string[] | undefined): string {
  if (!argv || argv.length === 0) return "";
  return argv
    .map((arg) => {
      if (!/[\s"'\\]/.test(arg)) return arg;
      return `"${arg.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    })
    .join(" ");
}

export interface CustomProviderEnvRow {
  rowId: string;
  key: string;
  value: string;
}

export interface CustomProviderModelRow {
  rowId: string;
  id: string;
  label: string;
}

export interface CustomProviderFormSnapshot {
  mode: "create" | "edit";
  providerId?: string;
  existingConfig?: MutableDaemonProviderConfig;
  existingProviderIds: readonly string[];
}

export type CustomProviderIdError = "required" | "invalid_format" | "reserved" | "duplicate";
export type CustomProviderLabelError = "required";
export type CustomProviderCommandError = "required" | "unterminated_quote";
export type CustomProviderEnvRowError = "key_required" | "duplicate_key";
export type CustomProviderModelRowError = "id_required" | "duplicate_id";

export interface CustomProviderFormValidation {
  idError: CustomProviderIdError | null;
  labelError: CustomProviderLabelError | null;
  commandError: CustomProviderCommandError | null;
  envRowErrors: Record<string, CustomProviderEnvRowError>;
  modelRowErrors: Record<string, CustomProviderModelRowError>;
  isValid: boolean;
}

export interface CustomProviderFormState {
  mode: "create" | "edit";
  activePreset: CustomProviderPresetId | null;
  extends: CustomProviderExtends;
  id: string;
  label: string;
  description: string;
  commandText: string;
  envRows: CustomProviderEnvRow[];
  modelRows: CustomProviderModelRow[];
  modelTarget: CustomProviderModelTarget;
  advancedExpanded: boolean;
  showCommandInMain: boolean;
  showAdvancedSection: boolean;
  showModelTargetToggle: boolean;
  validation: CustomProviderFormValidation;
  visibleErrors: {
    idError: CustomProviderIdError | null;
    labelError: CustomProviderLabelError | null;
    commandError: CustomProviderCommandError | null;
    envRowErrors: Record<string, CustomProviderEnvRowError>;
    modelRowErrors: Record<string, CustomProviderModelRowError>;
  };
  hasChanges: boolean;
  canSubmit: boolean;
  isSubmitting: boolean;
  submitError: string | null;
}

export interface CustomProviderFormSubmission {
  providerId: string;
  patch: MutableDaemonConfigPatch;
  hasChanges: boolean;
}

export interface CustomProviderFormModel {
  getState: () => CustomProviderFormState;
  subscribe: (listener: () => void) => () => void;
  close: () => void;
  applyPreset: (presetId: CustomProviderPresetId) => void;
  setExtends: (extendsValue: CustomProviderExtends) => void;
  setId: (value: string) => void;
  touchId: () => void;
  setLabel: (value: string) => void;
  touchLabel: () => void;
  setDescription: (value: string) => void;
  setCommandText: (value: string) => void;
  touchCommand: () => void;
  addEnvRow: () => void;
  removeEnvRow: (rowId: string) => void;
  setEnvKey: (rowId: string, key: string) => void;
  setEnvValue: (rowId: string, value: string) => void;
  addModelRow: () => void;
  removeModelRow: (rowId: string) => void;
  setModelId: (rowId: string, id: string) => void;
  setModelLabel: (rowId: string, label: string) => void;
  setModelTarget: (target: CustomProviderModelTarget) => void;
  toggleAdvanced: () => void;
  markSubmitAttempted: () => void;
  setSubmitting: (submitting: boolean) => void;
  setSubmitError: (error: string | null) => void;
  buildSubmission: () => CustomProviderFormSubmission | null;
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function readExistingString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readExistingCommand(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

function readExistingEnv(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === "string") {
      result[k] = v;
    }
  }
  return result;
}

function validateProviderId(
  mode: "create" | "edit",
  id: string,
  existingProviderIds: ReadonlySet<string>,
): CustomProviderIdError | null {
  if (mode !== "create") return null;
  const trimmedId = id.trim();
  if (trimmedId.length === 0) return "required";
  if (!PROVIDER_ID_PATTERN.test(trimmedId)) return "invalid_format";
  if (RESERVED_PROVIDER_IDS.has(trimmedId)) return "reserved";
  if (existingProviderIds.has(trimmedId)) return "duplicate";
  return null;
}

function validateCommand(
  extendsValue: CustomProviderExtends,
  commandText: string,
): CustomProviderCommandError | null {
  const parsedCommand = parseCommandArgv(commandText);
  if (parsedCommand.error === "unterminated_quote") return "unterminated_quote";
  if (extendsValue === "acp" && parsedCommand.argv.length === 0) return "required";
  return null;
}

function validateEnvRows(
  rows: readonly CustomProviderEnvRow[],
): Record<string, CustomProviderEnvRowError> {
  const errors: Record<string, CustomProviderEnvRowError> = {};
  const seenKeys = new Map<string, string[]>();
  for (const row of rows) {
    const trimmedKey = row.key.trim();
    if (trimmedKey.length === 0) {
      if (row.value.length > 0) errors[row.rowId] = "key_required";
      continue;
    }
    const existing = seenKeys.get(trimmedKey) ?? [];
    existing.push(row.rowId);
    seenKeys.set(trimmedKey, existing);
  }
  for (const rowIds of seenKeys.values()) {
    if (rowIds.length <= 1) continue;
    for (const rowId of rowIds) errors[rowId] = "duplicate_key";
  }
  return errors;
}

function validateModelRows(
  mode: "create" | "edit",
  rows: readonly CustomProviderModelRow[],
): Record<string, CustomProviderModelRowError> {
  if (mode !== "create") return {};
  const errors: Record<string, CustomProviderModelRowError> = {};
  const seenIds = new Map<string, string[]>();
  for (const row of rows) {
    const trimmedModelId = row.id.trim();
    if (trimmedModelId.length === 0) {
      if (row.label.trim().length > 0) errors[row.rowId] = "id_required";
      continue;
    }
    const existing = seenIds.get(trimmedModelId) ?? [];
    existing.push(row.rowId);
    seenIds.set(trimmedModelId, existing);
  }
  for (const rowIds of seenIds.values()) {
    if (rowIds.length <= 1) continue;
    for (const rowId of rowIds) errors[rowId] = "duplicate_id";
  }
  return errors;
}

export function openCustomProviderForm(
  snapshot: CustomProviderFormSnapshot,
): CustomProviderFormModel {
  const mode = snapshot.mode;
  const existingProviderIds = new Set(snapshot.existingProviderIds);
  const existingConfig = mode === "edit" ? snapshot.existingConfig : undefined;

  let nextRowNumber = 1;
  const createRowId = (prefix: "env" | "model") => `${prefix}-${nextRowNumber++}`;

  const initialId = mode === "edit" ? (snapshot.providerId ?? "") : "";
  const initialExtends: CustomProviderExtends =
    mode === "edit" && isCustomProviderExtends(existingConfig?.extends)
      ? existingConfig.extends
      : "claude";
  const initialLabel = mode === "edit" ? readExistingString(existingConfig?.label) : "";
  const initialDescription = mode === "edit" ? readExistingString(existingConfig?.description) : "";
  const initialCommand = mode === "edit" ? readExistingCommand(existingConfig?.command) : [];
  const initialEnv = mode === "edit" ? readExistingEnv(existingConfig?.env) : {};

  let activePreset: CustomProviderPresetId | null = mode === "create" ? "claude-endpoint" : null;
  let extendsValue: CustomProviderExtends = initialExtends;
  let id = initialId;
  let label = initialLabel;
  let description = initialDescription;
  let commandText = formatCommandArgv(initialCommand);
  let envRows: CustomProviderEnvRow[] =
    mode === "edit"
      ? Object.entries(initialEnv).map(([key, value]) => ({
          rowId: createRowId("env"),
          key,
          value,
        }))
      : CUSTOM_PROVIDER_PRESETS[0].envKeys.map((key) => ({
          rowId: createRowId("env"),
          key,
          value: "",
        }));
  let modelRows: CustomProviderModelRow[] = [];
  let modelTarget: CustomProviderModelTarget = "additional";
  let advancedExpanded = mode === "edit" && initialExtends !== "acp" && initialCommand.length > 0;
  let idTouched = false;
  let labelTouched = false;
  let commandTouched = false;
  let attemptedSubmit = false;
  let isSubmitting = false;
  let submitError: string | null = null;
  let closed = false;

  const listeners = new Set<() => void>();

  function validate(): CustomProviderFormValidation {
    const idError = validateProviderId(mode, id, existingProviderIds);
    const labelError: CustomProviderLabelError | null =
      label.trim().length === 0 ? "required" : null;
    const commandError = validateCommand(extendsValue, commandText);
    const envRowErrors = validateEnvRows(envRows);
    const modelRowErrors = validateModelRows(mode, modelRows);

    const isValid =
      idError === null &&
      labelError === null &&
      commandError === null &&
      Object.keys(envRowErrors).length === 0 &&
      Object.keys(modelRowErrors).length === 0;

    return {
      idError,
      labelError,
      commandError,
      envRowErrors,
      modelRowErrors,
      isValid,
    };
  }

  function computeEditPatch(): {
    patch: MutableDaemonProviderConfigPatch;
    hasChanges: boolean;
  } {
    const providerPatch: MutableDaemonProviderConfigPatch = {};
    const trimmedLabel = label.trim();
    if (trimmedLabel !== initialLabel) {
      providerPatch.label = trimmedLabel;
    }

    const trimmedDescription = description.trim();
    if (trimmedDescription !== initialDescription) {
      if (trimmedDescription.length > 0) {
        providerPatch.description = trimmedDescription;
      } else if (initialDescription.length > 0) {
        providerPatch.description = null;
      }
    }

    const { argv: nextCommand } = parseCommandArgv(commandText);
    if (!arraysEqual(nextCommand, initialCommand)) {
      if (nextCommand.length > 0) {
        providerPatch.command = nextCommand;
      } else if (initialCommand.length > 0) {
        providerPatch.command = null;
      }
    }

    const nextEnvMap: Record<string, string> = {};
    for (const row of envRows) {
      const trimmedKey = row.key.trim();
      if (trimmedKey.length === 0) continue;
      nextEnvMap[trimmedKey] = row.value;
    }

    const envPatch: Record<string, string | null> = {};
    for (const [envKey, envValue] of Object.entries(nextEnvMap)) {
      if (!(envKey in initialEnv) || initialEnv[envKey] !== envValue) {
        envPatch[envKey] = envValue;
      }
    }
    for (const oldKey of Object.keys(initialEnv)) {
      if (!(oldKey in nextEnvMap)) {
        envPatch[oldKey] = null;
      }
    }
    if (Object.keys(envPatch).length > 0) {
      providerPatch.env = envPatch;
    }

    return {
      patch: providerPatch,
      hasChanges: Object.keys(providerPatch).length > 0,
    };
  }

  function computeCreatePatch(): MutableDaemonProviderConfigPatch {
    const providerPatch: MutableDaemonProviderConfigPatch = {
      extends: extendsValue,
      label: label.trim(),
    };

    const trimmedDescription = description.trim();
    if (trimmedDescription.length > 0) {
      providerPatch.description = trimmedDescription;
    }

    const { argv } = parseCommandArgv(commandText);
    if (argv.length > 0) {
      providerPatch.command = argv;
    }

    const envMap: Record<string, string> = {};
    for (const row of envRows) {
      const trimmedKey = row.key.trim();
      if (trimmedKey.length === 0 || row.value.length === 0) continue;
      envMap[trimmedKey] = row.value;
    }
    if (Object.keys(envMap).length > 0) {
      providerPatch.env = envMap;
    }

    const configuredModels = modelRows
      .map((row) => ({ id: row.id.trim(), label: row.label.trim() }))
      .filter((row) => row.id.length > 0)
      .map((row) => ({ id: row.id, label: row.label.length > 0 ? row.label : row.id }));
    if (configuredModels.length > 0) {
      if (modelTarget === "replace") {
        providerPatch.models = configuredModels;
      } else {
        providerPatch.additionalModels = configuredModels;
      }
    }

    return providerPatch;
  }

  function computeState(): CustomProviderFormState {
    const validation = validate();
    const showIdError =
      validation.idError !== null &&
      (validation.idError !== "required" || idTouched || attemptedSubmit);
    const showLabelError = validation.labelError !== null && (labelTouched || attemptedSubmit);
    const showCommandError =
      validation.commandError !== null &&
      (validation.commandError !== "required" || commandTouched || attemptedSubmit);

    const hasChanges = mode === "create" ? true : computeEditPatch().hasChanges;
    const showCommandInMain = extendsValue === "acp";
    const showAdvancedSection = mode === "create" || extendsValue !== "acp";
    const hasConfiguredModels = modelRows.some((row) => row.id.trim().length > 0);

    return {
      mode,
      activePreset,
      extends: extendsValue,
      id,
      label,
      description,
      commandText,
      envRows: envRows.map((row) => ({ ...row })),
      modelRows: modelRows.map((row) => ({ ...row })),
      modelTarget,
      advancedExpanded,
      showCommandInMain,
      showAdvancedSection,
      showModelTargetToggle: mode === "create" && hasConfiguredModels,
      validation,
      visibleErrors: {
        idError: showIdError ? validation.idError : null,
        labelError: showLabelError ? validation.labelError : null,
        commandError: showCommandError ? validation.commandError : null,
        envRowErrors: validation.envRowErrors,
        modelRowErrors: validation.modelRowErrors,
      },
      hasChanges,
      canSubmit: validation.isValid && !isSubmitting,
      isSubmitting,
      submitError,
    };
  }

  let state: CustomProviderFormState = computeState();

  function publish(): void {
    if (closed) return;
    state = computeState();
    for (const listener of listeners) {
      listener();
    }
  }

  function applyTemplateEnvKeys(targetEnvKeys: readonly string[]): void {
    const preservedRows = envRows.filter((row) => {
      const trimmedKey = row.key.trim();
      if (row.value.length > 0) return true;
      if (trimmedKey.length === 0) return false;
      return !ALL_PRESET_ENV_KEYS.has(trimmedKey);
    });
    const existingKeys = new Set(preservedRows.map((row) => row.key.trim()));
    const addedRows = targetEnvKeys
      .filter((key) => !existingKeys.has(key))
      .map((key) => ({ rowId: createRowId("env"), key, value: "" }));
    envRows = [...preservedRows, ...addedRows];
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      if (closed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close: () => {
      closed = true;
      listeners.clear();
    },
    applyPreset: (presetId) => {
      if (closed || isSubmitting || mode !== "create") return;
      const preset = CUSTOM_PROVIDER_PRESETS.find((candidate) => candidate.id === presetId);
      if (!preset) return;
      activePreset = preset.id;
      extendsValue = preset.extends;
      applyTemplateEnvKeys(preset.envKeys);
      submitError = null;
      publish();
    },
    setExtends: (nextExtends) => {
      if (closed || isSubmitting || mode !== "create") return;
      extendsValue = nextExtends;
      const matchingPreset = presetForExtends(nextExtends);
      activePreset = matchingPreset?.id ?? null;
      applyTemplateEnvKeys(matchingPreset?.envKeys ?? []);
      submitError = null;
      publish();
    },
    setId: (value) => {
      if (closed || mode !== "create") return;
      id = value;
      submitError = null;
      publish();
    },
    touchId: () => {
      if (closed || mode !== "create" || idTouched) return;
      idTouched = true;
      publish();
    },
    setLabel: (value) => {
      if (closed) return;
      label = value;
      submitError = null;
      publish();
    },
    touchLabel: () => {
      if (closed || labelTouched) return;
      labelTouched = true;
      publish();
    },
    setDescription: (value) => {
      if (closed) return;
      description = value;
      submitError = null;
      publish();
    },
    setCommandText: (value) => {
      if (closed) return;
      commandText = value;
      submitError = null;
      publish();
    },
    touchCommand: () => {
      if (closed || commandTouched) return;
      commandTouched = true;
      publish();
    },
    addEnvRow: () => {
      if (closed || isSubmitting) return;
      envRows = [...envRows, { rowId: createRowId("env"), key: "", value: "" }];
      submitError = null;
      publish();
    },
    removeEnvRow: (rowId) => {
      if (closed || isSubmitting) return;
      envRows = envRows.filter((row) => row.rowId !== rowId);
      submitError = null;
      publish();
    },
    setEnvKey: (rowId, key) => {
      if (closed) return;
      const target = envRows.find((row) => row.rowId === rowId);
      if (!target) return;
      target.key = key;
      submitError = null;
      publish();
    },
    setEnvValue: (rowId, value) => {
      if (closed) return;
      const target = envRows.find((row) => row.rowId === rowId);
      if (!target) return;
      target.value = value;
      submitError = null;
      publish();
    },
    addModelRow: () => {
      if (closed || isSubmitting || mode !== "create") return;
      modelRows = [...modelRows, { rowId: createRowId("model"), id: "", label: "" }];
      advancedExpanded = true;
      submitError = null;
      publish();
    },
    removeModelRow: (rowId) => {
      if (closed || isSubmitting || mode !== "create") return;
      modelRows = modelRows.filter((row) => row.rowId !== rowId);
      submitError = null;
      publish();
    },
    setModelId: (rowId, modelId) => {
      if (closed || mode !== "create") return;
      const target = modelRows.find((row) => row.rowId === rowId);
      if (!target) return;
      target.id = modelId;
      submitError = null;
      publish();
    },
    setModelLabel: (rowId, modelLabel) => {
      if (closed || mode !== "create") return;
      const target = modelRows.find((row) => row.rowId === rowId);
      if (!target) return;
      target.label = modelLabel;
      submitError = null;
      publish();
    },
    setModelTarget: (target) => {
      if (closed || isSubmitting || mode !== "create") return;
      modelTarget = target;
      submitError = null;
      publish();
    },
    toggleAdvanced: () => {
      if (closed) return;
      advancedExpanded = !advancedExpanded;
      publish();
    },
    markSubmitAttempted: () => {
      if (closed) return;
      attemptedSubmit = true;
      if (
        !advancedExpanded &&
        ((extendsValue !== "acp" && state.validation.commandError !== null) ||
          Object.keys(state.validation.modelRowErrors).length > 0)
      ) {
        advancedExpanded = true;
      }
      publish();
    },
    setSubmitting: (submitting) => {
      if (closed) return;
      isSubmitting = submitting;
      publish();
    },
    setSubmitError: (error) => {
      if (closed) return;
      submitError = error;
      publish();
    },
    buildSubmission: () => {
      if (!state.validation.isValid) return null;
      if (mode === "create") {
        const providerId = id.trim();
        return {
          providerId,
          patch: { providers: { [providerId]: computeCreatePatch() } },
          hasChanges: true,
        };
      }
      const { patch: providerPatch, hasChanges } = computeEditPatch();
      return {
        providerId: initialId,
        patch: { providers: { [initialId]: providerPatch } },
        hasChanges,
      };
    },
  };
}
