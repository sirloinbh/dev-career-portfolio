import { requestForm, requestJson } from './lib/api';
import { apiKey, useApiQuery } from './lib/query';

// Application forms the owner uploads on the Resume screen (#301): API calls. The section is in
// application-form-upload.tsx.

export type ApplicationFormFile = {
  id: number;
  applicationId: number | null;
  filename: string;
  contentType: string;
  sizeBytes: number;
  extractedText: string;
  createdAt: string;
  updatedAt: string;
};

export const applicationFormsPath = '/api/application-forms';

export const applicationFormFileUrl = (id: number) => `${applicationFormsPath}/${String(id)}/file`;

/** The server keeps at most this many characters of a form's text. */
export const maxFormTextChars = 50000;

export const applicationFormApi = {
  upload: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return requestForm<{ applicationForm: ApplicationFormFile }>(applicationFormsPath, form);
  },
  saveText: (id: number, extractedText: string) =>
    requestJson<{ applicationForm: ApplicationFormFile }>(`${applicationFormsPath}/${String(id)}`, {
      method: 'PUT',
      body: { extractedText },
    }),
  /** Links the form to an application (or clears the link) and keeps its saved text. */
  link: (id: number, extractedText: string, applicationId: number | null) =>
    requestJson<{ applicationForm: ApplicationFormFile }>(`${applicationFormsPath}/${String(id)}`, {
      method: 'PUT',
      body: { extractedText, applicationId },
    }),
  remove: (id: number) =>
    requestJson<undefined>(`${applicationFormsPath}/${String(id)}`, { method: 'DELETE' }),
};

export function useApplicationForms() {
  return useApiQuery<{ applicationForms: ApplicationFormFile[] }>(
    apiKey(applicationFormsPath),
    applicationFormsPath,
  );
}
