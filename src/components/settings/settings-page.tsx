import {
  DatabasePlus,
  Download,
  FolderOpen,
  Monitor,
  Moon,
  Settings as SettingsIcon,
  Sun,
  Trash,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { TopBar } from "@/components/layout/top-bar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  chooseCsvSavePath,
  errorMessage,
  exportContactsCsv,
  getDbPath,
  getSampleInfo,
  getToday,
  isTauri,
  revealInFolder,
  toAppError,
  type PresetKey,
  type SampleInfo,
  type Settings,
  type ThemeChoice,
} from "@/lib/api";
import { useApp } from "@/lib/app-state";
import { countLabel, todayLocal } from "@/lib/format";
import { fieldLabels, PRESETS } from "@/lib/presets";
import { cn } from "@/lib/utils";

import { BUSINESS_NAME_MAX } from "./first-run";
import { PresetPicker } from "./preset-picker";
import { sampleCount, useSampleData } from "./sample-data";
import { THEME_LABELS, THEME_ORDER, useThemeChoice } from "./use-theme-choice";

const THEME_ICONS: Record<ThemeChoice, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };

/**
 * Settings page (prd.md F13, design.md section 6): one column, max 640px, with
 * Business (name and type), Appearance (Light, Dark, System) and Data (sample
 * data, export to CSV, database location).
 */
