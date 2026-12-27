import {chooseAIFromInfo} from "./ai-next.mjs?v=0.7";
self.onmessage=({data})=>{
  try{self.postMessage({id:chooseAIFromInfo(data.info)});}
  catch(error){self.postMessage({error:String(error)});}
};
