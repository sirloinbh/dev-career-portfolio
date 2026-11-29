import { useState } from 'react';

import { certificationApi, certificationList, importResultText } from './certification-data';
import { Button } from './components/ui/button';
import { Notice } from './components/ui/notice';
import { DownloadIcon } from './lib/icons';
import { errorText, useNotice } from './lib/use-notice';
import { useRefreshList } from './list-query';

// The import button of the Certifications list (#297): copies the earned certifications of Cert Manager. Ones already
// imported are updated, never duplicated, and certifications typed in by hand are not touched.

export function CertManagerImport() {
  const refresh = useRefreshList(certificationList.path);
  const { notice, status, error, clear } = useNotice();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const run = async () => {
    clear();
    setFailed(false);
    setBusy(true);
    try {
      const { import: result } = await certificationApi.importFromCertManager();
      await refresh();
      status(importResultText(result));
    } catch (caught) {
      setFailed(true);
      error(`Could not import from Cert Manager. ${errorText(caught)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="cert-manager-import-title" className="flex max-w-2xl flex-col gap-2">
      <p id="cert-manager-import-title" className="text-body font-semibold">
        Cert Manager
      </p>
      <p className="text-caption break-keep text-muted-foreground">
        Copy the certifications you earned in Cert Manager. Ones you typed in here are not changed.
        Imported ones keep your notes and files, and a second import updates them instead of adding
        copies.
      </p>
      <div>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void run()}>
          <DownloadIcon aria-hidden />
          {busy ? 'Importing…' : failed ? 'Try again' : 'Import from Cert Manager'}
        </Button>
      </div>
      <Notice notice={notice} />
    </section>
  );
}
