import { skills } from "./qualifications.js";

export const tabs={sf:["Special Forces",82.55],ranger:["Ranger",60.3],sapper:["Sapper",60.3],hundred:["President’s Hundred",82.55]};
const order=["combatinfantryman","combatmedical","combataction","expertinfantryman","expertfieldmedical","armyaviator","flightsurgeon","parachutist","airassault","pathfinder","parachuteriggers"];
const exclusive=order.slice(0,5);
// DA Pam 670-1, 22-17d/e. Order is precedence within the supported ID badges.
export const pocketBadges = [
  ["horseman","Military Horseman","left","MHB"],
  ["drill","Drill Sergeant","right","DS DSS drill sgt"],
  ["recruiter","U.S. Army Recruiter","left","USAR recruiter","recruiter"],
  ["master-recruiter","U.S. Army Master Recruiter","left","master recruiter","recruiter"],
  ["gunner","Master Gunner","left","MGIB"],
  ["counselor","Army Career Counselor","right","ACC career counsellor"],
  ["guard-recruiter","Army National Guard Recruiter and Retention","left","ARNG basic RR","recruiter"],
  ["guard-senior","Army National Guard Senior Recruiter and Retention","left","ARNG senior RR","recruiter"],
  ["guard-expert","Army National Guard Expert Recruiter and Retention","left","ARNG expert RR","recruiter"],
  ["instructor","Army Instructor","left","BAIB basic instructor","instructor"],
  ["senior-instructor","Senior Army Instructor","left","SAIB","instructor"],
  ["master-instructor","Master Army Instructor","left","MAIB","instructor"],
];
export function pocketLayout(ids){
  const placed=[];
  for(const [id,,preferred,,family] of pocketBadges){
    if(!ids.includes(id) || (family && placed.some(p=>p.family===family)))continue;
    const side=placed.some(p=>p.side===preferred)?(preferred==="left"?"right":"left"):preferred;
    placed.push({id,side,family});
    if(placed.length===2)break;
  }
  return placed;
}
export function equippedOcp(state) {
  const profile=state.qualifications.skill;
  const selected=[...new Set([...(profile && state.ocpExcluded!==profile?[profile]:[]),...state.ocpExtras])];
  const badges=[];
  for(const id of selected){
    if(!order.includes(id) || badges.length>=5)continue;
    if(exclusive.includes(id) && badges.some(b=>exclusive.includes(b)))continue;
    badges.push(id);
  }
  return {pocket:pocketLayout(selected).map(p=>p.id),badges:badges.sort((a,b)=>order.indexOf(a)-order.indexOf(b)),tabs:Object.keys(tabs).filter(id=>selected.includes(id)).slice(0,3)};
}

const aliases={combatinfantryman:"CIB",combataction:"CAB",combatmedical:"CMB",expertinfantryman:"EIB",expertfieldmedical:"EFMB",airassault:"AASLT",parachutist:"jump wings airborne",sf:"SF",hundred:"P100"};
export const fieldCatalog=[
  ...Object.entries(skills).map(([id,[name]])=>({id,name,kind:"Combat and skill badges"})),
  ...Object.entries(tabs).map(([id,[name]])=>({id,name:name+" Tab",kind:"Qualification tabs"})),
  ...pocketBadges.map(([id,name,side,alias])=>({id,name:name+" Identification Badge",kind:"Identification badges",alias,placement:"Centered on the wearer’s "+side+" breast pocket. When two badges use the same pocket, the lower-precedence badge moves to the opposite side."}))
].map(item=>({...item,uid:item.id,image:"./devices/ocp/"+item.id+".webp",alias:item.alias||aliases[item.id]||"",categories:[item.kind]}));
export function ocpSelection(state){
  const {badges,tabs,pocket}=equippedOcp(state);
  return [...badges,...tabs,...pocket];
}
export function ocpLimit(state,item){
  const current=equippedOcp(state);
  if(item.kind==="Identification badges"){
    const family=pocketBadges.find(([id])=>id===item.id)?.[4];
    if(family && pocketBadges.some(([id,,,,group])=>group===family && current.pocket.includes(id)))return "Remove the equipped "+family+" badge first.";
    if(current.pocket.length>=2)return "Both breast pockets are occupied.";
  }else if(item.kind==="Qualification tabs" && current.tabs.length>=3)return "Three tabs are already equipped.";
  else if(item.kind==="Combat and skill badges"){
    if(current.badges.length>=5)return "Five badges are already equipped.";
    if(exclusive.includes(item.id) && current.badges.some(id=>exclusive.includes(id)))return "Remove the equipped combat or expert badge first.";
  }
  return "";
}
export function setOcpDevice(state,id,on){
  const item=fieldCatalog.find(item=>item.id===id);
  if(!item || (on && ocpLimit(state,item)))return;
  state.ocpExtras=state.ocpExtras.filter(k=>k!==id);
  if(on){state.ocpExtras.push(id);if(state.ocpExcluded===id)state.ocpExcluded="";}
  else if(state.qualifications.skill===id)state.ocpExcluded=id;
}
