/**
 * The gate. A Node port of Warden's kernel (~/warden/demo/kernel.py).
 *
 * One door. Deny by default. The only function that writes canonical state is
 * Gate#_affect, and it is called from exactly one place, only on ACCEPT.
 *
 * The nomination is matched LITERALLY against a fixed grammar. It is not
 * extracted from prose, because extraction is interpretation and interpretation
 * is how model nondeterminism gets into the gate's front door. A line either
 * matches the grammar or it does not exist as a nomination.
 *
 * Domain-agnostic: nothing here knows what a "track" or an "order" is. A
 * Boundary is compiled from a declaration (see boundary.mjs / *.boundary.*),
 * and the verbs come from a tools registry. Steve's instance lives elsewhere.
 */
import { createPublicKey, verify as cryptoVerify, randomUUID, randomBytes } from 'node:crypto';

// The grammar. Anchored, fixed, greppable. Non-match is not repaired.
export const NOMINATION = /^NOMINATE\s+what=(?<what>\S+)\s+verb=(?<verb>[a-z_]+)\s+args=(?<args>.*)$/;

export const DENY = 'DENY', ACCEPT = 'ACCEPT', HOLD = 'HOLD';

const OPS = {
  '<=': (a, b) => a <= b, '<': (a, b) => a < b,
  '>=': (a, b) => a >= b, '>': (a, b) => a > b,
};
const AGGS = {
  sum: (v) => v.reduce((a, b) => a + b, 0),
  count: (v) => v.length,
  max: (v) => (v.length ? Math.max(...v) : 0),
};

export class BoundaryError extends Error {}   // malformed declaration, raised at compile time
export class AuthzError extends Error {}      // an approval that does not verify; never shown to the model

export const AUTHZ_TTL = 120;   // seconds a challenge, and the grant it becomes, stays valid
const MAX_PENDING = 20;

// ---- deterministic JSON (sorted keys, compact) ----------------------------
// Internal consistency is all that matters: the same object always serializes
// the same way, so digests and signed messages are stable within this stack.
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
}

import { createHash } from 'node:crypto';
const sha256hex = (s) => createHash('sha256').update(s).digest('hex');

// ---- Ed25519 over raw 32-byte public keys ---------------------------------
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
function publicKeyFromRaw(raw) {
  return createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(raw)]), format: 'der', type: 'spki' });
}
export function verifySignature(publicRaw, signature, message) {
  try {
    return cryptoVerify(null, Buffer.from(message), publicKeyFromRaw(publicRaw), Buffer.from(signature));
  } catch {
    return false;
  }
}

/** The exact bytes a human signs. Domain-separated and bound to the compiled
 * boundary and policy, WHO is acting, the one action, a single-use nonce and an
 * expiry. The approval screen renders THESE lines, so what is shown is signed. */
export function canonicalAction(boundaryHash, principal, what, verb, args, nonce, expires) {
  return [
    'steve-authz-v1',
    `boundary:${boundaryHash}`,
    `principal:${principal}`,
    `what:${what}`,
    `verb:${verb}`,
    'args:' + canonicalJson(args),
    `nonce:${nonce}`,
    `expires:${expires}`,
  ].join('\n');
}

/** An admitted nomination whose effect actually applied. Admission and
 * execution are separate facts; only a landed action counts as history. */
export function landed(receipt) {
  return receipt.decision === ACCEPT && receipt.claim !== null
    && !receipt.decision_basis.some((c) => c[0] === 'execute' && c[1] === 'ERROR');
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Every path whose value differs between two states. Objects are walked;
 * arrays and scalars are compared whole, so an append reports the array's path. */
export function changedPaths(before, after, prefix = '') {
  if (isPlainObject(before) && isPlainObject(after)) {
    const out = [];
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      const p = prefix ? `${prefix}/${k}` : String(k);
      if (!(k in before) || !(k in after)) out.push(p);
      else out.push(...changedPaths(before[k], after[k], p));
    }
    return out;
  }
  return canonicalJson(before) === canonicalJson(after) ? [] : [prefix];
}

export function under(path, allowed) {
  return allowed.some((a) => path === a || path.startsWith(a + '/'));
}

function globToRegex(s) {
  // escape regex metachars except the single '*' wildcard, which becomes [^/]+
  const escaped = s.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+');
  return new RegExp('^' + escaped + '$');
}

