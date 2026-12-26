import {tunePolicy} from "./candidates.mjs";
const c=Number(process.argv[2]);
console.log("Final",JSON.stringify(tunePolicy({generations:5,candidates:32,rounds:128,seed:3211+c*127,configOnly:c})));
