// Fair information-set policy and stochastic look-ahead. Card identities are
// 0..51. Only publicInformation is carried across the real game boundary.
import {classify} from "./rules.mjs?v=0.7";
import {publicInformation,recoveredCards} from "./ai.mjs?v=0.7";
const SUITS=["spades","hearts","clubs","diamonds"];
const VAL=Array.from({length:52},(_,c)=>c%13+1);
const SUIT=Array.from({length:52},(_,c)=>Math.floor(c/13));
const ID=c=>SUITS[SUIT[c]]+"-"+VAL[c];
function random(s){s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;return s.seed/4294967296;}
function shuffle(a,rng){for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
const isAce=c=>VAL[c]===1;
const OPEN=0,ATTACK=1,COMBO=2,COUNTER=3,DAMAGE=4,BLOCK=5,DODGE=6,REVERSE=7;
const TYPES={open:OPEN,attack:ATTACK,combo:COMBO,counter:COUNTER,damage:DAMAGE,block:BLOCK,dodge:DODGE,reverse:REVERSE};
const cache=new Map();
function rules(settings){
 const key=[settings.combo,settings.suitBlock,settings.aceDodge,settings.reversal].join();
 if(cache.has(key))return cache.get(key);
 const mat=[1,-1].map(direction=>Array.from({length:53},(_,a)=>Array.from({length:52},(_,b)=>{
  const o=classify(settings,a===52?0:VAL[a],a===52?-1:SUIT[a],VAL[b],SUIT[b],direction);return {t:TYPES[o.type],damage:o.damage};
 })));
 cache.set(key,mat);return mat;
}
function current(s){return s.row.at(-1)??52;}
const dirIndex=d=>d===-1?1:0;
function outcome(s,c){return s.mat[dirIndex(s.direction)][current(s)][c];}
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
 if(o.t===COUNTER){const a=s.row.shift();h.push(a);s.known[p].push(a);s.discard.push(...s.row);s.row=[];s.direction=1;}
 else if(o.t===REVERSE)s.direction=-s.direction;
 else if(o.t===DODGE||((o.t===DAMAGE||o.t===BLOCK)&&s.settings.lower==="restart")){
  const offers=s.row.slice(0,-1);s.row=[c];s.direction=1;
  if(s.settings.chainRewards&&o.t!==DODGE&&o.damage>0&&o.damage<s.hp[p]&&offers.length){
   const trade=bestRewardTrade(s.hands[q],offers,s.settings,s.mat,c,1,s.hp[q]);
   if(trade){
    s.hands[q][trade.j]=offers[trade.i];
    s.known[q]=s.known[q].filter(x=>x!==trade.discarded);
    s.known[q].push(trade.taken);s.discard.push(trade.discarded);
    offers.splice(trade.i,1);
   }
  }
  s.discard.push(...offers);
 }
 if(o.t===COMBO){s.hp[q]-=o.damage;if(s.hp[q]<=0){s.winner=p;return s;}}
 if(o.t===DAMAGE||o.t===BLOCK){s.hp[p]-=o.damage;if(s.hp[p]<=0){s.winner=q;return s;}}
 refill(s,p);s.turn=q;return s;
}
function copy(s){return {...s,hands:s.hands.map(h=>h.slice()),known:s.known.map(h=>h.slice()),row:s.row.slice(),discard:s.discard.slice(),stock:s.stock.slice(),hp:s.hp.slice()};}
function sampled(info,rng,mat){
 const cards=shuffle(info.unseen.slice(),rng);
 const human=info.humanKnown.concat(cards.splice(0,info.unknownInHand));
 return {hands:[human,info.own.slice()],known:[info.humanKnown.slice(),(info.ownKnown||[]).slice()],row:info.row.slice(),direction:info.direction??1,discard:info.discard.slice(),stock:cards,hp:info.hp.slice(),turn:1,handSize:info.handSize,settings:info.settings,mat,seed:(rng()*4294967296)>>>0,winner:null};
}
function cost(c,settings){
 const v=settings.reversal?Math.max(VAL[c],14-VAL[c]):VAL[c];
 return settings.aceDodge&&isAce(c)?3.0:0.095*v+.008*v*v;
}
function handValue(hand,settings){
 if(settings.reversal){
  let high=0,low=0,sum=0,ace=0,mask=0,div=0;
  for(const c of hand){
   const v=VAL[c];if(settings.aceDodge&&v===1){ace++;sum+=1.4;continue;}
   high=Math.max(high,v);low=Math.max(low,14-v);
   const edge=Math.max(v,14-v);sum+=.065*edge+.006*edge*edge;
   if(!(mask&(1<<v))){mask|=1<<v;div++;}
  }
  return sum+.17*(high+low)+Math.min(ace,1)*1.8+Math.max(0,ace-1)*.8+div*.06;
 }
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
// A reward is a public one-for-one exchange, not a new draw. Evaluate the
// immediate response to the fresh row, plus the remaining defensive reserve.
function bestRewardTrade(hand,offers,settings,mat,target,direction,hp){
 if(!hand.length||!offers.length)return null;
 const outcomes=mat[dirIndex(direction)][target];
 const value=h=>{
  let min=Infinity,combo=false;
  for(const c of h){const o=outcomes[c];min=Math.min(min,o.t===COMBO?0:o.damage);combo=combo||o.t===COMBO;}
  return handValue(h,settings)-2.4*min-(min>=hp?100:0)+(combo?.35:0);
 };
 let best=value(hand)+.025,trade=null;
 const trial=hand.slice();
 for(let i=0;i<offers.length;i++){
  for(let j=0;j<hand.length;j++){
   trial[j]=offers[i];const score=value(trial);trial[j]=hand[j];
   if(score>best){best=score;trade={i,j,taken:offers[i],discarded:hand[j]};}
  }
 }
 return trade;
}
const code=c=>SUITS.indexOf(c.suit)*13+c.value-1;
export function chooseAIReward(g,who=1){
 const pending=g.pendingReward;
 if(!pending||pending.player!==who)return null;
 const trade=bestRewardTrade(g.hands[who].map(code),pending.cards.map(code),g.settings,rules(g.settings),code(g.row.at(-1).card),g.direction,g.hp[who]);
 return trade?{takeId:ID(trade.taken),discardId:ID(trade.discarded)}:null;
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
 const k=[settings.combo,settings.suitBlock,settings.aceDodge,settings.reversal].join();
 if(!pCache.has(k))pCache.set(k,mat.map(m=>pressureTable(settings,m)));return pCache.get(k);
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
  const o=outcome(s,c),v=VAL[c],newFirst=o.t===COUNTER?s.row[0]:(o.t===DODGE||((o.t===DAMAGE||o.t===BLOCK)&&set.lower==="restart")||t===52)?c:s.row[0];
  const restart=o.t===DODGE||o.t===COUNTER||((o.t===DAMAGE||o.t===BLOCK)&&set.lower==="restart");
  const nextDir=o.t===REVERSE?-s.direction:restart?1:s.direction;
  let score=0;
  if(o.t===COMBO&&o.damage>=qHP)score=10000;
  else if((o.t===DAMAGE||o.t===BLOCK)&&o.damage>=pHP)score=-10000+v*.01;
  else{
   const remainder=hand.filter(x=>x!==c);
   if(o.t===COUNTER)remainder.push(newFirst);
   const reserve=handValue(remainder,set)-base+(o.t===COUNTER?0:1.1);
   score+=reserveW*reserve;
   if(o.t===DAMAGE||o.t===BLOCK){score-=damageW*o.damage*damageScale;if(set.chainRewards&&o.damage>0)score-=.35;}
   if(o.t===COMBO)score+=comboW*oppScale;
   if(o.t===COUNTER){
    score-=openW;
    score+=counterW*(cost(newFirst,set)-cost(c,set))*.33;
   }else{
    let pressureCost=table[dirIndex(nextDir)][h][c];
    for(const known of s.known[q]){
     const response=s.mat[dirIndex(nextDir)][c][known];
     let cap=response.t===COMBO?-.65:response.damage+.34*cost(known,set);
     if(response.t===COUNTER)cap=Math.max(-.8,.25*cost(known,set)-.3*cost(newFirst,set));
     pressureCost=Math.min(pressureCost,cap);
    }
    score+=pressureW*pressureCost*oppScale;
    if(!set.reversal&&(!set.aceDodge||v!==1)){
     const rewardCost=cost(newFirst,set);
     score-=counterW*counterChance(v,h)*(rewardCost-.8);
    }
    if(o.t===DODGE)score-=aceW*.25;
   }
   // Vulnerability after using a key defence. An unknown draw can help, but
   // cannot repair an empty reserve reliably.
   let top=0,bottom=14,hasAce=false;
   for(const a of remainder){top=Math.max(top,VAL[a]);bottom=Math.min(bottom,VAL[a]);if(set.aceDodge&&isAce(a))hasAce=true;}
   const gap=hasAce?0:set.reversal?Math.max(0,12-top, bottom-2)*.75:Math.max(0,12-top);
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
function ownKnown(g,player){return recoveredCards(g,player).map(code);}
function infoState(info,mat){
 return {hands:[null,info.own],known:[info.humanKnown,info.ownKnown],row:info.row,direction:info.direction??1,discard:info.discard,hp:info.hp,turn:1,settings:info.settings,mat,handSize:info.handSize,seed:0};
}
function actionList(info){const seen=new Set();return info.own.filter(c=>{const key=info.settings.suitBlock?c:VAL[c];if(seen.has(key))return false;seen.add(key);return true;});}
function heuristicFromInfo(info,rng,params=PRESETS.balance,noise=0){
 if(!info.own.length)return null;
 const s=infoState(info,rules(info.settings));s.seed=(rng()*4294967296)>>>0;
 return ID(policyScores(s,params,noise).bestCard);
}
function recentEvidence(g){
 const evidence=[];
 let age=0;
 for(let i=g.log.length-1;i>=0&&age<8;i--){
  const e=g.log[i];if(e.player!==0)continue;
  if(["damage","block"].includes(e.type)&&e.damage>0&&e.prior>0){
   const prev=g.log[i-1]?.card;
   evidence.push({age,damage:e.damage,prior:e.prior,suit:e.priorSuit?SUITS.indexOf(e.priorSuit):prev?SUITS.indexOf(prev.suit):-1,direction:e.priorDirection??1,played:e.card.value});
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
   const alt=classify(info.settings,e.prior,e.suit,VAL[c],SUIT[c],e.direction);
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
function treeFromInfo(info,rng,options={}){
 if(!info.own.length)return null;
 const mat=rules(info.settings),view=infoState(info,mat);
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

// Only this serialisable public view crosses the worker boundary.
export function makeAIInformation(g){
  const info=publicInformation(g);
  info.ownKnown=ownKnown(g,1);
  info.evidence=recentEvidence(g);
  return info;
}
export function chooseAIFromInfo(info,rng=Math.random,options={}){
  if(!info.own.length)return null;
  const view=infoState(info,rules(info.settings));
  const moves=immediateSafe(view,actionList(info));
  if(moves.length===1)return ID(moves[0]);
  const level=info.settings.difficulty;
  if(level==="easy"){
    // Make imperfect, but never deliberately suicidal, choices.
    if(rng()<.62)return ID(moves[Math.floor(rng()*moves.length)]);
    return heuristicFromInfo(info,rng,PRESETS.rush,1.3);
  }
  // Medium uses a resource-aware tree search. Hard spends more of its budget
  // on deeper rollouts and wider exploration of hidden possible hands.
  const hard=level==="hard"||level==="expert";
  const base=hard
    ? {params:PRESETS.tuned,iterations:3500,turns:32,prior:.05,mixed:true}
    : {params:PRESETS.tuned,iterations:1000,turns:22,prior:.05};
  return treeFromInfo(info,rng,{...base,...options});
}
