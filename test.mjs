import assert from 'node:assert/strict';
import {createGame,makeDeck,play,resolveReward,chooseAI,outcome,legalMoves,target,first,DEFAULTS} from './docs/engine.mjs';
import {publicInformation} from './docs/ai.mjs';
import {makeAIInformation,chooseAIFromInfo,chooseAIReward} from './docs/ai-next.mjs';
const deck=makeDeck();
function put(g,who,id){
  const hand=g.hands[who];
  if(hand.some(c=>c.id===id))return;
  for(const pile of [g.stock,g.discard,g.hands[1-who]]){
    const idx=pile.findIndex(x=>x.id===id);
    if(idx>=0){const old=hand.pop();const found=pile.splice(idx,1,...(old?[old]:[]))[0];hand.push(found);return;}
  }
  assert.fail("Fixture card not available: "+id);
}
function allCards(g){return [...g.stock,...g.discard,...g.hands.flat(),...g.row.map(e=>e.card),...(g.pendingReward?.cards??[])];}
function check(g){assert.equal(allCards(g).length,52);assert.equal(new Set(allCards(g).map(c=>c.id)).size,52);assert(g.hp.every(x=>x>=0));}
assert.equal(DEFAULTS.lower,'restart');assert.equal(DEFAULTS.aceDodge,true);assert.equal(DEFAULTS.reversal,false);assert.equal(DEFAULTS.chainRewards,false);
let g=createGame({starter:'you',lower:'keep',aceDodge:false});
put(g,0,'clubs-3');play(g,0,'clubs-3');
put(g,1,'hearts-5');play(g,1,'hearts-5');
put(g,0,'spades-9');play(g,0,'spades-9');
put(g,1,'diamonds-9');const e=play(g,1,'diamonds-9');
assert.equal(e.type,'counter');assert.equal(e.recovered.id,'clubs-3');assert(g.hands[1].some(c=>c.id==='clubs-3'));assert.equal(g.row.length,0);assert.equal(g.hands[1].length,5);check(g);
put(g,0,'clubs-11');play(g,0,'clubs-11');
put(g,1,'spades-7');const d=play(g,1,'spades-7');assert.equal(d.damage,4);assert.equal(g.hp[1],16);assert.equal(g.row.length,2);assert.equal(g.row[0].card.id,'clubs-11');check(g);
g=createGame({starter:'you',aceDodge:false});
put(g,0,'clubs-13');play(g,0,'clubs-13');
put(g,1,'spades-1');play(g,1,'spades-1');assert.equal(g.row.length,1);assert.equal(g.hp[1],8);check(g);
let games=0,total=0;
for(const difficulty of ['easy','medium','hard']){
  for(let i=0;i<80;i++){
    const g=createGame({difficulty,health:[10,20,30,40][i%4],handSize:3+(i%5),lower:i%2?'keep':'restart',aceDodge:false});
    for(let t=0;t<900&&g.winner===null;t++){
      const card=g.turn===1?(chooseAI(g,Math.random,{iterations:30,turns:10})):g.hands[0][Math.floor(Math.random()*g.hands[0].length)].id;
      const event=play(g,g.turn,card);
      assert(event);check(g);
    }
    assert.notEqual(g.winner,null); games++;total+=g.moves;
  }
}
console.log('Rules assertions passed; '+games+' simulated matches completed ('+Math.round(total/games)+' moves on average). All 52 cards accounted for after every turn.');