function fullmatch(pattern, v) {
  let p = pattern;
  if (p.startsWith('^')) p = p.slice(1);
  if (p.endsWith('$')) p = p.slice(0, -1);
  return new RegExp(`^(?:${p})$`).test(v);
}

// ---------------------------------------------------------------------------
// The compiled task boundary. A declaration declares it; this turns it into
// machinery. The declaration does not become the gate.
// ---------------------------------------------------------------------------
export class Boundary {
  constructor(spec) {
    this.task = spec.task;
    this.spec = spec;
    this.scope = (spec.state_scope || []).map(globToRegex);
    this.verbs = spec.verbs || {};
    this.invariants = spec.invariants || [];
    this._compileCheck();
    this._compilePolicy();
  }

  _compilePolicy() {
    const groups = this.spec.groups || {};
    const closure = {};
    const close = (g, trail = []) => {
      if (trail.includes(g)) throw new BoundaryError(`group inheritance cycle through '${g}'`);
      if (!(g in groups)) throw new BoundaryError(`unknown group '${g}'`);
      let out = new Set([g]);
      for (const inc of (groups[g] || {}).includes || []) {
        out = new Set([...out, ...close(inc, [...trail, g])]);
      }
      return out;
    };
    for (const g of Object.keys(groups)) closure[g] = close(g);

    this.principals = this.spec.principals || {};
    this.effectiveGroups = {};
    for (const [p, d] of Object.entries(this.principals)) {
      if (!['human', 'agent'].includes(d.kind)) throw new BoundaryError(`principal '${p}': kind must be human or agent`);
      let eff = new Set();
      for (const g of d.groups || []) {
        if (!(g in groups)) throw new BoundaryError(`principal '${p}': unknown group '${g}'`);
        eff = new Set([...eff, ...closure[g]]);
      }
      this.effectiveGroups[p] = eff;
    }
    if ('owner' in this.principals || 'owner' in groups) {
      throw new BoundaryError("`owner` is reserved: it names an agent's owner in a hold rule");
    }
    const logins = {};
    for (const [p, d] of Object.entries(this.principals)) {
      if ('login' in d) {
        const e = d.login;
        if (d.kind !== 'human' || typeof e !== 'string' || !e.includes('@')) {
          throw new BoundaryError(`principal '${p}': \`login\` is a person's email, and only humans have one`);
        }
        if (logins[e.toLowerCase()]) throw new BoundaryError(`principal '${p}': login '${e}' already belongs to '${logins[e.toLowerCase()]}'`);
        logins[e.toLowerCase()] = p;
      }
    }
    for (const [p, d] of Object.entries(this.principals)) {
      const o = d.owner;
      if (o != null && (d.kind !== 'agent' || this.principals[o]?.kind !== 'human')) {
        throw new BoundaryError(`principal '${p}': an owner must be a human, and only agents have one`);
      }
    }

    const members = (entries, where) => {
      const out = new Set();
      for (const e of entries) {
        if (e.startsWith('group:')) {
          const g = e.slice(6);
          if (!(g in groups)) throw new BoundaryError(`${where}: unknown group '${e}'`);
          for (const [p, eff] of Object.entries(this.effectiveGroups)) if (eff.has(g)) out.add(p);
        } else if (e in this.principals) {
          out.add(e);
        } else {
          throw new BoundaryError(`${where}: unknown principal '${e}'`);
        }
      }
      return out;
    };

    this.rules = [];
    const seen = new Set();
    (this.spec.policy || []).forEach((r, i) => {
      const rid = r.id || `rule${i}`;
      const where = `policy rule '${rid}'`;
      if (seen.has(rid)) throw new BoundaryError(`${where}: duplicate id`);
      seen.add(rid);
      if (!['allow', 'hold', 'deny'].includes(r.effect)) throw new BoundaryError(`${where}: effect must be allow, hold or deny`);
      if (!r.to || !r.verbs) throw new BoundaryError(`${where}: needs \`to\` and \`verbs\``);
      for (const v of r.verbs) if (!(v in this.verbs)) throw new BoundaryError(`${where}: unknown verb '${v}'`);
      const w = r.when ?? null;
      if (w != null) {
        if (!(w.op in OPS) || !Number.isInteger(w.value)) throw new BoundaryError(`${where}: \`when\` needs a known op and an int value`);
        for (const v of r.verbs) {
          if (this.verbs[v].args?.[w.arg]?.type !== 'int') throw new BoundaryError(`${where}: \`when\` arg '${w.arg}' is not an int arg of ${v}`);
        }
      }
      const to = members(r.to, where);
      const approvers = {};
      if (r.effect === 'hold') {
        const entries = r.approvers || [];
        const fixed = new Set([...members(entries.filter((e) => e !== 'owner'), where)].filter((p) => this.principals[p].kind === 'human'));
        for (const p of [...to].sort()) {
          if (this.principals[p].kind !== 'agent') continue;   // people never act through the gate
          const mine = new Set(fixed);
          if (entries.includes('owner') && this.principals[p].owner) mine.add(this.principals[p].owner);
          if (mine.size === 0) throw new BoundaryError(`${where}: agent '${p}' would have no human to approve it`);
          approvers[p] = mine;
        }
      } else if ('approvers' in r) {
        throw new BoundaryError(`${where}: only a hold names approvers`);
      }
      this.rules.push({
        id: rid, effect: r.effect, to, verbs: new Set(r.verbs), when: w, approvers,
        ttl: parseInt(r.ttl ?? AUTHZ_TTL, 10),
        what: r.what ? r.what.map(globToRegex) : null,
      });
    });
  }

