import { Outlet } from 'react-router';

import { profileAreas } from './profile-areas';
import { ScrollableTabs } from './ui-local/scrollable-tabs';

// The Profile area (#293): one menu item, five tabs above the list, new and edit pages of each. Each tab is a link to
// the area's own address, and a tab is marked on its address and everything below it, so a reload and the back
// button keep it.

/** The tab bar, then the page of the current tab. Used as a layout route around the Profile pages. */
export function ProfileLayout() {
  return (
    <div className="flex flex-col gap-6">
      <ScrollableTabs label="Profile sections" items={profileAreas} />
      <Outlet />
    </div>
  );
}
