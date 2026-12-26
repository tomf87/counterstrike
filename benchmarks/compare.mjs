import {createGame,play,chooseAI,outcome} from "../docs/engine.mjs";
import {chooseSearchAI as oldExpert} from "./expert-v05.mjs";
import {rolloutAI,heuristicAI,treeAI,valueSearchAI,adaptiveAI,tunedParams,PRESETS} from "./candidates.mjs";
import {performance} from "node:perf_hooks";
function seeded(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function view(g,who){
 if(who===1)return g;
 return {...g,hands:[g.hands[1],g.hands[0]],hp:[g.hp[1],g.hp[0]],turn:1-g.turn,log:g.log.map(e=>({...e,player:1-e.player})),row:g.row.map(e=>({...e,player:1-e.player}))};
}
const policies={
 old:(g,r)=>oldExpert({...g,settings:{...g.settings,difficulty:"expert"}},r),
 oldquick:(g,r)=>oldExpert({...g,settings:{...g.settings,difficulty:"expert"}},r,{samples:12,depth:4,blend:false}),
 random:(g,r)=>g.hands[1][Math.floor(r()*g.hands[1].length)].id,
 max:(g,r)=>{const h=g.hands[1];const safe=h.filter(c=>{const o=outcome(g,c);return o.damagesOpponent||o.damage<g.hp[1];});return (safe.length?safe:h).reduce((a,b)=>b.value>a.value?b:a).id},
 greedy:(g,r)=>{const h=g.hands[1];let best=-Infinity,chosen=h[0];for(let c of h){const o=outcome(g,c);const score=(o.damagesOpponent?o.damage*2:-o.damage*2)+(o.type==="counter"?1:0)+c.value*.1+(o.type==="dodge"?0:0);if(score>best){best=score;chosen=c;}}return chosen.id}
};
for(const p of Object.keys(PRESETS)){
 policies["h-"+p]=(g,r)=>heuristicAI(g,r,PRESETS[p]);
 policies["r-"+p]=(g,r)=>rolloutAI(g,r,{params:PRESETS[p],samples:32,turns:12});
}
policies["r-long"]=(g,r)=>rolloutAI(g,r,{samples:80,turns:25});
policies["r-hard"]=(g,r)=>rolloutAI(g,r,{samples:140,turns:20});
policies["tree"]=(g,r)=>treeAI(g,r,{iterations:900,turns:22});
policies["tree-sm"]=(g,r)=>treeAI(g,r,{iterations:400,turns:16});
policies["value"]=(g,r)=>valueSearchAI(g,r,{samples:32,depth:4});
policies["value-deep"]=(g,r)=>valueSearchAI(g,r,{samples:44,depth:5});
policies["tree-xl"]=(g,r)=>treeAI(g,r,{iterations:2500,turns:24});
policies["tree-tuned"]=(g,r)=>treeAI(g,r,{params:PRESETS.tuned,iterations:1300,turns:22});
policies["tree-tuned-xl"]=(g,r)=>treeAI(g,r,{params:PRESETS.tuned,iterations:3000,turns:25});
policies["r-tuned-l"]=(g,r)=>rolloutAI(g,r,{params:PRESETS.tuned,samples:100,turns:20});
policies["r-tuned-full"]=(g,r)=>rolloutAI(g,r,{params:PRESETS.tuned,samples:160,turns:55,prior:.06});
policies["tree-long"]=(g,r)=>treeAI(g,r,{params:PRESETS.tuned,iterations:2200,turns:40,noise:.15});
policies["adapt"]=(g,r)=>adaptiveAI(g,r,{stages:[[26,3,3],[16,5,2]]});
policies["adapt-hard"]=(g,r)=>adaptiveAI(g,r,{hard:true,stages:[[28,4,3],[16,5,2],[10,6,2]]});
policies["quick-config"]=(g,r)=>heuristicAI(g,r,tunedParams(g.settings));
policies["r-reslong"]=(g,r)=>rolloutAI(g,r,{params:PRESETS.reserve,samples:100,turns:18});
for(const level of ["easy","medium","hard"])policies[level]=(g,r)=>chooseAI({...g,settings:{...g.settings,difficulty:level}},r);
const [a="r-balance",b="old",nStr="40",config="both",startStr="10000"]=process.argv.slice(2),n=Number(nStr),start=Number(startStr);
const settings=config==="default"?{combo:false,suitBlock:false}:config==="all"?{combo:true,suitBlock:true}:null;
let wins=0,draws=0,margin=0,moves=0,ms=0,dec=0,wBy={default:[0,0],all:[0,0]};
for(let i=0;i<n;i++){
 const p=i%2,k=Math.floor(i/2),gameRng=seeded(start+k*17121),rng=[seeded(start+k*7221+301),seeded(start+k*7221+902)];
 const s=settings??(k%2?{combo:true,suitBlock:true}:{combo:false,suitBlock:false});
 const g=createGame({...s,health:Number(process.env.HEALTH||20),starter:k%2?"you":"computer"},gameRng);
 for(let t=0;t<500&&g.winner===null;t++){
  const t0=performance.now(),id=policies[g.turn===p?a:b](view(g,g.turn),rng[g.turn===p?0:1]);
  if(g.turn===p){ms+=performance.now()-t0;dec++;}
  if(!play(g,g.turn,id,gameRng))throw Error("Illegal action");
 }
 if(g.winner===p)wins++;else if(g.winner===null)draws++;
 margin+=g.hp[p]-g.hp[1-p];moves+=g.moves;
 let group=wBy[s.combo?"all":"default"];group[0]+=g.winner===p;group[1]++;
}
console.log(JSON.stringify({a,b,n,config,wins,draws,margin:(margin/n).toFixed(2),moves:(moves/n).toFixed(1),ms:(ms/dec).toFixed(2),wBy}));
