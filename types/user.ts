// The types of a user account.

// An admin can change every band; a member only the bands they created.
export type UserRole = "member" | "admin";

export interface UserInterface {
  email: string;
  password: string; // always the bcrypt hash, never the plaintext password
  username: string;
  role: UserRole;
}

// What a client is allowed to see of an account: everything but the password.
export type PublicUser = Omit<UserInterface, "password"> & { id: string };

// What the JWT carries. A JWT is not encrypted: anyone can read its contents. So
// nothing sensitive goes in here, and never the password.
export interface TokenPayloadInterface {
  id: string;
  email: string;
  username: string;
}
