import { mountDropdownPicker } from "./dropdown-picker.js";
import { enlistedGrade } from "./service-devices.js";

const glyphs = {
  orbit: "M3 13c-1-3 3-6 8-8s10-2 10 1-3 6-8 8-10 2-10-1ZM8 4c-2 2 0 7 3 11s7 6 8 4-1-7-4-11",
  pan: "M7 13V7a1.5 1.5 0 0 1 3 0v5-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v6c0 4-2 7-6 7h-1c-2 0-4-1-5-3l-4-5a1.5 1.5 0 0 1 2-2l2 2Z",
  rackView: "M3 7h18v10H3ZM9 7v10m6-10v10",
  frame: "M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4",
  inspect: "M14.5 8.5a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM13 13l7 7",
};
function icon(button, path) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" fill="none" stroke="black" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="' + path + '"/></svg>';
  button.style.setProperty("--symbol", 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")');
  button.classList.add("has-symbol");
}
function selectedArt(id, file) {
  const field = document.getElementById(id);
  if ((field.dataset.art || "") === (file || "")) return;
  field.dataset.art = file || "";
  field.classList.remove("has-art");
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    if (field.dataset.art !== file) return;
    const scale = Math.min(30/img.naturalWidth, 28/img.naturalHeight);
    const width = img.naturalWidth * scale;
    field.style.setProperty("--art-width", width+"px");
    field.style.setProperty("--art-left", (10+(30-width)/2)+"px");
    field.style.setProperty("--selected-art", 'url("' + img.src + '")');
    field.classList.add("has-art");
  };
  img.src = new URL("./"+file, document.baseURI).href;
}
export function refreshArt() {
  for (const [g,b] of [["profileGrade","profileBranch"],["service-grade","service-branch"]]) {
    const grade = document.getElementById(g)?.value;
    if (!document.getElementById(b)) continue;
    const branch = document.getElementById(b).value;
    const enlisted = enlistedGrade(grade || "");
    selectedArt(g, grade && grade !== "pv1" ? "devices/" + (enlisted ? "sleeve-" + grade + ".png" : "metal-" + grade + ".svg") : "");
    const key = branch === "Basic trainee" ? "u-s-letters" : branch.toLowerCase().replaceAll(" ", "-");
    selectedArt(b, grade && branch ? "devices/" + key + (enlisted ? "-enlisted.png" : "-officer.png") : "");
  }
  for (const [id, prefix, suffix] of [
    ["qualLevel","badge_marksmanship-","-badge"], ["qualClasp","clasp_",""],
    ["secondClasp","clasp_",""], ["thirdClasp","clasp_",""], ["skillBadge","badge_","badge"],
  ]) {
    const value = document.getElementById(id).value;
    selectedArt(id, value && "qualifications/" + prefix + value.toLowerCase() + suffix + ".webp");
  }
}

function disclosures() {
  for (const details of document.querySelectorAll("aside details")) {
    const summary = details.querySelector(":scope > summary");
    let animation, expanding;
    summary.addEventListener("click", event => {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      event.preventDefault();
      const from = details.offsetHeight;
      expanding = animation ? !expanding : !details.open;
      animation?.cancel();
      details.open = expanding;
      const to = details.offsetHeight;
      details.open = true;
      details.style.overflow = "hidden";
      animation = details.animate([{height:from+"px"}, {height:to+"px"}], {duration:210, easing:"cubic-bezier(.2,.75,.2,1)"});
      animation.onfinish = () => {
        details.open = expanding;
        details.style.overflow = "";
        animation = null;
      };
    });
  }
}
function sheet() {
  const handle = document.querySelector("#sheetHandle"), main = handle.closest("main");
  const stops = [25,50,78];
  let index = 1, drag;
  function snap(i) {
    index = Math.max(0, Math.min(stops.length-1,i));
    main.classList.remove("sheet-dragging");
    main.style.setProperty("--viewer-height",stops[index]+"%");
    handle.setAttribute("aria-valuenow",String(100-stops[index]));
    handle.setAttribute("aria-valuetext",["Expanded","Medium","Compact"][index]);
  }
  snap(index);
  handle.onpointerdown = e => {
    if (e.button !== 0 || drag) return;
    const bounds = main.getBoundingClientRect();
    drag = {id:e.pointerId, y:e.clientY, start:100*document.querySelector("#stage").getBoundingClientRect().height/bounds.height, height:bounds.height};
    main.classList.add("sheet-dragging");
    handle.setPointerCapture(e.pointerId);
  };
  handle.onpointermove = e => {
    if (drag?.id !== e.pointerId) return;
    const v = drag.start + 100*(e.clientY-drag.y)/drag.height;
    main.style.setProperty("--viewer-height",Math.max(stops[0],Math.min(stops[2],v))+"%");
  };
  handle.onpointerup = e => {
    if (drag?.id !== e.pointerId) return;
    const dy = e.clientY-drag.y;
    const pos = drag.start + 100*dy/drag.height;
    const nearest = stops.reduce((best,v,i)=> Math.abs(v-pos)<Math.abs(stops[best]-pos)?i:best,index);
    snap(Math.abs(dy)<5 ? (index+2)%3 : nearest===index && Math.abs(dy)>24 ? index+Math.sign(dy) : nearest);
    drag = null;
  };
  handle.onpointercancel = handle.onlostpointercapture = () => { if(drag) {drag=null; snap(index);} };
  handle.onkeydown = e => {
    const dest = {ArrowUp:index-1, ArrowDown:index+1, Home:2, End:0, " ":(index+2)%3, Enter:(index+2)%3}[e.key];
    if(dest!==undefined){e.preventDefault();snap(dest);}
  };
}
export function mountInspector() {
  for (const [key, path] of Object.entries(glyphs)) {
    for(const button of document.querySelectorAll(key==="inspect"?".fieldHeading .inspect":"#"+key)) icon(button,path);
  }
  mountDropdownPicker();
  disclosures();
  sheet();
  refreshArt();
  document.addEventListener("change", refreshArt);
  document.querySelector("#profileMos").addEventListener("input",refreshArt);
  document.querySelector("#editProfile").addEventListener("click",refreshArt);
}
