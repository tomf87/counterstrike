// Imperfect-information search over complete cards, preserving suits when the
// blocking rule is active. The live human hand and stock order are never read.
import {classify} from "./rules.mjs?v=0.3";
const SUITS=["spades","hearts","clubs","diamonds"];
const DECK=Array.from({length:52},(_,i)=>i);
const rank=c=>c%13+1;
const suit=c=>Math.floor(c/13);
const code=c=>SUITS.indexOf(c.suit)*13+c.value-1;
const cardId=c=>SUITS[suit(c)]+"-"+rank(c);
const base=a=>a%52;
const isDodge=a=>a>=52;
const token=a=>cardId(base(a))+(isDodge(a)?":dodge":"");
const maxRank=a=>a.length?Math.max(...a.map(rank)):0;
function shuffle(a,rng){for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function recoveredCards(g,player){
  const known=new Map();
  for(const e of g.log){if(e.player!==player)continue;known.delete(e.card.id);if(e.recovered)known.set(e.recovered.id,e.recovered);}
  return [...known.values()];
}
export function publicInformation(g){
  const own=g.hands[1].map(code),row=g.row.map(e=>code(e.card)),discard=g.discard.map(code);
  const humanKnown=recoveredCards(g,0).map(code);
  const unseen=[...DECK];
  for(const c of [...own,...row,...discard,...humanKnown]){
    const i=unseen.indexOf(c);if(i<0)throw new Error("Invalid public card count");unseen.splice(i,1);
  }
  const lastHuman=g.log.findLast(e=>e.player===0);
  return {own,row,discard,humanKnown,unseen,unknownInHand:g.hands[0].length-humanKnown.length,
    hp:[...g.hp],handSize:g.settings.handSize,settings:{...g.settings},
    lastHuman:lastHuman?{type:lastHuman.type,played:lastHuman.card.value,prior:lastHuman.prior,damage:lastHuman.damage}:null};
}
function sampleWorld(info,rng){
  const unknown=shuffle([...info.unseen],rng);
  const human=[...info.humanKnown,...unknown.splice(0,info.unknownInHand)];
  return {hands:[human,[...info.own]],row:[...info.row],discard:[...info.discard],
    stock:unknown,hp:[...info.hp],turn:1,handSize:info.handSize,settings:info.settings,
    seed:(rng()*4294967296)>>>0,winner:null};
}
function worldWeight(world,info){
  const last=info.lastHuman;
  if(!last||!["damage","block"].includes(last.type)||last.damage===0)return 1;
  const oldHand=world.hands[0].slice(0,-1);let weight=1;
  for(const c of oldHand){
    const v=rank(c);
    if(v>=last.prior)weight*=last.damage>=4?.33:last.damage>=2?.55:.76;
    else if(v>last.played)weight*=last.damage>=4?.7:.90;
  }
  return Math.max(.08,weight);
}
function copyWorld(s){return {...s,hands:[s.hands[0].slice(),s.hands[1].slice()],row:s.row.slice(),discard:s.discard.slice(),stock:s.stock.slice(),hp:s.hp.slice()};}
function nextRandom(s){s.seed=(Math.imul(1664525,s.seed)+1013904223)>>>0;return s.seed/4294967296;}
function replenish(s,p){
  while(s.hands[p].length<s.handSize){
    if(!s.stock.length){
      if(s.discard.length){s.stock=shuffle(s.discard,()=>nextRandom(s));s.discard=[];}
      else if(s.row.length>2)s.stock=shuffle(s.row.splice(1,s.row.length-2),()=>nextRandom(s));
      else break;
    }
    s.hands[p].push(s.stock.pop());
  }
}
function result(s,a){
  const prev=s.row.at(-1),c=base(a);
  return classify(s.settings,prev===undefined?0:rank(prev),prev===undefined?-1:suit(prev),rank(c),suit(c),isDodge(a));
}
function move(s,a){
  const p=s.turn,c=base(a),o=result(s,a);
  s.hands[p].splice(s.hands[p].indexOf(c),1);s.row.push(c);
  if(o.type==="counter"){
    s.hands[p].push(s.row.shift());s.discard.push(...s.row);s.row=[];
  }else if(o.type==="dodge"){s.discard.push(...s.row);s.row=[];}
  else if(o.type==="damage"||o.type==="block"){
    s.hp[p]=Math.max(0,s.hp[p]-o.damage);
    if(s.settings.lower==="restart"){s.discard.push(...s.row.slice(0,-1));s.row=[c];}
    if(s.hp[p]===0){s.winner=1-p;return s;}
  }else if(o.type==="precision"){
    s.hp[1-p]=Math.max(0,s.hp[1-p]-1);
    if(s.hp[1-p]===0){s.winner=p;return s;}
  }
  replenish(s,p);s.turn=1-p;return s;
}
function handStrength(hand,settings){
  let largest=0,second=0,total=0,mask=0,suitMask=0;
  for(const c of hand){
    const v=rank(c);
    if(v>=largest){second=largest;largest=v;}else if(v>second)second=v;
    total+=v*.145+(v>=11?.18:0)+(settings.aceDodge&&v===1?2.0:0);
    mask|=1<<v;suitMask|=1<<suit(c);
  }
  let coverage=0;while(mask){coverage++;mask&=mask-1;}
  let suits=0;while(suitMask){suits++;suitMask&=suitMask-1;}
  return total+largest*.36+second*.16+coverage*.13+(settings.suitBlock?suits*.25:0);
}
function actionsFor(hand,row,settings,preferred=new Set()){
  const seen=new Map(),active=row.length>0;
  for(const c of hand){
    const key=settings.suitBlock?c:rank(c);
    if(!seen.has(key)||preferred.has(c))seen.set(key,c);
  }
  const regular=[...seen.values()];
  return active&&settings.aceDodge?[...regular,...regular.filter(c=>rank(c)===1).map(c=>c+52)]:regular;
}
function evaluate(s){
  if(s.winner!==null)return s.winner===1?1:-1;
  const p=s.turn,q=1-p,a=maxRank(s.hands[p]),b=maxRank(s.hands[q]),prev=s.row.at(-1);
  const t=prev===undefined?0:rank(prev),sign=p===1?1:-1;
  let forced=0,precisionAvailable=false,canCounter=false;
  if(t){
    forced=Infinity;
    for(const c of s.hands[p]){
      const o=result(s,c);
      if(o.type==="precision")precisionAvailable=true;
      if(o.type==="counter")canCounter=true;
      forced=Math.min(forced,o.damagesOpponent?0:o.damage);
      if(s.settings.aceDodge&&rank(c)===1)forced=0;
    }
    if(precisionAvailable&&s.hp[q]===1)return sign*.991;
    if(forced>=s.hp[p])return -sign*.985;
  }
  const hpDelta=s.hp[1]-s.hp[0];
  const reserveDelta=handStrength(s.hands[1],s.settings)-handStrength(s.hands[0],s.settings);
  let tempo=-forced*.85;
  if(a>0)tempo+=Math.max(0,a-b)*(t===0?.67:.40);
  if(canCounter)tempo+=Math.max(-.4,(rank(s.row[0])-t)*.10+.20);
  if(precisionAvailable)tempo+=.65;
  const scale=5.2+Math.min(s.hp[0],s.hp[1])*.14;
  return Math.tanh((hpDelta+reserveDelta+sign*tempo)/scale);
}
function ordered(s){
  const moves=actionsFor(s.hands[s.turn],s.row,s.settings);
  const priority=a=>{
    const o=result(s,a),v=rank(base(a));
    if(o.type==="precision"&&s.hp[1-s.turn]===1)return 80;
    if(o.type==="counter")return 45;
    if(o.type==="precision")return 38+v/2;
    if(o.type==="dodge")return 30;
    if(o.type==="attack"||o.type==="open")return 20+v/2;
    return 14-o.damage;
  };
  return moves.map(a=>[a,priority(a)]).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);
}
function minimax(s,depth,alpha,beta){
  if(s.winner!==null||depth<=0)return evaluate(s);
  const moves=ordered(s);if(!moves.length)return evaluate(s);
  if(s.turn===1){
    let best=-Infinity;
    for(const a of moves){const z=minimax(move(copyWorld(s),a),depth-1,alpha,beta);if(z>best)best=z;if(best>alpha)alpha=best;if(alpha>=beta)break;}
    return best;
  }
  let best=Infinity;
  for(const a of moves){const z=minimax(move(copyWorld(s),a),depth-1,alpha,beta);if(z<best)best=z;if(best<beta)beta=best;if(alpha>=beta)break;}
  return best;
}
export function chooseSearchAI(g,rng=Math.random,options={}){
  if(!g.hands[1].length)return null;
  const info=publicInformation(g),style=g.settings.difficulty;
  const ownPublic=new Set(recoveredCards(g,1).map(code));
  const all=actionsFor(info.own,info.row,info.settings,ownPublic);
  const view={row:info.row,settings:info.settings};
  const winning=all.find(a=>{const o=result(view,a);return o.damagesOpponent&&o.damage>=info.hp[0];});
  if(winning!==undefined)return token(winning);
  const safe=all.filter(a=>{const o=result(view,a);return o.damagesOpponent||o.damage<info.hp[1];});
  const actions=safe.length?safe:all;
  if(actions.length===1)return token(actions[0]);
  const wide=info.handSize>=6,variants=info.settings.suitBlock||info.settings.aceDodge;
  // Extra legal actions can increase the tree size: adapt the sample count.
  const samples=options.samples??(style==="expert"?(variants?(wide?20:36):(wide?36:48)):variants?28:36);
  const depth=options.depth??(style==="expert"?(info.handSize>=7?4:6):4);
  const scores=actions.map(()=>0),infer=options.infer??style==="expert",blend=options.blend??(style==="expert"&&depth>=6);
  let totalWeight=0;
  for(let i=0;i<samples;i++){
    const world=sampleWorld(info,rng),weight=infer?worldWeight(world,info):1;
    totalWeight+=weight;
    for(let j=0;j<actions.length;j++){
      const after=move(copyWorld(world),actions[j]),deep=minimax(after,depth-1,-Infinity,Infinity);
      scores[j]+=(blend?deep*.58+minimax(after,3,-Infinity,Infinity)*.42:deep)*weight;
    }
  }
  let best=-Infinity,chosen=actions[0];
  for(let i=0;i<actions.length;i++){
    const a=actions[i],o=result(view,a);let score=scores[i]/totalWeight;
    if(style==="aggressive"&&["attack","open","precision"].includes(o.type))score+=rank(base(a))*.002;
    if(score>best){best=score;chosen=a;}
  }
  return token(chosen);
}
