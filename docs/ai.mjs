// Counterstrike imperfect-information search. All decisions use only the
// computer hand, public cards, public recovery events, and public hand size.
const RANKS = Array.from({length:52},(_,i)=>1+i%13);
const max = a => a.length ? Math.max(...a) : 0;
const distinct = a => [...new Set(a)];
function shuffle(a,rng){
  for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
function recoveredCards(g, player){
  const known=new Map();
  for(const e of g.log){
    if(e.player!==player)continue;
    known.delete(e.card.id);
    if(e.recovered)known.set(e.recovered.id,e.recovered);
  }
  return [...known.values()];
}
export function publicInformation(g){
  const own=g.hands[1].map(c=>c.value);
  const row=g.row.map(e=>e.card.value),discard=g.discard.map(c=>c.value);
  const humanKnown=recoveredCards(g,0).map(c=>c.value);
  const unseen=[...RANKS];
  for(const v of [...own,...row,...discard,...humanKnown]){
    const i=unseen.indexOf(v);
    if(i<0)throw new Error("Invalid public card count");
    unseen.splice(i,1);
  }
  const lastHuman=g.log.findLast(e=>e.player===0);
  return {own,row,discard,humanKnown,unseen,unknownInHand:g.hands[0].length-humanKnown.length,
    hp:[...g.hp],handSize:g.settings.handSize,lower:g.settings.lower,
    lastHuman: lastHuman ? {type:lastHuman.type,played:lastHuman.card.value,prior:lastHuman.prior,damage:lastHuman.damage} : null};
}
function sampleWorld(info,rng){
  const unknown=shuffle([...info.unseen],rng);
  const human=[...info.humanKnown,...unknown.splice(0,info.unknownInHand)];
  return {hands:[human,[...info.own]],row:[...info.row],discard:[...info.discard],
    stock:unknown,hp:[...info.hp],turn:1,handSize:info.handSize,lower:info.lower,
    seed:(rng()*4294967296)>>>0,winner:null};
}
// A visible lower move makes a previously held better response less likely.
// One card could have just been drawn, so never treat this as certain.
function worldWeight(world,info){
  const last=info.lastHuman;
  if(!last||last.type!=="damage")return 1;
  const oldHand=world.hands[0].slice(0,-1);
  let weight=1;
  for(const v of oldHand){
    if(v>=last.prior)weight*=last.damage>=4?.33:last.damage>=2?.55:.76;
    else if(v>last.played)weight*=last.damage>=4?.7:.90;
  }
  return Math.max(.08,weight);
}
function copyWorld(s){
  return {...s,hands:[s.hands[0].slice(),s.hands[1].slice()],row:s.row.slice(),
    discard:s.discard.slice(),stock:s.stock.slice(),hp:s.hp.slice()};
}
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
function move(s,v){
  const p=s.turn,prev=s.row.at(-1)||0;
  s.hands[p].splice(s.hands[p].indexOf(v),1);
  s.row.push(v);
  if(prev===v){
    s.hands[p].push(s.row.shift());
    s.discard.push(...s.row);s.row=[];
  }else if(v<prev){
    s.hp[p]=Math.max(0,s.hp[p]-prev+v);
    if(s.lower==="restart"){s.discard.push(...s.row.slice(0,-1));s.row=[v];}
    if(s.hp[p]===0){s.winner=1-p;return s;}
  }
  replenish(s,p);
  s.turn=1-p;
  return s;
}
function handStrength(hand){
  let largest=0,second=0,total=0,mask=0;
  for(const v of hand){
    if(v>=largest){second=largest;largest=v;}else if(v>second)second=v;
    total+=v*.145+(v>=11?.18:0);
    mask|=1<<v;
  }
  let coverage=0;
  while(mask){coverage++;mask&=mask-1;}
  return total+largest*.36+second*.16+coverage*.13;
}
// Horizon evaluation: health is primary, but a hand that cannot absorb future
// attacks is a liability. Include impending unavoidable damage, the initiative
// when the row clears and the public recovery reward.
function evaluate(s){
  if(s.winner!==null)return s.winner===1?1:-1;
  const p=s.turn,q=1-p, a=max(s.hands[p]), b=max(s.hands[q]);
  const t=s.row.at(-1)||0, sign=p===1?1:-1;
  const forced=Math.max(0,t-a);
  if(forced>=s.hp[p])return -sign*.985;
  const hpDelta=s.hp[1]-s.hp[0];
  const reserveDelta=handStrength(s.hands[1])-handStrength(s.hands[0]);
  let tempo=-forced*.85;
  if(a>0)tempo+=Math.max(0,a-b)*(t===0?.67:.40);
  if(t&&s.hands[p].includes(t))tempo+=Math.max(-.4,(s.row[0]-t)*.10+.20);
  // Scaling by remaining health prioritises converting leads close to a KO.
  const scale=5.2+Math.min(s.hp[0],s.hp[1])*.14;
  return Math.tanh((hpDelta+reserveDelta+sign*tempo)/scale);
}
function ordered(s){
  const t=s.row.at(-1)||0;
  const a=distinct(s.hands[s.turn]);
  a.sort((v,w)=>{
    const priority=x=>x===t?40:x>t?20+x/2:x;
    return priority(w)-priority(v);
  });
  return a;
}
function minimax(s,depth,alpha,beta){
  if(s.winner!==null||depth<=0)return evaluate(s);
  const moves=ordered(s);
  if(moves.length===0)return evaluate(s);
  if(s.turn===1){
    let best=-Infinity;
    for(const v of moves){
      const z=minimax(move(copyWorld(s),v),depth-1,alpha,beta);
      if(z>best)best=z;
      if(best>alpha)alpha=best;
      if(alpha>=beta)break;
    }
    return best;
  }
  let best=Infinity;
  for(const v of moves){
    const z=minimax(move(copyWorld(s),v),depth-1,alpha,beta);
    if(z<best)best=z;
    if(best<beta)beta=best;
    if(alpha>=beta)break;
  }
  return best;
}
export function chooseSearchAI(g,rng=Math.random,options={}){
  const hand=g.hands[1];
  if(!hand.length)return null;
  const info=publicInformation(g);
  const threshold=info.row.at(-1)||0;
  const allValues=distinct(hand.map(c=>c.value));
  const safe=allValues.filter(v=>Math.max(0,threshold-v)<info.hp[1]);
  const values=safe.length?safe:allValues;
  if(values.length===1)return hand.find(c=>c.value===values[0]).id;
  const style=g.settings.difficulty;
  // Keep the search responsive when a playtest uses larger hands.
  const wide=info.handSize>=6;
  const samples=options.samples??(style==="expert"?(wide?36:48):36);
  const depth=options.depth??(style==="expert"?(info.handSize>=7?4:6):4);
  const scores=values.map(()=>0);
  const infer=options.infer??style==="expert";
  const blend=options.blend??(style==="expert"&&depth>=6);
  let totalWeight=0;
  for(let i=0;i<samples;i++){
    const world=sampleWorld(info,rng);
    const weight=infer?worldWeight(world,info):1;
    totalWeight+=weight;
    for(let j=0;j<values.length;j++){
      const after=move(copyWorld(world),values[j]);
      const deep=minimax(after,depth-1,-Infinity,Infinity);
      const result=blend?deep*.58+minimax(after,3,-Infinity,Infinity)*.42:deep;
      scores[j]+=result*weight;
    }
  }
  const t=info.row.at(-1)||0;
  let best=-Infinity,chosen=values[0];
  for(let i=0;i<values.length;i++){
    const v=values[i];let score=scores[i]/totalWeight;
    // Small differentiator for the aggressive persona, not a different rule.
    if(style==="aggressive"&&v>t)score+=v*.002;
    if(score>best){best=score;chosen=v;}
  }
  // If several suits share a rank, prefer a card that the human already knows.
  const publicOwn=new Set(recoveredCards(g,1).map(c=>c.id));
  return hand.find(c=>c.value===chosen&&publicOwn.has(c.id))?.id??hand.find(c=>c.value===chosen).id;
}
