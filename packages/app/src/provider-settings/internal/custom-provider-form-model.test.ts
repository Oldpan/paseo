import { describe, expect, it, vi } from "vitest";
import {
  formatCommandArgv,
  isSensitiveEnvKey,
  openCustomProviderForm,
  parseCommandArgv,
} from "./custom-provider-form-model";

describe("parseCommandArgv & formatCommandArgv", () => {
  it("splits whitespace and respects single and double quotes", () => {
    expect(parseCommandArgv("npx -y @google/gemini-cli --acp")).toEqual({
      argv: ["npx", "-y", "@google/gemini-cli", "--acp"],
      error: null,
    });
    expect(parseCommandArgv(`"/opt/my agent/bin" --label 'My Agent' --flag`)).toEqual({
      argv: ["/opt/my agent/bin", "--label", "My Agent", "--flag"],
      error: null,
    });
    expect(parseCommandArgv(`"escaped \\"quote\\"" plain`)).toEqual({
      argv: ['escaped "quote"', "plain"],
      error: null,
    });
    expect(parseCommandArgv("   ")).toEqual({ argv: [], error: null });
  });

  it("reports unterminated quotes", () => {
    expect(parseCommandArgv('my-agent "--acp')).toEqual({
      argv: [],
      error: "unterminated_quote",
    });
    expect(parseCommandArgv("my-agent '--acp")).toEqual({
      argv: [],
      error: "unterminated_quote",
    });
  });

  it("round-trips argv through formatCommandArgv", () => {
    const argv = ["/Applications/My Agent/cli", "--config", 'a "quoted" path', "--acp"];
    const formatted = formatCommandArgv(argv);
    expect(parseCommandArgv(formatted)).toEqual({ argv, error: null });
    expect(formatCommandArgv(undefined)).toBe("");
    expect(formatCommandArgv([])).toBe("");
  });
});

describe("isSensitiveEnvKey", () => {
  it("flags keys containing KEY, TOKEN, SECRET, or PASSWORD", () => {
    expect(isSensitiveEnvKey("ANTHROPIC_API_KEY")).toBe(true);
    expect(isSensitiveEnvKey("ANTHROPIC_AUTH_TOKEN")).toBe(true);
    expect(isSensitiveEnvKey("OPENAI_API_KEY")).toBe(true);
    expect(isSensitiveEnvKey("CLIENT_SECRET")).toBe(true);
    expect(isSensitiveEnvKey("PASEO_OPENCODE_SERVER_PASSWORD")).toBe(true);
    expect(isSensitiveEnvKey("my_token")).toBe(true);

    expect(isSensitiveEnvKey("ANTHROPIC_BASE_URL")).toBe(false);
    expect(isSensitiveEnvKey("OPENAI_BASE_URL")).toBe(false);
    expect(isSensitiveEnvKey("API_TIMEOUT_MS")).toBe(false);
    expect(isSensitiveEnvKey("")).toBe(false);
  });
});

