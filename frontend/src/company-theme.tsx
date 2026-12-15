import { useEffect, useMemo, useState } from 'react';

import {
  type Adjustment,
  colourKeys,
  colourLabels,
  type CompanyTheme,
  companyThemeApi,
  companyThemeList,
  contrastWarnings,
  densities,
  fontGenerics,
  fontHref,
  freeFonts,
  type Mode,
  themeName,
  themeStyle,
  type ThemeTokens,
  warningText,
} from './company-theme-data';
import { RetryButton } from './components/load-state/load-state';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { EmptyState } from './components/ui/empty-state';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { NativeSelect } from './components/ui/native-select';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SegmentedControl } from './components/ui/segmented-control';
import { SkeletonList } from './components/ui/skeleton';
import { DeleteIcon, RetryIcon } from './lib/icons';
import { useListQuery, useRefreshList } from './list-query';

// The company themes (#465): read a company homepage, check what was taken, correct it and see it on a sample of the
// portfolio in light and dark. The rules (what is taken, the contrast check) are in docs/decisions/0004-company-themes.md.

type Message = { kind: 'status' | 'error'; text: string };

const failText = (error: unknown) => (error instanceof Error ? error.message : 'Could not save');
const modes = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;
const sameTokens = (a: ThemeTokens, b: ThemeTokens) => JSON.stringify(a) === JSON.stringify(b);

/** Loads the theme's one Google Fonts family while the screen is open, so the preview shows the real font. */
function useThemeFont(tokens: ThemeTokens) {
  const href = fontHref(tokens);
  useEffect(() => {
    if (href === null) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.append(link);
    return () => link.remove();
  }, [href]);
}

const sampleProjects = [
  { name: 'Sample project', note: 'A short line about what it does and the result.' },
  { name: 'Another project', note: 'Another line, to show a second card in the theme.' },
];

