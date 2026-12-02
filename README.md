# AI Home Maintenance Assistant (AHMA)

AHMA is a web application for homeowners. A homeowner keeps a list of the appliances in a home, asks an
AI service to diagnose a malfunction, schedules maintenance tasks and records completed services.

CEN 4010 Software Engineering 1, Fall 2026, Team 1, Florida International University

## 1. Contents

1. [What AHMA is](#ai-home-maintenance-assistant-ahma)
2. [Use cases](#2-use-cases)
3. [Prerequisites](#3-prerequisites)
4. [Install and run](#4-install-and-run-macos-windows-linux)
5. [Demo accounts](#5-demo-accounts)
6. [AI modes: stub and live](#6-ai-modes-stub-and-live)
7. [Reset the data and run the tests](#7-reset-the-data-and-run-the-tests)
8. [Architecture](#8-architecture)
9. [Defaults that are not in the design documents](#9-defaults-that-are-not-in-the-design-documents)
10. [Differences from the Design Document](#10-differences-from-the-design-document)

## 2. Use cases

Implemented (seven use cases):

| ID | Use case | Where to start in the app |
| --- | --- | --- |
| AHMA-01 | Register Personal Account | Login screen, Create Account |
| AHMA-02 | Log In | Login screen (the start screen) |
| AHMA-03 | Log Out | Account menu, or Log Out in the navigation bar or the mobile menu |
| AHMA-04 | Add Appliance | Dashboard, Add Appliance |
| AHMA-05 | Diagnose Appliance Malfunction | Dashboard, Diagnose Appliance |
| AHMA-06 | Create Maintenance Schedule | Maintenance Schedule, Create Schedule |
| AHMA-07 | Record Completed Service | Maintenance Schedule, Record Service (and Record Repair) |

Not implemented (outside the scope of this version): identifying an appliance from a photo (AHMA-08), maintenance
reminders, document storage, the three dashboards (upcoming maintenance, completed services, appliance status),
report export, two-factor verification (the registration choice is only stored), notification preferences, and the
inactivity timeout with its warning. There is also no password reset, no profile editing, no administrator, and no
editing or deleting of appliances, tasks or service records.

## 3. Prerequisites

Install these first. The versions in the table are the ones this repository was built and tested with; newer
patch and minor versions should work.

**Where it was tested:** the build and all the automated tests ran on Ubuntu 24.04 (Linux) with Chromium. The macOS
and Windows steps below were written for those systems but were not run on them.

| Software | Tested version | Notes |
| --- | --- | --- |
| Node.js | 22.23.4 (npm 10.9.9) | Node.js 22 or later is required. |
| Python | 3.13.18 | Python 3.10 or later. Used by the AI service. |
| PostgreSQL | 16.15 | Server and the `psql` client. |
| Git | 2.43.0 | To clone the repository. |
| A browser | Chromium 1243 (Playwright 1.63.0) | The app targets current Chrome, Firefox, Safari and Edge. |

Main libraries (exact versions are in the committed lock file `package-lock.json` and in `ai-service/requirements.txt`):
React 19.3.1, React Router 7.18.7, Vite 8.4.1, TypeScript 7.0.2, Express 5.3.0, pg 8.23.1, multer 2.5.0,
express-rate-limit 8.7.5, cookie-parser 1.4.7, tsx 4.23.15, dotenv 18.0.10, pngjs 7.0.0, jpeg-js 0.4.4,
Vitest 5.1.2, Supertest 7.3.2, Playwright 1.63.0, axe-core for Playwright 4.14.1, and the Anthropic Python SDK
2.16.0 (live AI mode only). No dependency needs a C/C++ compiler: passwords use Node's built-in `scrypt`, and
images are decoded with pure-JavaScript libraries.

## 4. Install and run (macOS, Windows, Linux)

The scripts are written in Node.js, so the same commands work on all three systems. Use Terminal on macOS and
Linux, and PowerShell or Command Prompt on Windows.

### Step 1. Install the prerequisites

- **macOS** (with [Homebrew](https://brew.sh)): `brew install node python postgresql@16 git`, then
  `brew services start postgresql@16`. Check that `node --version` shows 22 or later. Homebrew does not put
  `postgresql@16` on the PATH: if `psql` is not found, run it as `"$(brew --prefix postgresql@16)/bin/psql"`.
- **Windows**: install Node.js 22 LTS from <https://nodejs.org>, Python 3.13 from <https://www.python.org>
  (select "Add python.exe to PATH"), PostgreSQL 16 from <https://www.postgresql.org/download/windows/> (remember the
  password you give the `postgres` user; add `C:\Program Files\PostgreSQL\16\bin` to PATH to use `psql`), and Git
  from <https://git-scm.com>.
- **Linux** (Ubuntu/Debian): `sudo apt install nodejs npm python3 python3-venv postgresql git` (use the NodeSource
  packages if your distribution has a Node.js older than 22), then `sudo systemctl start postgresql`.

### Step 2. Get the code

```
git clone https://github.com/Pabloz2004/AHMA.git
cd AHMA
```

### Step 3. Install everything

```
npm run setup
```

This installs the Node.js packages, creates the Python environment `ai-service/.venv` with its packages, and
creates `.env` from `.env.example` (with a random secret for signing the session cookie) when `.env` is missing.
To create the Python environment, `npm run setup` looks for Python 3.10 or later as `python3`, then `python` on macOS
and Linux, and as `py -3`, then `python`, then `python3` on Windows. If none of them is found, it stops and says so.

### Step 4. Create the database user and the two databases

AHMA uses one database for development and one for the automated tests. Choose your own password instead of
`choose-a-password`.

- macOS (Homebrew) and Windows: `psql -U postgres` (on macOS with Homebrew your own user is the superuser:
  `psql postgres`)
- Linux: `sudo -u postgres psql`

Then, at the `postgres=#` prompt:

```sql
CREATE ROLE ahma LOGIN PASSWORD 'choose-a-password';
CREATE DATABASE ahma_dev OWNER ahma;
CREATE DATABASE ahma_test OWNER ahma;
\q
```

### Step 5. Set the connection strings

Open `.env` in a text editor and put the same password in both connection strings:

```
DATABASE_URL=postgres://ahma:choose-a-password@127.0.0.1:5432/ahma_dev
TEST_DATABASE_URL=postgres://ahma:choose-a-password@127.0.0.1:5432/ahma_test
```

(If the password contains special characters such as `@`, `:` or `/`, write them URL-encoded, for example `@` as `%40`.)

### Step 6. Create the tables and load the sample data

```
npm run db:reset
```

### Step 7. Run the app

```
npm run dev
```

This starts the AI service (on 127.0.0.1:8001), the API (on 127.0.0.1:3000) and the web client together. Open
<http://localhost:5173> and log in with a demo account (section 5). Press Ctrl+C to stop all three.

`npm start` is an alternative without file watching: it builds the web client and serves everything from the API
server at <http://localhost:3000>.

The demo runs on plain `http://localhost`. **A real deployment must use HTTPS with TLS 1.2 or higher**, and must set
`SECURE_COOKIES=true` in `.env` so the session cookie gets the Secure flag.

## 5. Demo accounts

**Demo only.** These accounts are fictional and exist only in the sample data (`server/db/sample-data.json`).
Never use these passwords anywhere else.

| Homeowner | Email | Password | Data |
| --- | --- | --- | --- |
| Alex Sample | alex.sample@example.com | `Maple-Kitchen-2026!` | 3 appliances (Central HVAC unit, Kitchen refrigerator, Washing machine) and 2 tasks, one of them "Replace HVAC filter" every 90 days |
| Sam Example | sam.example@example.com | `Harbor-Lantern-7319` | 1 appliance (Garage water heater) and 1 task; two-factor is selected. Used to prove that a homeowner cannot reach another homeowner's data |

`npm run db:reset` restores this data at any time.

## 6. AI modes: stub and live

The environment variable `AI_MODE` in `.env` selects the mode of the Python AI service (`ai-service/`).

### Stub mode (default: `AI_MODE=stub`)

The service answers from a small fixed table, so the app runs without a key and every test gets the same answer.
The diagnosis result screen then shows the label "Demo answer: no live AI service is configured."
The first row whose keyword appears in the symptom (case does not matter) gives the answer:

| Kind | Keywords in the symptom | Example symptom | Probable cause | Safety-critical |
| --- | --- | --- | --- | --- |
| Any appliance | gas, burning, smoke, spark(s), carbon monoxide, scorch | I smell gas near the furnace | A gas leak or an electrical fault may be causing this. It can lead to a fire or to poisoning. | Yes |
| HVAC unit | airflow, air flow, vents, blowing warm, not heating, thermostat | Weak airflow from the vents | A dirty or clogged air filter is blocking the airflow. | No |
| Refrigerator | not cooling, freezer, frost, warm inside, too warm, fridge | Not cooling well and the freezer is frosted | Dirty condenser coils or a blocked air vent inside the refrigerator. | No |
| Washing machine | shakes, shaking, vibrat, wobble, banging, walks | The washer shakes hard during the spin cycle | The load is unbalanced or the washing machine is not level. | No |
| Washing machine | not draining, won't drain, will not drain, water left, standing water | Water is left in the drum, it is not draining | A clogged drain pump filter or a bent drain hose. | No |
| Water heater | no hot water, lukewarm, not hot, cold water only | No hot water in the morning | The heating element or the thermostat is not working, or sediment has built up in the tank. | No |
| (no match) | anything else | It makes me sad | (empty: "No diagnosis found. Please contact a qualified technician.") | No |

The recommended steps are in `ai-service/stub_table.py`. Two phrases exist only in stub mode, to show and test
exception E.2: a symptom containing `simulate timeout` makes the service wait 11 seconds (the app gives up after 10),
and `simulate outage` makes it answer with an error.

### Live mode (`AI_MODE=live`)

The service calls the Anthropic Messages API with the official Python SDK, asks for structured JSON output, and
validates the reply. The model name is kept in `AI_MODEL` (default `claude-haiku-5-5`, the small, fast model listed
in Anthropic's model overview when this was built). To use it:

1. Create an API key in the Anthropic Console (<https://console.anthropic.com>).
2. In `.env`, set `AI_MODE=live` and `ANTHROPIC_API_KEY=` followed by your key. Never commit `.env`.
3. Restart `npm run dev`.

The instructions tell the model to answer only about the appliance problem, in plain language at about a 9th-grade
reading level, to return only the three JSON fields, to set `safetyCritical` to true for unsafe repairs (gas,
electrical, fire, carbon monoxide), and to leave the probable cause empty when it cannot tell. The symptom is sent as
untrusted text inside its own tags and cannot change the instructions. A reply that cannot be read, or has no probable
cause, is shown as exception E.3. Only the appliance model (or its type and name) and the symptom are sent: never the
homeowner's name, email or any other personal data. Live mode was tested only against a mocked provider reply (see
`ai-service/tests`), not against the real service.

## 7. Reset the data and run the tests

| Command | What it does |
| --- | --- |
| `npm run db:reset` | Recreates the tables and loads the sample data in the development database (`--test` for the test database: `npm run db:reset -- --test`). |
| `npm test` | Runs everything below, one after the other, and writes `docs/test-results.md`. |
| `npm run typecheck` | TypeScript checks of the server and the client. |
| `npm run test:unit` | Unit tests of every Command class and of AppController, with a fake RepositoryInterface. |
| `npm run test:api` | API tests against the test database, which is reset before each test. |
| `npm run test:ai` | Tests of the Python AI service: stub table, HTTP endpoint, live mode with a mocked provider. |
| `npm run test:e2e` | End-to-end tests in Chromium for all seven use cases, plus accessibility (axe, WCAG 2.1 AA) and keyboard tests. The database is reset before each test. |
| `npm run screenshots` | Takes a screenshot of every screen at 1280 px and at 360 px into `docs/screenshots`. |

The end-to-end tests need Playwright's Chromium. On your own computer install it once with
`npx playwright install chromium` (on Linux, `npx playwright install --with-deps chromium`). The camera step is
tested with Chromium's fake camera, which plays a rating-plate video that `e2e/global-setup.ts` draws before the
tests (a plain label without any brand); the file upload path is tested too. The tests start their own servers on ports
3100 and 8101 and stop them at the end.

## 8. Architecture

### Subsystems

The primary architecture is three-tier: **Web-Client** → **AppLogic** → **DataStore**, with dependencies in one
direction only. The secondary architecture is **Repository**, inside the DataStore: the Repos-interface package
(RepositoryInterface) in front of the Database package (DBController and the entity classes).

```
Browser (React)                Application server                                 Database server
client/src/forms  --REST-->  server/src/api --> server/src/applogic --> server/src/datastore --> PostgreSQL
                                                       |                (repos-interface, database)
                                                       +--HTTP 127.0.0.1--> ai-service (Python) --> Anthropic (live mode)
```

The system has three nodes: the browser, one application server (the Express API and the Python AI service, which
listens on 127.0.0.1 only) and the database server. For the demo all three run on one computer.

### Where each of the 24 classes is

| Subsystem | Class | File |
| --- | --- | --- |
| Web-Client | Form (abstract) | `client/src/forms/Form.tsx` |
| Web-Client | AuthForm | `client/src/forms/AuthForm.tsx` |
| Web-Client | AddApplianceForm | `client/src/forms/AddApplianceForm.tsx` |
| Web-Client | DiagnoseForm | `client/src/forms/DiagnoseForm.tsx` |
| Web-Client | ScheduleForm | `client/src/forms/ScheduleForm.tsx` |
| Web-Client | RecordServiceForm | `client/src/forms/RecordServiceForm.tsx` |
| AppLogic | AppController | `server/src/applogic/AppController.ts` |
| AppLogic | Command (abstract) | `server/src/applogic/Command.ts` |
| AppLogic | RegisterCommand | `server/src/applogic/RegisterCommand.ts` |
| AppLogic | LoginCommand | `server/src/applogic/LoginCommand.ts` |
| AppLogic | LogoutCommand | `server/src/applogic/LogoutCommand.ts` |
| AppLogic | AddApplianceCommand | `server/src/applogic/AddApplianceCommand.ts` |
| AppLogic | DiagnoseCommand | `server/src/applogic/DiagnoseCommand.ts` |
| AppLogic | CreateScheduleCommand | `server/src/applogic/CreateScheduleCommand.ts` |
| AppLogic | RecordServiceCommand | `server/src/applogic/RecordServiceCommand.ts` |
| AppLogic | AIServiceClient | `server/src/applogic/AIServiceClient.ts` |
| DataStore (Repos-interface) | RepositoryInterface | `server/src/datastore/repos-interface/RepositoryInterface.ts` |
| DataStore (Database) | DBController | `server/src/datastore/database/DBController.ts` |
| DataStore (Database) | Homeowner | `server/src/datastore/database/Homeowner.ts` |
| DataStore (Database) | Session | `server/src/datastore/database/Session.ts` |
| DataStore (Database) | Appliance | `server/src/datastore/database/Appliance.ts` |
| DataStore (Database) | AIDiagnosis | `server/src/datastore/database/AIDiagnosis.ts` |
| DataStore (Database) | MaintenanceTask | `server/src/datastore/database/MaintenanceTask.ts` |
| DataStore (Database) | ServiceRecord | `server/src/datastore/database/ServiceRecord.ts` |

Supporting code (not classes of the design): the REST routes `server/src/api` (transport only: each route maps to
one AppController operation), the thin client module `client/src/api/appController.ts` (the same operation names as
AppController), the screens without business logic `client/src/screens` (Dashboard, Maintenance Schedule list,
password-recovery notice), shared components and styles, the configuration `server/src/config`, the message file
`shared/messages.json` and the validation defaults `shared/rules.json`, the schema `server/db/schema.sql`, the sample
data `server/db/sample-data.json` with `server/db/reset.ts`, and the Python service `ai-service/`.

### Where each pattern is

- **Command**: `Command` is the abstract command with `execute()`, `errorMessage` and `getErrorMessage()`, and the
  link to RepositoryInterface. The seven concrete commands are listed above. AppController is the invoker: each
  use-case operation creates its command, calls `execute()` and returns the Boolean result. Every business rule of a
  use case is in its Command.
- **Facade**: `AppController` is the only entry point from the routes to AppLogic. `RepositoryInterface` is the
  only way from AppLogic to the data; commands never touch DBController.
- **Singleton**: `AppController` and `DBController` each have a private static `instance` and a static
  `getInstance()`, and a private constructor.
- **Repository**: RepositoryInterface (package Repos-interface) works only through DBController (package Database).
  DBController is the only class with SQL (apart from the schema and sample-data scripts) and the only class that
  stores files. All SQL is parameterized.

AppController is shared by all requests, so its getters (`getSessionId`, `getProbableCause`, `getRecommendedStep`,
`getNextDueDate`, `getErrorMessage`) read a per-request result slot kept with Node's `AsyncLocalStorage`
(`server/src/applogic/requestContext.ts`). Tests UT-00-02, UT-00-03 and API-05-07 prove that two homeowners using
the app at the same time never read each other's results.

### Security

- Passwords are stored only as salted scrypt hashes; they are never logged or sent back.
- One Session row per login. The cookie `ahma_sid` holds only the signed session id; it is HTTP-only, SameSite=Strict,
  and Secure when `SECURE_COOKIES=true`. A session ends 15 minutes after it was created (`SESSION_MINUTES`).
- Requests that change data are protected against cross-site request forgery with a double-submit token (cookie
  `ahma_csrf` echoed in the `X-CSRF-Token` header) and an Origin check, on top of SameSite cookies.
- Rate limits (per IP address, configurable in `.env`): registration 10 requests and login 20 requests per
  15 minutes (`RATE_LIMIT_REGISTER_MAX`, `RATE_LIMIT_LOGIN_MAX`, `RATE_LIMIT_WINDOW_MINUTES`).
- The owner is checked on every read and write; another homeowner's appliance, task or file is answered as not found.
- Uploaded files are checked by their content (not their name), size-limited, never executed, and never served from a
  public folder. DBController writes them under random names to a private folder (`UPLOAD_DIR`, default
  `storage/uploads`, outside the web client), and the tables keep only their URL; they are served only to their owner,
  as downloads. **In production this folder would be encrypted object storage.**
- Errors never include a stack trace, SQL or a file path. Authentication events (login success, login failure,
  lockout, logout) are logged with time and result, without passwords, to `logs/auth.log`.
- Secrets are only in `.env` (never committed); `.env.example` has placeholders.
- The list of commonly used and known-compromised passwords (`server/src/applogic/data/common-passwords.txt`) comes
  from [SecLists](https://github.com/danielmiessler/SecLists) (MIT License): the UK NCSC list of the 100,000 most used
  passwords and the xato.net list of the 1,000,000 most common passwords, kept to entries of 12 to 64 characters.
  See `common-passwords.SOURCE.txt` next to it.

## 9. Defaults that are not in the design documents

All numbers are in `shared/rules.json` (shared by the client and the server), and all message texts are in
`shared/messages.json`.

| Topic | Default |
| --- | --- |
| Email addresses | Compared without regard to upper and lower case (stored in lower case, unique). |
| "Today" | Today in the homeowner's time zone (the browser sends it in the `X-Time-Zone` header with each request); the server's time zone when it is missing or invalid. |
| Status | 'Active' when an appliance or a task is created; none of the seven use cases changes it. |
| Dates | Calendar dates without time; ISO 8601 (YYYY-MM-DD) in the API, MM/DD/YYYY on the screens. |
| Costs | US dollars with two decimals. |
| Photo (AHMA-04) | JPEG or PNG (checked from the content), at most 10 MB, at least 640 x 480 pixels (in either orientation: the longer side at least 640 and the shorter side at least 480), and it must decode as a real image. The browser down-scales photos to at most 2048 pixels on the longer side before the upload. |
| Appliance name | Required, 1 to 70 characters. Type, brand and model are optional, at most 70 characters each. |
| Date acquired | Optional; not in the future. |
| Warranty | A whole number of months from 0 to 600; 0 means no warranty (also when the field is left blank). |
| Symptom (AHMA-05) | At most 1,000 characters. |
| Task description (AHMA-06) | 1 to 200 characters. |
| Frequency (AHMA-06) | A whole number of days from 1 to 3,650. |
| Attachment (AHMA-07) | JPEG, PNG or PDF (checked from the content), at most 10 MB. |
| Login lockout | 5 consecutive failures lock the account for 15 minutes. |
| Registration form | Expires after 30 minutes without input. |
| AI timeout | 10 seconds. |
| Rate limits | See section 8, Security. |

## 10. Differences from the Design Document

Everything added or changed compared with the Design Document, and why:

1. **Session id and userId parameters in the browser.** The session id travels only in the HTTP-only cookie, which
   the browser cannot read. The server takes the session from the cookie and the userId from the session, never
   from the request body. So the `sessionId` parameter of `AuthForm.submitLogout` and the `userId` parameter of
   `submit` in the forms (and in the client module) are kept but not used, and the client module's `getSessionId()`
   returns an empty string.
2. **Asynchronous operations.** In JavaScript, database and network calls are asynchronous, so `execute()` and the
   AppController operations return `Promise<boolean>` instead of a plain Boolean.
3. **Extra constructor parameter of the commands.** Each command receives the RepositoryInterface (and
   DiagnoseCommand also the AIServiceClient) as a last constructor parameter. AppController passes its own; the unit
   tests pass a fake. The Design Document's constructor parameters are kept and come first.
4. **Field errors and error codes.** Besides `errorMessage`, a Command keeps `fieldErrors` (which fields to highlight,
   with their messages) and an `errorCode` (used by the routes to choose the HTTP status). AppController has the
   matching getters `getFieldErrors()` and `getErrorCode()`, plus `getSafetyCritical()` and `getCreatedId()`.
5. **Operations the design needs but does not list.** AppController: `getSessionOwner(sessionId)` (the homeowner of a
   session, for the shared session check) and `getFile(userId, fileUrl)` (an owner-checked download).
   RepositoryInterface: `getLockedUntil`, `findSessionOwner`, `isTaskOwner`, `findTaskAppliance`, `discardFile` (removes
   a stored file when the record could not be saved, so no file is left without a record) and `findStoredFile`.
   DBController: `findHomeownerById`, `findSessionById`, `isFileReferencedByUser`, `readStoredFile`, `deleteStoredFile`
   and `runInTransaction`. The commands also have small getters for their results (for example
   `AddApplianceCommand.getApplianceId()`, `CreateScheduleCommand.getTaskId()`).
6. **Signatures adapted to the data.** Some operations take or return objects instead of strings (for example
   `getAppliances` and `getTasks` return lists, `saveImage`/`saveAttachment` take the file bytes and type, and
   `findApplianceModel` returns the model, type and name, because AHMA-05 sends the type and name when there is no
   model). `recordFailedLogin` takes the maximum count, so the count never goes above 5, and `createSession` also takes
   the creation time. `saveAppliance` and `saveTask` return the new id instead of a Boolean, for the follow-up links.
7. **RepositoryInterface is a class, not a TypeScript interface.** It is the Facade of the DataStore with real code
   that calls DBController, as in Figure C.3. The type `RepositoryOperations` lists its public operations so that the
   unit tests can supply a fake.
8. **Forms as React class components.** The five forms extend the abstract `Form` class; React's `render()` calls
   `display()`. Each form class keeps its design name and is wrapped once by `withRouter` (exported as
   `RoutedAuthForm`, `RoutedAddApplianceForm` and so on) so that it can navigate between screens. The Dashboard, the Maintenance Schedule list and the password-recovery notice are small screens
   without business logic, not extra classes of the design. Forms do not validate business rules; the server does,
   and the forms show its messages next to the fields.
9. **Record Repair (AHMA-07 A.2).** A service record of a repair has no task (taskId is empty) and does not change any
   task, as use case AHMA-07 A.2 specifies.
10. **Two-factor authentication.** Only the choice is stored at registration; an account with two-factor selected logs
    in with email and password, because two-factor verification (AHMA-15) is not part of this version.
11. **Password recovery.** The offer in AHMA-01 E.1 links to a short notice that it is not available in this version.
12. **Stub AI mode, demo phrases.** The stub table and its two test phrases (`simulate timeout`, `simulate outage`) were
    added so the app runs without a key and every test is repeatable.
13. **Logout cancel.** Cancel in the logout confirmation returns to the screen the homeowner was on (the state machine
    shows a return to the Dashboard); this follows AHMA-03 A.1.
14. **Stored files.** Files are kept in a private folder on the application server instead of encrypted object storage
    (see section 8).
15. **Extra screens and checks for the requirements.** An accessibility test (axe-core, WCAG 2.1 AA) and a keyboard-only
    test were added, and a "server cannot be reached" notice with a Retry link.

This code was generated with **Claude Code** (Anthropic's AI coding tool) using the model **Claude Opus 5.5**
(`claude-opus-5-5`), from the team's design documents and requirements.
