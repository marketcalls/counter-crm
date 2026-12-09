import { describe, expect, it } from "vitest";

import { fieldLabels, PRESET_ORDER, PRESETS, presetOf, TAG_COLORS, type FieldType } from "./presets";

const FIELD_TYPES: FieldType[] = ["text", "number", "date"];

describe("preset order", () => {
  it("covers exactly the keys of PRESETS, once each", () => {
    expect(new Set(PRESET_ORDER).size).toBe(PRESET_ORDER.length);
    expect([...PRESET_ORDER].sort()).toEqual(Object.keys(PRESETS).sort());
  });

  it("puts Other last, after the named business types", () => {
    expect(PRESET_ORDER[PRESET_ORDER.length - 1]).toBe("other");
  });
});

describe.each(PRESET_ORDER)("preset %s", (key) => {
  const preset = PRESETS[key];

  it("carries its own key", () => {
    expect(preset.key).toBe(key);
  });

  it("has a label and the singular and plural words", () => {
    for (const word of [preset.label, preset.one, preset.many]) {
      expect(word.trim()).not.toBe("");
      expect(word).toBe(word.trim());
      // Capitalised, so one.toLowerCase() reads right mid-sentence.
      expect(word[0]).toBe(word[0].toUpperCase());
    }
    expect(preset.many).not.toBe(preset.one);
  });

  it("has at least two fields", () => {
    expect(preset.fields.length).toBeGreaterThanOrEqual(2);
  });

  it("has unique field keys with labels and known types", () => {
    const keys = preset.fields.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const field of preset.fields) {
      expect(field.key).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(field.label.trim()).not.toBe("");
      expect(FIELD_TYPES).toContain(field.type);
    }
  });

  it("has unique field labels", () => {
    const labels = preset.fields.map((f) => f.label.toLowerCase());
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("suggests at least one tag, with no blanks or repeats", () => {
    expect(preset.tags.length).toBeGreaterThanOrEqual(1);
    for (const tag of preset.tags) {
      expect(tag.trim()).not.toBe("");
      expect(tag).toBe(tag.trim());
    }
    const lower = preset.tags.map((t) => t.toLowerCase());
    expect(new Set(lower).size).toBe(lower.length);
  });

  it("uses one of the ten tag colours for its tile", () => {
    expect(TAG_COLORS).toContain(preset.color);
  });
});

describe("presetOf", () => {
  it("returns the preset for every known key", () => {
    for (const key of PRESET_ORDER) {
      expect(presetOf(key)).toBe(PRESETS[key]);
    }
  });

  it("falls back to other for unknown, empty or missing keys", () => {
    expect(presetOf("bakery")).toBe(PRESETS.other);
    expect(presetOf("")).toBe(PRESETS.other);
    expect(presetOf(null)).toBe(PRESETS.other);
    expect(presetOf(undefined)).toBe(PRESETS.other);
  });

  it("does not treat inherited object properties as presets", () => {
    expect(presetOf("toString")).toBe(PRESETS.other);
    expect(presetOf("constructor")).toBe(PRESETS.other);
    expect(presetOf("__proto__")).toBe(PRESETS.other);
  });
});

describe("fieldLabels", () => {
  it.each(PRESET_ORDER)("returns [key, label] pairs in field order for %s", (key) => {
    const preset = PRESETS[key];
    expect(fieldLabels(preset)).toEqual(preset.fields.map((f) => [f.key, f.label]));
  });

  it("matches the clinic fields exactly", () => {
    expect(fieldLabels(PRESETS.clinic)).toEqual([
      ["age", "Age"],
      ["blood_group", "Blood group"],
      ["allergies", "Allergies"],
      ["doctor", "Doctor"],
    ]);
  });
});