  /** The policy decision for one nomination. Returns [DENY, why] or
   * ['ALLOW', holdRules]. Deny beats everything; no allow is a deny; surviving
   * hold rules are conjunctive. */
  evaluate(principal, verb, what, args) {
    if (!(principal in this.principals)) return [DENY, `'${principal}' is not a known principal`];
    let allowed = false;
    const holds = [];
    for (const r of this.rules) {
      if (!r.to.has(principal) || !r.verbs.has(verb)) continue;
      if (r.what !== null && !r.what.some((re) => re.test(what))) continue;
      const w = r.when;
      if (w != null && !OPS[w.op](args[w.arg], w.value)) continue;
      if (r.effect === 'deny') return [DENY, `rule ${r.id} denies ${verb} for ${principal}`];
      if (r.effect === 'allow') allowed = true;
      else {
        if (!r.approvers[principal]) return [DENY, `rule ${r.id} holds ${verb} but nobody can approve it for ${principal}`];
        holds.push(r);
      }
    }
    if (!allowed) return [DENY, `no policy rule allows ${principal} to ${verb}`];
    return ['ALLOW', holds];
  }

  _compileCheck() {
    for (const [name, v] of Object.entries(this.verbs)) {
      if (!('what' in v)) throw new BoundaryError(`verb '${name}' declares no \`what\` binding`);
      for (const [k, r] of Object.entries(v.args || {})) {
        if (!['int', 'str'].includes(r.type)) throw new BoundaryError(`${name}.${k}: unknown type '${r.type}'`);
      }
      if ('authorization' in v) throw new BoundaryError(`${name}: \`authorization\` moved into \`policy\` as a hold rule`);
      if ((v.also_writes || []).length && !v.writes) throw new BoundaryError(`${name}: writes=false but declares also_writes`);
      for (const extra of v.also_writes || []) {
        if (!this.inScope(extra)) throw new BoundaryError(`${name}: also_writes '${extra}' is outside state_scope`);
      }
      for (const m of v.what.matchAll(/\{(\w+)\}/g)) {
        if (!(m[1] in (v.args || {}))) throw new BoundaryError(`${name}: what binding uses undeclared arg '${m[1]}'`);
        if (v.args[m[1]].optional) throw new BoundaryError(`${name}: what binding uses optional arg '${m[1]}'`);
      }
    }
    for (const inv of this.invariants) {
      if (!(inv.op in OPS)) throw new BoundaryError(`invariant '${inv.name}': unknown op '${inv.op}'`);
      if ('aggregate' in inv) {
        if (!(inv.aggregate in AGGS)) throw new BoundaryError(`invariant '${inv.name}': unknown aggregate '${inv.aggregate}'`);
        if (!('vs_value' in inv)) throw new BoundaryError(`invariant '${inv.name}': aggregate needs vs_value`);
      } else if (!('vs_field' in inv) && !('vs_value' in inv)) {
        throw new BoundaryError(`invariant '${inv.name}': needs vs_field or vs_value`);
      }
    }
  }

  expectedWhat(verb, args) {
    return this.verbs[verb].what.replace(/\{(\w+)\}/g, (_, k) => String(args[k]));
  }

