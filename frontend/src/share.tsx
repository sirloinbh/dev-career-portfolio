import { useEffect, useRef, useState } from 'react';

import { applicationList } from './application-data';
import { type BrandingLink, brandingList } from './branding-data';
import { type Career, careerList } from './career-data';
import { type Certification, certificationList } from './certification-data';
import { type CompanyTheme, companyThemeList, themeName } from './company-theme-data';
import { toastWithUndo, UNDO_MS } from './components/toasts/toasts';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { NativeSelect } from './components/ui/native-select';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { type Education, educationList } from './education-data';
import { formatDate } from './lib/format';
import { apiKey, useApiMutation, useApiQuery } from './lib/query';
import { useListQuery } from './list-query';
import { type Project, projectList } from './project-data';
import {
  shareApi,
  sharedPageHeading,
  type ShareKind,
  shareKinds,
  shareKindTitles,
  shareLinksPath,
  shareUrl,
  useShareLinks,
} from './share-data';
import { type ResumeVariant, variantsPath } from './tailor-resume-data';
import { CopyLinkButton } from './ui-local/copy-link';
import { QrSharingButton } from './ui-local/qr-sharing';
import { ShareSheetButton } from './ui-local/share-sheet';
import { SplitView } from './ui-local/split-view';

// The share screen (#236, #369): pick items, create a link, copy or share it once, and turn links off (with a short undo). The public page is in share-page.tsx.

const names = {
  careers: (c: Career) => c.company,
  projects: (p: Project) => p.name,
  educations: (e: Education) => e.school,
  certifications: (c: Certification) => c.name,
  brandingLinks: (l: BrandingLink) => l.label,
} satisfies Record<ShareKind, (row: never) => string>;

