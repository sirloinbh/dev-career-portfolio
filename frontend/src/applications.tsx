import { useQueryClient } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Link } from 'react-router';

import {
  type Application,
  applicationApi,
  applicationFieldOf,
  type ApplicationForm,
  applicationGroups,
  applicationList,
  type ApplicationPaths,
  type ApplicationStatus,
  applicationStatuses,
  applicationStatusLabels,
  applicationStatusVariant,
  deadlineText,
  dropStatus,
  emptyApplicationForm,
  groupOfStatus,
  statusHistoryPath,
  toApplicationForm,
  toApplicationInput,
} from './application-data';
import { ExternalLink } from './components/external-link/external-link';
import { safeWebUrl } from './components/external-link/web-link';
import { ToggleChips } from './components/toggle-chips/toggle-chips';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './components/ui/dropdown-menu';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { toast } from './components/ui/sonner';
import { coverLetterApi } from './cover-letter-data';
import { controlClass } from './form-fields';
import { typedDate, useServerForm } from './form-state';
import { EditItemPage, NewItemPage } from './item-form-page';
import { ItemListPage, ItemUl } from './item-list-page';
import { serviceToday } from './lib/format';
import { DeleteIcon, EditIcon, SortIcon } from './lib/icons';
import { apiKey } from './lib/query';
import { errorText } from './lib/use-notice';
import { cn } from './lib/utils';
import { useKnownValues, useRefreshList } from './list-query';
import { applicationTools } from './list-tools';
import { TextBlocks } from './text-blocks';
import { TextControl } from './text-control';
import { GroupedList } from './ui-local/grouped-list';
import { KanbanBoard, type KanbanDragProps } from './ui-local/kanban-board';
import { useMediaQuery } from './ui-local/use-media-query';

