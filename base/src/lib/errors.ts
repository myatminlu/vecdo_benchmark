export class HttpError extends Error {
  constructor(public readonly statusCode: number, message: string, public readonly code = 'error') {
    super(message);
  }
}

export const notFound = (what = 'not found') => new HttpError(404, what, 'not_found');
export const badRequest = (what: string) => new HttpError(400, what, 'bad_request');
export const forbidden = (what = 'forbidden') => new HttpError(403, what, 'forbidden');
export const conflict = (what: string) => new HttpError(409, what, 'conflict');
