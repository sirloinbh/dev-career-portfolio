import { GraduationCap } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';

import { AttachmentSection } from './attachment-section';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Combobox } from './components/ui/combobox';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Textarea } from './components/ui/textarea';
import {
  degreeLabels,
  degrees,
  type Education,
  educationApi,
  educationFieldOf,
  type EducationForm,
  educationList,
  type EducationPaths,
  emptyEducationForm,
  gpaText,
  periodText,
  statuses,
  statusLabels,
  toEducationForm,
  toEducationInput,
} from './education-data';
import { isValidId } from './entity-id';
import { controlClass } from './form-fields';
import { useServerForm } from './form-state';
import { EditItemPage, NewItemPage } from './item-form-page';
import { ItemListPage, ItemUl } from './item-list-page';
import { DeleteIcon, EditIcon } from './lib/icons';
import { cn } from './lib/utils';
import { ListItemLink } from './list-item-link';
import { useKnownValues } from './list-query';
import { educationTools } from './list-tools';
import { DateRangePicker } from './ui-local/date-range-picker';

function EducationItem({
  education,
  paths,
  onDelete,
}: {
  education: Education;
  paths: EducationPaths;
  onDelete: (education: Education) => Promise<void>;
}) {
  const gpa = gpaText(education);
  const titleId = `education-${education.id}`;
  return (
    <li aria-labelledby={titleId} className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        {/* break-keep keeps Korean words whole; wrap-anywhere still breaks a long unspaced name at 390px. */}
        <h2 id={titleId} className="text-body font-semibold wrap-anywhere break-keep">
          {education.school}
        </h2>
        <Badge variant={education.status === 'enrolled' ? 'default' : 'secondary'}>
          {statusLabels[education.status]}
        </Badge>
      </div>
      <p className="text-body-sm wrap-break-word break-keep">
        {degreeLabels[education.degree]}
        {education.major ? ` · ${education.major}` : ''}
      </p>
      {/* The period is the main fact of an education, so body size rather than text-meta (13px floor). */}
      <p className="text-body-sm text-muted-foreground">
        {periodText(education)}
        {gpa ? ` · ${gpa}` : ''}
      </p>
      {education.memo ? (
        <p className="text-caption wrap-break-word break-keep whitespace-pre-line text-muted-foreground">
          {education.memo}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 pt-1">
        <Button asChild variant="outline" size="sm">
          <ListItemLink to={paths.edit(education.id)} aria-label={`Edit ${education.school}`}>
            <EditIcon aria-hidden />
            Edit
          </ListItemLink>
        </Button>
        <ConfirmDialog
          title="Delete this education?"
          description={
            <span className="break-keep">
              &apos;{education.school}&apos; will be deleted. This cannot be undone.
            </span>
          }
          onConfirm={() => onDelete(education)}
          trigger={
            <Button variant="outline" size="sm" aria-label={`Delete ${education.school}`}>
              <DeleteIcon aria-hidden />
              Delete
            </Button>
          }
        />
      </div>
    </li>
  );
}

export function EducationList({ paths }: { paths: EducationPaths }) {
  return (
    <ItemListPage<Education>
      list={educationList}
      title="Education"
      noun="education"
      addLabel="Add education"
      addTo={paths.create}
      empty={{
        icon: <GraduationCap />,
        title: 'No education added yet',
        description: 'Choose Add education and it will appear here, newest enrollment first.',
      }}
      deleteNoun="education"
      deleteName={(row) => row.school}
      removeRow={(row) => educationApi.remove(row.id)}
      tools={educationTools}
      renderRows={(rows, onDelete) => (
        <ItemUl label="Education list">
          {rows.map((row) => (
            <EducationItem key={row.id} education={row} paths={paths} onDelete={onDelete} />
          ))}
        </ItemUl>
      )}
    />
  );
}

const pickSchool = (row: Education) => row.school;
const pickMajor = (row: Education) => row.major;

function EducationFields({
  initial,
  submitLabel,
  cancelTo,
  onSubmit,
}: {
  initial: EducationForm;
  submitLabel: string;
  cancelTo: string;
  onSubmit: (form: EducationForm) => Promise<unknown>;
}) {
  const [form, setForm] = useState(initial);
  const { fieldId, describe, errorFor, clearError, clearOnEdit, submit, actions, pending } =
    useServerForm(educationFieldOf, { value: form });
  const set = (field: keyof EducationForm) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  const knownSchool = useKnownValues(educationList, pickSchool);
  const knownMajor = useKnownValues(educationList, pickMajor);

  const enrolled = form.status === 'enrolled';
  return (
    // The server checks every rule and answers in English, so the browser's own checks are off.
    <form
      noValidate
      onChange={clearOnEdit}
      onSubmit={submit(() => onSubmit(form))}
      className="flex max-w-2xl flex-col gap-5"
      aria-busy={pending || undefined}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={fieldId('school')}>School</Label>
        <Combobox
          id={fieldId('school')}
          maxLength={100}
          autoComplete="off"
          value={form.school}
          onValueChange={set('school')}
          options={knownSchool}
          listLabel="Earlier schools"
          {...describe('school')}
        />
        {errorFor('school')}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={fieldId('major')}>Major</Label>
        <Combobox
          id={fieldId('major')}
          maxLength={100}
          autoComplete="off"
          value={form.major}
          onValueChange={set('major')}
          options={knownMajor}
          listLabel="Earlier majors"
          {...describe('major')}
        />
        {errorFor('major')}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId('degree')}>Degree</Label>
          <select
            id={fieldId('degree')}
            className={cn(controlClass, 'h-9')}
            value={form.degree}
            onChange={(e) => set('degree')(e.target.value)}
            {...describe('degree')}
          >
            {degrees.map((value) => (
              <option key={value} value={value}>
                {degreeLabels[value]}
              </option>
            ))}
          </select>
          {errorFor('degree')}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId('status')}>Status</Label>
          <select
            id={fieldId('status')}
            className={cn(controlClass, 'h-9')}
            value={form.status}
            // Enrolled has no graduation date yet, so the date (and any message about it) is cleared
            // rather than sent and refused.
            onChange={(e) => {
              const enrolledNow = e.target.value === 'enrolled';
              setForm((current) => ({
                ...current,
                status: e.target.value as EducationForm['status'],
                endDate: enrolledNow ? '' : current.endDate,
              }));
              if (enrolledNow) {
                clearError('endDate');
              }
            }}
            {...describe('status')}
          >
            {statuses.map((value) => (
              <option key={value} value={value}>
                {statusLabels[value]}
              </option>
            ))}
          </select>
          {errorFor('status')}
        </div>
      </div>
      <DateRangePicker
        start={{
          id: fieldId('startDate'),
          label: 'Enrollment date',
          value: form.startDate,
          onChange: set('startDate'),
          describe: describe('startDate'),
          error: errorFor('startDate'),
        }}
        end={{
          id: fieldId('endDate'),
          label: 'Graduation date',
          value: form.endDate,
          onChange: set('endDate'),
          describe: describe('endDate'),
          error: errorFor('endDate'),
        }}
        endDisabled={enrolled}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId('gpa')}>GPA</Label>
          <Input
            id={fieldId('gpa')}
            // Text, not type="number": a number input empties text it cannot read ("3..5"), so the
            // server would never see it and explain in English.
            inputMode="decimal"
            autoComplete="off"
            value={form.gpa}
            onChange={(e) => set('gpa')(e.target.value)}
            {...describe('gpa')}
          />
          {errorFor('gpa')}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId('gpaScale')}>Maximum GPA</Label>
          <Input
            id={fieldId('gpaScale')}
            inputMode="decimal"
            autoComplete="off"
            value={form.gpaScale}
            onChange={(e) => set('gpaScale')(e.target.value)}
            {...describe('gpaScale')}
          />
          {errorFor('gpaScale')}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={fieldId('memo')}>Notes</Label>
        <Textarea
          id={fieldId('memo')}
          rows={4}
          limit={2000}
          value={form.memo}
          onChange={(e) => set('memo')(e.target.value)}
          {...describe('memo')}
        />
        {errorFor('memo')}
      </div>
      {actions({ submitLabel, cancelTo, sticky: true })}
    </form>
  );
}

export function NewEducation({ paths }: { paths: EducationPaths }) {
  return (
    <NewItemPage
      paths={paths}
      listPath={educationList.path}
      texts={{ noun: 'education', backLabel: 'Education list' }}
      initial={emptyEducationForm}
      create={async (form) => (await educationApi.create(toEducationInput(form))).education.school}
      Fields={EducationFields}
    />
  );
}

export function EditEducation({ paths }: { paths: EducationPaths }) {
  const { id = '' } = useParams();
  return (
    <div className="flex flex-col gap-6">
      <EditItemPage
        paths={paths}
        texts={{ noun: 'education', backLabel: 'Education list' }}
        list={educationList}
        toForm={toEducationForm}
        update={(item, form) => educationApi.update(item.id, toEducationInput(form))}
        Fields={EducationFields}
      />
      {/* Two slots (#294); each keeps one file, and a new upload replaces it. */}
      {isValidId(id) ? (
        <>
          <AttachmentSection
            owner="educations"
            id={id}
            kind="graduation_certificate"
            title="Graduation certificate"
          />
          <AttachmentSection owner="educations" id={id} kind="transcript" title="Transcript" />
        </>
      ) : null}
    </div>
  );
}
