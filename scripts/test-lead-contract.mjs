import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/leads.ts';
const origin='http://127.0.0.1:14321', id='00000000-0000-4000-8000-000000000001', persistedId='00000000-0000-4000-8000-000000000002';
const lead={name:'Synthetic',email:'qa@example.test',phone:'+254700000000',businessName:'',interest:'Demo',monthlyVolume:'',transcriptSummary:'',sourcePage:'/demo',startedAt:Date.now()-2000,consent:true,website:''};
let attempts=0;
const env={CMS_LEAD_SERVICE:{fetch:(url,init)=>globalThis.fetch(url,init)},CMS_LEAD_TRANSPORT:'private-staging',CMS_API_BASE_URL:'http://cms-runtime:4100',CMS_SERVICE_TOKEN:'mc_lead_'+'a'.repeat(64),RATE_HASH_SECRET:'b'.repeat(64),MARKCHAT_RATE_DB:{prepare:()=>({bind:()=>({first:async()=>({attempts:++attempts})})})}};
function request(body=lead,environment=env){return onRequestPost({env:environment,request:new Request(origin+'/api/leads',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'127.0.0.1','Idempotency-Key':id},body:JSON.stringify(body)})});}
test('Worker validates, rate limits and returns only confirmed persistence',async()=>{
 const original=globalThis.fetch;let calls=0;let status=201;
 globalThis.fetch=async(url,init)=>{
  calls++;assert.equal(url,'http://cms-runtime:4100/api/internal/cms/leads');assert.equal(init.redirect,'manual');assert.equal(init.headers['Idempotency-Key'],id);
  return Response.json({success:true,persisted:true,id:persistedId,duplicate:status===200},{status});
 };
 try{
  assert.equal((await request({...lead,website:'bot'})).status,400);
  assert.equal((await request({...lead,phone:'bad'})).status,400);
  assert.equal(calls,0);
  let r=await request();assert.equal(r.status,201);assert.equal((await r.json()).id,persistedId);
  status=200;r=await request();assert.equal(r.status,200);assert.equal((await r.json()).duplicate,true);
  assert.equal((await request(lead,{...env,CMS_API_BASE_URL:'https://untrusted.example'})).status,502);
  assert.equal((await request(lead,{...env,CMS_LEAD_SERVICE:undefined})).status,502);
  // Start a fresh synthetic rate window for failure and rate assertions.
  attempts=5;
  globalThis.fetch=async()=>{throw Error('database offline');};
  assert.equal((await request()).status,502);
  assert.equal((await request()).status,429);
 }finally{globalThis.fetch=original;}
});
