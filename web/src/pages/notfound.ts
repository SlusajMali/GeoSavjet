// 404: GEO is lost too. It rests at the top right and, on a desktop pointer, follows the mouse around with a lagging spring;
// running into it makes it dizzy for a moment (geo-buddy.ts). Phones and reduced motion get a GEO that stays put.
import { createGeoBuddy, runBuddy } from "../site/geo-buddy";

const small = () => innerWidth <= 700;
const buddy = createGeoBuddy({
  mode: "follow",
  sec: "sec-agri",
  size: small() ? 76 : 120,
  // where the old lost GEO sat: right of the text, about a fifth down the screen
  home: () => [{ x: innerWidth - (small() ? 58 : Math.min(260, Math.max(84, innerWidth * 0.12 + 60))), y: innerHeight * (small() ? 0.14 : 0.24) }],
});
document.body.append(buddy.el);
runBuddy(buddy);
