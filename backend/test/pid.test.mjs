import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePid,matchGroups} from '../src/pid-parse.mjs';
const group=(...ids)=>({name:'Test',stops:ids.map(id=>({id,lat:50,lon:14,lines:[]}))});
const snapshot=(...stopGroups)=>JSON.stringify({dataFormatVersion:'3',generatedAt:'2026-12-20T04:08:20',stopGroups});
test('counts and validates PID',()=>assert.deepEqual(parsePid(snapshot(group('1','2'))).stats,{groups:1,stops:2,lines:0}));
test('rejects duplicate IDs',()=>assert.throws(()=>parsePid(snapshot(group('1'),group('1'))),/duplicate/));
test('retains group on platform continuity',()=>assert.equal(matchGroups([group('1','2')],[{provider_stop_id:'1',source_group_id:'a'}])[0].id,'a'));
test('split requires review',()=>assert.ok(matchGroups([group('1'),group('2')],[{provider_stop_id:'1',source_group_id:'a'},{provider_stop_id:'2',source_group_id:'a'}]).every(x=>x.review&&!x.id)));
