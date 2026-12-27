import {chooseAIFromInfo,makeAIInformation} from "./ai-next.mjs?v=0.7";
import {classify} from "./rules.mjs?v=0.7";
export const SUITS = [
  { name: "spades", symbol: "♠", colour: "black" },
  { name: "hearts", symbol: "♥", colour: "red" },
  { name: "clubs", symbol: "♣", colour: "black" },
  { name: "diamonds", symbol: "♦", colour: "red" }
];
export const DEFAULTS = { health: 20, handSize: 5, difficulty: "hard", starter: "random", lower: "restart", combo:false, suitBlock:false, aceDodge:true, reversal:false, chainRewards:false };
export const rank = c => ({1:"A",11:"J",12:"Q",13:"K"}[c.value] || String(c.value));
export const shortCard = c => rank(c) + c.symbol;
export const fullCard = c => ({1:"Ace",11:"Jack",12:"Queen",13:"King"}[c.value] || c.value) + " of " + c.suit;
export const makeDeck = () => SUITS.flatMap(s => Array.from({length:13}, (_,i)=>({
  id: s.name+"-"+(i+1), value:i+1, suit:s.name, symbol:s.symbol, colour:s.colour
})));
export function shuffle(cards, rng=Math.random) {
  const a = [...cards];
  for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1)); [a[i],a[j]]=[a[j],a[i]];}
  return a;
}
export function createGame(settings={},rng=Math.random) {
  const o = {...DEFAULTS,...settings};
  if(o.chainRewards)o.lower="restart";
  const deck=shuffle(makeDeck(),rng);
  const hands=[deck.splice(0,o.handSize),deck.splice(0,o.handSize)];
  const turn=o.starter==="you"?0:o.starter==="computer"?1:Math.floor(rng()*2);
  return { settings:o, stock:deck, discard:[], row:[], direction:1, pendingReward:null, hands, hp:[o.health,o.health], turn, starter:turn,
    winner:null, moves:0, longest:0, log:[], recycling:0, stats:[0,1].map(()=>({attacks:0,counters:0,combo:0,blocks:0,dodges:0,damage:0,reversals:0,chainsWon:0,rewards:0})) };
}
export const target = g => g.row.at(-1)?.card.value ?? 0;
export const first = g => g.row[0]?.card ?? null;
export function outcome(g,card) {
  return classify(g.settings,target(g),g.row.at(-1)?.card.suit,card.value,card.suit,g.direction);
}
export function legalMoves(g,who=g.turn) {
  return g.pendingReward?[]:g.hands[who].map(c=>c.id);
}
function refill(g,who,rng) {
  let recycled=0;
  while(g.hands[who].length<g.settings.handSize){
    if(!g.stock.length){
      if(g.discard.length) {g.stock=shuffle(g.discard,rng);g.discard=[];}
      else if(g.row.length>2){
        g.stock=shuffle(g.row.splice(1,g.row.length-2).map(e=>e.card),rng);
        recycled=g.stock.length;
        g.recycling++;
      } else break;
    }
    g.hands[who].push(g.stock.pop());
  }
  return recycled;
}
export function play(g,who,cardId,rng=Math.random) {
  if(g.winner!==null || g.pendingReward || g.turn!==who || typeof cardId!=="string") return null;
  const index=g.hands[who].findIndex(c=>c.id===cardId);
  if(index===-1)return null;
  const card=g.hands[who][index],prior=target(g),priorDirection=g.direction,priorSuit=g.row.at(-1)?.card.suit,result=outcome(g,card);
  if(!result)return null;
  g.hands[who].splice(index,1);
  g.moves++;
  g.row.push({card,player:who,move:g.moves,reversed:result.type==="reverse"});
  if(result.type!=="dodge" && !(g.settings.lower==="restart" && ["damage","block"].includes(result.type)))g.longest=Math.max(g.longest,g.row.length);
  let recovered=null,reward=null;
  let damagedPlayer=null;
  if(result.type==="reverse"){
    g.direction=-g.direction;
    g.stats[who].counters++;g.stats[who].reversals++;
  }else if(result.type==="counter"){
    recovered=g.row.shift().card;
    g.hands[who].push(recovered);
    g.discard.push(...g.row.map(e=>e.card));
    g.row=[];g.direction=1;
    g.stats[who].counters++;
  }else if(result.type==="dodge"){
    // Discard the previous exchange, but the Ace is the first card of the next one.
    const latest=g.row.pop();
    g.discard.push(...g.row.map(e=>e.card));
    g.row=[latest];g.direction=1;
    g.stats[who].dodges++;
  }else if(result.type==="damage"||result.type==="block"){
    damagedPlayer=who;
    if(result.type==="block")g.stats[who].blocks++;
    if(g.settings.lower==="restart"){
      const latest=g.row.pop();
      const cards=g.row.map(e=>e.card);
      g.row=[latest];g.direction=1;
      if(g.settings.chainRewards&&result.damage>0&&cards.length){
        g.stats[1-who].chainsWon++;
        if(result.damage<g.hp[who]){
          g.pendingReward={player:1-who,loser:who,cards,move:g.moves};
          reward={player:1-who,offered:cards.slice(),pending:true,taken:null,discarded:null,skipped:false};
        }else g.discard.push(...cards);
      }else g.discard.push(...cards);
    }
  }else{
    g.stats[who].attacks++;
    if(result.type==="combo"){g.stats[who].combo++;damagedPlayer=1-who;}
  }
  if(damagedPlayer!==null){
    g.hp[damagedPlayer]=Math.max(0,g.hp[damagedPlayer]-result.damage);
    g.stats[1-damagedPlayer].damage+=result.damage;
    if(g.hp[damagedPlayer]===0)g.winner=1-damagedPlayer;
  }
  g.longest=Math.max(g.longest,g.row.length);
  const recycled=g.winner===null&&!g.pendingReward?refill(g,who,rng):0;
  const event={move:g.moves,player:who,card,prior,priorSuit,priorDirection,direction:g.direction,reward,type:result.type,damage:result.damage,damagedPlayer,recovered,hp:[...g.hp],rowLength:g.row.length,recycled};
  g.log.push(event);
  if(g.winner===null)g.turn=1-who;
  return event;
}
// Resolve the public exchange before drawing the losing player's replacement.
// The winning player's hand size and turn do not change.
export function resolveReward(g,who,takeId=null,discardId=null,rng=Math.random){
  const pending=g.pendingReward;
  if(!pending||pending.player!==who||g.winner!==null)return null;
  const skip=takeId===null&&discardId===null;
  const i=pending.cards.findIndex(c=>c.id===takeId),j=g.hands[who].findIndex(c=>c.id===discardId);
  if(!skip&&(i<0||j<0))return null;
  const event=g.log.find(e=>e.move===pending.move);
  if(!skip){
    const taken=pending.cards.splice(i,1)[0],discarded=g.hands[who].splice(j,1,taken)[0];
    g.discard.push(discarded);g.stats[who].rewards++;
    Object.assign(event.reward,{taken,discarded});
  }
  g.discard.push(...pending.cards);
  g.pendingReward=null;
  Object.assign(event.reward,{pending:false,skipped:skip});
  event.recycled=refill(g,pending.loser,rng);
  return event.reward;
}
export function chooseLegacyAI(g,rng=Math.random) {
  const hand=g.hands[1];
  if(!hand.length)return null;
  const style=g.settings.difficulty;
  if(style==="casual" && rng()<0.58){
    const safe=hand.filter(c=>{const o=outcome(g,c);return o.damagesOpponent||o.damage<g.hp[1];});
    const pool=safe.length?safe:hand;
    return pool[Math.floor(rng()*pool.length)].id;
  }
  // Only use public cards and the AI's own hand. Estimate unknown human hands
  // from the remaining rank distribution, not the real hand or draw order.
  const known=new Set([...hand,...g.row.map(e=>e.card),...g.discard].map(c=>c.id));
  const unknown=makeDeck().filter(c=>!known.has(c.id));
  const possibleHands=Array.from({length:72},()=>shuffle(unknown,rng).slice(0,g.hands[0].length));
  const pressure=style==="aggressive"?2.2:1.25;
  const saving=style==="aggressive"?0.08:0.18;
  let top=-Infinity, best=hand[0];
  for(const c of hand){
    const o=outcome(g,c);
    let score=(o.damagesOpponent?o.damage:-o.damage*(g.hp[1]<7?2.7:1.8))-c.value*saving;
    if(!o.damagesOpponent&&o.damage>=g.hp[1])score-=1000;
    if(o.type==="counter"){
      score+=0.65+(first(g)?.value||1)*saving;
    }else{
      const reward=g.row.length && !(["damage","block"].includes(o.type) && g.settings.lower==="restart") && o.type!=="dodge" ? first(g).value : c.value;
      let impact=0;
      for(const h of possibleHands){
        if(h.some(x=>x.value===c.value)) {impact-=0.12+reward*0.035;continue;}
        if(h.some(x=>x.value>c.value))continue;
        const max=Math.max(0,...h.map(x=>x.value));
        const damage=c.value-max;
        impact+=damage+(damage>=g.hp[0]?12:0);
      }
      score+=pressure*impact/possibleHands.length;
      if(o.type==="damage")score-=0.22;
    }
    score+=(rng()-0.5)*0.13;
    if(score>top){top=score;best=c;}
  }
  return best.id;
}

export function chooseAI(g,rng=Math.random,options={}) {
  return g.pendingReward?null:chooseAIFromInfo(makeAIInformation(g),rng,options);
}