describe("openCustomProviderForm (create mode)", () => {
  it("starts with the Claude endpoint preset and swaps presets cleanly while preserving typed env values", () => {
    const model = openCustomProviderForm({
      mode: "create",
      existingProviderIds: ["claude", "codex", "existing-custom"],
    });

    expect(model.getState().activePreset).toBe("claude-endpoint");
    expect(model.getState().extends).toBe("claude");
    expect(model.getState().envRows.map((row) => row.key)).toEqual([
      "ANTHROPIC_BASE_URL",
      "ANTHROPIC_API_KEY",
    ]);
    expect(model.getState().showCommandInMain).toBe(false);
    expect(model.getState().canSubmit).toBe(false);
    // Required errors stay hidden until touched or submit is attempted.
    expect(model.getState().visibleErrors.idError).toBeNull();
    expect(model.getState().visibleErrors.labelError).toBeNull();

    // Switching to Codex replaces untouched Anthropic template keys with OpenAI keys.
    model.applyPreset("codex-endpoint");
    expect(model.getState().activePreset).toBe("codex-endpoint");
    expect(model.getState().extends).toBe("codex");
    expect(model.getState().envRows.map((row) => row.key)).toEqual([
      "OPENAI_BASE_URL",
      "OPENAI_API_KEY",
    ]);

    // Typing a value preserves that row when switching to ACP.
    const openaiKeyRow = model.getState().envRows.find((r) => r.key === "OPENAI_API_KEY")!;
    model.setEnvValue(openaiKeyRow.rowId, "sk-custom");
    model.applyPreset("acp-command");
    expect(model.getState().extends).toBe("acp");
    expect(model.getState().showCommandInMain).toBe(true);
    expect(model.getState().envRows.map((r) => [r.key, r.value])).toEqual([
      ["OPENAI_API_KEY", "sk-custom"],
    ]);

    // Selecting another built-in base clears activePreset and keeps typed env values.
    model.setExtends("opencode");
    expect(model.getState().activePreset).toBeNull();
    expect(model.getState().extends).toBe("opencode");
    expect(model.getState().envRows.map((r) => [r.key, r.value])).toEqual([
      ["OPENAI_API_KEY", "sk-custom"],
    ]);
  });

  it("enforces ProviderOverridesSchema validation rules", () => {
    const model = openCustomProviderForm({
      mode: "create",
      existingProviderIds: ["claude", "my-existing"],
    });

    model.setId("Invalid_ID");
    expect(model.getState().visibleErrors.idError).toBe("invalid_format");

    model.setId("codex");
    expect(model.getState().visibleErrors.idError).toBe("reserved");

    model.setId("acp");
    expect(model.getState().visibleErrors.idError).toBe("reserved");

    model.setId("my-existing");
    expect(model.getState().visibleErrors.idError).toBe("duplicate");

    model.setId("my-new-provider");
    expect(model.getState().visibleErrors.idError).toBeNull();

    model.touchLabel();
    expect(model.getState().visibleErrors.labelError).toBe("required");
    model.setLabel("My New Provider");
    expect(model.getState().visibleErrors.labelError).toBeNull();

    // ACP requires a command.
    model.applyPreset("acp-command");
    expect(model.getState().validation.commandError).toBe("required");
    expect(model.getState().canSubmit).toBe(false);
    model.markSubmitAttempted();
    expect(model.getState().visibleErrors.commandError).toBe("required");

    model.setCommandText('my-agent "--acp');
    expect(model.getState().visibleErrors.commandError).toBe("unterminated_quote");

    model.setCommandText("my-agent --acp");
    expect(model.getState().visibleErrors.commandError).toBeNull();
    expect(model.getState().canSubmit).toBe(true);

    // Env validation: value without key & duplicate keys.
    model.addEnvRow();
    const firstRowId = model.getState().envRows[0]!.rowId;
    model.setEnvValue(firstRowId, "some-value");
    expect(model.getState().visibleErrors.envRowErrors[firstRowId]).toBe("key_required");
    expect(model.getState().canSubmit).toBe(false);

    model.setEnvKey(firstRowId, "MY_KEY");
    model.addEnvRow();
    const secondRowId = model.getState().envRows[1]!.rowId;
    model.setEnvKey(secondRowId, "MY_KEY");
    expect(model.getState().visibleErrors.envRowErrors[firstRowId]).toBe("duplicate_key");
    expect(model.getState().visibleErrors.envRowErrors[secondRowId]).toBe("duplicate_key");
    expect(model.getState().canSubmit).toBe(false);

    model.removeEnvRow(secondRowId);
    expect(model.getState().visibleErrors.envRowErrors).toEqual({});
    expect(model.getState().canSubmit).toBe(true);
  });

  it("builds a clean create patch with optional command, non-empty env vars, and initial models", () => {
    const model = openCustomProviderForm({
      mode: "create",
      existingProviderIds: ["claude", "codex"],
    });

    model.applyPreset("codex-endpoint");
    model.setId("  openrouter-codex  ");
    model.setLabel("  OpenRouter Codex ");
    model.setDescription("  Codex via OpenRouter ");

    const [urlRow, keyRow] = model.getState().envRows;
    model.setEnvValue(urlRow!.rowId, "https://openrouter.ai/api/v1");
    model.setEnvValue(keyRow!.rowId, "sk-or-secret");
    // Blank extra row should be ignored.
    model.addEnvRow();
    // Template-like empty value row should be omitted on create.
    model.addEnvRow();
    const unusedKeyRow = model.getState().envRows.at(-1)!;
    model.setEnvKey(unusedKeyRow.rowId, "EMPTY_OPTIONAL");

    model.addModelRow();
    const modelRow1 = model.getState().modelRows[0]!;
    model.setModelId(modelRow1.rowId, "anthropic/claude-opus-4-7");
    model.setModelLabel(modelRow1.rowId, "Claude Opus 4.7");

    model.addModelRow();
    const modelRow2 = model.getState().modelRows[1]!;
    model.setModelId(modelRow2.rowId, "qwen/qwen3-coder");

    expect(model.getState().showModelTargetToggle).toBe(true);
    expect(model.buildSubmission()).toEqual({
      providerId: "openrouter-codex",
      hasChanges: true,
      patch: {
        providers: {
          "openrouter-codex": {
            extends: "codex",
            label: "OpenRouter Codex",
            description: "Codex via OpenRouter",
            env: {
              OPENAI_BASE_URL: "https://openrouter.ai/api/v1",
              OPENAI_API_KEY: "sk-or-secret",
            },
            additionalModels: [
              { id: "anthropic/claude-opus-4-7", label: "Claude Opus 4.7" },
              { id: "qwen/qwen3-coder", label: "qwen/qwen3-coder" },
            ],
          },
        },
      },
    });

    // Switching model target to "replace" writes `models` instead of `additionalModels`.
    model.setModelTarget("replace");
    expect(model.buildSubmission()?.patch.providers?.["openrouter-codex"]).toMatchObject({
      models: [
        { id: "anthropic/claude-opus-4-7", label: "Claude Opus 4.7" },
        { id: "qwen/qwen3-coder", label: "qwen/qwen3-coder" },
      ],
    });
    expect(model.buildSubmission()?.patch.providers?.["openrouter-codex"]).not.toHaveProperty(
      "additionalModels",
    );
  });

  it("rejects duplicate initial model IDs and labels without IDs", () => {
    const model = openCustomProviderForm({
      mode: "create",
      existingProviderIds: [],
    });
    model.setId("my-claude");
    model.setLabel("My Claude");
    model.addModelRow();
    const row1 = model.getState().modelRows[0]!;
    model.setModelLabel(row1.rowId, "Label only");
    expect(model.getState().visibleErrors.modelRowErrors[row1.rowId]).toBe("id_required");
    expect(model.getState().canSubmit).toBe(false);

    model.setModelId(row1.rowId, "glm-5");
    model.addModelRow();
    const row2 = model.getState().modelRows[1]!;
    model.setModelId(row2.rowId, "glm-5");
    expect(model.getState().visibleErrors.modelRowErrors[row1.rowId]).toBe("duplicate_id");
    expect(model.getState().visibleErrors.modelRowErrors[row2.rowId]).toBe("duplicate_id");
    expect(model.getState().canSubmit).toBe(false);

    model.removeModelRow(row2.rowId);
    expect(model.getState().canSubmit).toBe(true);
  });
});

