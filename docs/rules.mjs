// The live game and AI search use the same rule classifier.
export function classify(settings, previous, previousSuit, value, suit, direction=1) {
  if(!previous)return {type:"open",damage:0,damagesOpponent:false};
  // Aces automatically dodge an existing attack, including another Ace.
  if(settings.aceDodge && value===1)return {type:"dodge",damage:0,damagesOpponent:false};
  if(value===previous)return {type:settings.reversal?"reverse":"counter",damage:0,damagesOpponent:false};
  const step=(value-previous)*(settings.reversal&&direction===-1?-1:1);
  if(step>0){
    if(settings.combo && step===1)return {type:"combo",damage:1,damagesOpponent:true};
    return {type:"attack",damage:0,damagesOpponent:false};
  }
  const difference=-step;
  if(settings.suitBlock && suit===previousSuit)
    return {type:"block",damage:Math.max(0,difference-2),damagesOpponent:false};
  return {type:"damage",damage:difference,damagesOpponent:false};
}
