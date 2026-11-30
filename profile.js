import { setupUnitSearch } from "./profile-unit.js";
import {
  populateGradeOptions,
  enlistedGrade,
  branchChoices,
} from "./service-devices.js";
const cmf = {
  11: "Infantry",
  12: "Engineer",
  13: "Field Artillery",
  14: "Air Defense Artillery",
  15: "Aviation",
  17: "Cyber",
  18: "Special Forces",
  19: "Armor",
  25: "Signal",
  27: "Judge Advocate",
  31: "Military Police",
  35: "Military Intelligence",
  36: "Finance",
  37: "Psychological Operations",
  38: "Civil Affairs",
  42: "Adjutant General",
  46: "Public Affairs",
  56: "Chaplains Assistant",
  68: "Medical",
  74: "Chemical",
  88: "Transportation",
  89: "Ordnance",
  91: "Ordnance",
  92: "Quartermaster",
  94: "Ordnance",
};
export function mosBranch(code) {
  const m = /^(\d\d)[A-Z](?:[0-9A-Z]{0,6})$/.exec(code.trim().toUpperCase());
  if (!m) return "";
  if (/^51C/i.test(code.trim())) return "Acquisition Corps";
  if (/^19D/i.test(code.trim())) return "Cavalry";
  if (/^42[RS]/i.test(code.trim())) return "Musician";
  return cmf[m[1]] || "";
}
// The survey models uninterrupted service through the current calendar year.
export function serviceDefaults(joined, grade, now = new Date().getFullYear()) {
  const start = Number(joined);
  if (!Number.isInteger(start) || start < 1900 || start > now) return null;
  const years = now - start;
  const ndsm = [
    [1950, 1954],
    [1961, 1974],
    [1990, 1995],
    [2001, 2022],
  ].some(([first, last]) => start <= last && now >= first);
  return {
    years,
    stripes: grade && enlistedGrade(grade) ? Math.floor(years / 3) : 0,
    awards: ndsm ? [3, 4] : [4],
  };
}
export function refreshServiceProfile(state) {
  const h = state.history,
    now = new Date().getFullYear();
  if (!h || h.calculatedYear === now) return;
  const defaults = serviceDefaults(h.joined, state.serviceDevices?.grade, now);
  if (!defaults) return;
  if (!h.calculatedYear) {
    state.awards = [...new Set([...state.awards, ...defaults.awards])];
  }
  if (enlistedGrade(state.serviceDevices?.grade) && (
    h.calculatedYear == null ||
    state.qualifications.service === h.suggestedStripes
  ))
    state.qualifications.service = defaults.stripes;
  state.history = {
    ...h,
    mos: h.mos || "",
    joined: h.joined,
    suggested: defaults.awards,
    suggestedStripes: enlistedGrade(state.serviceDevices?.grade) ? defaults.stripes : h.suggestedStripes,
    calculatedYear: now,
  };
}
export function setupProfile(state, save, fresh) {
  const el = (id) => document.getElementById(id),
    survey = el("setupSurvey"),
    grade = el("profileGrade"),
    branch = el("profileBranch"),
    year = el("profileYear");
  const history = () => state.history || {};
  const now = new Date().getFullYear();
  const unitSearch = setupUnitSearch();
  year.max = now;
  populateGradeOptions(grade, true);
  el("profileVariant").replaceChildren(...[["AGSU Class A","A"],["AGSU Class B","B"],["Army PT","pt"],["OCP","ocp"]].map(([label,value])=>new Option(label,value)));
  function branches(value) {
    branch.replaceChildren(
      new Option("Select branch", ""),
      ...(grade.value ? branchChoices(grade.value) : []).map(
        (v) => new Option(v, v)
      )
    );
    branch.value = [...branch.options].some((o) => o.value === value)
      ? value
      : "";
    el("mosRow").hidden = !grade.value || !enlistedGrade(grade.value);
  }
  function results() {
    const defaults = serviceDefaults(year.value, grade.value, now);
    const out = el("profileResult");
    out.hidden = !defaults;
    if (defaults) {
      const { years, stripes, awards } = defaults;
      const rows = [
        ["Estimated service", years ? years + (years === 1 ? " year" : " years") : "Less than a year"],
        ...(stripes ? [["Service stripes", String(stripes)]] : []),
        ["Ribbons", [...(awards.includes(3) ? ["National Defense Service Medal"] : []), "Army Service Ribbon"].join(", ")],
      ];
      out.replaceChildren(...rows.map(([label, value]) => {
        const row = document.createElement("div"), term = document.createElement("span"), detail = document.createElement("strong");
        term.textContent = label;
        detail.textContent = value;
        row.append(term, detail);
        return row;
      }));
    }
    return defaults;
  }
  function open() {
    const h = history();
    unitSearch.reset(state.profileUnit);
    el("profileName").value = fresh ? "" : state.surname;
    grade.value = fresh ? "" : state.serviceDevices?.grade || "";
    el("profileGender").value=state.variant[0];
    el("profileVariant").value = state.family === "agsu" ? state.variant[1] : state.family;
    el("profileMos").value = h.mos || "";
    branches(fresh ? "" : state.serviceDevices?.branch);
    year.value = h.joined || "";
    el("profileOverseas").value = h.overseasYears ?? "";
    el("skipProfile").textContent = state.setupDone ? "Cancel" : "Skip for now";
    results();
    survey.hidden = false;
    document.querySelector("main").inert = true;
    document.querySelector("header").inert = true;
    el("surveyTitle").tabIndex = -1;
    el("surveyTitle").focus();
  }
  function close() {
    survey.hidden = true;
    document.querySelector("main").inert = false;
    document.querySelector("header").inert = false;
    el("editProfile").focus({ preventScroll: true });
  }
  grade.onchange = () => {
    branches(
      enlistedGrade(grade.value) ? mosBranch(el("profileMos").value) : ""
    );
    results();
  };
  el("profileMos").oninput = (e) => {
    branch.value = mosBranch(e.target.value);
  };
  year.oninput = results;
  el("skipProfile").onclick = () => {
    state.setupDone = true;
    save();
    close();
  };
  el("editProfile").onclick = open;
  el("profileForm").onsubmit = (e) => {
    e.preventDefault();
    const name = el("profileName").value.trim();
    if (!name) {
      el("profileName").focus();
      return;
    }
    const { awards, stripes } = results(),
      h = history();
    state.awards = [
      ...new Set([
        ...(fresh
          ? []
          : state.awards.filter((id) => !(h.suggested || []).includes(id))),
        ...awards,
      ]),
    ];
    const uniform = el("profileVariant").value;
    state.family=["A","B"].includes(uniform)?"agsu":uniform;
    state.variant=el("profileGender").value+(state.family==="agsu"?uniform:state.variant[1]);
    state.serviceDevices = { grade: grade.value, branch: branch.value };
    state.surname = name.toUpperCase();
    if (enlistedGrade(grade.value) && (fresh || state.qualifications.service === (h.suggestedStripes ?? 0)))
      state.qualifications.service = stripes;
    state.history = {
      mos: enlistedGrade(grade.value)
        ? el("profileMos").value.trim().toUpperCase()
        : "",
      joined: year.value,
      overseasYears: el("profileOverseas").value === "" ? null : el("profileOverseas").valueAsNumber,
      calculatedYear: now,
      suggestedStripes: enlistedGrade(grade.value) ? stripes : h.suggestedStripes,
      suggested: awards,
    };
    const unit = unitSearch.value();
    if (unit?.categoryId !== state.profileUnit?.categoryId) {
      state.profileUnit = unit;
      state.unitSlots = ["SSI", "DUI"];
    }
    state.demoProfile = false;
    state.setupDone = true;
    save();
    location.reload();
  };
  if (!state.setupDone) open();
}
