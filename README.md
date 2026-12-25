# ValetFlow

| Folder | What it is |
| --- | --- |
| `app/` | The mobile app for customers and drivers (Expo). The signed-in person's role decides the screens |
| `web/` | Dashboards for admins and customer care, and the public ticket page `/t/<card code>` (Next.js) |
| `supabase/` | Database migrations, access rules, email templates and database checks |

## Run it

```bash
cd web && npm install && cp .env.example .env.local   # fill in the values
npm run dev

cd app && npm install && npx expo start
```

The app connects to the Supabase project in `app/src/config.ts`.

## Before merging

```bash
supabase/tests/run.sh            # database rules (needs Postgres 15+, not as root)
cd web && npx next build
cd app && npm run typecheck
```

## Settings on each Supabase project

`supabase/config.toml` only applies to a local copy. Set the same values on every hosted project, under Authentication:

- Passwords: at least 8 characters, letters and digits required.
- Email codes: 6 digits, valid for 600 seconds; confirm email is on.
- Email templates "Confirm signup", "Magic link" and "Change email address": the content of `supabase/templates/code.html`. The default templates send a link, which the app can't use.
- Custom SMTP, so codes are sent reliably.

The web server also needs its own SMTP values for staff temporary passwords (`web/.env.example`). Without them, or if sending fails, the password is shown on screen instead.
