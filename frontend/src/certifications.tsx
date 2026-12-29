import { Award } from 'lucide-react';
import { useRef, useState } from 'react';
import { useParams } from 'react-router';

import { AttachmentSection } from './attachment-section';
import {
  type Certification,
  certificationApi,
  certificationFieldOf,
  type CertificationForm,
  certificationList,
  type CertificationPaths,
  certificationPeriodText,
  emptyCertificationForm,
  isExpired,
  issuerText,
  toCertificationForm,
  toCertificationInput,
} from './certification-data';
import { CertManagerImport } from './certification-import';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { isValidId } from './entity-id';
import { controlClass } from './form-fields';
import { typedDate, useServerForm } from './form-state';
import { EditItemPage, NewItemPage } from './item-form-page';
import { ItemListPage, ItemUl } from './item-list-page';
import { serviceToday } from './lib/format';
import { DeleteIcon, EditIcon } from './lib/icons';
import { cn } from './lib/utils';
import { ListItemLink } from './list-item-link';
import { useKnownValues } from './list-query';
import { certificationTools } from './list-tools';
import { TextBlocks } from './text-blocks';
import { TextControl } from './text-control';

function CertificationItem({
  certification,
  today,
  paths,
  onDelete,
}: {
  certification: Certification;
  today: string;
  paths: CertificationPaths;
  onDelete: (certification: Certification) => Promise<void>;
}) {
  const titleId = `certification-${certification.id}`;
  return (
    <li aria-labelledby={titleId} className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        {/* break-keep keeps Korean words whole; wrap-anywhere still breaks a long unspaced name at 390px. */}
        <h2 id={titleId} className="text-body font-semibold wrap-anywhere break-keep">
          {certification.name}
        </h2>
        {/* A word, not a colour: an expired certification stays in the list as part of the record. */}
        {isExpired(certification, today) ? <Badge variant="outline">Expired</Badge> : null}
        {(certification.certManagerId ?? null) !== null ? (
          <Badge variant="secondary">From Cert Manager</Badge>
        ) : null}
      </div>
      <p className="text-body-sm wrap-anywhere break-keep">{issuerText(certification)}</p>
      <p className="text-body-sm text-muted-foreground">{certificationPeriodText(certification)}</p>
      <TextBlocks entries={[['Notes', certification.memo]]} />
      <div className="flex flex-wrap gap-2 pt-1">
        <Button asChild variant="outline" size="sm">
          <ListItemLink to={paths.edit(certification.id)} aria-label={`Edit ${certification.name}`}>
            <EditIcon aria-hidden />
            Edit
          </ListItemLink>
        </Button>
        <ConfirmDialog
          title="Delete this certification?"
          description={
            <span className="break-keep">
              &apos;{certification.name}&apos; will be deleted. This cannot be undone.
            </span>
          }
          onConfirm={() => onDelete(certification)}
          trigger={
            <Button variant="outline" size="sm" aria-label={`Delete ${certification.name}`}>
              <DeleteIcon aria-hidden />
              Delete
            </Button>
          }
        />
      </div>
    </li>
  );
}

export function CertificationList({ paths }: { paths: CertificationPaths }) {
  // Read once per render: the badge follows the service date, not the device's time zone.
  const today = serviceToday();
  return (
    <div className="flex flex-col gap-8">
      <ItemListPage<Certification>
        list={certificationList}
        title="Certifications"
        noun="certifications"
        addLabel="Add certification"
        addTo={paths.create}
        empty={{
          icon: <Award />,
          title: 'No certifications added yet',
          description: 'Choose Add certification and it will appear here, newest first.',
        }}
        deleteNoun="certification"
        deleteName={(row) => row.name}
        removeRow={(row) => certificationApi.remove(row.id)}
        tools={certificationTools(today)}
        renderRows={(rows, onDelete) => (
          <ItemUl label="Certification list">
            {rows.map((row) => (
              <CertificationItem
                key={row.id}
                certification={row}
                today={today}
                paths={paths}
                onDelete={onDelete}
              />
            ))}
          </ItemUl>
        )}
      />
      <CertManagerImport />
    </div>
  );
}

