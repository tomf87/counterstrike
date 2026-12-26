import {tunePolicy} from "./candidates.mjs";
console.log("Final",JSON.stringify(tunePolicy({generations:6,candidates:36,rounds:96})));
