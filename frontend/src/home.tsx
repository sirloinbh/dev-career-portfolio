import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { LoadFailed } from './components/load-state/load-state';
import { Markdown } from './components/markdown/markdown';
import { Button } from './components/ui/button';
import { EmptyState } from './components/ui/empty-state';
import { FieldError } from './components/ui/field';
import { invalidProps } from './components/ui/field-props';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { Notice } from './components/ui/notice';
import { PageHeader } from './components/ui/page-header';
import { SkeletonList } from './components/ui/skeleton';
import { Textarea } from './components/ui/textarea';
import { UnsavedChangesDialog } from './components/unsaved-changes/unsaved-changes-dialog';
import { useUnsavedChanges } from './components/unsaved-changes/use-unsaved-changes';
import { type Home, type HomeInput, homeKey, homeLimits, homePath, isEmptyHome } from './home-data';
import { EditIcon, HomeIcon } from './lib/icons';
import { useApiMutation, useApiQuery } from './lib/query';

// The Home page (#452). The same content is the first menu for the signed-in owner (HomeScreen, inside the app shell)
// and the page a signed-out visitor sees at `/` (PublicHomePage, without the shell).

const sectionTitles = { introduction: 'Introduction', resume: 'Resume' } as const;

/** The headline as the page's h1, then the introduction and the resume. Shared by the owner's and the public page. */
function HomeContent({ home, actions }: { home: Home; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-8 break-keep">
      <PageHeader title={home.headline ?? 'Home'} actions={actions} />
      {(['introduction', 'resume'] as const).map((field) => {
        const text = home[field];
        if (!text) return null;
        return (
          <section
            key={field}
            aria-labelledby={`home-${field}`}
            className="flex flex-col gap-3 border-t pt-6"
          >
            <h2 id={`home-${field}`}>{sectionTitles[field]}</h2>
            <Markdown headingStart={3}>{text}</Markdown>
          </section>
        );
      })}
    </div>
  );
}

function useHome() {
  return useApiQuery<Home>(homeKey, homePath);
}

/** The owner's first menu: the Home content with an Edit button, or a prompt to write it. */
export function HomeScreen({ editPath }: { editPath: string }) {
  const query = useHome();
  const edit = (
    <Button asChild variant="outline">
      <Link to={editPath}>
        <EditIcon aria-hidden />
        Edit
      </Link>
    </Button>
  );
  if (query.isPending)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Home" />
        <SkeletonList />
      </div>
    );
  if (query.isError)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Home" />
        <LoadFailed
          message={`Could not load the Home page: ${query.error.message}`}
          onRetry={() => void query.refetch()}
          pending={query.isFetching}
        />
      </div>
    );
  if (isEmptyHome(query.data))
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Home" />
        <EmptyState
          icon={<HomeIcon aria-hidden />}
          title="No introduction yet"
          action={
            <Button asChild>
              <Link to={editPath}>
                <EditIcon aria-hidden />
                Write the Home page
              </Link>
            </Button>
          }
        />
      </div>
    );
  return <HomeContent home={query.data} actions={edit} />;
}

/** What a visitor without a session sees at `/`: the Home content and a sign-in link, without the app shell. */
export function PublicHomePage({ signInHref }: { signInHref: string }) {
  const query = useHome();
  let body;
  if (query.isPending) body = <SkeletonList />;
  else if (query.isError)
    body = (
      <LoadFailed
        message="Could not load this page."
        onRetry={() => void query.refetch()}
        pending={query.isFetching}
      />
    );
  else if (isEmptyHome(query.data)) body = <PageHeader title="Coming soon" />;
  else body = <HomeContent home={query.data} />;
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-4 py-3">
        <p className="text-body-sm font-semibold">Dev Career Portfolio</p>
        <Button asChild variant="ghost" size="sm">
          <a href={signInHref}>Sign in</a>
        </Button>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 pt-4 pb-16">{body}</main>
    </div>
  );
}

