# How RoamWise's AI assistants work together

RoamWise is run by one founder with several AI assistants: Claude, ChatGPT, Gemini and a few media tools. This page
says where each kind of information lives, which assistant can reach it, and how work passes from one to another
without anything being lost or done twice. It names no people and holds no secrets.

`AI-ROLES-AND-HANDOFF.md` stays the rulebook for code changes (rule 7: sign-in, payments, entitlement, Firestore
rules and deployment settings each get their own reviewed change). This page adds the data side.

## Who does what

| Assistant | Main job here | Never does |
|---|---|---|
| **ChatGPT** | Product and integration decisions, research, marketing copy, pictures and covers; **browser work** on other sites (sign-ups, forms, dashboard steps) | Merge to `main`, publish or send without the founder; type a password or a one-time code |
| **Claude** | Works in the repository: builds, tests, debugs, opens pull requests; reads the business records through connectors | Merge, deploy, send or pay without the founder's yes in that conversation |
| **Gemini** | Independent second opinion, and reading the founder's Google Drive files where they already live | Write to the repository or the live systems |
| **Media tools** (image, video, music) | Make assets from a brief | Publish; every post is approved by the founder |
| **Autopilot** (code, not a chat assistant) | Runs daily inside the Worker: people, books, compliance, reviews, checks | Anything on the blocked list below |

Roles are defaults, not walls. When two assistants disagree, production behaviour is kept and the disagreement goes
into the pull request (see `AI-ROLES-AND-HANDOFF.md`).

## Where things live, and who can reach them

| Store | What it holds | Who writes | How an assistant reads it |
|---|---|---|---|
| **GitHub repository** (public) | All code, tests and public documents | Assistants through pull requests; the founder merges | Any assistant can read it. Never commit costs, supplier rates, customer details or secrets |
| **Google Drive** (private) | The master business sheet, private rate books, signed agreements, media masters before release | The founder; an assistant only when asked in that conversation | Claude, ChatGPT and Gemini through the founder's own Drive connection, where it is switched on. Drive is the one private store all three can open |
| **Cloudflare D1 and KV** | Operations data: team, wallet records, counters, Autopilot state | Only the Worker | Claude through a read-only database connection. Other assistants read the Autopilot digest and the records files instead |
| **Cloudflare R2: records** | Plain files made for the long term: monthly books, the yearly chronicle, encrypted backups | Only the Worker and the weekly backup job | The founder downloads a file and hands it to an assistant |
| **Cloudflare R2: media** | Files people upload (designs, applications) | Only the Worker | Not handed to assistants in bulk |
| **Firebase (Firestore and sign-in)** | Accounts, partner listings, bookings | Only the signed-in site and the Worker, under `firestore.rules` | No assistant has a direct line in. Assistants see counts in the digest, never the records |
| **RoamWise connector (MCP)** | Public, read-only listings, villages, plans and quotes | Nobody: it is read-only | Works in Claude and ChatGPT without sign-in |

Two consequences:

1. **Anything all three assistants must see goes in Google Drive or in the repository.** Nothing else is reachable by all of them.
2. **Live customer data never goes to an assistant in bulk.** Assistants work from summaries, counts and the plain files Autopilot writes.

## How work passes between assistants

1. **Code:** a pull request. It records what changed, what was deliberately left alone, the tests run and their exact result, and what is still uncertain.
2. **Operations:** the Autopilot digest email and the files it writes to the records bucket (`books/`, `chronicle/`). They are plain text and JSON so any assistant, or a person in thirty years, can read them.
3. **Everything else:** one running handoff note in Google Drive. Each assistant adds a dated line when it finishes something another assistant will need: what it did, where the result is, what is still open. The founder owns the note; an assistant writes to it only when asked.

An assistant starting a task reads, in order: this page, `DOCS-INDEX.md`, the open pull requests, then the handoff note.

## Browser work

Steps that need someone at a website (applying to a partner programme, filling a form, clicking through a dashboard,
a one-time sign-in that connects two services) go to ChatGPT, which works in a browser. Each job is handed over as one
written brief: the goal, the exact steps, what to bring back, and where to stop.

- **The founder types every password and one-time code personally.** No assistant is given one.
- **A key or token made during the job goes straight from the provider's page into the secret store it is meant for.** It is never pasted into a chat, a document or this repository.
- **Creating an account, accepting terms, and anything that pays or moves money wait for the founder's yes at that step.**
- **What comes back is public detail only** (an account name, a tracking link, a folder name), added as a dated line in the handoff note. Claude then makes the matching code change through a pull request.

## Rules that hold for every assistant

- **Money, sign-in and publishing are done by fixed code or by the founder, never by a model.** `worker/lib/ai-autopilot-policy.js` blocks model-driven transfers, refunds, payouts, supplier orders, expense payments, unverified offers, key changes and production deploys.
- **No secrets, passwords, keys or customer details in any prompt,** and none in this repository.
- **Free allowances first.** The live answers run on free daily allowances; a paid model is used only where the founder has switched it on and set a limit.
- **Outreach and posts are prepared, not sent.** The founder approves each one.
- **A model's answer is a draft.** Facts shown to travellers come from verified records, not from what a model remembers.

## Keeping the model list current

`worker/lib/model-register.mjs` is the dated list of current, older and retired models for text, images, video and
music. Autopilot asks for a re-check when the list is more than five weeks old, and immediately if the code still
names a retired model. A test fails when the code names a model the list does not know. Updating the list changes no
behaviour and no cost; changing which model a path uses is a separate, deliberate change.

## Backups

Every Sunday the weekly job exports Firestore, the durable KV records and the D1 database, encrypts them, keeps one
copy in GitHub for 90 days and one in the private records bucket, then proves the file opens again.
Autopilot checks daily that a fresh backup is there. Restore steps: `tools/backup/RESTORE.md`.

Backups are kept small on purpose: a fixed number of database copies (weekly for 13 weeks, monthly for two years,
yearly after that), an early notice when stored files pass 15% of the free allowance, and second homes that copy only
what is new (a git mirror for the site code; Google Drive, encrypted, for uploaded and record files). All packing and
copying runs on GitHub's runners; the Worker only lists names and sizes.

### Open decisions (founder)

1. **Switching the two second homes on.** Both jobs exist and stay off until their secrets are saved (`tools/backup/RESTORE.md`). Until then, uploaded files and the site code each exist in one place.
2. **Which paths move to newer models.** The older models still named in the code are listed in `KEPT_OLD` in the model list, each with the reason it was kept.
3. **Who keeps the handoff note.** It works only if every assistant is asked to write to the same one.
