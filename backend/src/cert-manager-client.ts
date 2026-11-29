import { z } from 'zod/v4';

// The read side of the Cert Manager import (#297): earned certifications come from the shared-ai tool
// `list_earned_certifications` (cert-manager#239). The route only knows this small interface, so tests pass a stub and
// the real call can be wired once shared-ai accepts a service caller.

export type EarnedCertification = {
  /** The key stored in certifications.cert_manager_id. */
  externalId: string;
  name: string;
  issuer: string;
  acquiredDate: string;
  expiryDate: string | null;
  score: string | null;
};

/** What an import reads: the items that can be copied, and how many answer items could not be. */
export type EarnedList = { items: EarnedCertification[]; skipped: number };

export type CertManagerClient = {
  /** Rejects with a CertManagerUnavailableError when Cert Manager cannot be reached or answers badly. */
  listEarned(): Promise<EarnedList>;
};

/** Cert Manager is not connected, unreachable or sent an answer this app cannot read; `message` is shown as it is. */
export class CertManagerUnavailableError extends Error {}

/** Until the shared-ai service path exists, an import answers that Cert Manager is not connected. */
export const notConnectedClient: CertManagerClient = {
  listEarned: () =>
    Promise.reject(new CertManagerUnavailableError('Cert Manager is not connected yet')),
};

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// The tool answer of cert-manager#239. Only the fields this app copies are read; the rest is ignored. The answer has
// no record id, so the key is built from the name and the issuer (see keyOf).
const earnedAnswer = z.object({
  certifications: z.array(
    z.object({
      name: z.string(),
      issuer: z.string().nullable().optional(),
      passedOn: z.string().nullable().optional(),
      score: z.union([z.string(), z.number()]).nullable().optional(),
      grade: z.string().nullable().optional(),
      expiresOn: z.string().nullable().optional(),
      id: z.union([z.string(), z.number()]).optional(),
    }),
  ),
});

/** The tool has no id today, so the key is name and issuer; an `id` in the answer wins once the tool sends one. */
export const keyOf = (item: { id?: string | number; name: string; issuer: string }) =>
  item.id !== undefined ? `id:${String(item.id)}` : `${item.name}|${item.issuer}`;

/** Reads the tool answer. Items that cannot be copied (no name or no valid pass date) are counted, not guessed. */
export function parseEarnedAnswer(answer: unknown): EarnedList {
  const parsed = earnedAnswer.safeParse(answer);
  if (!parsed.success) {
    throw new CertManagerUnavailableError('Cert Manager sent an answer this app cannot read');
  }
  const items: EarnedCertification[] = [];
  let skipped = 0;
  const seen = new Set<string>();
  for (const raw of parsed.data.certifications) {
    const name = raw.name.trim().slice(0, 100);
    const issuer = (raw.issuer ?? '').trim().slice(0, 100) || 'Unknown';
    const passedOn = isoDate.safeParse(raw.passedOn);
    const expiresOn = isoDate.safeParse(raw.expiresOn);
    const externalId = keyOf({ id: raw.id, name, issuer }).slice(0, 300);
    // The same key twice in one answer would update one row twice; the first (newest) one wins.
    if (!name || !passedOn.success || seen.has(externalId)) {
      skipped += 1;
      continue;
    }
    seen.add(externalId);
    const score = raw.score ?? raw.grade ?? null;
    items.push({
      externalId,
      name,
      issuer,
      acquiredDate: passedOn.data,
      expiryDate: expiresOn.success && expiresOn.data >= passedOn.data ? expiresOn.data : null,
      score:
        score === null || String(score).trim() === '' ? null : String(score).trim().slice(0, 50),
    });
  }
  return { items, skipped };
}
