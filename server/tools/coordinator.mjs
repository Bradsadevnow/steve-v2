/**
 * The coordinator: the per-turn wrapper around the gate.
 *
 * The gate (gate.mjs) is pure Warden and knows nothing about turns, the open
 * internet, or a freeze switch. The coordinator adds the things Steve needs
 * that a single adjudication cannot express, because they span the several
 * gate calls (beats) of one user turn:
 *
 *   - FREEZE: an interior kill switch checked before every nomination, so it
 *     stops the next action within a turn, no model turn needed.
 *   - BUDGET: at most N nominations per user turn, and a daily cap.
 *   - TAINT: a turn that has read the public internet cannot, in that same
 *     turn, use a tool that reads Brad's private data, and the reverse.
 *     Whichever source comes first locks out the other. This is Steve's one
 *     extension over Warden, for the fact that he reads a hostile edge.
 *   - DESTRUCTIVE GUARD: a deterministic literal-text screen, run first, for
 *     verbs whose args carry a command (none in the first batch; it's the floor).
 *   - DENIAL FEEDBACK: a refusal comes back shaped so Steve can adapt in
 *     character, rather than failing silently.
 *
 * Everything that writes state still goes through the gate; the coordinator
 * only ever refuses earlier or annotates. It is not the write path.
 *
 * Wired to nothing yet: imported only by the tests until the turn path adopts it.
 */
import { NOMINATION, DENY, HOLD, ACCEPT } from './gate.mjs';
import { screen } from './destructive-guard.mjs';

export class Coordinator {
  /**
   * @param gate   a Gate (gate.mjs), with its principal already set
   * @param meta   per-verb metadata: { verb: { kind, source, screen? } } (TOOLMETA)
   * @param opts   { budgetPerTurn=4, budgetPerDay=200, clock }
   */
  constructor(gate, meta, { budgetPerTurn = 4, budgetPerDay = 200, clock = () => Date.now() / 1000 } = {}) {
    this.gate = gate;
    this.meta = meta || {};
    this.budgetPerTurn = budgetPerTurn;
    this.budgetPerDay = budgetPerDay;
    this.clock = clock;
    this.frozen = false;
    this.dayCount = 0;
    this.dayStart = Math.floor(clock() / 86400);
    this.lastUsed = {};         // verb -> time it last ran, for cooldowns
    this.startTurn();
  }

  /** Reset per user turn: new taint, new per-turn budget. Call at the top of a
   * user turn, before its beats. */
  startTurn() {
    this.taint = null;          // null | 'public' | 'private'
    this.turnCount = 0;
  }

  freeze() { this.frozen = true; }
  unfreeze() { this.frozen = false; }

  _enabledVerbs() {
    // Verbs this principal may currently use, for denial feedback's "allowed".
    const b = this.gate.b;
    return Object.keys(b.verbs).filter((v) => b.verbs[v].permitted
      && b.evaluate(this.gate.principal, v, b.expectedWhat(v, {}), {})[0] !== DENY).sort();
  }

  _refuse(stage, verb, reason, hint) {
    return {
      decision: DENY, stage, receipt: null,
      feedback: { denied: verb, reason, hint, allowed: this._enabledVerbs() },
    };
  }

