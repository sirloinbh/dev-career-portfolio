import { FileText } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import type { DraftStream } from './ai-draft';
import { AiDraftPanel } from './ai-draft-panel';
import { applicationList } from './application-data';
import {
  applicationFormApi,
  type ApplicationFormFile,
  applicationFormFileUrl,
  applicationFormsPath,
  maxFormTextChars,
  useApplicationForms,
} from './application-form-upload-data';
// The same file types and size limit as the other attachments; the server still checks the real type.
import { attachmentAccept, formatSize, maxAttachmentBytes } from './attachment-data';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Label } from './components/ui/label';
import { NativeSelect } from './components/ui/native-select';
import { Notice } from './components/ui/notice';
import { SkeletonList } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { Textarea } from './components/ui/textarea';
import { deleteItem } from './delete-item';
import { DeleteIcon, DownloadIcon, UploadIcon } from './lib/icons';
import { noticeOf } from './lib/notice-of';
import { errorText } from './lib/use-notice';
import { useListQuery, useRefreshList } from './list-query';

// The application form block of the Resume screen (#301): upload a form, see the text the server read from it, and
// correct or paste that text. The AI draft (#303) starts from this text.

function FormCard({
  form,
  onSaved,
  onDelete,
  draftStream,
}: {
  form: ApplicationFormFile;
  draftStream?: DraftStream | undefined;
  onSaved: () => Promise<unknown>;
  onDelete: (form: ApplicationFormFile) => Promise<void>;
}) {
  const textId = useId();
  const linkId = useId();
  const { rows: applications } = useListQuery(applicationList);
  const [text, setText] = useState(form.extractedText);
  // The card stays mounted when the form changes (#527), so new stored text goes into a box nobody has edited.
  const [stored, setStored] = useState(form.extractedText);
  if (stored !== form.extractedText) {
    setStored(form.extractedText);
    if (text === stored) setText(form.extractedText);
  }
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const changed = text !== form.extractedText;
  const empty = text.trim() === '';

  const save = async () => {
    setProblem('');
    setSaving(true);
    try {
      const { applicationForm } = await applicationFormApi.saveText(form.id, text);
      // The server may tidy the text, for example trim it; the box shows what is stored.
      setText(applicationForm.extractedText);
      await onSaved();
      toast.success('Saved the form text');
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const link = async (value: string) => {
    setProblem('');
    try {
      await applicationFormApi.link(
        form.id,
        form.extractedText,
        value === '' ? null : Number(value),
      );
      await onSaved();
    } catch (error) {
      setProblem(errorText(error));
    }
  };

  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-body-sm font-medium wrap-anywhere break-keep">{form.filename}</span>
          <span className="text-caption text-muted-foreground">{formatSize(form.sizeBytes)}</span>
        </div>
        <Button asChild variant="outline" size="sm">
          <a
            href={applicationFormFileUrl(form.id)}
            download
            aria-label={`Download ${form.filename}`}
          >
            <DownloadIcon aria-hidden />
            Download
          </a>
        </Button>
        <ConfirmDialog
          title="Delete this form?"
          description={
            <span className="break-keep">
              &apos;{form.filename}&apos; and its text will be deleted. This cannot be undone.
            </span>
          }
          onConfirm={() => onDelete(form)}
          trigger={
            <Button variant="outline" size="sm" aria-label={`Delete ${form.filename}`}>
              <DeleteIcon aria-hidden />
              Delete
            </Button>
          }
        />
      </div>
      {applications && applications.length > 0 ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={linkId}>{`Application of ${form.filename}`}</Label>
          <NativeSelect
            id={linkId}
            value={form.applicationId === null ? '' : String(form.applicationId)}
            disabled={changed || form.extractedText.trim() === ''}
            onChange={(event) => void link(event.target.value)}
          >
            <option value="">No application</option>
            {applications.map((application) => (
              <option key={application.id} value={application.id}>
                {application.companyName}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor={textId}>{`Text of ${form.filename}: edit it if it looks wrong`}</Label>
        {form.extractedText === '' ? (
          <p role="status" className="text-caption break-keep text-muted-foreground">
            No text was found in this file. A scanned or image form cannot be read here, so paste
            the form&apos;s text below.
          </p>
        ) : null}
        <Textarea
          id={textId}
          value={text}
          limit={maxFormTextChars}
          rows={8}
          readOnly={saving}
          onChange={(event) => setText(event.target.value)}
        />
        <Notice notice={noticeOf(problem)} />
        <div>
          <Button
            size="sm"
            disabled={saving || !changed || empty || text.length > maxFormTextChars}
            onClick={() => void save()}
          >
            {saving ? 'Saving…' : 'Save text'}
          </Button>
        </div>
      </div>
      <AiDraftPanel formId={form.id} formText={form.extractedText} stream={draftStream} />
    </li>
  );
}

export function ApplicationFormUpload({ draftStream }: { draftStream?: DraftStream }) {
  const forms = useApplicationForms();
  const refresh = useRefreshList(applicationFormsPath);
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState('');
  const list = forms.data?.applicationForms ?? [];

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem('');
    if (file.size > maxAttachmentBytes) {
      setProblem('File must be at most 5 MB');
    } else {
      setUploading(true);
      try {
        await applicationFormApi.upload(file);
        await refresh();
        toast.success(`Uploaded '${file.name}'`);
      } catch (error) {
        setProblem(errorText(error));
      } finally {
        setUploading(false);
      }
    }
    // The same file can be chosen again after a refusal.
    if (input.current) input.current.value = '';
  };

  const remove = async (form: ApplicationFormFile) => {
    await deleteItem({
      remove: () => applicationFormApi.remove(form.id),
      noun: 'form',
      name: form.filename,
    });
    await refresh();
  };

  return (
    <section aria-labelledby="application-forms-title" className="flex max-w-3xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="application-forms-title" className="text-body font-semibold">
          Application form
        </h2>
        <input
          ref={input}
          type="file"
          accept={attachmentAccept}
          hidden
          aria-label="Choose an application form file"
          onChange={(event) => void choose(event.target.files?.[0])}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={uploading}
          onClick={() => input.current?.click()}
        >
          <UploadIcon aria-hidden />
          {uploading ? 'Uploading…' : 'Upload form'}
        </Button>
      </div>
      <p className="text-caption break-keep text-muted-foreground">
        PDF, PNG, JPEG or WebP, up to 5 MB. Text is read from PDFs only; for an image or a scanned
        form, paste the text. Word (.docx) and HWP forms are not supported.
      </p>
      <Notice notice={noticeOf(problem)} />
      {forms.isPending ? <SkeletonList rows={1} /> : null}
      {forms.isError ? (
        <p role="alert" className="text-body-sm text-destructive">
          Could not load the forms. {errorText(forms.error)}
        </p>
      ) : null}
      {forms.data && list.length === 0 ? (
        <p className="flex items-center gap-2 text-body-sm text-muted-foreground">
          <FileText aria-hidden className="size-4" />
          No form uploaded yet.
        </p>
      ) : null}
      {list.length > 0 ? (
        <ul aria-label="Application forms" className="flex flex-col gap-3">
          {list.map((form) => (
            <FormCard
              // By id only: a key that changes on save would throw away an unsaved AI draft or a running stream (#527).
              key={form.id}
              form={form}
              onSaved={refresh}
              onDelete={remove}
              draftStream={draftStream}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
