import { apiKey } from './lib/query';

// The Home page (#452): the owner's one-line introduction, self-introduction and resume, in Markdown. GET /api/home is
// public; PUT /api/home needs the sign-in (backend/src/routes/home.ts).

export type Home = {
  headline: string | null;
  introduction: string | null;
  resume: string | null;
  updatedAt: string | null;
};

export type HomeInput = Pick<Home, 'headline' | 'introduction' | 'resume'>;

export const homePath = '/api/home';
export const homeKey = apiKey(homePath);

/** The server's limits (backend/src/routes/home.ts); the form shows a counter against them. */
export const homeLimits = { headline: 200, introduction: 5000, resume: 50000 } as const;

export const isEmptyHome = (home: Home) => !home.headline && !home.introduction && !home.resume;