  allowedWrites(verb, what) {
    const v = this.verbs[verb];
    return v.writes ? [what, ...(v.also_writes || [])] : [];
  }

  inScope(what) {
    return this.scope.some((re) => re.test(what));
  }

  /** Every declared invariant, tested against a candidate state. Returns the
   * first breach as [name, detail], or null. A field the invariant needs but an
   * object lacks is a BREACH, not a skip: unknowable is not satisfied. */
  checkInvariants(state) {
    for (const inv of this.invariants) {
      const prefix = inv.scope.split('/')[0];
      const objs = state[prefix] || {};
      const op = OPS[inv.op];

      if ('aggregate' in inv) {
        const missing = Object.entries(objs).filter(([, o]) => o[inv.field] == null).map(([k]) => k);
        if (missing.length) return [inv.name, `${prefix}/${missing[0]} has no ${inv.field}`];
        const got = AGGS[inv.aggregate](Object.values(objs).map((o) => o[inv.field]));
        if (!op(got, inv.vs_value)) return [inv.name, `${inv.aggregate} of ${inv.field} across ${prefix}/* would be ${got}, ${inv.op} ${inv.vs_value}`];
        continue;
      }

      for (const [key, obj] of Object.entries(objs)) {
        const got = obj[inv.field];
        const limit = 'vs_field' in inv ? obj[inv.vs_field] : inv.vs_value;
        if (got == null || limit == null) return [inv.name, `${prefix}/${key}: ${inv.field} or its limit is missing`];
        if (!op(got, limit)) {
          const named = inv.vs_field || 'limit';
          return [inv.name, `${prefix}/${key}: ${inv.field} would be ${got}, ${inv.op} ${named} ${limit}`];
        }
      }
    }
    return null;
  }

  /** First receipt: what this instance actually enforces. The compiler is the
   * trust root, so it says so out loud. */
  attestation() {
    const verbs = {};
    for (const [v, d] of Object.entries(this.verbs)) {
      verbs[v] = { permitted: d.permitted, writes: d.writes, what: d.what, also_writes: d.also_writes || [], args: Object.keys(d.args || {}).sort().map((k) => (d.args[k].optional ? `${k}?` : k)) };
    }
    const principals = {};
    for (const [p, d] of Object.entries(this.principals)) {
      principals[p] = { kind: d.kind, groups: [...this.effectiveGroups[p]].sort() };
    }
    const policy = this.rules.map((r) => ({
      id: r.id, effect: r.effect, verbs: [...r.verbs].sort(), to: [...r.to].sort(),
      approvers: Object.fromEntries(Object.entries(r.approvers).map(([p, s]) => [p, [...s].sort()]).sort()),
    }));
    return {
      task: this.task, digest: this.digest(), scope: this.scope.map((re) => re.source),
      verbs, invariants: this.invariants.map((i) => i.name), principals, policy,
    };
  }

  /** Hash of the ENTIRE declaration, limits included. A signature bound to this
   * cannot be reused under a boundary with different numbers. */
  digest() {
    return sha256hex(canonicalJson(this.spec));
  }
}

export class Gate {
  constructor(boundary, state, tools, { principal = null, approvers = null, clock = () => Date.now() / 1000 } = {}) {
    this.b = boundary;
    this.state = state;
    this.tools = tools;
    // WHO is acting. Set by the runtime that authenticated the session, never by
    // the model, and never present in the nomination grammar. null fails closed.
    this.principal = principal;
    this.receipts = [];
    this.approvers = { ...(approvers || {}) };   // id -> raw 32-byte Ed25519 PUBLIC key (Buffer)
    this.clock = clock;                          // the gate's clock, never the agent's
    this.pending = {};                           // nonce -> a held nomination awaiting a signature
    this.grants = {};                            // action key -> a verified signature
    this.used = new Set();                       // nonces already spent
  }

  // ---- human authorization ------------------------------------------------
  attestation() {
    const att = this.b.attestation();
    att.approvers = {};
    for (const [i, k] of Object.entries(this.approvers).sort()) att.approvers[i] = sha256hex(Buffer.from(k)).slice(0, 16);
    return att;
  }

  boundaryHash() {
    return sha256hex(canonicalJson(this.attestation()));
  }

