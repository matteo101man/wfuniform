const info = document.querySelector("#itemInfo");
const [title, size, detail] = info.children;
const [line, ring, dot] = document.querySelector("#itemLeader").children;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
let previous;
export function projectCallout(item, projected, width, height) {
  const changed = item !== previous;
  if (changed) {
    title.textContent = item.title;
    size.textContent = item.designation || item.dimensions;
    detail.textContent = [item.designation && item.dimensions, item.placement, item.devices, item.orientation?.text].filter(Boolean).join("\n");
    info.title = item.orientation ? "DA Pam 670-1 (26 January 2021), para. " + item.orientation.paragraph : "";
    previous = item;
  }
  const x = (projected[0] + 1) * width / 2;
  const y = (1 - projected[1]) * height / 2;
  const right = x < width / 2;
  const w = info.offsetWidth;
  const left = clamp(right ? x + 37 : x - 37 - w, 8, width - w - 8);
  const top = clamp(y - 32 - title.offsetHeight, 8, height - info.offsetHeight - 56);
  info.style.left = left + "px";
  info.style.top = top + "px";
  info.style.textAlign = right ? "right" : "left";
  const baseline = top + title.offsetHeight + 1;
  const elbow = right ? left : left + w;
  line.setAttribute("d", "M" + x + " " + y + " L" + elbow + " " + baseline + " H" + (right ? left + w : left));
  for (const marker of [ring, dot]) {
    marker.setAttribute("cx", x);
    marker.setAttribute("cy", y);
  }
  if (changed) {
    const targets = [line, ring, info];
    for (const target of targets) target.getAnimations().forEach(animation => animation.cancel());
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    info.style.transformOrigin = right ? "left bottom" : "right bottom";
    ring.animate([{transform:"scale(.55)", opacity:0}, {transform:"scale(1.3)", offset:.6}, {transform:"scale(1)", opacity:1}], {duration:260, easing:"ease-out"});
    line.animate([{strokeDasharray:"1 1", strokeDashoffset:"1"}, {strokeDasharray:"1 1", strokeDashoffset:"0"}], {duration:310, easing:"ease-out"});
    info.animate([{opacity:0, transform:"translateY(4px) scale(.91)"}, {opacity:1, transform:"translateY(-1px) scale(1.025)", offset:.75}, {opacity:1, transform:"none"}], {duration:240, delay:115, fill:"backwards", easing:"ease-out"});
  }

}
