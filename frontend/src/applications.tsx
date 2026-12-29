import { useQueryClient } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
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
  companySizeLabels,
  companySizes,
  deadlineKindLabels,
  deadlineKinds,
  deadlineText,
  type DeleteSummary,
  dropStatus,
  emptyApplicationForm,
  emptyPostingForm,
  fitLabels,
  fitLevels,
  groupOfStatus,
  postingSourceLabels,
  postingSources,
  statusHistoryPath,
  testStatuses,
  testStatusLabels,
  toApplicationForm,
  toApplicationInput,
  watchKinds,
  watchLabels,
} from './application-data';
import { ExternalLink } from './components/external-link/external-link';
import { safeWebUrl } from './components/external-link/web-link';
import { TagInput } from './components/multi-select/tag-input';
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
import { controlClass } from './form-fields';
import { typedDate, useServerForm } from './form-state';
import { EditItemPage, NewItemPage } from './item-form-page';
import { ItemListPage, ItemUl } from './item-list-page';
import { serviceToday } from './lib/format';
import { DayLogIcon, DeleteIcon, EditIcon, SortIcon } from './lib/icons';
import { apiKey } from './lib/query';
import { errorText } from './lib/use-notice';
import { cn } from './lib/utils';
import { ListItemLink } from './list-item-link';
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
          <Link
            to={paths.tailor(application.id)}
            aria-label={`Tailor resume for ${application.companyName}`}
          >
            <DayLogIcon aria-hidden />
            Tailor
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <ListItemLink
            to={paths.edit(application.id)}
            aria-label={`Edit ${application.companyName}`}
          >
            <EditIcon aria-hidden />
            Edit
          </ListItemLink>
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
          data-move={application.id}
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

const counted = (count: number, one: string, many: string) =>
  count === 0 ? [] : [`${String(count)} ${count === 1 ? one : many}`];

/** Names everything that goes with the application; without the counts it names every kind there can be. */
function deleteText(name: string, summary: DeleteSummary | undefined) {
  const parts = summary
    ? [
        ...counted(summary.questions, 'cover letter question', 'cover letter questions'),
        ...counted(summary.interviews, 'interview with its notes', 'interviews with their notes'),
        ...(summary.requirements ? ['saved requirements'] : []),
        ...counted(summary.resumeVersions, 'tailored resume version', 'tailored resume versions'),
        ...counted(summary.highlightedProjects, 'project highlight', 'project highlights'),
        'status history',
      ]
    : [
        'cover letter questions',
        'interviews with their notes',
        'saved requirements',
        'tailored resume versions',
        'project highlights',
        'status history',
      ];
  return `'${name}' will be deleted with its ${new Intl.ListFormat('en-US').format(parts)}.`;
}

