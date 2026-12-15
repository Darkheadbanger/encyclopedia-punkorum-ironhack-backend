// Cloudinary settings, in one place. The three values are read when used, not when
// imported, like the token secret in config/jwt.ts.
//
// Unlike TOKEN_SECRET they do not stop the server from starting: a deployment
// without them still serves the whole encyclopedia, only an upload fails.

// Cloudinary names its own keys in snake_case; these go straight into its config.
export const cloudinaryConfig = () => {
  const cloud_name = process.env.CLOUDINARY_CLOUD_NAME;
  const api_key = process.env.CLOUDINARY_API_KEY;
  const api_secret = process.env.CLOUDINARY_API_SECRET;

  if (!cloud_name || !api_key || !api_secret) {
    throw new Error("Cloudinary is not configured on this server.");
  }

  return { cloud_name, api_key, api_secret };
};

// Every picture lands in one folder, so the account stays readable.
export const CLOUDINARY_FOLDER = "encyclopedia-punkorum";
