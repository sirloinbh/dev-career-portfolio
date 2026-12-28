import { z } from 'zod/v4';

import { actingUser } from './user-scope.js';

// The read side of the Cert Manager import (#297): earned certifications come from the shared-ai tool
// `list_earned_certifications` (cert-manager#239). The route only knows this small interface, so tests pass a stub and
// the real call goes through shared-ai's service-token route (shared-ai#53, #54).

type EarnedCertification = {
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

/** Without a service token (or URL) an import answers that Cert Manager is not connected. */
export const notConnectedClient: CertManagerClient = {
  listEarned: () =>
    Promise.reject(new CertManagerUnavailableError('Cert Manager is not connected yet')),
};

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

// The tool answer of cert-manager#239 with the item `id` of cert-manager#258. Only the fields this app copies are read;
// the rest is ignored.
const earnedAnswer = z.object({
  certifications: z.array(
    z.object({
      name: z.string(),
      issuer: z.string().nullable().optional(),
      passedOn: z.string().nullable().optional(),
      score: z.union([z.string(), z.number()]).nullable().optional(),
      grade: z.string().nullable().optional(),
      expiresOn: z.string().nullable().optional(),
      id: z.union([z.string(), z.number()]).nullable().optional(),
    }),
  ),
});

/** The key is Cert Manager's certification id, so a rename there updates the row instead of adding a new one. */
const keyOf = (id: string | number | null | undefined) =>
  id === null || id === undefined || String(id).trim() === '' ? null : `id:${String(id).trim()}`;

/** Reads the tool answer. Items that cannot be copied (no id, no name or no valid pass date) are counted, not guessed. */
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
    const externalId = keyOf(raw.id)?.slice(0, 300);
    // The same key twice in one answer would update one row twice; the first (newest) one wins.
    if (!externalId || !name || !passedOn.success || seen.has(externalId)) {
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

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** The hub name of the tool: the app name with `-` as `_`, two underscores, the tool name (shared-ai hub.ts). */
const TOOL = 'cert_manager__list_earned_certifications';

/**
 * Reads the earned certifications through shared-ai's service-token route (`POST /api/service/tools/:tool`, read tools
 * only). The token is sent as a bearer header and is never logged or returned. Any failure becomes a
 * CertManagerUnavailableError with a fixed message, so no token, URL or upstream text reaches the user.
 */
export function createCertManagerClient(options: {
  baseUrl: string;
  token: string;
  fetch?: Fetch;
  timeoutMs?: number;
}): CertManagerClient {
  const send: Fetch = options.fetch ?? ((url, init) => fetch(url, init));
  const url = `${options.baseUrl.replace(/\/+$/, '')}/api/service/tools/${TOOL}`;
  return {
    async listEarned() {
      let response: Response;
      try {
        response = await send(url, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${options.token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ input: { limit: 200 }, ...actingUser() }),
          signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
        });
      } catch {
        throw new CertManagerUnavailableError('Cert Manager could not be reached');
      }
      if (response.status === 401) {
        throw new CertManagerUnavailableError('The service token was refused by shared-ai');
      }
      if (!response.ok) {
        throw new CertManagerUnavailableError(
          `Cert Manager answered with an error (${String(response.status)})`,
        );
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new CertManagerUnavailableError('Cert Manager sent an answer this app cannot read');
      }
      return parseEarnedAnswer((body as { result?: unknown } | null)?.result);
    },
  };
}

/** The client for this deployment: real when AI_SERVICE_URL and AI_SERVICE_TOKEN are set, otherwise "not connected". */
export function certManagerClientFromEnv(env: NodeJS.ProcessEnv): CertManagerClient {
  const baseUrl = env['AI_SERVICE_URL']?.trim();
  const token = env['AI_SERVICE_TOKEN']?.trim();
  return baseUrl && token ? createCertManagerClient({ baseUrl, token }) : notConnectedClient;
}