// AI receives publicly visible recovered cards, but cannot access the hidden
// cards or stock order. A deterministic random seed must give the same move.
const blindGame=createGame({starter:'computer',difficulty:'hard'});
put(blindGame,1,'clubs-13');play(blindGame,1,'clubs-13');
put(blindGame,0,'spades-13');play(blindGame,0,'spades-13');
assert.deepEqual(publicInformation(blindGame).humanKnown,[38]);
const seeded=(x)=>()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
const blind={...blindGame,hands:[new Proxy(blindGame.hands[0],{get(target,key){if(key==='length')return target.length;throw new Error('AI inspected the real human hand');}}),blindGame.hands[1]],stock:new Proxy(blindGame.stock,{get(){throw new Error('AI inspected the real stock');}})};
for(const difficulty of ['easy','medium','hard']){
  blindGame.settings.difficulty=difficulty;
  const expected=chooseAI(blindGame,seeded(42));
  assert.equal(chooseAI(blind,seeded(42)),expected);
  assert.equal(chooseAIFromInfo(structuredClone(makeAIInformation(blind)),seeded(42)),expected);
  assert(blindGame.hands[1].some(c=>c.id===expected));
}
console.log('All difficulty levels use public information only; worker input and known counter rewards verified.');

const critical=createGame({starter:'you',difficulty:'hard',aceDodge:false});
put(critical,0,'clubs-13');play(critical,0,'clubs-13');
put(critical,1,'spades-13');critical.hp[1]=1;
const onlySafe=chooseAI(critical,seeded(91));
assert.equal(critical.hands[1].find(c=>c.id===onlySafe).value,13);
console.log('AI avoids immediately lethal moves whenever a safe alternative exists.');

