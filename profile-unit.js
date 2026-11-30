export function unitTokens(text) {
  const aliases = {
    bn: "battalion",
    bde: "brigade",
    inf: "infantry",
    div: "division",
    regt: "regiment",
    arty: "artillery",
    cav: "cavalry",
    ada: "air defense artillery",
    cmd: "command",
  };
  return text
    .toLowerCase()
    .replace(/(\d+)(st|nd|rd|th|d)\b/g, "$1")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .map((k) => aliases[k] || k)
    .join(" ");
}

// A category is an identified organization. A shared number or branch is insufficient.
export function assignedInsignia(records, categoryId) {
  if (!categoryId) return {};
  const matches = records.filter(r => r.categoryId === categoryId && ["official-catalog","design-identified"].includes(r.status));
  const assigned = {};
  for (const slot of ["SSI", "DUI"]) {
    const candidates = matches.filter(r => r.kind === slot);
    if (candidates.length === 1) assigned[slot] = candidates[0];
  }
  return assigned;
}

export function searchUnits(units, query) {
  const words = unitTokens(query.replace(/^(\d+)\s*id$/i, "$1 infantry division")).trim().split(/\s+/);
  if (!words[0]) return [];
  return units.filter(unit => words.every(word => unit.tokens.some(token =>
    /^\d+$/.test(word) ? token === word : token.startsWith(word)
  ))).sort((a,b) => a.tokens.length - b.tokens.length || a.name.localeCompare(b.name)).slice(0, 10);
}

export function setupUnitSearch() {
  const input = document.getElementById("profileUnitSearch");
  const results = document.getElementById("profileUnitResults");
  const status = document.getElementById("profileUnitStatus");
  const clear = document.getElementById("clearProfileUnit");
  let selected = null, directory, revision = 0;
  function reset(unit) {
    revision++;
    selected = unit || null;
    input.value = selected?.name || "";
    input.setCustomValidity("");
    results.replaceChildren();
    status.textContent = "";
    clear.hidden = !selected;
  }
  clear.onclick = () => { reset(null); input.focus(); };
  input.oninput = async () => {
    const current = ++revision;
    const query = input.value.trim();
    selected = null;
    clear.hidden = !input.value;
    results.replaceChildren();
    status.textContent = "";
    input.setCustomValidity(query ? "Choose a matching unit or clear the search." : "");
    if (!query) return;
    try {
      directory ??= fetch("./heraldry/units.json").then(async response => {
        if (!response.ok) throw Error("Unit directory unavailable");
        const {units} = await response.json();
        return units.map(({name, categoryId,symbol}) => ({name, categoryId,symbol, tokens: unitTokens(name).trim().split(/\s+/)}));
      }).catch(error => { directory = null; throw error; });
      const units = await directory;
      if (revision !== current) return;
      const matches = searchUnits(units, query);
      for (const {name, categoryId,symbol} of matches) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = name;
        if(symbol){
          const icon=new Image();icon.src=symbol;icon.alt="";icon.width=32;icon.height=32;
          icon.onerror=()=>icon.remove();button.prepend(icon);
        }
        button.onclick = () => { reset({name, categoryId}); input.focus(); };
        results.append(button);
      }
      status.textContent = matches.length ? "" : "No matching units";
    } catch {
      if (revision === current) status.textContent = "Unit directory unavailable";
    }
  };
  return {reset, value: () => selected};
}
