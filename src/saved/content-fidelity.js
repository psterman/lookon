/**
 * Message content fidelity: identity helpers, 3-axis metadata, pickBetter / replace rules.
 * Classic IIFE for content-script injection; side-effect import for SW/panel/tests.
 */
(() => {
  const CONTENT_SOURCES = Object.freeze(['api', 'import', 'dom', 'unknown']);
  const CONTENT_FORMATS = Object.freeze(['plain', 'markdown']);
  const CONTENT_COMPLETENESS = Object.freeze([
    'complete',
    'partial',
    'streaming',
    'unknown',
  ]);

  const SOURCE_RANK = Object.freeze({
    import: 4,
    api: 3,
    dom: 2,
    unknown: 1,
  });

  const COMPLETENESS_RANK = Object.freeze({
    complete: 4,
    partial: 2,
    streaming: 1,
    unknown: 0,
  });

  /** Soft cap for a single message body. Over → keep head + partial. */
  const MAX_CONTENT_CHARS = 2_000_000;
  const PREFIX_MATCH_LEN = 240;
  const QUALITY_STATS_KEY = 'lookon_content_fidelity_stats';

  function clampSource(v) {
    const s = String(v || '').trim();
    return CONTENT_SOURCES.includes(s) ? s : 'unknown';
  }

  function clampFormat(v) {
    const s = String(v || '').trim();
    return CONTENT_FORMATS.includes(s) ? s : 'plain';
  }

  function clampCompleteness(v) {
    const s = String(v || '').trim();
    return CONTENT_COMPLETENESS.includes(s) ? s : 'unknown';
  }

  function sourceRank(v) {
    return SOURCE_RANK[clampSource(v)] || 0;
  }

  function completenessRankMsg(v) {
    return COMPLETENESS_RANK[clampCompleteness(v)] || 0;
  }

  function inferContentFeatures(text) {
    const t = String(text || '');
    /** @type {string[]} */
    const out = [];
    if (/^#{1,3}\s+\S/m.test(t) || /^\s*[-*]\s+\S/m.test(t) || /^\s*\d+[.)]\s+\S/m.test(t)) {
      out.push('structure');
    }
    if (/```/.test(t) || /(?:^|\n)\s{4}\S/.test(t)) out.push('code');
    if (/^\|.+\|/m.test(t) && /\|[-: ]+\|/m.test(t)) out.push('table');
    if (/\$\$[\s\S]+?\$\$/.test(t) || /(^|[^$])\$[^$\n]{1,200}\$([^$]|$)/.test(t)) {
      out.push('math');
    }
    if (/!\[[^\]]*\]\(\s*https?:\/\//i.test(t)) out.push('image');
    if (/^\s*>\s+\S/m.test(t)) out.push('quote');
    return out;
  }

  function looksLikeMarkdown(text) {
    const feats = inferContentFeatures(text);
    if (feats.length) return true;
    const t = String(text || '');
    return /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|\[[^\]]+\]\(https?:\/\/)/.test(t);
  }

  /**
   * Completeness from capture evidence only — never “API ⇒ complete”,
   * never “non-empty ⇒ complete”. Missing evidence → unknown.
   */
  function inferContentCompleteness(opts = {}) {
    if (opts.pending || opts.streaming) return 'streaming';
    if (opts.truncated || opts.oversize || opts.truncatedAt) return 'partial';
    const rawHint = opts.contentCompleteness || opts.completeness;
    if (rawHint != null && String(rawHint).trim() !== '') {
      return clampCompleteness(rawHint);
    }
    const text = String(opts.content || opts.text || '');
    if (!text) return 'unknown';
    if (text.length >= MAX_CONTENT_CHARS) return 'partial';
    // Explicit evidence flags only.
    if (opts.complete === true || opts.finished === true || opts.done === true) {
      return 'complete';
    }
    return 'unknown';
  }

  function inferContentFormat(text, opts = {}) {
    if (opts.contentFormat) return clampFormat(opts.contentFormat);
    return looksLikeMarkdown(text) ? 'markdown' : 'plain';
  }

  function inferContentSource(opts = {}) {
    if (opts.contentSource) return clampSource(opts.contentSource);
    if (opts.source === 'import' || opts.fromImport) return 'import';
    if (opts.fromApi || opts.outlineApi || opts.timeSource === 'api') return 'api';
    if (opts.fromDom || opts.dom) return 'dom';
    return 'unknown';
  }

  function enrichMessageMeta(row = {}, opts = {}) {
    const content = String(row.content || opts.content || '');
    const contentSource = inferContentSource({ ...opts, ...row });
    const contentFormat = inferContentFormat(content, { ...opts, ...row });
    const contentCompleteness = inferContentCompleteness({
      ...opts,
      ...row,
      content,
    });
    let features;
    if (Array.isArray(row.contentFeatures) && row.contentFeatures.length) {
      features = row.contentFeatures;
    } else if (opts.skipFeatures) {
      features = [];
    } else {
      features = inferContentFeatures(content);
    }
    const captureRaw = row.captureVersion ?? opts.captureVersion;
    return {
      ...row,
      content,
      contentSource,
      contentFormat,
      contentCompleteness,
      contentFeatures: features,
      captureVersion: Number.isFinite(Number(captureRaw)) ? Number(captureRaw) : undefined,
    };
  }

  /** Platform-native message id (UUID / opaque) — not ol:/q:/ derived pair keys. */
  function looksLikeNativeMessageId(id) {
    const s = String(id || '').trim();
    // Real platform ids are usually ≥8; allow ≥4 so fixtures / short opaque ids still unify.
    if (!s || s.length < 4) return false;
    if (/^(ol:|q:|t:)/i.test(s)) return false;
    if (/:(user|assistant)(:v.+)?$/i.test(s)) return false;
    // Gemini API suffixes (`:u` / `:a`) are derived pair keys, not native UUIDs.
    if (/:[ua]$/i.test(s)) return false;
    return true;
  }

  /**
   * User externalId: native uuid as-is; else legacy `${pair}:user`.
   * Returns { externalId, legacyExternalIds }.
   */
  function resolveUserExternalId(c = {}, pairExt = null) {
    const mid = String(c.messageId || c.userMessageId || '').trim();
    if (looksLikeNativeMessageId(mid)) {
      return {
        externalId: mid.slice(0, 256),
        legacyExternalIds: [`${mid}:user`],
      };
    }
    if (pairExt) {
      const derived = `${pairExt}:user`;
      return { externalId: derived.slice(0, 256), legacyExternalIds: [] };
    }
    return { externalId: null, legacyExternalIds: [] };
  }

  /**
   * Assistant externalId: real answer id → question+version → legacy derived.
   * Returns string id (legacy) or { externalId, legacyExternalIds } when opts.structured.
   */
  function resolveAssistantExternalId(c = {}, pairExt = null, opts = {}) {
    const answerId = String(
      c.answerMessageId || c.answer_message_id || c.assistantMessageId || '',
    ).trim();
    /** @type {string[]} */
    const legacy = [];
    const userNative = looksLikeNativeMessageId(pairExt) ? pairExt : null;
    if (userNative) legacy.push(`${userNative}:assistant`);

    let externalId = null;
    if (looksLikeNativeMessageId(answerId)) {
      externalId = answerId.slice(0, 256);
    } else {
      const version = c.answerVersion ?? c.contentRevision ?? c.branchIndex;
      if (pairExt && version != null && String(version).trim() !== '') {
        externalId = `${pairExt}:assistant:v${String(version).trim()}`.slice(0, 256);
      } else if (pairExt) {
        externalId = `${pairExt}:assistant`.slice(0, 256);
      } else if (answerId && answerId.length >= 6) {
        externalId = answerId.slice(0, 256);
      }
    }
    if (opts.structured) {
      return {
        externalId,
        legacyExternalIds: legacy.filter((x) => x && x !== externalId),
      };
    }
    return externalId;
  }

  function assistantIdAliases(externalId, pairExt) {
    const id = String(externalId || '').trim();
    /** @type {string[]} */
    const out = [];
    if (id) out.push(id);
    if (pairExt) {
      const legacy = `${pairExt}:assistant`;
      if (!out.includes(legacy)) out.push(legacy);
      if (looksLikeNativeMessageId(pairExt) && !out.includes(pairExt)) {
        /* user id alone is not an alias for assistant */
      }
    }
    return out;
  }

  function normCmp(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function textsBasicallySame(a, b) {
    const x = normCmp(a);
    const y = normCmp(b);
    if (!x || !y) return false;
    if (x === y) return true;
    if (x.length < 32 || y.length < 32) return x === y;
    const strip = (s) =>
      s
        .replace(/^#{1,3}\s+/gm, '')
        .replace(/^\s*[-*]\s+/gm, '')
        .replace(/[`*_>#|]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    const sx = strip(x);
    const sy = strip(y);
    if (sx === sy) return true;
    const n = Math.min(PREFIX_MATCH_LEN, sx.length, sy.length);
    return (
      n >= 80 &&
      sx.slice(0, n) === sy.slice(0, n) &&
      Math.abs(sx.length - sy.length) < sx.length * 0.15
    );
  }

  /**
   * True only when the shorter body is fully contained as a prefix of the longer
   * (normalized whitespace). Prefix-of-240 alone is NOT enough — that falsely
   * treated divergent long DOM scrapes as "completions" of complete Markdown.
   */
  function isPrefixCompletion(shorter, longer) {
    const a = normCmp(shorter);
    const b = normCmp(longer);
    if (!a || !b || b.length <= a.length) return false;
    if (!b.startsWith(a)) return false;
    // Require meaningful growth so tiny whitespace drift does not count.
    return b.length >= a.length + 8;
  }

  /** Existing is incomplete enough that a longer prefix-matched body may complete it. */
  function allowsPrefixCompletion(completeness) {
    const c = clampCompleteness(completeness);
    return c === 'partial' || c === 'streaming' || c === 'unknown';
  }

  /**
   * Legacy alias match is only safe when the incoming row is the same answer as the
   * existing row. Shared derived ids like `${question}:assistant` can point at many
   * native branches — different bodies must NOT collapse onto the old row.
   */
  function legacyAliasConfirmsSameAnswer(existing, incoming) {
    if (!existing || !incoming) return false;
    const exContent = String(existing.content || '');
    const incContent = String(incoming.content || '');
    if (!exContent || !incContent) return false;
    if (
      existing.contentHash &&
      incoming.contentHash &&
      String(existing.contentHash) === String(incoming.contentHash)
    ) {
      return true;
    }
    if (exContent === incContent) return true;
    if (textsBasicallySame(exContent, incContent)) return true;
    const exC = clampCompleteness(existing.contentCompleteness);
    if (allowsPrefixCompletion(exC) && isPrefixCompletion(exContent, incContent)) {
      return true;
    }
    return false;
  }

  function capContent(text, max = MAX_CONTENT_CHARS) {
    const raw = String(text || '');
    if (raw.length <= max) return { content: raw, truncated: false, oversize: false };
    return { content: raw.slice(0, max), truncated: true, oversize: true };
  }

  /**
   * @returns {{ replace: boolean, reason: string, metaOnly?: boolean }}
   */
  function shouldReplaceMessageContent(existing, incoming) {
    if (!existing) return { replace: true, reason: 'new' };
    // Prefer caller-supplied meta; only infer missing axes (avoid re-deriving when hashed equal).
    const ex = enrichMessageMeta(existing, { skipFeatures: !!existing.contentFeatures });
    const inc = enrichMessageMeta(incoming, { skipFeatures: !!incoming.contentFeatures });

    const exVer = Number(ex.captureVersion) || 0;
    const incVer = Number(inc.captureVersion) || 0;
    if (exVer > 0 && incVer > 0 && incVer < exVer) {
      return { replace: false, reason: 'older_capture' };
    }

    const sameHash =
      ex.contentHash &&
      inc.contentHash &&
      String(ex.contentHash) === String(inc.contentHash);
    const sameText = ex.content === inc.content || sameHash;

    if (sameText) {
      const betterMeta =
        sourceRank(inc.contentSource) > sourceRank(ex.contentSource) ||
        (clampFormat(inc.contentFormat) === 'markdown' &&
          clampFormat(ex.contentFormat) === 'plain') ||
        completenessRankMsg(inc.contentCompleteness) >
          completenessRankMsg(ex.contentCompleteness);
      if (betterMeta) return { replace: false, reason: 'same_body_meta', metaOnly: true };
      return { replace: false, reason: 'unchanged' };
    }

    if (inc.isNewVersion || inc.forceReplace) {
      return { replace: true, reason: 'new_version' };
    }

    const exC = clampCompleteness(ex.contentCompleteness);
    const incC = clampCompleteness(inc.contentCompleteness);
    const exFmt = clampFormat(ex.contentFormat);
    const incFmt = clampFormat(inc.contentFormat);

    // Markdown anti-downgrade BEFORE length / prefix heuristics.
    if (
      exFmt === 'markdown' &&
      incFmt === 'plain' &&
      completenessRankMsg(exC) >= completenessRankMsg(incC)
    ) {
      return { replace: false, reason: 'keep_markdown' };
    }

    if (
      (exC === 'streaming' || exC === 'partial' || exC === 'unknown') &&
      (incC === 'complete' ||
        (inc.content.length > ex.content.length && isPrefixCompletion(ex.content, inc.content)))
    ) {
      // Incomplete → longer full-prefix completion, or explicit complete.
      if (incC === 'complete') return { replace: true, reason: 'upgrade_complete' };
    }

    if (exC === 'complete' && (incC === 'partial' || incC === 'streaming')) {
      return { replace: false, reason: 'refuse_downgrade' };
    }

    // Prefix completion ONLY when existing was incomplete — never for complete manuscripts.
    if (
      allowsPrefixCompletion(exC) &&
      inc.content.length > ex.content.length &&
      isPrefixCompletion(ex.content, inc.content)
    ) {
      return { replace: true, reason: 'prefix_complete' };
    }

    if (textsBasicallySame(ex.content, inc.content)) {
      if (incFmt === 'markdown' && exFmt === 'plain') {
        return { replace: true, reason: 'format_upgrade' };
      }
      if (sourceRank(inc.contentSource) > sourceRank(ex.contentSource)) {
        return { replace: true, reason: 'source_upgrade' };
      }
      if (inc.content.length > ex.content.length && allowsPrefixCompletion(exC)) {
        return { replace: true, reason: 'same_body_longer' };
      }
      return { replace: false, reason: 'same_body_keep', metaOnly: true };
    }

    if (exC === 'complete' && (incC === 'complete' || incC === 'unknown')) {
      if (
        sourceRank(inc.contentSource) > sourceRank(ex.contentSource) &&
        !(exFmt === 'markdown' && incFmt === 'plain' && inc.content.length < ex.content.length * 0.9)
      ) {
        if (inc.content.length < ex.content.length * 0.5) {
          return { replace: false, reason: 'refuse_short_cover' };
        }
        return { replace: true, reason: 'source_wins' };
      }
      return { replace: false, reason: 'ambiguous_keep' };
    }

    if (
      completenessRankMsg(incC) > completenessRankMsg(exC) ||
      (completenessRankMsg(incC) === completenessRankMsg(exC) &&
        inc.content.length > ex.content.length &&
        sourceRank(inc.contentSource) >= sourceRank(ex.contentSource) &&
        !(exFmt === 'markdown' && incFmt === 'plain'))
    ) {
      return { replace: true, reason: 'better_completeness_or_length' };
    }

    return { replace: false, reason: 'keep_existing' };
  }

  /**
   * Pick better candidate; returns the winning object so content + meta stay coupled.
   * @returns {{ content: string, contentSource: string, contentFormat: string, contentCompleteness: string, contentFeatures?: string[], reason: string, replaced: boolean }}
   */
  function pickBetterContent(a, b, metaA = {}, metaB = {}) {
    const leftRaw = typeof a === 'object' && a ? a : { content: a, ...metaA };
    const rightRaw = typeof b === 'object' && b ? b : { content: b, ...metaB };
    const left = enrichMessageMeta({
      ...leftRaw,
      content: String(leftRaw.content || '').trim(),
    });
    const right = enrichMessageMeta({
      ...rightRaw,
      content: String(rightRaw.content || '').trim(),
    });
    if (!left.content && right.content) {
      return { ...right, reason: 'empty_left', replaced: true };
    }
    if (!right.content && left.content) {
      return { ...left, reason: 'empty_right', replaced: false };
    }
    if (!left.content && !right.content) {
      return { ...left, reason: 'both_empty', replaced: false };
    }
    const decision = shouldReplaceMessageContent(left, right);
    if (decision.replace) {
      return { ...right, reason: decision.reason, replaced: true };
    }
    if (decision.metaOnly) {
      const merged = mergeMessageMeta(left, right);
      return { ...merged, content: left.content, reason: decision.reason, replaced: false };
    }
    return { ...left, reason: decision.reason, replaced: false };
  }

  /** String-only helper for call sites that only need the winning body. */
  function pickBetterContentText(a, b, metaA = {}, metaB = {}) {
    return pickBetterContent(a, b, metaA, metaB).content;
  }

  function mergeMessageMeta(existing, incoming) {
    const ex = enrichMessageMeta(existing);
    const inc = enrichMessageMeta(incoming);
    const next = { ...ex };
    if (sourceRank(inc.contentSource) > sourceRank(ex.contentSource)) {
      next.contentSource = inc.contentSource;
    }
    if (
      clampFormat(inc.contentFormat) === 'markdown' &&
      clampFormat(ex.contentFormat) === 'plain'
    ) {
      next.contentFormat = 'markdown';
    }
    if (
      completenessRankMsg(inc.contentCompleteness) >
      completenessRankMsg(ex.contentCompleteness)
    ) {
      next.contentCompleteness = inc.contentCompleteness;
    }
    if (Number(inc.captureVersion) > Number(ex.captureVersion || 0)) {
      next.captureVersion = Number(inc.captureVersion);
    }
    const feats = new Set([...(ex.contentFeatures || []), ...(inc.contentFeatures || [])]);
    next.contentFeatures = [...feats];
    return next;
  }

  /** Web sync must not clear-all; local agent re-parse may. */
  function allowClearAllMessages(conversation = {}, existing = null) {
    const kind = String(conversation.sourceKind || existing?.sourceKind || '');
    const source = String(conversation.source || existing?.source || '');
    if (kind === 'local_transcript' || source === 'agent') return true;
    return false;
  }

  /** @type {Record<string, number>} */
  let statsMem = {
    apiManuscript: 0,
    domFallback: 0,
    truncated: 0,
    refuseDowngrade: 0,
    historyUpgrade: 0,
    skipUnchanged: 0,
    writeMsTotal: 0,
    writeCount: 0,
    bytesStored: 0,
  };

  function bumpQualityStat(key, delta = 1) {
    if (!(key in statsMem)) statsMem[key] = 0;
    statsMem[key] += delta;
    try {
      if (typeof chrome !== 'undefined' && chrome?.storage?.session) {
        chrome.storage.session.set({ [QUALITY_STATS_KEY]: { ...statsMem } }).catch?.(() => {});
      }
    } catch {
      /* ignore */
    }
  }

  function getQualityStats() {
    return { ...statsMem };
  }

  function resetQualityStats() {
    for (const k of Object.keys(statsMem)) statsMem[k] = 0;
  }

  const api = {
    CONTENT_SOURCES,
    CONTENT_FORMATS,
    CONTENT_COMPLETENESS,
    MAX_CONTENT_CHARS,
    QUALITY_STATS_KEY,
    clampSource,
    clampFormat,
    clampCompleteness,
    sourceRank,
    completenessRankMsg,
    inferContentFeatures,
    looksLikeMarkdown,
    inferContentCompleteness,
    inferContentFormat,
    inferContentSource,
    enrichMessageMeta,
    resolveAssistantExternalId,
    assistantIdAliases,
    textsBasicallySame,
    isPrefixCompletion,
    allowsPrefixCompletion,
    legacyAliasConfirmsSameAnswer,
    capContent,
    shouldReplaceMessageContent,
    pickBetterContent,
    pickBetterContentText,
    mergeMessageMeta,
    allowClearAllMessages,
    looksLikeNativeMessageId,
    resolveUserExternalId,
    bumpQualityStat,
    getQualityStats,
    resetQualityStats,
  };

  const root =
    typeof globalThis !== 'undefined'
      ? globalThis
      : typeof window !== 'undefined'
        ? window
        : undefined;
  if (root) root.LookonContentFidelity = api;
})();
