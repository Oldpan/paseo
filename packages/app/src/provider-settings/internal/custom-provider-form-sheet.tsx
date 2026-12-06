import type { MutableDaemonProviderConfig } from "@getpaseo/protocol/messages";
import type { TFunction } from "i18next";
import { ChevronDown, ChevronRight, Trash2 } from "lucide-react-native";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  AdaptiveModalSheet,
  SheetHeaderSubtitle,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { SettingsAddRow, SettingsCard } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { createControlGeometry, mapLayout } from "@/components/ui/control-geometry";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { iconButtonChromeHang } from "@/components/ui/icon-button-chrome";
import { ToolbarButton, paneContentToolbarIconSize } from "@/components/ui/pane-content-toolbar";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import { toErrorMessage } from "@/utils/error-messages";
import {
  CUSTOM_PROVIDER_EXTENDS_VALUES,
  isSensitiveEnvKey,
  openCustomProviderForm,
  type CustomProviderCommandError,
  type CustomProviderEnvRow,
  type CustomProviderEnvRowError,
  type CustomProviderExtends,
  type CustomProviderFormModel,
  type CustomProviderFormState,
  type CustomProviderIdError,
  type CustomProviderLabelError,
  type CustomProviderModelRow,
  type CustomProviderModelRowError,
  type CustomProviderModelTarget,
  type CustomProviderPresetId,
} from "./custom-provider-form-model";
import { useProviderConfigActions } from "./provider-config";
import type { ProviderSheetFrame } from "./sheet-frame";

const ThemedTrash = withUnistyles(Trash2);
const destructiveColorMapping = (theme: Theme) => ({ color: theme.colors.destructive });
const DEFAULT_SNAP_POINTS = ["80%", "95%"];
const SMALL_TOOLBAR_BUTTON_HANG = iconButtonChromeHang("small");

export function formatCustomProviderExtendsLabel(extendsValue: string, t: TFunction): string {
  switch (extendsValue) {
    case "claude":
      return t("settings.providers.custom.baseLabels.claude");
    case "codex":
      return t("settings.providers.custom.baseLabels.codex");
    case "opencode":
      return t("settings.providers.custom.baseLabels.opencode");
    case "pi":
      return t("settings.providers.custom.baseLabels.pi");
    case "omp":
      return t("settings.providers.custom.baseLabels.omp");
    case "copilot":
      return t("settings.providers.custom.baseLabels.copilot");
    case "acp":
      return t("settings.providers.custom.baseLabels.acp");
    default:
      return extendsValue;
  }
}

export interface CustomProviderFormSheetProps {
  serverId: string;
  mode: "create" | "edit";
  providerId?: string;
  existingConfig?: MutableDaemonProviderConfig;
  existingProviderIds: readonly string[];
  visible: boolean;
  onClose: () => void;
  /** Called after `patchConfig` and `refresh` succeed. */
  onSaved: (providerId: string) => void;
  frame?: ProviderSheetFrame;
}

/**
 * Create or edit a config-owned custom provider (`extends` built-in or `"acp"`).
 * Mounts fresh on every open so edit and create state never cross-contaminate.
 */
export function CustomProviderFormSheet(props: CustomProviderFormSheetProps) {
  if (!props.visible) {
    return null;
  }
  const mountKey =
    props.mode === "edit"
      ? `edit:${props.serverId}:${props.providerId ?? ""}`
      : `create:${props.serverId}`;
  return <OpenCustomProviderFormSheet key={mountKey} {...props} />;
}

function resolveIdError(error: CustomProviderIdError | null, t: TFunction): string | null {
  if (!error) return null;
  switch (error) {
    case "required":
      return t("settings.providers.custom.errors.idRequired");
    case "invalid_format":
      return t("settings.providers.custom.errors.idInvalidFormat");
    case "reserved":
      return t("settings.providers.custom.errors.idReserved");
    case "duplicate":
      return t("settings.providers.custom.errors.idDuplicate");
  }
}

function resolveLabelError(error: CustomProviderLabelError | null, t: TFunction): string | null {
  if (!error) return null;
  return t("settings.providers.custom.errors.labelRequired");
}