export function DeleteApplication({
  application,
  onDelete,
}: {
  application: Application;
  onDelete: (application: Application) => Promise<void>;
}) {
  // Everything below the application goes with it (ON DELETE CASCADE), so the dialog counts it when it opens
  // (#51, #532). Until the counts arrive, or if they cannot be read, it names every kind without a number.
  const [summary, setSummary] = useState<DeleteSummary>();
  // Only the latest opening's answer counts: a slow one from an earlier opening is ignored.
  const request = useRef(0);
  const count = (open: boolean) => {
    const current = ++request.current;
    // Closing keeps the text, so the number does not vanish while the dialog fades out.
    if (!open) return;
    setSummary(undefined);
    applicationApi.deleteSummary(application.id).then(
      ({ summary: counts }) => {
        if (current === request.current) setSummary(counts);
      },
      () => undefined,
    );
  };
  return (
    <ConfirmDialog
      title="Delete this application?"
      description={
        <span className="break-keep">
          {deleteText(application.companyName, summary)} This cannot be undone.
          {application.status === 'rejected' || application.status === 'withdrawn' ? null : (
            <span className="mt-2 block">
              To keep the record, move it to Rejected or Withdrawn instead.
            </span>
          )}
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
  // Move to puts the card in another list, so its button is a new element and focus falls to the page body (#537).
  const [moved, setMoved] = useState<{ id: number }>();
  const moveFromMenu = async (application: Application, status: ApplicationStatus) => {
    await move(application, status);
    setMoved({ id: application.id });
  };
  useEffect(() => {
    // Focus that is still somewhere, or that the user moved meanwhile, stays.
    if (!moved || document.activeElement !== document.body) return;
    const button = document.querySelector<HTMLElement>(`[data-move="${String(moved.id)}"]`);
    // A filter can hide the moved card.
    (button ?? document.getElementById('page-title'))?.focus();
  }, [moved]);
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
                onMove={(application, status) => void moveFromMenu(application, status)}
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
                onMove={(application, status) => void moveFromMenu(application, status)}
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
  const { fieldId, describe, errorFor, clearOnEdit, submit, actions, pending } = useServerForm(
    applicationFieldOf,
    { value: form },
  );
  // Values already used, suggested while typing; a new value is still accepted (#247).
  const known: Partial<Record<string, readonly string[]>> = {
    position: useKnownValues(applicationList, pickPosition),
  };
  type TextKey =
    | 'companyName'
    | 'position'
    | 'postingUrl'
    | 'deadline'
    | 'memo'
    | 'companyGroup'
    | 'companyKind'
    | 'deadlineTime'
    | 'selectionProcess'
    | 'experience'
    | 'minYears'
    | 'maxYears'
    | 'duties'
    | 'location'
    | 'salary'
    | 'salaryMin'
    | 'salaryMax'
    | 'salaryTag';
  type ChoiceKey = 'companySize' | 'watch' | 'fit' | 'deadlineKind' | 'testStatus' | 'source';
  const set = (field: TextKey) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));
  // A pick list keeps only a value it offers, so the form state stays typed instead of any string.
  const setChoice = (field: ChoiceKey, values: readonly string[]) => (value: string) => {
    const chosen = value === '' ? '' : values.find((item) => item === value);
    if (chosen !== undefined) setForm((current) => ({ ...current, [field]: chosen }));
  };
  // Only one of the three values is kept, so the status stays typed instead of any string.
  const setStatus = (value: string) => {
    const status = applicationStatuses.find((item) => item === value);
    if (status) setForm((current) => ({ ...current, status }));
  };

  /** A one-line text input with its label and the server's message about it. */
  const textField = (
    field:
      | 'companyName'
      | 'position'
      | 'postingUrl'
      | 'companyGroup'
      | 'companyKind'
      | 'selectionProcess'
      | 'experience'
      | 'location'
      | 'salary'
      | 'salaryTag',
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

  /** A pick list with its label. `none` adds an empty choice for a value that may be left unset. */
  const choiceField = (
    field: ChoiceKey,
    label: string,
    options: readonly (readonly [string, string])[],
    none?: string,
  ) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={fieldId(field)}>{label}</Label>
      <select
        id={fieldId(field)}
        className={cn(controlClass, 'h-9')}
        value={form[field]}
        onChange={(e) =>
          setChoice(
            field,
            options.map(([value]) => value),
          )(e.target.value)
        }
        {...describe(field)}
      >
        {none === undefined ? null : <option value="">{none}</option>}
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      {errorFor(field)}
    </div>
  );

  /** A whole-number input (years, salary): typed as text so a wrong value gets the server's message. */
  const countField = (
    field: 'minYears' | 'maxYears' | 'salaryMin' | 'salaryMax',
    label: string,
  ) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={fieldId(field)}>{label}</Label>
      <Input
        id={fieldId(field)}
        inputMode="numeric"
        autoComplete="off"
        maxLength={9}
        value={form[field]}
        onChange={(e) => set(field)(e.target.value)}
        {...describe(field)}
      />
      {errorFor(field)}
    </div>
  );

  const longText = (field: 'duties', label: string, max: number) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={fieldId(field)}>{label}</Label>
      <textarea
        id={fieldId(field)}
        rows={3}
        maxLength={max}
        className={cn(controlClass, 'min-h-20 py-2')}
        value={form[field]}
        onChange={(e) => set(field)(e.target.value)}
        {...describe(field)}
      />
      {errorFor(field)}
    </div>
  );

  const datedDeadline = form.deadlineKind === 'date';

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
        {choiceField(
          'deadlineKind',
          'Deadline kind',
          deadlineKinds.map((value) => [value, deadlineKindLabels[value]] as const),
        )}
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
      {datedDeadline ? (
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
            <Label htmlFor={fieldId('deadlineTime')}>Deadline time</Label>
            <Input
              id={fieldId('deadlineTime')}
              type="time"
              value={form.deadlineTime}
              onChange={(e) => set('deadlineTime')(e.target.value)}
              {...describe('deadlineTime')}
            />
            {errorFor('deadlineTime')}
          </div>
        </div>
      ) : null}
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
      <fieldset className="flex flex-col gap-5">
        <legend className="mb-3 text-body font-semibold">Posting details</legend>
        <div className="grid gap-5 sm:grid-cols-2">
          {textField('companyGroup', 'Company group', 100)}
          {textField('companyKind', 'Company kind', 50)}
          {choiceField(
            'companySize',
            'Company size',
            companySizes.map((value) => [value, companySizeLabels[value]] as const),
          )}
          {choiceField(
            'watch',
            'Watch',
            watchKinds.map((value) => [value, watchLabels[value]] as const),
            'Not watched',
          )}
          {choiceField(
            'fit',
            'Fit',
            fitLevels.map((value) => [value, fitLabels[value]] as const),
            'Not rated',
          )}
          {choiceField(
            'source',
            'Source',
            postingSources.map((value) => [value, postingSourceLabels[value]] as const),
          )}
          {choiceField(
            'testStatus',
            'Test',
            testStatuses.map((value) => [value, testStatusLabels[value]] as const),
          )}
          {textField('selectionProcess', 'Selection process', 500)}
          {textField('experience', 'Experience', 200)}
          {textField('location', 'Location', 200)}
          {countField('minYears', 'Minimum years')}
          {countField('maxYears', 'Maximum years')}
          {textField('salary', 'Salary as posted', 200)}
          {textField('salaryTag', 'Salary tag', 100)}
          {countField('salaryMin', 'Minimum salary (10,000 KRW)')}
          {countField('salaryMax', 'Maximum salary (10,000 KRW)')}
        </div>
        {longText('duties', 'Duties', 2000)}
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId('technologies')}>Technologies</Label>
          <TagInput
            id={fieldId('technologies')}
            value={form.technologies}
            maxTags={30}
            onValueChange={(technologies) => setForm((current) => ({ ...current, technologies }))}
          />
          {errorFor('technologies')}
        </div>
      </fieldset>
      {actions({ submitLabel, cancelTo })}
    </form>
  );
}

export function NewApplication({
  paths,
  posting = false,
}: {
  paths: ApplicationPaths;
  /** True on the Postings screen: the new row starts as Considering and Back leads to that list. */
  posting?: boolean;
}) {
  return (
    <NewItemPage
      paths={paths}
      listPath={applicationList.path}
      texts={{
        noun: posting ? 'posting' : 'application',
        backLabel: posting ? 'Postings' : 'Application list',
      }}
      initial={posting ? emptyPostingForm : emptyApplicationForm}
      create={async (form) =>
        (await applicationApi.create(toApplicationInput(form))).application.companyName
      }
      Fields={ApplicationFields}
    />
  );
}

export function EditApplication({
  paths,
  posting = false,
}: {
  paths: ApplicationPaths;
  posting?: boolean;
}) {
  return (
    <EditItemPage
      paths={paths}
      texts={{
        noun: posting ? 'posting' : 'application',
        backLabel: posting ? 'Postings' : 'Application list',
      }}
      list={applicationList}
      toForm={toApplicationForm}
      update={(item, form) => applicationApi.update(item.id, toApplicationInput(form))}
      Fields={ApplicationFields}
    />
  );
}
