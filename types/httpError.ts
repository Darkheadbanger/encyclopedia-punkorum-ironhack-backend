// The HTTP error codes this project uses, by name: write httpError.NotFound
// instead of 404, so the code says what the problem is.

export interface HttpErrorInterface {
  BadRequest: 400;
  Unauthorized: 401;
  Forbidden: 403;
  NotFound: 404;
  Conflict: 409;
  PayloadTooLarge: 413;
  InternalServerError: 500;
  BadGateway: 502;
  ServiceUnavailable: 503;
}

export const httpError: HttpErrorInterface = {
  BadRequest: 400,
  Unauthorized: 401,
  Forbidden: 403,
  NotFound: 404,
  Conflict: 409,
  PayloadTooLarge: 413,
  InternalServerError: 500,
  BadGateway: 502,
  ServiceUnavailable: 503,
};
