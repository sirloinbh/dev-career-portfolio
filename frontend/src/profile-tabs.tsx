import { generatePath, Navigate, Outlet, useLocation, useParams } from 'react-router';

import { NavTabs } from './components/nav-tabs/nav-tabs';
import { profilePages } from './profile-pages';

// The Profile area (#293): one menu item, five tabs above the list, new and edit pages of each. The tab of the
// current page is marked by its address, so a reload and the back button keep it.

const tabs = [
  { to: profilePages.educations, label: 'Education' },
  { to: profilePages.careers, label: 'Career' },
  { to: profilePages.projects, label: 'Projects' },
  { to: profilePages.skills, label: 'Skills' },
  { to: profilePages.certifications, label: 'Certifications' },
];

/** The tab bar, then the page of the current tab. Used as a layout route around the Profile pages. */
export function ProfileLayout() {
  return (
    <div className="flex flex-col gap-6">
      <NavTabs label="Profile sections" items={tabs} />
      <Outlet />
    </div>
  );
}

/** Sends an old address to its new one, keeping the id, the search and the hash (`?q=`, `#...`). */
export function RedirectTo({ to }: { to: string }) {
  const params = useParams();
  const { search, hash } = useLocation();
  return <Navigate to={`${generatePath(to, params)}${search}${hash}`} replace />;
}
