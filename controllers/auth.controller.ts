// Signup, login and token check. The password is hashed in the User model.

import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.model.ts";
import { TOKEN_ALGORITHM, TOKEN_EXPIRES_IN, tokenSecret } from "../config/jwt.ts";
import type { TokenPayloadInterface } from "../types/index.ts";
import { httpError } from "../types/httpError.ts";
import { httpSuccess } from "../types/httpSuccess.ts";

// Same message for a wrong email or a wrong password: no one can guess which accounts exist.
const REJECTED = { error: "Incorrect email or password." };

export const signup = async (req: Request, res: Response) => {
  const { email, password, username } = req.body ?? {};
  // Only these three fields: a client must not be able to set anything else.
  const user = await User.create({ email, password, username });
  res.status(httpSuccess.Created).json(user); // toJSON strips the password hash
};

export const login = async (req: Request, res: Response) => {
  const { email, password } = req.body ?? {};

  if (typeof email !== "string" || typeof password !== "string") {
    res.status(httpError.Unauthorized).json(REJECTED);
    return;
  }

  // trim() as well as toLowerCase(): the schema trims on save, so an email pasted
  // with a space around it would never match what is stored.
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    res.status(httpError.Unauthorized).json(REJECTED);
    return;
  }

  const payload: TokenPayloadInterface = {
    id: user.id,
    email: user.email,
    username: user.username,
  };

  res.json({
    authToken: jwt.sign(payload, tokenSecret(), {
      algorithm: TOKEN_ALGORITHM,
      expiresIn: TOKEN_EXPIRES_IN,
    }),
  });
};

// GET /auth/verify, after isAuthenticated. A valid token does not prove that the
// account still exists, so the user is read again from the database.
export const verify = async (req: Request, res: Response) => {
  const user = await User.findById(req.payload!.id);
  if (!user) {
    res.status(httpError.Unauthorized).json({ error: "Token missing or invalid." });
    return;
  }

  res.json(user);
};