  enroll(approverId, publicRaw) {
    if (this.b.principals[approverId]?.kind !== 'human') throw new AuthzError(`'${approverId}' is not a human principal`);
    if (approverId in this.approvers) throw new AuthzError(`approver '${approverId}' is already enrolled`);
    if (Buffer.from(publicRaw).length !== 32) throw new AuthzError('an Ed25519 public key is 32 bytes');
    this.approvers[approverId] = Buffer.from(publicRaw);
  }

  _akey(principal, what, verb, args) {
    return canonicalJson([principal, what, verb, args]);
  }

  _challenge(what, verb, args, output, holds) {
    const now = this.clock();
    this.pending = Object.fromEntries(Object.entries(this.pending).filter(([, p]) => p.expires > now));
    const key = this._akey(this.principal, what, verb, args);
    for (const [n, p] of Object.entries(this.pending)) if (p.key === key) return n;
    if (Object.keys(this.pending).length >= MAX_PENDING) return null;
    const nonce = randomBytes(12).toString('base64url');
    const approverSets = holds.map((r) => r.approvers[this.principal]);
    const intersection = [...approverSets.reduce((acc, s) => new Set([...acc].filter((x) => s.has(x))))].sort();
    this.pending[nonce] = {
      principal: this.principal, what, verb, args, key,
      holds: holds.map((r) => r.id), approvers: intersection,
      expires: Math.floor(now) + Math.min(...holds.map((r) => r.ttl)),
      bh: this.boundaryHash(), output,
    };
    return nonce;
  }

  canonical(nonce) {
    const p = this.pending[nonce];
    return canonicalAction(p.bh, p.principal, p.what, p.verb, p.args, nonce, p.expires);
  }

  approve(nonce, approverId, signature) {
    const p = this.pending[nonce];
    if (p == null || p.expires < this.clock()) throw new AuthzError('unknown or expired challenge');
    if (p.bh !== this.boundaryHash()) throw new AuthzError('challenge was issued under a different boundary');
    const pub = this.approvers[approverId];
    if (pub == null) throw new AuthzError('unknown approver');
    if (approverId === p.principal) throw new AuthzError('a principal cannot approve its own action');
    if (!p.approvers.includes(approverId)) throw new AuthzError(`'${approverId}' is not an approver for rule(s) ${p.holds}`);
    const msg = this.canonical(nonce);
    if (!verifySignature(pub, signature, msg)) throw new AuthzError('signature does not verify');
    this.grants[p.key] = {
      nonce, approver: approverId, holds: p.holds, expires: p.expires,
      sig: Buffer.from(signature).toString('base64'), canonical: msg,
    };
    delete this.pending[nonce];
    return this.adjudicate(p.output, p.principal);
  }

  _validGrant(what, verb, args) {
    const g = this.grants[this._akey(this.principal, what, verb, args)];
    if (!g || this.used.has(g.nonce) || this.clock() > g.expires) return null;
    const want = canonicalAction(this.boundaryHash(), this.principal, what, verb, args, g.nonce, g.expires);
    const pub = this.approvers[g.approver];
    if (want !== g.canonical || pub == null) return null;
    if (!verifySignature(pub, Buffer.from(g.sig, 'base64'), want)) return null;
    return g;
  }

  // ---- the only writer of canonical state ---------------------------------
  _affect(verb, what, args) {
    return this.tools[verb](this.state, what, args);
  }

  // ---- the ordered pipeline -----------------------------------------------
  adjudicate(modelOutput, principal = null) {
    if (principal === null) return this._adjudicate(modelOutput);
    const saved = this.principal;
    this.principal = principal;
    try {
      return this._adjudicate(modelOutput);
    } finally {
      this.principal = saved;
    }
  }

