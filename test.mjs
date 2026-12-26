import assert from 'node:assert/strict';
import {createGame,makeDeck,play,chooseAI,outcome} from './docs/engine.mjs';
import {chooseSearchAI,publicInformation} from './docs/ai.mjs';
const deck=makeDeck();
function put(g,who,id){
  const containers=[g.stock,g.discard,g.hands[0],g.hands[1]];
  let found;
  for(const pile of containers){const idx=pile.findIndex(x=>x.id===id);if(idx>=0){found=pile.splice(idx,1)[0];break;}}
  assert(found);
  const old=g.hands[who].pop(); if(old)g.stock.push(old);g.hands[who].push(found);
}
function allCards(g){return [...g.stock,...g.discard,...g.hands.flat(),...g.row.map(e=>e.card)];}
function check(g){assert.equal(allCards(g).length,52);assert.equal(new Set(allCards(g).map(c=>c.id)).size,52);assert(g.hp.every(x=>x>=0));}
let g=createGame({starter:'you'});
put(g,0,'clubs-3');play(g,0,'clubs-3');
put(g,1,'hearts-5');play(g,1,'hearts-5');
put(g,0,'spades-9');play(g,0,'spades-9');
put(g,1,'diamonds-9');const e=play(g,1,'diamonds-9');
assert.equal(e.type,'counter');assert.equal(e.recovered.id,'clubs-3');assert(g.hands[1].some(c=>c.id==='clubs-3'));assert.equal(g.row.length,0);assert.equal(g.hands[1].length,5);check(g);
put(g,0,'clubs-11');play(g,0,'clubs-11');
put(g,1,'spades-7');const d=play(g,1,'spades-7');assert.equal(d.damage,4);assert.equal(g.hp[1],16);assert.equal(g.row.length,2);assert.equal(g.row[0].card.id,'clubs-11');check(g);
g=createGame({starter:'you',lower:'restart'});
put(g,0,'clubs-13');play(g,0,'clubs-13');
put(g,1,'spades-1');play(g,1,'spades-1');assert.equal(g.row.length,1);assert.equal(g.hp[1],8);check(g);
let games=0,total=0;
for(const difficulty of ['casual','tactical','aggressive','expert']){
  for(let i=0;i<60;i++){
    const g=createGame({difficulty,health:[10,20,30,40][i%4],handSize:3+(i%5),lower:i%2?'keep':'restart'});
    for(let t=0;t<900&&g.winner===null;t++){
      const card=g.turn===1?(difficulty==='casual'?chooseAI(g):chooseSearchAI(g,Math.random,{samples:8,depth:3})):g.hands[0][Math.floor(Math.random()*g.hands[0].length)].id;
      const event=play(g,g.turn,card);
      assert(event);check(g);
    }
    assert.notEqual(g.winner,null); games++;total+=g.moves;
  }
}
console.log('Rules assertions passed; '+games+' simulated matches completed ('+Math.round(total/games)+' moves on average). All 52 cards accounted for after every turn.');

// AI receives publicly visible recovered cards, but cannot access the hidden
// cards or stock order. A deterministic random seed must give the same move.
const blindGame=createGame({starter:'computer',difficulty:'expert'});
put(blindGame,1,'clubs-13');play(blindGame,1,'clubs-13');
put(blindGame,0,'spades-13');play(blindGame,0,'spades-13');
assert.deepEqual(publicInformation(blindGame).humanKnown,[13]);
const seeded=(x)=>()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
const expected=chooseAI(blindGame,seeded(42));
const blind={...blindGame,hands:[new Proxy(blindGame.hands[0],{get(target,key){if(key==='length')return target.length;throw new Error('AI inspected the real human hand');}}),blindGame.hands[1]],stock:new Proxy(blindGame.stock,{get(){throw new Error('AI inspected the real stock');}})};
assert.equal(chooseAI(blind,seeded(42)),expected);
assert(blindGame.hands[1].some(c=>c.id===expected));
console.log('Expert AI uses public information only; known counter rewards tracked correctly.');

const critical=createGame({starter:'you',difficulty:'expert'});
put(critical,0,'clubs-13');play(critical,0,'clubs-13');
put(critical,1,'spades-13');critical.hp[1]=1;
const onlySafe=chooseAI(critical,seeded(91));
assert.equal(critical.hands[1].find(c=>c.id===onlySafe).value,13);
console.log('AI avoids immediately lethal moves whenever a safe alternative exists.');
