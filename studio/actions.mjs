// Run Nourish's original rendering and agent logic against the authorized profile.
import {
  predictHome,
  answerKnowledge,
  discussRecipes,
  draftRecipe,
  interpretLibrarySearch,
  readRecipeSnapshot,
} from "./chow-chow-host/patient-agents.mjs";
import { collectEvidence } from "./chow-chow-host/dietitian/evidence.mjs";
import {
  knowledgeArticle,
  knowledgeIndex,
} from "./chow-chow-host/knowledge-page.mjs";
import { insightSnapshot } from "./patient-studio/insight-cards.mjs";
import {
  recommendFromCatalog,
  answerConversation,
} from "./chow-chow-host/hybrid-catalog.mjs";

const input = [];
for await (const chunk of process.stdin) input.push(chunk);
const {
  action,
  state,
  args = {},
  cards = [],
} = JSON.parse(Buffer.concat(input));
const signal = AbortSignal.timeout(85000);
function review(profile) {
  const snapshot = state.publishedReview;
  if (!snapshot) return null;
  const eligible = new Set(snapshot.entries);
  const entries = state.entries.filter((e) => eligible.has(e.id));
  const dates = entries
    .filter((e) => e.p === profile)
    .map((e) => e.date)
    .sort();
  if (!dates.length) return null;
  const through = dates.at(-1);
  const { since, cards } = collectEvidence(
    { ...state, entries },
    profile,
    through,
  );
  for (const [i, observation] of snapshot.observations.entries()) {
    cards.push({
      key: "review-" + i,
      kind: "journal",
      title: observation.text,
      summary: observation.text,
      evidenceIds: observation.ids,
      questions: [],
    });
  }
  return {
    at: snapshot.at,
    since,
    through,
    findings: cards,
    highlights: cards.slice(0, 3).map((c) => c.key),
  };
}
function withGuidance(result) {
  const { guidanceUsed, guidanceId, ...answer } = result;
  if (guidanceId)
    answer.knowledge = cards.filter((card) => card.id === guidanceId);
  if (result.guidance && guidanceUsed instanceof Set) {
    const used = result.guidance.cards.filter((card) =>
      guidanceUsed.has(card.id),
    );
    answer.sources = [
      ...new Map(used.map((card) => [card.source, card.reference])).values(),
    ];
    answer.knowledge = used
      .map((ref) => cards.find((card) => card.id === ref.id))
      .filter(Boolean);
  }
  return answer;
}
async function run() {
  switch (action) {
    case "knowledge-index":
      return knowledgeIndex(cards, args.q);
    case "knowledge-article":
      return knowledgeArticle(cards[0], args);
    case "insights":
      return { report: review(args.profile) };
    case "home-card":
      return predictHome(state, args, signal);
    case "personal-agent": {
      const thread = state.threads.find(
        (t) => t.p === args.profile && t.id === args.thread,
      );
      const ix =
        thread?.messages.findIndex((m) => m.turnId === args.turn) ?? -1;
      if (ix < 0) throw new RangeError();
      const turn = thread.messages[ix];
      if (turn.kind === "knowledge") {
        const scope = turn.guidanceScope;
        const selected = scope
          ? cards.filter(
              (c) => c.id === scope.id && c.version === scope.version,
            )
          : cards;
        const prior = thread.messages[ix - 1];
        return answerKnowledge(
          selected,
          turn.q,
          {
            articleOnly: Boolean(scope),
            previous:
              prior?.kind === "knowledge"
                ? {
                    question: prior.q,
                    titles: (prior.knowledge || []).map((c) => c.title),
                  }
                : null,
          },
          signal,
        );
      }
      let reviewScope;
      if (turn.kind === "insight" && !thread.insights?.length) {
        const report = review(args.profile);
        if (report) {
          reviewScope = {
            insights: insightSnapshot(report),
            start: report.since,
            end: report.through,
          };
          Object.assign(thread, reviewScope);
        }
      }
      const result = await answerConversation(state, args, signal);
      if (reviewScope) result.reviewScope = reviewScope;
      return withGuidance(result);
    }
    case "recommend":
      return withGuidance(await recommendFromCatalog(args, state, signal));
    case "inflammation":
      return (
        await import("./chow-chow-host/inflammation-search.mjs")
      ).searchInflammation(args);
    case "draft":
      return draftRecipe(args.description, signal);
    case "discuss":
      return discussRecipes(args, signal);
    case "interpret":
      return interpretLibrarySearch(args.question, signal);
    case "snapshot":
      return readRecipeSnapshot(args.image, signal);
    default:
      throw new RangeError();
  }
}
try {
  process.stdout.write(JSON.stringify(await run()));
} catch (error) {
  process.exitCode = error instanceof RangeError ? 2 : 1;
}
