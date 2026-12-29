import { Briefcase } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import {
  type Career,
  careerApi,
  careerFieldOf,
  type CareerForm,
  careerList,
  type CareerPaths,
  careerPeriodText,
  employmentTypeLabels,
  employmentTypes,
  emptyCareerForm,
  type Experience,
  isCurrent,
  roleText,
  toCareerForm,
  toCareerInput,
} from './career-data';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Label } from './components/ui/label';
import { Textarea } from './components/ui/textarea';
import { monthsText } from './experience';
import { controlClass } from './form-fields';
import { useServerForm } from './form-state';
import { EditItemPage, NewItemPage } from './item-form-page';
import { ItemListPage, ItemUl } from './item-list-page';
import { DeleteIcon, EditIcon } from './lib/icons';
import { cn } from './lib/utils';
import { ListItemLink } from './list-item-link';
import { useKnownValues, useListQuery } from './list-query';
import { careerTools } from './list-tools';
import { type Project, projectList, projectPeriodText } from './project-data';
import { TextBlocks } from './text-blocks';
import { TextControl } from './text-control';
import { DateRangePicker } from './ui-local/date-range-picker';

/** The projects linked to a career (#224), newest start first as the project list gives them. */
function LinkedProjects({ projects, paths }: { projects: Project[]; paths: CareerPaths }) {
  if (projects.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-caption font-medium text-muted-foreground">Projects</h3>
      <ul aria-label="Linked projects" className="flex flex-col gap-1">
        {projects.map((project) => (
          <li key={project.id} className="text-body-sm wrap-break-word break-keep">
            <Link to={paths.projectEdit(project.id)} className="underline underline-offset-2">
              {project.name}
            </Link>
            <span className="text-muted-foreground"> · {projectPeriodText(project)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CareerItem({
  career,
  projects,
  paths,
  onDelete,
}: {
  career: Career;
  projects: Project[];
  paths: CareerPaths;
  onDelete: (career: Career) => Promise<void>;
}) {
  const titleId = `career-${career.id}`;
  return (
    <li aria-labelledby={titleId} className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        {/* break-keep keeps Korean words whole; wrap-anywhere still breaks a long unspaced name at 390px. */}
        <h2 id={titleId} className="text-body font-semibold wrap-anywhere break-keep">
          {career.company}
        </h2>
        {isCurrent(career) ? <Badge>Current</Badge> : null}
      </div>
      <p className="text-body-sm wrap-break-word break-keep">{roleText(career)}</p>
      {/* The period is the main fact of a career, so body size rather than text-meta (13px floor). */}
      <p className="text-body-sm text-muted-foreground">{careerPeriodText(career)}</p>
      <TextBlocks
        entries={[
          ['Duties', career.duties],
          ['Achievements', career.achievements],
        ]}
      />
      <LinkedProjects projects={projects} paths={paths} />
      <div className="flex flex-wrap gap-2 pt-1">
        <Button asChild variant="outline" size="sm">
          <ListItemLink to={paths.edit(career.id)} aria-label={`Edit ${career.company}`}>
            <EditIcon aria-hidden />
            Edit
          </ListItemLink>
        </Button>
        <ConfirmDialog
          title="Delete this career?"
          description={
            <span className="break-keep">
              &apos;{career.company}&apos; will be deleted. This cannot be undone.
            </span>
          }
          onConfirm={() => onDelete(career)}
          trigger={
            <Button variant="outline" size="sm" aria-label={`Delete ${career.company}`}>
              <DeleteIcon aria-hidden />
              Delete
            </Button>
          }
        />
      </div>
    </li>
  );
}

/** Total experience at the top of the list (#226): overlaps once, internships apart. */
function ExperienceTotal() {
  // The server works the totals out with its own date (#355); this only displays them.
  const { query } = useListQuery(careerList);
  const experience = (query.data as { experience?: Experience } | undefined)?.experience;
  if (!experience) return null;
  const { workMonths, internMonths } = experience;
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-2 rounded-xl border bg-card p-4 text-card-foreground shadow-sm">
      <div>
        <dt className="text-body-sm text-muted-foreground">Total experience</dt>
        <dd className="text-body font-semibold">{monthsText(workMonths)}</dd>
      </div>
      {internMonths > 0 ? (
        <div>
          <dt className="text-body-sm text-muted-foreground">Internships (not in the total)</dt>
          <dd className="text-body font-semibold">{monthsText(internMonths)}</dd>
        </div>
      ) : null}
    </dl>
  );
}

/** The total, then the careers, each with its linked projects. The project list loads beside the careers. */
function CareerRows({
  rows,
  paths,
  onDelete,
}: {
  rows: Career[];
  paths: CareerPaths;
  onDelete: (career: Career) => Promise<void>;
}) {
  const { rows: projects } = useListQuery(projectList);
  return (
    <>
      <ExperienceTotal />
      <ItemUl label="Career list">
        {rows.map((row) => (
          <CareerItem
            key={row.id}
            career={row}
            projects={(projects ?? []).filter((project) => project.careerId === row.id)}
            paths={paths}
            onDelete={onDelete}
          />
        ))}
      </ItemUl>
    </>
  );
}

export function CareerList({ paths }: { paths: CareerPaths }) {
  return (
    <ItemListPage<Career>
      list={careerList}
      title="Career"
      noun="career"
      addLabel="Add career"
      addTo={paths.create}
      empty={{
        icon: <Briefcase />,
        title: 'No career added yet',
        description: 'Choose Add career and it will appear here, newest start first.',
      }}
      deleteNoun="career"
      deleteName={(row) => row.company}
      removeRow={(row) => careerApi.remove(row.id)}
      tools={careerTools}
      renderRows={(rows, onDelete) => <CareerRows rows={rows} paths={paths} onDelete={onDelete} />}
    />
  );
}

const pickCompany = (row: Career) => row.company;
const pickDepartment = (row: Career) => row.department;
const pickPosition = (row: Career) => row.position;

function CareerFields({
  initial,
  submitLabel,
  cancelTo,
  onSubmit,
}: {
  initial: CareerForm;
  submitLabel: string;
  cancelTo: string;
  onSubmit: (form: CareerForm) => Promise<unknown>;
}) {
  const [form, setForm] = useState(initial);
  // An empty end date is a job still held, shown as Ongoing; the switch locks the end date while it is on.
  const [ongoing, setOngoing] = useState(initial.endDate === '');
  const { fieldId, describe, errorFor, clearError, clearOnEdit, submit, actions, pending } =
    useServerForm(careerFieldOf, { value: form });
  // Values already used, suggested while typing; a new value is still accepted (#247).
  const known: Partial<Record<string, readonly string[]>> = {
    company: useKnownValues(careerList, pickCompany),
    department: useKnownValues(careerList, pickDepartment),
    position: useKnownValues(careerList, pickPosition),
  };
  const set = (field: keyof CareerForm) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  /** A one-line text input with its label and the server's message about it. */
  const textField = (field: keyof CareerForm, label: string) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={fieldId(field)}>{label}</Label>
      <TextControl
        id={fieldId(field)}
        maxLength={100}
        autoComplete="off"
        value={form[field]}
        onValueChange={set(field)}
        known={known[field]}
        {...describe(field)}
      />
      {errorFor(field)}
    </div>
  );

  /** A multi-line text area for duties and achievements. */
  const longField = (field: keyof CareerForm, label: string) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={fieldId(field)}>{label}</Label>
      <Textarea
        id={fieldId(field)}
        rows={4}
        limit={2000}
        value={form[field]}
        onChange={(e) => set(field)(e.target.value)}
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
      onSubmit={submit(() => onSubmit({ ...form, endDate: ongoing ? '' : form.endDate }))}
      className="flex max-w-2xl flex-col gap-5"
      aria-busy={pending || undefined}
    >
      {textField('company', 'Company')}
      <div className="grid gap-5 sm:grid-cols-2">
        {textField('department', 'Department')}
        {textField('position', 'Job title')}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={fieldId('employmentType')}>Employment type</Label>
        <select
          id={fieldId('employmentType')}
          className={cn(controlClass, 'h-9 sm:max-w-xs')}
          value={form.employmentType}
          onChange={(e) => set('employmentType')(e.target.value)}
          {...describe('employmentType')}
        >
          {employmentTypes.map((value) => (
            <option key={value} value={value}>
              {employmentTypeLabels[value]}
            </option>
          ))}
        </select>
        {errorFor('employmentType')}
      </div>
      <DateRangePicker
        start={{
          id: fieldId('startDate'),
          label: 'Start date',
          value: form.startDate,
          onChange: set('startDate'),
          describe: describe('startDate'),
          error: errorFor('startDate'),
        }}
        end={{
          id: fieldId('endDate'),
          label: 'End date',
          value: form.endDate,
          onChange: set('endDate'),
          describe: describe('endDate'),
          error: errorFor('endDate'),
        }}
        ongoing={{
          id: `${fieldId('endDate')}-ongoing`,
          label: 'Ongoing',
          checked: ongoing,
          onChange: (checked) => {
            setOngoing(checked);
            if (checked) {
              set('endDate')('');
              clearError('endDate');
            }
          },
        }}
      />
      {longField('duties', 'Duties')}
      {longField('achievements', 'Achievements')}
      {actions({ submitLabel, cancelTo, sticky: true })}
    </form>
  );
}

export function NewCareer({ paths }: { paths: CareerPaths }) {
  return (
    <NewItemPage
      paths={paths}
      listPath={careerList.path}
      texts={{ noun: 'career', backLabel: 'Career list' }}
      initial={emptyCareerForm}
      create={async (form) => (await careerApi.create(toCareerInput(form))).career.company}
      Fields={CareerFields}
    />
  );
}

export function EditCareer({ paths }: { paths: CareerPaths }) {
  return (
    <EditItemPage
      paths={paths}
      texts={{ noun: 'career', backLabel: 'Career list' }}
      list={careerList}
      toForm={toCareerForm}
      update={(item, form) => careerApi.update(item.id, toCareerInput(form))}
      Fields={CareerFields}
    />
  );
}
