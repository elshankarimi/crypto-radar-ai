import test from "node:test";
import assert from "node:assert/strict";
import {rankProviders,recordProviderFailure,recordProviderSuccess,resetProviderHealthForTests} from "../src/providerRouter.ts";
const priority=["A","B","C"];
test("provider ranking preserves configured priority without observations",()=>{
 resetProviderHealthForTests();
 assert.deepEqual(rankProviders("spot","direct",priority,1),priority);
});
test("repeated provider failures cool down only that capability and network path",()=>{
 resetProviderHealthForTests();
 for(let i=0;i<4;i++)recordProviderFailure("spot","direct","A",1000+i);
 assert.equal(rankProviders("spot","direct",priority,10_000)[0],"B");
 assert.equal(rankProviders("spot","vpn",priority,10_000)[0],"A");
 assert.equal(rankProviders("candles","direct",priority,10_000)[0],"A");
});
test("old provider observations decay and do not permanently override configured priority",()=>{
 resetProviderHealthForTests();
 for(let i=0;i<12;i++)recordProviderSuccess("candles","vpn","B",80,{quality:1,freshness:1,completeness:1},1000+i);
 assert.equal(rankProviders("candles","vpn",priority,20_000)[0],"B");
 assert.equal(rankProviders("candles","vpn",priority,4*60*60_000)[0],"A");
});
test("provider success clears cooldown and accepts only bounded metric values",()=>{
 resetProviderHealthForTests();
 for(let i=0;i<4;i++)recordProviderFailure("trades","direct","A",i);
 recordProviderSuccess("trades","direct","A",120,{quality:2,freshness:-1,completeness:1},20_000);
 assert.equal(rankProviders("trades","direct",priority,20_001)[0],"A");
});