const pickIssuer = (row: Certification) => row.issuer;

/** A read-only field looks different from an editable one, so the lock is not only in the markup. */
const readOnlyClass = 'bg-muted text-muted-foreground';

type ImportedField = 'name' | 'issuer' | 'score';

function CertificationFields({
  initial,
  submitLabel,
  cancelTo,
  onSubmit,
}: {
  initial: CertificationForm;
  submitLabel: string;
  cancelTo: string;
  onSubmit: (form: CertificationForm) => Promise<unknown>;
}) {
  const [form, setForm] = useState(initial);
  const expiryDateInput = useRef<HTMLInputElement>(null);
  const { fieldId, describe, errorFor, clearOnEdit, submit, actions, pending } = useServerForm(
    certificationFieldOf,
    { value: form },
  );
  // Values already used, suggested while typing; a new value is still accepted (#247).
  const known: Partial<Record<string, readonly string[]>> = {
    issuer: useKnownValues(certificationList, pickIssuer),
  };
  const set = (field: keyof CertificationForm) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));
  // An imported row changes name, issuer, dates and score only through a new import; the notes stay editable (#297).
  const imported = initial.fromCertManager === true;

  /** A one-line text input with its label and the server's message about it. */
  const textField = (field: ImportedField, label: string, maxLength: number) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={fieldId(field)}>{label}</Label>
      <TextControl
        id={fieldId(field)}
        maxLength={maxLength}
        autoComplete="off"
        value={form[field]}
        onValueChange={set(field)}
        known={imported ? undefined : known[field]}
        readOnly={imported}
        className={imported ? readOnlyClass : undefined}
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
        onSubmit({ ...form, expiryDate: typedDate(expiryDateInput.current, form.expiryDate) }),
      )}
      className="flex max-w-2xl flex-col gap-5"
      aria-busy={pending || undefined}
    >
      {imported ? (
        <p className="text-body-sm break-keep text-muted-foreground">
          <Badge variant="secondary">From Cert Manager</Badge> The name, issuer, dates and score
          come from Cert Manager and change with the next import. You can edit the notes and the
          files.
        </p>
      ) : null}
      {textField('name', 'Certification name', 100)}
      {textField('issuer', 'Issuer', 100)}
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId('acquiredDate')}>Date earned</Label>
          <Input
            id={fieldId('acquiredDate')}
            type="date"
            value={form.acquiredDate}
            readOnly={imported}
            className={imported ? readOnlyClass : undefined}
            onChange={(e) => set('acquiredDate')(e.target.value)}
            {...describe('acquiredDate')}
          />
          {errorFor('acquiredDate')}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId('expiryDate')}>Expiry date</Label>
          <Input
            id={fieldId('expiryDate')}
            ref={expiryDateInput}
            type="date"
            value={form.expiryDate}
            readOnly={imported}
            className={imported ? readOnlyClass : undefined}
            onChange={(e) => set('expiryDate')(e.target.value)}
            {...describe('expiryDate')}
          />
          {errorFor('expiryDate')}
        </div>
      </div>
      <div className="sm:max-w-xs">{textField('score', 'Score or grade', 50)}</div>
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

export function NewCertification({ paths }: { paths: CertificationPaths }) {
  return (
    <NewItemPage
      paths={paths}
      listPath={certificationList.path}
      texts={{ noun: 'certification', backLabel: 'Certification list' }}
      initial={emptyCertificationForm}
      create={async (form) =>
        (await certificationApi.create(toCertificationInput(form))).certification.name
      }
      Fields={CertificationFields}
    />
  );
}

export function EditCertification({ paths }: { paths: CertificationPaths }) {
  const { id = '' } = useParams();
  return (
    <div className="flex flex-col gap-6">
      <EditItemPage
        paths={paths}
        texts={{ noun: 'certification', backLabel: 'Certification list' }}
        list={certificationList}
        toForm={toCertificationForm}
        update={(item, form) => certificationApi.update(item.id, toCertificationInput(form))}
        Fields={CertificationFields}
      />
      {isValidId(id) ? <AttachmentSection owner="certifications" id={id} /> : null}
    </div>
  );
}