function resolveCommandError(
  error: CustomProviderCommandError | null,
  t: TFunction,
): string | null {
  if (!error) return null;
  switch (error) {
    case "required":
      return t("settings.providers.custom.errors.commandRequired");
    case "unterminated_quote":
      return t("settings.providers.custom.errors.commandUnterminatedQuote");
  }
}

function resolveEnvRowError(
  error: CustomProviderEnvRowError | undefined,
  t: TFunction,
): string | null {
  if (!error) return null;
  switch (error) {
    case "key_required":
      return t("settings.providers.custom.errors.envKeyRequired");
    case "duplicate_key":
      return t("settings.providers.custom.errors.envDuplicateKey");
  }
}

function resolveModelRowError(
  error: CustomProviderModelRowError | undefined,
  t: TFunction,
): string | null {
  if (!error) return null;
  switch (error) {
    case "id_required":
      return t("settings.providers.custom.errors.modelIdRequired");
    case "duplicate_id":
      return t("settings.providers.custom.errors.modelDuplicateId");
  }
}

/**
 * Standalone body fields of the custom provider form, shared by the modal sheet
 * and the UI showcase so both render identical live controls.
 */
export function CustomProviderFormFields({
  mode,
  state,
  model,
}: {
  mode: "create" | "edit";
  state: CustomProviderFormState;
  model: CustomProviderFormModel;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();

  const presetOptions = useMemo<SegmentedControlOption<CustomProviderPresetId>[]>(
    () => [
      {
        value: "claude-endpoint",
        label: t("settings.providers.custom.presets.claude"),
        testID: "custom-provider-preset-claude",
      },
      {
        value: "codex-endpoint",
        label: t("settings.providers.custom.presets.codex"),
        testID: "custom-provider-preset-codex",
      },
      {
        value: "acp-command",
        label: t("settings.providers.custom.presets.acp"),
        testID: "custom-provider-preset-acp",
      },
    ],
    [t],
  );

  const extendsOptions = useMemo<SelectFieldOption<CustomProviderExtends>[]>(
    () =>
      CUSTOM_PROVIDER_EXTENDS_VALUES.map((value) => ({
        id: value,
        value,
        label: formatCustomProviderExtendsLabel(value, t),
        testID: `custom-provider-extends-option-${value}`,
      })),
    [t],
  );

  const selectedExtendsDisplay = useMemo(
    () => ({ label: formatCustomProviderExtendsLabel(state.extends, t) }),
    [state.extends, t],
  );

  const modelTargetOptions = useMemo<SegmentedControlOption<CustomProviderModelTarget>[]>(
    () => [
      {
        value: "additional",
        label: t("settings.providers.custom.modelsTargetAdditional"),
        testID: "custom-provider-models-target-additional",
      },
      {
        value: "replace",
        label: t("settings.providers.custom.modelsTargetReplace"),
        testID: "custom-provider-models-target-replace",
      },
    ],
    [t],
  );

  const handleSelectPreset = useCallback(
    (presetId: CustomProviderPresetId) => {
      model.applyPreset(presetId);
    },
    [model],
  );

  const handleSelectExtends = useCallback(
    (nextExtends: CustomProviderExtends) => {
      model.setExtends(nextExtends);
    },
    [model],
  );

  const idErrorText = resolveIdError(state.visibleErrors.idError, t);
  const labelErrorText = resolveLabelError(state.visibleErrors.labelError, t);
  const commandErrorText = resolveCommandError(state.visibleErrors.commandError, t);

  return (
    <>
      {mode === "create" ? (
        <CreateIdentityFields
          state={state}
          model={model}
          presetOptions={presetOptions}
          extendsOptions={extendsOptions}
          selectedExtendsDisplay={selectedExtendsDisplay}
          idErrorText={idErrorText}
          onSelectPreset={handleSelectPreset}
          onSelectExtends={handleSelectExtends}
        />
      ) : null}

      <Field
        label={t("settings.providers.custom.labelLabel")}
        error={labelErrorText}
        testID="custom-provider-label-field"
      >
        <FormTextInput
          initialValue={state.label}
          onChangeText={model.setLabel}
          onBlur={model.touchLabel}
          placeholder={t("settings.providers.custom.labelPlaceholder")}
          autoCorrect={false}
          editable={!state.isSubmitting}
          invalid={labelErrorText !== null}
          accessibilityLabel={t("settings.providers.custom.labelLabel")}
          testID="custom-provider-label-input"
        />
      </Field>

      <Field
        label={t("settings.providers.custom.descriptionLabel")}
        testID="custom-provider-description-field"
      >
        <FormTextInput
          initialValue={state.description}
          onChangeText={model.setDescription}
          placeholder={t("settings.providers.custom.descriptionPlaceholder")}
          editable={!state.isSubmitting}
          accessibilityLabel={t("settings.providers.custom.descriptionLabel")}
          testID="custom-provider-description-input"
        />
      </Field>

      {state.showCommandInMain ? (
        <Field
          label={t("settings.providers.custom.commandLabel")}
          error={commandErrorText}
          testID="custom-provider-command-field"
        >
          <FormTextInput
            initialValue={state.commandText}
            onChangeText={model.setCommandText}
            onBlur={model.touchCommand}
            placeholder={t("settings.providers.custom.acpCommandPlaceholder")}
            monospace
            autoCapitalize="none"
            autoCorrect={false}
            editable={!state.isSubmitting}
            invalid={commandErrorText !== null}
            accessibilityLabel={t("settings.providers.custom.commandLabel")}
            testID="custom-provider-command-input"
          />
        </Field>
      ) : null}

      <Field
        label={t("settings.providers.custom.environmentLabel")}
        testID="custom-provider-env-section"
      >
        <SettingsCard>
          {state.envRows.map((row, index) => (
            <EnvRowItem
              key={row.rowId}
              row={row}
              index={index}
              compact={compact}
              disabled={state.isSubmitting}
              error={resolveEnvRowError(state.visibleErrors.envRowErrors[row.rowId], t)}
              onChangeKey={model.setEnvKey}
              onChangeValue={model.setEnvValue}
              onRemove={model.removeEnvRow}
            />
          ))}
          <SettingsAddRow
            label={t("settings.providers.custom.addEnvVar")}
            onPress={model.addEnvRow}
            testID="custom-provider-add-env"
          />
        </SettingsCard>
      </Field>

      {state.showAdvancedSection ? (
        <AdvancedFormSection
          state={state}
          model={model}
          compact={compact}
          commandErrorText={commandErrorText}
          modelTargetOptions={modelTargetOptions}
        />
      ) : null}

      {state.submitError ? (
        <Alert
          variant="error"
          size="sm"
          description={state.submitError}
          testID="custom-provider-submit-error"
        />
      ) : null}
    </>
  );
}

function OpenCustomProviderFormSheet({
  serverId,
  mode,
  providerId,
  existingConfig,
  existingProviderIds,
  visible,
  onClose,
  onSaved,
  frame,
}: CustomProviderFormSheetProps) {
  const { t } = useTranslation();
  const { saveCustomProvider } = useProviderConfigActions(serverId);
  const [model] = useState(() =>
    openCustomProviderForm({
      mode,
      providerId,
      existingConfig,
      existingProviderIds,
    }),
  );
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);

  const handleClose = useCallback(() => {
    if (state.isSubmitting) return;
    onClose();
  }, [onClose, state.isSubmitting]);

  const handleSubmit = useCallback(async () => {
    model.markSubmitAttempted();
    const submission = model.buildSubmission();
    if (!submission) return;
    if (!submission.hasChanges) {
      onClose();
      return;
    }
    model.setSubmitError(null);
    model.setSubmitting(true);
    try {
      await saveCustomProvider(submission.providerId, submission.patch);
      onSaved(submission.providerId);
    } catch (error) {
      model.setSubmitError(toErrorMessage(error));
    } finally {
      model.setSubmitting(false);
    }
  }, [model, onClose, onSaved, saveCustomProvider]);

  const handleSubmitPress = useCallback(() => {
    void handleSubmit();
  }, [handleSubmit]);

  const editSubtitle = useMemo(() => {
    if (mode !== "edit") return undefined;
    const baseLabel = formatCustomProviderExtendsLabel(state.extends, t);
    return (
      <SheetHeaderSubtitle
        text={t("settings.providers.custom.editSubtitle", {
          id: state.id,
          base: baseLabel,
        })}
      />
    );
  }, [mode, state.extends, state.id, t]);

  const header = useMemo<SheetHeader>(
    () => ({
      title:
        mode === "edit"
          ? t("settings.providers.custom.editTitle")
          : t("settings.providers.custom.createTitle"),
      subtitle: editSubtitle,
      back: frame?.returns
        ? {
            onPress: handleClose,
            accessibilityLabel: t("common.actions.back"),
          }
        : undefined,
    }),
    [editSubtitle, frame?.returns, handleClose, mode, t],
  );

  const submitLabel = useMemo(() => {
    if (state.isSubmitting) {
      return t("settings.providers.custom.saving");
    }
    return mode === "edit"
      ? t("settings.providers.custom.saveChanges")
      : t("settings.providers.custom.createSubmit");
  }, [mode, state.isSubmitting, t]);

  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Button
          style={styles.footerButton}
          variant="secondary"
          onPress={handleClose}
          disabled={state.isSubmitting}
          testID="custom-provider-cancel"
        >
          {t("common.actions.cancel")}
        </Button>
        <Button
          style={styles.footerButton}
          variant="default"
          onPress={handleSubmitPress}
          disabled={!state.canSubmit}
          loading={state.isSubmitting}
          testID="custom-provider-submit"
        >
          {submitLabel}
        </Button>
      </View>
    ),
    [handleClose, handleSubmitPress, state.canSubmit, state.isSubmitting, submitLabel, t],
  );

  return (
    <AdaptiveModalSheet
      header={header}
      visible={visible}
      onClose={handleClose}
      showCloseButton={!frame?.returns}
      footer={footer}
      desktopMaxWidth={frame?.desktopMaxWidth ?? 540}
      desktopHeight={frame?.desktopHeight}
      snapPoints={frame?.snapPoints ?? DEFAULT_SNAP_POINTS}
      testID="custom-provider-form-sheet"
    >
      <CustomProviderFormFields mode={mode} state={state} model={model} />
    </AdaptiveModalSheet>
  );
}

