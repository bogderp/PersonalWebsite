// Build-time entry for Astro pages and schemas: ids, palette ground and SVG-fallback geometry.
// Keep it free of Engine/GL code so importing it never drags the runtime into a page.
export { GROUND, GROUND_HEX } from "./ground";
export { FORMATION_IDS, FORMATIONS, type FormationId } from "./ids";
export { CITY, CITY_VIEW } from "./formations/city";
export { FLEET, FLEET_VIEW } from "./formations/fleet";
export { FORK } from "./formations/fork";
export { svgPath, type Group } from "./formations/plot";
export { SHIP, SHIP_VIEW } from "./formations/ship";
export { SKY, SKY_VIEW } from "./formations/sky";
