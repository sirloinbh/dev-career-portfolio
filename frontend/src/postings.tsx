import { Briefcase } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { type Application, applicationApi, applicationList, fitLabels } from './application-data';
import { DeleteApplication } from './applications';
import { ExternalLink } from './components/external-link/external-link';
import { safeWebUrl } from './components/external-link/web-link';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './components/table/table';
import { ToggleChips } from './components/toggle-chips/toggle-chips';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { EmptyState } from './components/ui/empty-state';
import { toast } from './components/ui/sonner';
import { closingState, deadlineDayText } from './deadline';
import { ItemListPage, ItemUl } from './item-list-page';
import { EditIcon } from './lib/icons';
import { errorText } from './lib/use-notice';
import { cn } from './lib/utils';
import { ListItemLink } from './list-item-link';
import { useRefreshList } from './list-query';
import {
  inTab,
  postingList,
  type PostingPaths,
  type PostingTabId,
  postingTabs,
  postingTools,
  salaryText,
} from './posting-data';
import { PostingFilterBar } from './posting-filter-bar';
import { applyFilters, filtersFromParams, filtersToParams } from './posting-filters';
import { useMediaQuery } from './ui-local/use-media-query';

type Remove = (row: Application) => Promise<void>;

const fitVariant = {
  high: 'success',
  medium: 'secondary',
  low_to_medium: 'outline',
  entry_level: 'outline',
  unverified: 'warning',
} as const;

const postingLink = (row: Application) => (row.postingUrl ? safeWebUrl(row.postingUrl) : null);

function FitBadge({ row }: { row: Application }) {
  return row.fit ? <Badge variant={fitVariant[row.fit]}>{fitLabels[row.fit]}</Badge> : null;
}

/** "Closing soon" / "Closed" next to the deadline: words as well as colour, so the mark is not colour alone (#443). */
function ClosingBadge({ row }: { row: Application }) {
  const state = closingState(row);
  if (state === 'soon') return <Badge variant="default">Closing soon</Badge>;
  if (state === 'closed') return <Badge variant="outline">Closed</Badge>;
  return null;
}

/** The row's look: a closing-soon row is tinted (the spreadsheet's red row); a closed one is dimmed. */
const closingClass = (row: Application) => {
  const state = closingState(row);
  if (state === 'soon') return 'bg-destructive/10';
  if (state === 'closed') return 'text-muted-foreground';
  return undefined;
};

function Technologies({ row }: { row: Application }) {
  const names = row.technologies ?? [];
  if (names.length === 0) return null;
  return (
    <ul aria-label="Technologies" className="flex flex-wrap gap-1">
      {names.map((name) => (
        <li key={name}>
          <Badge variant="outline">{name}</Badge>
        </li>
      ))}
    </ul>
  );
}

/**
 * Starts the application (#446): the posting moves from `considering` to `drafting` (the server writes the history row),
 * the Postings list loses it, and the cover letter screen of that application opens.
 */
function useStartApplication(paths: PostingPaths) {
  const refresh = useRefreshList(applicationList.path);
  const navigate = useNavigate();
  return async (row: Application) => {
    try {
      await applicationApi.move(row, 'drafting');
    } catch (error) {
      toast.error(errorText(error, 'Could not start the application'));
      return;
    }
    await refresh();
    void navigate(paths.questions(row.id));
  };
}

function RowActions({
  row,
  paths,
  onDelete,
}: {
  row: Application;
  paths: PostingPaths;
  onDelete: Remove;
}) {
  const start = useStartApplication(paths);
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        aria-label={`Start application for ${row.companyName}`}
        onClick={() => void start(row)}
      >
        Start application
      </Button>
      <Button asChild variant="outline" size="sm">
        <ListItemLink to={paths.edit(row.id)} aria-label={`Edit ${row.companyName}`}>
          <EditIcon aria-hidden />
          Edit
        </ListItemLink>
      </Button>
      <DeleteApplication application={row} onDelete={onDelete} />
    </div>
  );
}

/** The phone view: one card per posting. */
function PostingCard({
  row,
  paths,
  onDelete,
}: {
  row: Application;
  paths: PostingPaths;
  onDelete: Remove;
}) {
  const link = postingLink(row);
  const titleId = `posting-${row.id}`;
  const salary = salaryText(row);
  return (
    <li aria-labelledby={titleId} className={cn('flex flex-col gap-2 p-4', closingClass(row))}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={titleId} className="text-body font-semibold wrap-anywhere break-keep">
          {row.companyName}
        </h3>
        <FitBadge row={row} />
      </div>
      {row.position ? (
        <p className="text-body-sm wrap-anywhere break-keep">{row.position}</p>
      ) : null}
      <p className="flex flex-wrap items-center gap-2 text-body-sm text-muted-foreground">
        {deadlineDayText(row)}
        <ClosingBadge row={row} />
      </p>
      {row.experience ? <p className="text-body-sm">{row.experience}</p> : null}
      <Technologies row={row} />
      {row.location ? <p className="text-body-sm text-muted-foreground">{row.location}</p> : null}
      {salary ? <p className="text-body-sm text-muted-foreground">{salary}</p> : null}
      {link ? (
        <div className="flex flex-wrap gap-x-4">
          <ExternalLink href={link}>
            Job posting <span className="sr-only">of {row.companyName}</span>
          </ExternalLink>
        </div>
      ) : null}
      <div className="pt-1">
        <RowActions row={row} paths={paths} onDelete={onDelete} />
      </div>
    </li>
  );
}