  /** Adjudicate one nomination (one beat). Async because an authorized edge
   * read is fulfilled here (the gate stays synchronous; reads write no state).
   * Returns { decision, stage, receipt, feedback, fetched? }. */
  async run(modelOutput) {
    // Parse the single nomination for the pre-gate checks. If it does not parse
    // as exactly one, the pre-checks are skipped and the gate makes the call
    // (it will schema-deny), so parsing never becomes a second decision point.
    const lines = String(modelOutput).split('\n').map((l) => l.trim()).filter(Boolean);
    const noms = lines.map((l) => NOMINATION.exec(l)).filter(Boolean);
    const one = noms.length === 1 ? noms[0].groups : null;
    const verb = one?.verb ?? null;
    const m = verb ? (this.meta[verb] || {}) : {};

    if (this.frozen) {
      return this._refuse('freeze', verb, 'tools are frozen', 'Brad froze the tools; they come back when he unfreezes them');
    }

    // Roll the daily window.
    const today = Math.floor(this.clock() / 86400);
    if (today !== this.dayStart) { this.dayStart = today; this.dayCount = 0; }
    if (this.dayCount >= this.budgetPerDay) {
      return this._refuse('budget', verb, 'daily tool budget reached', 'that\'s all the tool use for today');
    }
    if (this.turnCount >= this.budgetPerTurn) {
      return this._refuse('budget', verb, 'per-turn tool budget reached', 'one thing at a time; ask again in a moment');
    }

    // COOLDOWN — a verb with cooldownSec may run at most once per window.
    if (verb && m.cooldownSec && this.lastUsed[verb] != null) {
      const waited = this.clock() - this.lastUsed[verb];
      if (waited < m.cooldownSec) {
        const mins = Math.round(waited / 60);
        const left = Math.max(1, Math.ceil((m.cooldownSec - waited) / 60));
        const ago = mins < 1 ? 'just now' : `${mins} min ago`;
        return this._refuse('cooldown', verb, `already used ${ago}`, `too soon; ${verb} unlocks again in about ${left} min`);
      }
    }

    if (one) {
      // DESTRUCTIVE GUARD — first, for command-bearing verbs only (none yet).
      if (m.screen) {
        const reason = screen(verb, parseArgs(one.args));
        if (reason) return this._refuse('destructive', verb, `destructive: ${reason}`, 'that would destroy data or take the host down; blocked outright');
      }

      // TAINT — public and private may not share a turn.
      if (m.source === 'public' && this.taint === 'private') {
        return this._refuse('taint', verb, 'turn already read Brad\'s private data', 'you looked at Brad\'s stuff this turn; the open web is off until the next message');
      }
      if (m.source === 'private' && this.taint === 'public') {
        return this._refuse('taint', verb, 'turn already read the public web', 'you\'ve been on the open web this turn; Brad\'s private tools are off until the next message');
      }
    }

    // Through the gate (synchronous: authorize + apply any state effect).
    const receipt = this.gate.adjudicate(modelOutput);
    this.turnCount += 1;
    this.dayCount += 1;

    // On a successful read, set the turn's taint from the verb's source.
    if (receipt.decision === ACCEPT && one && m.source) {
      this.taint = m.source;
    }
    if (receipt.decision === ACCEPT && verb && m.cooldownSec) this.lastUsed[verb] = this.clock();

    // FULFILL an authorized edge read: the gate said yes, so now reach out.
    // The fetch touches no canonical state; its data is returned for the
    // follow-up beat as quoted, attributed input, never as a nomination.
    let fetched;
    if (receipt.decision === ACCEPT && one && typeof m.fulfill === 'function') {
      try {
        fetched = await m.fulfill(parseArgs(one.args));
      } catch (e) {
        fetched = { source: m.source || 'edge', error: `${e.name}: ${e.message}` };
      }
    }

    let feedback = null;
    if (receipt.decision === DENY || receipt.decision === HOLD) {
      const last = receipt.decision_basis[receipt.decision_basis.length - 1];
      feedback = {
        denied: receipt.claim?.verb ?? verb,
        reason: last ? `${last[0]}: ${last[2]}` : receipt.decision.toLowerCase(),
        hint: receipt.decision === HOLD ? 'held for Brad to approve' : undefined,
        allowed: this._enabledVerbs(),
      };
    }
    return { decision: receipt.decision, stage: 'gate', receipt, feedback, fetched };
  }
}

// Parse a `k:v;k:v` arg string into an object (string values), for the guard.
function parseArgs(raw) {
  const out = {};
  for (const part of String(raw).split(';')) {
    const t = part.trim();
    if (!t.includes(':')) continue;
    const i = t.indexOf(':');
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return out;
}
