import * as D from "./domain.js";
const root = document.querySelector("#app");
const startingController = navigator.serviceWorker?.controller;
const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let store,
  catalogue,
  route = "today",
  selectedGroup = null,
  selectedExercise = null,
  offlineReady = false,
  updatePhase = "",
  updateMessage = "";
let noticeTimer;
function notice(message) {
  clearTimeout(noticeTimer);
  document.querySelector("#status").textContent = message;
  noticeTimer = setTimeout(
    () => (document.querySelector("#status").textContent = ""),
    6500,
  );
}
const button = (label, action, attrs = "") =>
  `<button data-action="${action}" ${attrs}>${esc(label)}</button>`;
const exerciseName = (id) =>
  store.state.definitions.exercises.find((e) => e.id === id)?.name ?? id;
const groupName = (id) =>
  store.state.definitions.categories.find((c) => c.id === id)?.name ?? id;
const opts = (list, value) =>
  list
    .map(
      (o) =>
        `<option value="${esc(o.id)}" ${o.id === value ? "selected" : ""}>${esc(o.name)}</option>`,
    )
    .join("");
const library = () =>
  store.state.definitions.exercises.filter(
    (e) => !store.state.deleted.includes(e.id),
  );
const nav = (title) =>
  `<nav>${button("‹ Back", "back")}<strong>${esc(title)}</strong></nav>`;
const pageHeading = (title) =>
  `<nav class="page-heading"><h1>${esc(title)}</h1>${button("‹ Back", "back")}</nav>`;
