import {DEFAULTS,createGame,play,resolveReward,chooseAI,outcome,target,first,rank,shortCard,fullCard} from "./engine.mjs?v=0.7";
import {makeAIInformation,chooseAIReward} from "./ai-next.mjs?v=0.7";
const $=id=>document.getElementById(id);
const styles={easy:"Easy AI",medium:"Medium AI",hard:"Hard AI"};
const descriptors={
  easy:"Easy makes less predictable choices and sometimes misses stronger attacks, but avoids an immediate knockout.",
  medium:"Medium plans ahead, weighing attacks against damage, counters and the cards it saves for later.",
  hard:"Hard explores many more possible hands and future exchanges to find stronger moves, adapting to the public cards."
};
const allowedFields={health:[10,15,20,25,30,40],handSize:[3,4,5,6,7],difficulty:["easy","medium","hard"],starter:["random","you","computer"],lower:["keep","restart"],combo:[true,false],suitBlock:[true,false],aceDodge:[true,false],reversal:[true,false],chainRewards:[true,false]};
function loadSettings(){
  let saved={};
  try{
    const current=localStorage.getItem("counterstrike.settings.v2");
    if(current!==null)saved=JSON.parse(current)||{};
    else{
      // Adopt the new playtest defaults once while retaining other preferences.
      saved={...(JSON.parse(localStorage.getItem("counterstrike.settings.v1"))||{}),lower:DEFAULTS.lower,aceDodge:DEFAULTS.aceDodge};
    }
  }catch{}
  // Preserve the optional rule selection from v0.3.
  if(typeof saved.combo!=="boolean"&&typeof saved.precision==="boolean")saved.combo=saved.precision;
  saved.difficulty=({casual:"easy",tactical:"medium",aggressive:"medium",expert:"hard"})[saved.difficulty]??saved.difficulty;
  return Object.fromEntries(Object.entries(DEFAULTS).map(([k,v])=>[k,allowedFields[k].includes(saved[k])?saved[k]:v]));
}
let g, timer, worker, startedAt, previousMove;
let rewardMove=null,selectedTake=null,selectedDiscard=null;
function stopAI(){
  clearTimeout(timer);
  if(worker){worker.terminate();worker=null;}
}
function newFight(settings){
  stopAI();
  g=createGame(settings);
  previousMove=0;rewardMove=null;selectedTake=selectedDiscard=null;
  if($("reward-dialog").open)$("reward-dialog").close();
  $("status").classList.remove("combo-impact");
  document.querySelectorAll(".fighter").forEach(el=>el.classList.remove("takes-hit"));
  startedAt=new Date().toISOString();
  try{localStorage.setItem("counterstrike.settings.v2",JSON.stringify(settings));}catch{}
  showGame();
}
function cardFace(c){
  return `<div class="playing-card ${c.colour}" aria-hidden="true"><span class="corner">${rank(c)}<small>${c.symbol}</small></span><span class="card-centre"><b>${rank(c)}</b><span>${c.symbol}</span></span><span class="corner bottom">${rank(c)}<small>${c.symbol}</small></span></div>`;
}
function actionText(o){
  if(o.type==="damage")return {label:"−"+o.damage+" HP",description:"take "+o.damage+" damage"};
  if(o.type==="block")return {label:"Block "+(o.damage?"−"+o.damage:"0")+" HP",description:"matching-suit block; take "+o.damage+" damage"};
  if(o.type==="combo")return {label:"Combo",description:"combo attack; deal 1 damage"};
  if(o.type==="dodge")return {label:"Dodge",description:"dodge; take no damage and start a new row at 1"};
  if(o.type==="reverse")return {label:"Reverse "+(g.direction===1?"↓":"↑"),description:"reverse the direction to "+(g.direction===1?"descending":"ascending")+"; keep the chain"};
  if(o.type==="counter")return {label:"Counter",description:"counter and recover the first card"};
  if(o.type==="attack")return {label:"Attack",description:g.direction===-1?"decrease the attack value":"increase the attack value"};
  return {label:"Open",description:"start a new exchange"};
}
function actor(p){return p===0?"You":"Computer";}
function pastVerb(p,verb){return p===0?verb:verb+"s";}
function rewardDescription(e){
  const r=e.reward;
  if(!r)return "";
  if(r.pending)return " "+actor(r.player)+" may claim"+" a chain reward.";
  if(r.skipped)return " "+actor(r.player)+" skipped the chain reward.";
  return " "+actor(r.player)+" exchanged "+shortCard(r.discarded)+" for "+shortCard(r.taken)+".";
}
function description(e){
  const card=shortCard(e.card);
  if(e.type==="reverse")return `${actor(e.player)} ${pastVerb(e.player,"reverse")} the chain with ${card}. Attack direction: ${e.direction===1?"ascending":"descending"}.`;
  if(e.type==="counter")return `${actor(e.player)} ${pastVerb(e.player,"counter")} with ${card}, ${pastVerb(e.player,"recover")} ${shortCard(e.recovered)} and ${pastVerb(e.player,"clear")} the row.`;
  if(e.type==="dodge")return `${actor(e.player)} ${pastVerb(e.player,"dodge")} with ${card}, taking no damage and starting a new row at 1.`;
  if(e.type==="combo")return `${actor(e.player)} ${pastVerb(e.player,"land")} a combo attack with ${card}, dealing 1 damage.`;
  if(e.type==="block")return `${actor(e.player)} ${pastVerb(e.player,"block")} with ${card} and ${pastVerb(e.player,"take")} ${e.damage} damage.`+(g.settings.lower==="restart"?" New row.":"");
  if(e.type==="damage")return `${actor(e.player)} ${pastVerb(e.player,"play")} ${card} and ${pastVerb(e.player,"take")} ${e.damage} damage.`+(g.settings.lower==="restart"?" New row.":"");
  if(e.type==="open")return `${actor(e.player)} ${pastVerb(e.player,"open")} the exchange with ${card}.`;
  return `${actor(e.player)} ${pastVerb(e.player,"play")} ${card}, ${e.direction===-1?"lowering":"raising"} the attack to ${e.card.value}.`;
}
function health(id,who){
  const hp=g.hp[who],max=g.settings.health;
  $(id+"-hp").textContent=hp;$(id+"-max").textContent="/ "+max+" HP";
  $(id+"-bar").style.width=`${hp/max*100}%`;
  const el=$(id+"-health");el.setAttribute("aria-valuemin","0");el.setAttribute("aria-valuemax",max);el.setAttribute("aria-valuenow",hp);
}
function render(){
  health("player",0);health("cpu",1);
  const finished=g.winner!==null, yourTurn=g.turn===0&&!finished&&!g.pendingReward;
  $("you-turn").classList.toggle("active",g.turn===0&&!finished);
  $("cpu-turn").classList.toggle("active",g.turn===1&&!finished);
  $("status").classList.toggle("thinking",g.turn===1&&!finished);
  $("status").classList.toggle("finished",finished);
  $("turn-title").textContent=finished?(g.winner===0?"You win!":"Computer wins"):g.pendingReward?(g.pendingReward.player===0?"Choose your chain reward":"Computer choosing a reward…"):yourTurn?"Your turn":"Computer thinking…";
  const last=g.log.at(-1);
  if(last && last.move!==previousMove){
    previousMove=last.move;
    const animate=(el,cls)=>{el.classList.remove(cls);void el.offsetWidth;el.classList.add(cls);};
    if(last.type==="combo")animate($("status"),"combo-impact");
    if(last.damage>0&&last.damagedPlayer!==undefined&&last.damagedPlayer!==null){
      animate(document.querySelector(last.damagedPlayer===0?".fighter.you":".fighter.cpu"),"takes-hit");
    }
  }
  $("status-text").textContent=last?description(last)+rewardDescription(last)+(last.recycled?" Middle cards recycled.":""):yourTurn?"Play any card to open the exchange.":"The computer opens the exchange.";
  $("rematch").hidden=!finished;
  const value=target(g);$("target-value").textContent=value?(g.settings.suitBlock?String(value)+g.row.at(-1).card.symbol:value):"—";
  $("sequence-count").textContent=g.row.length===0?"No cards in the row":g.row.length+(g.row.length===1?" card":" cards")+" in the shared row";
  $("direction").hidden=!g.settings.reversal;
  $("direction").classList.toggle("down",g.direction===-1);
  $("direction").textContent=g.direction===1?"↑ Ascending · play higher":"↓ Descending · play lower";
  $("reward").textContent=g.settings.reversal?(g.settings.chainRewards?"Win the chain to exchange a card":"Match rank to reverse the chain"):"Counter reward: "+(first(g)?shortCard(first(g)):"—")+(g.settings.chainRewards?" · Chain rewards on":"");
  $("stock-count").textContent=g.stock.length;$("discard-count").textContent=g.discard.length;
  const row=$("sequence-row");
  row.classList.toggle("empty",!g.row.length);
  if(!g.row.length){
    row.innerHTML=`<div class="empty-message"><div class="empty-slot" aria-hidden="true">+</div><div><strong>Open a new exchange</strong><p>Any card can start the shared row.</p></div></div>`;
  }else{
    row.innerHTML=g.row.map((e,i)=>`<div class="sequence-entry ${i===g.row.length-1?"latest":""} ${e.reversed?"reversed":""}" aria-label="${fullCard(e.card)} played by ${actor(e.player)}${i===0&&!g.settings.reversal?", counter reward":""}${i===g.row.length-1?", current attack":""}">${cardFace(e.card)}<div class="card-owner p${e.player}">${actor(e.player)}${e.reversed?" · Reverse":i===0?" · First":""}</div></div>`).join("");
    requestAnimationFrame(()=>{$("sequence-window").scrollLeft=$("sequence-window").scrollWidth;});
  }
  $("hand-count").textContent="("+g.hands[0].length+")";
  $("hand-instruction").textContent=finished?"Fight complete":yourTurn?"Choose a card to play":g.pendingReward?.player===0?"Choose a chain reward":"Wait for the computer";
  const cpuHand=$("cpu-hand");
  cpuHand.innerHTML='<span class="card-back" aria-hidden="true"></span>'.repeat(g.hands[1].length);
  cpuHand.setAttribute("aria-label",g.hands[1].length+" hidden cards");
  const hand=[...g.hands[0]].sort((a,b)=>a.value-b.value || a.suit.localeCompare(b.suit));
  $("hand").innerHTML=hand.map((c,i)=>{
    const o=outcome(g,c),a=actionText(o);
    const normal=`<button class="card-button" type="button" data-card="${c.id}" ${yourTurn?"":"disabled"} aria-label="Play ${fullCard(c)}: ${a.description}" title="${fullCard(c)} — ${a.description} (key ${i+1})">${cardFace(c)}<span class="card-action ${o.type}">${a.label}</span></button>`;
    return `<div class="hand-card">${normal}</div>`;
  }).join("");
  for(let p=0;p<2;p++){
    $("stat-a"+p).textContent=g.stats[p].attacks;$("stat-c"+p).textContent=g.stats[p].counters;$("stat-d"+p).textContent=g.stats[p].damage;$("stat-p"+p).textContent=g.stats[p].combo;$("stat-b"+p).textContent=g.stats[p].blocks;$("stat-e"+p).textContent=g.stats[p].dodges;$("stat-w"+p).textContent=g.stats[p].chainsWon;$("stat-r"+p).textContent=g.stats[p].rewards;
  }
  $("stat-moves").textContent=g.moves;$("stat-longest").textContent=g.longest;
  $("difficulty-name").textContent=styles[g.settings.difficulty];
  $("setting-health").textContent=g.settings.health;
  $("setting-hand").textContent=g.settings.handSize;
  $("setting-lower").textContent=g.settings.lower==="keep"?"Stays in row":"New row";
  for(const [key,id] of [["combo","combo"],["suitBlock","block"],["aceDodge","dodge"]]){
    $("legend-"+id).hidden=!g.settings[key];$("stat-"+id+"-row").hidden=!g.settings[key];
  }
  $("counter-legend-label").textContent=g.settings.reversal?"Reverse":"Counter";
  $("counter-stat-label").textContent=g.settings.reversal?"Reversal counters":"Counters";
  $("stat-chains-row").hidden=$("stat-rewards-row").hidden=!g.settings.chainRewards;
  const active=[["combo","Combo attacks"],["suitBlock","Suit blocks"],["aceDodge","Ace dodges"],["reversal","Reversal counters"],["chainRewards","Chain rewards"]].filter(([key])=>g.settings[key]);
  $("active-rules").innerHTML=active.length?active.map(([,label])=>`<span class="active-rule">${label}</span>`).join(""):'<span class="active-rule classic">No experimental rules</span>';
  $("fight-log").innerHTML=g.log.length?[...g.log].reverse().map(e=>{
    const type=({reverse:"Reversal counter",counter:"Counter",damage:"Take damage",open:"Opening attack",attack:"Attack",combo:"Combo attack",block:"Block",dodge:"Dodge"})[e.type];
    const detail=e.type==="reverse"?(e.direction===1?"↑ Ascending":"↓ Descending")+" · Chain retained":e.type==="counter"?`Recovered ${shortCard(e.recovered)} · Row cleared`:e.type==="dodge"?"No damage · New row at 1":e.type==="combo"?`1 damage dealt · Attack now ${e.card.value}`:e.type==="block"?`${e.damage} damage taken · Attack now ${e.card.value}`:e.type==="damage"?`−${e.damage} HP · Attack now ${e.card.value}`:`Attack value ${e.card.value}`;
    const colour=e.type==="damage"||e.type==="block"&&e.damage?"damage-text":e.type==="reverse"||e.type==="counter"||e.type==="dodge"?"counter-text":"";
    return `<div class="log-item"><span class="move-number">${e.move}</span><div class="log-main"><strong class="p${e.player}">${actor(e.player)}</strong> · ${shortCard(e.card)} <span>${type}</span><p class="${colour}">${detail}${rewardDescription(e)}${e.recycled?" · Recycled middle cards":""}</p></div></div>`;
  }).join(""):`<p class="log-empty">Moves, counters and damage will appear here as you play.</p>`;
  $("fight-log").scrollTop=0;
  renderReward();
}
function renderReward(){
  const dialog=$("reward-dialog"),pending=g.pendingReward;
  if(!pending||pending.player!==0){if(dialog.open)dialog.close();return;}
  if(rewardMove!==pending.move){
    rewardMove=pending.move;selectedTake=selectedDiscard=null;
    const choices=(cards,kind)=>cards.map(c=>`<button type="button" class="reward-choice" data-reward-${kind}="${c.id}" aria-label="${kind==="take"?"Take":"Discard"} ${fullCard(c)}" aria-pressed="false">${cardFace(c)}</button>`).join("");
    $("reward-offers").innerHTML=choices(pending.cards,"take");
    $("reward-hand").innerHTML=choices([...g.hands[0]].sort((a,b)=>a.value-b.value),"discard");
  }
  updateRewardSelections();
  if(!dialog.open)dialog.showModal();
}
function updateRewardSelections(){
  for(const b of $("reward-offers").querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.rewardTake===selectedTake));
  for(const b of $("reward-hand").querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.rewardDiscard===selectedDiscard));
  $("claim-reward").disabled=!(selectedTake&&selectedDiscard);
}
function finishReward(skip){
  if(!g?.pendingReward||g.pendingReward.player!==0||(!skip&&!(selectedTake&&selectedDiscard)))return;
  if(resolveReward(g,0,skip?null:selectedTake,skip?null:selectedDiscard)){
    render();$("turn-title").focus({preventScroll:true});scheduleAI();
  }
}
$("reward-offers").addEventListener("click",e=>{const b=e.target.closest("[data-reward-take]");if(b){selectedTake=selectedTake===b.dataset.rewardTake?null:b.dataset.rewardTake;updateRewardSelections();}});
$("reward-hand").addEventListener("click",e=>{const b=e.target.closest("[data-reward-discard]");if(b){selectedDiscard=selectedDiscard===b.dataset.rewardDiscard?null:b.dataset.rewardDiscard;updateRewardSelections();}});
$("claim-reward").addEventListener("click",()=>finishReward(false));
$("skip-reward").addEventListener("click",()=>finishReward(true));
$("reward-dialog").addEventListener("cancel",e=>e.preventDefault());
function humanPlay(id){
  if(!g||!$("setup-screen").hidden||g.turn!==0||g.winner!==null)return;
  const event=play(g,0,id);
  if(!event)return;
  render();scheduleAI();
}
function scheduleAI(){
  stopAI();
  if(!g||!$("setup-screen").hidden||g.turn!==1||g.winner!==null)return;
  const game=g;
  const active=()=>g===game&&$("setup-screen").hidden&&game.turn===1&&game.winner===null;
  const finish=id=>{
    if(!active())return;
    if(id!==null&&play(game,1,id))render();
  };
  timer=setTimeout(()=>{
    if(!active())return;
    if(game.pendingReward?.player===1){
      const trade=chooseAIReward(game);
      resolveReward(game,1,trade?.takeId??null,trade?.discardId??null);
      render();scheduleAI();return;
    }
    let w;
    try{
      w=new Worker(new URL("./ai-worker.mjs?v=0.7",import.meta.url),{type:"module"});
      worker=w;
      const fallback=()=>{
        if(worker!==w)return;
        w.terminate();worker=null;
        if(active())finish(chooseAI(game));
      };
      w.onmessage=({data})=>{
        if(worker!==w)return;
        if(data.error){fallback();return;}
        w.terminate();worker=null;finish(data.id);
      };
      w.onerror=fallback;
      w.postMessage({info:makeAIInformation(game)});
    }catch{
      if(w)w.terminate();worker=null;
      if(active())finish(chooseAI(game));
    }
  },300);
}
$("hand").addEventListener("click",e=>{
  const b=e.target.closest("button[data-card]");
  if(b)humanPlay(b.dataset.card);
});
function populateSettings(s){
  $("starting-health").value=s.health;$("hand-size").value=s.handSize;$("difficulty").value=s.difficulty;$("starter").value=s.starter;$("lower-rule").value=s.lower;
  $("combo").checked=s.combo;$("suit-block").checked=s.suitBlock;$("ace-dodge").checked=s.aceDodge;$("reversal").checked=s.reversal;$("chain-rewards").checked=s.chainRewards;
  syncChainRule();
  $("ai-description").textContent=descriptors[s.difficulty];
}
function syncChainRule(){
  const on=$("chain-rewards").checked;
  if(on)$("lower-rule").value="restart";
  $("lower-rule").disabled=on;$("reward-note").hidden=!on;
}
$("chain-rewards").addEventListener("change",syncChainRule);
function showGame(){
  $("setup-screen").hidden=true;$("game-screen").hidden=false;$("new-open").hidden=false;
  render();window.scrollTo(0,0);$("turn-title").focus({preventScroll:true});scheduleAI();
}
function openSettings(){
  stopAI();
  populateSettings(g?g.settings:loadSettings());
  $("setup-screen").hidden=false;$("game-screen").hidden=true;$("new-open").hidden=true;
  $("resume").hidden=!g||g.winner!==null;
  window.scrollTo(0,0);$("settings-title").focus({preventScroll:true});
}
$("new-open").addEventListener("click",openSettings);
$("settings-open").addEventListener("click",openSettings);
$("rematch").addEventListener("click",openSettings);
$("resume").addEventListener("click",()=>{if(g)showGame();});
$("defaults").addEventListener("click",()=>populateSettings(DEFAULTS));
$("rules-open").addEventListener("click",()=>$("rules-dialog").showModal());
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>$(b.dataset.close).close()));
$("difficulty").addEventListener("change",()=>{$("ai-description").textContent=descriptors[$("difficulty").value];});
$("settings-form").addEventListener("submit",e=>{
  e.preventDefault();
  const s={health:Number($("starting-health").value),handSize:Number($("hand-size").value),difficulty:$("difficulty").value,starter:$("starter").value,lower:$("lower-rule").value,combo:$("combo").checked,suitBlock:$("suit-block").checked,aceDodge:$("ace-dodge").checked,reversal:$("reversal").checked,chainRewards:$("chain-rewards").checked};
  newFight(s);
});
$("export").addEventListener("click",()=>{
  const report={game:"Counterstrike",version:"0.7",startedAt,exportedAt:new Date().toISOString(),settings:g.settings,firstPlayer:actor(g.starter),winner:g.winner===null?null:actor(g.winner),health:{you:g.hp[0],computer:g.hp[1]},moves:g.moves,longestSequence:g.longest,stats:{you:g.stats[0],computer:g.stats[1]},recycling:g.recycling,log:g.log};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="counterstrike-"+startedAt.replace(/[:.]/g,"-")+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
});
document.addEventListener("keydown",e=>{
  if(!$("setup-screen").hidden||document.querySelector("dialog[open]")||e.altKey||e.ctrlKey||e.metaKey||e.repeat||["INPUT","SELECT","TEXTAREA"].includes(e.target.tagName))return;
  if(/^[1-7]$/.test(e.key)){
    const b=$("hand").querySelectorAll("button.card-button[data-card]")[Number(e.key)-1];
    if(b&&!b.disabled){e.preventDefault();humanPlay(b.dataset.card);}
  }
});
populateSettings(loadSettings());