function ApplicationItem({
  application,
  today,
  paths,
  onDelete,
  onMove,
  dragProps,
}: {
  application: Application;
  today: string;
  paths: ApplicationPaths;
  onDelete: (application: Application) => Promise<void>;
  onMove: (application: Application, status: ApplicationStatus) => void;
  /** Set on the board, where the card can be dragged to another column. */
  dragProps?: KanbanDragProps;
}) {
  const titleId = `application-${application.id}`;
  const posting = application.postingUrl ? safeWebUrl(application.postingUrl) : null;
  return (
    <li
      aria-labelledby={titleId}
      {...dragProps}
      className={cn(
        'flex flex-col gap-2 p-4',
        dragProps && 'cursor-grab rounded-lg border bg-card text-card-foreground shadow-xs',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {/* break-keep keeps Korean words whole; wrap-anywhere still breaks a long unspaced name at 390px. */}
        <h3 id={titleId} className="text-body font-semibold wrap-anywhere break-keep">
          {application.companyName}
        </h3>
        <Badge variant={applicationStatusVariant[application.status]}>
          {applicationStatusLabels[application.status]}
        </Badge>
      </div>
      {application.position ? (
        <p className="text-body-sm wrap-anywhere break-keep">{application.position}</p>
      ) : null}
      <p className="text-body-sm text-muted-foreground">{deadlineText(application, today)}</p>
      <TextBlocks entries={[['Notes', application.memo]]} />
      {posting ? (
        <div className="flex flex-wrap gap-x-4">
          <ExternalLink href={posting}>
            Job posting <span className="sr-only">of {application.companyName}</span>
          </ExternalLink>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button asChild variant="outline" size="sm">
          <Link
            to={paths.questions(application.id)}
            aria-label={`Cover letter questions for ${application.companyName}`}
          >
            <SortIcon aria-hidden />
            Questions
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to={paths.edit(application.id)} aria-label={`Edit ${application.companyName}`}>
            <EditIcon aria-hidden />
            Edit
          </Link>
        </Button>
        <MoveTo application={application} onMove={onMove} />
        <DeleteApplication application={application} onDelete={onDelete} />
      </div>
    </li>
  );
}

/** The keyboard and touch way to change the stage: a menu of every status (#364). Dragging is the pointer way. */
function MoveTo({
  application,
  onMove,
}: {
  application: Application;
  onMove: (application: Application, status: ApplicationStatus) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Move ${application.companyName} to another status`}
        >
          Move to
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {applicationStatuses.map((status) => (
          <DropdownMenuItem
            key={status}
            disabled={status === application.status}
            onSelect={() => onMove(application, status)}
          >
            {applicationStatusLabels[status]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The phone view (#364): the applications grouped by the board's five columns under sticky headings with the same
 * counts, and chips to show one group. No chip chosen shows every group that has applications.
 */
function PhoneGroups({
  rows,
  renderRow,
}: {
  rows: Application[];
  renderRow: (row: Application) => ReactNode;
}) {
  const [chosen, setChosen] = useState('');
  const groups = applicationGroups.map((group) => ({
    ...group,
    rows: rows.filter((row) => groupOfStatus(row.status).id === group.id),
  }));
  const shown = groups.filter(
    (group) => group.rows.length > 0 && (chosen === '' || chosen === group.id),
  );
  return (
    <div role="group" aria-label="Application list" className="flex flex-col gap-4">
      <ToggleChips
        aria-label="Show one stage group"
        value={chosen}
        onValueChange={setChosen}
        options={groups.map((group) => ({
          value: group.id,
          label: `${group.label} ${String(group.rows.length)}`,
        }))}
      />
      <GroupedList
        groups={shown.map((group) => ({
          key: group.id,
          heading: `${group.label} · ${String(group.rows.length)}`,
          children: (
            <ItemUl label={`${group.label} applications`}>{group.rows.map(renderRow)}</ItemUl>
          ),
        }))}
      />
    </div>
  );
}

/** Changes the stage, then refreshes the list and that application's history; a failure is a toast. */
function useMoveApplication() {
  const refresh = useRefreshList(applicationList.path);
  const client = useQueryClient();
  return async (application: Application, status: ApplicationStatus) => {
    if (application.status === status) return;
    try {
      await applicationApi.move(application, status);
      toast.success(`${application.companyName} moved to ${applicationStatusLabels[status]}`);
    } catch (error) {
      toast.error(errorText(error, 'Could not change the status'));
      return;
    }
    await Promise.all([
      refresh(),
      client.invalidateQueries({ queryKey: apiKey(statusHistoryPath(String(application.id))) }),
    ]);
  };
}

/** What the delete dialog says about the questions, once it knows how many there are. */
function deleteText(name: string, questions: number | undefined) {
  if (questions === 0) return `'${name}' will be deleted. It has no cover letter questions.`;
  if (questions === undefined) return `'${name}' and its cover letter questions will be deleted.`;
  return `'${name}' and its ${String(questions)} cover letter ${
    questions === 1 ? 'question' : 'questions'
  } will be deleted.`;
}

function DeleteApplication({
  application,
  onDelete,
}: {
  application: Application;
  onDelete: (application: Application) => Promise<void>;
}) {
  // #51: the questions go with the application (#37 ON DELETE CASCADE), so the dialog counts them when
  // it opens. Until the count arrives, or if it cannot be read, it says so without a number.
  const [questions, setQuestions] = useState<number>();
  // Only the latest opening's answer counts: a slow one from an earlier opening is ignored.
  const request = useRef(0);
  const count = (open: boolean) => {
    const current = ++request.current;
    // Closing keeps the text, so the number does not vanish while the dialog fades out.
    if (!open) return;
    setQuestions(undefined);
    coverLetterApi.list(String(application.id)).then(
      ({ questions: list }) => {
        if (current === request.current) setQuestions(list.length);
      },
      () => undefined,
    );
  };
  return (
    <ConfirmDialog
      title="Delete this application?"
      description={
        <span className="break-keep">
          {deleteText(application.companyName, questions)} This cannot be undone.
        </span>
      }
      onOpenChange={count}
      onConfirm={() => onDelete(application)}
      trigger={
        <Button variant="outline" size="sm" aria-label={`Delete ${application.companyName}`}>
          <DeleteIcon aria-hidden />
          Delete
        </Button>
      }
    />
  );
}

export function ApplicationList({ paths }: { paths: ApplicationPaths }) {
  // Read once per render: the countdown follows the service date, not the device's time zone.
  const today = serviceToday();
  const move = useMoveApplication();
  // A board on a wide screen; the list on a phone.
  const wide = useMediaQuery('(min-width: 1024px)');
  return (
    <ItemListPage<Application>
      list={applicationList}
      tools={applicationTools}
      title="Cover letters"
      noun="applications"
      addLabel="Add application"
      addTo={paths.create}
      empty={{
        icon: <FileText />,
        title: 'No applications added yet',
        description: 'Choose Add application and it will appear here by status and deadline.',
      }}
      deleteNoun="application"
      deleteName={(row) => row.companyName}
      removeRow={(row) => applicationApi.remove(row.id)}
      renderRows={(rows, onDelete) =>
        wide ? (
          <KanbanBoard
            label="Application pipeline"
            columns={applicationGroups.map((group) => ({
              id: group.id,
              label: group.label,
              items: rows.filter((row) => groupOfStatus(row.status).id === group.id),
            }))}
            itemKey={(row) => row.id}
            onMove={(key, columnId) => {
              const status = dropStatus(columnId);
              const row = rows.find((item) => String(item.id) === key);
              if (row && status && groupOfStatus(row.status).id !== columnId)
                void move(row, status);
            }}
            renderCard={(row, dragProps) => (
              <ApplicationItem
                key={row.id}
                application={row}
                today={today}
                paths={paths}
                onDelete={onDelete}
                onMove={(application, status) => void move(application, status)}
                dragProps={dragProps}
              />
            )}
          />
        ) : (
          <PhoneGroups
            rows={rows}
            renderRow={(row) => (
              <ApplicationItem
                key={row.id}
                application={row}
                today={today}
                paths={paths}
                onDelete={onDelete}
                onMove={(application, status) => void move(application, status)}
              />
            )}
          />
        )
      }
    />
  );
}

const pickPosition = (row: Application) => row.position;

function ApplicationFields({
  initial,
  submitLabel,
  cancelTo,
  onSubmit,
}: {
  initial: ApplicationForm;
  submitLabel: string;
  cancelTo: string;
  onSubmit: (form: ApplicationForm) => Promise<unknown>;
}) {
  const [form, setForm] = useState(initial);
  const deadlineInput = useRef<HTMLInputElement>(null);
  const { fieldId, describe, errorFor, clearOnEdit, submit, actions, pending } =
    useServerForm(applicationFieldOf);
  // Values already used, suggested while typing; a new value is still accepted (#247).
  const known: Partial<Record<string, readonly string[]>> = {
    position: useKnownValues(applicationList, pickPosition),
  };
  const set = (field: Exclude<keyof ApplicationForm, 'status'>) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));
  // Only one of the three values is kept, so the status stays typed instead of any string.
  const setStatus = (value: string) => {
    const status = applicationStatuses.find((item) => item === value);
    if (status) setForm((current) => ({ ...current, status }));
  };

  /** A one-line text input with its label and the server's message about it. */
  const textField = (
    field: 'companyName' | 'position' | 'postingUrl',
    label: string,
    maxLength: number,
    type = 'text',
  ) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={fieldId(field)}>{label}</Label>
      <TextControl
        id={fieldId(field)}
        type={type}
        maxLength={maxLength}
        autoComplete="off"
        value={form[field]}
        onValueChange={set(field)}
        known={known[field]}
        {...describe(field)}
      />
      {errorFor(field)}
    </div>
  );

  return (
    // The server checks every rule and answers in English, so the browser's own checks are off.
    <form
      noValidate
      onChange={clearOnEdit}
      onSubmit={submit(() =>
        onSubmit({ ...form, deadline: typedDate(deadlineInput.current, form.deadline) }),
      )}
      className="flex max-w-2xl flex-col gap-5"
      aria-busy={pending || undefined}
    >
      {textField('companyName', 'Company name', 100)}
      {textField('position', 'Position', 100)}
      {textField('postingUrl', 'Job posting link', 500, 'url')}
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId('deadline')}>Deadline</Label>
          <Input
            id={fieldId('deadline')}
            ref={deadlineInput}
            type="date"
            value={form.deadline}
            onChange={(e) => set('deadline')(e.target.value)}
            {...describe('deadline')}
          />
          {errorFor('deadline')}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId('status')}>Status</Label>
          <select
            id={fieldId('status')}
            className={cn(controlClass, 'h-9')}
            value={form.status}
            onChange={(e) => setStatus(e.target.value)}
            {...describe('status')}
          >
            {applicationStatuses.map((value) => (
              <option key={value} value={value}>
                {applicationStatusLabels[value]}
              </option>
            ))}
          </select>
          {errorFor('status')}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={fieldId('memo')}>Notes</Label>
        <textarea
          id={fieldId('memo')}
          rows={4}
          maxLength={2000}
          className={cn(controlClass, 'min-h-24 py-2')}
          value={form.memo}
          onChange={(e) => set('memo')(e.target.value)}
          {...describe('memo')}
        />
        {errorFor('memo')}
      </div>
      {actions({ submitLabel, cancelTo })}
    </form>
  );
}

export function NewApplication({ paths }: { paths: ApplicationPaths }) {
  return (
    <NewItemPage
      paths={paths}
      listPath={applicationList.path}
      texts={{ noun: 'application', backLabel: 'Application list' }}
      initial={emptyApplicationForm}
      create={async (form) =>
        (await applicationApi.create(toApplicationInput(form))).application.companyName
      }
      Fields={ApplicationFields}
    />
  );
}

export function EditApplication({ paths }: { paths: ApplicationPaths }) {
  return (
    <EditItemPage
      paths={paths}
      texts={{ noun: 'application', backLabel: 'Application list' }}
      list={applicationList}
      toForm={toApplicationForm}
      update={(item, form) => applicationApi.update(item.id, toApplicationInput(form))}
      Fields={ApplicationFields}
    />
  );
}
