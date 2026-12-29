# Dev Career Portfolio

A personal portfolio service for organizing my development career, projects and technical growth. There is one user (me); sign-in is the shared owner-only sign-in, and a read-only page can be shared by link.

## What and why

A career lives in many places: a resume, cover letters per job posting, project write-ups, certificates and interview notes. Dev Career Portfolio keeps one record of the careers, projects, skills, education and certificates, and builds the resume, cover letters and a shareable portfolio page from it, so each application starts from facts I already wrote down.

## Screenshots

Screenshots arrive with the screenshot work in [project-standards#1304](https://github.com/sirloinbh/project-standards/issues/1304).

## Demo

The app runs at `dev-career-portfolio.<root domain>` behind the shared owner-only sign-in, so there is no public demo of the app itself. Two read-only pages are public: the Home page at `/`, with my introduction and resume, and the shared page at `/share/<token>`. For a shared page I create a link that names the items to show, and anyone with the link can read only those items until I revoke it. To try the app, follow [Run](#run).

## Features

- **Profile:** careers, projects, education, skills and certificates, with attachments; earned certificates can be imported from Cert Manager.
- **Timeline and dashboard:** the career as a timeline, and a summary of the records and applications.
- **Applications:** job postings with eight hiring stages and a status history, cover letter questions and answers, interview notes, and the projects used for each application.
- **Application forms:** upload a PDF or an image of a form; a PDF's text is read on the server and can be corrected.
- **Resume:** a resume document built from the profile, with saved drafts and an AI-assisted draft.
- **Share and branding:** revocable share links to a read-only page, and my SNS and web links.
- **Level and backup:** a goal level page with sub-goals, and a JSON download and restore of all data ([format](docs/data-format.md)).
- **Read tools for shared-ai:** careers, projects, skills, education and certificates can be asked about through the shared AI service.

## Architecture

```text
browser (React + Vite + TypeScript)
   |  /api (JSON)
Express + Zod  --  pg  -->  PostgreSQL 17
   |                         (migrations in database/migrations)
   +--> shared-auth (owner-only sign-in)
   +--> shared-ai (AI draft, read tools)
   +--> Cert Manager (earned certificates, through shared-ai)
```

- `frontend/`: React 19, Vite and Tailwind, with the shared design system.
- `backend/`: Express 5 with Zod validation and plain SQL through `pg`.
- `database/`: forward-only SQL migrations.

## Technical highlights

- **Two public data routes.** The whole app is behind the sign-in; the only data served without it is `GET /api/share/:token` ([decision](docs/decisions/0001-portfolio-sharing-access.md)) and `GET /api/home` ([decision](docs/decisions/0002-public-home-page.md)). Both are read-only.
- **Tokens are never stored.** A share token is 32 random bytes, only its SHA-256 hash is saved, and a revoked link stops working at once.
- **Restore is all or nothing.** An import replaces all data in one transaction after a confirmation step, and any error leaves the data unchanged.

## Run

```powershell
Copy-Item .env.example .env   # change the password and set OWNER_USER_ID, then run
docker compose up --build -d
```

Open http://localhost:8108 . Data is stored in the `dev-career-portfolio-data` volume; `docker compose down -v` deletes it. The containers use the shared sign-in, so `shared-auth` must run and `OWNER_USER_ID` must be your user id there; Compose stops and names the variable when it is missing. For a local run without the sign-in, run `npm run dev` with `AUTH_DISABLED=1`; production refuses to start without the sign-in. Node versions, the command table, ports and the repo layout are in [CONTRIBUTING.md](CONTRIBUTING.md).
