# Timetable Master

A browser game for academic managers. It tests memory, timetable logic, strategy and task management, in English or Vietnamese, and ends with a report card out of 100.

The game is `public/index.html`, one self-contained file. It runs on a Cloudflare Worker that also serves an admin page for one-time tester links.

## Rounds

Each round has two parts, and each part opens with its own explanation screen. No answers are marked during play; everything is scored and reviewed at the end.

1. **Memory:** a morning briefing, then the teachers' weekly schedules.
2. **Logic:** build the week's timetable, young learners first, then teens and adults.
3. **Strategy:** six situations with staff, parents and a growing centre.
4. **Management:** sort Tuesday's inbox, then hand each job to the right person.

All teachers, classes and events are examples for the game.

## Tester links and the admin page

- `/admin` is the admin page. Sign in with the admin password, type a tester's name and press **Create link**.
- Each tester gets an 8-character code and a link like `/?code=AB3K7QXP`. The link works once.
- When the tester finishes, they only see a thank-you message. Their full result is saved and shows on the admin page: score, rank, each skill, and every mistake. **Download CSV** exports the list.
- Before each part moves on, the game asks the player to confirm, so a misclick can't skip a part.
- On the site, the game opens only from a tester link. Without a code, the Start button stays off and a message asks for a link. To try the game yourself, create a tester for yourself and delete it afterwards.
- Opening `public/index.html` straight from a file (not through the Worker) is a preview: no code is needed, it shows the full report card, and nothing is saved.

Results are kept in a Durable Object (SQLite) inside the Worker, so no database needs to be set up.

## Deploy

1. Set the admin password once, as a secret. Either run `npx wrangler secret put ADMIN_PASSWORD`, or in the Cloudflare dashboard open the Worker, then **Settings > Variables and Secrets**, add a variable of type **Secret** named `ADMIN_PASSWORD`.
2. Deploy: `npm install -g wrangler` (or use `npx`), then `npx wrangler deploy` from this folder. If the Worker is connected to this GitHub repo, pushing to `main` deploys it.

Until the secret is set, the admin page answers that no password is set.

## Run locally

Put `ADMIN_PASSWORD="something"` in a `.dev.vars` file (it is ignored by git), then run `npx wrangler dev` and open `http://localhost:8787/admin`.
