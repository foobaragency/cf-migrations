# cf-migrations

`cf-migrations` deploys [contentful-migration](https://github.com/contentful/contentful-migration) scripts to Contentful environments. It records which ones already ran, so every run applies only the new ones. It can also release them through an environment alias with no downtime.

## 🧩 Why cf-migrations

contentful-migration is Contentful's library for describing content model changes. It runs one script against one environment and stops there. On a real project this leaves gaps that every team has to fill by hand:

- **Which scripts already ran in this environment?** contentful-migration does not record it. Running a script twice fails or, worse, changes content twice.
- **How do changes reach production safely?** Running migrations directly on `master` changes the model while editors and the website use it. If a script fails halfway, the environment is half-migrated.
- **Contentful's environment limit.** Every new environment counts against it, so old ones have to be cleaned up.
- **What cloning leaves behind.** Contentful does not copy scheduled actions or workflow definitions when it creates an environment from another one.

`cf-migrations` fills these gaps and does not replace contentful-migration. Every migration file is still a contentful-migration script, written with its `migration` API, and `cf-migrations` runs it with `runMigration()`.

|                               | contentful-migration                                                          | cf-migrations                                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Write migrations              | the `migration` API (content types, fields, entries, tags)                    | same API, unchanged                                                                                                     |
| Create migration files        | –                                                                             | `create` scaffolds a timestamped JS or TS file                                                                          |
| Run migrations                | one file per call                                                             | `deploy` runs every pending file in file name order                                                                     |
| Remember what ran             | –                                                                             | stores each deployed file name in a `cf-migrations` content type inside the environment                                 |
| Release via environment alias | –                                                                             | `release` clones the aliased environment, deploys there, then points the alias at the clone; on failure the alias stays |
| Environment limit             | –                                                                             | `release` deletes the oldest release environment no alias points to                                                     |
| Scheduled actions, workflows  | –                                                                             | copied into the new release environment                                                                                 |
| CLI                           | moved into the [Contentful CLI](https://github.com/contentful/contentful-cli) | own CLI; options from arguments, environment variables or `.env`                                                        |

## ⚙️ Installation

Pre-requisites:

- Node 22 or later

```bash
npm install --save-dev cf-migrations
```

Install it in your project rather than running it with a one-off `npx`, because `init` loads its own migration from `node_modules/cf-migrations`.

## 🚀 Quick start

1. Put your credentials into a `.env` file in the project root:

   ```bash
   CONTENTFUL_SPACE_ID=<space-id>
   CONTENTFUL_ENVIRONMENT_ID=master
   CONTENTFUL_MANAGEMENT_TOKEN=<content-management-token>
   MIGRATIONS_DIR=migrations
   ```

2. Prepare the environment once. This creates the `cf-migrations` content type that records deployed migrations:

   ```bash
   npx cf-migrations init
   ```

3. Create a migration and write the change into it with the [contentful-migration API](https://github.com/contentful/contentful-migration#documentation--references):

   ```bash
   npx cf-migrations create add-author-field --js
   ```

4. Apply every pending migration:

   ```bash
   npx cf-migrations deploy
   ```

Run `deploy` again and nothing happens, because every migration is recorded as deployed. To ship changes to production without touching the live environment, use [`release`](#-release-new-environment-version).

## 🔌 Usage

### 🔐 Options and credentials

Every option can be passed as a command line argument or as an environment variable. `cf-migrations` reads a `.env` file with [dotenv](https://github.com/motdotla/dotenv), so you write your credentials only once.

| Argument                  | Environment variable                | Used by                 | Description                                                                                                              |
| ------------------------- | ----------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `--space`, `-s`           | `CONTENTFUL_SPACE_ID`               | all but create          | Space ID                                                                                                                 |
| `--env`, `-e`             | `CONTENTFUL_ENVIRONMENT_ID`         | all but create          | Environment ID; for `release`, the alias to switch, e.g. `master`                                                        |
| `--token`, `-t`           | `CONTENTFUL_MANAGEMENT_TOKEN`       | all but create          | Content Management API token                                                                                             |
| `--locale`, `-l`          | `CONTENTFUL_LOCALE`                 | all but create          | Locale the deployed file names are stored in. Set it to your space's default locale if that is not `en-US` (the default) |
| `--host`                  | `CONTENTFUL_HOST`                   | all but create          | API host, e.g. `api.eu.contentful.com` for the EU data region                                                            |
| `--migrationsDir`, `-p`   | `MIGRATIONS_DIR`                    | create, deploy, release | Folder with the migration files                                                                                          |
| `--prefix`, `--rp`        | `CONTENTFUL_RELEASE_PREFIX`         | release                 | Name prefix of release environments, e.g. `release-`                                                                     |
| `--availableEnvironments` | `CONTENTFUL_AVAILABLE_ENVIRONMENTS` | release                 | How many release environments to keep                                                                                    |

Use `-h` or `--help` on any command to see all of its options, e.g. `npx cf-migrations release -h`.

### 🥾 Init environment

```bash
npx cf-migrations init
```

Creates the content type `cf-migrations` in the environment. Each deployed migration becomes one entry with its file name. `deploy` and `release` compare these entries with the files in `--migrationsDir` to find pending migrations. Running `init` again on an initialized environment does nothing.

### 🏗 Create migration

```bash
npx cf-migrations create create-foo
```

Creates `<migrationsDir>/1660225580514-create-foo.ts`. Use `--useJavascript` or `--js` for a JavaScript file.

Migrations run in file name order, and the part before the first `-` must be a number that no other file uses. `create` takes care of both by using the current timestamp.

### 🚚 Deploy migration

```bash
npx cf-migrations deploy            # every pending migration
npx cf-migrations deploy <fileName> # a single one
```

Runs the pending migrations against `--env` and records each successful one. A failed migration is reported and not recorded, so the next `deploy` tries it again. The migrations after it still run.

> 📢 `deploy` and `release` run JavaScript files. See [TypeScript support](#-typescript-support) for TypeScript migrations.

### 🚀 Release new environment version

```bash
npx cf-migrations release --prefix release- --availableEnvironments 3
```

Requires an [environment alias](https://www.contentful.com/developers/docs/concepts/environment-aliases/), usually `master`, passed as `--env`. A release:

1. stops if there are no pending migrations (skip this check with `--ignoreMigrationCheck`)
2. deletes the oldest release environment that no alias points to, if `--availableEnvironments` release environments already exist
3. creates the next release environment, e.g. `release-4`, as a copy of the aliased environment, and waits until it is ready
4. deploys the pending migrations there. If one fails, the release stops and the alias stays where it was
5. copies scheduled actions and workflow definitions from the previous release environment (turn off with `--copy-scheduled-actions=false` or `--copy-workflows=false`)
6. points the alias at the new environment

Editors and your website keep using the old environment until the last step, and switching the alias takes effect at once. Creating an environment copies all content and takes minutes. `release` waits for it as long as `--environmentCreationSecondsTimeout` allows; raise it for large spaces.

### 🔀 Copy workflows

Contentful does not copy workflow definitions when you create a new environment from an existing one. To copy them between two existing environments:

```bash
npx cf-migrations copy workflows --target-env <target-environment-id>
```

The source is `--env`, the target is `--target-env` (alias `--te`).

## ⬆️ Upgrading from contentful-migration

If you already run contentful-migration scripts, with `contentful space migration` or `runMigration()`, your scripts keep working unchanged. What changes is the bookkeeping: `cf-migrations` has to learn which scripts already ran, or `deploy` runs them all again.

1. **Install** `cf-migrations` as shown in [Installation](#️-installation).
2. **Name the files** `<number>-<name>.js` in the order they were applied, e.g. `0001-create-author.js`, `0002-add-slug.js`. Files are sorted as text, so give all numbers the same length. New files from `create` use 13-digit timestamps and sort after these.
3. **Initialize** each environment with `npx cf-migrations init`.
4. **Mark the existing migrations as deployed** in each environment, without running them. Save this script as `baseline.mjs` and run it with `node --env-file=.env baseline.mjs`. `contentful-management` comes with `cf-migrations`.

   ```js
   // Records every migration file as deployed without running it.
   // Run once per environment, after `cf-migrations init`.
   // Remove files from the list that have not been applied in this environment yet.
   import { readdirSync } from "node:fs"
   import { createClient } from "contentful-management"

   const {
     CONTENTFUL_SPACE_ID: spaceId,
     CONTENTFUL_ENVIRONMENT_ID: environmentId,
     CONTENTFUL_MANAGEMENT_TOKEN: accessToken,
     CONTENTFUL_LOCALE: locale = "en-US",
     MIGRATIONS_DIR: migrationsDir,
   } = process.env

   const client = createClient({ accessToken }, { type: "plain" })
   const files = readdirSync(migrationsDir)
     .filter(file => /\.(js|ts)$/.test(file))
     .sort()

   for (const fileName of files) {
     await client.entry.create(
       { spaceId, environmentId, contentTypeId: "cf-migrations" },
       { fields: { fileName: { [locale]: fileName } } }
     )
     console.log(`Marked ${fileName} as deployed`)
   }
   ```

5. **Check** with `npx cf-migrations deploy`: it should report that there are no pending migrations.

From then on, write new migrations with `create` and ship them with `deploy` or `release`.

> ⚠️ A migration is identified by its file name, extension included. Renaming a deployed file, or switching between `src/*.ts` and `dist/*.js`, makes it pending again.

## 📚 API

Besides the CLI, you can use `cf-migrations` as a library in your own scripts. See the [API documentation](docs/generated/modules.md).

## 🎖 TypeScript support

You can write migrations in TypeScript, but they have to be compiled or run with a tool such as [ts-node](https://github.com/TypeStrong/ts-node).

Suppose your project compiles TypeScript:

```
./
├── my_project/
│   ├── tsconfig.json
│   ├── src/
│       ├── migrations/
│           ├── 1660225580514-create-content-type.ts
│           ├── 1660225721863-add-field.ts
            ...
│   ├── dist/
│       ├── migrations/
│           ├── 1660225580514-create-content-type.js
│           ├── 1660225721863-add-field.js
            ...
...
```

Deploy the compiled migrations:

```bash
npx cf-migrations deploy --migrationsDir dist/migrations
```

Or run the TypeScript files directly with ts-node:

```bash
npx ts-node node_modules/.bin/cf-migrations deploy --migrationsDir src/migrations
```

Pick one of the two and stick with it: the recorded file names include the extension.

## 👥 Contributing

Pull requests are welcome. For major changes, please open an issue first to discuss what you would like to change.

Please make sure to update tests as appropriate.

## 🏛 License

[MIT](https://choosealicense.com/licenses/mit/)
