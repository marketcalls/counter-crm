/**
 * Business presets (prd.md F1). A preset sets the words ("Patient",
 * "Households"), the extra fields and the suggested tags. The database stores
 * only the preset key; everything else lives here.
 */

import type { PresetKey } from "./api";

export type { PresetKey };

export type FieldType = "text" | "number" | "date";

export interface PresetField {
  /** Key inside Contact.fields. */
  key: string;
  label: string;
  type: FieldType;
}

/** The 10 tag colours of design.md 4.5; each has a `.tag-{name}` class in index.css. */
export type TagColor =
  | "gray"
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "turquoise"
  | "sky"
  | "blue"
  | "purple"
  | "pink";

export const TAG_COLORS: TagColor[] = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "turquoise",
  "sky",
  "blue",
  "purple",
  "pink",
];

export interface Preset {
  key: PresetKey;
  /** Business type name shown on the first-run cards and in Settings. */
  label: string;
  /** Singular word, capitalised: "Customer". Use one.toLowerCase() mid-sentence. */
  one: string;
  /** Plural word, capitalised: "Customers". */
  many: string;
  fields: PresetField[];
  /** Suggested tags shown as clickable chips in quick add. */
  tags: string[];
  /** Colour of the business tile in the sidebar. */
  color: TagColor;
}

export const PRESETS: Record<PresetKey, Preset> = {
  boutique: {
    key: "boutique",
    label: "Boutique",
    one: "Customer",
    many: "Customers",
    fields: [
      { key: "size", label: "Size", type: "text" },
      { key: "fit_notes", label: "Fit notes", type: "text" },
      { key: "style", label: "Style preference", type: "text" },
      { key: "birthday", label: "Birthday", type: "date" },
    ],
    tags: ["VIP", "Bridal", "Regular", "Wholesale"],
    color: "pink",
  },
  clinic: {
    key: "clinic",
    label: "Clinic",
    one: "Patient",
    many: "Patients",
    fields: [
      { key: "age", label: "Age", type: "number" },
      { key: "blood_group", label: "Blood group", type: "text" },
      { key: "allergies", label: "Allergies", type: "text" },
      { key: "doctor", label: "Doctor", type: "text" },
    ],
    tags: ["Senior", "Diabetic", "Insurance", "New"],
    color: "turquoise",
  },
  grocery: {
    key: "grocery",
    label: "Grocery store",
    one: "Household",
    many: "Households",
    fields: [
      { key: "address", label: "Address", type: "text" },
      { key: "household_size", label: "Household size", type: "number" },
      { key: "usual_list", label: "Usual list", type: "text" },
      { key: "credit_limit", label: "Credit limit", type: "number" },
    ],
    tags: ["Khata", "Delivery", "Monthly"],
    color: "green",
  },
  interior: {
    key: "interior",
    label: "Interior studio",
    one: "Client",
    many: "Clients",
    fields: [
      { key: "property", label: "Property", type: "text" },
      { key: "area", label: "Area (sq ft)", type: "number" },
      { key: "budget", label: "Budget", type: "text" },
      { key: "style", label: "Style", type: "text" },
    ],
    tags: ["Lead", "Full home", "Kitchen", "Commercial"],
    color: "orange",
  },
  other: {
    key: "other",
    label: "Other",
    one: "Contact",
    many: "Contacts",
    fields: [
      { key: "company", label: "Company", type: "text" },
      { key: "city", label: "City", type: "text" },
    ],
    tags: ["VIP", "Lead", "Regular"],
    color: "blue",
  },
};

/** Order of the type cards on first run and in Settings. */
export const PRESET_ORDER: PresetKey[] = ["boutique", "clinic", "grocery", "interior", "other"];

/** The preset for a key, falling back to "other" for unknown or missing keys. */
export function presetOf(key: string | null | undefined): Preset {
  return key && Object.prototype.hasOwnProperty.call(PRESETS, key) ? PRESETS[key as PresetKey] : PRESETS.other;
}

/** [key, label][] for exportContactsCsv. */
export function fieldLabels(preset: Preset): [string, string][] {
  return preset.fields.map((f) => [f.key, f.label]);
}
