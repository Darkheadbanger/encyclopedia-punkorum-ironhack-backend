// Teaches TypeScript that isAuthenticated puts a payload on the request.

import type { TokenPayloadInterface } from "./user.ts";

declare global {
  namespace Express {
    interface Request {
      payload?: TokenPayloadInterface;
    }
  }
}

export {};