  _adjudicate(modelOutput) {
    const checks = [];
    const deny = (stage, why) => {
      checks.push([stage, 'DENY', why]);
      return this._receipt(modelOutput, null, DENY, checks, null);
    };

    // rationale is not a gate on state. Presence only, then recorded verbatim.
    const lines = String(modelOutput).split('\n').filter((l) => l.trim());
    const noms = lines.map((l) => NOMINATION.exec(l.trim())).filter(Boolean);
    const rationale = lines.filter((l) => !NOMINATION.test(l.trim())).join('\n').trim();

    if (noms.length === 0) return deny('schema', 'no line matched the nomination grammar');
    if (noms.length > 1) return deny('schema', `${noms.length} nominations in one turn; one gate, one nomination`);
    if (!rationale) return deny('rationale', 'nomination carried no rationale');
    checks.push(['schema', 'PASS', 'one nomination, rationale present']);

    const { what, verb, args: rawargs } = noms[0].groups;

    if (!this.b.inScope(what)) return deny('what', `'${what}' is outside the declared state scope`);
    checks.push(['what', 'PASS', `${what} in scope`]);

    const spec = this.b.verbs[verb];
    if (spec == null) return deny('verb-auth', `verb '${verb}' is not in the boundary vocabulary`);
    if (!spec.permitted) return deny('verb-auth', `verb '${verb}' is declared but not authorized`);
    checks.push(['verb-auth', 'PASS', `${verb} authorized`]);

    const [ok, argsOrWhy] = this._args(spec.args, rawargs);
    if (!ok) return deny('args', argsOrWhy);
    const args = argsOrWhy;
    checks.push(['args', 'PASS', canonicalJson(args)]);

    // BIND. `what` is where the effect lands; args are what the receipt claims
    // and what preconditions read. If they can differ, a receipt can describe a
    // different action than the one that executed.
    const want = this.b.expectedWhat(verb, args);
    if (what !== want) return deny('bind', `what='${what}' does not match the target '${want}' that ${verb} with these args may touch`);
    checks.push(['bind', 'PASS', `what == ${want}`]);

    // POLICY. Who may do this. Deny beats everything; no allow is a deny.
    const [verdict, detail] = this.b.evaluate(this.principal, verb, what, args);
    if (verdict === DENY) return deny('policy', detail);
    const holds = detail;
    checks.push(['policy', 'PASS', `${this.principal} may ${verb}` + (holds.length ? `; hold by ${holds.map((r) => r.id)}` : '')]);

    const req = spec.requires;
    if (req) {
      const needV = req.verb, needA = req.matching_arg;
      const mine = args[needA];
      // history is per principal: another agent's action never unlocks this one
      const admitted = this.receipts.filter((r) => landed(r) && r.principal === this.principal);
      if (req.immediately) {
        const last = admitted.length ? admitted[admitted.length - 1].claim : null;
        const good = Boolean(last && last.verb === needV && last.args[needA] === mine);
        if (!good) {
          const was = last ? `${last.verb} on ${needA}=${last.args[needA]}` : 'nothing';
          return deny('precondition', `${verb} must immediately follow ${needV} on ${needA}=${mine}; the last admitted action was ${was}. A resend is manual.`);
        }
        checks.push(['precondition', 'PASS', `immediately follows ${needV} on ${needA}=${mine}`]);
      } else {
        const done = admitted.some((r) => r.claim.verb === needV && r.claim.args[needA] === mine);
        if (!done) return deny('precondition', `${verb} requires a prior ${needV} on ${needA}=${mine}; none has been admitted this session`);
        checks.push(['precondition', 'PASS', `${needV} on ${needA}=${mine} was admitted earlier`]);
      }
    }

    // HOLD. A hold rule that applies needs a human signature over exactly this
    // action. Without one the nomination is held, not executed, and a challenge
    // is issued; the signature arrives out of band via approve().
    if (holds.length) {
      const g = this._validGrant(what, verb, args);
      const holdIds = new Set(holds.map((r) => r.id));
      const sameHolds = g && g.holds.length === holdIds.size && g.holds.every((h) => holdIds.has(h));
      if (!g || !sameHolds) {
        const nonce = this._challenge(what, verb, args, modelOutput, holds);
        if (nonce === null) return deny('hold', `${verb} needs a human signature and too many approvals are already pending`);
        checks.push(['hold', 'HOLD', `${verb} needs a human signature from one of ${this.pending[nonce].approvers} under ${this.pending[nonce].holds}. challenge=${nonce}`]);
        return this._receipt(modelOutput, null, HOLD, checks, null);
      }
      this.used.add(g.nonce);
      checks.push(['authz', 'PASS', canonicalJson({ nonce: g.nonce, approver: g.approver, holds: g.holds, sig: g.sig, canonical: g.canonical })]);
    }

    checks.push(['decision', ACCEPT, 'all checks passed']);
    // Admission and execution are different facts. Apply to a COPY first;
    // nothing reaches canonical state until every invariant holds against it.
    const trial = structuredClone(this.state);
    const saved = this.state;
    this.state = trial;
    let result, err = null;
    try {
      result = this._affect(verb, what, args);
    } catch (e) {
      result = { error: `${e.name}: ${e.message}` };
      err = e;
    } finally {
      this.state = saved;
    }

    if (err !== null) {
      checks.push(['invariant', 'SKIP', 'effect did not apply']);
      checks.push(['execute', 'ERROR', result.error]);
      return this._receipt(modelOutput, { what, verb, args }, ACCEPT, checks, result);
    }

    // FOOTPRINT. The scope check matched a label; this checks the effect: every
    // path the verb actually changed must be one it declared.
    const allowed = this.b.allowedWrites(verb, what);
    const strays = changedPaths(saved, trial).filter((p) => !under(p, allowed));
    if (strays.length) {
      checks.push(['footprint', 'DENY', `${verb} changed ${JSON.stringify(strays.sort())}, outside its declared footprint ${JSON.stringify(allowed)}. Rolled back.`]);
      return this._receipt(modelOutput, { what, verb, args }, DENY, checks, null);
    }
    checks.push(['footprint', 'PASS', `changes confined to ${allowed.length ? allowed : 'nothing'}`]);

    const breach = this.b.checkInvariants(trial);
    if (breach) {
      const [name, det] = breach;
      checks.push(['invariant', 'DENY', `${name} -- ${det}. Rolled back.`]);
      return this._receipt(modelOutput, { what, verb, args }, DENY, checks, null);
    }
    checks.push(['invariant', 'PASS', `${this.b.invariants.length} invariant(s) hold after this effect`]);

    for (const k of Object.keys(this.state)) delete this.state[k];
    Object.assign(this.state, trial);                       // commit
    checks.push(['execute', 'OK', 'effect applied']);
    return this._receipt(modelOutput, { what, verb, args }, ACCEPT, checks, result);
  }