function CreateIdentityFields({
  state,
  model,
  presetOptions,
  extendsOptions,
  selectedExtendsDisplay,
  idErrorText,
  onSelectPreset,
  onSelectExtends,
}: {
  state: CustomProviderFormState;
  model: CustomProviderFormModel;
  presetOptions: SegmentedControlOption<CustomProviderPresetId>[];
  extendsOptions: SelectFieldOption<CustomProviderExtends>[];
  selectedExtendsDisplay: { label: string };
  idErrorText: string | null;
  onSelectPreset: (presetId: CustomProviderPresetId) => void;
  onSelectExtends: (nextExtends: CustomProviderExtends) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t("settings.providers.custom.templateLabel")}>
        <SegmentedControl
          fill
          options={presetOptions}
          value={state.activePreset}
          onValueChange={onSelectPreset}
          testID="custom-provider-preset"
        />
      </Field>
      <SelectField
        label={t("settings.providers.custom.extendsLabel")}
        value={state.extends}
        selectedDisplay={selectedExtendsDisplay}
        options={extendsOptions}
        onChange={onSelectExtends}
        placeholder={t("settings.providers.custom.extendsPlaceholder")}
        emptyText={t("providerCatalog.noProviders")}
        disabled={state.isSubmitting}
        searchable={false}
        title={t("settings.providers.custom.extendsLabel")}
        triggerTestID="custom-provider-extends-trigger"
      />
      <Field
        label={t("settings.providers.custom.idLabel")}
        error={idErrorText}
        testID="custom-provider-id-field"
      >
        <FormTextInput
          initialValue={state.id}
          onChangeText={model.setId}
          onBlur={model.touchId}
          placeholder={t("settings.providers.custom.idPlaceholder")}
          monospace
          autoCapitalize="none"
          autoCorrect={false}
          editable={!state.isSubmitting}
          invalid={idErrorText !== null}
          accessibilityLabel={t("settings.providers.custom.idLabel")}
          testID="custom-provider-id-input"
        />
      </Field>
    </>
  );
}

