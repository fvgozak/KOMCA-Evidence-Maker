import assert from 'node:assert/strict';
import {authorization,authorizationText,signatureRect,loadSignature} from './report-sign.js';
import {drawForm} from './report-form.js';
const signature={width:400,height:120};
const p={name:'테스트 신고자',singleOriginal:true,category:'순수'}, v={title:'Test',album:'Test'};
function run(auth){const checks=[],images=[],texts=[];const ctx={canvas:{width:1785,height:2523},save(){},restore(){},scale(){},measureText(s){return{width:s.length*(parseFloat(this.font)||15)*0.53}},fillText(...a){texts.push(a)},beginPath(){},moveTo(...a){checks.push(a)},lineTo(){},stroke(){},drawImage(...a){images.push(a)}};drawForm(ctx,p,v,false,'2026-12-03',auth);return {checks,images,texts};}
const empty=run(authorization(false,null));assert.equal(empty.checks.length,3);assert.equal(empty.images.length,0);
const checked=run(authorization(true,null));assert.deepEqual(checked.checks.at(-1),[736,1065]);assert.equal(checked.images.length,0);
const signed=run(authorization(false,signature));assert.equal(signed.checks.length,3);assert.equal(signed.images.length,1);
const auth=authorization(true,signature);for(let i=0;i<3;i++){const both=run(auth);assert.deepEqual(both.checks.at(-1),[736,1065]);assert.deepEqual(both.images[0],[signature,...signatureRect(400,120)]);assert.ok(both.texts.find(t=>t[0]===p.name)[1]<326);}
assert.equal(authorization('true',null).consent,false);assert.ok(authorizationText(auth).includes('PNG 삽입'));for(const [w,h] of [[400,120],[100,800],[1000,10]]){const [x,y,ww,hh]=signatureRect(w,h);assert.ok(x>=326&&y>=1180&&x+ww<=414.000001&&y+hh<=1203.000001);assert.ok(Math.abs(ww/hh-w/h)<1e-6);}
await assert.rejects(loadSignature({name:'test.jpg',size:10}),/PNG/);await assert.rejects(loadSignature({name:'test.png',size:10,arrayBuffer:async()=>new Uint8Array(10).buffer}),/PNG/);
console.log('PASS: explicit consent only, independent signature, batch repetition, aspect fit, invalid PNG rejection, unsigned defaults');