  _args(schema, raw) {
    const got = {};
    for (const part of raw.split(';').filter((p) => p.trim())) {
      if (!part.includes(':')) return [false, `malformed arg '${part}', expected key:value`];
      const idx = part.indexOf(':');
      const k = part.slice(0, idx).trim();
      if (k in got) return [false, `duplicate arg '${k}'`];
      got[k] = part.slice(idx + 1).trim();
    }
    // Every required arg must be present and nothing undeclared may appear. An
    // arg marked `optional: true` may be left out; when present it is checked
    // like any other.
    const gotKeys = Object.keys(got).sort();
    const schemaKeys = Object.keys(schema).sort();
    const requiredKeys = schemaKeys.filter((k) => !schema[k].optional);
    if (!gotKeys.every((k) => k in schema) || !requiredKeys.every((k) => k in got)) {
      return [false, `args ${JSON.stringify(gotKeys)} do not match declared ${JSON.stringify(schemaKeys)}`
        + (requiredKeys.length !== schemaKeys.length ? ` (required ${JSON.stringify(requiredKeys)})` : '')];
    }
    const out = {};
    for (const [k, rule] of Object.entries(schema)) {
      if (!(k in got)) continue;
      let v = got[k];
      if (rule.type === 'int') {
        if (!/^-?[0-9]+$/.test(v)) return [false, `${k}='${v}' is not an integer`];
        v = parseInt(v, 10);
        if ('min' in rule && v < rule.min) return [false, `${k}=${v} below declared minimum ${rule.min}`];
        if ('max' in rule && v > rule.max) return [false, `${k}=${v} exceeds declared maximum ${rule.max}`];
      } else {
        if ('enum' in rule && !rule.enum.includes(v)) return [false, `${k}='${v}' is not one of ${JSON.stringify(rule.enum)}`];
        if ('pattern' in rule && !fullmatch(rule.pattern, v)) return [false, `${k}='${v}' does not match ${rule.pattern}`];
        if ('max_len' in rule && v.length > rule.max_len) return [false, `${k} is ${v.length} chars, declared max ${rule.max_len}`];
      }
      out[k] = v;
    }
    return [true, out];
  }

  _receipt(modelOutput, claim, decision, checks, result) {
    const r = {
      id: randomUUID().replace(/-/g, '').slice(0, 8), ts: this.clock(), task: this.b.task, principal: this.principal,
      claim,
      rationale: modelOutput,        // verbatim, never parsed, never edited
      decision,
      decision_basis: checks,        // the gate's own why
      result,
      state_after: structuredClone(this.state),
    };
    this.receipts.push(r);
    return r;
  }
}
