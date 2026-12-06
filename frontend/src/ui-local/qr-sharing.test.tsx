import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { QrImage, QrSharingButton } from './qr-sharing';

const url = 'https://example.com/share/abc';

test('the QR image is an SVG with dark squares and a quiet zone, and differs per link', () => {
  const first = render(<QrImage text={url} label="QR" />);
  const svg = screen.getByRole('img', { name: 'QR' });
  expect(svg.querySelector('path')?.getAttribute('d')).toMatch(/^M\d+ \d+h1v1h-1z/);
  // The first dark module is the finder pattern: it starts at the quiet zone (4), not at 0.
  expect(svg.querySelector('path')?.getAttribute('d')).toMatch(/^M4 4h1v1h-1z/);
  const before = svg.innerHTML;
  first.unmount();
  render(<QrImage text={`${url}-other`} label="QR" />);
  expect(screen.getByRole('img', { name: 'QR' }).innerHTML).not.toBe(before);
});

test('the button opens a dialog with the code and it closes with Escape', async () => {
  const user = userEvent.setup();
  render(<QrSharingButton url={url} title="Share link" />);
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'QR code' }));
  expect(screen.getByRole('dialog', { name: 'Share link' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'QR code of the share link' })).toBeTruthy();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
});
