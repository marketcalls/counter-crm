/**
 * Sample data sets, one per preset (docs/contracts.md section 17).
 *
 * The JSON files in this folder are the single source: the browser mock imports
 * them here, and the Rust backend embeds the same files with include_str!. Every
 * date is relative to the moment the set is loaded, so the Today screen always
 * has something in each bucket. samples.test.ts checks every set against the
 * rules in section 17.
 */

import type { InteractionKind, PresetKey } from "../api";
import boutique from "./boutique.json";
import clinic from "./clinic.json";
import grocery from "./grocery.json";
import interior from "./interior.json";
import other from "./other.json";

/** A timeline entry, `daysAgo` days before the load date at local time `time` (HH:MM). */
export type SampleInteraction = {
  kind: InteractionKind;
  note: string;
  daysAgo: number;
  time: string;
};

/**
 * A follow-up due `dueInDays` from the load date (negative is overdue), created
 * `createdDaysAgo` days before it. `doneDaysAgo` is present only for done ones.
 */
export type SampleTask = {
  title: string;
  dueInDays: number;
  createdDaysAgo: number;
  doneDaysAgo?: number;
};

export type SampleContact = {
  name: string;
  /** Raw, as an owner would type it; normalised on load like create_contact. "" for none. */
  phone: string;
  tags: string[];
  pinnedNote: string;
  /** Keyed by the preset's field keys. Date fields are absolute YYYY-MM-DD. */
  fields: Record<string, string>;
  createdDaysAgo: number;
  /** Local HH:MM for created_at. Defaults to "10:00". */
  createdTime?: string;
  interactions: SampleInteraction[];
  tasks: SampleTask[];
};

export type SampleDataset = {
  preset: PresetKey;
  /** Used by the browser preview's demo seed; loading a set never renames the business. */
  businessName: string;
  contacts: SampleContact[];
};

export const SAMPLES: Record<PresetKey, SampleDataset> = {
  boutique: boutique as unknown as SampleDataset,
  clinic: clinic as unknown as SampleDataset,
  grocery: grocery as unknown as SampleDataset,
  interior: interior as unknown as SampleDataset,
  other: other as unknown as SampleDataset,
};
