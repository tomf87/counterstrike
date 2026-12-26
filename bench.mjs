import {createGame,play,chooseAI,chooseLegacyAI} from "./docs/engine.mjs";
import {chooseSearchAI} from "./docs/ai.mjs";
import {performance} from "node:perf_hooks";
function seeded(x){return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};}
function asAI(g,who,style){
 if(who===1)return {...g,settings:{...g.settings,difficulty:style}};
 return {...g,settings:{...g.settings,difficulty:style},hands:[g.hands[1],g.hands[0]],hp:[g.hp[1],g.hp[0]],turn:1-g.turn,log:g.log.map(e=>({...e,player:1-e.player})),row:g.row.map(e=>({...e,player:1-e.player}))};
}
const maxRank = g=>g.hands[1].reduce((a,b)=>b.value>a.value?b:a).id;
function counterMax(g){
 const h=g.hands[1],t=g.row.at(-1)?.card.value||0,eq=h.find(c=>c.value===t);
 if(eq && (g.row[0].card.value>=eq.value-1 || !h.some(c=>c.value>t)))return eq.id;
 return maxRank(g);
}
function greedy(g){
 const h=g.hands[1],t=g.row.at(-1)?.card.value||0,sorted=[...h].sort((a,b)=>a.value-b.value);
 const high=sorted.filter(c=>c.value>t);
 const eq=sorted.find(c=>c.value===t);
 if(eq&&g.row[0].card.value>=eq.value-2)return eq.id;
 if(t===0)return sorted.at(-1).id;
 return high[0]?.id??eq?.id??sorted.at(-1).id;
}
const policies={legacy:(g,rng)=>chooseLegacyAI(g,rng),legacyAgg:(g,rng)=>chooseLegacyAI({...g,settings:{...g.settings,difficulty:"aggressive"}},rng),max:maxRank,counterMax,greedy,tacticalSearch:(g,rng)=>chooseSearchAI(g,rng,{samples:36,depth:4,infer:false,blend:false})};
const n=Number(process.argv[2]||40), samples=Number(process.argv[3]||20), depth=Number(process.argv[4]||4), style=process.argv[6]||"expert";
for(const [name,policy] of Object.entries(policies)){
 if(process.argv[5] && !process.argv[5].split(",").includes(name))continue;
 let wins=0,totalMoves=0,margin=0,maxMs=0,totalMs=0,decisions=0;
 for(let i=0;i<n;i++){
  const side=i%2,gameRng=seeded(1000+Math.floor(i/2)*9731),searchRng=seeded(100000+i*571),policyRng=seeded(300000+i*547);
  const g=createGame({starter:i%4<2?"you":"computer",difficulty:"expert",lower:"keep",combo:false,suitBlock:false,aceDodge:false},gameRng);
  for(let t=0;t<400&&g.winner===null;t++){
   const view=asAI(g,g.turn,style);
   let id;
   if(g.turn===side){const start=performance.now();id=chooseSearchAI(view,searchRng,{samples,depth});const duration=performance.now()-start;totalMs+=duration;maxMs=Math.max(maxMs,duration);decisions++;}
   else id=policy(asAI(g,g.turn,"tactical"),policyRng);
   play(g,g.turn,id,gameRng);
  }
  if(g.winner===side)wins++;
  totalMoves+=g.moves;margin+=g.hp[side]-g.hp[1-side];
 }
 console.log(name,JSON.stringify({wins,n,rate:Math.round(wins/n*100),avgMargin:(margin/n).toFixed(1),avgMoves:Math.round(totalMoves/n),meanMs:(totalMs/decisions).toFixed(1),maxMs:maxMs.toFixed(1)}));
}
