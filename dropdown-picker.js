export function mountDropdownPicker() {
  const dialog=document.createElement("dialog");
  dialog.className="picker-sheet option-picker";
  dialog.setAttribute("aria-labelledby","optionTitle");
  dialog.innerHTML='<div class="picker-heading"><h2 id="optionTitle"></h2><button type="button">Cancel</button></div><div class="picker-options"></div>';
  document.getElementById("appViewport").append(dialog);
  const list=dialog.querySelector(".picker-options");
  dialog.querySelector("button").onclick=()=>dismiss();
  let field, closing=false, touchOpen=false;
  const reduced=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
  function dismiss() {
    if(closing || !dialog.open)return;
    closing=true;
    if(reduced()) dialog.close();
    else dialog.animate([{opacity:1,transform:"none"},{opacity:0,transform:"translateY(12px)"}],{duration:125,easing:"ease-in"}).finished.then(()=>dialog.close());
  }
  dialog.oncancel=e=>{e.preventDefault();dismiss();};
  dialog.onclose=()=>{closing=false;if(!touchOpen)field?.focus({preventScroll:true});touchOpen=false;};
  function open(select) {
    if(dialog.open)return;
    field=select;
    const label=select.labels[0]?.cloneNode(true);
    label?.querySelectorAll("select").forEach(n=>n.remove());
    dialog.querySelector("h2").textContent=select.getAttribute("aria-label") || label?.textContent.trim() || "Choose an option";
    list.replaceChildren();
    let group;
    for(const option of select.options) {
      const section=option.parentElement.tagName==="OPTGROUP"?option.parentElement:null;
      if(option.hidden || section?.hidden)continue;
      if(section && section!==group){const heading=document.createElement("h3");heading.textContent=section.label;list.append(heading);}
      group=section;
      const row=document.createElement("button");row.textContent=option.text;row.disabled=option.disabled||!!section?.disabled;
      row.setAttribute("aria-pressed",String(option.selected));
      row.onclick=e=>{
        e.preventDefault();e.stopPropagation();if(closing)return;
        closing=true;
        dialog.close();
        if(select.value!==option.value){select.value=option.value;select.dispatchEvent(new Event("input",{bubbles:true}));select.dispatchEvent(new Event("change",{bubbles:true}));}
      };
      list.append(row);
    }
    dialog.showModal();
    const selected=list.querySelector('[aria-pressed="true"]');
    selected?.focus({preventScroll:true});selected?.scrollIntoView({block:"nearest"});
  }
  const eligible=e=>e.target instanceof HTMLSelectElement && !e.target.dataset.native && !e.target.disabled && !e.target.multiple && e.target.size<=1;
  // On iOS the select can activate on touchend before the compatibility
  // click. Handle the completed tap once and leave scrolling gestures alone.
  let start;
  document.addEventListener("touchstart",e=>{
    start=eligible(e)?[e.target,e.touches[0].clientX,e.touches[0].clientY]:null;
  },{capture:true,passive:true});
  document.addEventListener("touchend",e=>{
    const tap=e.changedTouches[0], origin=start;start=null;
    if(!origin || e.target!==origin[0] || Math.hypot(tap.clientX-origin[1],tap.clientY-origin[2])>10)return;
    e.preventDefault();touchOpen=true;open(origin[0]);
  },{capture:true,passive:false});
  document.addEventListener("mousedown",e=>{if(eligible(e)&&e.button===0)e.preventDefault();},true);
  document.addEventListener("click",e=>{if(eligible(e)){e.preventDefault();open(e.target);}},true);
  document.addEventListener("keydown",e=>{
    if(eligible(e)&&(["Enter"," "].includes(e.key)||(e.altKey&&e.key==="ArrowDown"))){e.preventDefault();open(e.target);}
  });
}
