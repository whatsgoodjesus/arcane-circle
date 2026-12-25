import { randomUUID } from 'node:crypto';
import { Arc } from './rules.mjs';

// Authoritative world simulation, unchanged from the shared-world design (server/instances.mjs).
// Single writer. All admission, transfer and simulation steps are synchronous, so the actor
// that owns one of these can validate every client input without races.
export class Rejection extends Error {}
function check(ok, code='invalid'){ if(!ok)throw new Rejection(code); }
function shape(value,fields){
  check(value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).every(k=>fields.includes(k)));
}
const integer=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const beacon={x:1.9,z:15};
const slots=[0,-2.2,2.2,-4.45,4.45,-7.6,7.6,-9.8,9.8];
const terrace=[[0,0],[-1.35,-3.4],[2.7,-4.4],...slots.flatMap(x=>[[x,0],[x,2.4],[x,-2.4],[x,-5],[x,-7]])];
function profile(raw,grant){
  shape(raw,['name','cosmeticId','petId','mountId','riding']);
  const {name,cosmeticId,petId,mountId,riding}=raw;
  check(name && Arc.cleanName(name)===name && !!Arc.wizard.decode(cosmeticId),'bad_profile');
  check(typeof petId==='string' && (!petId||Object.hasOwn(Arc.pets,petId)) &&
    typeof mountId==='string' && (!mountId||Object.hasOwn(Arc.mounts,mountId)) &&
    typeof riding==='boolean' && (!riding||mountId),'bad_gear');
  if(grant)check(name===grant.name && (!petId||grant.pets.includes(petId)) &&
    (!mountId||grant.mounts.includes(mountId)),'not_owned');
  return {name,cosmeticId,petId,mountId,riding};
}
function stop(s){
  s.power=0; s.w.boost=0; s.w.running=false;
}
export class Instances {
  constructor(config,{now=()=>performance.now(),requireGrant=false}={}){
    const {stepHz,inputMs,idleMs,graceMs,areas}=config;
    check(integer(stepHz,20,120)&&integer(inputMs,80,500)&&integer(idleMs,1000,30000)&&
      integer(graceMs,0,120000)&&areas.length,'invalid_config');
    this.ms=1000/stepHz; this.inputMs=inputMs; this.idle=idleMs; this.grace=graceMs;
    this.now=now;this.t=now();this.requireGrant=requireGrant;
    this.zones=new Map();this.layouts=new Map();this.sessions=new Map();
    const ids=new Set();
    for(const {id,zones,capacity,copies} of areas){
      check(typeof id==='string'&&/^[a-z0-9-]{1,24}$/.test(id)&&!ids.has(id)&&
        integer(capacity,1,24)&&integer(copies,1,32)&&Array.isArray(zones)&&zones.length,'bad_area');
      ids.add(id);
      const rooms=Array.from({length:copies},(_,i)=>({
        id:id+'-'+(i+1),capacity,members:new Set(),signals:new Map()
      }));
      for(const id of zones){
        check(typeof id==='string'&&Object.hasOwn(Arc.worlds,id)&&!this.zones.has(id),'bad_zone');
        this.zones.set(id,rooms);
        this.layouts.set(id,{...Arc.world(id),mobs:[]});
      }
    }
  }
  eligible(s,id){return this.zones.has(id)&&Arc.unlocked({bosses:s.bosses},id)}
  allocate(s,id){
    const pool=this.zones.get(id);
    const room=pool?.includes(s.room)?s.room:pool?.find(r=>r.members.size<r.capacity);
    if(!room)return false;
    if(s.room)this.detach(s);
    s.room=room;
    s.w={...this.layouts.get(id),profile:{bosses:s.bosses}};
    room.members.add(s);this.spawn(s);
    return true;
  }
  spawn(s,court=false){
    const w=s.w;
    stop(s);
    w.x=0;w.z=court?Arc.hub.z:w.spec.start[1];w.facing=w.yaw=court?Math.PI:0;
    const origin=w.z;
    for(const [x,dz] of court?slots.map(x=>[x,0]):terrace){
      const z=origin+dz;
      if(!Arc.safe(w,x,z)||Arc.nearby(w,x,z).some(([a,b,r])=>Math.hypot(a-x,b-z)<r+.45))continue;
      if([...s.room.members].every(m=>m===s||m.w.id!==w.id||distance(m.w,{x,z})>1.85)){
        w.x=x;w.z=z;break;
      }
    }
  }
  clearCharge(s){s.room.signals.get(s.w.id)?.votes.delete(s.id)}
  detach(s){this.clearCharge(s);s.room.members.delete(s)}
  drop(s){this.detach(s);this.sessions.delete(s.handle)}
  visible(s){return !s.private&&!s.away}
  // Each instance has its own cooperative signal in each zone. No currency or save effects.
  signal(s,pulse=false){
    let b=s.room.signals.get(s.w.id);
    if(!b)s.room.signals.set(s.w.id,b={votes:new Map(),until:0});
    for(const [id,end] of b.votes)if(end<=this.t)b.votes.delete(id);
    const near=this.visible(s)&&distance(s.w,beacon)<=11;
    if(pulse&&near&&b.until<=this.t&&!b.votes.has(s.id)){
      b.votes.set(s.id,this.t+20000);
      if(b.votes.size>=2){b.until=this.t+30000;b.votes.clear()}
    }
    return {...beacon,near,charged:b.votes.has(s.id),count:b.votes.size,
      lit:Math.max(0,Math.ceil((b.until-this.t)/1000))};
  }
  advance(){
    const now=this.now();
    // Limit catch-up after process sleep. Drop stale inputs before any further simulation.
    if(now-this.t>500)this.t=now-this.ms;
    while(this.t+this.ms<=now+1e-7){
      this.t+=this.ms;
      for(const s of this.sessions.values()){
        const age=this.t-s.last;
        if(age>=this.idle+this.grace){this.drop(s);continue}
        if(age>=this.idle&&!s.away){s.away=true;this.clearCharge(s);stop(s)}
        if(!this.visible(s))continue;
        if(age>this.inputMs)stop(s);
        const w=s.w;
        w.ride=s.profile.riding?s.profile.mountId:'';
        const portal=Arc.walk(w,this.ms/1000,0,s.power||Number(w.boost>0));
        if(portal){
          if(!this.eligible(s,portal.to)||!this.allocate(s,portal.to)){
            s.notice=this.zones.has(portal.to)?'full':'solo_area';
            this.spawn(s,true);
          }
          s.revision++;
        }
      }
    }
  }
  available(p,except){
    for(const s of this.sessions.values()){
      if(s!==except)check(!Arc.sameName(p.name,s.profile.name),'name_taken');
    }
  }
  // A trusted host MAY pass an authenticated account grant separately. Never read it from the wire.
  request(msg,grant=null){
    this.advance();
    check(msg?.v===1,'version');
    check(!this.requireGrant||grant,'auth_required');
    if(grant)check(typeof grant.subject==='string'&&grant.subject&&
      Array.isArray(grant.bosses)&&Array.isArray(grant.mounts)&&Array.isArray(grant.pets),'auth_required');
    if(msg.op==='join'){
      shape(msg,['v','op','zone','profile']);
      const p=profile(msg.profile,grant);
      const s={id:randomUUID(),handle:randomUUID(),subject:grant?.subject??null,
        bosses:grant?.bosses.slice()||[],profile:p,last:this.t,seq:0,revision:1,power:0};
      check(this.zones.has(msg.zone),'solo_area');
      check(this.eligible(s,msg.zone),'locked');
      this.available(p);
      if(grant)check(![...this.sessions.values()].some(m=>m.subject===s.subject),'already_here');
      check(this.allocate(s,msg.zone),'full');
      this.sessions.set(s.handle,s);
      return {...this.snapshot(s),handle:s.handle};
    }
    const s=this.sessions.get(msg.handle);
    check(s&&s.subject===(grant?.subject??null),'expired');
    if(msg.op==='leave'){
      shape(msg,['v','op','handle']);this.drop(s);return {v:1,left:true};
    }
    check(msg.op==='sync');
    shape(msg,['v','op','handle','seq','revision','input','profile','private','recall','pulse']);
    check(Number.isSafeInteger(msg.seq)&&msg.seq>s.seq&&msg.seq-s.seq<=1024,'sequence');
    shape(msg.input,['yaw','power','dash']);
    const {yaw,power,dash}=msg.input;
    check(Number.isFinite(yaw)&&Math.abs(yaw)<=Math.PI+.001&&Number.isFinite(power)&&
      power>=0&&power<=1&&typeof dash==='boolean'&&typeof msg.private==='boolean'&&
      [undefined,'court','base'].includes(msg.recall)&&[undefined,true,false].includes(msg.pulse)&&
      Number.isSafeInteger(msg.revision)&&msg.revision>=1&&msg.revision<=s.revision,'input');
    const p=profile(msg.profile===undefined?s.profile:msg.profile,grant);
    this.available(p,s);
    if(grant){
      check(Arc.unlocked(grant,s.w.id),'locked');
      s.w.profile.bosses=s.bosses=grant.bosses.slice();
    }
    s.profile=p;s.seq=msg.seq;s.last=this.t;s.away=false;
    // Inputs for a former zone cannot move or recall the wizard after a transfer.
    if(msg.revision===s.revision){
      s.private=msg.private;
      if(s.private){stop(s);this.clearCharge(s)}
      else if(msg.recall){this.spawn(s,msg.recall==='court');s.revision++}
      else{
        s.w.yaw=yaw;s.power=power;
        if(dash)Arc.dash(s.w);
        if(msg.pulse)this.signal(s,true);
      }
    }
    return this.snapshot(s);
  }
  snapshot(s){
    const describe=m=>({id:m.id,...m.profile,x:m.w.x,z:m.w.z,yaw:m.w.facing,moving:m.w.running});
    const players=this.visible(s)?[...s.room.members].filter(m=>m!==s&&this.visible(m)&&m.w.id===s.w.id).map(describe):[];
    const notice=s.notice||'';s.notice='';
    return {v:1,seq:s.seq,revision:s.revision,zone:s.w.id,instance:s.room.id,
      open:[...this.zones.keys()].filter(id=>this.eligible(s,id)),capacity:s.room.capacity,private:!!s.private,notice,signal:this.signal(s),
      self:{...describe(s),dash:s.w.dash,boost:s.w.boost},players};
  }
}