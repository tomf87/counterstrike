import {DEFAULTS,createGame,play,chooseAI,outcome,target,first,rank,shortCard,fullCard} from "./engine.mjs?v=0.2";
const $=id=>document.getElementById(id);
const styles={casual:"Casual AI",tactical:"Tactical AI",aggressive:"Aggressive AI",expert:"Expert AI"};
const descriptors={
  casual:"Casual makes more varied, less optimised choices, but tries to avoid a knockout.",
  tactical:"Tactical searches several moves ahead, balancing damage, counters and saving high cards.",
  aggressive:"Aggressive searches ahead with an emphasis on high-pressure attacks.",
  expert:"Expert evaluates more potential hidden hands and looks further ahead to plan its moves."
};
const allowedFields={health:[10,15,20,25,30,40],handSize:[3,4,5,6,7],difficulty:["casual","tactical","aggressive","expert"],starter:["random","you","computer"],lower:["keep","restart"]};
function loadSettings(){
  let saved={};
  try{saved=JSON.parse(localStorage.getItem("counterstrike.settings.v1"))||{};}catch{}
  return Object.fromEntries(Object.entries(DEFAULTS).map(([k,v])=>[k,allowedFields[k].includes(saved[k])?saved[k]:v]));
}
let g, timer, startedAt;
function newFight(settings){
  clearTimeout(timer);
  g=createGame(settings);
  startedAt=new Date().toISOString();
  try{localStorage.setItem("counterstrike.settings.v1",JSON.stringify(settings));}catch{}
  render();
  scheduleAI();
}
function cardFace(c){
  return `<div class="playing-card ${c.colour}" aria-hidden="true"><span class="corner">${rank(c)}<small>${c.symbol}</small></span><span class="card-centre"><b>${rank(c)}</b><span>${c.symbol}</span></span><span class="corner bottom">${rank(c)}<small>${c.symbol}</small></span></div>`;
}
function actionText(o){
  if(o.type==="damage")return {label:"−"+o.damage+" HP",description:"take "+o.damage+" damage"};
  if(o.type==="counter")return {label:"Counter",description:"counter and recover the first card"};
  if(o.type==="attack")return {label:"Attack",description:"increase the attack value"};
  return {label:"Open",description:"start a new exchange"};
}
function actor(p){return p===0?"You":"Computer";}
function pastVerb(p,verb){return p===0?verb:verb+"s";}
function description(e){
  const card=shortCard(e.card);
  if(e.type==="counter")return `${actor(e.player)} ${pastVerb(e.player,"counter")} with ${card}, ${pastVerb(e.player,"recover")} ${shortCard(e.recovered)} and ${pastVerb(e.player,"clear")} the row.`;
  if(e.type==="damage")return `${actor(e.player)} ${pastVerb(e.player,"play")} ${card} and ${pastVerb(e.player,"take")} ${e.damage} damage.`;
  if(e.type==="open")return `${actor(e.player)} ${pastVerb(e.player,"open")} the exchange with ${card}.`;
  return `${actor(e.player)} ${pastVerb(e.player,"play")} ${card}, raising the attack to ${e.card.value}.`;
}
function health(id,who){
  const hp=g.hp[who],max=g.settings.health;
  $(id+"-hp").textContent=hp;$(id+"-max").textContent="/ "+max+" HP";
  $(id+"-bar").style.width=`${hp/max*100}%`;
  const el=$(id+"-health");el.setAttribute("aria-valuemin","0");el.setAttribute("aria-valuemax",max);el.setAttribute("aria-valuenow",hp);
}
function render(){
  health("player",0);health("cpu",1);
  const finished=g.winner!==null, yourTurn=g.turn===0&&!finished;
  $("you-turn").classList.toggle("active",yourTurn);
  $("cpu-turn").classList.toggle("active",!yourTurn&&!finished);
  $("status").classList.toggle("thinking",!yourTurn&&!finished);
  $("status").classList.toggle("finished",finished);
  $("turn-title").textContent=finished?(g.winner===0?"You win!":"Computer wins"):yourTurn?"Your turn":"Computer thinking…";
  const last=g.log.at(-1);
  $("status-text").textContent=last?description(last)+(last.recycled?" Middle cards recycled.":""):yourTurn?"Play any card to open the exchange.":"The computer opens the exchange.";
  $("rematch").hidden=!finished;
  const value=target(g);$("target-value").textContent=value||"—";
  $("sequence-count").textContent=g.row.length===0?"No cards in the row":g.row.length+(g.row.length===1?" card":" cards")+" in the shared row";
  $("reward").textContent="Counter reward: "+(first(g)?shortCard(first(g)):"—");
  $("stock-count").textContent=g.stock.length;$("discard-count").textContent=g.discard.length;
  const row=$("sequence-row");
  row.classList.toggle("empty",!g.row.length);
  if(!g.row.length){
    row.innerHTML=`<div class="empty-message"><div class="empty-slot" aria-hidden="true">+</div><div><strong>Open a new exchange</strong><p>Any card can start the shared row.</p></div></div>`;
  }else{
    row.innerHTML=g.row.map((e,i)=>`<div class="sequence-entry ${i===g.row.length-1?"latest":""}" aria-label="${fullCard(e.card)} played by ${actor(e.player)}${i===0?", counter reward":""}${i===g.row.length-1?", current attack":""}">${cardFace(e.card)}<div class="card-owner p${e.player}">${actor(e.player)}${i===0?" · First":""}</div></div>`).join("");
    requestAnimationFrame(()=>{$("sequence-window").scrollLeft=$("sequence-window").scrollWidth;});
  }
  $("hand-count").textContent="("+g.hands[0].length+")";
  $("hand-instruction").textContent=finished?"Fight complete":yourTurn?"Choose a card to play":"Wait for the computer";
  const cpuHand=$("cpu-hand");
  cpuHand.innerHTML='<span class="card-back" aria-hidden="true"></span>'.repeat(g.hands[1].length);
  cpuHand.setAttribute("aria-label",g.hands[1].length+" hidden cards");
  const hand=[...g.hands[0]].sort((a,b)=>a.value-b.value || a.suit.localeCompare(b.suit));
  $("hand").innerHTML=hand.map((c,i)=>{
    const o=outcome(g,c),a=actionText(o);
    return `<button class="card-button" type="button" data-card="${c.id}" ${yourTurn?"":"disabled"} aria-label="Play ${fullCard(c)}: ${a.description}" title="${fullCard(c)} — ${a.description} (key ${i+1})">${cardFace(c)}<span class="card-action ${o.type}">${a.label}</span></button>`;
  }).join("");
  for(let p=0;p<2;p++){
    $("stat-a"+p).textContent=g.stats[p].attacks;$("stat-c"+p).textContent=g.stats[p].counters;$("stat-d"+p).textContent=g.stats[p].damage;
  }
  $("stat-moves").textContent=g.moves;$("stat-longest").textContent=g.longest;
  $("difficulty-name").textContent=styles[g.settings.difficulty];
  $("setting-health").textContent=g.settings.health;
  $("setting-hand").textContent=g.settings.handSize;
  $("setting-lower").textContent=g.settings.lower==="keep"?"Stays in row":"New row";
  $("fight-log").innerHTML=g.log.length?[...g.log].reverse().map(e=>{
    const type=e.type==="counter"?"Counter":e.type==="damage"?"Take damage":e.type==="open"?"Opening attack":"Attack";
    const detail=e.type==="counter"?`Recovered ${shortCard(e.recovered)} · Row cleared`:e.type==="damage"?`−${e.damage} HP · Attack now ${e.card.value}`:`Attack value ${e.card.value}`;
    return `<div class="log-item"><span class="move-number">${e.move}</span><div class="log-main"><strong class="p${e.player}">${actor(e.player)}</strong> · ${shortCard(e.card)} <span>${type}</span><p class="${e.type==="damage"?"damage-text":e.type==="counter"?"counter-text":""}">${detail}${e.recycled?" · Recycled middle cards":""}</p></div></div>`;
  }).join(""):`<p class="log-empty">Moves, counters and damage will appear here as you play.</p>`;
  $("fight-log").scrollTop=0;
}
function humanPlay(id){
  if(g.turn!==0||g.winner!==null)return;
  const event=play(g,0,id);
  if(!event)return;
  render();scheduleAI();
}
function scheduleAI(){
  clearTimeout(timer);
  if(g.turn!==1||g.winner!==null)return;
  timer=setTimeout(()=>{
    const id=chooseAI(g);
    if(id!==null)play(g,1,id);
    render();
  },650);
}
$("hand").addEventListener("click",e=>{
  const b=e.target.closest("button[data-card]");
  if(b)humanPlay(b.dataset.card);
});
function openSettings(){
  $("starting-health").value=g.settings.health;$("hand-size").value=g.settings.handSize;$("difficulty").value=g.settings.difficulty;$("starter").value=g.settings.starter;$("lower-rule").value=g.settings.lower;
  $("ai-description").textContent=descriptors[g.settings.difficulty];
  $("settings-dialog").showModal();
}
$("new-open").addEventListener("click",openSettings);
$("settings-open").addEventListener("click",openSettings);
$("rematch").addEventListener("click",()=>newFight({...g.settings}));
$("rules-open").addEventListener("click",()=>$("rules-dialog").showModal());
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>$(b.dataset.close).close()));
$("difficulty").addEventListener("change",()=>{$("ai-description").textContent=descriptors[$("difficulty").value];});
$("settings-form").addEventListener("submit",e=>{
  e.preventDefault();
  const s={health:Number($("starting-health").value),handSize:Number($("hand-size").value),difficulty:$("difficulty").value,starter:$("starter").value,lower:$("lower-rule").value};
  $("settings-dialog").close();newFight(s);
});
$("export").addEventListener("click",()=>{
  const report={game:"Counterstrike",version:"0.2",startedAt,exportedAt:new Date().toISOString(),settings:g.settings,firstPlayer:actor(g.starter),winner:g.winner===null?null:actor(g.winner),health:{you:g.hp[0],computer:g.hp[1]},moves:g.moves,longestSequence:g.longest,stats:{you:g.stats[0],computer:g.stats[1]},recycling:g.recycling,log:g.log};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="counterstrike-"+startedAt.replace(/[:.]/g,"-")+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
});
document.addEventListener("keydown",e=>{
  if(document.querySelector("dialog[open]")||e.altKey||e.ctrlKey||e.metaKey||e.repeat||["INPUT","SELECT","TEXTAREA"].includes(e.target.tagName))return;
  if(/^[1-7]$/.test(e.key)){
    const b=$("hand").querySelectorAll("button[data-card]")[Number(e.key)-1];
    if(b&&!b.disabled){e.preventDefault();humanPlay(b.dataset.card);}
  }
});
newFight(loadSettings());