// Explicit edge cases for all three experimental rules.
const scenario=(settings,a,b)=>{const h=createGame({starter:'you',...settings});put(h,0,a);play(h,0,a);put(h,1,b);return h;};
let h=scenario({combo:true},'clubs-6','hearts-7');
let r=play(h,1,'hearts-7');assert.equal(r.type,'combo');assert.equal(r.damage,1);assert.equal(r.damagedPlayer,0);assert.deepEqual(h.hp,[19,20]);assert.equal(h.stats[1].combo,1);check(h);
h=scenario({combo:true},'clubs-6','hearts-7');h.hp[0]=1;
r=play(h,1,'hearts-7');assert.equal(h.winner,1);assert.equal(h.hp[0],0);check(h);
h=scenario({combo:false},'clubs-6','hearts-7');r=play(h,1,'hearts-7');assert.equal(r.type,'attack');assert.deepEqual(h.hp,[20,20]);
h=createGame({starter:'you',combo:true});put(h,0,'clubs-1');r=play(h,0,'clubs-1');assert.equal(r.type,'open');assert.deepEqual(h.hp,[20,20]);check(h);
h=scenario({suitBlock:true,lower:'keep'},'hearts-12','hearts-8');r=play(h,1,'hearts-8');assert.equal(r.type,'block');assert.equal(r.damage,2);assert.equal(h.hp[1],18);assert.equal(h.row.length,2);assert.equal(h.stats[1].blocks,1);check(h);
h=scenario({suitBlock:true},'hearts-12','hearts-11');r=play(h,1,'hearts-11');assert.equal(r.damage,0);assert.equal(h.hp[1],20);check(h);
h=scenario({suitBlock:true},'hearts-12','clubs-8');r=play(h,1,'clubs-8');assert.equal(r.type,'damage');assert.equal(r.damage,4);check(h);
h=scenario({suitBlock:false},'hearts-12','hearts-8');r=play(h,1,'hearts-8');assert.equal(r.type,'damage');assert.equal(r.damage,4);
h=scenario({suitBlock:true,lower:'restart'},'hearts-12','hearts-8');r=play(h,1,'hearts-8');assert.equal(h.row.length,1);assert.equal(h.row[0].card.id,'hearts-8');check(h);
// Dodging is automatic and retains the Ace as a rank-1 opening card.
for(const lower of ['keep','restart']){
  h=scenario({aceDodge:true,lower},'clubs-13','hearts-1');
  assert(legalMoves(h).includes('hearts-1'));
  assert.equal(legalMoves(h).length,h.hands[1].length);
  assert.equal(outcome(h,h.hands[1].find(c=>c.id==='hearts-1')).type,'dodge');
  assert.equal(play(h,1,'hearts-1:dodge'),null); // separate actions removed
  r=play(h,1,'hearts-1');
  assert.equal(r.type,'dodge');assert.equal(r.recovered,null);
  assert.deepEqual(h.hp,[20,20]);assert.equal(h.row.length,1);
  assert.equal(h.row[0].card.id,'hearts-1');
  assert.equal(target(h),1);assert.equal(first(h).id,'hearts-1');
  assert.equal(h.hands[1].length,5);assert.equal(h.turn,0);
  assert.equal(h.stats[1].dodges,1);assert(h.discard.some(c=>c.id==='clubs-13'));
  assert(!h.discard.some(c=>c.id==='hearts-1'));assert.equal(h.longest,1);check(h);
}
h=createGame({starter:'you',combo:true});put(h,0,'clubs-3');play(h,0,'clubs-3');put(h,1,'hearts-8');play(h,1,'hearts-8');put(h,0,'clubs-1');r=play(h,0,'clubs-1');
assert.equal(r.type,'dodge');assert.equal(h.row.length,1);assert(h.discard.some(c=>c.id==='clubs-3'));assert(h.discard.some(c=>c.id==='hearts-8'));assert.equal(h.longest,2);check(h);
put(h,1,'spades-2');r=play(h,1,'spades-2');assert.equal(r.type,'combo');assert.equal(r.prior,1);assert.equal(h.hp[0],19);check(h);
put(h,0,'hearts-2');r=play(h,0,'hearts-2');assert.equal(r.type,'counter');assert.equal(r.recovered.id,'clubs-1');check(h);
// Aces are ordinary rank-1 cards when the toggle is disabled.
h=scenario({aceDodge:false},'clubs-13','hearts-1');r=play(h,1,'hearts-1');assert.equal(r.type,'damage');assert.equal(h.hp[1],8);assert.equal(target(h),1);check(h);
h=scenario({aceDodge:false},'clubs-1','hearts-1');r=play(h,1,'hearts-1');assert.equal(r.type,'counter');assert.equal(r.recovered.id,'clubs-1');check(h);
// Opening Aces are not dodges. A second Ace dodges rather than counters.
h=scenario({aceDodge:true},'clubs-1','hearts-1');assert.equal(h.log[0].type,'open');r=play(h,1,'hearts-1');assert.equal(r.type,'dodge');assert.equal(r.recovered,null);assert.equal(first(h).id,'hearts-1');assert.equal(h.stats[1].counters,0);assert.deepEqual(h.hp,[20,20]);check(h);
h=scenario({aceDodge:true,handSize:3},'clubs-13','hearts-1');
h.stock.push(...h.hands[1]);h.hands[1]=[];
for(const id of ['hearts-1','clubs-2','spades-3']){
  const index=h.stock.findIndex(c=>c.id===id);
  if(index<0){const other=h.hands[0].findIndex(c=>c.id===id);assert(other>=0);const card=h.hands[0].splice(other,1,h.stock.pop())[0];h.hands[1].push(card);}
  else h.hands[1].push(h.stock.splice(index,1)[0]);
}
h.hp[1]=1;assert.equal(chooseAI(h,seeded(17)),'hearts-1');check(h);
h=scenario({combo:true},'spades-7','hearts-8');h.hp[0]=1;const lethal=chooseAI(h,seeded(29));assert.equal(outcome(h,h.hands[1].find(c=>c.id===lethal)).type,'combo');check(h);
console.log('Validated combo damage and knockout, matching-suit reduction and zero-damage blocks, automatic Ace dodges, rank-1 follow-ups and toggle-off behaviour, and AI tactical use.');
// Reversal counters preserve a single shared row, and flip at every match.
function move(g,id){put(g,g.turn,id);const e=play(g,g.turn,id,seeded(g.moves+3));assert(e);check(g);return e;}
h=createGame({starter:'you',reversal:true,combo:true,aceDodge:false});
for(const id of ['clubs-3','hearts-6','spades-8','diamonds-9'])move(h,id);
r=move(h,'hearts-9');assert.equal(r.type,'reverse');assert.equal(h.direction,-1);assert.equal(h.row.length,5);assert.equal(r.recovered,null);
r=move(h,'clubs-8');assert.equal(r.type,'combo');assert.equal(r.damage,1);assert.equal(r.damagedPlayer,0);
r=move(h,'diamonds-4');assert.equal(r.type,'attack');
r=move(h,'hearts-4');assert.equal(r.type,'reverse');assert.equal(h.direction,1);assert.equal(h.row.length,8);
r=move(h,'spades-5');assert.equal(r.type,'combo');
for(const lower of ['restart','keep']){
  h=createGame({starter:'you',reversal:true,aceDodge:false,suitBlock:true,lower});
  move(h,'clubs-7');move(h,'hearts-7');r=move(h,'hearts-11');
  assert.equal(r.type,'block');assert.equal(r.damage,2);assert.equal(h.direction,lower==='restart'?1:-1);
  assert.equal(h.row.length,lower==='restart'?1:3);
}
for(const aceDodge of [true,false]){
  h=createGame({starter:'you',reversal:true,aceDodge,combo:true});
  move(h,'clubs-2');move(h,'hearts-2');r=move(h,'spades-1');
  assert.equal(r.type,aceDodge?'dodge':'combo');assert.equal(h.direction,aceDodge?1:-1);assert.equal(target(h),1);
}
// Reward remains available until the winner exchanges a card or skips.
h=createGame({starter:'you',chainRewards:true,reversal:true,lower:'keep',aceDodge:false});
assert.equal(h.settings.lower,'restart');
move(h,'clubs-3');move(h,'hearts-9');move(h,'diamonds-9');move(h,'spades-6');
r=move(h,'clubs-10');assert.equal(r.damage,4);assert.equal(h.direction,1);
assert.equal(h.pendingReward.player,1);assert.equal(h.pendingReward.cards.length,4);
assert.equal(h.hands[0].length,4);assert.equal(h.hands[1].length,5);assert.equal(legalMoves(h).length,0);
assert.equal(play(h,1,h.hands[1][0].id),null);assert.equal(chooseAI(h),null);
const tradeOut=h.hands[1][0].id;
assert.equal(resolveReward(h,0,'hearts-9',tradeOut),null);
assert.equal(resolveReward(h,1,'clubs-10',tradeOut),null);
assert.equal(resolveReward(h,1,'hearts-9',null),null);
assert.equal(resolveReward(h,1,'hearts-9',tradeOut,seeded(55)).taken.id,'hearts-9');
assert.equal(h.pendingReward,null);assert(h.hands[1].some(c=>c.id==='hearts-9'));
assert(!h.hands[1].some(c=>c.id===tradeOut));assert.equal(h.hands[0].length,5);assert.equal(h.hands[1].length,5);assert.equal(h.turn,1);
assert.equal(h.stats[1].chainsWon,1);assert.equal(h.stats[1].rewards,1);assert.equal(r.reward.pending,false);assert.equal(r.reward.offered.length,4);check(h);
// Public information recognises a human reward, then removes it when played.
h=createGame({starter:'you',chainRewards:true,aceDodge:false});
move(h,'clubs-13');r=move(h,'spades-8');
const removed=h.hands[0][0].id;
resolveReward(h,0,'clubs-13',removed,seeded(12));assert.deepEqual(publicInformation(h).humanKnown,[38]);check(h);
r=play(h,0,'clubs-13',seeded(13));assert.equal(r.type,'attack');assert.equal(publicInformation(h).humanKnown.length,0);check(h);
h=createGame({starter:'you',chainRewards:true,aceDodge:false});
move(h,'hearts-13');r=move(h,'clubs-6');assert(h.pendingReward);
assert(resolveReward(h,0,null,null,seeded(16)).skipped);assert.equal(h.stats[0].rewards,0);check(h);
// Other resets and knockout don't offer a reward; classic counters persist.
h=scenario({chainRewards:true,suitBlock:true},'hearts-12','hearts-11');r=play(h,1,'hearts-11');assert.equal(r.damage,0);assert.equal(h.pendingReward,null);check(h);
h=scenario({chainRewards:true,aceDodge:true},'hearts-12','clubs-1');r=play(h,1,'clubs-1');assert.equal(h.pendingReward,null);check(h);
h=scenario({chainRewards:true},'hearts-12','clubs-12');r=play(h,1,'clubs-12');assert.equal(r.type,'counter');assert.equal(r.recovered.id,'hearts-12');assert.equal(h.pendingReward,null);check(h);
h=scenario({chainRewards:true},'hearts-12','clubs-3');h.hp[1]=1;r=play(h,1,'clubs-3');assert.equal(h.winner,0);assert.equal(h.pendingReward,null);check(h);
h=scenario({chainRewards:true,combo:true},'hearts-6','clubs-7');r=play(h,1,'clubs-7');assert.equal(r.type,'combo');assert.equal(h.pendingReward,null);check(h);
// Reward choice only reads the winning hand and public row/cards.
h=createGame({starter:'computer',chainRewards:true,aceDodge:false});
move(h,'clubs-13');move(h,'hearts-3');
const rewardBlind={...h,hands:[new Proxy(h.hands[0],{get(){throw Error('hidden hand read');}}),h.hands[1]],stock:new Proxy(h.stock,{get(){throw Error('stock read');}})};
assert.deepEqual(chooseAIReward(rewardBlind),chooseAIReward(h));
let trade=chooseAIReward(h);resolveReward(h,1,trade?.takeId??null,trade?.discardId??null);check(h);
console.log('Reversal direction, combos, suit blocks, Ace precedence, public reward choices, swap/skip, no extra cards and reward eligibility verified.');
let variantGames=0,counts={combo:0,block:0,dodge:0,reverse:0,rewards:0};
for(let mask=0;mask<32;mask++){
  for(let i=0;i<12;i++){
    const difficulty=['easy','medium','hard'][i%3];
    const game=createGame({difficulty,health:[10,20,30][i%3],handSize:3+(i%5),lower:i%2?'keep':'restart',combo:!!(mask&1),suitBlock:!!(mask&2),aceDodge:!!(mask&4),reversal:!!(mask&8),chainRewards:!!(mask&16)},seeded(mask*500+i+7));
    const rng=seeded(1000+mask*31+i);
    for(let t=0;t<900&&game.winner===null;t++){
      const moves=legalMoves(game,game.turn);
      const id=game.turn===1?(chooseAI(game,rng,{iterations:30,turns:10})):moves[Math.floor(rng()*moves.length)];
      assert(moves.includes(id),"AI must choose a legal move");
      const event=play(game,game.turn,id,rng);assert(event);check(game);
      if(event.type in counts)counts[event.type]++;
      if(event.type==="reverse"){assert(game.settings.reversal);assert.equal(event.direction,-event.priorDirection);}
      if(game.pendingReward){
        assert(event.damage>0);assert.equal(game.turn,game.pendingReward.player);assert.equal(legalMoves(game).length,0);
        const picked=chooseAIReward(game,game.turn);
        assert(resolveReward(game,game.turn,picked?.takeId??null,picked?.discardId??null,rng));
        if(picked)counts.rewards++;
        check(game);
      }
      if(event.type==="combo")assert(game.settings.combo);
      if(event.type==="block")assert(game.settings.suitBlock);
      if(event.type==="dodge"){assert(game.settings.aceDodge);assert.equal(event.damage,0);assert.equal(event.recovered,null);assert.equal(game.row.length,1);assert.equal(target(game),1);assert.equal(game.row[0].card.id,event.card.id);}
      if(event.prior>0&&game.settings.aceDodge&&event.card.value===1)assert.equal(event.type,"dodge");
      assert.equal(legalMoves(game).length,game.hands[game.turn].length);
    }
    assert.notEqual(game.winner,null);variantGames++;
  }
}
console.log(`${variantGames} matches across all 32 rule combinations completed with intact decks; experimental actions: ${JSON.stringify(counts)}.`);
