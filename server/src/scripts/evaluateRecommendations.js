import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { initializeTaxonomyCache } from '../services/skillTaxonomyService.js'
import { calculateSkillMatch } from '../utils/skillMatcher.js'
import { computeMatch } from '../services/semanticMatcherService.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export const DEFAULT_BENCHMARK_PATH = path.resolve(
  __dirname,
  '../../tests/eval/recommendation_benchmark.json'
)

export const RELEVANCE_THRESHOLD = 2

/**
 * Deduplicate ranked job IDs while preserving original rank order.
 */
function dedupeRankedIds(rankedJobIds) {
  if (!Array.isArray(rankedJobIds)) return []
  const seen = new Set()
  const out = []
  for (const rawId of rankedJobIds) {
    const id = String(rawId || '').trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/**
 * Precision@K: fraction of top-K ranked jobs with relevance grade >= threshold.
 * Returns 0 safely if k <= 0 or ranked list is empty.
 */
export function precisionAtK(rankedJobIds, relevanceMap = {}, k = 10, threshold = RELEVANCE_THRESHOLD) {
  if (!Number.isFinite(k) || k <= 0) return 0
  const deduped = dedupeRankedIds(rankedJobIds)
  if (deduped.length === 0) return 0

  const topK = deduped.slice(0, k)
  let relevantCount = 0
  for (const jobId of topK) {
    const grade = Number(relevanceMap?.[jobId] ?? 0)
    if (grade >= threshold) {
      relevantCount += 1
    }
  }
  return relevantCount / k
}

/**
 * Recall@K: fraction of all relevant jobs (grade >= threshold) captured within top-K.
 * Returns 0 safely when there are zero relevant jobs or empty ranked list.
 */
export function recallAtK(rankedJobIds, relevanceMap = {}, k = 10, threshold = RELEVANCE_THRESHOLD) {
  if (!Number.isFinite(k) || k <= 0) return 0
  const totalRelevant = Object.values(relevanceMap || {}).filter(
    (grade) => Number(grade) >= threshold
  ).length
  if (totalRelevant === 0) return 0

  const deduped = dedupeRankedIds(rankedJobIds)
  if (deduped.length === 0) return 0

  const topK = deduped.slice(0, k)
  let hits = 0
  for (const jobId of topK) {
    if (Number(relevanceMap?.[jobId] ?? 0) >= threshold) {
      hits += 1
    }
  }
  return hits / totalRelevant
}

/**
 * Discounted Cumulative Gain at K using exponential relevance gain: (2^rel - 1) / log2(rank + 1).
 */
export function dcgAtK(grades = [], k = 10) {
  if (!Array.isArray(grades) || !Number.isFinite(k) || k <= 0) return 0
  const limit = Math.min(grades.length, k)
  let dcg = 0
  for (let i = 0; i < limit; i += 1) {
    const rel = Math.max(0, Number(grades[i] ?? 0))
    if (rel > 0) {
      dcg += (Math.pow(2, rel) - 1) / Math.log2(i + 2)
    }
  }
  return dcg
}

/**
 * Normalized Discounted Cumulative Gain at K (DCG@K / IDCG@K).
 * Returns 0 safely when IDCG@K is 0 (no positive relevance judgments).
 */
export function ndcgAtK(rankedJobIds, relevanceMap = {}, k = 10) {
  if (!Number.isFinite(k) || k <= 0) return 0
  const deduped = dedupeRankedIds(rankedJobIds)
  if (deduped.length === 0) return 0

  const rankedGrades = deduped.slice(0, k).map((jobId) => Math.max(0, Number(relevanceMap?.[jobId] ?? 0)))
  const idealGrades = Object.values(relevanceMap || {})
    .map((g) => Math.max(0, Number(g ?? 0)))
    .sort((a, b) => b - a)

  const idcg = dcgAtK(idealGrades, k)
  if (idcg === 0) return 0

  const dcg = dcgAtK(rankedGrades, k)
  return Math.min(1, dcg / idcg)
}

/**
 * Evaluate a single candidate's ranked list across all IR metrics.
 */
export function evaluateRanking(rankedJobIds, relevanceMap = {}, threshold = RELEVANCE_THRESHOLD) {
  return {
    precisionAt5: precisionAtK(rankedJobIds, relevanceMap, 5, threshold),
    precisionAt10: precisionAtK(rankedJobIds, relevanceMap, 10, threshold),
    recallAt10: recallAtK(rankedJobIds, relevanceMap, 10, threshold),
    ndcgAt10: ndcgAtK(rankedJobIds, relevanceMap, 10),
  }
}

/**
 * Deterministic sort: highest score first, tie-break alphabetically by jobId.
 */
function rankScoredJobs(scoredJobs) {
  return [...scoredJobs]
    .sort((a, b) => b.score - a.score || String(a.jobId).localeCompare(String(b.jobId)))
    .map((entry) => entry.jobId)
}

/**
 * Baseline ranker using the actual production skillMatcher.js utility.
 */
export function rankWithBaseline(candidate, jobs) {
  const scored = jobs.map((job) => {
    const result = calculateSkillMatch(candidate.skills || [], job.skills || [])
    return {
      jobId: job.id,
      score: Number(result?.matchScore ?? 0),
    }
  })
  return rankScoredJobs(scored)
}

/**
 * Hybrid semantic ranker using the actual production semanticMatcherService.js engine.
 */
export function rankWithHybrid(candidate, jobs) {
  const scored = jobs.map((job) => {
    const result = computeMatch(candidate, job)
    return {
      jobId: job.id,
      score: Number(result?.overallScore ?? 0),
    }
  })
  return rankScoredJobs(scored)
}

/**
 * Load and validate the offline benchmark dataset JSON.
 */
export function loadBenchmarkDataset(benchmarkPath = DEFAULT_BENCHMARK_PATH) {
  const raw = fs.readFileSync(benchmarkPath, 'utf8')
  const parsed = JSON.parse(raw)

  if (!Array.isArray(parsed.candidates) || parsed.candidates.length === 0) {
    throw new Error('Benchmark dataset must contain a non-empty candidates array.')
  }
  if (!Array.isArray(parsed.jobs) || parsed.jobs.length === 0) {
    throw new Error('Benchmark dataset must contain a non-empty jobs array.')
  }
  return parsed
}

function mean(values) {
  if (!values.length) return 0
  return values.reduce((acc, v) => acc + v, 0) / values.length
}

function round4(n) {
  return Number(Number(n || 0).toFixed(4))
}

function formatPct(n) {
  return `${(Number(n || 0) * 100).toFixed(2)}%`
}

function formatDelta(hybridVal, baselineVal) {
  const diff = hybridVal - baselineVal
  const sign = diff >= 0 ? '+' : ''
  const rel = baselineVal > 0 ? ((diff / baselineVal) * 100).toFixed(1) : 'N/A'
  return `${sign}${(diff * 100).toFixed(2)} pp (${sign}${rel}%)`
}

/**
 * Run the full offline evaluation comparing Baseline (skillMatcher.js)
 * vs Hybrid Semantic Engine (semanticMatcherService.js).
 */
export async function runOfflineEvaluation({
  benchmarkPath = DEFAULT_BENCHMARK_PATH,
  threshold = RELEVANCE_THRESHOLD,
} = {}) {
  await initializeTaxonomyCache()
  const dataset = loadBenchmarkDataset(benchmarkPath)
  const { candidates, jobs, metadata } = dataset

  const baselinePerCandidate = []
  const hybridPerCandidate = []

  for (const candidate of candidates) {
    const judgments = candidate.judgments || {}
    const baselineRanked = rankWithBaseline(candidate, jobs)
    const hybridRanked = rankWithHybrid(candidate, jobs)

    baselinePerCandidate.push({
      candidateId: candidate.id,
      domain: candidate.domain,
      caseType: candidate.caseType,
      metrics: evaluateRanking(baselineRanked, judgments, threshold),
    })

    hybridPerCandidate.push({
      candidateId: candidate.id,
      domain: candidate.domain,
      caseType: candidate.caseType,
      metrics: evaluateRanking(hybridRanked, judgments, threshold),
    })
  }

  const aggregate = (list) => ({
    precisionAt5: round4(mean(list.map((c) => c.metrics.precisionAt5))),
    precisionAt10: round4(mean(list.map((c) => c.metrics.precisionAt10))),
    recallAt10: round4(mean(list.map((c) => c.metrics.recallAt10))),
    ndcgAt10: round4(mean(list.map((c) => c.metrics.ndcgAt10))),
  })

  const baseline = aggregate(baselinePerCandidate)
  const hybrid = aggregate(hybridPerCandidate)

  const deltas = {
    precisionAt5: round4(hybrid.precisionAt5 - baseline.precisionAt5),
    precisionAt10: round4(hybrid.precisionAt10 - baseline.precisionAt10),
    recallAt10: round4(hybrid.recallAt10 - baseline.recallAt10),
    ndcgAt10: round4(hybrid.ndcgAt10 - baseline.ndcgAt10),
  }

  const qualityGate = {
    passed: hybrid.ndcgAt10 > baseline.ndcgAt10 && hybrid.recallAt10 > baseline.recallAt10,
    ndcgImproved: hybrid.ndcgAt10 > baseline.ndcgAt10,
    recallImproved: hybrid.recallAt10 > baseline.recallAt10,
  }

  return {
    metadata: {
      benchmarkName: metadata?.name || 'SkillBridge Offline Recommendation Benchmark',
      version: metadata?.version || '1.0.0',
      candidateCount: candidates.length,
      jobCount: jobs.length,
      totalJudgments: candidates.reduce((acc, c) => acc + Object.keys(c.judgments || {}).length, 0),
      relevanceThreshold: threshold,
    },
    baseline,
    hybrid,
    deltas,
    qualityGate,
    perCandidate: {
      baseline: baselinePerCandidate,
      hybrid: hybridPerCandidate,
    },
  }
}

export function formatMarkdownReport(report) {
  const { metadata, baseline, hybrid, qualityGate } = report
  const lines = [
    '# SkillBridge Offline Recommendation Evaluation Report',
    '',
    `- **Dataset:** ${metadata.benchmarkName} (v${metadata.version})`,
    `- **Scope:** ${metadata.candidateCount} synthetic candidates × ${metadata.jobCount} jobs (${metadata.totalJudgments} graded relevance pairs)`,
    `- **Binary Relevance Threshold:** Grade >= ${metadata.relevanceThreshold} (Good / Highly Relevant)`,
    '- **Baseline Engine:** `server/src/utils/skillMatcher.js` (`calculateSkillMatch` — deterministic skill overlap)',
    '- **Hybrid Engine:** `server/src/services/semanticMatcherService.js` (`computeMatch` — 4-factor semantic + taxonomy + experience/education + location)',
    '',
    '| Metric | Baseline (`skillMatcher`) | Hybrid (`semanticMatcher`) | Delta |',
    '| :--- | :---: | :---: | :---: |',
    `| **Precision@5** | ${formatPct(baseline.precisionAt5)} | ${formatPct(hybrid.precisionAt5)} | ${formatDelta(hybrid.precisionAt5, baseline.precisionAt5)} |`,
    `| **Precision@10** | ${formatPct(baseline.precisionAt10)} | ${formatPct(hybrid.precisionAt10)} | ${formatDelta(hybrid.precisionAt10, baseline.precisionAt10)} |`,
    `| **Recall@10** | ${formatPct(baseline.recallAt10)} | ${formatPct(hybrid.recallAt10)} | ${formatDelta(hybrid.recallAt10, baseline.recallAt10)} |`,
    `| **NDCG@10** | ${formatPct(baseline.ndcgAt10)} | ${formatPct(hybrid.ndcgAt10)} | ${formatDelta(hybrid.ndcgAt10, baseline.ndcgAt10)} |`,
    '',
    '## Quality Gate',
    `- **NDCG@10 Improved:** ${qualityGate.ndcgImproved ? 'PASS' : 'FAIL'}`,
    `- **Recall@10 Improved:** ${qualityGate.recallImproved ? 'PASS' : 'FAIL'}`,
    `- **Overall Status:** ${qualityGate.passed ? 'PASS — Hybrid semantic matcher outperforms keyword baseline on both NDCG@10 and Recall@10.' : 'FAIL — Hybrid semantic matcher did not outperform baseline on required quality gates.'}`,
    '',
    '> Note: Offline benchmark metrics evaluate ranking relevance on synthetic labeled pairs using deterministic concept embeddings. They complement—but do not replace—online behavioral analytics (`GET /api/admin/analytics/recommendations`).',
  ]
  return lines.join('\n')
}

async function main() {
  const asJson = process.argv.includes('--json')
  try {
    const report = await runOfflineEvaluation()
    if (asJson) {
      console.log(
        JSON.stringify(
          {
            metadata: report.metadata,
            baseline: report.baseline,
            hybrid: report.hybrid,
            deltas: report.deltas,
            qualityGate: report.qualityGate,
          },
          null,
          2
        )
      )
    } else {
      console.log(formatMarkdownReport(report))
    }

    if (!report.qualityGate.passed) {
      console.error('\nQuality gate failed: Hybrid engine did not outperform baseline on both NDCG@10 and Recall@10.')
      process.exitCode = 1
    }
  } catch (error) {
    console.error('Offline recommendation evaluation failed:', error.message)
    process.exitCode = 1
  }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)

if (isDirectExecution) {
  main()
}
