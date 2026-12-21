import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyPidLine} from '../src/classify-pid.mjs';
test('PID numeric bus route names are classified provisionally',()=>{
 for(const name of ['100','152','177','299','901','915'])assert.equal(classifyPidLine({type:'bus',name}),'urban_bus');
 for(const name of ['300','399','899','951','960'])assert.equal(classifyPidLine({type:'bus',name}),'regional_bus');
 for(const name of ['AE','X25','916','961','',null,'123a','\\d'])assert.equal(classifyPidLine({type:'bus',name}),null);
 assert.equal(classifyPidLine({type:'tram',name:'17'}),'tram');
 assert.equal(classifyPidLine({type:'trolleybus',name:'58'}),'trolleybus');
});
