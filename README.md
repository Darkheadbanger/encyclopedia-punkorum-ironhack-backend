# Encyclopedia Punkorum — Back end

The REST API of [Encyclopedia Punkorum](https://github.com/Darkheadbanger/encylopedia-punkorum-ironhack),
a collaborative encyclopedia of punk bands. Built with **Express 5**, **MongoDB** and
**Mongoose**, in TypeScript.

**Live site:** https://encyclopediapunkorum.netlify.app (the API is hosted on Render)

## Tech stack

| Part | Tools |
|---|---|
| Server | Node.js (>= 22.18), Express 5, TypeScript |
| Database | MongoDB Atlas, Mongoose 9 |
| Authentication | JSON Web Token (jsonwebtoken), bcryptjs |
| Security | cors, express-rate-limit |
| Pictures | multer (kept in memory), Cloudinary |
| Logging | morgan (one line per request, silent during the tests) |
| Tests | Vitest, Supertest, mongodb-memory-server |
| External data | MusicBrainz API, called only by the seeding scripts |
| Hosting | Render |

## Run it locally

```bash
npm install
cp .env.example .env   # then fill in the values
npm run dev            # http://localhost:3001, restarts on file changes
```

Then start the front end (`npm run dev` in the other repository, port 5173).

| Script | What it does |
|---|---|
| `npm start` | Starts the API |
| `npm run dev` | Same, restarts on file changes |
| `npm run test:run` | Runs all the tests once |
| `npm test` | Tests in watch mode |
| `npm run typecheck` | TypeScript check, emits nothing |
| `npm run transferFakeDbToMongoDB` | **Empties** the bands collection, then loads `db.json` into it |
| `npm run importMusicBrainzBandsToMongoDB` | Adds bands from MusicBrainz (only the missing ones, never overwrites), with each sleeve put on Cloudinary |
| `npm run backfill-art` | Finds artwork for bands that have none, and puts it on Cloudinary |
| `npm run migrate-images` | Moves the picture of one band, or of all of them, onto Cloudinary. Writes nothing without `--write` |

Node runs the `.ts` files directly by stripping the types: there is no build step and no
`dist/` folder. That is why imports keep their `.ts` extension.

## Configuration

Copy `.env.example` to `.env`. The `.env` file is **never committed** (it is in `.gitignore`).

| Variable | Role |
|---|---|
| `MONGODB_URI` | MongoDB connection string (Atlas in production) |
| `TOKEN_SECRET` | Secret used to sign the JWTs: a long random string |
| `FRONTEND_URL` | The only website allowed to call the API (CORS). Default `http://localhost:5173` |
| `PORT` | Server port. Default `3001`; Render provides it |
| `MB_USER_AGENT` | How the app identifies itself to MusicBrainz |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary account that stores the uploaded pictures |
| `CLOUDINARY_API_KEY` | Cloudinary key |
| `CLOUDINARY_API_SECRET` | Cloudinary secret |

The server **refuses to start** if `TOKEN_SECRET` is missing or MongoDB does not answer:
better a server that fails loudly at startup than one that answers 500 to every request.

The three Cloudinary variables are the exception: they are read only when a picture is
uploaded. A deployment without them serves the whole encyclopedia as usual, and only
`POST /upload` answers an error — losing the upload is not a reason to lose the site.

## Data model

Three collections. Diagram: [dbdiagram.io](https://dbdiagram.io/d/Encyclopedia-Punkorum-ERD-6b07478d65147998020ca9f2)

| Model | Main fields | Notes |
|---|---|---|
| **User** | `email` (unique), `password`, `username`, `role` (`member` or `admin`) | The password is hashed with bcrypt in a `pre("save")` hook, and never sent back in a response. `role` defaults to `member` and is never set by signup: an admin is named directly in the database |
| **Band** | `name`, `country`, `status`, `formed`, `genre[]`, `albums[]`, `members[]`, `source`, `musicBrainzId`... | Albums and members are **embedded** sub-documents: they are never read without their band |
| **Review** | `content`, `rating` (1 to 5), `author` → User, `band` → Band | Its own collection, with two references: a review is also read on its own (latest reviews) |

Relations: a user writes many reviews, a band receives many reviews (one-to-many),
but **one member writes at most one review per band** — a unique index on
`{ band, author }` enforces it in Mongo, not in the controller, so two requests
arriving at the same instant cannot slip through.
Deleting a band also deletes its reviews.

**Validation lives in the schemas** (`required`, `minlength`, `maxlength`, `match`, custom
validators for the years and the rating). No route can save an invalid document, even
one that forgot to check. All models return `id` instead of Mongo's `_id`.

One rule crosses two fields: a band whose `status` is `Active` cannot also carry a
`disbanded` year. A `pre("validate")` hook catches it on a creation and a
`pre("findOneAndUpdate")` hook catches it on an edit, because `findByIdAndUpdate` does
not run the document hooks. Either way the API answers `400` with the message, so the
contradiction can never reach the database.

## API routes

`🔒` = requires a token (`Authorization: Bearer <token>`).

### Authentication — `/auth`

| Method | Path | What it does |
|---|---|---|
| `POST` | `/auth/signup` | Creates an account. `201`, `400` if invalid or email already used |
| `POST` | `/auth/login` | Returns `{ authToken }` (valid 7 days). `401` if wrong email or password |
| `GET` | `/auth/verify` 🔒 | Returns the logged-in user, read from the database. `401` if the token is invalid or the account no longer exists |

### Bands — `/bands`

| Method | Path | What it does |
|---|---|---|
| `GET` | `/bands` | All bands, newest first |
| `GET` | `/bands/:id` | One band. `404` if unknown |
| `POST` | `/bands` 🔒 | Creates a band. `201`, `400` if invalid |
| `PUT` | `/bands/:id` 🔒 | Updates a band (validated). **`403` if the band is not yours and you are not an admin**. `404` if unknown |
| `DELETE` | `/bands/:id` 🔒 | Deletes a band and its reviews. **`403` if the band is not yours and you are not an admin**. `204` |

**Who may change a band:** the member who created it (`createdBy`), or an admin. The bands
of the initial data have no `createdBy`, so only an admin can change those. The role is
read from the database on every write and never taken from the token: a token lives seven
days, so a demotion would otherwise take a week to take effect.

The server owns `id`, `source`, `musicBrainzId`, `createdBy` and the timestamps: they are
removed from the request body if a client sends them, along with any key whose name
starts with `$`. Such a key is a Mongo operator rather than a field, so a body like
`{ "$set": { "createdBy": "..." } }` would otherwise slip past the five names above and
reach the update untouched. A band is never imported through the API: MusicBrainz is only
used by the seeding scripts listed below.

### Reviews — `/reviews`

| Method | Path | What it does |
|---|---|---|
| `GET` | `/reviews` | All reviews, newest first. `?band=<id>` for one band's reviews |
| `GET` | `/reviews/:id` | One review. `404` if unknown |
| `POST` | `/reviews` 🔒 | Creates a review. The author is taken from the token, never from the body. **`409` if you have already reviewed that band** |
| `PUT` | `/reviews/:id` 🔒 | Updates a review. **`403` if you are not its author** |
| `DELETE` | `/reviews/:id` 🔒 | Deletes a review. **`403` if you are not its author**. `204` |

### Pictures — `/upload`

| Method | Path | What it does |
|---|---|---|
| `POST` | `/upload` 🔒 | Sends one picture to Cloudinary and returns `{ imageUrl }`. `201`, `400` if the file is not a JPG/PNG/WEBP or if no file was sent, **`413` over 2 MB** |

The file travels as `multipart/form-data` in a field named `image`. The route answers a
URL, not a picture: the band keeps a `string` in its `image` field. Every band now points
at Cloudinary, but the field never stopped being a plain string, so an older value — a
local path such as `/images/wire.jpg`, or a Cover Art Archive address — still displays
exactly the same way. `isAuthenticated` runs **before** multer, so a stranger's file is
refused before a single byte of it is read.

One limit worth knowing: nothing ever deletes a picture from Cloudinary. Removing a band,
or giving it a new photo, leaves the previous file on the account.

`401` means "who are you?" (no valid token). `403` means "I know who you are, but this is
not yours".

## Error handling

Controllers do not build error responses themselves. Express 5 forwards any error thrown
in an async handler to **one error-handling middleware** at the end of `app.ts`, which
turns it into the right status:

| Error | Status |
|---|---|
| Mongoose validation error | `400` with the first validation message |
| Wrong type in the body, invalid JSON | `400` |
| Email already used (unique index) | `400` |
| Second review by the same member on the same band | `409` with a message pointing to Edit |
| Unknown id, unknown route | `404` |
| Body larger than 100 kB | `413` |
| Uploaded picture larger than 2 MB | `413` |
| Uploaded file that is not a JPG, a PNG or a WEBP | `400` |
| MusicBrainz unreachable | `502` |
| Anything else | `500`, logged on the server, generic message to the client |

## Security

| What | Why |
|---|---|
| Passwords hashed with bcrypt (10 salt rounds) | A stolen database does not reveal passwords |
| JWT signed with HS256, algorithm pinned on verification | Blocks the `alg: none` and algorithm-confusion attacks |
| Token checked against the database on `/auth/verify` | A deleted account cannot stay logged in |
| Author-or-admin check on band edit/delete (`403`) | Nobody can change a band they did not create |
| Author check on review edit/delete (`403`) | Nobody can change someone else's review |
| Unique index `{ band, author }` on Review (`409`) | One review per member and per band: nobody can carry a band's average alone |
| Role read from the database on every write | A token lives 7 days, so a demotion takes effect at once |
| `role` never read from the request body | Nobody can sign themselves up as an admin |
| CORS limited to `FRONTEND_URL` | Other websites cannot call the API from a visitor's browser |
| Rate limit: 100 requests per minute per IP | A script cannot hammer the server |
| Body limit: 100 kB | Huge payloads are refused |
| Upload reserved to members, checked before multer reads the file | An anonymous visitor cannot fill the Cloudinary account |
| Upload limited to 2 MB and to one single file | A big file cannot be used to exhaust the server's memory |
| Upload limited to JPG, PNG and WEBP, read from the content type | An `.exe` renamed `.jpg` is still refused |
| Pictures kept in memory, never written to the server's disk | Nothing executable is ever stored next to the code |
| Secrets only in environment variables | Nothing secret is committed |
| MusicBrainz only called by the seeding scripts | No visitor can trigger a call to a third party |

## Project structure

```
app.ts            Builds the Express app (middlewares, routes, error handler) without starting it
server.ts         Connects to MongoDB, then starts the app and shuts down cleanly
config/           Token algorithm and secret (jwt.ts), Cloudinary account (cloudinary.ts)
db/               MongoDB connection, strict type checking for Mongoose
models/           User, Band, Review (Mongoose schemas)
routes/           URL → controller, and which routes are protected
controllers/      What each route does (auth, bands, reviews)
middleware/       isAuthenticated: checks the JWT
services/         MusicBrainz client and Cloudinary upload: the only two files that talk to the outside
types/            Shared TypeScript types
transferFakeDbToMongoDB.ts, importMusicBrainzBandsToMongoDB.ts, backfill-art.ts Scripts to fill the database
migrateImagesToCloudinary.ts Moves existing pictures onto Cloudinary, one band or all of them
db.json           Source data for transferFakeDbToMongoDB.ts. The API never reads it
```

`app.ts` and `server.ts` are split so the tests can import the app without opening a port.

**The pictures have been moved to Cloudinary.** The migration was run on the production
database and every band was moved, so `image` holds a Cloudinary URL everywhere today.

It was never required. `image` is a string and stays one, so a band pointing at
`/images/wire.jpg`, a band pointing at the Cover Art Archive and a band pointing at
Cloudinary all display the same way; the goal was only to end up with every picture in one
place. `npm run migrate-images` asks to be told twice — a band by name and `--write` —
skips a band already on Cloudinary, never deletes the file in the front end's
`public/images`, and prints the old value of every band it changes so one line puts it
back. Those files are deliberately kept: they are what a rollback reads from.

```bash
npm run migrate-images -- --band "Speed"           # says what it would do, writes nothing
npm run migrate-images -- --band "Speed" --write   # one band, for real
```

## Tests

```bash
npm run test:run
```

313 tests with Vitest and Supertest. They run against an **in-memory MongoDB**
(mongodb-memory-server), so they never touch the real database, and MusicBrainz is
replaced by a fake client. They cover every route, the models' validation, the
authentication middleware, the JWT configuration and the error handler. Cloudinary is
replaced the same way: `createApp()` takes the upload function as an option, so the tests
run the real route, the real token check and the real multer against a stand-in written
by hand — no network, and no spy on the code under test.

## Deployment

- API on **Render**. Environment variables are set in the Render dashboard. The free plan
  sleeps when unused: the first request can take up to a minute.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` must be set on
  Render too, otherwise `POST /upload` answers `500`. They are read when an upload happens,
  not at startup, so a deployment without them still serves the whole encyclopedia.
- **Deploy the API before the front end.** The front end's file field posts to `/upload`:
  if it ships first, that call returns `404` and adding a band with a photo fails. Once the
  API is deployed, `POST /upload` with no token answers `401` instead of `404` — that is the
  check that it is live.
- Database on **MongoDB Atlas**.
- `FRONTEND_URL` is set to the Netlify address, otherwise the browser blocks every request.
- `app.set("trust proxy", 1)` so the rate limit sees each visitor's real IP behind
  Render's load balancer.

## Author

David Bouhaben — Ironhack Web Development bootcamp (MERN), 2026.
