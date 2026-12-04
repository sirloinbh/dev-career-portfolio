# Work experience totals come from the server (#355)

The whole-months rule had two copies (`frontend/src/experience.ts` and `backend/src/usage-period.ts`). Now `backend/src/usage-period.ts` is the only one: it also has `experienceOf`, and `GET /api/careers` returns `{ careers, today, experience: { workMonths, internMonths } }` (the server's date, so the device date is no longer used for this). `careers.tsx` displays the returned numbers and keeps `monthsText`; the calculation and its tests moved from `frontend/src/experience*.ts` to `backend/test/usage-period.test.ts`. The two career-list tests serve the totals instead of faking the clock.

Skills already showed the server's `usedMonths`; nothing changed there.