type Form = { headline: string; introduction: string; resume: string };
const fieldLabels: Record<keyof Form, string> = {
  headline: 'One-line introduction',
  introduction: 'Introduction',
  resume: 'Resume',
};

function HomeForm({ home, homePath: back }: { home: Home; homePath: string }) {
  const navigate = useNavigate();
  // The texts as they were when the form opened; a later refetch changes neither them nor what was typed.
  const [initial] = useState<Form>({
    headline: home.headline ?? '',
    introduction: home.introduction ?? '',
    resume: home.resume ?? '',
  });
  const [form, setForm] = useState(initial);
  const dirty = (Object.keys(fieldLabels) as (keyof Form)[]).some(
    (name) => form[name] !== initial[name],
  );
  const { guard, dialogProps } = useUnsavedChanges({ dirty });
  const save = useApiMutation<Home, HomeInput>(
    (input) => ({ path: homePath, method: 'PUT', body: input }),
    { invalidate: [homeKey], onSuccess: () => void navigate(back) },
  );
  const headlineOver = form.headline.length > homeLimits.headline;
  const fieldError = (name: keyof Form) =>
    save.error?.fields.find((field) => field.path === name)?.message;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    save.mutate(form);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      {(Object.keys(fieldLabels) as (keyof Form)[]).map((name) => {
        const message = fieldError(name);
        return (
          <div key={name} className="flex flex-col gap-2">
            <Label htmlFor={`home-${name}`}>{fieldLabels[name]}</Label>
            {name === 'headline' ? (
              <>
                <Input
                  id="home-headline"
                  name={name}
                  value={form.headline}
                  onChange={(event) => setForm({ ...form, headline: event.target.value })}
                  // Like Textarea's counter: linked to the field, and over the limit it says so and marks the field.
                  aria-invalid={message || headlineOver ? true : undefined}
                  aria-describedby={[
                    invalidProps(name, message)['aria-describedby'],
                    'home-headline-count',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                />
                <p
                  id="home-headline-count"
                  className={
                    headlineOver
                      ? 'text-caption font-medium text-destructive'
                      : 'text-caption text-muted-foreground'
                  }
                >
                  {form.headline.length}/{homeLimits.headline}
                  {headlineOver
                    ? ` · ${String(form.headline.length - homeLimits.headline)} over the limit`
                    : null}
                </p>
              </>
            ) : (
              <Textarea
                id={`home-${name}`}
                name={name}
                value={form[name]}
                limit={homeLimits[name]}
                rows={name === 'introduction' ? 8 : 20}
                {...invalidProps(name, message)}
                onChange={(event) => setForm({ ...form, [name]: event.target.value })}
              />
            )}
            <FieldError name={name}>{message}</FieldError>
          </div>
        );
      })}
      <Notice
        notice={
          save.isError && save.error.fields.length === 0
            ? { kind: 'error', text: save.error.message }
            : undefined
        }
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save'}
        </Button>
        <Button asChild variant="outline">
          <Link
            to={back}
            onClick={(event) => {
              if (!dirty) return;
              event.preventDefault();
              guard(() => void navigate(back));
            }}
          >
            Cancel
          </Link>
        </Button>
      </div>
      <UnsavedChangesDialog {...dialogProps} />
    </form>
  );
}

/** Editing the Home page: three Markdown texts. Saving goes back to Home. */
export function EditHome({ homePath: back }: { homePath: string }) {
  const query = useHome();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Edit Home" backTo={{ to: back, label: 'Home' }} />
      {query.isPending ? (
        <SkeletonList />
      ) : query.data === undefined ? (
        // Only without data: a failed background refetch keeps the form and what was typed in it (#528).
        <LoadFailed
          message={`Could not load the Home page: ${query.error.message}`}
          onRetry={() => void query.refetch()}
          pending={query.isFetching}
        />
      ) : (
        <HomeForm home={query.data} homePath={back} />
      )}
    </div>
  );
}
