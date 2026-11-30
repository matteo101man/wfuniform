import { qualificationAvailability } from "./service-devices.js";
import { catalog as fitted } from "./award-data.js";
import { registry, ribbonId, skillsByUid } from "./award-registry.js";

const clean = value => String(value || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const legacySkills = {49:"airassault",58:"combataction",59:"combatinfantryman",60:"combatmedical",66:"expertfieldmedical",67:"expertinfantryman",78:"parachutist",79:"pathfinder"};
const levels = {72:"Expert",73:"Marksman",74:"Sharpshooter"};

export const categories = ["Army","Navy","Marine Corps","Air Force","Coast Guard","Joint and shared","State and territorial","Foreign and international","Merchant Marine","Public Health Service"];
export function awardCategories(row) {
  if (row.scope) return ["State and territorial"];
  if (row.uid === 185) return ["Public Health Service"];
  if (row.kind === "Foreign badge" || /^(NATO|North Atlantic|Republic of|United Nations|Kuwait|Philippine|Vietnam Presidential|Multinational|Inter-American|Korean Service \(UN)/i.test(row.name))
    return ["Foreign and international"];
  if (row.uid === 15) return ["Army","Air Force"];
  if (row.uid === 17 || /Navy.*Marine Corps/i.test(row.name)) return ["Navy","Marine Corps"];
  if (/^(Selected )?Marine Corps/i.test(row.name)) return ["Marine Corps"];
  const service = row.archiveRecord?.service;
  if (service) return [{1:"Joint and shared",2:"Army",3:"Navy",4:"Air Force",5:"Coast Guard",6:"Merchant Marine"}[service]];
  return [row.uid === 2051 || row.uid === 2053 || row.uid >= 2076 && (row.uid <= 2093 || row.uid >= 2109) ? "Army" : "Joint and shared"];
}

export function joinIndex(rows) {
  return rows.map(row => {
    const skill = legacySkills[row.uid] || skillsByUid[row.uid]?.id;
    const level = levels[row.uid];
    const old = fitted.find(i => (row.legacy != null && i.kind === "Ribbon" && i.id === row.legacy) ||
      (skill && i.kind === "Skill badge" && i.id === skill) ||
      (level && i.kind === "Qualification badge" && i.id === level));
    const kind = old?.kind || row.kind;
    const id = old?.id ?? (skill || (registry[row.uid] ? ribbonId(row) : null));
    const name = old?.name || row.name;
    const alias = [old?.alias,row.alias].filter(Boolean).join(" ");
    const initials = clean(name).split(" ").filter(w=>!["and","of","the","in","for"].includes(w)).map(w=>w[0]).join("");
    return {...row,...old,name,alias,kind,id,categories:awardCategories(row), image:row.image || old?.image,
      search:clean([name,alias,row.abbreviation,kind,row.scope,initials].join(" ")), initials};
  });
}

export function mountAwardsLibrary(state, toggleRibbon, field = null) {
  const dialog = document.createElement("dialog");
  dialog.className = "picker-sheet award-library";
  dialog.setAttribute("aria-labelledby","awardLibraryTitle");
  dialog.innerHTML = '<div class="picker-heading"><h2 id="awardLibraryTitle">Add ribbons and badges</h2><button type="button" class="dismiss">Done</button></div><div class="category-tiles" aria-label="Categories"></div><button type="button" class="category-return" hidden></button><input hidden type="search" aria-label="Search ribbons and badges" placeholder="Name or abbreviation"><div class="award-results"></div><article hidden><button class="back">Back to results</button><img alt=""><h3></h3><small class="award-type"></small><div class="award-facts"></div><button class="award-action"></button></article>';
  if(field){
    const title=dialog.querySelector("h2");title.id="ocpLibraryTitle";title.textContent="Add badges and tabs";
    dialog.setAttribute("aria-labelledby",title.id);
    dialog.querySelector("input").setAttribute("aria-label","Search badges and tabs");

  }
  document.getElementById("appViewport").append(dialog);
  const search = dialog.querySelector("input"), list = dialog.querySelector(".award-results"), detail = dialog.querySelector("article"), action = detail.querySelector(".award-action");
  let current, previous, catalog, pending, limit;
  let category="";
  const tiles=dialog.querySelector(".category-tiles"), back=dialog.querySelector(".category-return");
  const covers={
    Army:[38,45,37],Navy:[136,134,139],"Marine Corps":[140,159,142],"Air Force":[24,25,27],
    "Coast Guard":[93,95,89],"Joint and shared":[35,34,36],"State and territorial":[214,247,321]
  };
  const chooseCategory=name=>{
    category=name;search.value="";tiles.hidden=!!name;back.hidden=!name;
    back.textContent="‹  "+name;back.setAttribute("aria-label","Change category, "+name);
    if(catalog)results();
    if(name)back.focus({preventScroll:true});
  };
  for(const name of field?["Identification badges","Combat and skill badges","Qualification tabs"]:categories){
    const button=document.createElement("button"), cover=document.createElement("span"), label=document.createElement("span");
    button.type="button";cover.className="category-cover";label.textContent=name;
    const pics=field?field.catalog.filter(i=>i.kind===name).slice(0,3).map(i=>i.image):
      covers[name]?.map(uid=>"./award-art/"+uid+".png") || ["./category-art/"+({"Foreign and international":"globe","Merchant Marine":"anchor","Public Health Service":"health"}[name])+".svg"];
    for(const src of pics){const img=new Image();img.src=src;img.alt="";cover.append(img);}
    button.append(cover,label);button.onclick=()=>chooseCategory(name);tiles.append(button);
  }
  back.onclick=()=>{const last=category;chooseCategory("");[...tiles.children].find(b=>b.textContent===last)?.focus();};
  function control(item) {
    return document.getElementById(item.kind==="Skill badge"?"skillBadge":"qualLevel");
  }
  function active(item) {
    if(field)return field.active(item);
    if(item.id==null || (item.kind==="Qualification badge" && !qualificationAvailability(state.variant,state.serviceDevices?.grade).marksmanship)) return false;
    return item.kind==="Ribbon" ? state.awards.includes(item.id) : control(item).value===item.id;
  }
  function results(reset=true) {
    current=null; detail.hidden=true; search.hidden=!category; list.hidden=!category;
    tiles.hidden=!!category;back.hidden=!category;
    if(!category){list.replaceChildren();return;}
    if(reset)limit=40;
    const query=clean(search.value),terms=query.split(" ");
    const { marksmanship } = qualificationAvailability(state.variant,state.serviceDevices?.grade);
    const matches=catalog.filter(i=>i.categories.includes(category) && (marksmanship || i.kind!=="Qualification badge") && terms.every(t=>i.search.includes(t)));
    if(query) matches.sort((a,b)=>score(b)-score(a));
    function score(i){return 4*(clean(i.name)===query)+2*(clean(i.alias).split(" ").includes(query))+Number(i.id!=null);}
    list.replaceChildren(...matches.slice(0,limit).map(item=>{
      const row=document.createElement("button"),name=document.createElement("span"),meta=document.createElement("small");
      if(item.image){const image=new Image();image.loading="lazy";image.src=item.image;image.alt="";row.append(image);}
      name.textContent=item.name;meta.textContent=active(item)?"On uniform":field?.limit(item) || item.scope || item.kind;
      row.append(name,meta);row.onclick=()=>{previous=item;show(item);};row.dataset.key=item.uid;
      const line=document.createElement("div");line.className="award-result-line";line.append(row);
      if(item.id!=null && !active(item) && !field?.limit(item)){
        const add=document.createElement("button");add.className="award-step";add.textContent="+";
        const input=field || item.kind==="Ribbon"?null:control(item);
        const label=input?.value ? "Replace "+input.selectedOptions[0].text+" with "+item.name : "Add "+item.name;
        add.title=label;add.setAttribute("aria-label",label);
        add.onclick=async()=>{
          add.disabled=true;
          try{await setOnUniform(item,true);if(!current){results(false);list.querySelector('[data-key="'+item.uid+'"]')?.focus({preventScroll:true});}}
          catch{add.disabled=false;meta.textContent="Could not add. Try again.";}
        };
        line.append(add);
      }
      return line;
    }));
    if(!matches.length)list.textContent="No matching awards";
    if(matches.length>limit){
      const more=document.createElement("button");more.textContent="More results ("+(matches.length-limit)+")";
      more.onclick=()=>{limit+=40;results(false);};list.append(more);
    }
  }
  function show(item) {
    current=item;tiles.hidden=true;back.hidden=true;search.hidden=true;list.hidden=true;detail.hidden=false;detail.scrollTop=0;
    const img=detail.querySelector("img");img.hidden=!item.image;if(item.image)img.src=item.image;else img.removeAttribute("src");
    detail.querySelector("h3").textContent=item.name;
    detail.querySelector(".award-type").textContent=[item.scope || item.kind,item.abbreviation || item.alias?.split(" ").filter(a=>/^[A-Z0-9]{2,8}$/.test(a)).slice(0,2).join(" · ")].filter(Boolean).join(" · ");
    const facts=detail.querySelector(".award-facts");facts.replaceChildren();
    function fact(title,body){if(!body)return;const h=document.createElement("h4"),p=document.createElement("p");h.textContent=title;p.textContent=body;facts.append(h,p);}
    const secondary=item.secondary?.fields || {};
    const recordedHistory=secondary.established || secondary["first established"] || secondary["first awarded"] || secondary["first award"];
    const awardSummary=secondary["awarded for"];
    const datedCriteria=item.archivalText?.find(p => /eligible|awarded to|requirements|awarded for|requirements for/i.test(p) && !/description of/i.test(p));
    const note=item.stateNote?.replace(/\)$/, "");
    const statusOnly=note && /^(no longer|obsolete|inactive|discontinued)/i.test(note);
    const primaryCriteria=item.eligibility || (datedCriteria && datedCriteria.replace(/^\([a-z0-9]+\)\s*(Criteria\.\s*)?/,""));
    if(field){
      fact("Placement",item.placement || (item.kind==="Qualification tabs"?"Above the current unit patch on the left sleeve.":"Above the U.S. Army tape on the left chest."));
      if(!active(item))fact("Uniform",field.limit(item));
    }else if(primaryCriteria) fact(item.eligibility ? "Eligibility" : "Criteria recorded in 2008",primaryCriteria);
    else if(awardSummary || secondary.eligibility) fact("Reported eligibility",[awardSummary,secondary.eligibility].filter(Boolean).join(". "));
    else if(note && !statusOnly) fact("Reference note",note);
    else fact("Eligibility","Award-specific criteria await verification.");
    if(!field)fact("History",item.history || (recordedHistory ? (secondary.established || secondary["first established"] ? "Established " : "First award recorded ")+recordedHistory+"." :
      statusOnly ? note : "Award history awaits verification."));
    const present=active(item);
    
    const rules = qualificationAvailability(state.variant,state.serviceDevices?.grade);
    action.disabled=field?(!active(item) && Boolean(field.limit(item))):item.kind==="Qualification badge" && !rules.marksmanship;
    action.hidden=item.id==null || action.disabled;
    action.textContent=present?"Remove from uniform":!field && item.kind!=="Ribbon" && item.id!=null && control(item).value?"Replace "+control(item).selectedOptions[0].text:"Add to uniform";
    detail.querySelector(".back").focus({preventScroll:true});
  }
  async function setOnUniform(item,on){
    if(field){await field.change(item,on);return;}
    if(item.kind==="Ribbon"){await toggleRibbon(item.id,on);return;}
    const input=control(item);
    if(input.disabled)return;
    input.value=on?item.id:"";
    input.dispatchEvent(new Event("change",{bubbles:true}));
  }
  action.onclick=async()=>{
    const item=current;
    if(!item || item.id==null || action.disabled)return;
    action.disabled=true;
    try{await setOnUniform(item,!active(item));}
    catch{action.textContent="Could not update. Try again";action.disabled=false;return;}
    if(current===item){show(item);action.focus();}
  };
  detail.querySelector(".back").onclick=()=>{results(false);list.querySelector('[data-key="'+previous.uid+'"]')?.focus();};
  search.oninput=()=>{if(catalog)results();};
  dialog.querySelector(".dismiss").onclick=()=>dialog.close();
  document.getElementById(field?"browseOcp":"browseAwards").onclick=async()=>{
    category="";tiles.hidden=false;back.hidden=true;search.value="";detail.hidden=true;list.hidden=true;search.hidden=true;list.textContent="Loading catalog…";dialog.showModal();tiles.firstElementChild.focus({preventScroll:true});
    if(field){
      catalog=field.catalog.map(i=>({...i,search:clean([i.name,i.alias,i.kind].join(" "))}));
      results();
      return;
    }
    try{
      pending??=fetch("./award-index.json").then(r=>{if(!r.ok)throw Error();return r.json();}).then(joinIndex);
      catalog=await pending;results();
    }catch{pending=null;list.hidden=false;list.textContent="Catalog could not load. Close and reopen to retry.";}
  };
}
