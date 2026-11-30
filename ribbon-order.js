import { rackEntries } from "./award-registry.js";
export const byPrecedence = (a, b) => rackEntries.get(a).order - rackEntries.get(b).order;
