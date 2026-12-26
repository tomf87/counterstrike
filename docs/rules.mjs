// The live game and AI search use the same rule classifier.
export function classify(settings, previous, previousSuit, value, suit, dodge=false) {
  if(dodge) return settings.aceDodge && previous>0 && value===1
    ? {type:"dodge",damage:0,damagesOpponent:false} : null;
  if(!previous)return {type:"open",damage:0,damagesOpponent:false};
  if(value===previous)return {type:"counter",damage:0,damagesOpponent:false};
  if(value>previous){
    if(settings.precision && value===previous+1)return {type:"precision",damage:1,damagesOpponent:true};
    return {type:"attack",damage:0,damagesOpponent:false};
  }
  const difference=previous-value;
  if(settings.suitBlock && suit===previousSuit)
    return {type:"block",damage:Math.max(0,difference-2),damagesOpponent:false};
  return {type:"damage",damage:difference,damagesOpponent:false};
}
