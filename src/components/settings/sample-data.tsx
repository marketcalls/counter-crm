import { DatabasePlus } from "lucide-react";
import { useCallback, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { errorMessage, loadSampleData, removeSampleData, type PresetKey, type SampleInfo } from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { countLabel } from "@/lib/format";
import { PRESETS, type Preset } from "@/lib/presets";

/**
 * Sample data (contracts.md 17.6): one loader shared by first run, Settings,
 * the contacts empty state and Today, so all four behave the same. A load or
 * removal toasts its result (or the error) and calls refresh().
 *
 * The working flag is shared too: a load started on one screen (first run
 * hands over to Today while it runs) disables the sample data buttons on every
 * other screen until it has finished.
 */

let working = false;
const listeners = new Set<() => void>();

function setWorking(next: boolean) {
  working = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getWorking = () => working;

/** "15 sample patients", "1 sample patient": the preset's words in lower case. */
export function sampleCount(n: number, preset: Preset): string {
  return countLabel(n, `sample ${preset.one.toLowerCase()}`, `sample ${preset.many.toLowerCase()}`);
}

/**
 * Loads the sample set of `key`. Toasts "Added N sample {many}" or the error,
 * then refreshes. Resolves to the new SampleInfo, or null when it failed or
 * another sample data action was still running.
 */
async function runLoad(key: PresetKey, refresh: () => void): Promise<SampleInfo | null> {
  if (working) return null;
  setWorking(true);
  try {
    const info = await loadSampleData(key);
    toast.success(`Added ${sampleCount(info.contacts, PRESETS[key])}`);
    return info;
  } catch (e) {
    toast.error(errorMessage(e));
    return null;
  } finally {
    setWorking(false);
    // Also after a failure, so every view shows the list as it really is.
    refresh();
  }
}

/**
 * Removes the sample contacts with their timeline entries and follow-ups.
 * Toasts "Removed N sample {many}" or the error, then refreshes. Resolves to
 * the number removed, or null when it failed or another action was running.
 */
async function runRemove(preset: Preset, refresh: () => void): Promise<number | null> {
  if (working) return null;
  setWorking(true);
  try {
    const removed = await removeSampleData();
    toast.success(`Removed ${sampleCount(removed, preset)}`);
    return removed;
  } catch (e) {
    toast.error(errorMessage(e));
    return null;
  } finally {
    setWorking(false);
    refresh();
  }
}

/**
 * The sample data actions. `working` is true while any load or removal runs
 * (on any screen); controls use it to disable themselves.
 */
export function useSampleData(): {
  working: boolean;
  load: (key: PresetKey) => Promise<SampleInfo | null>;
  remove: () => Promise<number | null>;
} {
  const { refresh, preset } = useApp();
  const busy = useSyncExternalStore(subscribe, getWorking, getWorking);
  const load = useCallback((key: PresetKey) => runLoad(key, refresh), [refresh]);
  const remove = useCallback(() => runRemove(preset, refresh), [preset, refresh]);
  return { working: busy, load, remove };
}

/**
 * "Add sample data": the secondary action of an empty list (contacts empty
 * state, Today with no contacts). Loads the set of the current business type.
 */
export function AddSampleDataButton({ className }: { className?: string }) {
  const { preset } = useApp();
  const { working: busy, load } = useSampleData();
  return (
    <Button variant="outline" size="sm" className={className} disabled={busy} onClick={() => void load(preset.key)}>
      <DatabasePlus strokeWidth={2} aria-hidden />
      Add sample data
    </Button>
  );
}