/** The portfolio sample: Home content and project cards, inside one wrapper that carries the theme's variables. */
function ThemePreview({ tokens, mode }: { tokens: ThemeTokens; mode: Mode }) {
  return (
    <div
      data-company-theme={mode}
      aria-label={`Preview in ${mode} mode`}
      role="group"
      style={themeStyle(tokens, mode)}
      className="flex flex-col gap-4 rounded-xl border bg-background p-4 font-sans text-foreground"
    >
      {/* Plain elements on purpose: the shared Button and heading styles read the app's own mode, not this wrapper's. */}
      <h2 className="text-xl font-bold text-[var(--foreground)]">Your name</h2>
      <p className="text-body-sm text-muted-foreground">
        One line about what you do, then a short introduction.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-primary px-4 py-2 text-body-sm font-medium text-primary-foreground">
          Primary button
        </span>
        <span className="rounded-md border border-input bg-background px-4 py-2 text-body-sm font-medium text-foreground">
          Outline button
        </span>
        <span className="rounded-full bg-secondary px-3 py-1 text-caption text-secondary-foreground">
          Badge
        </span>
        <span className="rounded-md bg-accent px-3 py-1 text-caption text-accent-foreground">
          Accent
        </span>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {sampleProjects.map((project) => (
          <li
            key={project.name}
            className="flex flex-col gap-1 rounded-xl border bg-card p-4 text-card-foreground"
          >
            <span className="font-semibold">{project.name}</span>
            <span className="text-body-sm text-muted-foreground">{project.note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ThemeEditor({ theme, onDeleted }: { theme: CompanyTheme; onDeleted: () => void }) {
  const refresh = useRefreshList(companyThemeList.path);
  const [draft, setDraft] = useState<ThemeTokens>(theme.tokens);
  const [mode, setMode] = useState<Mode>('light');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message | undefined>();
  const [adjusted, setAdjusted] = useState<Adjustment[]>([]);
  const dirty = !sameTokens(draft, theme.tokens);
  const warnings = useMemo(
    () => [
      ...contrastWarnings(draft.light).map((w) => ({
        mode: 'Light' as const,
        text: warningText(w),
      })),
      ...contrastWarnings(draft.dark).map((w) => ({ mode: 'Dark' as const, text: warningText(w) })),
    ],
    [draft],
  );
  useThemeFont(draft);

  const setColour = (key: (typeof colourKeys)[number], value: string) =>
    setDraft((current) => ({ ...current, [mode]: { ...current[mode], [key]: value } }));

  async function save() {
    setSaving(true);
    try {
      const saved = await companyThemeApi.update(theme, draft);
      setAdjusted(saved.adjustments);
      await refresh();
      setDraft(saved.companyTheme.tokens);
      setMessage({
        kind: 'status',
        text:
          saved.adjustments.length === 0
            ? 'Theme saved.'
            : `Theme saved. ${String(saved.adjustments.length)} colours were adjusted to meet contrast.`,
      });
    } catch (error) {
      setMessage({ kind: 'error', text: failText(error) });
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    try {
      await companyThemeApi.remove(theme.id);
      await refresh();
      onDeleted();
    } catch (error) {
      setMessage({ kind: 'error', text: failText(error) });
      throw error;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm wrap-anywhere text-muted-foreground">{theme.homepageUrl}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={theme.extractedTokens === null || sameTokens(draft, theme.extractedTokens)}
            onClick={() => {
              if (theme.extractedTokens) setDraft(theme.extractedTokens);
              setMessage(undefined);
            }}
          >
            <RetryIcon aria-hidden />
            Reset to extracted values
          </Button>
          <Button type="button" disabled={saving || !dirty} onClick={() => void save()}>
            Save theme
          </Button>
          <ConfirmDialog
            title="Delete this theme?"
            description={
              <span className="break-keep">
                The theme of {themeName(theme)} will be deleted. This cannot be undone.
              </span>
            }
            onConfirm={remove}
            trigger={
              <Button type="button" variant="outline">
                <DeleteIcon aria-hidden />
                Delete
              </Button>
            }
          />
        </div>
      </div>
      <Notice notice={message} />
      {theme.sourceNotes.length > 0 ? (
        <ul
          aria-label="How the theme was read"
          className="list-disc pl-5 text-body-sm text-muted-foreground"
        >
          {theme.sourceNotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
      {adjusted.length > 0 ? (
        <ul aria-label="Adjusted colours" className="list-disc pl-5 text-body-sm">
          {adjusted.map((item) => (
            <li key={`${item.mode}-${item.token}`}>
              {item.mode === 'light' ? 'Light' : 'Dark'}{' '}
              {colourLabels[item.token as keyof typeof colourLabels].toLowerCase()} moved from{' '}
              {item.from} to {item.to}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="theme-values" className="flex flex-col gap-4">
          <h2 id="theme-values">Values</h2>
          <SegmentedControl label="Mode" options={modes} value={mode} onValueChange={setMode} />
          <ul
            aria-label={`${mode === 'light' ? 'Light' : 'Dark'} colours`}
            className="flex flex-col gap-2"
          >
            {colourKeys.map((key) => (
              <li key={key} className="flex items-center gap-3">
                <input
                  id={`colour-${key}`}
                  type="color"
                  aria-label={colourLabels[key]}
                  value={draft[mode][key]}
                  onChange={(e) => setColour(key, e.target.value)}
                  className="h-10 w-12 shrink-0 cursor-pointer rounded-md border bg-transparent p-1"
                />
                <Label htmlFor={`colour-${key}`} className="flex-1">
                  {colourLabels[key]}
                </Label>
                <code className="text-caption text-muted-foreground">{draft[mode][key]}</code>
              </li>
            ))}
          </ul>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="theme-font">Font</Label>
              <NativeSelect
                id="theme-font"
                value={draft.font.name ?? ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    font: { ...draft.font, name: e.target.value === '' ? null : e.target.value },
                  })
                }
              >
                <option value="">Default font</option>
                {freeFonts.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="theme-font-kind">Fallback style</Label>
              <NativeSelect
                id="theme-font-kind"
                value={draft.font.generic}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    font: {
                      ...draft.font,
                      generic: e.target.value as ThemeTokens['font']['generic'],
                    },
                  })
                }
              >
                {fontGenerics.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind === 'sans' ? 'Sans-serif' : kind === 'serif' ? 'Serif' : 'Monospace'}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="theme-radius">Corner radius (px)</Label>
              <Input
                id="theme-radius"
                type="number"
                inputMode="numeric"
                min={0}
                max={24}
                value={String(draft.radius)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    radius: Math.min(24, Math.max(0, Math.round(Number(e.target.value) || 0))),
                  })
                }
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="theme-density">Spacing</Label>
              <NativeSelect
                id="theme-density"
                value={draft.density}
                onChange={(e) =>
                  setDraft({ ...draft, density: e.target.value as ThemeTokens['density'] })
                }
              >
                {densities.map((density) => (
                  <option key={density} value={density}>
                    {density[0]?.toUpperCase()}
                    {density.slice(1)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          {warnings.length > 0 ? (
            <div className="flex flex-col gap-2 rounded-xl border border-destructive p-3">
              <p className="text-body-sm font-semibold text-destructive">Contrast warnings</p>
              <ul aria-label="Contrast warnings" className="list-disc pl-5 text-body-sm">
                {warnings.map((warning) => (
                  <li key={`${warning.mode}-${warning.text}`}>
                    {warning.mode}: {warning.text}
                  </li>
                ))}
              </ul>
              <p className="text-caption text-muted-foreground">
                Saving adjusts these colours automatically.
              </p>
            </div>
          ) : null}
        </section>
        <section
          aria-labelledby="theme-preview"
          className="order-first flex flex-col gap-4 lg:order-none"
        >
          <h2 id="theme-preview">Preview</h2>
          <ThemePreview tokens={draft} mode={mode} />
        </section>
      </div>
    </div>
  );
}

export function CompanyThemesScreen() {
  const { query, rows } = useListQuery(companyThemeList);
  const refresh = useRefreshList(companyThemeList.path);
  const [url, setUrl] = useState('');
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState<Message | undefined>();
  const [pickedId, setPickedId] = useState<number | null>(null);
  const picked = rows?.find((row) => row.id === pickedId) ?? rows?.[0];

  async function read(event: React.FormEvent) {
    event.preventDefault();
    setReading(true);
    setMessage(undefined);
    try {
      const result = await companyThemeApi.extract(url.trim());
      if (result.companyTheme === null) {
        setMessage({ kind: 'error', text: result.notes.join(' ') });
      } else {
        await refresh();
        setPickedId(result.companyTheme.id);
        setUrl('');
        setMessage({ kind: 'status', text: 'Theme read from the homepage.' });
      }
    } catch (error) {
      setMessage({ kind: 'error', text: failText(error) });
    } finally {
      setReading(false);
    }
  }

  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader title="Company themes" />
      <form
        aria-label="Read a company homepage"
        noValidate
        className="flex flex-col gap-3 rounded-xl border p-4"
        onSubmit={(event) => void read(event)}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="theme-url">Company homepage</Label>
          <Input
            id="theme-url"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={url}
            maxLength={500}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>
        <div>
          <Button type="submit" disabled={reading}>
            {reading ? 'Reading…' : 'Read homepage'}
          </Button>
        </div>
        <Notice notice={message} />
      </form>
      {query.isError && rows === undefined ? (
        <div className="flex flex-col gap-2">
          <Notice notice={{ kind: 'error', text: 'Could not load the themes.' }} />
          <div>
            <RetryButton onRetry={() => void query.refetch()} pending={query.isFetching} />
          </div>
        </div>
      ) : rows === undefined ? (
        <SkeletonList rows={3} />
      ) : picked === undefined ? (
        <EmptyState title="No themes yet" />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex max-w-sm flex-col gap-2">
            <Label htmlFor="theme-pick">Theme</Label>
            <NativeSelect
              id="theme-pick"
              value={String(picked.id)}
              onChange={(e) => setPickedId(Number(e.target.value))}
            >
              {rows.map((row) => (
                <option key={row.id} value={String(row.id)}>
                  {themeName(row)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <ThemeEditor key={picked.id} theme={picked} onDeleted={() => setPickedId(null)} />
        </div>
      )}
    </section>
  );
}