function act(fn) {
  try {
    store.transaction(fn);
    render();
    return true;
  } catch (e) {
    notice(e.message);
    return false;
  }
}
function navigate(next) {
  route = next;
  render();
  window.scrollTo(0, 0);
}
function render() {
  const s = store.state;
  document.documentElement.classList.toggle("dark", !s.light);
  if (!s.setup && route === "today") {
    root.innerHTML = `<section class="welcome"><img src="./contours.png" alt=""><h1>MonoBod.</h1><p class="muted">One movement. One day.</p><div class="card"><p>Your exercise for the day, already decided.</p><p class="muted">Follow your rotation. Record each effort. Listen to your body.</p>${button("Continue", "setup", 'class="primary"')}</div></section>`;
    return;
  }
  if (route === "today") today();
  else if (route === "program") program();
  else if (route === "library") movementLibrary();
  else if (route === "editor") editor();
  else if (route === "choose") choose();
  else settings();
}
function today() {
  const s = store.state,
    t = s.session,
    m = D.current(s.program),
    next = D.projection(s);
  let content = "";
  if (t || m) {
    const name = t?.name ?? exerciseName(m.exerciseID),
      target = t?.target ?? m.target;
    content = `<section class="card workout"><div class="brand"><div class="brand-title">MonoBod.</div><img src="./contours.png" alt=""><div class="category">${esc(t?.categoryName ?? groupName(m.categoryID))}</div></div><div class="workout-body"><h1 class="exercise">${esc(name)}</h1><p class="muted">${target} reps</p>`;
    if (!t)
      content += button("Start", "start", 'class="primary" style="width:100%"');
    else {
      if (t.supplementaryID)
        content += `<p>${esc(t.name)}: ${t.primary} reps<br>${esc(t.supplementaryName)}: ${t.supplementary} reps</p>${!t.finishedAt ? `<p>Recording: ${esc(t.recordingSupplementary ? t.supplementaryName : t.name)}</p>${button(t.recordingSupplementary ? "Return to " + t.name : "Use " + t.supplementaryName, "supplementary")}` : ""}`;
      content += `<p>${t.finishedAt ? (D.total(t) >= target ? "Done for today" : "Finished for today") : "Started today"}</p><p class="progress">${D.total(t)} / ${target}</p>`;
      if (!t.finishedAt) {
        if (t.latest)
          content += `<p class="muted">${t.latest.reps} reps recorded ${button("Edit", "correct", 'class="link" aria-label="Edit last repetition entry"')}</p>`;
        if (D.total(t) >= target && !t.acknowledged)
          content += `<p>Target reached<br>Are you finished?</p>${button("Keep going", "keep")}`;
        content += `<div class="row">${button("Finish session", "finish")}${button(t.latest ? "Record another effort" : "Record effort", "effort", 'class="primary"')}</div>`;
      } else if (D.canStartEarly(s))
        content += button("Start next workout today", "early");
    }
    content += `</div></section>`;
  } else
    content = `<div class="card"><h1>No movement selected</h1><p>Configure your program to continue.</p></div>`;
  if (next)
    content += `<section class="card next"><p class="muted">${t ? "Tomorrow" : "Next in rotation"}</p><strong>${esc(groupName(next.categoryID))} · ${esc(exerciseName(next.exerciseID))} · ${next.target} reps</strong></section>`;
  root.innerHTML =
    content +
    `<div class="row navcards">${button("☷ Program", "program")}${button("⚙ Settings", "settings")}</div>`;
}
function program() {
  const p = store.state.program;
  root.innerHTML =
    pageHeading("Program") +
    `<h2 class="program-name">${esc(p.name)}</h2><p class="muted">Categories rotate in order. Each category keeps its own exercise position.</p>` +
    p.groups
      .map(
        (g, gi) =>
          `<section class="card"><h2 class="group-head">${esc(groupName(g.categoryID))} ${g.id === p.cursor ? '<span class="badge">Next category</span>' : ""}</h2><div class="tools">${button("↑", "group-up", `data-g="${esc(g.id)}" aria-label="Move category up" ${gi === 0 ? "disabled" : ""}`)}${button("↓", "group-down", `data-g="${esc(g.id)}" aria-label="Move category down" ${gi === p.groups.length - 1 ? "disabled" : ""}`)}${button("Set next", "next-group", `data-g="${esc(g.id)}" ${!g.entries.length ? "disabled" : ""}`)}${button("Remove group", "remove-group", `data-g="${esc(g.id)}"`)}</div>` +
          g.entries
            .map(
              (e, ei) =>
                `<div class="entry"><p class="name">${esc(exerciseName(e.exerciseID))} ${g.cursor === e.id ? '<span class="badge">Next exercise</span>' : ""}</p><p class="muted">${e.target} reps${e.supplementaryID ? " · Paired with " + esc(exerciseName(e.supplementaryID)) : ""}</p><div class="tools">${button("Edit", "edit", `data-g="${esc(g.id)}" data-e="${esc(e.exerciseID)}"`)}${button("↑", "entry-up", `data-g="${esc(g.id)}" data-entry="${esc(e.id)}" aria-label="Move exercise up" ${ei === 0 ? "disabled" : ""}`)}${button("↓", "entry-down", `data-g="${esc(g.id)}" data-entry="${esc(e.id)}" aria-label="Move exercise down" ${ei === g.entries.length - 1 ? "disabled" : ""}`)}${button("Set next", "next-entry", `data-g="${esc(g.id)}" data-entry="${esc(e.id)}"`)}${button("Remove", "remove-entry", `data-g="${esc(g.id)}" data-entry="${esc(e.id)}"`)}</div></div>`,
            )
            .join("") +
          `</section>`,
      )
      .join("") +
    `<div class="row navcards">${button("Choose program", "choose")}${button("Movements", "library")}</div>${!store.state.setup ? button("Use this program", "complete-setup", 'class="primary" style="width:100%;margin-top:16px"') : ""}`;
}
function movementLibrary() {
  root.innerHTML =
    pageHeading("Movements") +
    `<div class="row">${button("Add muscle group", "add-group")}${button("Create exercise", "create-exercise")}</div><label style="margin-top:16px">Search<input id="search" type="search" placeholder="Exercise name"></label><section class="card" id="library-list"></section>`;
  drawLibrary("");
  document.querySelector("#search").oninput = (e) =>
    drawLibrary(e.target.value);
}
function drawLibrary(search) {
  document.querySelector("#library-list").innerHTML = library()
    .filter((e) => e.name.toLowerCase().includes(search.toLowerCase()))
    .map(
      (e) =>
        `<div class="entry"><p>${esc(e.name)}</p><small>${esc(groupName(e.categoryID))}</small><div class="tools">${button("Edit / Add", "edit", `data-e="${esc(e.id)}"`)}${button("Delete", "delete", `data-e="${esc(e.id)}" class="danger"`)}</div></div>`,
    )
    .join("");
}
function editor() {
  const s = store.state,
    e = s.definitions.exercises.find((e) => e.id === selectedExercise),
    g = s.program.groups.find((g) => g.id === selectedGroup),
    entry = g?.entries.find((v) => v.exerciseID === e.id),
    programs = [
      s.program,
      ...Object.values(s.saved).filter((p) => p.id !== s.program.id),
    ];
  root.innerHTML =
    nav("Exercise") +
    `<h1>${esc(e.name)}</h1><form id="edit-form" class="card"><label>Name<input name="name" required maxlength="160" value="${esc(e.name)}"></label>${
      entry
        ? `<label>Repetition target<input name="target" inputmode="numeric" type="number" min="1" step="1" required value="${entry.target}"></label><label>Supplementary exercise<select name="supplementary"><option value="">None</option>${opts(
            library().filter((v) => v.id !== e.id),
            entry.supplementaryID,
          )}</select></label>`
        : ""
    }<button class="primary">Save changes</button></form><section class="card"><label>Add to muscle group<select id="destination">${opts(s.definitions.categories, g?.categoryID ?? e.categoryID)}</select></label>${button("Add to muscle group", "add-selection")}${entry ? button("Move to muscle group", "move-selection") : ""}<hr><label>Add to program<select id="destination-program">${opts(programs, s.program.id)}</select></label>${button("Add to program", "add-to-program")}</section>`;
  document.querySelector("#edit-form").onsubmit = (event) => {
    event.preventDefault();
    const f = new FormData(event.target);
    act((draft) => {
      D.renameExercise(draft, e.id, f.get("name"));
      if (entry) {
        D.setTarget(draft, g.id, entry.id, Number(f.get("target")));
        const v = draft.program.groups
          .find((v) => v.id === g.id)
          .entries.find((v) => v.id === entry.id);
        v.supplementaryID = f.get("supplementary") || null;
      }
    });
  };
}
function choose() {
  root.innerHTML =
    nav("Choose program") +
    "<h1>Choose program</h1>" +
    button("Create program", "create-program", 'class="primary"') +
    `<section class="card" style="margin-top:16px"><h2>Ready-made</h2><div class="stack">${catalogue.programTemplates.map((p) => button(p.name, "load", `data-id="${esc(p.id)}"`)).join("")}</div></section><section class="card"><h2>Your programs</h2><div class="stack">${
      Object.values(store.state.saved)
        .map((p) => button(p.name, "load", `data-id="${esc(p.id)}"`))
        .join("") ||
      '<p class="muted">Create a program to save your own rotation.</p>'
    }</div></section>`;
}
function settings() {
  root.innerHTML =
    pageHeading("Settings") +
    `<section class="card stack"><label class="toggle-row">Light mode<input id="light" type="checkbox" ${store.state.light ? "checked" : ""}></label>${button(updatePhase || "Check for updates", "update", `class="link" ${updatePhase ? "disabled" : ""}`)}${updateMessage ? `<small role="status">${esc(updateMessage)}</small>` : ""}<small role="status">${offlineReady ? "Ready for offline use." : "Preparing offline use. Stay online for a moment."}</small></section>`;
  document.querySelector("#light").onchange = (e) =>
    act((s) => {
      s.light = e.target.checked;
    });
}
function installedWorker(worker) {
  return new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timer);
      worker.removeEventListener("statechange", changed);
      error ? reject(error) : resolve();
    };
    const changed = () => {
      if (["installed", "activated"].includes(worker.state)) finish();
      else if (worker.state === "redundant")
        finish(Error("Update download failed. Try again."));
    };
    const timer = setTimeout(
      () => finish(Error("Update download is taking too long. Try again.")),
      45000,
    );
    worker.addEventListener("statechange", changed);
    changed();
  });
}
function activateUpdate(worker) {
  return new Promise((resolve, reject) => {
    const previous = navigator.serviceWorker.controller;
    const finish = (error) => {
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener("controllerchange", changed);
      worker.removeEventListener("statechange", changed);
      error ? reject(error) : resolve();
    };
    const changed = () => {
      if (
        navigator.serviceWorker.controller &&
        navigator.serviceWorker.controller !== previous &&
        worker.state === "activated"
      )
        finish();
    };
    const timer = setTimeout(
      () => finish(Error("The update is not ready yet. Try again.")),
      20000,
    );
    navigator.serviceWorker.addEventListener("controllerchange", changed);
    worker.addEventListener("statechange", changed);
    try {
      worker.postMessage({ type: "ACTIVATE_UPDATE" });
      changed();
    } catch (error) {
      finish(error);
    }
  });
}
function sheet(title, fields, submit) {
  document.querySelector("dialog")?.remove();
  const dialog = document.createElement("dialog");
  dialog.innerHTML = `<form><h2 class="sheet-title">${esc(title)}</h2>${fields}<p id="sheet-error" role="alert"></p><div class="row"><button type="button" data-cancel>Cancel</button><button class="primary">Save</button></div></form>`;
  document.body.append(dialog);
  dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    try {
      submit(new FormData(e.target));
      dialog.close();
      render();
    } catch (err) {
      dialog.querySelector("#sheet-error").textContent = err.message;
    }
  };
  dialog.showModal();
  dialog.querySelector("input,select")?.focus();
}
root.addEventListener("click", async (event) => {
  const b = event.target.closest("[data-action]");
  if (!b) return;
  const a = b.dataset.action,
    g = b.dataset.g,
    eid = b.dataset.e,
    entry = b.dataset.entry;
  if (["program", "settings", "library", "choose"].includes(a))
    return navigate(a);
  if (a === "back")
    return navigate(
      ["library", "choose", "editor"].includes(route) ? "program" : "today",
    );
  if (a === "setup") return navigate("program");
  if (a === "complete-setup") {
    act((s) => {
      s.setup = true;
    });
    return navigate("today");
  }
  if (a === "start" || a === "early")
    return act((s) => D.start(s, new Date(), a === "early"));
  if (a === "finish") {
    const t = store.state.session;
    if (
      D.total(t) < t.target &&
      !confirm(
        `Finish for today? ${D.total(t)} of ${t.target} reps recorded. This session will be incomplete.`,
      )
    )
      return;
    return act((s) => D.finish(s, new Date(), true));
  }
  if (a === "keep")
    return act((s) => {
      s.session.acknowledged = true;
    });
  if (a === "supplementary")
    return act((s) => {
      s.session.recordingSupplementary = !s.session.recordingSupplementary;
    });
  if (a === "effort" || a === "correct")
    return sheet(
      a === "correct" ? "Edit last repetition entry" : "Record effort",
      `<label>Repetitions<input name="reps" type="number" inputmode="numeric" min="1" step="1" required ${a === "correct" ? `value="${store.state.session.latest.reps}"` : ""}></label>`,
      (f) =>
        store.transaction((s) =>
          D.effort(s, Number(f.get("reps")), new Date(), a === "correct"),
        ),
    );
  if (a === "next-group" || a === "next-entry")
    return act((s) => D.setNext(s, g, entry));
  if (a === "remove-group" || a === "remove-entry")
    return act((s) =>
      D.editGraph(s, (p) => {
        if (a === "remove-group") p.groups = p.groups.filter((v) => v.id !== g);
        else {
          const group = p.groups.find((v) => v.id === g);
          group.entries = group.entries.filter((e) => e.id !== entry);
        }
      }),
    );
  if (a.endsWith("-up") || a.endsWith("-down"))
    return act((s) =>
      D.editGraph(s, (p) => {
        const list = a.startsWith("group")
          ? p.groups
          : p.groups.find((v) => v.id === g).entries;
        const i = list.findIndex((v) => v.id === (entry ?? g));
        const j = i + (a.endsWith("-up") ? -1 : 1);
        if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
      }),
    );
  if (a === "edit") {
    selectedGroup = g ?? null;
    selectedExercise = eid;
    return navigate("editor");
  }
  if (a === "add-group")
    return sheet(
      "Add muscle group",
      `<label>Muscle group<select name="category">${opts(store.state.definitions.categories)}</select></label><p class="muted">Or create a new muscle group:</p><label>Name<input name="name" maxlength="160"></label>`,
      (f) =>
        store.transaction((s) => {
          const categoryID = f.get("name").trim()
            ? D.createDefinition(s, "categories", f.get("name"))
            : f.get("category");
          D.addGroup(s, categoryID);
        }),
    );
  if (a === "create-exercise")
    return sheet(
      "Create exercise",
      `<label>Name<input name="name" required maxlength="160"></label><label>Muscle group<select name="category">${opts(store.state.definitions.categories)}</select></label>`,
      (f) =>
        store.transaction((s) => {
          D.createDefinition(s, "exercises", f.get("name"), f.get("category"));
        }),
    );
  if (a === "create-program")
    return sheet(
      "Create program",
      '<label>Name<input name="name" required maxlength="160"></label>',
      (f) => {
        store.transaction((s) => D.createProgram(s, catalogue, f.get("name")));
        route = "program";
      },
    );
  if (a === "load") {
    act((s) => D.chooseProgram(s, catalogue, b.dataset.id));
    return navigate("program");
  }
  if (a === "delete") {
    if (
      confirm(
        "Delete this exercise from the library and all programs? The current workout stays unchanged.",
      )
    )
      act((s) => D.deleteExercise(s, eid));
    return;
  }
  if (
    a === "add-selection" ||
    a === "move-selection" ||
    a === "add-to-program"
  ) {
    const categoryID = document.querySelector("#destination").value;
    const destinationName =
      a === "add-to-program"
        ? document.querySelector("#destination-program").selectedOptions[0]
            .textContent
        : groupName(categoryID);
    const added = act((s) => {
      if (a === "add-to-program") {
        const pid = document.querySelector("#destination-program").value;
        if (pid === s.program.id)
          D.addExercise(s, selectedExercise, categoryID);
        else {
          const active = s.program;
          s.program = s.saved[pid];
          D.addExercise(s, selectedExercise, categoryID);
          s.program = active;
        }
      } else if (a === "add-selection")
        D.addExercise(s, selectedExercise, categoryID);
      else
        D.editGraph(s, (p) => {
          const source = p.groups.find((g) => g.id === selectedGroup),
            e = source.entries.find((e) => e.exerciseID === selectedExercise);
          D.addGroup(s, categoryID);
          const dest = p.groups.find((g) => g.categoryID === categoryID);
          if (dest.entries.some((v) => v.exerciseID === selectedExercise))
            throw Error("Already selected in this group");
          source.entries = source.entries.filter((v) => v.id !== e.id);
          dest.entries.push(e);
          selectedGroup = dest.id;
        });
    });
    if (added) notice("Added to " + destinationName);
    return;
  }
  if (a === "update") {
    if (updatePhase) return;
    const showPhase = (phase) => {
      updatePhase = phase;
      if (route === "settings") render();
    };
    updateMessage = "";
    showPhase("Checking for updates…");
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active)
        throw Error("Offline support is still preparing. Try again shortly.");
      let candidate = registration.installing;
      const found = () => {
        candidate = registration.installing;
        if (candidate) showPhase("Downloading update…");
      };
      registration.addEventListener("updatefound", found);
      try {
        // A fully cached waiting release can also be applied while offline.
        if (!registration.waiting) {
          if (navigator.onLine === false)
            throw Error("You’re offline. Reconnect to check for a new update.");
          await registration.update();
        }
        // Registration properties/events arrive on the next task after update().
        // Keep listening while they are published, then await the complete shell.
        await new Promise((resolve) => setTimeout(resolve, 0));
        candidate = registration.installing || candidate;
        if (candidate) {
          showPhase("Downloading update…");
          await installedWorker(candidate);
        }
      } finally {
        registration.removeEventListener("updatefound", found);
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (route !== "settings" || document.querySelector("dialog[open]")) {
        updateMessage =
          "Return to Settings and tap Check for updates to apply the downloaded update.";
        notice(updateMessage);
        return;
      }
      if (!registration.waiting) {
        // Another window may already have activated the downloaded release.
        if (navigator.serviceWorker.controller !== startingController) {
          location.reload();
          return;
        }
        updateMessage = "You’re up to date.";
      } else {
        // Settings has no unsaved effort/name sheet. All program/workout changes
        // are already committed; apply changes only this requesting document.
        showPhase("Applying update…");
        await activateUpdate(registration.waiting);
        if (route !== "settings" || document.querySelector("dialog[open]")) {
          updateMessage =
            "Update applied. Return to Settings and tap Check for updates to reload this window.";
          notice(updateMessage);
          return;
        }
        location.reload();
        return;
      }
    } catch (error) {
      updateMessage =
        "Update could not be applied. Your saved data is unchanged. Try again when online.";
      notice(error.message || updateMessage);
    } finally {
      showPhase("");
    }
  }
});
try {
  const response = await fetch("./catalogue.json");
  if (!response.ok) throw Error("Catalogue unavailable");
  catalogue = await response.json();
  store = new D.Store(localStorage, catalogue);
  if (localStorage.getItem(D.STORAGE_KEY) === null)
    store.state.light = !matchMedia("(prefers-color-scheme: dark)").matches;
  store.transaction(() => {});
  render();
  addEventListener("storage", (e) => {
    if (e.key === D.STORAGE_KEY) {
      try {
        store = new D.Store(localStorage, catalogue);
        render();
      } catch (err) {
        notice(err.message);
      }
    }
  });
  const refresh = () => {
    if (
      document.visibilityState === "visible" &&
      !document.querySelector("dialog[open]")
    ) {
      const before = JSON.stringify(store.state);
      const draft = structuredClone(store.state);
      D.resolve(draft);
      if (JSON.stringify(draft) !== before) act(() => {});
    }
  };
  document.addEventListener("visibilitychange", refresh);
  setInterval(refresh, 15000);
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then(async (reg) => {
        await navigator.serviceWorker.ready;
        offlineReady = true;
        if (route === "settings") render();
        reg.addEventListener("updatefound", () => {
          reg.installing?.addEventListener("statechange", () => {
            if (reg.waiting)
              notice(
                "Update ready. Open Settings and tap Check for updates to apply.",
              );
          });
        });
      })
      .catch(() =>
        notice("Offline caching failed. Keep a backup and retry online."),
      );
  }
} catch (error) {
  root.innerHTML = `<section class="card"><h1>Unable to open MonoBod</h1><p>${esc(error.message)}</p><p>Your stored data has not been replaced.</p><button id="rescue">Download saved data</button><p>Reload to retry, or restore a valid PWA export:</p><input id="restore" type="file" accept=".json,application/json" aria-label="Restore PWA backup"></section>`;
  document.querySelector("#rescue").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([localStorage.getItem(D.STORAGE_KEY) ?? ""], {
        type: "application/json",
      }),
    );
    a.download = "monobod-recovery.json";
    a.click();
  };
  document.querySelector("#restore").onchange = async (e) => {
    try {
      const text = await e.target.files[0].text();
      D.validate(JSON.parse(text));
      localStorage.setItem(D.STORAGE_KEY, text);
      location.reload();
    } catch (err) {
      notice(err.message);
    }
  };
}
