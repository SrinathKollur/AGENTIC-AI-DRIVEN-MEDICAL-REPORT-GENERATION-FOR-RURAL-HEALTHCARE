import { createRequire } from "module";

const require = createRequire(import.meta.url);
const guidelines = require("../data/guidelines.json");

function normalizeTestName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[()\[\],.:-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Matches a test name against the local versioned guideline knowledge base.
 * Returns null if nothing matches (never fabricates a reference).
 */
export function findGuidelineForTest(testName) {
  const norm = normalizeTestName(testName);
  if (!norm) return null;

  // Exact alias match first
  for (const entry of guidelines) {
    for (const alias of entry.testAliases) {
      if (norm === normalizeTestName(alias)) {
        return entry;
      }
    }
  }

  // Word-boundary / substring match for qualified names like "Serum Creatinine (Jaffe)"
  for (const entry of guidelines) {
    for (const alias of entry.testAliases) {
      const normAlias = normalizeTestName(alias);
      if (normAlias.length >= 3 && (norm.includes(normAlias) || normAlias.includes(norm))) {
        return entry;
      }
    }
  }

  return null;
}

/**
 * Retrieval Agent: looks up local versioned educational snippets per extracted test.
 */
export function runRetrievalAgent(tests) {
  const started = Date.now();
  let matchedCount = 0;

  const enriched = tests.map((test) => {
    const guideline = findGuidelineForTest(test.name);
    if (guideline) matchedCount += 1;
    return {
      ...test,
      guideline: guideline || null,
      guidelineId: guideline ? guideline.id : null,
      retrievalStatus: guideline ? "matched" : "no local reference found",
    };
  });

  return {
    ok: true,
    items: enriched,
    matchedCount,
    unmatchedCount: enriched.length - matchedCount,
    usedRealAi: false,
    fallbackUsed: false,
    durationMs: Date.now() - started,
    detail: `Matched ${matchedCount}/${enriched.length} tests against local versioned guidelines (v1.0.0).`,
  };
}
