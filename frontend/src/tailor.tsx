import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import { applicationList } from './application-data';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { Textarea } from './components/ui/textarea';
import { UnsavedChangesDialog } from './components/unsaved-changes/unsaved-changes-dialog';
import { useUnsavedChanges } from './components/unsaved-changes/use-unsaved-changes';
import { invalidAddressText, isValidId } from './entity-id';
import { AddIcon, CloseIcon, CollapseIcon, ExpandIcon, SaveIcon, SearchIcon } from './lib/icons';
import { apiKey, useApiQuery } from './lib/query';
import { useNotice } from './lib/use-notice';
import { useListQuery } from './list-query';
import {
  emptyLists,
  moveItem,
  sameLists,
  tailorApi,
  type TailoringAnswer,
  tailoringPath,
  type TailorKey,
  type TailorLists,
  tailorSections,
  type TailorSource,
} from './tailor-data';

// The posting requirements of one application (#459): read the posting link (or paste the text), let the AI list the
// requirements, preferred qualifications and duties, edit the lists and save them.

function ListEditor({
  section,
  items,
  disabled,
  onChange,
}: {
  section: (typeof tailorSections)[number];
  items: string[];
  disabled: boolean;
  onChange: (items: string[]) => void;
}) {
  const label = (index: number) => `${section.title} ${String(index + 1)}`;
  return (
    <fieldset disabled={disabled} className="flex flex-col gap-2 rounded-xl border p-4">
      <legend className="px-1 text-body-sm font-semibold">{section.title}</legend>
      {items.map((item, index) => (
        // The row has no id of its own; position is its identity while the owner edits.
        <div key={index} className="flex items-center gap-1">
          <Input
            aria-label={label(index)}
            value={item}
            maxLength={500}
            onChange={(e) =>
              onChange(items.map((old, at) => (at === index ? e.target.value : old)))
            }
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Move ${label(index)} up`}
            disabled={index === 0}
            onClick={() => onChange(moveItem(items, index, -1))}
          >
            <CollapseIcon aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Move ${label(index)} down`}
            disabled={index === items.length - 1}
            onClick={() => onChange(moveItem(items, index, 1))}
          >
            <ExpandIcon aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Remove ${label(index)}`}
            onClick={() => onChange(items.filter((_, at) => at !== index))}
          >
            <CloseIcon aria-hidden />
          </Button>
        </div>
      ))}
      <div>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...items, ''])}>
          <AddIcon aria-hidden />
          Add {section.singular}
        </Button>
      </div>
    </fieldset>
  );
}

export function TailorScreen() {
  const { id = '' } = useParams();
  const valid = isValidId(id);
  const queryClient = useQueryClient();
  const saved = useApiQuery<TailoringAnswer>(apiKey(tailoringPath(id)), tailoringPath(id), {
    enabled: valid,
  });
  const { rows: applications } = useListQuery(applicationList);
  const application = applications?.find((item) => String(item.id) === id);
  const { notice, status, error, clear } = useNotice();

  const [lists, setLists] = useState<TailorLists>(emptyLists);
  const [postingText, setPostingText] = useState('');
  const [pasted, setPasted] = useState('');
  const [source, setSource] = useState<TailorSource>('pasted');
  const [fetchedAt, setFetchedAt] = useState<string | undefined>();
  const [pasteOpen, setPasteOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | undefined>();
  // The lists as they were last loaded or saved; reading again asks first when the form differs from them (#526).
  const [storedLists, setStoredLists] = useState<TailorLists>(emptyLists);
  const dirty = !sameLists(lists, storedLists);
  const { guard, dialogProps } = useUnsavedChanges({ dirty });

  // The saved record fills the form once per application; later refetches never overwrite the owner's edits.
  useEffect(() => {
    const record = saved.data?.tailoring;
    if (!saved.data || loadedFor === id) return;
    setLoadedFor(id);
    if (record) {
      const loaded = {
        requirements: record.requirements,
        preferred: record.preferred,
        duties: record.duties,
      };
      setLists(loaded);
      setStoredLists(loaded);
      setPostingText(record.postingText);
      setSource(record.source);
      setFetchedAt(record.fetchedAt);
    }
  }, [saved.data, loadedFor, id]);

  const postingUrl = saved.data?.postingUrl ?? null;
  const loading = valid && saved.isPending;

  async function read(text?: string) {
    setReading(true);
    clear();
    try {
      const answer = await tailorApi.read(id, text);
      setLists({
        requirements: answer.requirements,
        preferred: answer.preferred,
        duties: answer.duties,
      });
      setPostingText(answer.postingText);
      setSource(answer.source);
      setFetchedAt(answer.fetchedAt);
      status('Read the posting. Check the lists, then save.');
    } catch (cause) {
      // A page that cannot be read, or an AI answer that is not usable: pasting the text is the way on.
      error(cause);
      setPasteOpen(true);
    } finally {
      setReading(false);
    }
  }

  async function save() {
    setSaving(true);
    clear();
    try {
      const answer = await tailorApi.save(id, {
        ...lists,
        source,
        postingText,
        fetchedAt: fetchedAt ?? new Date().toISOString(),
      });
      queryClient.setQueryData(apiKey(tailoringPath(id)), answer);
      setStoredLists(lists);
      status('Saved.');
    } catch (cause) {
      error(cause);
    } finally {
      setSaving(false);
    }
  }

  const setList = (key: TailorKey) => (items: string[]) =>
    setLists((current) => ({ ...current, [key]: items }));
  const canSave = postingText !== '' && !saving && !reading;

  return (
    <section aria-labelledby="page-title" aria-busy={loading} className="flex flex-col gap-6">
      <PageHeader
        backTo={{ to: `/applications/${id}`, label: 'Application' }}
        title={
          application?.companyName ? `${application.companyName} requirements` : 'Requirements'
        }
      />
      {!valid ? <Notice notice={{ kind: 'error', text: invalidAddressText }} /> : null}
      {valid && saved.isError ? (
        <Notice
          notice={{
            kind: 'error',
            text:
              saved.error.status === 404
                ? 'Application not found. It may already be deleted.'
                : 'Could not load the requirements.',
          }}
        />
      ) : null}
      {loading ? <SkeletonList rows={3} /> : null}
      {valid && saved.data ? (
        <>
          <Notice notice={notice} />
          <div className="flex flex-col gap-3 rounded-xl border p-4">
            <div className="flex flex-col gap-1">
              <span className="text-body-sm font-medium">Posting link</span>
              {postingUrl ? (
                <a
                  href={postingUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-body-sm wrap-anywhere text-primary underline-offset-4 hover:underline"
                >
                  {postingUrl}
                </a>
              ) : (
                <span className="text-body-sm text-muted-foreground">None</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={reading || saving || !postingUrl}
                onClick={() => guard(() => void read())}
              >
                <SearchIcon aria-hidden />
                {reading ? 'Reading…' : 'Read posting'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setPasteOpen((open) => !open)}>
                Paste text
              </Button>
            </div>
            {pasteOpen ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="tailor-pasted">Posting text</Label>
                <Textarea
                  id="tailor-pasted"
                  rows={8}
                  value={pasted}
                  limit={60_000}
                  onChange={(e) => setPasted(e.target.value)}
                />
                <div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={reading || saving || pasted.trim() === ''}
                    onClick={() => guard(() => void read(pasted))}
                  >
                    Read pasted text
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
          {tailorSections.map((section) => (
            <ListEditor
              key={section.key}
              section={section}
              items={lists[section.key]}
              // The answer replaces the lists, so nothing typed meanwhile may be lost.
              disabled={reading}
              onChange={setList(section.key)}
            />
          ))}
          <div>
            <Button type="button" disabled={!canSave} onClick={() => void save()}>
              <SaveIcon aria-hidden />
              Save
            </Button>
            {saved.data.tailoring ? (
              <Button asChild variant="outline" className="ml-2">
                <Link to={`/applications/${id}/tailor/resume`}>Tailored resume</Link>
              </Button>
            ) : null}
          </div>
          <UnsavedChangesDialog {...dialogProps} />
        </>
      ) : null}
    </section>
  );
}