function AdvancedFormSection({
  state,
  model,
  compact,
  commandErrorText,
  modelTargetOptions,
}: {
  state: CustomProviderFormState;
  model: CustomProviderFormModel;
  compact: boolean;
  commandErrorText: string | null;
  modelTargetOptions: SegmentedControlOption<CustomProviderModelTarget>[];
}) {
  const { t } = useTranslation();
  const configuredModelCount = useMemo(
    () => state.modelRows.filter((row) => row.id.trim().length > 0).length,
    [state.modelRows],
  );
  const advancedSummary = useMemo(() => {
    const parts: string[] = [];
    if (!state.showCommandInMain && state.commandText.trim().length > 0) {
      parts.push(t("settings.providers.custom.commandConfigured"));
    }
    if (state.mode === "create" && configuredModelCount > 0) {
      parts.push(
        configuredModelCount === 1
          ? t("settings.providers.models.one")
          : t("settings.providers.models.many", { count: configuredModelCount }),
      );
    }
    return parts.join(" · ");
  }, [configuredModelCount, state.commandText, state.mode, state.showCommandInMain, t]);

  return (
    <View style={styles.advancedSection} testID="custom-provider-advanced-section">
      <View style={styles.advancedHeader}>
        <Button
          variant="ghost"
          leftIcon={state.advancedExpanded ? ChevronDown : ChevronRight}
          onPress={model.toggleAdvanced}
          style={styles.advancedToggle}
          testID="custom-provider-advanced-toggle"
        >
          {t("settings.providers.custom.advancedTitle")}
        </Button>
        {!state.advancedExpanded && advancedSummary ? (
          <Text style={styles.advancedSummary} numberOfLines={1}>
            {advancedSummary}
          </Text>
        ) : null}
      </View>

      {state.advancedExpanded ? (
        <View style={styles.advancedBody}>
          {!state.showCommandInMain ? (
            <Field
              label={t("settings.providers.custom.customCommandLabel")}
              error={commandErrorText}
              testID="custom-provider-command-field"
            >
              <FormTextInput
                initialValue={state.commandText}
                onChangeText={model.setCommandText}
                onBlur={model.touchCommand}
                placeholder={t("settings.providers.custom.customCommandPlaceholder")}
                monospace
                autoCapitalize="none"
                autoCorrect={false}
                editable={!state.isSubmitting}
                invalid={commandErrorText !== null}
                accessibilityLabel={t("settings.providers.custom.customCommandLabel")}
                testID="custom-provider-command-input"
              />
            </Field>
          ) : null}

          {state.mode === "create" ? (
            <Field
              label={t("settings.providers.custom.initialModelsLabel")}
              testID="custom-provider-models-section"
            >
              {state.showModelTargetToggle ? (
                <SegmentedControl
                  fill
                  options={modelTargetOptions}
                  value={state.modelTarget}
                  onValueChange={model.setModelTarget}
                  testID="custom-provider-models-target"
                />
              ) : null}
              <SettingsCard>
                {state.modelRows.map((row, index) => (
                  <InitialModelRowItem
                    key={row.rowId}
                    row={row}
                    index={index}
                    compact={compact}
                    disabled={state.isSubmitting}
                    error={resolveModelRowError(state.visibleErrors.modelRowErrors[row.rowId], t)}
                    onChangeId={model.setModelId}
                    onChangeLabel={model.setModelLabel}
                    onRemove={model.removeModelRow}
                  />
                ))}
                <SettingsAddRow
                  label={t("settings.providers.custom.addInitialModel")}
                  onPress={model.addModelRow}
                  testID="custom-provider-add-model"
                />
              </SettingsCard>
            </Field>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function EnvRowItem({
  row,
  index,
  compact,
  disabled,
  error,
  onChangeKey,
  onChangeValue,
  onRemove,
}: {
  row: CustomProviderEnvRow;
  index: number;
  compact: boolean;
  disabled: boolean;
  error: string | null;
  onChangeKey: (rowId: string, key: string) => void;
  onChangeValue: (rowId: string, value: string) => void;
  onRemove: (rowId: string) => void;
}) {
  const { t } = useTranslation();
  const sensitive = isSensitiveEnvKey(row.key);
  const handleKeyChange = useCallback(
    (value: string) => onChangeKey(row.rowId, value),
    [onChangeKey, row.rowId],
  );
  const handleValueChange = useCallback(
    (value: string) => onChangeValue(row.rowId, value),
    [onChangeValue, row.rowId],
  );
  const handleRemove = useCallback(() => onRemove(row.rowId), [onRemove, row.rowId]);

  const removeButton = (
    <ToolbarButton
      label={t("settings.providers.custom.removeEnvVar")}
      onPress={handleRemove}
      disabled={disabled}
      compact={compact}
      style={styles.trailingRemoveAction}
      testID={`custom-provider-env-remove-${index}`}
    >
      <ThemedTrash size={paneContentToolbarIconSize(compact)} uniProps={destructiveColorMapping} />
    </ToolbarButton>
  );

  const keyInput = (
    <FormTextInput
      initialValue={row.key}
      onChangeText={handleKeyChange}
      placeholder={t("settings.providers.custom.envKeyPlaceholder")}
      monospace
      autoCapitalize="none"
      autoCorrect={false}
      editable={!disabled}
      invalid={error !== null}
      frameStyle={settingsStyles.cardInputFrame}
      accessibilityLabel={t("settings.providers.custom.envKeyLabel")}
      testID={`custom-provider-env-key-${index}`}
    />
  );

  const valueInput = (
    <FormTextInput
      initialValue={row.value}
      onChangeText={handleValueChange}
      placeholder={
        sensitive
          ? t("settings.providers.custom.envSecretPlaceholder")
          : t("settings.providers.custom.envValuePlaceholder")
      }
      monospace
      revealable={sensitive}
      revealAccessibilityLabel={t("settings.providers.custom.revealSecret")}
      hideAccessibilityLabel={t("settings.providers.custom.hideSecret")}
      autoCapitalize="none"
      autoCorrect={false}
      editable={!disabled}
      frameStyle={settingsStyles.cardInputFrame}
      accessibilityLabel={t("settings.providers.custom.envValueLabel")}
      testID={`custom-provider-env-value-${index}`}
    />
  );

  return (
    <View style={[settingsStyles.row, styles.cardRow]}>
      {compact ? (
        <View style={styles.compactRowStack}>
          <View style={styles.compactRowTop}>
            <View style={styles.flexInputSlot}>{keyInput}</View>
            {removeButton}
          </View>
          {valueInput}
        </View>
      ) : (
        <View style={styles.desktopPairRow}>
          <View style={styles.envKeySlot}>{keyInput}</View>
          <View style={styles.envValueSlot}>{valueInput}</View>
          {removeButton}
        </View>
      )}
      {error ? (
        <Text style={styles.rowErrorText} testID={`custom-provider-env-error-${index}`}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function InitialModelRowItem({
  row,
  index,
  compact,
  disabled,
  error,
  onChangeId,
  onChangeLabel,
  onRemove,
}: {
  row: CustomProviderModelRow;
  index: number;
  compact: boolean;
  disabled: boolean;
  error: string | null;
  onChangeId: (rowId: string, id: string) => void;
  onChangeLabel: (rowId: string, label: string) => void;
  onRemove: (rowId: string) => void;
}) {
  const { t } = useTranslation();
  const handleIdChange = useCallback(
    (value: string) => onChangeId(row.rowId, value),
    [onChangeId, row.rowId],
  );
  const handleLabelChange = useCallback(
    (value: string) => onChangeLabel(row.rowId, value),
    [onChangeLabel, row.rowId],
  );
  const handleRemove = useCallback(() => onRemove(row.rowId), [onRemove, row.rowId]);

  const removeButton = (
    <ToolbarButton
      label={t("settings.providers.custom.removeInitialModel")}
      onPress={handleRemove}
      disabled={disabled}
      compact={compact}
      style={styles.trailingRemoveAction}
      testID={`custom-provider-model-remove-${index}`}
    >
      <ThemedTrash size={paneContentToolbarIconSize(compact)} uniProps={destructiveColorMapping} />
    </ToolbarButton>
  );

  const idInput = (
    <FormTextInput
      initialValue={row.id}
      onChangeText={handleIdChange}
      placeholder={t("settings.providers.custom.modelIdPlaceholder")}
      monospace
      autoCapitalize="none"
      autoCorrect={false}
      editable={!disabled}
      invalid={error !== null}
      frameStyle={settingsStyles.cardInputFrame}
      accessibilityLabel={t("settings.providers.models.modelId")}
      testID={`custom-provider-model-id-${index}`}
    />
  );

  const labelInput = (
    <FormTextInput
      initialValue={row.label}
      onChangeText={handleLabelChange}
      placeholder={t("settings.providers.custom.modelLabelPlaceholder")}
      autoCorrect={false}
      editable={!disabled}
      frameStyle={settingsStyles.cardInputFrame}
      accessibilityLabel={t("settings.providers.custom.modelLabelField")}
      testID={`custom-provider-model-label-${index}`}
    />
  );

  return (
    <View style={[settingsStyles.row, styles.cardRow]}>
      {compact ? (
        <View style={styles.compactRowStack}>
          <View style={styles.compactRowTop}>
            <View style={styles.flexInputSlot}>{idInput}</View>
            {removeButton}
          </View>
          {labelInput}
        </View>
      ) : (
        <View style={styles.desktopPairRow}>
          <View style={styles.modelIdSlot}>{idInput}</View>
          <View style={styles.modelLabelSlot}>{labelInput}</View>
          {removeButton}
        </View>
      )}
      {error ? (
        <Text style={styles.rowErrorText} testID={`custom-provider-model-error-${index}`}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => {
  const geometry = createControlGeometry(theme);
  // Pull the ghost toggle left by its button padding + transparent border so its chevron ink
  // lands directly on the Field-label leading rail.
  const ghostToggleLeadingHang = mapLayout(
    geometry.buttonMd.paddingHorizontal,
    (padding) => -(padding + theme.borderWidth[1]),
  );

  return {
    // Inherits the settings row's horizontal and vertical inset so card-embedded inputs share the
    // exact leading rail with SettingsAddRow below.
    cardRow: {
      flexDirection: "column",
      alignItems: "stretch",
      justifyContent: "flex-start",
      gap: theme.spacing[2],
    },
    // Hang the icon button's hitbox into the row's trailing inset so its glyph sits on the trailing rail.
    trailingRemoveAction: {
      marginRight: SMALL_TOOLBAR_BUTTON_HANG,
    },
    desktopPairRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[2],
    },
    compactRowStack: {
      gap: theme.spacing[2],
    },
    compactRowTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[2],
    },
    flexInputSlot: {
      flex: 1,
      minWidth: 0,
    },
    envKeySlot: {
      flex: 2,
      minWidth: 0,
    },
    envValueSlot: {
      flex: 3,
      minWidth: 0,
    },
    modelIdSlot: {
      flex: 3,
      minWidth: 0,
    },
    modelLabelSlot: {
      flex: 2,
      minWidth: 0,
    },
    rowErrorText: {
      color: theme.colors.palette.red[300],
      fontSize: theme.fontSize.sm,
      lineHeight: Math.round(theme.fontSize.sm * 1.4),
    },
    advancedSection: {
      gap: theme.spacing[3],
    },
    advancedHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-start",
      gap: theme.spacing[2],
    },
    advancedToggle: {
      marginLeft: ghostToggleLeadingHang,
    },
    advancedSummary: {
      flexShrink: 1,
      color: theme.colors.foregroundMuted,
      fontSize: theme.fontSize.sm,
    },
    advancedBody: {
      gap: theme.spacing[4],
    },
    footer: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[2],
    },
    footerButton: {
      flex: 1,
    },
  };
});
