import { Check } from "lucide-react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";

import type { PresetKey } from "@/lib/api";
import { PRESET_ORDER, PRESETS, type Preset } from "@/lib/presets";
import { cn } from "@/lib/utils";

/** "Size, fit notes, style preference, birthday": the field list in sentence case. */
export function fieldSummary(preset: Preset): string {
  return preset.fields.map((f, i) => (i === 0 ? f.label : f.label.toLowerCase())).join(", ");
}

/**
 * Grid of business type cards (prd.md F1): label, the one and many words and
 * the extra fields in tertiary text. A radio group, so arrow keys move between
 * cards. Used by first run and by Settings.
 */
export function PresetPicker({
  value,
  onChange,
  className,
  invalid,
  ...aria
}: {
  value: PresetKey | null;
  onChange: (key: PresetKey) => void;
  className?: string;
  invalid?: boolean;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
}) {
  return (
    <RadioGroupPrimitive.Root
      value={value ?? ""}
      onValueChange={(v) => onChange(v as PresetKey)}
      aria-invalid={invalid || undefined}
      className={cn("grid grid-cols-2 gap-2", className)}
      {...aria}
    >
      {PRESET_ORDER.map((key) => {
        const preset = PRESETS[key];
        return (
          <RadioGroupPrimitive.Item
            key={key}
            value={key}
            className={cn(
              "flex min-w-0 flex-col items-start gap-0.5 rounded-sm border p-2.5 text-left outline-none",
              "transition-[background-color,border-color] duration-75 hover:bg-hover",
              "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-accent-tint",
              "data-[state=checked]:border-ring data-[state=checked]:bg-accent-tint",
              invalid ? "border-danger-border" : "border-border",
            )}
          >
            <span className="flex w-full items-center gap-2">
              <span
                aria-hidden
                className={cn(
                  `tag-${preset.color}`,
                  "inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-xs leading-none font-semibold",
                )}
              >
                {preset.label.charAt(0)}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{preset.label}</span>
              <RadioGroupPrimitive.Indicator className="flex shrink-0 items-center text-accent-text">
                <Check className="size-3.5" strokeWidth={2} aria-hidden />
              </RadioGroupPrimitive.Indicator>
            </span>
            <span className="text-sm text-text-tertiary">
              {preset.one} / {preset.many}
            </span>
            <span className="text-sm leading-snug text-text-tertiary">{fieldSummary(preset)}</span>
          </RadioGroupPrimitive.Item>
        );
      })}
    </RadioGroupPrimitive.Root>
  );
}
