// IDs 0–5 predate the award library and are used by saved profiles.
import { awards, ribbonPath } from "./hardware.js";
import { skills, levels } from "./qualifications.js";
const root = "https://veteranmedals.army.mil/home/us-army-medals-award-badges-ribbon-and-attachments-information/";
const ribbons = root + "us-army-service-campaign-medals-and-foreign-awards-information";
const badges = root + "us-army-badges-information";
const ribbonFacts = [
  ["Army Commendation Medal","ARCOM","An approved decoration for heroism, meritorious achievement, or meritorious service.","The Army introduced it as a commendation ribbon in 1945. A medal pendant followed."],
  ["Army Achievement Medal","AAM","An approved decoration for meritorious service or achievement below the level of the Army Commendation Medal.","Established in 1981 to recognize achievements across Army assignments."],
  ["Army Good Conduct Medal","AGCM","The commander must approve a qualifying period of active enlisted service marked by exemplary conduct, efficiency, and fidelity. Three years is the usual period, with exceptions for a first award.","Created by executive order in 1941."],
  ["National Defense Service Medal","NDSM","Generally awarded for honorable active service in a designated period. Reserve eligibility varies by period. The most recent window ran from September 11, 2001 through December 31, 2022.","Created in 1953 during the Korean War. Later periods covered Vietnam, the Gulf War, and the response to September 11."],
  ["Army Service Ribbon","ASR","Normally earned by completing initial entry training, such as the first enlisted MOS-producing course or an officer basic course.","Introduced in 1981. Its colors represent the range of Army specialties."],
  ["Army Overseas Service Ribbon","OSR","Requires credit for a completed overseas tour under Army tour-credit rules. Total time overseas alone does not establish eligibility.","Established in 1981 to recognize completed overseas tours."],
  ["Bronze Star Medal","BSM","An approved award for heroism or meritorious achievement or service in qualifying military operations involving an opposing armed force. Aerial flight is excluded.","President Roosevelt established it in 1944 during World War II."],
  ["Purple Heart","PH","Requires a qualifying wound or death under the award rules. For a wound, the treatment and circumstances must be documented; hostile action is a common qualifying cause.","Revived in 1932, the decoration traces its lineage to Washington’s 1782 Badge of Military Merit."],
  ["Meritorious Service Medal","MSM","Requires approval for outstanding meritorious achievement or service. A length of assignment or a particular rank does not confer the award.","Established in 1969, following a proposal for recognition of distinguished noncombat service."],
];
const skillFacts = {
  pathfinder:["PF","Complete an authorized Army Pathfinder Course.","The original felt badge was approved in 1964. The metal and enamel design followed in 1968."],
  airassault:["AASLT","Complete an authorized Air Assault course.","Army-wide approval came in 1978, following local use by the 101st Airborne Division."],
  parachutist:["Airborne jump wings","Complete the prescribed airborne qualification or receive credit for a qualifying combat parachute jump.","The basic badge was approved in 1941. Senior and master ratings followed after World War II."],
  combatinfantryman:["CIB","An eligible infantry or Special Forces Soldier must meet assignment, duty, and active ground combat requirements. Deployment by itself is insufficient.","Established during World War II in 1943."],
  expertinfantryman:["EIB","Eligible infantry or Special Forces personnel must pass the prescribed infantry proficiency tests.","Approved in 1943 to recognize proficiency in infantry skills."],
  combataction:["CAB","Requires qualifying personal participation in combat while performing assigned duties, subject to the CIB and CMB eligibility exclusions and approval.","Created in 2005 with retroactive eligibility beginning September 18, 2001."],
  expertfieldmedical:["EFMB","Eligible medical personnel must pass the prescribed field medical proficiency tests.","The Army approved the badge in 1965."],
  combatmedical:["CMB","Eligible medical personnel must perform qualifying medical duties under fire with an eligible unit engaged in ground combat. Rules vary by conflict and assignment.","Established in March 1945 to recognize medics sharing the hazards of ground combat."],
};
export const catalog = [
  ...ribbonFacts.map(([name,alias,eligibility,history],id)=>({name,alias,eligibility,history,id,kind:"Ribbon",image:ribbonPath(awards[id]),source:ribbons})),
  ...Object.entries(skills).filter(([id]) => skillFacts[id]).map(([id,[title]])=>{
    const [alias,eligibility,history]=skillFacts[id];
    return {id,name:title+" Badge",kind:"Skill badge",alias,eligibility,history,image:"./qualifications/badge_"+id+"badge.webp",source:id==="combatmedical"?"https://www.hrc.army.mil/content/Combat%20Medical%20Badge":badges};
  }),
  ...levels.map(id=>({id,name:id+" Marksmanship Qualification Badge",kind:"Qualification badge",alias:"weapon qualification "+id,eligibility:"Earn the "+id.toLowerCase()+" rating on the prescribed qualification course for the weapon shown on the clasp.",history:"The Army’s qualification bar system included weapon-specific bars in 1921. The list expanded as weapons and courses changed.",image:"./qualifications/badge_marksmanship-"+id.toLowerCase()+"-badge.webp",source:badges}))
];
