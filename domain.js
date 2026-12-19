// Port of the native occurrence-based nested rotation; no calendar-day skipping.
export const VERSION = 1;
const copy = (value) => structuredClone(value);
const id = () => globalThis.crypto.randomUUID();
const require = (condition, message = "Invalid configuration") => {
  if (!condition) throw Error(message);
};
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const unique = (xs) => new Set(xs).size === xs.length;
export const day = (value) => {
  const d = new Date(value);
  return [d.getFullYear(), d.getMonth(), d.getDate()].join("-");
};
export const key = (...parts) => JSON.stringify(parts);
export const total = (session) => session.primary + session.supplementary;
const next = (ids, current) =>
  ids[(ids.indexOf(current) + 1) % ids.length] ?? null;
export function repair(program, previous = program.groups) {
  const retain = (cursor, old, ids) => {
    if (ids.includes(cursor)) return cursor;
    const index = old.indexOf(cursor);
    if (index >= 0)
      for (let n = 1; n <= old.length; n++) {
        const candidate = old[(index + n) % old.length];
        if (ids.includes(candidate)) return candidate;
      }
    return ids[0] ?? null;
  };
  for (const g of program.groups)
    g.cursor = retain(
      g.cursor,
      previous.find((p) => p.id === g.id)?.entries.map((e) => e.id) ?? [],
      g.entries.map((e) => e.id),
    );
  program.cursor = retain(
    program.cursor,
    previous.filter((g) => g.entries.length).map((g) => g.id),
    program.groups.filter((g) => g.entries.length).map((g) => g.id),
  );
}
export function current(program) {
  const group = program.groups.find((g) => g.id === program.cursor);
  const entry = group?.entries.find((e) => e.id === group.cursor);
  return entry
    ? { groupID: group.id, categoryID: group.categoryID, ...copy(entry) }
    : null;
}
export function advance(program, groupID, entryID) {
  const group = program.groups.find((g) => g.id === groupID);
  if (group && group.cursor === entryID)
    group.cursor = next(
      group.entries.map((e) => e.id),
      entryID,
    );
  if (program.cursor === groupID)
    program.cursor = next(
      program.groups.filter((g) => g.entries.length).map((g) => g.id),
      groupID,
    );
  repair(program);
}
export function projection(state) {
  const p = copy(state.program);
  const s = state.session;
  const m = current(p);
  if (s && !s.consumed) advance(p, s.groupID, s.entryID);
  else if (!s && m) advance(p, m.groupID, m.id);
  return current(p);
}
export function consume(state) {
  const s = state.session;
  if (!s || s.consumed) return;
  advance(state.program, s.groupID, s.entryID);
  if (s.programID !== state.program.id && state.saved[s.programID])
    advance(state.saved[s.programID], s.groupID, s.entryID);
  s.consumed = true;
}
export function resolve(state, now = new Date()) {
  const s = state.session;
  if (s && new Date(s.startedAt) <= now && day(s.startedAt) !== day(now)) {
    consume(state);
    state.session = null;
  }
  return state;
}
export function createState(catalogue) {
  const state = {
    version: VERSION,
    definitions: {
      categories: copy(catalogue.categories),
      exercises: copy(catalogue.exercises),
    },
    deleted: [],
    saved: {},
    memory: {},
    samples: {},
    program: { id: "default", name: "Default", groups: [], cursor: null },
    session: null,
    starts: null,
    lastTimestamp: null,
    setup: false,
    light: true,
  };
  loadTemplate(
    state,
    catalogue.programTemplates.find((t) => t.id === "default"),
  );
  return state;
}
const visible = (s, eid) =>
  s.definitions.exercises.some((e) => e.id === eid) && !s.deleted.includes(eid);