// The company and position columns stay in view while the table scrolls sideways (the spreadsheet's frozen columns).
const companyWidth = 'w-36 min-w-36 max-w-36';
const stickyCompany = cn('sticky left-0 z-10', companyWidth);
const stickyPosition = 'sticky left-36 z-10 w-44 min-w-44 max-w-44 shadow-[1px_0_0_var(--border)]';

// A sticky cell needs a solid background so scrolled cells do not show through; a closing-soon row keeps its tint.
const stickyBackground = (row: Application) =>
  closingState(row) === 'soon'
    ? 'bg-[color-mix(in_oklab,var(--destructive)_10%,var(--card))]'
    : 'bg-card';

function PostingTable({
  rows,
  paths,
  onDelete,
}: {
  rows: Application[];
  paths: PostingPaths;
  onDelete: Remove;
}) {
  return (
    <Table label="Job postings" className="min-w-[60rem]">
      <TableCaption className="sr-only">Job postings</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead className={cn(stickyCompany, 'bg-muted')}>Company</TableHead>
          <TableHead className={cn(stickyPosition, 'bg-muted')}>Position</TableHead>
          <TableHead>Fit</TableHead>
          <TableHead>Deadline</TableHead>
          <TableHead>Experience</TableHead>
          <TableHead>Technologies</TableHead>
          <TableHead>Location</TableHead>
          <TableHead>Salary</TableHead>
          <TableHead>Posting</TableHead>
          <TableHead className="min-w-28">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const link = postingLink(row);
          return (
            <TableRow key={row.id} className={closingClass(row)}>
              <TableCell
                className={cn(
                  stickyCompany,
                  stickyBackground(row),
                  'font-medium wrap-anywhere break-keep',
                )}
              >
                {row.companyName}
              </TableCell>
              <TableCell
                className={cn(stickyPosition, stickyBackground(row), 'wrap-anywhere break-keep')}
              >
                {row.position}
              </TableCell>
              <TableCell>
                <FitBadge row={row} />
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {deadlineDayText(row)} <ClosingBadge row={row} />
              </TableCell>
              <TableCell>{row.experience}</TableCell>
              <TableCell>
                <Technologies row={row} />
              </TableCell>
              <TableCell>{row.location}</TableCell>
              <TableCell>{salaryText(row)}</TableCell>
              <TableCell>
                {link ? (
                  <ExternalLink href={link}>
                    Open <span className="sr-only">posting of {row.companyName}</span>
                  </ExternalLink>
                ) : null}
              </TableCell>
              <TableCell className="min-w-28">
                <RowActions row={row} paths={paths} onDelete={onDelete} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** The sheet tabs with their counts, then the postings of the chosen tab as a table (wide) or cards (phone). */
function Postings({
  rows,
  paths,
  onDelete,
}: {
  rows: Application[];
  paths: PostingPaths;
  onDelete: Remove;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const tab: PostingTabId = postingTabs.find((item) => item.id === asked)?.id ?? 'all';
  const filters = filtersFromParams(params);
  // The tab counts follow the filters, so a count is what the tab will show.
  const filtered = applyFilters(rows, filters);
  const shown = filtered.filter((row) => inTab(row, tab));
  return (
    <div className="flex flex-col gap-4">
      <PostingFilterBar
        rows={rows}
        filters={filters}
        onChange={(next) =>
          setParams((current) => filtersToParams(next, current), { replace: true })
        }
      />
      <ToggleChips
        aria-label="Show one sheet"
        value={tab}
        onValueChange={(next) => {
          // Clicking the chosen chip clears it: that returns to All.
          setParams(
            (current) => {
              const copy = new URLSearchParams(current);
              if (next === '' || next === 'all') copy.delete('tab');
              else copy.set('tab', next);
              return copy;
            },
            { replace: true },
          );
        }}
        options={postingTabs.map((item) => ({
          value: item.id,
          label: `${item.label} ${String(filtered.filter((row) => inTab(row, item.id)).length)}`,
        }))}
      />
      {shown.length === 0 ? (
        <EmptyState icon={<Briefcase />} title="No postings in this sheet" />
      ) : wide ? (
        <PostingTable rows={shown} paths={paths} onDelete={onDelete} />
      ) : (
        <ItemUl label="Job postings">
          {shown.map((row) => (
            <PostingCard key={row.id} row={row} paths={paths} onDelete={onDelete} />
          ))}
        </ItemUl>
      )}
    </div>
  );
}

/** Where the other posting screens live: the spreadsheet import (#445) and the search notes (#442). */
type PostingLinks = { importTo: string; notesTo: string };

export function PostingList({ paths, links }: { paths: PostingPaths; links: PostingLinks }) {
  return (
    <ItemListPage<Application>
      list={postingList}
      tools={postingTools}
      title="Postings"
      noun="postings"
      addLabel="Add posting"
      addTo={paths.create}
      empty={{
        icon: <Briefcase />,
        title: 'No postings added yet',
        description: 'Choose Add posting and it will appear here by deadline.',
      }}
      deleteNoun="posting"
      deleteName={(row) => row.companyName}
      removeRow={(row) => applicationApi.remove(row.id)}
      extraActions={
        <>
          <Button asChild variant="outline">
            <Link to={links.importTo}>Import spreadsheet</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to={links.notesTo}>Search notes</Link>
          </Button>
        </>
      }
      renderRows={(rows, onDelete) => <Postings rows={rows} paths={paths} onDelete={onDelete} />}
    />
  );
}
