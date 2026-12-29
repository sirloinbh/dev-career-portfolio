import { expect, test } from './support/overflow';

// #534: a list search shows the text in the URL. When the router updated it inside a React transition, the box was
// reset between keys: Korean composition broke apart and fast typing lost letters. jsdom cannot show this, so the
// composition goes through Chrome's own input method interface. The list is a stub: nothing is written to the database.
const postings = Array.from({ length: 200 }, (_, index) => ({
  id: index + 1,
  companyName: `Company ${String(index)}`,
  position: 'Backend engineer',
  status: 'considering',
  postingUrl: null,
  deadline: null,
  memo: null,
}));

/** The keys of 구름데이터: what the composition shows after each key, then the finished syllable. */
const syllables: { steps: string[]; done: string }[] = [
  { steps: ['ㄱ', '구', '굴'], done: '구' },
  { steps: ['르', '름'], done: '름' },
  { steps: ['ㄷ', '데', '뎅'], done: '데' },
  { steps: ['이'], done: '이' },
  { steps: ['ㅌ', '터'], done: '터' },
];

test('a list search keeps every Korean syllable and every fast key', async ({ page }) => {
  await page.route('**/api/applications', (route) =>
    route.fulfill({ json: { applications: postings } }),
  );
  await page.goto('/postings');
  const search = page.getByRole('searchbox', { name: 'Search', exact: true });
  await search.click();
  const client = await page.context().newCDPSession(page);
  for (const { steps, done } of syllables) {
    for (const text of steps) {
      await client.send('Input.imeSetComposition', {
        text,
        selectionStart: text.length,
        selectionEnd: text.length,
      });
    }
    await client.send('Input.insertText', { text: done });
  }
  await expect(search).toHaveValue('구름데이터');
  await expect(page).toHaveURL(/[?&]q=/);

  await search.fill('');
  await search.pressSequentially('company 199 backend');
  await expect(search).toHaveValue('company 199 backend');
});
