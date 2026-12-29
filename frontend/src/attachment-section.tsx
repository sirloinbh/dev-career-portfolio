import { Paperclip } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import {
  type Attachment,
  attachmentAccept,
  attachmentApi,
  type AttachmentKind,
  type AttachmentOwner,
  attachmentsPath,
  attachmentUrl,
  formatSize,
  maxAttachmentBytes,
  useAttachments,
} from './attachment-data';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Notice } from './components/ui/notice';
import { SkeletonList } from './components/ui/skeleton';
import { toast } from './components/ui/sonner';
import { deleteItem } from './delete-item';
import { DeleteIcon, DownloadIcon, UploadIcon } from './lib/icons';
import { noticeOf } from './lib/notice-of';
import { errorText } from './lib/use-notice';
import { useRefreshList } from './list-query';

// The files of one certification or project (#227), under its Edit form: upload, download and delete act at once.

function AttachmentRow({
  attachment,
  onDelete,
}: {
  attachment: Attachment;
  onDelete: (attachment: Attachment) => Promise<void>;
}) {
  return (
    <li className="flex flex-wrap items-center gap-2 p-3">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-body-sm font-medium wrap-anywhere break-keep">
          {attachment.filename}
        </span>
        <span className="text-caption text-muted-foreground">
          {formatSize(attachment.sizeBytes)}
        </span>
      </div>
      <Button asChild variant="outline" size="sm">
        <a
          href={attachmentUrl(attachment.id)}
          download
          aria-label={`Download ${attachment.filename}`}
        >
          <DownloadIcon aria-hidden />
          Download
        </a>
      </Button>
      <ConfirmDialog
        title="Delete this file?"
        description={
          <span className="break-keep">
            &apos;{attachment.filename}&apos; will be deleted. This cannot be undone.
          </span>
        }
        onConfirm={() => onDelete(attachment)}
        trigger={
          <Button variant="outline" size="sm" aria-label={`Delete ${attachment.filename}`}>
            <DeleteIcon aria-hidden />
            Delete
          </Button>
        }
      />
    </li>
  );
}

/**
 * `kind` makes this one slot of an education ("Graduation certificate", "Transcript"): it shows only the file of that
 * kind, and a new upload replaces it (#294). Without `kind` it is the whole list of files.
 */
export function AttachmentSection({
  owner,
  id,
  kind,
  title = 'Files',
}: {
  owner: AttachmentOwner;
  id: string;
  kind?: AttachmentKind;
  title?: string;
}) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const attachments = useAttachments(owner, id);
  const refresh = useRefreshList(attachmentsPath(owner, id));
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState('');
  const list = (attachments.data?.attachments ?? []).filter((a) => !kind || a.kind === kind);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem('');
    if (file.size > maxAttachmentBytes) {
      setProblem('File must be at most 5 MB');
    } else {
      setUploading(true);
      try {
        await attachmentApi.upload(owner, id, file, kind);
        await refresh();
        toast.success(`Attached '${file.name}'`);
      } catch (error) {
        setProblem(errorText(error));
      } finally {
        setUploading(false);
      }
    }
    // The same file can be chosen again after a refusal.
    if (input.current) input.current.value = '';
  };

  const remove = async (attachment: Attachment) => {
    await deleteItem({
      remove: () => attachmentApi.remove(attachment.id),
      noun: 'file',
      name: attachment.filename,
    });
    await refresh();
  };

  return (
    <section aria-labelledby={titleId} className="flex max-w-2xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={titleId} className="text-body font-semibold">
          {title}
        </h2>
        <input
          ref={input}
          type="file"
          accept={attachmentAccept}
          hidden
          aria-label={kind ? `Choose a file to attach: ${title}` : 'Choose a file to attach'}
          onChange={(e) => void choose(e.target.files?.[0])}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={uploading}
          onClick={() => input.current?.click()}
        >
          <UploadIcon aria-hidden />
          {uploading ? 'Uploading…' : kind && list.length > 0 ? 'Replace file' : 'Attach file'}
        </Button>
      </div>
      <p className="text-caption break-keep text-muted-foreground">
        PDF, PNG, JPEG or WebP, up to 5 MB each. Files are saved at once and are not part of the
        form above.
      </p>
      <Notice notice={noticeOf(problem)} />
      {attachments.isPending ? <SkeletonList rows={1} /> : null}
      {attachments.isError ? (
        <p role="alert" className="text-body-sm text-destructive">
          Could not load the files. {errorText(attachments.error)}
        </p>
      ) : null}
      {attachments.data && list.length === 0 ? (
        <p className="flex items-center gap-2 text-body-sm text-muted-foreground">
          <Paperclip aria-hidden className="size-4" />
          No files attached yet.
        </p>
      ) : null}
      {list.length > 0 ? (
        <ul
          aria-label="Attached files"
          className="flex flex-col divide-y rounded-xl border bg-card text-card-foreground shadow-sm"
        >
          {list.map((attachment) => (
            <AttachmentRow key={attachment.id} attachment={attachment} onDelete={remove} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