export function loadTemplate(state, template) {
  cacheProgram(state);
  const previous = state.program.id.startsWith("custom-")
    ? { groups: [], cursor: null }
    : state.program;
  const groups =
    template.groups ??
    template.exerciseIDs.reduce((groups, eid) => {
      const categoryID = state.definitions.exercises.find(
        (e) => e.id === eid,
      ).categoryID;
      let g = groups.find((g) => g.categoryID === categoryID);
      if (!g) groups.push((g = { categoryID, exerciseIDs: [] }));
      g.exerciseIDs.push(eid);
      return groups;
    }, []);
  const program = {
    id: template.id,
    name: template.name,
    cursor: previous.cursor,
    groups: groups.map((g) => {
      const old = previous.groups.find((p) => p.categoryID === g.categoryID);
      const group = {
        id: old?.id ?? id(),
        categoryID: g.categoryID,
        cursor: old?.cursor ?? null,
        entries: g.exerciseIDs
          .filter((eid) => visible(state, eid))
          .map((eid) => {
            const retained = old?.entries.find((e) => e.exerciseID === eid);
            const memory = state.memory[key(template.id, g.categoryID, eid)];
            const baseline = state.memory[key("baseline", g.categoryID, eid)];
            const def = state.definitions.exercises.find((e) => e.id === eid);
            return {
              id: retained?.id ?? id(),
              exerciseID: eid,
              target:
                memory?.target ??
                baseline?.target ??
                retained?.target ??
                def.defaultRepetitionTarget,
              supplementaryID:
                memory && Object.hasOwn(memory, "supplementaryID")
                  ? memory.supplementaryID
                  : (template.supplementaryExercises?.[eid] ?? null),
            };
          }),
      };
      for (const e of group.entries)
        if (!visible(state, e.supplementaryID)) e.supplementaryID = null;
      return group;
    }),
  };
  repair(program, previous.groups);
  state.program = program;
}
export function cacheProgram(s) {
  if (s.program.id.startsWith("custom-"))
    s.saved[s.program.id] = copy(s.program);
  else
    for (const g of s.program.groups)
      for (const e of g.entries) {
        const k = key(s.program.id, g.categoryID, e.exerciseID);
        s.memory[k] = { ...s.memory[k], supplementaryID: e.supplementaryID };
        // Manual targets are shared across presets; automatic targets are scoped.
        if (s.memory[k].target) s.memory[k].target = e.target;
        else
          s.memory[key("baseline", g.categoryID, e.exerciseID)] = {
            target: e.target,
          };
      }
}
export function chooseProgram(s, catalogue, programID) {
  if (s.saved[programID]) {
    cacheProgram(s);
    s.program = copy(s.saved[programID]);
  } else {
    const t = catalogue.programTemplates.find((t) => t.id === programID);
    require(t);
    loadTemplate(s, t);
  }
}
const nameKey = (x) =>
  x
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
export function createProgram(s, catalogue, name) {
  name = name.trim();
  require(name &&
    ![...catalogue.programTemplates, ...Object.values(s.saved)].some(
      (p) => nameKey(p.name) === nameKey(name),
    ), "Choose a unique program name");
  cacheProgram(s);
  s.program = { id: "custom-" + id(), name, groups: [], cursor: null };
  cacheProgram(s);
}
export function addGroup(s, categoryID) {
  require(s.definitions.categories.some((c) => c.id === categoryID));
  if (!s.program.groups.some((g) => g.categoryID === categoryID))
    s.program.groups.push({ id: id(), categoryID, entries: [], cursor: null });
}
export function addExercise(s, exerciseID, categoryID) {
  require(visible(s, exerciseID));
  addGroup(s, categoryID);
  const g = s.program.groups.find((g) => g.categoryID === categoryID);
  require(!g.entries.some(
    (e) => e.exerciseID === exerciseID,
  ), "Already selected in this group");
  const def = s.definitions.exercises.find((e) => e.id === exerciseID);
  g.entries.push({
    id: id(),
    exerciseID,
    target: def.defaultRepetitionTarget,
    supplementaryID: null,
  });
  repair(s.program);
}
export function editGraph(s, mutate) {
  const old = copy(s.program.groups);
  mutate(s.program);
  repair(s.program, old);
}
export function setNext(s, groupID, entryID = null) {
  const g = s.program.groups.find((g) => g.id === groupID);
  require(
    g?.entries.length && (!entryID || g.entries.some((e) => e.id === entryID)),
  );
  consume(s);
  if (entryID) g.cursor = entryID;
  else s.program.cursor = groupID;
}
export function setTarget(s, groupID, entryID, target) {
  require(positive(target), "Enter a positive whole number");
  const g = s.program.groups.find((g) => g.id === groupID),
    e = g?.entries.find((e) => e.id === entryID);
  require(e);
  e.target = target;
  if (!s.program.id.startsWith("custom-")) {
    const k = key(s.program.id, g.categoryID, e.exerciseID);
    if (s.memory[k]?.target) s.memory[k].target = target;
    else s.memory[key("baseline", g.categoryID, e.exerciseID)] = { target };
  }
}
export function createDefinition(s, kind, name, categoryID) {
  name = name.trim();
  const list = s.definitions[kind];
  require(name &&
    !list.some(
      (x) => nameKey(x.name) === nameKey(name),
    ), "Choose a unique name");
  const def = { id: "custom-" + id(), name };
  if (kind === "exercises") {
    require(s.definitions.categories.some((c) => c.id === categoryID));
    Object.assign(def, { categoryID, defaultRepetitionTarget: 100 });
  }
  list.push(def);
  return def.id;
}
export function renameExercise(s, eid, name) {
  name = name.trim();
  require(name &&
    !s.definitions.exercises.some(
      (e) => e.id !== eid && nameKey(e.name) === nameKey(name),
    ), "Choose a unique name");
  s.definitions.exercises.find((e) => e.id === eid).name = name;
}
export function deleteExercise(s, eid) {
  require(visible(s, eid));
  s.deleted.push(eid);
  const remove = (p) => {
    const before = copy(p.groups);
    for (const g of p.groups) {
      g.entries = g.entries.filter((e) => e.exerciseID !== eid);
      for (const e of g.entries)
        if (e.supplementaryID === eid) e.supplementaryID = null;
    }
    repair(p, before);
  };
  remove(s.program);
  Object.values(s.saved).forEach(remove);
  for (const [k, v] of Object.entries(s.memory))
    if (v.supplementaryID === eid) s.memory[k].supplementaryID = null;
}
export function canStartEarly(s, now = new Date()) {
  return !!(
    s.session?.finishedAt &&
    new Date(s.session.finishedAt) <= now &&
    s.starts?.filter((t) => day(t) === day(now)).length === 1 &&
    projection(s)
  );
}
function clock(s, now) {
  require(!s.lastTimestamp ||
    new Date(s.lastTimestamp) <=
      now, "Device time moved backwards. Restore the current time before recording.");
}
export function start(s, now = new Date(), early = false) {
  resolve(s, now);
  clock(s, now);
  if (early) {
    require(canStartEarly(s, now), "The next workout is unavailable");
    consume(s);
  } else if (s.session) return;
  require(!s.starts?.some((t) => day(t) === day(now)) ||
    early, "A workout already occupied this day");
  const m = current(s.program);
  require(m, "Select a movement first");
  const exercise = s.definitions.exercises.find((e) => e.id === m.exerciseID);
  s.starts = early
    ? [...s.starts.filter((t) => day(t) === day(now)), now.toISOString()]
    : [now.toISOString()];
  s.session = {
    programID: s.program.id,
    groupID: m.groupID,
    categoryID: m.categoryID,
    entryID: m.id,
    exerciseID: m.exerciseID,
    name: exercise.name,
    categoryName: s.definitions.categories.find((c) => c.id === m.categoryID)
      .name,
    target: m.target,
    supplementaryID: m.supplementaryID,
    supplementaryName:
      s.definitions.exercises.find((e) => e.id === m.supplementaryID)?.name ??
      null,
    primary: 0,
    supplementary: 0,
    recordingSupplementary: false,
    latest: null,
    startedAt: now.toISOString(),
    finishedAt: null,
    consumed: false,
    acknowledged: false,
  };
  s.lastTimestamp = now.toISOString();
}
function writable(s, now) {
  resolve(s, now);
  clock(s, now);
  require(s.session &&
    !s.session.finishedAt &&
    day(s.session.startedAt) === day(now), "Start today’s workout first");
  return s.session;
}
export function effort(s, reps, now = new Date(), correcting = false) {
  const session = writable(s, now);
  require(positive(reps), "Enter a positive whole number");
  const role = correcting
    ? session.latest?.role
    : session.recordingSupplementary
      ? "supplementary"
      : "primary";
  require(role, "There is no effort to correct");
  const value = session[role] + reps - (correcting ? session.latest.reps : 0);
  require(Number.isSafeInteger(value) &&
    Number.isSafeInteger(
      value + session[role === "primary" ? "supplementary" : "primary"],
    ), "Repetition total is too large");
  session[role] = value;
  session.latest = { role, reps };
  s.lastTimestamp = now.toISOString();
}
export function finish(s, now = new Date(), confirmed = false) {
  const session = writable(s, now);
  require(total(session) >= session.target ||
    confirmed, "Confirm finishing below target");
  session.finishedAt = now.toISOString();
  s.lastTimestamp = now.toISOString();
  if (!session.supplementary && total(session) > 0) {
    const k = key(session.programID, session.categoryID, session.exerciseID);
    const samples = (s.samples[k] = [
      ...(s.samples[k] ?? []),
      total(session),
    ].slice(-3));
    if (samples.length === 3) {
      const target =
        samples.reduce((sum, n) => sum + Math.floor(n / 3), 0) +
        Math.floor((samples.reduce((sum, n) => sum + (n % 3), 0) + 1) / 3);
      if (!session.programID.startsWith("custom-"))
        s.memory[k] = { ...s.memory[k], target };
      const p =
        s.program.id === session.programID
          ? s.program
          : s.saved[session.programID];
      const entry = p?.groups
        .find((g) => g.categoryID === session.categoryID)
        ?.entries.find((e) => e.exerciseID === session.exerciseID);
      if (entry) entry.target = target;
    }
  }
}
export function validate(s) {
  require(s && s.version === VERSION, "Unsupported state version");
  const fields = (value, names) =>
    require(value &&
      Object.keys(value).every((k) =>
        names.includes(k),
      ), "Unexpected stored fields");
  fields(s, [
    "version",
    "definitions",
    "deleted",
    "saved",
    "memory",
    "samples",
    "program",
    "session",
    "starts",
    "lastTimestamp",
    "setup",
    "light",
  ]);
  fields(s.definitions, ["categories", "exercises"]);
  require(
    s.definitions &&
      Array.isArray(s.definitions.categories) &&
      Array.isArray(s.definitions.exercises),
  );
  for (const list of Object.values(s.definitions)) {
    require(
      Array.isArray(list) &&
        unique(list.map((d) => d.id)) &&
        list.every(
          (d) =>
            typeof d.id === "string" &&
            d.id &&
            typeof d.name === "string" &&
            d.name.trim(),
        ),
    );
  }
  const safeID = (value) =>
    typeof value === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(value) &&
    !["__proto__", "constructor", "prototype"].includes(value);
  require(
    Object.values(s.definitions).every((list) =>
      list.every((d) => safeID(d.id)),
    ),
  );
  const categories = s.definitions.categories.map((c) => c.id),
    exercises = s.definitions.exercises.map((e) => e.id);
  require(
    s.definitions.exercises.every(
      (e) =>
        categories.includes(e.categoryID) &&
        positive(e.defaultRepetitionTarget),
    ),
  );
  require(
    Array.isArray(s.deleted) &&
      unique(s.deleted) &&
      s.deleted.every((e) => exercises.includes(e)),
  );
  require(
    s.saved &&
      s.memory &&
      s.samples &&
      typeof s.setup === "boolean" &&
      typeof s.light === "boolean",
  );
  require(
    !Array.isArray(s.saved) &&
      Object.entries(s.saved).every(
        ([k, p]) => safeID(k) && p.id === k && k.startsWith("custom-"),
      ),
  );
  for (const p of [s.program, ...Object.values(s.saved)]) {
    fields(p, ["id", "name", "groups", "cursor"]);
    require(
      p &&
        safeID(p.id) &&
        typeof p.name === "string" &&
        p.name.trim() &&
        Array.isArray(p.groups),
    );
    require(
      unique(p.groups.map((g) => g.id)) &&
        unique(p.groups.map((g) => g.categoryID)),
    );
    require(unique(p.groups.flatMap((g) => g.entries.map((e) => e.id))));
    for (const g of p.groups) {
      fields(g, ["id", "categoryID", "entries", "cursor"]);
      require(
        safeID(g.id) &&
          categories.includes(g.categoryID) &&
          unique(g.entries.map((e) => e.exerciseID)),
      );
      require(
        g.entries.length
          ? g.entries.some((e) => e.id === g.cursor)
          : g.cursor === null,
      );
      for (const e of g.entries) {
        fields(e, ["id", "exerciseID", "target", "supplementaryID"]);
        require(
          safeID(e.id) &&
            visible(s, e.exerciseID) &&
            positive(e.target) &&
            (e.supplementaryID === null ||
              (e.supplementaryID !== e.exerciseID &&
                visible(s, e.supplementaryID))),
        );
      }
    }
    require(
      p.groups.some((g) => g.entries.length)
        ? p.groups.some((g) => g.id === p.cursor && g.entries.length)
        : p.cursor === null,
    );
  }
  for (const values of Object.values(s.samples))
    require(
      Array.isArray(values) && values.length <= 3 && values.every(positive),
    );
  for (const v of Object.values(s.memory))
    require(
      v &&
        (v.target === undefined || positive(v.target)) &&
        (v.supplementaryID == null || visible(s, v.supplementaryID)),
    );
  const timestamp = (t) =>
    typeof t === "string" &&
    Number.isFinite(Date.parse(t)) &&
    new Date(t).toISOString() === t;
  require(s.lastTimestamp === null || timestamp(s.lastTimestamp));
  require(
    s.starts === null ||
      (Array.isArray(s.starts) &&
        s.starts.length >= 1 &&
        s.starts.length <= 2 &&
        s.starts.every(timestamp)),
  );
  const t = s.session;
  if (t) {
    fields(t, [
      "programID",
      "groupID",
      "categoryID",
      "entryID",
      "exerciseID",
      "name",
      "categoryName",
      "target",
      "supplementaryID",
      "supplementaryName",
      "primary",
      "supplementary",
      "recordingSupplementary",
      "latest",
      "startedAt",
      "finishedAt",
      "consumed",
      "acknowledged",
    ]);
    if (t.latest) fields(t.latest, ["role", "reps"]);
    require(
      timestamp(t.startedAt) &&
        (t.finishedAt === null ||
          (timestamp(t.finishedAt) && t.finishedAt >= t.startedAt)),
    );
    require(
      positive(t.target) &&
        [t.primary, t.supplementary].every(
          (n) => Number.isSafeInteger(n) && n >= 0,
        ) &&
        Number.isSafeInteger(total(t)),
    );
    require(
      [
        "programID",
        "groupID",
        "categoryID",
        "entryID",
        "exerciseID",
        "name",
        "categoryName",
      ].every((k) => typeof t[k] === "string" && t[k]),
    );
    require(
      typeof t.consumed === "boolean" &&
        typeof t.acknowledged === "boolean" &&
        typeof t.recordingSupplementary === "boolean",
    );
    require(
      t.supplementaryID === null
        ? !t.supplementaryName && !t.recordingSupplementary && !t.supplementary
        : typeof t.supplementaryName === "string" &&
            t.supplementaryName &&
            t.supplementaryID !== t.exerciseID,
    );
    require(
      t.latest === null ||
        (["primary", "supplementary"].includes(t.latest.role) &&
          positive(t.latest.reps) &&
          t.latest.reps <= t[t.latest.role]),
    );
    require(
      s.starts?.at(-1) === t.startedAt &&
        s.lastTimestamp &&
        s.lastTimestamp >= (t.finishedAt ?? t.startedAt),
    );
  }
  return s;
}
export const STORAGE_KEY = "monobod-pwa-state-v1";
export class Store {
  constructor(storage, catalogue) {
    this.storage = storage;
    this.catalogue = catalogue;
    const raw = storage.getItem(STORAGE_KEY);
    this.raw = raw;
    this.state =
      raw === null ? createState(catalogue) : validate(JSON.parse(raw));
  }
  transaction(action, now = new Date()) {
    require(this.storage.getItem(STORAGE_KEY) ===
      this
        .raw, "Program changed in another window. Reload before trying again.");
    const draft = copy(this.state);
    resolve(draft, now);
    action(draft);
    cacheProgram(draft);
    validate(draft);
    const raw = JSON.stringify(draft);
    this.storage.setItem(STORAGE_KEY, raw);
    this.raw = raw;
    this.state = draft;
  }
  import(text) {
    const state = validate(JSON.parse(text));
    const raw = JSON.stringify(state);
    this.storage.setItem(STORAGE_KEY, raw);
    this.raw = raw;
    this.state = copy(state);
  }
}
