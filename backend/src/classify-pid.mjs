// Provisional PID classification; final bus classification requires GTFS evidence.
const direct = new Map(Object.entries({
 metro:'metro',train:'train',tram:'tram',trolleybus:'trolleybus',ferry:'ferry',funicular:'funicular'
}));
export function classifyPidLine(line){
 const type=String(line.type??'').toLowerCase();
 if(direct.has(type))return direct.get(type);
 const name=String(line.name??'').trim();
 if(type!=='bus'||!/^\d+$/.test(name))return null;
 const n=Number(name);
 if((n>=100&&n<=299)||(n>=901&&n<=915))return 'urban_bus';
 if((n>=300&&n<=899)||(n>=951&&n<=960))return 'regional_bus';
 return null;
}
