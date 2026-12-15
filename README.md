# Chow Chow

<img src="website/assets/chow-chow-logo.svg" width="230" alt="Chow Chow">

Chow Chow is an open-source food journal you can talk to. Start a meal with text, a photo, or your voice, answer a follow-up about an uncertain ingredient or portion, and review the draft before saving. The web app and iPhone companion share the same journal. The iPhone app can also use paired Meta glasses.

[Landing page and interactive example](https://chowchowlabs.github.io/chow-chow/) · [iPhone setup](ios/README.md) · [Apache 2.0 license](LICENSE)

The Companion source includes the Flask API, PostgreSQL migrations and review worker, the web studio, the iPhone frontend, and synthetic test fixtures.

## Use the journal

Both frontends share the attachment menu, recording waveform, microphone preference, cancel, stop-to-edit and direct send controls. **Settings → Microphone → Automatic** uses the input selected by the system or browser. **Meta glasses** requests the glasses mic. A browser can use it when the operating system exposes it as a named audio input. The native iPhone app also supports the glasses camera through Meta’s SDK. A browser’s camera action uses its ordinary camera or file picker.

Whisper transcribes after recording stops. The web app downloads the 59.7 MB quantized multilingual base model on first dictation, uses a WebAssembly worker, and caches the model when browser storage is available. Recordings are processed on the device. The iPhone app bundles the same model.

## Run locally

When upgrading an existing installation, keep its Compose project name so Docker reuses the journal volume and containers. For an installation created with the previous default, add `COMPOSE_PROJECT_NAME=avocado-companion` to its existing private `.env` before running setup.

Requires Docker with Compose and Python 3. The first build downloads the web dictation model.

```sh
git clone https://github.com/chowchowlabs/chow-chow.git
cd chow-chow
scripts/setup
scripts/invite "My household"
```

Open [the local journal](http://localhost:8490/) and enter the access ID from the private file written by the invite command. Manual journal entries and profiles work with this setup. Add your own provider keys to enable AI features. Library lookups and catalog-backed nutrition estimates require a compatible Food Database service.

To enable Claude features, create a mode-0600 `.env.anthropic` with `ANTHROPIC_API_KEY` and recreate the services with `docker compose up -d --wait`. You can use another private file by passing `ANTHROPIC_ENV_FILE=/path/to/anthropic.env` on the first setup or adding it to the generated `.env` later.

The web source is in `studio/patient-studio/`. To work on the landing page, run `python3 -m http.server 8080 --directory website` and open the local URL.

Compose creates an independent PostgreSQL volume, applies versioned migrations, and starts the web service and insights worker. PostgreSQL has no published port. The app binds to host loopback. Configure the default interval, model, food service URL or port in the private `.env`, then rerun `scripts/setup`. Stop with `docker compose stop`.

Talk to Chow Chow connects to GPT-Live with the server’s `OPENAI_API_KEY`. For Compose deployments, set `CHOW_CHOW_OPENAI_API_KEY` in the private Companion `.env` to retain it across web service recreations. The meal specialist uses the existing Anthropic credential for Haiku when an utterance needs interpretation. Gemini Flash handles typed chat and the existing meal analyzer. Set `CHOW_CHOW_GEMINI_API_KEY` in Companion’s private, mode-0600 `.env` for Gemini. An explicit `GEMINI_API_KEY` takes precedence.

## Journal and Claude

Use the Home composer to ask a question, attach a photo or dictate. Journal supports entries, chart layouts, trackers and measurement imports. The hosted app saves profiles, entries, threads, drafts and preferences to PostgreSQL and checks the journal revision before writing. The manual journal remains available during a model outage. The Studio agents use the server-side Anthropic configuration. The scheduled review worker uses the same model configuration.

## Shared food service

Set `FOOD_DATABASE_URL` to your compatible Food Database service. The shared catalog and recipe archive are separate from this release. The client contract is defined in [companion/food.py](companion/food.py) and [the web service adapter](studio/chow-chow-host/food-service.mjs). On Docker Desktop the default is `http://host.docker.internal:8486`. Set a random `FOOD_READ_TOKEN` in the private companion environment and its SHA-256 digest as `COMPANION_READ_TOKEN_SHA256` in the food service. Recreate both web services after rotating the token.

For Library food chat, set the web service’s private `FOOD_COMPANION_TOKEN` to the dedicated Food Database agent token. Food Database verifies it against `COMPANION_AGENT_TOKEN_SHA256` on `POST /api/v1/companion`. The shared bar sends the catalog UUID, the selected action or question, and the continuation for that food and chat.

The server resolves catalog UUIDs, USDA measurements, recipe searches, recipe details, portion calculations and the original published chart references through read-only foodDatabase endpoints. The browser sends same-origin requests to Companion. Journal entries and household records stay in the companion database. Recipes keep the selected ingredient identities when saved and retain the portion's nutrition snapshot when logged.

## Knowledge review

The initial sourced passages from the earlier patient pilot enter the review queue as drafts. Only a trusted operator acting on a dietitian's review should publish a passage. Review the exact wording, source, condition, and age applicability first.

```sh
docker compose run --rm -T migrate python -m companion.admin articles
docker compose run --rm -T migrate python -m companion.admin draft < passage.json
docker compose run --rm -T migrate python -m companion.admin approve ARTICLE_UUID --reviewer "Reviewing dietitian"
docker compose run --rm -T migrate python -m companion.admin withdraw ARTICLE_UUID --reviewer "Reviewing dietitian"
```

The draft format is shown in `companion/review_queue.json`. A reused slug creates a new version. Approving a replacement withdraws the previously active version. The analyzer can cite only approved, applicable versions. The scheduled review uses the approved version. Studio’s Knowledge & sources pages preserve the versioned guidance shipped in Nourish. Changing applicability or withdrawing a source excludes superseded answers from the current view.

## Scheduled reviews

`INSIGHT_INTERVAL_HOURS` defaults to 4. The profile settings API supports a per-profile override. The worker polls every 15 seconds and transactionally leases due profiles. A run uses up to the 60 most recent confirmed entries and 60 applicable approved passages. Journal revisions and article-version IDs determine whether inference is needed. Empty or unchanged journals skip the model call. Concurrent workers claim distinct leases, retry failed reviews, and verify the evidence again before publishing. A newly logged entry leaves the previous dated insight visible until the next review. Corrections and deletions invalidate prior analyses.

## Identity and isolation

Accounts, login identities, expiring sessions, household memberships and profile grants are separate. A production identity provider can link a verified provider subject to an existing account. Journal ownership uses stable profile IDs. The account that recorded an entry is tracked separately.

The web and worker use separate unprivileged PostgreSQL roles. Every journal, question, scheduler record and insight is profile scoped with row-level security. Web requests resolve an opaque session cookie to an account and set the database actor inside each transaction. A separate worker claims a profile and uses that profile context for reads and writes. Operators alone can provision identities or publish guidance. Browser-supplied identity headers have no role in authorization.

## Verification and release

`scripts/test` boots a disposable database, applies the real migrations and exercises role enforcement, caregiver sharing, cross-household and sibling isolation, idempotent logging, source applicability and withdrawal, scheduled reviews, and revocation. The default suite substitutes deterministic model output. With `LIVE_SERVICES=1`, the suite additionally exercises the configured food service and actual Claude responses using fictional journal data. Supply `ANTHROPIC_API_KEY` in the test process environment for that run.

The [30 live Library journeys](studio/patient-studio/tests/library-journeys.mjs) exercise the shared composer in Chrome against the real catalog and recipe assistant. They cover ordinary searches, narrowing or widening a search, questions about the displayed cards, questions inside a recipe, and open-ended meal ideas. The suite uses a dedicated test account because submissions are recorded in its journal. To run it against a deployed Companion:

```sh
npm ci --prefix studio/patient-studio
LIBRARY_TEST_URL=http://localhost:8490/patient/studio/ \
LIBRARY_TEST_CODE_FILE=/absolute/private/test-account.code \
LIBRARY_TEST_LAYOUT=desktop \
LIBRARY_TEST_OUTPUT=/tmp/chow-chow-library-results \
npm --prefix studio/patient-studio run test:library
```

Run again with `LIBRARY_TEST_LAYOUT=mobile` and a separate output directory for the same 30 cases with touch emulation. Each run checks the divider, transcript, shared composer and recipe results, and captures the chickpea and breakfast flows. For the standalone Companion, use its local Studio URL and a standalone test access code.

GitHub Actions runs the isolated integration suite on pushes and pull requests. A passing version tag beginning with `v` publishes an image to GHCR. Web and worker use the same build with separate entry points. To back up the pilot, use PostgreSQL's custom dump format and separately preserve the private configuration and access IDs:

```sh
(umask 077; docker compose exec -T db pg_dump -U postgres -Fc companion > companion.dump)
```

## Meal and drink logging

In Home or Journal, start a meal or drink, add a photo, or describe what you had by voice or text. The draft updates after each answer. It asks up to three questions about uncertain identities, ingredients or amounts. The card shows the proposed Food DB records. **Edit** changes an amount, food, reference, date or log type. **Confirm & save** records the displayed matches. An unknown item can stay in the journal with no nutrient estimate. Mixed meals can be kept as a private recipe for one logged portion. When logging a familiar meal, confirm what changed before saving a new entry.

The [food logging evaluation](tests/food-logging/cases.json) includes look-alike beverages, mixed meals, a repeat after 12 days, an original recipe, a synthetic spoken answer, a declined match, and edits before and after saving. The four JPEGs are fictional phone photos generated for this evaluation. The WAV is synthesized speech. Use a dedicated synthetic account because the live suite writes journal entries and recipes and calls the configured model and Food DB.

```sh
npm ci --prefix studio/patient-studio
FOOD_LOG_URL=http://localhost:8490 \
FOOD_LOG_CODE_FILE=/absolute/private/test-account.code \
FOOD_LOG_REPORT=/tmp/food-log-results.json \
node studio/patient-studio/tests/food-logging.mjs
```

Each case checks the visible conversation and reads the persisted journal after reload. Checks cover food identity, unit and quantity, customer-confirmed reference, question budget, missing data and nutrient coverage. The paired clear and orange images deliberately have different reported identities. To rerun a subset, set `FOOD_LOG_CASES` to comma-separated case IDs. Run `mixed-meal` and `repeat-dal` together on a new test profile. The optional `PLAYWRIGHT_MODULE` setting selects an installed Playwright module. See the [December 8 evaluation report](tests/food-logging/evaluation-2026-12-08.md) for observed results. These fixtures verify the logging workflow. Comparing nutrient estimates with weighed meals requires a separate reference dataset.


### Meal retrieval and expert review

The [meal evaluation dataset](tests/meal-evals/README.md) covers retrieval, conversation effort, photo interpretation, consumption, nutrition and personal memory. It includes a [Promptfoo runner and Langfuse review queues](tests/meal-evals/RUN.md), an [expert review guide](tests/meal-evals/REVIEW.md), a local journal search baseline and a replay of five archived conversations. All reference answers are provisional and use fictional scenarios.

### Voice meal evaluations

Run `node --test tests/meal-specialist.mjs` for the portion, clarification, persistence and retry cases in [the specialist dataset](tests/food-logging/specialist-cases.json). Add a case there when a real conversation exposes a mistake. These cases run in CI. To exercise the real routing endpoint against the same expectations, supply a disposable test account's `MEAL_EVAL_URL`, `MEAL_EVAL_PROFILE` and authenticated `MEAL_EVAL_COOKIE` in the environment.

With Chrome installed and the hosted Studio built, run `node studio/patient-studio/tests/live-camera.mjs` for the simulated phone and glasses flows. Run `node studio/patient-studio/tests/voice-meal.mjs` with `MEAL_EVAL_URL` and `MEAL_EVAL_CODE_FILE` pointing to a disposable instance and its access-code file to exercise GPT-Live, the analyzer and PostgreSQL together. The test plays four synthesized microphone turns, supplies a still photo, checks the text submitted for speech playback and reloads the journal to verify the saved portions. Each run writes a meal to the test profile. Read the [December 10 voice evaluation](tests/food-logging/evaluation-2026-12-10.md) for measured timings and device coverage.

## Contribute

Open an issue or a pull request. Use synthetic journal entries and sample images in public reports. Run the checks under [Verification and release](#verification-and-release) for changes to the app.

## License and use

The current Chow Chow release is licensed under [Apache License 2.0](LICENSE). See the [project notice](NOTICE) and [third-party notices](THIRD_PARTY_NOTICES.md). The initial public snapshot was distributed under MIT.

Chow Chow is experimental software, provided as is. Use it at your own risk. It is intended for personal journaling and general information. Consult a qualified healthcare professional for medical advice, diagnosis, or treatment.