describe("openCustomProviderForm (edit mode)", () => {
  it("seeds from existingConfig, computes minimal diff patches, and emits null for deleted env keys and cleared fields", () => {
    const model = openCustomProviderForm({
      mode: "edit",
      providerId: "my-claude",
      existingProviderIds: ["claude", "my-claude"],
      existingConfig: {
        extends: "claude",
        label: "My Claude",
        description: "Proxy endpoint",
        command: ["/opt/claude", "--verbose"],
        env: {
          ANTHROPIC_BASE_URL: "https://proxy.example.com",
          ANTHROPIC_API_KEY: "sk-ant-untouched",
          TEMP_KEY: "remove-me",
        },
      },
    });

    expect(model.getState().mode).toBe("edit");
    expect(model.getState().extends).toBe("claude");
    expect(model.getState().advancedExpanded).toBe(true);
    expect(model.getState().hasChanges).toBe(false);
    expect(model.buildSubmission()).toEqual({
      providerId: "my-claude",
      patch: { providers: { "my-claude": {} } },
      hasChanges: false,
    });

    // Clear description and command, delete TEMP_KEY, update BASE_URL, add NEW_KEY, leave API_KEY untouched.
    model.setLabel("My Claude v2");
    model.setDescription("   ");
    model.setCommandText("");
    const baseUrlRow = model.getState().envRows.find((r) => r.key === "ANTHROPIC_BASE_URL")!;
    const tempRow = model.getState().envRows.find((r) => r.key === "TEMP_KEY")!;
    model.setEnvValue(baseUrlRow.rowId, "https://proxy-v2.example.com");
    model.removeEnvRow(tempRow.rowId);
    model.addEnvRow();
    const newRow = model.getState().envRows.at(-1)!;
    model.setEnvKey(newRow.rowId, "API_TIMEOUT_MS");
    model.setEnvValue(newRow.rowId, "300000");

    expect(model.buildSubmission()).toEqual({
      providerId: "my-claude",
      hasChanges: true,
      patch: {
        providers: {
          "my-claude": {
            label: "My Claude v2",
            description: null,
            command: null,
            env: {
              ANTHROPIC_BASE_URL: "https://proxy-v2.example.com",
              API_TIMEOUT_MS: "300000",
              TEMP_KEY: null,
            },
          },
        },
      },
    });
  });

  it("handles renaming an env key by deleting the old key and setting the new key", () => {
    const model = openCustomProviderForm({
      mode: "edit",
      providerId: "zai",
      existingProviderIds: ["zai"],
      existingConfig: {
        extends: "claude",
        label: "ZAI",
        env: { ANTHROPIC_API_KEY: "sk-zai" },
      },
    });

    const row = model.getState().envRows[0]!;
    model.setEnvKey(row.rowId, "ANTHROPIC_AUTH_TOKEN");

    expect(model.buildSubmission()).toEqual({
      providerId: "zai",
      hasChanges: true,
      patch: {
        providers: {
          zai: {
            env: {
              ANTHROPIC_API_KEY: null,
              ANTHROPIC_AUTH_TOKEN: "sk-zai",
            },
          },
        },
      },
    });
  });

  it("notifies subscribers and ignores mutations after close", () => {
    const model = openCustomProviderForm({
      mode: "create",
      existingProviderIds: [],
    });
    const listener = vi.fn();
    const unsubscribe = model.subscribe(listener);

    model.setLabel("First");
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    model.setLabel("Second");
    expect(listener).toHaveBeenCalledTimes(1);

    model.close();
    model.setLabel("Ignored");
    expect(model.getState().label).toBe("Second");
  });
});
