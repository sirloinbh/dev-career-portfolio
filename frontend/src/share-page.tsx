import { useEffect, useState, useSyncExternalStore } from 'react';
import { useParams } from 'react-router';

import { platformNames } from './branding-data';
import { careerPeriodText } from './career-data';
import { themeStyle, useThemeFont } from './company-theme-data';
import { ExternalLink } from './components/external-link/external-link';
import { Markdown } from './components/markdown/markdown';
import { Spinner } from './components/ui/spinner';
import { degreeLabels, statusLabels } from './education-data';
import { formatDate } from './lib/format';
import { projectLinks, projectPeriodText } from './project-data';
import { shareApi, sharedPageHeading, type SharedPortfolio, shareKindTitles } from './share-data';

// The public read-only page (#236). It sits outside the sign-in gate and calls only GET /api/share/:token.

type State =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error' }
  | { status: 'ok'; data: SharedPortfolio };

function useSharedPortfolio(token: string): State {
  const [state, setState] = useState<State>({ status: 'loading' });
  useEffect(() => {
    let current = true;
    shareApi
      .read(token)
      .then((data) => current && setState({ status: 'ok', data }))
      .catch((error: { status?: number }) => {
        if (current) setState({ status: error.status === 404 ? 'missing' : 'error' });
      });
    return () => {
      current = false;
    };
  }, [token]);
  return state;
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section aria-labelledby={`share-${title}`} className="flex flex-col gap-3">
    <h2 id={`share-${title}`}>{title}</h2>
    <ul className="flex flex-col gap-4">{children}</ul>
  </section>
);

const Text = ({ value }: { value: string | null }) =>
  value ? <p className="text-body-sm wrap-anywhere whitespace-pre-line">{value}</p> : null;

const darkQuery = '(prefers-color-scheme: dark)';
const subscribeScheme = (notify: () => void) => {
  const query = window.matchMedia(darkQuery);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};
const prefersDark = () => window.matchMedia(darkQuery).matches;

function Portfolio({ data }: { data: SharedPortfolio }) {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 id="page-title">{sharedPageHeading}</h1>
        <p className="text-body-sm text-muted-foreground">Read only.</p>
      </header>
      {data.resumeVariant ? (
        <section aria-labelledby="share-resume" className="flex flex-col gap-3">
          <h2 id="share-resume">Resume</h2>
          <div className="rounded-xl border p-4">
            <Markdown headingStart={3}>{data.resumeVariant.body}</Markdown>
          </div>
        </section>
      ) : null}
      {data.careers.length > 0 ? (
        <Section title={shareKindTitles.careers}>
          {data.careers.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 rounded-xl border p-4">
              <h3>{c.company}</h3>
              <p className="text-caption text-muted-foreground">
                {[c.position, careerPeriodText(c)].filter(Boolean).join(' · ')}
              </p>
              <Text value={c.duties} />
              <Text value={c.achievements} />
            </li>
          ))}
        </Section>
      ) : null}
      {data.projects.length > 0 ? (
        <Section title={shareKindTitles.projects}>
          {data.projects.map((p) => (
            <li key={p.id} className="flex flex-col gap-1 rounded-xl border p-4">
              <h3>{p.name}</h3>
              <p className="text-caption text-muted-foreground">
                {[p.organization, p.role, projectPeriodText(p)].filter(Boolean).join(' · ')}
              </p>
              <Text value={p.summary} />
              <Text value={p.contributions} />
              {p.skills.length > 0 ? (
                <p className="text-caption">Skills: {p.skills.join(', ')}</p>
              ) : null}
              {projectLinks(p).length > 0 ? (
                <div className="flex flex-wrap gap-x-4">
                  {projectLinks(p).map((link) => (
                    <ExternalLink key={link.label} href={link.url}>
                      {link.label} <span className="sr-only">of {p.name}</span>
                    </ExternalLink>
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </Section>
      ) : null}
      {data.educations.length > 0 ? (
        <Section title={shareKindTitles.educations}>
          {data.educations.map((e) => (
            <li key={e.id} className="flex flex-col gap-1 rounded-xl border p-4">
              <h3>{e.school}</h3>
              <p className="text-caption text-muted-foreground">
                {e.major} · {degreeLabels[e.degree]} · {statusLabels[e.status]} ·{' '}
                {formatDate(e.startDate)} – {e.endDate ? formatDate(e.endDate) : 'Present'}
              </p>
            </li>
          ))}
        </Section>
      ) : null}
      {data.certifications.length > 0 ? (
        <Section title={shareKindTitles.certifications}>
          {data.certifications.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 rounded-xl border p-4">
              <h3>{c.name}</h3>
              <p className="text-caption text-muted-foreground">
                {[c.issuer, formatDate(c.acquiredDate)].filter(Boolean).join(' · ')}
              </p>
            </li>
          ))}
        </Section>
      ) : null}
      {data.brandingLinks.length > 0 ? (
        <Section title={shareKindTitles.brandingLinks}>
          {data.brandingLinks.map((l) => (
            <li key={l.id} className="flex flex-col gap-1 rounded-xl border p-4">
              <h3>{l.label}</h3>
              <p className="text-caption text-muted-foreground">{platformNames[l.platform]}</p>
              <ExternalLink href={l.url} className="wrap-anywhere">
                {l.url}
              </ExternalLink>
            </li>
          ))}
        </Section>
      ) : null}
    </div>
  );
}

export function SharedPortfolioPage() {
  const { token = '' } = useParams();
  const state = useSharedPortfolio(token);
  let body;
  if (state.status === 'ok') body = <Portfolio data={state.data} />;
  else if (state.status === 'loading')
    body = (
      <div aria-busy="true" className="flex items-center gap-2 text-body-sm text-muted-foreground">
        <Spinner size="sm" aria-hidden />
        <p role="status">Loading…</p>
      </div>
    );
  else
    body = (
      <div role="alert" className="flex flex-col gap-1">
        <h1 id="page-title">
          {state.status === 'missing' ? 'This link does not work' : 'Could not load this page'}
        </h1>
        <p className="text-body-sm text-muted-foreground">
          {state.status === 'missing'
            ? 'The link is wrong or has been turned off. Ask the person who sent it for a new one.'
            : 'Check your connection and reload the page.'}
        </p>
      </div>
    );
  // A company theme (#466) applies to this page only: scoped variables on this wrapper, in the visitor's light or dark
  // mode. The rest of the app, and the public Home page, keep the normal look.
  const tokens = state.status === 'ok' ? (state.data.companyTheme?.tokens ?? null) : null;
  const dark = useSyncExternalStore(subscribeScheme, prefersDark, () => false);
  useThemeFont(tokens);
  return (
    <div
      data-company-theme={tokens ? (dark ? 'dark' : 'light') : undefined}
      style={tokens ? themeStyle(tokens, dark ? 'dark' : 'light') : undefined}
      className={`min-h-dvh bg-background font-sans text-foreground${tokens ? (dark ? ' dark' : ' light') : ''}`}
    >
      <main className="mx-auto min-h-dvh w-full max-w-3xl p-4 sm:p-8" aria-labelledby="page-title">
        {body}
      </main>
    </div>
  );
}