export function ShareScreen() {
  const lists = {
    careers: useListQuery(careerList).rows ?? [],
    projects: useListQuery(projectList).rows ?? [],
    educations: useListQuery(educationList).rows ?? [],
    certifications: useListQuery(certificationList).rows ?? [],
    brandingLinks: useListQuery(brandingList).rows ?? [],
  };
  const themes = useListQuery(companyThemeList).rows ?? [];
  const applications = useListQuery(applicationList).rows ?? [];
  const links = useShareLinks();
  const [label, setLabel] = useState('');
  // #466: one company theme and one tailored resume variant (chosen through its application) per link.
  const [themeId, setThemeId] = useState('');
  const [applicationId, setApplicationId] = useState('');
  const [variantId, setVariantId] = useState('');
  const variants = useApiQuery<{ variants: ResumeVariant[] }>(
    apiKey(variantsPath(applicationId)),
    variantsPath(applicationId),
    { enabled: applicationId !== '' },
  );
  const variantRows = applicationId === '' ? [] : (variants.data?.variants ?? []);
  const [picked, setPicked] = useState<Record<ShareKind, number[]>>({
    careers: [],
    projects: [],
    educations: [],
    certifications: [],
    brandingLinks: [],
  });
  const [created, setCreated] = useState<string | null>(null);
  // The result is at the top of a long page, so focus leads there: the browser scrolls to the link and selects it (#535).
  const createdInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (created !== null) createdInput.current?.focus();
  }, [created]);
  const [message, setMessage] = useState<{ kind: 'status' | 'error'; text: string } | undefined>();
  const invalidate = [apiKey(shareLinksPath)];

  const create = useApiMutation<Awaited<ReturnType<typeof shareApi.create>>, void>(
    () => ({
      path: shareLinksPath,
      body: {
        label,
        ...picked,
        companyThemeId: themeId === '' ? null : Number(themeId),
        resumeVariantId: variantId === '' ? null : Number(variantId),
      },
    }),
    {
      invalidate,
      onSuccess: ({ token }) => {
        setCreated(shareUrl(window.location.origin, token));
        setLabel('');
        setThemeId('');
        setApplicationId('');
        setVariantId('');
        setPicked({
          careers: [],
          projects: [],
          educations: [],
          certifications: [],
          brandingLinks: [],
        });
        setMessage({ kind: 'status', text: 'Link created.' });
      },
      onError: (error) => setMessage({ kind: 'error', text: error.message }),
    },
  );
  // Links turned off a moment ago, which still offer Undo.
  const [undoable, setUndoable] = useState<number[]>([]);
  const forget = (id: number) => setUndoable((ids) => ids.filter((x) => x !== id));
  const restore = useApiMutation<unknown, number>(
    (id) => ({ path: `${shareLinksPath}/${String(id)}/restore` }),
    {
      invalidate,
      onSuccess: (_data, id) => {
        forget(id);
        setMessage({ kind: 'status', text: 'The link is on again.' });
      },
      // A toast as well as the notice: Undo in the toast can be pressed after this screen is left.
      onError: (error) => {
        toast.error(error.message);
        setMessage({ kind: 'error', text: error.message });
      },
    },
  );
  // The server is told at once (#519), so closing the tab cannot leave a turned-off link open.
  const revoke = useApiMutation<unknown, { id: number; label: string }>(
    ({ id }) => ({ path: `${shareLinksPath}/${String(id)}/revoke` }),
    {
      invalidate,
      onSuccess: (_data, { id, label: name }) => {
        setMessage({ kind: 'status', text: 'The link is turned off.' });
        setUndoable((ids) => [...ids, id]);
        window.setTimeout(() => forget(id), UNDO_MS);
        toastWithUndo({ message: `Turned off ${name}.`, onUndo: () => restore.mutate(id) });
      },
      onError: (error) => setMessage({ kind: 'error', text: error.message }),
    },
  );

  const toggle = (kind: ShareKind, id: number, checked: boolean) =>
    setPicked((now) => ({
      ...now,
      [kind]: checked ? [...now[kind], id] : now[kind].filter((x) => x !== id),
    }));
  const none = shareKinds.every((kind) => picked[kind].length === 0) && variantId === '';

  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader title="Share" />
      <Notice notice={message} />
      {created ? (
        <div className="flex flex-col gap-2 rounded-xl border p-4">
          <p className="text-body-sm font-medium">
            Your link. It is shown only now, so copy it before you leave this page.
          </p>
          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <Input
              ref={createdInput}
              readOnly
              className="basis-full sm:basis-auto"
              aria-label="Share link"
              value={created}
              onFocus={(e) => e.target.select()}
            />
            <CopyLinkButton
              text={created}
              onResult={(copied) =>
                setMessage(
                  copied
                    ? { kind: 'status', text: 'Link copied.' }
                    : {
                        kind: 'error',
                        text: 'Could not copy. Select the link and copy it by hand.',
                      },
                )
              }
            />
            <ShareSheetButton url={created} title="My portfolio" />
            <QrSharingButton url={created} title="Share link" />
          </div>
        </div>
      ) : null}
      <SplitView
        secondaryLabel="Preview of what the link shows"
        secondary={
          <SharePreview
            lists={lists}
            picked={picked}
            theme={themes.find((t) => String(t.id) === themeId)}
            hasResume={variantId !== ''}
          />
        }
        primary={
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="share-label">Name of the link (only you see it)</Label>
              <Input
                id="share-label"
                value={label}
                maxLength={100}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {shareKinds.map((kind) => {
                const rows = lists[kind] as { id: number }[];
                const name = names[kind] as (row: unknown) => string;
                return (
                  <fieldset key={kind} className="flex flex-col gap-2 rounded-xl border p-4">
                    <legend className="px-1 text-body-sm font-medium">
                      {shareKindTitles[kind]}
                    </legend>
                    {rows.length === 0 ? (
                      <p className="text-caption text-muted-foreground">Nothing added yet.</p>
                    ) : (
                      rows.map((row) => (
                        <label key={row.id} className="flex items-center gap-2 text-body-sm">
                          <input
                            type="checkbox"
                            className="size-4"
                            checked={picked[kind].includes(row.id)}
                            onChange={(e) => toggle(kind, row.id, e.target.checked)}
                          />
                          <span className="wrap-anywhere break-keep">{name(row)}</span>
                        </label>
                      ))
                    )}
                  </fieldset>
                );
              })}
            </div>
            <fieldset className="grid gap-4 rounded-xl border p-4 md:grid-cols-2">
              <legend className="px-1 text-body-sm font-medium">Company page</legend>
              <div className="flex flex-col gap-2 md:col-span-2">
                <Label htmlFor="share-theme">Company theme</Label>
                <NativeSelect
                  id="share-theme"
                  value={themeId}
                  onChange={(e) => setThemeId(e.target.value)}
                >
                  <option value="">Normal look</option>
                  {themes.map((theme) => (
                    <option key={theme.id} value={theme.id}>
                      {themeName(theme)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="share-application">Application</Label>
                <NativeSelect
                  id="share-application"
                  value={applicationId}
                  onChange={(e) => {
                    setApplicationId(e.target.value);
                    setVariantId('');
                  }}
                >
                  <option value="">No tailored resume</option>
                  {applications.map((application) => (
                    <option key={application.id} value={application.id}>
                      {application.companyName}
                      {application.position ? ` · ${application.position}` : ''}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="share-variant">Tailored resume</Label>
                <NativeSelect
                  id="share-variant"
                  value={variantId}
                  disabled={applicationId === ''}
                  onChange={(e) => setVariantId(e.target.value)}
                >
                  <option value="">
                    {applicationId !== '' && !variants.isPending && variantRows.length === 0
                      ? 'No versions yet'
                      : 'Choose a version'}
                  </option>
                  {variantRows.map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {`Version ${formatDate(variant.createdAt.slice(0, 10))} (${String(variant.id)})`}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </fieldset>
            <div>
              <Button type="submit" disabled={label.trim() === '' || none || create.isPending}>
                Create link
              </Button>
            </div>
          </form>
        }
      />
      <section aria-labelledby="share-links-title" className="flex flex-col gap-3">
        <h2 id="share-links-title">Links</h2>
        {links.isError ? (
          <Notice notice={{ kind: 'error', text: 'Could not load the links.' }} />
        ) : !links.data ? (
          <SkeletonList rows={2} />
        ) : links.data.shareLinks.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">No links yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {links.data.shareLinks.map((link) => (
              <li
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="text-body-sm font-medium wrap-anywhere">{link.label}</span>
                  <span className="text-caption text-muted-foreground">
                    {shareKinds
                      .filter((kind) => link.counts[kind] > 0)
                      .map((kind) => `${shareKindTitles[kind]} ${String(link.counts[kind])}`)
                      .concat(
                        link.resumeVariantId === null ? [] : ['Tailored resume'],
                        link.companyThemeId === null ? [] : ['Company theme'],
                      )
                      .join(' · ')}
                    {' · '}
                    {link.revokedAt
                      ? 'Turned off'
                      : `Created ${formatDate(link.createdAt.slice(0, 10))}`}
                  </span>
                </div>
                {!link.revokedAt ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Turn off ${link.label}`}
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(link)}
                  >
                    Turn off
                  </Button>
                ) : undoable.includes(link.id) ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Undo turning off ${link.label}`}
                    disabled={restore.isPending}
                    onClick={() => restore.mutate(link.id)}
                  >
                    Undo
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}

// What the link would show, from the current picks (the link itself is shown only once, so the page cannot be loaded here).
function SharePreview({
  lists,
  picked,
  theme,
  hasResume,
}: {
  lists: Record<ShareKind, { id: number }[]>;
  picked: Record<ShareKind, number[]>;
  theme: CompanyTheme | undefined;
  hasResume: boolean;
}) {
  const groups = shareKinds
    .map((kind) => ({
      kind,
      names: (lists[kind] as { id: number }[])
        .filter((row) => picked[kind].includes(row.id))
        .map((row) => (names[kind] as (row: unknown) => string)(row)),
    }))
    .filter((group) => group.names.length > 0);
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-body-sm font-medium">Preview</h2>
      <p className="text-body-sm">
        Page heading: <span className="font-medium">{sharedPageHeading}</span>
      </p>
      {theme ? (
        <p className="text-body-sm">
          Theme: <span className="font-medium">{themeName(theme)}</span>
        </p>
      ) : null}
      {hasResume ? <p className="text-body-sm">Tailored resume included</p> : null}
      {groups.length === 0 && !hasResume ? (
        <p className="text-caption text-muted-foreground">
          Pick items to see what the person with the link will read.
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.kind} className="flex flex-col gap-1">
            <h3 className="text-caption font-medium">{shareKindTitles[group.kind]}</h3>
            <ul className="flex flex-col gap-0.5 text-body-sm">
              {group.names.map((name) => (
                <li key={name} className="wrap-anywhere">
                  {name}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
