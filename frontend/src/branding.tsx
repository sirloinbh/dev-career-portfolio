import { Link2 } from 'lucide-react';
import { useState } from 'react';

import {
  brandingApi,
  type BrandingLink,
  brandingList,
  type BrandingPlatform,
  brandingPlatforms,
  platformIcons,
  platformNames,
  reorderCalls,
} from './branding-data';
import { ExternalLink } from './components/external-link/external-link';
import { RetryButton } from './components/load-state/load-state';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { EmptyState } from './components/ui/empty-state';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { NativeSelect } from './components/ui/native-select';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { AddIcon, CollapseIcon, DeleteIcon, EditIcon, ExpandIcon } from './lib/icons';
import { useListQuery, useRefreshList } from './list-query';

// The Branding page (#299): the owner's SNS and web links, added, edited, reordered and deleted in place.

type Form = { platform: BrandingPlatform; label: string; url: string };
const emptyForm: Form = { platform: 'github', label: '', url: '' };

export function BrandingScreen() {
  const { query, rows } = useListQuery(brandingList);
  const refresh = useRefreshList(brandingList.path);
  const [form, setForm] = useState<Form>(emptyForm);
  const [editing, setEditing] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'status' | 'error'; text: string } | undefined>();

  const fail = (error: unknown) =>
    setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Could not save' });

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const input = { ...form, label: form.label.trim(), url: form.url.trim() };
      if (editing === null) await brandingApi.create(input);
      else await brandingApi.update(editing, input);
      await refresh();
      setMessage({ kind: 'status', text: editing === null ? 'Link added.' : 'Link saved.' });
      setForm(emptyForm);
      setEditing(null);
    } catch (error) {
      fail(error);
    } finally {
      setSaving(false);
    }
  }

  async function move(index: number, by: -1 | 1) {
    try {
      for (const call of reorderCalls(rows ?? [], index, by)) {
        await brandingApi.update(call.id, call.input);
      }
    } catch (error) {
      fail(error);
    }
    await refresh();
  }

  async function remove(link: BrandingLink) {
    try {
      await brandingApi.remove(link.id);
      if (editing === link.id) {
        setEditing(null);
        setForm(emptyForm);
      }
      await refresh();
      setMessage({ kind: 'status', text: 'Link deleted.' });
    } catch (error) {
      fail(error);
      throw error;
    }
  }

  return (
    <section aria-labelledby="page-title" className="flex flex-col gap-6">
      <PageHeader title="Branding" description="Your LinkedIn, GitHub, YouTube and other links." />
      <Notice notice={message} />
      <form
        aria-label={editing === null ? 'Add a link' : 'Edit the link'}
        // The server checks the address and answers in English; the browser's own message would hide it.
        noValidate
        className="flex flex-col gap-4 rounded-xl border p-4"
        onSubmit={(event) => void save(event)}
      >
        <div className="grid gap-4 md:grid-cols-[12rem_1fr]">
          <div className="flex flex-col gap-2">
            <Label htmlFor="branding-platform">Platform</Label>
            <NativeSelect
              id="branding-platform"
              value={form.platform}
              onChange={(e) => setForm({ ...form, platform: e.target.value as BrandingPlatform })}
            >
              {brandingPlatforms.map((platform) => (
                <option key={platform} value={platform}>
                  {platformNames[platform]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="branding-label">Name</Label>
            <Input
              id="branding-label"
              value={form.label}
              maxLength={60}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
            />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="branding-url">Link</Label>
          <Input
            id="branding-url"
            type="url"
            inputMode="url"
            value={form.url}
            maxLength={500}
            onChange={(e) => setForm({ ...form, url: e.target.value })}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving}>
            <AddIcon aria-hidden />
            {editing === null ? 'Add link' : 'Save link'}
          </Button>
          {editing === null ? null : (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditing(null);
                setForm(emptyForm);
              }}
            >
              Cancel
            </Button>
          )}
        </div>
      </form>
      {query.isError && rows === undefined ? (
        <div className="flex flex-col gap-2">
          <Notice notice={{ kind: 'error', text: 'Could not load the links.' }} />
          <div>
            <RetryButton onRetry={() => void query.refetch()} pending={query.isFetching} />
          </div>
        </div>
      ) : rows === undefined ? (
        <SkeletonList rows={3} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Link2 />}
          title="No links yet"
          description="Add the first link with the form above."
        />
      ) : (
        <ul aria-label="Links" className="flex flex-col gap-3">
          {rows.map((link, index) => {
            const Icon = platformIcons[link.platform];
            return (
              <li
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  <div className="flex min-w-0 flex-col">
                    <span className="text-body-sm font-semibold wrap-anywhere break-keep">
                      {link.label}
                    </span>
                    <span className="text-caption text-muted-foreground">
                      {platformNames[link.platform]}
                    </span>
                    <ExternalLink href={link.url} className="text-body-sm wrap-anywhere">
                      {link.url}
                    </ExternalLink>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Move ${link.label} up`}
                    disabled={index === 0}
                    onClick={() => void move(index, -1)}
                  >
                    <CollapseIcon aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Move ${link.label} down`}
                    disabled={index === rows.length - 1}
                    onClick={() => void move(index, 1)}
                  >
                    <ExpandIcon aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Edit ${link.label}`}
                    onClick={() => {
                      setEditing(link.id);
                      setForm({ platform: link.platform, label: link.label, url: link.url });
                      setMessage(undefined);
                    }}
                  >
                    <EditIcon aria-hidden />
                    Edit
                  </Button>
                  <ConfirmDialog
                    title="Delete this link?"
                    description={
                      <span className="break-keep">
                        &apos;{link.label}&apos; will be deleted. This cannot be undone.
                      </span>
                    }
                    onConfirm={() => remove(link)}
                    trigger={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Delete ${link.label}`}
                      >
                        <DeleteIcon aria-hidden />
                        Delete
                      </Button>
                    }
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
