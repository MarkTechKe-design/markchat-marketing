import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLeadRetry,LEAD_RETRY_KEY} from '../src/lib/lead-retry.ts';
const first='00000000-0000-4000-8000-000000000001',second='00000000-0000-4000-8000-000000000002';
function fixture(){
 const map=new Map();let now=1_800_000_000_000,n=0;
 const store={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const data={name:'Synthetic',email:'qa@example.test',phone:'+254700000000',businessName:'Test',interest:'Product demonstration',transcriptSummary:'Original transcript',sourcePage:'/pricing/',startedAt:now-3000,consent:true,website:''};
 return {data,map,store,clock:()=>now,advance:ms=>now+=ms,reopen:()=>createLeadRetry(()=>store,()=>now,()=>++n===1?first:second)};
}
test('interrupted request and reload retain exact original body and identity',()=>{
 const f=fixture(), original=f.reopen().prepare(f.data);
 const again=f.reopen().prepare({...f.data,sourcePage:'/',transcriptSummary:'',startedAt:f.clock()-2000});
 assert.deepEqual(again,original);assert.equal(again.id,first);
 f.reopen().clear(first);assert.equal(f.map.size,0);assert.equal(f.reopen().prepare(f.data).id,second);
});
test('edited details require explicit discard; no identity replacement',()=>{
 const f=fixture(),r=f.reopen(),firstAttempt=r.prepare(f.data);
 assert.throws(()=>f.reopen().prepare({...f.data,email:'other@example.test'}),/PENDING_REQUEST_CHANGED/);
 assert.deepEqual(r.read(),firstAttempt);assert.throws(()=>r.clear(second));r.clear();
 assert.equal(f.reopen().prepare({...f.data,email:'other@example.test'}).id,second);
});
test('expired or malformed state purged, no automatic network or localStorage',()=>{
 const f=fixture();f.reopen().prepare(f.data);f.advance(30*60*1000);
 assert.equal(f.reopen().read(),null);assert.equal(f.map.size,0);
 f.map.set(LEAD_RETRY_KEY,'not-json');assert.equal(f.reopen().read(),null);assert.equal(f.map.size,0);
});
test('storage refusal and absent consent fail before any request can be made',()=>{
 const f=fixture();const r=createLeadRetry(()=>({...f.store,setItem(){throw Error('blocked');}}),f.clock,()=>first);
 assert.throws(()=>r.prepare(f.data),/blocked/);
 assert.throws(()=>f.reopen().prepare({...f.data,consent:false}),/INVALID_LEAD/);assert.equal(f.map.size,0);
});
