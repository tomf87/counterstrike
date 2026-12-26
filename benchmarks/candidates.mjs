// Fair information-set policy and stochastic look-ahead. Card identities are
// 0..51. Only publicInformation is carried across the real game boundary.
import {classify} from "../docs/rules.mjs";
import {publicInformation} from "../docs/ai.mjs";
const SUITS=["spades","hearts","clubs","diamonds"];
const VAL=Array.from({length:52},(_,c)=>c%13+1);
const SUIT=Array.from({length:52},(_,c)=>Math.floor(c/13));
const ID=c=>SUITS[SUIT[c]]+"-"+VAL[c];
function random(s){s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;return s.seed/4294967296;}
function shuffle(a,rng){for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
const isAce=c=>VAL[c]===1;
const OPEN=0,ATTACK=1,COMBO=2,COUNTER=3,DAMAGE=4,BLOCK=5,DODGE=6;
const TYPES={open:OPEN,attack:ATTACK,combo:COMBO,counter:COUNTER,damage:DAMAGE,block:BLOCK,dodge:DODGE};
const cache=new Map();
function rules(settings){
 const key=[settings.combo,settings.suitBlock,settings.aceDodge].join();
 if(cache.has(key))return cache.get(key);
 const mat=Array.from({length:53},(_,a)=>Array.from({length:52},(_,b)=>{
  const o=classify(settings,a===52?0:VAL[a],a===52?-1:SUIT[a],VAL[b],SUIT[b]);return {t:TYPES[o.type],damage:o.damage};
 }));
 cache.set(key,mat);return mat;
}
function current(s){return s.row.at(-1)??52;}
function outcome(s,c){return s.mat[current(s)][c];}
function refill(s,p){
 while(s.hands[p].length<s.handSize){
  if(!s.stock.length){
   if(s.discard.length){s.stock=shuffle(s.discard,()=>random(s));s.discard=[];}
   else if(s.row.length>2)s.stock=shuffle(s.row.splice(1,s.row.length-2),()=>random(s));
   else break;
  }
  s.hands[p].push(s.stock.pop());
 }
}
function apply(s,c){
 const p=s.turn,q=1-p,o=outcome(s,c),h=s.hands[p];
 h.splice(h.indexOf(c),1);s.row.push(c);
 s.known[p]=s.known[p].filter(x=>x!==c);
 if(o.t===COUNTER){const a=s.row.shift();h.push(a);s.known[p].push(a);s.discard.push(...s.row);s.row=[];}
 else if(o.t===DODGE||((o.t===DAMAGE||o.t===BLOCK)&&s.settings.lower==="restart")){
  s.discard.push(...s.row.slice(0,-1));s.row=[c];
 }
 if(o.t===COMBO){s.hp[q]-=o.damage;if(s.hp[q]<=0){s.winner=p;return s;}}
 if(o.t===DAMAGE||o.t===BLOCK){s.hp[p]-=o.damage;if(s.hp[p]<=0){s.winner=q;return s;}}
 refill(s,p);s.turn=q;return s;
}
function copy(s){return {...s,hands:s.hands.map(h=>h.slice()),known:s.known.map(h=>h.slice()),row:s.row.slice(),discard:s.discard.slice(),stock:s.stock.slice(),hp:s.hp.slice()};}
function sampled(info,rng,mat){
 const cards=shuffle(info.unseen.slice(),rng);
 const human=info.humanKnown.concat(cards.splice(0,info.unknownInHand));
 return {hands:[human,info.own.slice()],known:[info.humanKnown.slice(),(info.ownKnown||[]).slice()],row:info.row.slice(),discard:info.discard.slice(),stock:cards,hp:info.hp.slice(),turn:1,handSize:info.handSize,settings:info.settings,mat,seed:(rng()*4294967296)>>>0,winner:null};
}
function cost(c,settings){
 const v=VAL[c];
 return settings.aceDodge&&v===1?3.0:0.095*v+.008*v*v;
}
function handValue(hand,settings){
 let best=0,second=0,sum=0,ace=0,div=0,mask=0;
 for(const c of hand){
  const v=VAL[c];
  if(v===1&&settings.aceDodge){ace++;sum+=1.4;continue;}
  sum+=.065*v+.006*v*v;
  if(v>best){second=best;best=v;}else if(v>second)second=v;
  if(!(mask&(1<<v))){mask|=1<<v;div++;}
 }
 return sum+.17*best+.055*second+Math.min(ace,1)*1.8+Math.max(0,ace-1)*.8+div*.06;
}
function pressureTable(settings,mat){
 // Expected defensive cost from independent random 52-card draws. It includes
 // resource expenditure as well as HP, so high attacks retain value even
 // when the opponent can dodge or counter. This is cheap in simulated play.
 const n=52,tables=Array.from({length:8},()=>[]);
 for(let t=0;t<52;t++){
  const costs=Array.from({length:52},(_,c)=>{
   const o=mat[t][c];
   if(o.t===COMBO)return -.8+cost(c,settings)*.3;
   if(o.t===COUNTER)return .18+cost(c,settings)*.20;
   return o.damage+.34*cost(c,settings);
  }).sort((a,b)=>a-b);
  for(let h=1;h<=7;h++){
   let x=0;
   for(let i=0;i<n;i++)x+=costs[i]*(Math.pow((n-i)/n,h)-Math.pow((n-i-1)/n,h));
   tables[h][t]=x;
  }
 }
 return tables;
}
const pCache=new Map();
function pressure(settings,mat){
 const k=[settings.combo,settings.suitBlock,settings.aceDodge].join();
 if(!pCache.has(k))pCache.set(k,pressureTable(settings,mat));return pCache.get(k);
}
function counterChance(r,h){return 1-Math.pow(r===1?1-4/52:1-3/51,h);}
const PRESETS={
 tuned:[2.9112, 0.3223, 0.8627, 0.3876, 0.7201, 0.6916, 1.8844, 2.1882],
 // hp, pressure, reserve, counter, open, immediate combo, risk, ace
 steady:[1.2,1.5,1.0,0.65,.25,1.1,.7,1.0],
 rush:[1.0,2.3,.65,.45,.12,1.25,.65,.8],
 reserve:[1.4,1.2,1.3,.85,.4,1.2,1.0,1.2],
 balance:[1.2,2.0,1.0,.55,.25,1.2,.9,1.0],
};
const CONFIG_TUNED=[[3.1627, 0.3788, 1.8963, 0.7751, 4.7893, 0.7404, 0.4271, 5], [2.246, 0.033, 1.5075, 0.7631, 0.5641, 3.2786, 0.505, 0.653], [1.57, 1.0429, 1.8728, 0.9081, 0.8663, 1.9464, 0.3558, 0.5281], [1.1417, 0.3021, 0.2431, 0.9885, 0.0799, 0.339, 0.4176, 2.0835]];
function tunedParams(settings){
 const calibrated=CONFIG_TUNED[Number(settings.combo)+2*Number(settings.suitBlock)];
 // Partial shrinkage reduces overfitting to a single training configuration.
 return calibrated.map((v,i)=>.78*v+.22*PRESETS.tuned[i]);
}
function policyScores(s,params,noise=0,exact=false){
 const p=s.turn,q=1-p,hand=s.hands[p],t=current(s),set=s.settings;
 const table=s.table??pressure(set,s.mat),h=Math.min(7,Math.max(1,s.handSize));
 const pHP=s.hp[p],qHP=s.hp[q];
 const [damageW,pressureW,reserveW,counterW,openW,comboW,riskW,aceW]=params;
 const damageScale=1+Math.max(0,8-pHP)*.1,oppScale=1+Math.max(0,8-qHP)*.1;
 const base=handValue(hand,set);
 let best=-Infinity,bestCard=hand[0],scores=[];
 for(const c of hand){
  const o=s.mat[t][c],v=VAL[c],newFirst=o.t===COUNTER?s.row[0]:(o.t===DODGE||((o.t===DAMAGE||o.t===BLOCK)&&set.lower==="restart")||t===52)?c:s.row[0];
  let score=0;
  if(o.t===COMBO&&o.damage>=qHP)score=10000;
  else if((o.t===DAMAGE||o.t===BLOCK)&&o.damage>=pHP)score=-10000+v*.01;
  else{
   const remainder=hand.filter(x=>x!==c);
   if(o.t===COUNTER)remainder.push(newFirst);
   const reserve=handValue(remainder,set)-base+(o.t===COUNTER?0:1.1);
   score+=reserveW*reserve;
   if(o.t===DAMAGE||o.t===BLOCK)score-=damageW*o.damage*damageScale;
   if(o.t===COMBO)score+=comboW*oppScale;
   if(o.t===COUNTER){
    score-=openW;
    score+=counterW*(cost(newFirst,set)-cost(c,set))*.33;
   }else{
    let pressureCost=table[h][c];
    for(const known of s.known[q]){
     const response=s.mat[c][known];
     let cap=response.t===COMBO?-.65:response.damage+.34*cost(known,set);
     if(response.t===COUNTER)cap=Math.max(-.8,.25*cost(known,set)-.3*cost(newFirst,set));
     pressureCost=Math.min(pressureCost,cap);
    }
    score+=pressureW*pressureCost*oppScale;
    if(!set.aceDodge||v!==1){
     const rewardCost=cost(newFirst,set);
     score-=counterW*counterChance(v,h)*(rewardCost-.8);
    }
    if(o.t===DODGE)score-=aceW*.25;
   }
   // Vulnerability after using a key defence. An unknown draw can help, but
   // cannot repair an empty reserve reliably.
   let top=0,hasAce=false;
   for(const a of remainder){top=Math.max(top,VAL[a]);if(set.aceDodge&&isAce(a))hasAce=true;}
   const gap=hasAce?0:Math.max(0,12-top);
   score-=riskW*gap*.20*damageScale;
   // A counter with a low recovered card is not a free draw.
   if(o.t===COUNTER&&pHP<=6&&!hasAce)score-=riskW*.22*gap;
  }
  if(noise)score+=(random(s)-.5)*noise;
  scores.push([c,score]);
  if(score>best){best=score;bestCard=c;}
 }
 return {bestCard,scores};
}
function ownKnown(g,player){
 const known=new Set();
 for(const e of g.log){if(e.player!==player)continue;known.delete(e.card.suit?SUITS.indexOf(e.card.suit)*13+e.card.value-1:0);if(e.recovered)known.add(SUITS.indexOf(e.recovered.suit)*13+e.recovered.value-1);}
 return [...known];
}
function infoState(g,info,mat){
 return {hands:[null,info.own],known:[info.humanKnown,ownKnown(g,1)],row:info.row,discard:info.discard,hp:info.hp,turn:1,settings:info.settings,mat,handSize:info.handSize,seed:0};
}
function actionList(info){const seen=new Set();return info.own.filter(c=>{const key=info.settings.suitBlock?c:VAL[c];if(seen.has(key))return false;seen.add(key);return true;});}
export function heuristicAI(g,rng=Math.random,params=PRESETS.balance,noise=0){
 const info=publicInformation(g);if(!info.own.length)return null;
 const s=infoState(g,info,rules(info.settings));s.seed=(rng()*4294967296)>>>0;
 return ID(policyScores(s,params,noise).bestCard);
}
function recentEvidence(g){
 const evidence=[];
 let age=0;
 for(let i=g.log.length-1;i>=0&&age<8;i--){
  const e=g.log[i];if(e.player!==0)continue;
  if(["damage","block"].includes(e.type)&&e.damage>0&&e.prior>0){
   const prev=g.log[i-1]?.card;
   evidence.push({age,damage:e.damage,prior:e.prior,suit:prev?SUITS.indexOf(prev.suit):-1,played:e.card.value});
  }
  age++;
 }
 return evidence;
}
function worldWeight(world,info){
 let weight=1;const h=Math.max(1,info.unknownInHand),cards=world.hands[0].slice(info.humanKnown.length);
 for(const e of info.evidence??[]){
  for(let i=0;i<cards.length;i++){
   const c=cards[i];
   // The opponent normally drew after this move: the newest sampled card was
   // not present then. Earlier cards become progressively less certain.
   if(e.age===0&&i===cards.length-1)continue;
   const retained=Math.pow(Math.max(.1,1-1/h),e.age);
   const alt=classify(info.settings,e.prior,e.suit,VAL[c],SUIT[c]);
   const improvement=e.damage-(alt.damagesOpponent?0:alt.damage);
   if(improvement>=1){
    const severity=(info.settings.aceDodge&&isAce(c))?.76:Math.min(.77,improvement*(e.damage>=3?.18:.075));
    weight*=Math.max(.18,1-retained*severity);
   }
  }
 }
 // Mix in an unweighted population: declining a move can be a deliberate
 // sacrifice, and inference must never exclude a legal hidden hand entirely.
 return .16+.84*weight;
}
function evaluation(s){
 if(s.winner!==null)return s.winner===1?1:-1;
 const a=s.hp[1],b=s.hp[0];
 const d=handValue(s.hands[1],s.settings)-handValue(s.hands[0],s.settings);
 let forced=0;
 if(s.row.length)forced=Math.min(...s.hands[s.turn].map(c=>{const o=outcome(s,c);return o.t===COMBO?0:o.damage;}));
 let delta=(a-b)+.9*d+(s.turn===1?-1:1)*Math.min(8,forced)*.75;
 return Math.tanh(delta/(5.5+Math.min(a,b)*.21));
}
function simulate(s,turns,params,noise){
 for(let j=0;j<turns&&s.winner===null;j++){
  const c=policyScores(s,Array.isArray(params[0])?params[s.turn]:params,noise).bestCard;
  if(c===undefined)break;
  apply(s,c);
 }
 return evaluation(s);
}
export function rolloutAI(g,rng=Math.random,options={}){
 const info=publicInformation(g);if(!info.own.length)return null;
 info.ownKnown=ownKnown(g,1);info.evidence=recentEvidence(g);
 const mat=rules(info.settings),view=infoState(g,info,mat);
 const all=actionList(info),win=all.find(c=>{const o=outcome(view,c);return o.t===COMBO&&o.damage>=info.hp[0]});
 if(win!==undefined)return ID(win);
 let moves=all.filter(c=>{const o=outcome(view,c);return o.t===COMBO||o.damage<info.hp[1]});if(!moves.length)moves=all;
 if(moves.length===1)return ID(moves[0]);
 const params=options.params??PRESETS.balance;
 const initial=policyScores(view,params).scores;
 const prior=new Map(initial);
 const scores=moves.map(()=>0);let total=0;
 const samples=options.samples??84,turns=options.turns??12,noise=options.noise??.32;
 const table=pressure(info.settings,mat);
 for(let i=0;i<samples;i++){
  const s=sampled(info,rng,mat);s.table=table;
  const w=options.infer===false?1:worldWeight(s,info);
  total+=w;
  for(let j=0;j<moves.length;j++){
   const z=copy(s);apply(z,moves[j]);
   const val=simulate(z,turns,params,noise);
   scores[j]+=w*val;
  }
 }
 let best=-Infinity,chosen=moves[0];
 for(let j=0;j<moves.length;j++){
  const value=scores[j]/total+(options.prior??.035)*Math.tanh((prior.get(moves[j])??0)/3);
  if(value>best){best=value;chosen=moves[j];}
 }
 return ID(chosen);
}
export {PRESETS};
// Information-set tree search: nodes are keyed by the public action history,
// not by the sampled hidden hands. Each iteration samples a complete possible
// world; choices share statistics only when their public histories agree.
function node(){return {visits:0,edges:new Map()};}
function actionKey(c,settings){return settings.suitBlock?c:VAL[c];}
function dedupeMoves(hand,settings){const seen=new Set();return hand.filter(c=>{const k=actionKey(c,settings);if(seen.has(k))return false;seen.add(k);return true;});}
function immediateSafe(s,actions){
 const win=actions.find(c=>{const o=outcome(s,c);return o.t===COMBO&&o.damage>=s.hp[1-s.turn];});
 if(win!==undefined)return [win];
 const safe=actions.filter(c=>{const o=outcome(s,c);return o.t===COMBO||o.damage<s.hp[s.turn];});
 return safe.length?safe:actions;
}
export function treeAI(g,rng=Math.random,options={}){
 const info=publicInformation(g);if(!info.own.length)return null;
 info.ownKnown=ownKnown(g,1);info.evidence=recentEvidence(g);
 const mat=rules(info.settings),view=infoState(g,info,mat);
 let moves=immediateSafe(view,actionList(info));
 if(options.guard){
  const loss=c=>{const o=outcome(view,c);return o.t===COMBO?0:o.damage;};
  const min=Math.min(...moves.map(loss)),slack=info.hp[1]<=6?1:info.hp[1]<=12?2:3;
  moves=moves.filter(c=>loss(c)<=min+slack);
 }
 if(moves.length===1)return ID(moves[0]);
 const params=options.params??tunedParams(info.settings);
 const root=node(),table=pressure(info.settings,mat);
 const iterations=options.iterations??600,turns=options.turns??22,explore=options.explore??.48;
 const rootScores=new Map(policyScores(view,params).scores);
 for(let i=0;i<iterations;i++){
  const s=sampled(info,rng,mat);s.table=table;
  const weight=options.infer===false?1:worldWeight(s,info);
  const path=[];let cur=root;
  for(let ply=0;ply<12&&s.winner===null;ply++){
   const own=s.turn===1;
   const actions=ply===0?moves:immediateSafe(s,dedupeMoves(s.hands[s.turn],s.settings));
   if(!actions.length)break;
   const priors=ply===0?rootScores:new Map(policyScores(s,params).scores);
   let best=-Infinity,edgeChosen,cChosen;
   for(const c of actions){
    const k=actionKey(c,s.settings);
    let edge=cur.edges.get(k);
    if(!edge){edge={n:0,available:0,sum:0,weight:0,child:node()};cur.edges.set(k,edge);}
    edge.available++;
    const prior=Math.tanh((priors.get(c)??0)/3);
    const estimate=edge.weight?edge.sum/edge.weight*(own?1:-1):0;
    const score=edge.n?estimate+explore*Math.sqrt(Math.log(edge.available+1)/edge.n)+.26*prior/(1+edge.n*.15):3+prior;
    if(score>best){best=score;edgeChosen=edge;cChosen=c;}
   }
   if(!edgeChosen)break;
   path.push([cur,edgeChosen]);apply(s,cChosen);
   cur=edgeChosen.child;
   if(edgeChosen.n===0)break;
  }
  const opponentParams=options.mixed?(i%4===0?PRESETS.rush:i%4===1?PRESETS.reserve:params):params;
  const z=simulate(s,turns,[opponentParams,params],options.noise??.25);
  for(const [n,e] of path){n.visits++;e.n++;e.weight+=weight;e.sum+=z*weight;}
 }
 let best=-Infinity,chosen=moves[0];
 for(const c of moves){
  const edge=root.edges.get(actionKey(c,info.settings));
  if(!edge?.n)continue;
  const score=edge.sum/edge.weight + (options.prior??.05)*Math.tanh((rootScores.get(c)??0)/3) - .15/Math.sqrt(edge.n);
  if(score>best){best=score;chosen=c;}
 }
 return ID(chosen);
}
// Position features for a value model, fitted from self-play. Full hands here
// are from simulated worlds only, never the live opponent's real cards.
function featureVector(s){
 const a=s.hp[1],b=s.hp[0],p=s.turn,q=1-p,sign=p===1?1:-1,t=current(s);
 const f=[a-b,Math.sqrt(a)-Math.sqrt(b),Math.log(a+.5)-Math.log(b+.5)];
 const summarize=h=>{
  let ace=0,buckets=[0,0,0,0],best=0,second=0,total=0,mask=0,suitmask=0;
  for(const c of h){
   const v=VAL[c];if(s.settings.aceDodge&&v===1){ace++;continue;}
   buckets[v>=12?3:v>=9?2:v>=5?1:0]++;
   total+=v;mask|=1<<v;suitmask|=1<<SUIT[c];
   if(v>=best){second=best;best=v;}else if(v>second)second=v;
  }
  let distinct=0;while(mask){distinct++;mask&=mask-1;}
  let suits=0;while(suitmask){suits++;suitmask&=suitmask-1;}
  return [ace,Math.min(1,ace),best,second,total,distinct,suits,...buckets,ace?0:Math.max(0,12-best),ace?0:Math.max(0,9-best)];
 };
 const h1=summarize(s.hands[1]),h0=summarize(s.hands[0]);
 for(let i=0;i<h1.length;i++)f.push(h1[i]-h0[i]);
 const hand=s.hands[p],opp=s.hands[q];
 let minDamage=99,combo=0,canCounter=0,safe=0,bestNet=-99,maxForced=0,immediateWin=0;
 for(const c of hand){
  const o=s.mat[t][c];
  const dam=o.t===COMBO?0:o.damage;
  minDamage=Math.min(minDamage,dam);
  if(dam===0)safe++;
  if(o.t===COMBO){combo++;if(o.damage>=s.hp[q])immediateWin=1;}
  if(o.t===COUNTER)canCounter=1;
  if(dam>=s.hp[p])continue;
  let force=0;
  if(o.t!==COUNTER){
   force=99;
   for(const d of opp){
    const r=s.mat[c][d];force=Math.min(force,r.t===COMBO?-1:r.damage);
   }
   if(!opp.length)force=0;
   maxForced=Math.max(maxForced,force);
  }
  const net=force+(o.t===COMBO?1:0)-dam;
  bestNet=Math.max(bestNet,net);
 }
 f.push(sign,sign*Math.min(12,minDamage),sign*combo,sign*canCounter,sign*safe,
   sign*Math.max(-12,bestNet),sign*maxForced,sign*immediateWin,
   sign*(canCounter&&s.row.length?(cost(s.row[0],s.settings)-1):0),sign*(t===52?1:0));
 return f;
}
export function generateTraining(games=1800,seed=7141,write=console.log){
 let x=seed;const rng=()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
 const configs=Object.values(PRESETS);
 for(let g=0;g<games;g++){
  const settings={combo:!!(g&1),suitBlock:!!(g&2),aceDodge:g%7!==0,lower:g%7===1?"keep":"restart"};
  const handSize=3+g%5,health=[10,15,20,25,30][g%5],mat=rules(settings),deck=shuffle(Array.from({length:52},(_,i)=>i),rng);
  const s={hands:[deck.splice(0,handSize),deck.splice(0,handSize)],known:[[],[]],row:[],discard:[],stock:deck,hp:[health,health],turn:g%2,mat,settings,handSize,table:pressure(settings,mat),seed:(rng()*4294967296)>>>0,winner:null};
  const params=[configs[g%4],configs[Math.floor(g/4)%4]],samples=[];
  for(let m=0;m<350&&s.winner===null;m++){
   if(m%3===0)samples.push(featureVector(s));
   const c=policyScores(s,params[s.turn],g%2?.35:.7).bestCard;
   apply(s,c);
  }
  if(s.winner!==null)for(const features of samples)write(JSON.stringify([s.winner,...features]));
 }
}
const MODEL_COEFS=[-0.038802, 0.824088, 0.358511, 0.359454, 0.070352, 0.011434, 0.022159, 0.051181, -0.005496, -0.004561, -0.096078, -0.106872, -0.089582, -0.066922, 0.001683, -0.045511, -0.168212, 0.140686, -0.005589, -0.031041, 0.035312, 0.276108, -0.155472, 2.872086, 0.072818, 0.147199];
function trainedValue(s){
 if(s.winner!==null)return s.winner===1?1:-1;
 const t=current(s),p=s.turn;
 if(t!==52){
  const h=s.hands[p];
  if(h.some(c=>{const o=s.mat[t][c];return o.t===COMBO&&o.damage>=s.hp[1-p];}))return p===1?.995:-.995;
  if(h.every(c=>{const o=s.mat[t][c];return o.t!==COMBO&&o.damage>=s.hp[p];}))return p===1?-.995:.995;
 }
 const f=featureVector(s);let x=0;
 for(let i=0;i<f.length;i++)x+=f[i]*(MODEL_COEFS[i]||0);
 return Math.tanh(x/2);
}
function orderedMoves(s){
 const moves=immediateSafe(s,dedupeMoves(s.hands[s.turn],s.settings)),t=current(s);
 return moves.map(c=>{const o=s.mat[t][c];return [c,o.t===COMBO?40:o.t===COUNTER?30:o.t===ATTACK||o.t===OPEN?20+VAL[c]/2:o.t===DODGE?25:10-o.damage]}).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
}
function search(s,depth,alpha,beta){
 if(s.winner!==null||depth<=0)return trainedValue(s);
 const actions=orderedMoves(s);
 if(!actions.length)return trainedValue(s);
 if(s.turn===1){
  let best=-Infinity;for(const c of actions){const v=search(apply(copy(s),c),depth-1,alpha,beta);if(v>best)best=v;if(v>alpha)alpha=v;if(alpha>=beta)break;}return best;
 }else{
  let best=Infinity;for(const c of actions){const v=search(apply(copy(s),c),depth-1,alpha,beta);if(v<best)best=v;if(v<beta)beta=v;if(alpha>=beta)break;}return best;
 }
}
export function valueSearchAI(g,rng=Math.random,options={}){
 const info=publicInformation(g);if(!info.own.length)return null;info.ownKnown=ownKnown(g,1);info.evidence=recentEvidence(g);
 const mat=rules(info.settings),view=infoState(g,info,mat),all=immediateSafe(view,actionList(info));
 if(all.length===1)return ID(all[0]);
 let moves=all,scores=moves.map(()=>0),total=0;
 const depth=options.depth??4,samples=options.samples??24,table=pressure(info.settings,mat);
 for(let i=0;i<samples;i++){
  const s=sampled(info,rng,mat);s.table=table;
  const w=options.infer===false?1:worldWeight(s,info);total+=w;
  for(let j=0;j<moves.length;j++){
   const after=apply(copy(s),moves[j]);
   scores[j]+=w*search(after,depth-1,-Infinity,Infinity);
  }
 }
 let best=-Infinity,c=moves[0];
 for(let j=0;j<moves.length;j++){const z=scores[j]/total;if(z>best){best=z;c=moves[j];}}
 return ID(c);
}
export function tunePolicy({generations=4,candidates=25,rounds=64,seed=9813,configOnly=null}={}){
 let x=seed;const rng=()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
 let top=[{w:PRESETS.reserve,s:0},{w:PRESETS.balance,s:0},{w:PRESETS.steady,s:0}];
 let opponents=[PRESETS.reserve,PRESETS.balance,PRESETS.rush,PRESETS.steady];
 function contest(w,op,side,seed,config){
  let u=seed;const r=()=>{u=(Math.imul(u,1664525)+1013904223)>>>0;return u/4294967296;};
  const settings={combo:!!(config&1),suitBlock:!!(config&2),aceDodge:true,lower:"restart"};
  const handSize=5,health=15,mat=rules(settings),deck=shuffle(Array.from({length:52},(_,i)=>i),r);
  const s={hands:[deck.splice(0,handSize),deck.splice(0,handSize)],known:[[],[]],row:[],discard:[],stock:deck,hp:[health,health],turn:config%2,mat,settings,handSize,table:pressure(settings,mat),seed:(r()*4294967296)>>>0,winner:null};
  for(let m=0;m<300&&s.winner===null;m++){
   let c;
   if(s.turn===side)c=policyScores(s,w,.13).bestCard;
   else if(op==="max"){
    const moves=immediateSafe(s,s.hands[s.turn]);c=moves.reduce((a,b)=>VAL[a]>VAL[b]?a:b);
   }else if(op==="greedy"){
    const moves=immediateSafe(s,s.hands[s.turn]);let best=-Infinity;
    for(const k of moves){const o=outcome(s,k),score=o.t===COMBO?10:o.t===COUNTER?4:o.t===DODGE?1:-o.damage+.02*VAL[k];if(score>best){best=score;c=k;}}
   } else c=policyScores(s,op,.17).bestCard;
   apply(s,c);
  }
  return (s.winner===side?1:s.winner===null?.5:0)+.12*(s.hp[side]-s.hp[1-side])/health;
 }
 for(let gen=0;gen<generations;gen++){
  let pop=top.map(x=>x.w);
  for(let j=pop.length;j<candidates;j++){
   const parent=top[j%top.length].w;
   pop.push(parent.map(v=>Math.max(.015,Math.min(5,v*Math.exp((rng()-.5)*(gen===0?2.4:1.5))))));
  }
  const pool=[...opponents,"max","greedy"];
  top=pop.map(w=>{
   let score=0;for(let i=0;i<rounds;i++){
    const k=Math.floor(i/2);
    score+=contest(w,pool[k%pool.length],i%2,143237+gen*8627+k*21331,configOnly??(k%4));
   }
   return {w,s:score/rounds};
  }).sort((a,b)=>b.s-a.s).slice(0,4);
  console.log(JSON.stringify({gen,top}));
  opponents=[PRESETS.reserve,PRESETS.balance,PRESETS.rush,top[0].w,top[1].w,opponents.at(-1)];
 }
 return top[0].w;
}
// Successive elimination allocates expensive deeper search to close calls.
// A paired set of possible worlds is used for every candidate in each stage.
export function adaptiveAI(g,rng=Math.random,options={}){
 const info=publicInformation(g);if(!info.own.length)return null;info.ownKnown=ownKnown(g,1);info.evidence=recentEvidence(g);
 const mat=rules(info.settings),view=infoState(g,info,mat),all=immediateSafe(view,actionList(info));
 if(all.length===1)return ID(all[0]);
 const table=pressure(info.settings,mat), wide=info.handSize>=6, hard=options.hard??false;
 const stages=options.stages??(hard?(wide?[[36,4,3],[32,5,2],[20,6,2]]:[[52,4,3],[40,6,2],[20,7,2]]):(wide?[[32,3,3],[24,5,2]]:[[40,4,3],[28,6,2]]));
 let candidates=all,totals=new Map(all.map(c=>[c,{sum:0,w:0}]));
 const params=options.params??PRESETS.tuned;
 const prior=new Map(policyScores(view,params).scores);
 for(let stage=0;stage<stages.length;stage++){
  const [samples,depth,keep]=stages[stage];
  for(let i=0;i<samples;i++){
   const s=sampled(info,rng,mat);s.table=table;
   const w=worldWeight(s,info);
   for(const c of candidates){
    const after=apply(copy(s),c);
    let z=search(after,depth-1,-Infinity,Infinity);
    if(options.blend!==false){
     const r=simulate(copy(after),stage===0?14:25,params,.2);
     z=.7*z+.3*r;
    }
    const x=totals.get(c),stageWeight=stage===0?.65:stage===1?1.0:1.4;
    x.sum+=z*w*stageWeight;x.w+=w*stageWeight;
   }
  }
  candidates.sort((a,b)=>{
   const x=totals.get(a),y=totals.get(b);
   return y.sum/y.w-x.sum/x.w+.025*(Math.tanh((prior.get(b)??0)/3)-Math.tanh((prior.get(a)??0)/3));
  });
  if(stage<stages.length-1)candidates=candidates.slice(0,Math.max(2,keep));
 }
 return ID(candidates[0]);
}

export {tunedParams};
