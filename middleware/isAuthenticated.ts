// Rejects a request without a valid token (401) and gives the payload to the route.

import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { TOKEN_ALGORITHM, tokenSecret } from "../config/jwt.ts";
import type { TokenPayloadInterface } from "../types/index.ts";
import { httpError } from "../types/httpError.ts";

const BEARER = "Bearer ";

export const isAuthenticated = (req: Request, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header?.startsWith(BEARER)) {
    res.status(httpError.Unauthorized).json({ error: "Token missing or invalid." });
    return;
  }

  try {
    // Pinning the algorithm blocks the "alg: none" and HS/RS confusion attacks.
    req.payload = jwt.verify(header.slice(BEARER.length), tokenSecret(), {
      algorithms: [TOKEN_ALGORITHM],
    }) as TokenPayloadInterface;
    next();
  } catch {
    // malformed, modified, expired or signed by someone else
    res.status(httpError.Unauthorized).json({ error: "Token missing or invalid." });
  }
};
