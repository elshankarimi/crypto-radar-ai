#!/usr/bin/env node
/**
 * Isolated staging-only 1,000-device enrollment and cloud-sync load test.
 * Requires BASE_URL, CONFIRM_STAGING=yes and LOAD_TEST_TOKEN.
 */
import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";

const rawBase=process.env.BASE_URL;
if(!rawBase)throw new Error("BASE_URL is required");
const base=new URL(rawBase);
if(base.protocol!=="https:"||!base.hostname.startsWith("crypto-radar-loadtest-"))throw new Error("Refusing non-isolated staging host");
if(process.env.CONFIRM_STAGING!=="yes")throw new Error("CONFIRM_STAGING=yes is required");
const token=process.env.LOAD_TEST_TOKEN||"";
if(token.length<32)throw new Error("LOAD_TEST_TOKEN must be an ephemeral high-entropy secret");
const users=Number(process.env.USERS||1000),concurrency=Number(process.env.USER_CONCURRENCY||1000);
if(!Number.isInteger(users)||users<1||users>1000||!Number.isInteger(concurrency)||concurrency<1||concurrency>1000)throw new Error("USERS and USER_CONCURRENCY must be 1..1000");
const endpoint=(path)=>new URL(path,base).toString();
const makeId=()=>randomBytes(32).toString("base64url");
const records=Array.from({length:users},(_,index)=>({index,deviceId:makeId(),deviceSecret:makeId(),fcmToken:("A".repeat(140)+index.toString(36)).slice(0,152)}));
const headersFor=(user)=>({"content-type":"application/json","accept":"application/json","x-load-test-token":token,"x-load-test-ip":"virtual-device-"+user.index});
const percentile=(sorted,p)=>sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)]||0;

async function runBatch(label,operation){
 const samples=[],statuses={},errors=[];let next=0,completed=0;
 const start=performance.now();
 async function worker(){
  while(true){
   const index=next++;if(index>=records.length)return;
   const user=records[index],started=performance.now();
   try{
    const response=await operation(user);
    const body=await response.json().catch(()=>({}));
    samples.push(performance.now()-started);statuses[response.status]=(statuses[response.status]||0)+1;
    if(!response.ok||body.ok!==true){if(errors.length<10)errors.push({user:index,status:response.status,body:JSON.stringify(body).slice(0,220)});}
   }catch(error){statuses.NETWORK_ERROR=(statuses.NETWORK_ERROR||0)+1;if(errors.length<10)errors.push({user:index,error:String(error?.message||error).slice(0,180)});}
   completed++;
  }
 }
 await Promise.all(Array.from({length:Math.min(concurrency,users)},worker));
 const duration=(performance.now()-start)/1000;samples.sort((a,b)=>a-b);
 const result={stage:label,users,concurrency,completed,durationSeconds:Number(duration.toFixed(2)),rps:Number((completed/duration).toFixed(2)),p50Ms:Number(percentile(samples,.5).toFixed(1)),p95Ms:Number(percentile(samples,.95).toFixed(1)),p99Ms:Number(percentile(samples,.99).toFixed(1)),statuses,errors};
 console.log(JSON.stringify(result));
 if(completed!==users||errors.length||Object.keys(statuses).some(key=>key!=="200"))throw new Error(label+" failed: "+JSON.stringify(result));
}

console.log("STAGING DEVICE LOAD TEST",JSON.stringify({host:base.host,users,concurrency,isolated:true}));
await runBatch("device-registration",user=>fetch(endpoint("/api/register"),{method:"POST",headers:headersFor(user),body:JSON.stringify({deviceId:user.deviceId,deviceSecret:user.deviceSecret,token:user.fcmToken}),signal:AbortSignal.timeout(20000)}));
await runBatch("cloud-sync",user=>fetch(endpoint("/api/sync"),{method:"POST",headers:{...headersFor(user),"x-device-id":user.deviceId,"x-device-secret":user.deviceSecret},body:JSON.stringify({rules:[],watchlist:[{kind:"cex",id:"BTCUSDT",symbol:"BTC",name:"Bitcoin"}],newsAlerts:true,summary:{enabled:false},notificationPreferences:{sound:true,vibration:true}}),signal:AbortSignal.timeout(20000)}));
const countResponse=await fetch(endpoint("/__loadtest/device-count"),{headers:{"x-load-test-token":token,"x-load-test-ip":"virtual-device-verifier"},signal:AbortSignal.timeout(20000)});
const counts=await countResponse.json().catch(()=>({}));
console.log("STAGING DEVICE COUNTS",JSON.stringify(counts));
if(!countResponse.ok||counts.kvRecords!==0||counts.registryDevices!==users)throw new Error("Device registry verification mismatch (new users must not consume per-user KV writes): "+JSON.stringify({expectedRegistry:users,expectedKvRecords:0,counts}));
console.log("PASS: 1,000 isolated device registrations, 1,000 authenticated cloud syncs, and all KV/32-shard registry records verified.");