export function SettingsPage() {
  const { settings } = useApp();
  return (
    <div className="flex h-full flex-col">
      <TopBar icon={SettingsIcon} iconClassName="text-text-tertiary" title="Settings" />
      <div className="min-h-0 flex-1 overflow-auto">
        {settings && (
          <div className="@container mx-auto flex w-full max-w-[640px] flex-col gap-8 p-6">
            <BusinessSection settings={settings} />
            <AppearanceSection />
            <DataSection />
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div>
        <h2 id={id} className="text-base leading-tight font-semibold">
          {title}
        </h2>
        <p className="mt-1 text-text-tertiary">{description}</p>
      </div>
      {children}
    </section>
  );
}

function BusinessSection({ settings }: { settings: Settings }) {
  const { saveSettings } = useApp();
  const [name, setName] = useState(settings.businessName);
  const [preset, setPreset] = useState<PresetKey>(settings.preset);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const id = useId();

  const typeChanged = preset !== settings.preset;
  const dirty = name.trim() !== settings.businessName || typeChanged;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || !dirty) return;
    const businessName = name.trim();
    if (!businessName) {
      setNameError("Business name is required");
      return;
    }
    setSaving(true);
    try {
      await saveSettings({ ...settings, businessName, preset });
      setName(businessName);
      const nameChanged = businessName !== settings.businessName;
      toast.success(
        typeChanged && nameChanged
          ? "Settings saved"
          : typeChanged
            ? `Business type changed to ${PRESETS[preset].label}`
            : "Business name saved",
      );
    } catch (err) {
      const error = toAppError(err);
      if (error.code === "VALIDATION") setNameError(error.message);
      else toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title="Business" description="The name and type set the words and fields used across Counter.">
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-name`} className="text-sm text-text-tertiary">
            Business name
          </label>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={BUSINESS_NAME_MAX}
            autoComplete="organization"
            className="max-w-[360px]"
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

        <div className="flex flex-col gap-1.5">
          <span id={`${id}-type`} className="text-sm text-text-tertiary">
            Business type
          </span>
          <PresetPicker
            value={preset}
            onChange={setPreset}
            className="@min-[540px]:grid-cols-3"
            aria-labelledby={`${id}-type`}
            aria-describedby={`${id}-type-note`}
          />
          <p
            id={`${id}-type-note`}
            className={typeChanged ? "text-sm text-warning" : "text-sm text-text-tertiary"}
          >
            {typeChanged
              ? `Switching to ${PRESETS[preset].label} hides the fields of ${PRESETS[settings.preset].label}. Their data is kept and shows again if you switch back.`
              : "Changing the type changes the words and fields. Fields that become hidden keep their data."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button type="submit" size="sm" disabled={!dirty || saving}>
            Save changes
          </Button>
          {dirty && !saving && (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => {
                setName(settings.businessName);
                setPreset(settings.preset);
                setNameError(null);
              }}
            >
              Discard
            </Button>
          )}
        </div>
      </form>
    </Section>
  );
}

function AppearanceSection() {
  const { theme, chooseTheme } = useThemeChoice();
  return (
    <Section title="Appearance" description="Pick a theme, or follow the setting of this computer.">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        spacing={0}
        value={theme}
        aria-label="Theme"
        onValueChange={(value) => {
          if (value) chooseTheme(value as ThemeChoice);
        }}
      >
        {THEME_ORDER.map((choice) => {
          const Icon = THEME_ICONS[choice];
          return (
            <ToggleGroupItem key={choice} value={choice} className="px-3">
              <Icon strokeWidth={2} aria-hidden />
              {THEME_LABELS[choice]}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </Section>
  );
}

function DataRow({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-sm border border-border p-3">
      <div>
        <div className="font-medium">{title}</div>
        <p className="text-text-tertiary">{description}</p>
      </div>
      {children}
    </div>
  );
}

function DataSection() {
  const { preset } = useApp();
  const [exporting, setExporting] = useState(false);
  const [dbPath, setDbPath] = useState<string | null>(null);
  const [dbPathError, setDbPathError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getDbPath()
      .then((path) => {
        if (!cancelled) setDbPath(path);
      })
      .catch((e) => {
        if (!cancelled) setDbPathError(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const many = preset.many.toLowerCase();

  const showInFolder = async (path: string) => {
    if (!isTauri()) {
      toast.info("Show in folder needs the desktop app");
      return;
    }
    try {
      await revealInFolder(path);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const exportCsv = async () => {
    if (!isTauri()) {
      toast.info("Export needs the desktop app");
      return;
    }
    setExporting(true);
    try {
      const path = await chooseCsvSavePath(`counter-contacts-${todayLocal()}.csv`);
      if (!path) return;
      const rows = await exportContactsCsv(path, fieldLabels(preset));
      toast.success(`Exported ${countLabel(rows, preset.one.toLowerCase(), many)}`, {
        action: { label: "Show in folder", onClick: () => void showInFolder(path) },
      });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <Section title="Data" description="Everything is stored on this computer. Nothing is sent anywhere.">
      <SampleDataRow />

      <DataRow
        title={`Export ${many}`}
        description={`Save every ${preset.one.toLowerCase()} to a CSV file that opens in Excel.`}
      >
        <div>
          <Button variant="outline" size="sm" onClick={() => void exportCsv()} disabled={exporting}>
            <Download strokeWidth={2} aria-hidden />
            Export {many}
          </Button>
        </div>
      </DataRow>

      <DataRow title="Database file" description="All your data lives in this one file. Keep a copy of it as a backup.">
        <div className="flex min-w-0 items-center gap-2">
          {dbPath ? (
            <code
              title={dbPath}
              className="h-7 min-w-0 flex-1 truncate rounded-sm border border-border bg-muted px-2 font-mono text-sm leading-7 text-text-secondary select-all"
            >
              {dbPath}
            </code>
          ) : (
            <span className="min-w-0 flex-1 truncate text-sm text-text-tertiary">
              {dbPathError ?? "Finding the database file"}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={!dbPath}
            onClick={() => {
              if (dbPath) void showInFolder(dbPath);
            }}
          >
            <FolderOpen strokeWidth={2} aria-hidden />
            Show in folder
          </Button>
        </div>
      </DataRow>
    </Section>
  );
}

/** What the sample data card needs: the sample info and how many contacts the list has. */
type SampleStatus = { info: SampleInfo; contacts: number };

/**
 * The "Sample data" card (contracts.md 17.6). Three states: sample contacts
 * are in the list (Remove, with an in-app confirm); the list is empty (Load);
 * or the owner already has contacts of their own (Load disabled, with the
 * reason). Its buttons are disabled while any sample data action runs. When
 * the list cannot be checked, the card shows the error with "Try again".
 */
function SampleDataRow() {
  const { preset, version } = useApp();
  const { working, load, remove } = useSampleData();
  const [status, setStatus] = useState<SampleStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bumped by "Try again" to check the list once more after a failure.
  const [attempt, setAttempt] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // The count the confirm dialog names, kept while it closes after the removal.
  const [confirmCount, setConfirmCount] = useState(0);
  const noteId = useId();

  useEffect(() => {
    let cancelled = false;
    // Today's counts carry the number of contacts without fetching every row.
    Promise.all([getSampleInfo(), getToday()])
      .then(([info, today]) => {
        if (cancelled) return;
        setStatus({ info, contacts: today.counts.contacts });
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(errorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [version, attempt]);

  const many = preset.many.toLowerCase();

  const loadSamples = async () => {
    const info = await load(preset.key);
    // Show the new state at once; the refresh that follows confirms it.
    if (info) setStatus({ info, contacts: info.contacts });
  };

  const confirmRemove = async (e: MouseEvent) => {
    // Keep the dialog open, its buttons disabled, until the removal is done.
    e.preventDefault();
    const removed = await remove();
    if (removed === null) return;
    setConfirmOpen(false);
    setStatus((prev) =>
      prev ? { info: { loaded: false, contacts: 0 }, contacts: Math.max(0, prev.contacts - removed) } : prev,
    );
  };

  let description: string;
  let body: ReactNode;
  if (status?.info.loaded) {
    const n = status.info.contacts;
    description = `${sampleCount(n, preset)} ${n === 1 ? "is" : "are"} in your list. Remove them when you are ready to start for real.`;
    body = (
      <div>
        <Button
          variant="destructive"
          size="sm"
          disabled={working}
          onClick={() => {
            setConfirmCount(n);
            setConfirmOpen(true);
          }}
        >
          <Trash strokeWidth={2} aria-hidden />
          Remove sample data
        </Button>
      </div>
    );
  } else {
    description = `Add sample ${many} with timeline entries and follow-ups so you can look around first. You can remove them again here.`;
    if (!status) {
      body = error ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm text-danger">{error}</p>
          <Button
            variant="tertiary"
            size="sm"
            onClick={() => {
              setError(null);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : (
        <span className="text-sm text-text-tertiary">Checking your list</span>
      );
    } else {
      const listEmpty = status.contacts === 0;
      body = (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            variant="outline"
            size="sm"
            disabled={!listEmpty || working}
            aria-describedby={listEmpty ? undefined : noteId}
            onClick={() => void loadSamples()}
          >
            <DatabasePlus strokeWidth={2} aria-hidden />
            Load sample data
          </Button>
          {!listEmpty && (
            <p id={noteId} className="text-sm text-text-tertiary">
              Sample data can only be added while your list is empty.
            </p>
          )}
        </div>
      );
    }
  }

  return (
    <DataRow title="Sample data" description={description}>
      {body}
      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!working) setConfirmOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove sample data?</AlertDialogTitle>
            <AlertDialogDescription>
              {`This deletes the ${sampleCount(confirmCount, preset)} with their timeline entries and follow-ups, including any you added to them. ${preset.many} you added yourself stay.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={working}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive-solid"
              className={cn(working && "opacity-70")}
              disabled={working}
              onClick={(e) => void confirmRemove(e)}
            >
              Remove sample data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DataRow>
  );
}
