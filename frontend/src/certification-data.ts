import { flatFieldOf } from './form-state';
import { requestJson } from './lib/api';
import { formatDate } from './lib/format';
import { listQuery } from './list-query';

// Certifications (#35 API, #46 list, #47 form): API calls and display rules. The screens are in
// certifications.tsx.

export type Certification = {
  id: number;
  name: string;
  issuer: string;
  acquiredDate: string;
  /** null means the certification never expires (#35: never a placeholder date). */
  expiryDate: string | null;
  /** Text, not a number: "905", "Grade 1", "IH". */
  score: string | null;
  memo: string | null;
  /** The key of the Cert Manager record this row was copied from; null for a row typed in by hand (#297). */
  certManagerId?: string | null;
};

/**
 * Expired once the expiry date has passed. The expiry date itself still counts as valid, and a
 * certification without one never expires. YYYY-MM-DD strings compare in date order.
 */
export const isExpired = (certification: Pick<Certification, 'expiryDate'>, today: string) =>
  certification.expiryDate !== null && certification.expiryDate < today;

/** "Earned May 17, 2024 · Expires May 16, 2026", or "· No expiry" when it never expires. */
export function certificationPeriodText(
  certification: Pick<Certification, 'acquiredDate' | 'expiryDate'>,
) {
  return `Earned ${formatDate(certification.acquiredDate)} · ${
    certification.expiryDate ? `Expires ${formatDate(certification.expiryDate)}` : 'No expiry'
  }`;
}

/** "Korea Issuer · 905": the issuer, then the score or grade when one was entered. */
export function issuerText(certification: Pick<Certification, 'issuer' | 'score'>) {
  return [certification.issuer, certification.score].filter(Boolean).join(' · ');
}

export type CertificationPaths = {
  list: string;
  create: string;
  edit: (id: number) => string;
};

type CertificationInput = Omit<Certification, 'id' | 'certManagerId'>;

/** The form keeps every field as the text in its input. */
export type CertificationForm = {
  name: string;
  issuer: string;
  acquiredDate: string;
  expiryDate: string;
  score: string;
  memo: string;
  /** Set when the row was imported from Cert Manager: its imported fields are read-only, the notes stay editable. */
  fromCertManager?: boolean;
};

export const emptyCertificationForm: Omit<CertificationForm, 'fromCertManager'> = {
  name: '',
  issuer: '',
  acquiredDate: '',
  expiryDate: '',
  score: '',
  memo: '',
};

export function toCertificationForm(certification: Certification): CertificationForm {
  return {
    name: certification.name,
    issuer: certification.issuer,
    acquiredDate: certification.acquiredDate,
    expiryDate: certification.expiryDate ?? '',
    score: certification.score ?? '',
    memo: certification.memo ?? '',
    ...((certification.certManagerId ?? null) === null ? {} : { fromCertManager: true }),
  };
}

/**
 * A blank expiry date means the certification never expires, so it goes as null. Blank text goes
 * as '' and the server stores it as NULL; a blank acquired date goes as '' so the server answers in
 * English.
 */
export function toCertificationInput(form: CertificationForm): CertificationInput {
  const { fromCertManager: _fromCertManager, ...fields } = form;
  return { ...fields, expiryDate: fields.expiryDate === '' ? null : fields.expiryDate };
}

/** The result of one import (#297). */
export type CertManagerImport = {
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
};

/** "Added 2, updated 1, 3 already up to date." and a skipped count when some items could not be copied. */
export function importResultText(result: CertManagerImport) {
  const parts = [
    `Added ${String(result.created)}`,
    `updated ${String(result.updated)}`,
    `${String(result.unchanged)} already up to date`,
  ];
  const skipped =
    result.skipped > 0
      ? ` ${String(result.skipped)} could not be copied because they have no pass date or name.`
      : '';
  return `${parts.join(', ')}.${skipped}`;
}

/** The form field a server validation path names (see form-state.tsx). */
export const certificationFieldOf = flatFieldOf(emptyCertificationForm);

const base = '/api/certifications';

/** The list (#152): the list screen and the Edit screen share its cache entry. */
export const certificationList = listQuery(
  base,
  (body: { certifications: Certification[] }) => body.certifications,
  (body: { certification: Certification }) => body.certification,
);

export const certificationApi = {
  create: (input: CertificationInput) =>
    requestJson<{ certification: Certification }>(base, { method: 'POST', body: input }),
  update: (id: number, input: CertificationInput) =>
    requestJson<{ certification: Certification }>(`${base}/${id}`, {
      method: 'PUT',
      body: input,
    }),
  importFromCertManager: () =>
    requestJson<{ import: CertManagerImport }>(`${base}/import-cert-manager`, { method: 'POST' }),
  remove: (id: number) => requestJson<undefined>(`${base}/${id}`, { method: 'DELETE' }),
};
