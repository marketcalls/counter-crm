import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toAppError, type PresetKey } from "@/lib/api";
import { useApp } from "@/lib/app-state";

import { PresetPicker } from "./preset-picker";

export const BUSINESS_NAME_MAX = 60;

/**
 * First-run card (prd.md F1, design.md section 6): a centred 400px card on the
 * shell background with the business name and a grid of business type cards.
 * Continue saves the settings (theme follows the system) and opens Today.
 */
export function FirstRun() {
  const { saveSettings, setView } = useApp();
  const [name, setName] = useState("");
  const [preset, setPreset] = useState<PresetKey | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [typeError, setTypeError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const id = useId();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const businessName = name.trim();
    const nameProblem = businessName ? null : "Business name is required";
    const typeProblem = preset ? null : "Choose a business type";
    setNameError(nameProblem);
    setTypeError(typeProblem);
    if (nameProblem || typeProblem || !preset) return;

    setSaving(true);
    try {
      await saveSettings({ businessName, preset, theme: "system" });
      setView("today");
    } catch (err) {
      const error = toAppError(err);
      if (error.code === "VALIDATION") setNameError(error.message);
      else toast.error(error.message);
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full items-center justify-center overflow-auto bg-shell p-6">
      <form
        noValidate
        onSubmit={submit}
        aria-labelledby={`${id}-title`}
        className="w-[400px] max-w-full rounded-md border border-border bg-background p-6 shadow-(--shadow-light)"
      >
        <div className="mb-5">
          <h1 id={`${id}-title`} className="text-lg leading-tight font-semibold">
            Set up Counter
          </h1>
          <p className="mt-1 text-text-tertiary">
            Name your business and pick its type. You can change both later in Settings.
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-name`} className="text-sm text-text-tertiary">
            Business name
          </label>
          <Input
            id={`${id}-name`}
            value={name}
            autoFocus
            autoComplete="organization"
            maxLength={BUSINESS_NAME_MAX}
            placeholder="For example, Rao Boutique"
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? `${id}-name-error` : undefined}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(null);
            }}
          />
          {nameError && (
            <p id={`${id}-name-error`} className="text-sm text-danger">
              {nameError}
            </p>
          )}
        </div>

        <div className="mt-5 flex flex-col gap-1.5">
          <span id={`${id}-type`} className="text-sm text-text-tertiary">
            Business type
          </span>
          <PresetPicker
            value={preset}
            invalid={typeError !== null}
            aria-labelledby={`${id}-type`}
            aria-describedby={typeError ? `${id}-type-error` : undefined}
            onChange={(key) => {
              setPreset(key);
              setTypeError(null);
            }}
          />
          {typeError && (
            <p id={`${id}-type-error`} className="text-sm text-danger">
              {typeError}
            </p>
          )}
        </div>

        <Button type="submit" className="mt-6 w-full" disabled={saving}>
          Continue
        </Button>
      </form>
    </div>
  );
}
