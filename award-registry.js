import rows from "./rack-index.json" with { type: "json" };

// Original profile IDs stay stable. Archive IDs occupy their own range.
export const ribbonId = row => row.legacy ?? (1000 + row.uid);
export const registry = Object.fromEntries(rows.map(row => [row.uid,row]));
export const rackEntries = new Map(rows.map(row => [ribbonId(row),row]));
export const skillsByUid = {50:{id:"armyaviator"},70:{id:"flightsurgeon"},77:{id:"parachuteriggers"}};

