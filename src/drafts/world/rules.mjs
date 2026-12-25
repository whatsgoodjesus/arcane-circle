// Extracted Expedition simulation, SHA-256 29e5ddc1c5eb35ea56046f94fe8176573ce336d9ae7afa6f3c53510a59350b9c

/* ArcaneCircle • wizard appearance v1. Protocol values are palette indices, never arbitrary text, CSS, textures, model paths or player statistics. */ 'use strict'; const ACWizard=(()=>{ const types=[ {name:'Stormcaller',short:'Storm',role:'Burst',icon:'bolt',gem:0x72ecff, skills:[ {title:'Chain spark',slots:[2],detail:'Bolt, Nova and Lance arc for 10 extra damage. A lone enemy takes both hits.'}, {title:'Updraft',slots:[1],detail:'Use your second summon slot to recover 1 mana.'} ]},
    {name:'Dawnkeeper',short:'Dawn',role:'Protection',icon:'ward',gem:0xffbd54, skills:[ {title:'Sunwall',slots:[3],detail:'Ward, Prism and Echo last 1.2 seconds longer.'}, {title:'First light',slots:[4],detail:'All healing cards also shield your side for 1.5 seconds.'} ]}, {name:'Wildbinder',short:'Wild',role:'Summoning',icon:'wisp',gem:0x65ffad, skills:[ {title:'Oakheart',slots:[0,1],detail:'Each of your summons enters with 14 extra health.'},
        {title:'Regrowth',slots:[0,1],detail:'Every summon restores up to 12 of your wizard’s health.'} ]} ]; const robes=[ ['Sapphire',0x304ad1,0x191954,0x26c8e1],['Garnet',0xb31940,0x4f1336,0xff6742], ['Jade',0x0f917e,0x103e42,0x65e28c],['Amethyst',0x842cc1,0x391359,0xe288ff], ['Pearl',0xffedc6,0x515875,0xb4ebff],['Obsidian',0x242135,0x0d1125,0xe59c40] ]; const swatches={ robe:['Robe',robes],
    skin:['Skin',[['Porcelain',0xffd7bb],['Honey',0xe5ab76],['Amber',0xc78156],['Bronze',0x9f5d3f],['Umber',0x723c30],['Mahogany',0x4e2b26]]], hair:['Hair',[['Night',0x211925],['Chestnut',0x6a372c],['Copper',0xe46736],['Flax',0xffce72],['Silver',0xe3e1ef],['Orchid',0xa34cff]]] }; const shapes={ hat:['Headwear',['Star hat','Sun crown','Uncovered']], cut:['Hairstyle',['Swept','Braids','Curls']], face:['Face',['Clean','Spectacles','Beard']] };
  const fields=['type','robe','skin','hair','hat','cut','face']; const lengths=fields.map(k=>k==='type'?types.length:(swatches[k]||shapes[k])[1].length); function decode(code){ if(typeof code!=='string'||!/^wiz1[0-9]{7}$/.test(code))return null; const result={}; for(const [i,k] of fields.entries()){ const n=Number(code[i+4]);if(n>=lengths[i])return null; result[k]=n; } return result; } function encode(v){
    if(!v||!fields.every((k,i)=>Number.isInteger(v[k])&&v[k]>=0&&v[k]<lengths[i]))return ''; return 'wiz1'+fields.map(k=>v[k]).join(''); } function roll(old=null,rand=Math.random){ const v={type:old?.type??0}; for(let i=1;i<fields.length;i++)v[fields[i]]=Math.floor(rand()*lengths[i]); if(old&&encode(v)===encode(old))v.robe=(v.robe+1)%robes.length; return v; } function appearance(v){ if(!v)return null; const [,coat,dark,trim]=robes[v.robe];
    return {...v,coat,dark,trim,gem:types[v.type].gem,flesh:swatches.skin[1][v.skin][1],locks:swatches.hair[1][v.hair][1]}; } const forCode=code=>appearance(decode(code)); function skills(type,slot){return types[type]?.skills.filter(s=>s.slots.includes(slot))||[]} return {types,swatches,shapes,encode,decode,roll,appearance,forCode,skills}; })(); if(typeof module!=='undefined')module.exports=ACWizard;

/* All names, spells, enemies, numbers and rewards are replaceable blockout content.
   Pure simulation, no browser or renderer dependencies. Units are metres and seconds. */
'use strict';
const Arc = (() => {
  const wizard=ACWizard; // defined above in this module; no external fallback
  // Provisional island roster. Materials and signature attacks are shared by
  // each island's packs. Its one crowned leader holds the next seal.
  const order=['reach','vale','rime','lotus','dune','luna','grove','wind'];
  const rosters=[
    ['Starfall Reach','Willow Hearth','Star Keep','castle',0x307d6d,0x72eddb,0x758fdf,'bloom','Mira',
      ['Comet Drake','Dawn Kite','Orbit Hart','Astral Watch'],'Asterion','hart',0x356b9e,'star',1.7,'A star ward blocks hits for 1.2s after each surge.'],
    ['Ember Vale','Hearthwatch','Fire Crown','volcano',0x914550,0xff8f44,0xed6559,'spire','Rhea',
      ['Coal Familiar','Pyre Kite','Cinder Hart','Basalt Giant'],'Sun Eater','boss',0xa33137,'ember',1.93,'Each unblocked surge drains health from your party.'],
    ['Rimeglass','Frost Lodge','Ice Needles','ice',0x95bcd2,0x7ffaff,0x4888b6,'spire','Eira',
      ['Rime Wyrm','Floe Tern','Hoarfrost Elk','Glacier Guard'],'Fjord Keeper','guard',0x408acc,'frost',2.14,'An unblocked surge freezes summon attacks for 1.4s.'],
    ['Lotus Hollow','Petal House','World Tree','tree',0x477e79,0xff8ac3,0xc675af,'bloom','Sora',
      ['Thorn Adder','Rose Finch','Lotus Buck','Briar Keeper'],'Vine Matron','wisp',0xad4886,'pet',1.64,'Surges restore 14 health to each surviving enemy.'],
    ['Aureate Sands','Oasis Camp','Sun Steps','steps',0xd79f60,0xffd056,0xcd7542,'spire','Suri',
      ['Dune Viper','Sun Ibis','Oasis Oryx','Ochre Idol'],'Gilt Oracle','guard',0xb6792a,'comet',2.29,'Surges send a second comet. Keep your ward for its impact.'],
    ['Violet Moon','Dusk Inn','Twin Moons','moon',0x59497f,0xc09bff,0x534596,'cap','Vesper',
      ['Night Coil','Veil Raven','Dusk Stag','Moon Knight'],'Umbra Coil','boss',0x723baf,'nova',2.04,'An unblocked surge steals up to 1 mana.'],
    ['Mosslight','Fern Haven','Bellcap Giant','fungus',0x507740,0x9cec6f,0x539d89,'cap','Fern',
      ['Moss Drake','Spore Lark','Lichen Deer','Rootwalker'],'Old Mycel','hart',0x448046,'pet',1.82,'Surges grant every surviving minion 12 extra health.'],
    ['Windspire','Kite Rest','Sky Sails','mill',0x699e72,0xffae73,0x5295cc,'pine','Eli',
      ['Cloud Serpent','Storm Roc','Gale Runner','Tempest Hull'],'Zephyr Rex','wisp',0x35618f,'bolt',1.49,'Rapid bolts and a surge every 6 seconds after the first.']
  ];
  const natives=[ ['Orrery Ray','ray','Orbit','orbit','Two targets','Fires at the front and the wizard even when your wizard stands alone.'], ['Furnace Crab','forge','Stoke','stoke','Front + ward','Fires at your front line and raises a 0.7s shield.'], ['Tundra Mammoth','tusk','Rime stomp','stomp','Summons','Hits all summons, or you if alone. Stalls unguarded summons for 0.55s.'], ['Orchid Dancer','orchid','Bloom veil','bloom','Weakest ally','Raises a 1s ward and fires at your weakest summon, or you if alone.'], ['Glass Cobra','cobra','Glass dart','dart','Wizard','A pair of glass darts bypass your guards.'], ['Lunar Wraith','wraith','Nightfall','night','Mana + ally','Drains half an unguarded mana point and hunts your weakest summon, or you if alone.'], ['Mossback Elder','elder','Barkskin','root','Foe ward','Raises a 0.75s ward and fires a thorn at your front line.'], ['Sky Seraph','seraph','Gale blades','blades','Front','A fast blade against the front. Next direct card in 1.18s.'] ]; function native(m,i){ const [name,form]=natives[i]; Object.assign(m,{name,form,native:true,xp:m.xp+12,hp:m.hp+[2,13,19,2,4,1,15,0][i],sight:[21,17,14,18,19,20,15,22][i],run:[4.38,3.72,3.5,4.15,4.23,4.25,3.65,4.61][i]}); } const mounts={ hart:{name:'Briar stag',price:65,bonus:.45,art:'hart',detail:'A long-striding stag with velvet antlers.'}, shell:{name:'Reef walker',price:48,bonus:.35,art:'shell',detail:'Ride a sturdy shellback.'}, sail:{name:'Sun skiff',price:110,bonus:.55,art:'sail',detail:'A floating sunwood glider. Follows solid ground.'} }; const rides=d=>Array.isArray(d?.acMountsV1)?d.acMountsV1.filter(k=>typeof k==='string'&&Object.hasOwn(mounts,k)):[]; const mount=d=>rides(d).includes(d?.acRideV1)?d.acRideV1:''; function saddle(d,id,buy=false){ if(!Object.hasOwn(mounts,id))return false; const has=rides(d).includes(id),price=mounts[id].price; if(buy){ if(has||!valid(d.coins)||d.coins<price)return false; d.coins-=price;d.acMountsV1=[...rides(d),id]; }else if(!has)return false; d.acRideV1=id;d.acRidingV1=true;return true; } function ride(d){ if(!mount(d))return false; d.acRidingV1=!d.acRidingV1;return true; } const cleanName=s=>typeof s==='string'&&/^[A-Za-z][A-Za-z0-9_]{2,15}$/.test(s.trim())?s.trim():''; const sameName=(a,b)=>!!a&&!!b&&a.toLowerCase()===b.toLowerCase(); function podiums(players){ const sorted=players.slice().sort((a,b)=>String(a.seat).localeCompare(String(b.seat),'en')).slice(0,7); return sorted.map((p,n)=>{ const side=n%2?1:-1,row=n>>1; return {p,side,row,x:-7.5+row*2.33,z:side*(3.09+row*.31)}; }); } const alternates=[ {id:'shell',name:'Shell',unlock:2,cost:5,cd:5.8,hp:104,hit:9,range:1.82,speed:3.05,rate:1.5,detail:'104 HP sentinel. Intercepts enemy fire and strikes for 9.'}, {id:'moth',name:'Moth',unlock:1,cost:3,cd:4.4,hp:33,hit:10,range:7.8,speed:3.6,rate:1.05,detail:'33 HP. Hunts the weakest minion for 15, then the leader for 10.'}, {id:'lance',name:'Lance',unlock:0,cost:3,cd:3.1,detail:'Pierce the line. Deal 26 directly to the enemy leader, ignoring guards.'}, {id:'echo',name:'Echo',unlock:3,cost:2,cd:7,detail:'Guard your side for 1.5s. Return the first blocked hit to the leader, up to 18.'}, {id:'salve',name:'Salve',unlock:0,cost:2,cd:7,detail:'Heal the ally missing the most HP for 44. Includes you. Ties favor you.'}, {id:'mute',name:'Mute',unlock:4,cost:2,cd:6,detail:'Hit the leader for 11 and delay its next direct card by 2.4s. Calls and surges keep their timers.'} ]; const aimLabels={guard:'Guard',wisp:'Shot',bolt:'Front',ward:'Allies',mend:'Allies',snare:'Front',prism:'Allies',rose:'Allies',nova:'Foes',frost:'Foes',hart:'Melee',shell:'Guard',moth:'Hunt',lance:'Lead',echo:'Allies',salve:'Heal',mute:'Lead'}; function choices(data,n){ const out=[spells[n],alternates[n]]; for(const k of data.owned||[])if(goods[k]?.slot===n)out.push({...spells[n],...goods[k],id:k}); return out; } function choose(data,n,id){ if(!Number.isInteger(n)||!spells[n])return false; const card=choices(data,n).find(p=>p.id===id); if(!card||card.unlock>(data.wins||0))return false; data.equipped=data.equipped.filter(k=>goods[k]?.slot!==n); const a=Array.isArray(data.acCardsV1)?data.acCardsV1.slice(0,6):[]; a[n]=card===alternates[n]?id:null; data.acCardsV1=a; if(card!==spells[n]&&card!==alternates[n])equip(data,id,true); return true; } function hurtMost(b,i){ return [b.sides[i],...alive(b,i)].reduce((v,u)=>u.max-u.hp>v.max-v.hp?u:v); } function quarry(b,i){ return alive(b,1-i).sort((a,c)=>a.hp-c.hp)[0]||b.sides[1-i]; } function cardTarget(b,i,n){ const p=b.deck[n],me=b.sides[i]; if(p.id==='lance'||p.id==='mute')return b.sides[1-i]; if(p.id==='salve')return hurtMost(b,i); return n===2||n===5?target(b,me):me; } const ranks=['','Scout','Keeper','Elite','Champion']; const rank=m=>m.leader?'Boss':ranks[m.tier]; const regional=[ ['Twin Star','split','Front + another', 'Two stars split between your front line and a second target.'], ['Kiln Heart','brand','Front + 5','A heavy fireball hits the front line for 5 extra damage.'], ['Whiteout','ice','Your summons','Frost slows each unguarded summon by 0.8s.'], ['Nectar','tend','Foe heals','The enemy heals 10 HP and sends a light shot.'], ['Sun Needle','pierce','Your wizard','Passes through all summons to hit your wizard.'], ['Eclipse','drain','Your mana','Steals 1 unguarded mana and hits the front line.'], ['Rootguard','bark','Foe ward','The enemy shields its entire side for 1.15s.'], ['Squall','gust','Two strikes','Two quick strikes follow the front line.'] ]; const tactics={ jab:['Strike','Front','A direct hit. Your guardian intercepts this.'], hunt:['Cull','Weakest summon','Hunts the weakest summon, or your wizard if alone.'], rend:['Rend','Front + bonus','Deals 6 extra damage to a summon.'], volley:['Crossfire','All allies','Fires a light shot at every ally, including your wizard.'], veil:['Bulwark','Foe ward','The enemy wards its side for 1.4s.'], sting:['Venom','Your wizard','Bypasses guards and targets your wizard.'], wing:['Wingbeat','Your summons','Hits all your summons. Hits you if you are alone.'], crush:['Quake','All allies','Hits every ally. Ward before impact.'] }; const species=['shell','moth','fang','claw']; const families=['Bastion','Moth','Wolf','Scorpion']; const epithets=['Celestial','Coal','Glacier','Thorn','Amber','Gloom','Moss','Gale']; const tacticsByForm={shell:'veil',moth:'wing',fang:'hunt',claw:'sting'}; function outfit(m,i,k,rare){ const form=species[k]; m.form=form;m.name=(rare?'High ': '')+epithets[i]+' '+families[k]; m.hp+=([15,-9,0,4][k]+(rare?14:0)); m.pace+=[.22,-.04,0,.08][k]; m.run=[3.35,4.18,4.52,3.85][k];m.sight=[14,20,18,17][k]; m.speed=[.22,.54,.49,.34][k];m.rare=rare; m.xp+=rare?24:6; } function foePlan(m){ const [name,id,aim,detail]=regional[m.theme||0]; const signature={id,name,aim,detail,art:'sig'+m.theme}; const act=id=>({id,name:tactics[id][0],aim:tactics[id][1],detail:tactics[id][2],art:id}); const base=act('jab'),trait=tacticsByForm[m.form]; const sequence=m.leader?[base,signature,act('crush'),act('hunt'),signature]: m.tier===4?[base,act('volley'),signature,act('rend')]: m.tier===3?[base,signature,act('hunt'),act('veil')]: m.tier===2?[base,act('rend'),signature,base]:[base,base,signature]; if(trait)sequence.splice(1,0,act(trait)); if(m.native){ const [,,name,kind,aim,detail]=natives[m.theme]; sequence.splice(1,0,{name,id:kind,aim,detail,art:'wild'+m.theme}); } const form=species[[1,3,0,1,3,2,0,2][m.theme]??1]; const call=m.tier>=2?{id:'call',name:'Call '+families[species.indexOf(form)],aim:'Enemy summon',art:form,form,detail:'Calls a '+families[species.indexOf(form)].toLowerCase()+' from the far pedestal. Up to two at once.'}:null; const surge={id:'surge',name:m.leader?'Royal surge':'Surge',art:'surge',aim:'Your side',detail:(8+4*m.tier)+' damage to your whole side. '+(m.leader?worlds[m.world].ability:m.tier===3?'The enemy also gains a ward.':m.tier===4?'Unguarded hits feed the enemy.':'Time your ward.')}; return {sequence,call,surge,index:0,callIn:5,period:1.85}; } function intent(b){ const plan=b.plan,r=b.sides[1]; if(!plan||!r.hp)return null; let card=plan.sequence[plan.index],time=r.attack; if(plan.call&&!b.shared&&plan.callIn<time&&alive(b,1).length<2){card=plan.call;time=plan.callIn} if(b.surge<=time){card=plan.surge;time=b.surge} return {card,time:Math.max(0,time)}; } function playEnemy(b){ const m=b.mob,r=b.sides[1],hero=b.sides[0],plan=b.plan,card=plan.sequence[plan.index]; plan.index=(plan.index+1)%plan.sequence.length; const front=target(b,r),all=alive(b,0),power=m.power; const fire=(v,hit,kind=m.shot)=>shoot(b,r,v,hit,kind); r.attack=plan.period=Math.max(1.42,(m.pace||1.7)+(card.id==='jab'?0:.18)); if(r.trapped){fire(front,power);return} r.recoil=.27; effect(b,r,'cast',card.name,.76,card.art); switch(card.id){ case 'orbit':fire(front,Math.ceil(power*.66),'star');fire(hero,Math.ceil(power*.46),'comet');break; case 'stoke':fire(front,power,'ember');r.ward=Math.max(r.ward,.7);effect(b,r,'shield','Iron');break; case 'stomp':for(const u of all.length?all:[hero]){if(hero.ward<=0)u.attack+=.55;fire(u,Math.ceil(power*.61),'frost')}break; case 'bloom':r.ward=Math.max(r.ward,1);effect(b,r,'shield','Bloom');fire(quarry(b,1),Math.ceil(power*.55),'pet');break; case 'dart':fire(hero,Math.ceil(power*.43),'bolt');fire(hero,Math.ceil(power*.43),'ember');break; case 'night':if(hero.ward<=0){hero.mana=Math.max(0,hero.mana-.5);effect(b,hero,'snare','−½ mana')}fire(quarry(b,1),power,'nova');break; case 'root':r.ward=Math.max(r.ward,.75);effect(b,r,'shield','Bark');fire(front,Math.ceil(power*.64),'star');break; case 'blades':fire(front,Math.ceil(power*.81),'comet');r.attack=1.18;break; case 'hunt':fire(quarry(b,1),power-1,'bolt');break; case 'sting':case 'pierce':fire(hero,Math.ceil(power*.79),'comet');break; case 'volley':case 'crush': for(const v of [hero,...all])fire(v,Math.ceil(power*(card.id==='crush'?.58:.5)),'nova');break; case 'wing':for(const v of all.length?all:[hero])fire(v,Math.ceil(power*.65),'star');break; case 'rend':fire(front,power+(front!==hero?6:0));break; case 'brand':fire(front,power+5,'ember');break; case 'split':case 'gust':{ const other=card.id==='split'&&[...all,hero].find(u=>u!==front); fire(front,Math.ceil(power*.7),'star');fire(other||front,Math.ceil(power*.49),'comet');break; } case 'ice': if(hero.ward<=0)for(const a of all){a.attack+=.8;effect(b,a,'snare','Slow')} fire(front,Math.ceil(power*.85),'frost');break; case 'drain': if(hero.ward<=0){hero.mana=Math.max(0,hero.mana-1);effect(b,hero,'snare','−1 mana')} fire(front,Math.ceil(power*.78),'nova');break; case 'tend': if(!b.shared){const gain=Math.min(10,r.max-r.hp);r.hp+=gain;if(gain)effect(b,r,'mend','+'+gain)} else{r.ward=Math.max(r.ward,.65);effect(b,r,'shield','Veil')} fire(front,Math.ceil(power*.68),'pet');break; case 'veil':case 'bark':r.ward=Math.max(r.ward,card.id==='veil'?1.4:1.15);effect(b,r,'shield','Ward');break; default:fire(front,power); } } function reinforce(b,dt){ const r=b.sides[1],plan=b.plan; if(b.shared||!plan.call||r.hp<=0)return; plan.callIn=Math.max(0,5+r.serial*(b.mob.leader?11:13)-b.time); if(plan.callIn>0||alive(b,1).length>=2)return; const form=plan.call.form,heavy=form==='shell',ranged=form==='moth',z=r.serial++%2?-1.8:1.8; const p={id:form,name:plan.call.name.slice(5),speed:heavy?2.8:4,range:ranged?7:1.85,hit:heavy?7:ranged?6:9,rate:ranged?1.15:1.36}; const hp=24+(heavy&&!b.mob.leader?6:0); const u={kind:form,i:1,x:6.5,z,lane:z,hp,max:hp,p,flash:0,recoil:0,attack:1,age:0}; b.units.push(u);effect(b,u,'spawn',plan.call.name,.93,p.id); plan.callIn=b.mob.leader?11:13; }
  const worlds={};
  const hub={x:0,z:26.5,name:'Portal Court'};
  const tau=Math.PI*2;
  order.forEach((id,i)=>{
    const [name,base,landmark,motif,grass,accent,sky,tree,guide,names,boss,shape,coat,shot,pace,ability]=rosters[i];
    const s=worlds[id]={name,base,landmark,motif,grass,accent,sky,tree,coat,shot,pace,ability,boss,trait:regional[i][3],
      scene:i===0?'isle':i===1?'mesa':id,seed:82+533*i,index:i,radius:156,props:[],mobs:[],safe:24,
      guide:{x:2.55,z:20.5,name:guide},start:[0,22]};
    const titles=i===0?['Orchid Wood','Moon Observatory','Prism Ruins','Bellcap Grove']:
      i===1?['Cinder Mill','Ruby Spires','Brass Vault','Firecap Grove']:
      ['Garden','Watch','Hall','Vale'].map(t=>['','','Snow','Petal','Dust','Lunar','Glen','Gale'][i]+' '+t);
    s.districts=titles.map((title,j)=>[title,j%2?70:-70,j>1?-70:70]);
    for(const [k,[,x,z]] of s.districts.entries()){
      for(let j=0;j<5;j++){
        const a=(j+.5)*tau/5+i*.5;
        s.props.push([[tree,'tower','arch','cap'][(k+i)%4],x+15*Math.cos(a),z+15*Math.sin(a),[1.7,2.6,3,1.5][k]]);
      }
    }
    function add(x,z,type,tier,leader=false){
      const j=s.mobs.length,first=j===0;
      s.mobs.push({name:leader?boss:names[type],world:id,leader,x,z,tier,form:leader?shape:['boss','wisp','hart','guard'][type],hp:leader?254+i*15:first?125+i*7:87+tier*42+i*5,power:leader?16+Math.floor(i*.75):9+3*tier+Math.floor(i*.5)+(pace>=2?2:pace<1.55?-2:0),xp:leader?125+i*10:45+10*tier,accent,coat,theme:i,shot,pace:pace+(leader?-.1:[0,-.15,.12,.28][type]),rx:first?2:leader?4:5+j%4,rz:first?1:leader?2:3+j%3,phase:j*.94,speed:first?.68:.26+j%5*.046,sight:leader?23:[17,20,16,14][type],run:leader?3.65:[3.9,4.45,4.22,3.35][type]});
    }
    add(0,-11,[0,0,2,1,3,0,2,1][i],1);
    if(i)native(s.mobs[0],i);add(-40,8,3,2);
    add(0,-132,0,i===0?3:4,true);
    for(let k=0;k<3;k++){
      const n=[8,10,12][k];
      for(let j=0;j<n;j++){
        const a=tau*(j+.5)/n+.053*Math.sin(i+k),r=[57,88,130][k]+6*Math.sin(j*4+i);
        let x=Math.round(r*Math.sin(a)),z=-Math.round(r*Math.cos(a));
        if(x<0&&Math.hypot(x+40,z-8)<22)x-=17;
        if(Math.hypot(x,z-22)<36)z+=7;
        add(x,z,(j+k+i)%4,1+((j+i)%(k+2))); if((j+i+k)%3===1)outfit(s.mobs.at(-1),i,(j+k+i)%4,false);else if((j+k)%4===0)native(s.mobs.at(-1),i);
      }
    }
    for(let k=0;k<4;k++){const a=k*tau/4+.46;add(Math.round(Math.sin(a)*106),Math.round(Math.cos(a)*106),k,3+(k+i)%2);outfit(s.mobs.at(-1),i,k,true)}
  });
  worlds.market={name:'Lantern Quay',base:'Lantern Square',landmark:'Coin Court',motif:'coin',grass:0x586586,
    accent:0xffc460,sky:0x715ca7,scene:'quay',seed:247,radius:66,safe:66,start:[0,22],
    mobs:[],guide:{name:'Nori',x:2.55,z:20.5},props:[],stalls:[['Cards',-6,9],['Spells',6,9],['Mobs',-6,-1],['Pets',6,-1],['Nursery',-6,-12]],
    districts:[['Guild Row',0,5],['The Nursery',-4,-12]]};
  const horizon=id=>Object.keys(worlds).filter(k=>k!==id).map((key,i)=>({key,angle:i*Math.PI/4+.235}));
  for(const [id,s] of Object.entries(worlds)){
    const market=id==='market';
    s.gates=Object.keys(worlds).filter(k=>k!==id).map((to,i)=>{
      const a=(i-3.5)*Math.PI/8;
      return {to,x:16.5*Math.sin(a),z:hub.z+16.5*Math.cos(a),angle:-a,r:2.42,name:worlds[to].name};
    });
    for(const j of [-1,1]){
      s.props.push(['house',17*j,14,2.55],['house',10*j,4,2.2],['bloom',21*j,21,1.2],
        ['tower',20*j,4,2.05],['lamp',5*j,19,.45],['lamp',6*j,23,.45],['lamp',4*j,3,.4]);
    }
    s.props.push(['monument',market?22:-31,market?-9:25,5]);
    if(market){
      for(const [,x,z] of s.stalls)s.props.push(['stall',x,z,1.5]);
      for(let j=0;j<10;j++){
        let a=(j+.5)*Math.PI/10;
        s.props.push(['house',Math.cos(a)*32,-Math.sin(a)*26-7,2.5]);
      }
    }else{
      s.props.push(['arch',0,-104,3.8],['tower',-13,-132,2.6],['tower',13,-132,2.6]);
      s.props=s.props.filter(([kind,x,z,r])=>s.mobs.every(m=>
        Math.abs(m.x-x)>m.rx+r+1.32||Math.abs(m.z-z)>m.rz+r+1.32));
    }
  }
  const unlocked=(data,id)=>id==='market'||(order.includes(id)&&order.slice(0,order.indexOf(id)).every(k=>data.bosses?.includes(k)));
  function requirement(data,id){
    if(unlocked(data,id))return '';
    const previous=worlds[order[order.indexOf(id)-1]];
    return previous?'Defeat '+previous.boss+' in '+previous.name:'Unknown island';
  }
  function gateNear(w){
    let nearest=null,gap=3.35;
    for(const g of w.spec.gates){
      const d=Math.hypot(w.x-g.x,w.z-g.z);
      if(d<gap){nearest=g;gap=d}
    }
    return nearest;
  }
  function canCross(w,data,gate){
    return !!gate&&gateNear(w)===gate&&unlocked(data,w.id)&&unlocked(data,gate.to);
  }
  const chapters=['The Falling Star','Ashes of Noon','The Frozen Bell','Thorns in Bloom','A Sun of Gold','The Long Eclipse','The Hidden Choir','The Last Updraft'];
  function mission(w,data){
    const {id,spec:s}=w;
    if(id==='market')return {title:'Peaceful support area',detail:'Shop, breed pets or return to Portal Court.',support:true};
    const i=order.indexOf(id),district=i%4,target=s.districts[district],boss=w.mobs.find(m=>m.leader);
    const hunted=data.hunts.includes(id),found=data.finds.includes(id+district),done=data.bosses.includes(id);
    return {title:chapters[i],hunted,found,done,boss,district,target,next:order[i+1],
      detail:!done?'Defeat '+boss.name:order[i+1]?worlds[order[i+1]].name+' open':'All eight seals earned'};
  }
  function preparation(w,data){
    if(!unlocked(data,w.id))return 0;
    const q=mission(w,data);
    if(q.hunted&&q.found&&!data.prepared.includes(w.id)){
      data.prepared.push(w.id);data.coins+=25;return 25;
    }
    return 0;
  }
  const spells = [
    {id:'guard',name:'Golem',cost:4,cd:5.5,detail:'Draw enemy fire with a melee defender.',hp:78,hit:11,rate:1.35,speed:3.8,range:1.75},
    {id:'wisp',name:'Wisp',cost:3,cd:4,detail:'Fire at range. Every third shot deals double damage.',hp:31,hit:9,rate:1,speed:3,range:7.5},
    {id:'bolt',name:'Bolt',cost:2,cd:2.5,detail:'Deal 22 damage to the front line.'},
    {id:'ward',name:'Ward',cost:2,cd:7,detail:'Protect your whole side for 2.2 seconds.'},
    {id:'mend',name:'Mend',cost:3,cd:9,detail:'Restore 24 health to your entire side.'},
    {id:'snare',name:'Trap',cost:2,cd:6,detail:'Cancel one enemy attack and deal 16 damage to the attacker.'}
  ];
  // Owning an item unlocks a reusable PvE variant in one of the six existing slots.
  const goods={
    prism:{group:'Cards',slot:3,price:12,name:'Prism',detail:'Ward protects your side for 3.2s instead of 2.2s.'},
    rose:{group:'Cards',slot:4,price:12,name:'Bloom',detail:'Mend heals each ally for 36 instead of 24.'},
    nova:{group:'Spells',slot:2,price:24,name:'Nova',cost:3,cd:3.25,detail:'Replace Bolt. Hit the front target for 32 and all other foes for 12.'},
    frost:{group:'Spells',slot:5,price:22,name:'Frost',cost:2,cd:6,detail:'Replace Trap. Hit every foe for 10 and delay direct attacks by 1.6s.'},
    hart:{group:'Mobs',slot:1,price:24,name:'Hart',cost:3,cd:4.5,hp:49,hit:15,rate:1.15,speed:5.5,range:1.94,detail:'Replace Wisp with a swift melee hart. 49 HP and 15 damage per strike.'}
  };
  const pets={flick:{name:'Flick',spell:'Spark',hit:14,cd:4,color:0xff7744},dew:{name:'Dew',spell:'Rain',heal:12,cd:5,color:0x4df8ba},mica:{name:'Mica',spell:'Veil',ward:1.25,cd:6,color:0x88baff},iris:{name:'Iris',spell:'Wildfire',hit:12,heal:8,cd:4.5,color:0xff83c1,parents:['flick','dew']},sol:{name:'Sol',spell:'Sunwall',hit:16,ward:1,cd:5,color:0xffd048,parents:['flick','mica']},loam:{name:'Loam',spell:'Refuge',ward:1,heal:14,cd:5,color:0xbe98ff,parents:['dew','mica']}};
  function petText(p){
    return p.spell+' every '+p.cd+'s · '+[p.hit&&p.hit+' damage',p.heal&&'heal party '+p.heal,p.ward&&p.ward+'s party ward'].filter(Boolean).join(' + ')+'.';
  }
  for(const [key,p] of Object.entries(pets))if(!p.parents)
    goods[key]={name:p.name,group:'Pets',price:20,detail:petText(p)};
  const SAVE_KEY = 'arcaneCircle.html.blockout.v1';
  const valid=v=>Number.isSafeInteger(v)&&v>=0&&v<1e9;
  const reward=m=>50+m.tier*10+(m.rare?18:m.leader?15:m.native?8:0);
  function read(storage) {
    let data,existing=false;
    try {data=JSON.parse(storage.getItem(SAVE_KEY));existing=!!data&&[data.xp,data.wins].every(valid)}catch{}
    if(!data||![data.xp,data.wins].every(valid))data={xp:0,wins:0};
    const owned=[...new Set(Array.isArray(data.owned)?data.owned:[])].filter(k=>typeof k==='string'&&(Object.hasOwn(goods,k)||Object.hasOwn(pets,k)));
    const bosses=[];
    if(data.version===3&&Array.isArray(data.bosses))
      for(const id of order){if(!data.bosses.includes(id))break;bosses.push(id)}
    const flags=arr=>order.filter(k=>Array.isArray(arr)&&arr.includes(k));
    const saved={...data,version:3,bosses,hunts:flags(data.hunts),prepared:flags(data.prepared),xp:data.xp,wins:data.wins,sound:data.sound!==false,
      coins:data.version>=2?(valid(data.coins)?data.coins:0):Math.min(999999999,data.wins*60),
      finds:[...new Set(Array.isArray(data.finds)?data.finds:[])].filter(k=>typeof k==='string'),
      owned,equipped:[],pet:owned.includes(data.pet)&&pets[data.pet]?data.pet:''};
    for(const k of Array.isArray(data.equipped)?data.equipped:[])
      if(owned.includes(k)&&goods[k]?.slot!=null)equip(saved,k,true);
    // Only this canonical ID is used for spawning. Older positions stay in
    // the record as metadata and are never trusted as respawn coordinates.
    let raw=data.currentWorld??data.worldId??data.world??data.island??data.location??data.lastWorld??data.position?.world??data.currentIsland??data.lastIsland;
    if(raw&&typeof raw==='object')raw=raw.worldId??raw.world??raw.island??raw.id??raw.name;
    const id=Object.keys(worlds).find(k=>k===raw||worlds[k].name===raw);
    saved.currentWorld=unlocked(saved,id)?id:'reach';
    if(existing&&((data.version||1)<3||raw&&saved.currentWorld!==id)){
      saved.notice=id&&id!==saved.currentWorld?id:'intro';
    }else if(saved.notice!=='intro'&&!order.includes(saved.notice))delete saved.notice;
    if(saved.skills)saved.skills=allocation(saved).ranks;
    return saved;
  }
  function write(storage,data) {
    try {
      const old=storage.getItem(SAVE_KEY);
      if(old!==null&&old!==undefined){
        const record=JSON.parse(old);
        if(record?.version>3||!valid(record?.xp)||!valid(record?.wins))return false;
      }
      storage.setItem(SAVE_KEY,JSON.stringify(data));return true;
    } catch {return false}
  }
  function equip(data,key,on=true){
    if(!data.owned.includes(key))return false;
    if(pets[key])data.pet=on?key:'';
    else {
      const slot=goods[key].slot;
      data.equipped=data.equipped.filter(k=>goods[k].slot!==slot);
      if(on){data.equipped.push(key);if(Array.isArray(data.acCardsV1))data.acCardsV1[slot]=null}
    }
    return true;
  }
  function acquire(data,key,price){
    if(data.owned.includes(key)||data.coins<price)return false;
    data.coins-=price;data.owned.push(key);equip(data,key);return true;
  }
  function buy(data,key){
    return Object.hasOwn(goods,key)&&acquire(data,key,goods[key].price);
  }
  const breedCost=15;
  function breed(data,key){
    const parents=pets[key]?.parents;
    return !!parents && parents.every(p=>data.owned.includes(p))&&acquire(data,key,breedCost);
  }
  function loadout(data){
    const deck=spells.slice(); if(Array.isArray(data?.acCardsV1))alternates.forEach((p,n)=>{if(data.acCardsV1[n]===p.id&&p.unlock<=(data.wins||0))deck[n]=p});
    for(const key of data?.equipped||[]){
      const p=goods[key];
      deck[p.slot]={...spells[p.slot],...p,id:key};
    }
    return deck;
  }
  // Each wilderness district has a visible one-time exploration reward.
  function discover(w,data){
    if(w.id==='market')return;
    for(let i=0;i<w.spec.districts.length;i++){
      const [name,x,z]=w.spec.districts[i],key=w.id+i;
      if((x-w.x)**2+(z-w.z)**2>2.2**2 || data.finds.includes(key))continue;
      data.finds.push(key);data.coins+=8;w.bonus=preparation(w,data);return name;
    }
  }
  const level = data=>1+Math.floor(data.xp/100);
  // Provisional PvE training. XP is the sole source of points, including
  // the starting point. Old saves need no grant or balance migration.
  const training=[
    {name:'Vitality',detail:'+5 wizard health'},
    {name:'Bond',detail:'+4 health per summon'},
    {name:'Restoration',detail:'+3 healing per ally with Mend or Bloom'}
  ];
  function allocation(data){
    const total=Math.min(level(data),training.length*5);
    let free=total;
    const ranks=training.map((_,i)=>{
      const n=data.skills?.[i];
      const rank=valid(n)?Math.min(free,5,n):0;
      free-=rank;return rank;
    });
    return {total,free,ranks};
  }
  function train(data,i,step){
    const {free,ranks}=allocation(data);
    if(!Number.isInteger(i)||!training[i]||![-1,1].includes(step))return false;
    if(step===1?free===0||ranks[i]>=5:!ranks[i])return false;
    ranks[i]+=step;data.skills=ranks;return true;
  }
  const wizardHP=(lv,rank=0)=>120+Math.min(lv-1,10)*6+5*rank;
  function world(id='reach') {
    const spec=worlds[id],props=spec.props.slice();
    let seed=spec.seed;
    const rand=()=> (seed=seed*16807%2147483647)/2147483647;
    for(let i=0;i<(id==='market'?175:720);i++) {
      const x=(rand()*2-1)*spec.radius,z=(rand()*2-1)*spec.radius,r=.45+rand()*.64,d=Math.hypot(x,z);
      if (d>spec.radius-2 || Math.abs(x)<5 || Math.abs(z)<3 || Math.hypot(x,z-22)<27 ||
        Math.abs(Math.abs(x)-Math.abs(z))<3 || Math.abs(d-57)<3 || Math.abs(d-118)<3 || spec.districts.some(([,a,b])=>Math.hypot(a-x,b-z)<6) ||
        (id==='market' && d<40) || spec.mobs.some(m=>Math.abs(m.x-x)<m.rx+2.2 && Math.abs(m.z-z)<m.rz+2.2) ||
        props.some(([,a,b,c])=>(x-a)**2+(z-b)**2<(c+r+1.1)**2))continue;
      const type=spec.tree&&rand()<.59?spec.tree:x>20&&z< -20?'cap':x< -12&&z>20?'bloom':rand()<.08?'spire':'pine';
      props.push([type,x,z,r]);
    }
    const walls=[],cells=new Map();
    for(const [type,x,z,r] of props) {
      if(type==='arch') walls.push([x-r,z,.74],[x+r,z,.74]);
      else walls.push([x,z,r]);
    }
    for(const g of spec.gates)for(const side of [-g.r,g.r])
      walls.push([g.x+side*Math.cos(g.angle),g.z+side*Math.sin(g.angle),.57]);
    if(spec.guide)walls.push([spec.guide.x,spec.guide.z,.35]);
    for(const wall of walls){
      const [x,z,r]=wall;
      for(let i=Math.floor((x-r-8)/16);i<=Math.floor((x+r+8)/16);i++)
        for(let j=Math.floor((z-r-8)/16);j<=Math.floor((z+r+8)/16);j++){
          const k=i*100+j;
          if(!cells.has(k))cells.set(k,[]);
          cells.get(k).push(wall);
        }
    }
    const mobs=spec.mobs.map(m=>({...m,cx:m.x,cz:m.z,rest:0,state:"patrol",cool:0}));
    for(const m of mobs)roam(m,0);
    return {id,spec,props,walls,cells,mobs,hunter:null,calm:0,
      x:spec.start[0],z:spec.start[1],yaw:0,pitch:.21,facing:0,step:0,running:false,dash:0,boost:0};
  }
  const nearby=(w,x=w.x,z=w.z)=>w.cells.get(Math.floor(x/16)*100+Math.floor(z/16))||[];
  const safe=(w,x=w.x,z=w.z,margin=0)=>w.id==='market'||(x-w.spec.start[0])**2+(z-w.spec.start[1])**2<=(w.spec.safe+margin)**2;
  function roam(m,dt){
    if(!m.speed)return;
    m.phase+=m.speed*dt;
    m.x=m.cx+m.rx*Math.sin(m.phase);
    m.z=m.cz+m.rz*Math.sin(2*m.phase);
    m.yaw=Math.atan2(m.rx*Math.cos(m.phase),-2*m.rz*Math.cos(2*m.phase));
  }
  // Test segments against the same spatial grid and solid disks as the player.
  function visible(w,x,z,a,b,r=.1){
    const u=a-x,v=b-z,dist=u*u+v*v;
    const n=Math.ceil(Math.sqrt(dist)/7)||1;
    for(let i=0;i<=n;i++)for(const [px,pz,rad] of nearby(w,x+u*i/n,z+v*i/n)){
      const h=Math.min(1,Math.max(0,((px-x)*u+(pz-z)*v)/(dist||1)));
      if((x+h*u-px)**2+(z+h*v-pz)**2<(rad+r)**2)return false;
    }
    return true;
  }
  function release(w){
    if(!w.hunter)return;
    w.hunter.state='return';w.hunter=null;
  }
  function resetHunt(w){
    release(w);
    for(const m of w.mobs)if(m.state!=='patrol'){
      m.state='patrol';m.trail=null;roam(m,0);
    }
    w.calm=0;
  }
  function pursue(w,m,dt){
    const dx=w.x-m.x,dz=w.z-m.z,d=Math.hypot(dx,dz);
    m.yaw=Math.atan2(dx,-dz);
    m.clock+=dt;
    if(safe(w)||w.calm||m.clock>8||d>m.sight+5||Math.hypot(m.x-m.cx,m.z-m.cz)>27){
      release(w);return;
    }
    if(m.clock<.72)return;
    m.state='chase';
    const len=Math.min(d,m.run*dt)/(d||1);
    const x=m.x+dx*len,z=m.z+dz*len;
    // Break pursuit behind cover. A reverse trail always leads back to the
    // original patrol point, even after a turn around a building.
    if(safe(w,x,z,.85)||!visible(w,m.x,m.z,w.x,w.z)||!visible(w,m.x,m.z,x,z,.54)){
      if((m.lost+=dt)>.45)release(w);
      return;
    }
    m.lost=0;
    const last=m.trail[m.trail.length-1];
    if(Math.hypot(x-last[0],z-last[1])>.34)m.trail.push([m.x,m.z]);
    m.x=x;m.z=z;
  }
  function retrace(m,dt){
    const [x,z]=m.trail[m.trail.length-1],dx=x-m.x,dz=z-m.z,d=Math.hypot(dx,dz);
    m.yaw=Math.atan2(dx,-dz);
    const step=dt*5;
    if(d<=step){
      m.x=x;m.z=z;m.trail.pop();
      if(!m.trail.length){m.state='patrol';m.trail=null;m.cool=3}
    }else{m.x+=dx*step/d;m.z+=dz*step/d}
  }
  function patrols(w,dt){
    const inside=safe(w);
    w.calm=Math.max(0,w.calm-dt);
    let pick=null,best=Infinity,contact=null,gap=2.9;
    for(const m of w.mobs){
      if(m.rest>0){
        m.rest=Math.max(Math.hypot(w.x-m.x,w.z-m.z)<8?1:0,m.rest-dt);continue;
      }
      m.cool=Math.max(0,(m.cool||0)-dt);
      if(m.state==='return'){retrace(m,dt);continue}
      if(w.hunter===m)pursue(w,m,dt);else roam(m,dt);
      if(inside||w.calm||m.cool||m.state==='return')continue;
      const d=Math.hypot(w.x-m.x,w.z-m.z);
      if(d<gap&&visible(w,m.x,m.z,w.x,w.z)){gap=d;contact=m}
      if(!w.hunter&&!m.cool&&d<m.sight&&d<best&&visible(w,m.x,m.z,w.x,w.z)){
        pick=m;best=d;
      }
    }
    if(contact)return contact;
    if(pick&&!w.hunter){
      w.hunter=pick;pick.state='alert';pick.clock=pick.lost=0;pick.trail=[[pick.x,pick.z]];
    }
  }
  // Intersect the movement segment with the rotated portal disk. The wider
  // proximity circle is only for showing the destination before crossing.
  function portalStep(w,x0,z0){
    const g=gateNear(w);
    if(!g)return;
    const c=Math.cos(g.angle),s=Math.sin(g.angle);
    const before=(z0-g.z)*c-(x0-g.x)*s,after=(w.z-g.z)*c-(w.x-g.x)*s;
    if(before*after>0||before===after)return;
    const t=before/(before-after);
    const lateral=(x0-g.x+t*(w.x-x0))*c+(z0-g.z+t*(w.z-z0))*s;
    if(Math.abs(lateral)>1.94)return;
    if(canCross(w,w.profile||{},g))return g;
    // A sealed arch is solid. Keep the component parallel to it so the
    // player can strafe away without dismissing a dialog.
    w.x+=(after-before)*s;
    w.z-=(after-before)*c;
  }
  function walk(w,dt,dx,dz) {
    w.dash=Math.max(0,w.dash-dt);
    w.boost=Math.max(0,w.boost-dt);
    w.running=Math.hypot(dx,dz)>.03;
    if(w.running) {
      w.facing=w.yaw+Math.atan2(dx,dz);
      let dist=dt*(w.boost>0?14:5.4*(1+(mounts[w.ride]?.bonus||0)))*Math.min(1,Math.hypot(dx,dz));
      w.step+=dist*2.45;
      let x=w.x+Math.sin(w.facing)*dist,z=w.z-Math.cos(w.facing)*dist;
      const d=Math.hypot(x,z), limit=w.spec.radius-.7;
      if(d>limit){x*=limit/d;z*=limit/d}
      for (const [a,b,r] of nearby(w)) {
        const s=Math.hypot(x-a,z-b);
        if(s<r+.39 && s>0){x=a+(x-a)*(r+.39)/s;z=b+(z-b)*(r+.39)/s}
      }
      if (Math.hypot(x,z)<=limit+.01){
        const prevX=w.x,prevZ=w.z;
        w.x=x;w.z=z;
        const gate=portalStep(w,prevX,prevZ);
        if(gate)return gate;
      }
    }
    return patrols(w,dt);
  }
  function dash(w) {if(w.dash>0)return false;w.boost=.24;w.dash=2;return true}
  function battle(mode,mob=null,lv=1,data=null) {
    const pve=mode==='pve',appearance=wizard.forCode(data?.acWizardV1);
    const path=pve?appearance?.type:undefined;
    const [vitality,bond,restoration]=pve&&data?allocation({...data,xp:(lv-1)*100}).ranks:[0,0,0];
    const sides=[0,1].map(i=>{
      const boss=pve && i===1;
      const hp=boss?mob.hp:pve?wizardHP(lv,vitality):120;
      return {i,kind:boss?'boss':'mage',x:i?9:-9,z:0,hp,max:hp,mana:8,cd:spells.map(()=>0),
        ward:0,recoil:0,flash:0,attack:1.85,serial:0,color:boss?mob.accent:undefined};
    });
    const key=pve && data?.pet;
    const pet=key?{...pets[key],key,x:-7.78,z:1.72,kind:'pet',i:0,attack:1.25,recoil:0,casts:0}:null;
    const deck=pve?loadout(data):spells;
    return {mode,mob,plan:pve?foePlan(mob):null,sides,pet,bond,restoration,appearance,path,deck,units:[],shots:[],fx:[],time:0,ai:1.1,winner:null,surge:7.5};
  }
  const alive=(b,i)=>b.units.filter(u=>u.i===i && u.hp>0);
  function target(b,u) {
    const list=alive(b,1-u.i);
    const dist=v=>Math.hypot(v.x-u.x,v.z-u.z);
    // Golems intercept shots ahead of wisps, even from farther away.
    const defenders=list.filter(v=>v.kind==='guard'||v.kind==='shell');
    if(defenders.length)return defenders.sort((a,c)=>dist(a)-dist(c))[0];
    return list.sort((a,c)=>dist(a)-dist(c))[0] || b.sides[1-u.i];
  }
  function blocked(b,i,n) {
    const s=b.sides[i],p=b.deck[n];
    if(b.winner!==null || s.kind!=='mage')return 'Ended';
    if(s.cd[n]>.001)return Math.ceil(s.cd[n])+'s';
    if(n<2 && alive(b,i).length>=4)return 'Full';
    if(n===4 && ![s,...alive(b,i)].some(u=>u.hp<u.max))return 'Full';
    if(p.id==='snare' && target(b,s).trapped)return 'Set';
    if(s.mana+.0001<p.cost)return 'Mana';
    return '';
  }
  function effect(b,u,kind,value='',life=.65,source='') {
    b.fx.push({x:u.x,z:u.z,i:u.i,kind,value,source,life,span:life,y:u.kind==='mage'?3.9:u.kind==='boss'?3.5:2});
  }
  function shoot(b,from,to,hit,kind) {
    if(from.trapped){
      from.trapped=false;
      damage(b,from,16,false,'snare');effect(b,from,'snare','Trapped');return;
    }
    if(from.kind==='wisp') {
      from.charges=((from.charges||0)+1)%3;
      if(!from.charges){hit*=2;kind='comet'}
    }
    const dur=kind==='melee'?.17:Math.hypot(to.x-from.x,to.z-from.z)/(kind==='bolt'?17:20)+.13;
    const dir=from.i?-1:1;
    b.shots.push({x:from.x+(from.kind==='mage'?dir*.71:0),z:from.z+(from.kind==='mage'?dir*.62:0),y:from.kind==='mage'?4.08:from.kind==='boss'?2.7:1.15,
      i:from.i,to,hit,kind,spellId:from.key||from.p?.id||kind,color:from.color,life:dur,span:dur});
    from.recoil=.27;
  }
  function cast(b,i,n) {
    if(blocked(b,i,n))return false;
    const s=b.sides[i],p=b.deck[n];
    s.mana=Math.max(0,s.mana-p.cost);s.cd[n]=p.cd;s.recoil=.27;
    effect(b,s,'cast','',.49,p.id);
    const chosen=cardTarget(b,i,n);b.castTarget=chosen; if(n<2) {
      const lanes=b.shared?(n===0?[.7,-.72,1.64,-1.64]:[-1.64,1.64,-.72,.7]):n===0?[.82,-1.42,2.79,-2.98]:[2.79,-2.98,.82,-1.42];
      const z=lanes.map(l=>i?-l:l).find(l=>!alive(b,i).some(u=>u.lane===l));
      const hp=p.hp+4*b.bond+(b.path===2?14:0);
      const u={kind:p.id,i,x:s.x*.72,z,lane:z,hp,max:hp,p,flash:0,recoil:0,attack:.45,age:0};
      b.units.push(u);effect(b,u,'spawn','',.92,p.id);
    } else if(p.id==='nova'||p.id==='frost'){
      const first=target(b,s);
      for(const enemy of [b.sides[1-i],...alive(b,1-i)]){
        if(p.id==='frost')enemy.attack+=1.6;
        shoot(b,s,enemy,p.id==='nova'?(enemy===first?32:12):10,p.id);
      }
}else if(p.id==='lance'||p.id==='mute'){ shoot(b,s,chosen,p.id==='lance'?26:11,p.id); if(p.id==='mute'){chosen.attack+=2.4;effect(b,chosen,'snare','Delay +2.4s',.9,p.id)} }else if(n===2)shoot(b,s,chosen,22,'bolt');
    else if(n===4){
      for(const u of p.id==='salve'?[chosen]:[s,...alive(b,i)]){
        const amount=Math.min(u.max-u.hp,(p.id==='salve'?44:p.id==='rose'?36:24)+3*b.restoration);u.hp+=amount;
        if(amount)effect(b,u,'mend','+'+amount,.9);
      }
    } else if(n===5) {
      const u=target(b,s);u.trapped=true;effect(b,u,'snare','Trap set',1);
      b.fx[b.fx.length-1].caster=i;
    }
    else {s.ward=p.id==='prism'?3.2:p.id==='echo'?1.5:2.2;effect(b,s,'shield','Ward',.9)}
    if(!i&&b.path===0){ if(n===2){ const front=chosen; const other=[...alive(b,1),b.sides[1]].find(u=>u!==front&&u.hp>0); shoot(b,s,other||front,10,'star'); b.shots[b.shots.length-1].spellId=p.id; effect(b,s,'cast','Chain spark',.66,p.id); } if(n===1){s.mana=Math.min(10,s.mana+1);effect(b,s,'cast','+1 mana',.68,p.id)} }
    if(!i&&b.path===1){ if(n===3){s.ward+=1.2;effect(b,s,'shield','Sunwall',.68)} if(n===4){s.ward=Math.max(s.ward,1.5);effect(b,s,'shield','First light',.72)} } if(p.id==='echo')s.echo=s.ward; if(!i&&b.path===2&&n<2){ const heal=Math.min(12,s.max-s.hp);s.hp+=heal; if(heal)effect(b,s,'mend','+'+heal,.76); }
    return true;
  }
  function damage(b,u,hit,ignore=false,source='',spellId=source) {
    if(u.hp<=0)return;
    if(!ignore && b.sides[u.i].ward>0){ const s=b.sides[u.i];effect(b,u,'shield','Blocked'); if(s.echo>0&&hit>0){s.echo=0;shoot(b,s,b.sides[1-u.i],Math.min(18,hit),'echo');effect(b,s,'cast','Echo',.72,'echo')} return; }
    // Party targets change HP only on an authoritative encounter snapshot.
    if(b.shared&&u.i){b.shared.hit(u,spellId,hit);return}
    if(b.shared&&u.i===0&&!ignore)hit=Math.round(hit*b.shared.damage());
    u.hp=Math.max(0,u.hp-hit);u.flash=.19;
    effect(b,u,'hit','−'+hit,.62,source);
    if(!u.hp)effect(b,u,'fall','',.8);
  }
  function tick(b,dt) {
    if(b.winner!==null||b.shared&&!b.shared.ready)return;
    b.time+=dt;
    for(const f of b.fx)f.life-=dt;
    b.fx=b.fx.filter(f=>f.life>0);
    for(const u of [...b.sides,...b.units]) {
      u.flash=Math.max(0,u.flash-dt);u.recoil=Math.max(0,u.recoil-dt);
      u.attack-=dt;
    }
    for(const s of b.sides) {
      s.ward=Math.max(0,s.ward-dt);if(s.echo)s.echo=Math.max(0,s.echo-dt);
      s.mana=Math.min(10,s.mana+dt*.92);
      for(let n=0;n<spells.length;n++)s.cd[n]=Math.max(0,s.cd[n]-dt);
    }
    const pet=b.pet;
    if(pet){
      pet.recoil=Math.max(0,pet.recoil-dt);
      if((pet.attack-=dt)<=0){
        pet.attack=pet.cd;pet.casts++;pet.recoil=.27;
        effect(b,pet,'pet',pet.name+' · '+pet.spell,1.1,pet.key);
        if(pet.hit)shoot(b,pet,target(b,pet),pet.hit,'pet');
        if(pet.ward)b.sides[0].ward=Math.max(b.sides[0].ward,pet.ward);
        if(pet.heal)for(const u of [b.sides[0],...alive(b,0)]){
          const gain=Math.min(u.max-u.hp,pet.heal);u.hp+=gain;
          if(gain)effect(b,u,'mend','+'+gain,.86);
        }
      }
    }
    const rival=b.sides[1];
    if(b.mode==='cpu' && (b.ai-=dt)<=0) {
      b.ai=1.25;
      const order=[0,1,2,1,3,2,0,1,2,3];
      const n=order[rival.serial%order.length];
      if(cast(b,1,n) || (n<2 && alive(b,1).length===4 && cast(b,1,2)))rival.serial++;
    }
    if(b.mode==='pve'&&rival.hp>0) {
      if(rival.attack<=0)playEnemy(b);
      if((b.surge-=dt)<=0) {
        const party=[b.sides[0],...alive(b,0)];
        for(const u of party)damage(b,u,8+4*b.mob.tier);
        if(b.mob.tier===3) {
          rival.ward=1.2;effect(b,rival,'shield','Barrier',1.1);
        }
        if(!b.shared&&b.mob.tier===4 && (!b.mob.leader||b.mob.world==='vale') && b.sides[0].ward<=0 && rival.hp>0) {
          const gain=Math.min(6*party.length,rival.max-rival.hp);
          rival.hp+=gain;effect(b,rival,'mend','Drain +'+gain,.95);
        }
        const id=b.mob.leader?b.mob.world:null;
        const exposed=b.sides[0].ward<=0;
        if(id==='rime'&&exposed)for(const a of alive(b,0)){a.attack+=1.4;effect(b,a,'snare','Frozen')}
        if(!b.shared&&id==='lotus')for(const a of [rival,...alive(b,1)]){
          const n=Math.min(a.max-a.hp,14);if(a.hp&&n){a.hp+=n;effect(b,a,'mend','+'+n)}
        }
        if(id==='dune')shoot(b,rival,target(b,rival),13,'comet');
        if(id==='luna'&&exposed){b.sides[0].mana=Math.max(0,b.sides[0].mana-1);effect(b,b.sides[0],'snare','Mana drain')}
        if(!b.shared&&id==='grove')for(const a of alive(b,1)){a.max+=12;a.hp+=12;effect(b,a,'mend','+12')}
        effect(b,rival,'wave','',.62);b.surge=id==='wind'?6:8;
      }
    }
    if(b.plan)reinforce(b,dt);
    for(const u of b.units) {
      if(!u.hp)continue;
      u.age+=dt;
      if(u.age<.45)continue; // The summoning ring opens before the creature advances.
      const t=u.kind==='moth'?quarry(b,u.i):target(b,u),dx=t.x-u.x,dz=t.z-u.z,d=Math.hypot(dx,dz);
      u.yaw=Math.atan2(dx,-dz);
      u.marching=d>u.p.range+.08;
      if(u.marching) {
        // Hold separate approach lanes until closing to strike. Opposing melee
        // units meet on a diagonal so the near fighter doesn't mask its rival.
        const side=u.i?-1:1;
        let across=dz;
        if((u.kind==='wisp'||u.kind==='moth') && Math.abs(dx)>u.p.range)across=u.lane-u.z;
        if(u.kind==='guard' && t.kind==='guard' && Math.abs(dx)>1.1)
          across=.72*side-u.z;
        const f=Math.min(u.p.speed*dt,d-u.p.range)/Math.max(.001,Math.hypot(dx,across));
        u.x+=dx*f;u.z+=across*f;
      } else if(u.attack<=0) {
        shoot(b,u,t,u.kind==='moth'&&!u.i&&t!==rival?15:u.p.hit,u.kind==='moth'?'pet':u.kind==='wisp'?'star':'melee');u.attack=u.p.rate;
      }
    }
    // Keep allies in separate lanes as they close around the same target.
    for(let i=0;i<b.units.length;i++)for(let j=i+1;j<b.units.length;j++){
      const l=b.units[i],r=b.units[j];
      if(l.i!==r.i)continue;
      const gap=Math.hypot(l.z-r.z,l.x-r.x);
      if(gap>=1.62)continue;
      const push=Math.min(.04,(1.62-gap)*.5)*(l.z>r.z?1:-1);
      l.z+=push;r.z-=push;
    }
    for(const shot of b.shots)if((shot.life-=dt)<=0)damage(b,shot.to,shot.hit,false,shot.kind,shot.spellId);
    b.shots=b.shots.filter(s=>s.life>0 && s.to.hp>0);
    b.units=b.units.filter(u=>u.hp>0);
    // End even a completely idle local duel. After 60 s both casters take escalating damage.
    if(!b.shared&&b.time>=60 && Math.floor(b.time)!==Math.floor(b.time-dt))
      for(const s of b.sides)damage(b,s,Math.floor(b.time-57),true);
    if(!b.sides[0].hp || !b.shared&&!rival.hp)b.winner=b.sides[0].hp?0:rival.hp?1:2;
  }
  function settle(b,w,data) {
    if(b.winner===null || b.settled||b.shared&&b.winner===0&&!b.shared.confirmed)return 0;
    b.settled=true;
    if(b.mode!=='pve')return 0;
    w.boost=0;w.dash=0;w.running=false;
    if(b.winner===0) {
      const gain=b.shared?.xp??b.mob.xp;
      if(b.shared?.shards)data.shards=(valid(data.shards)?data.shards:0)+b.shared.shards;
      data.xp+=gain;data.wins++;data.coins=(data.coins||0)+reward(b.mob);
      const id=w.id;
      if(data.bosses&&unlocked(data,id)&&b.mob.world===id&&w.mobs.includes(b.mob)){
        if(b.mob.leader&&!data.bosses.includes(id)){
          data.bosses.push(id);b.seal=true;
        }else if(!b.mob.leader&&!data.hunts.includes(id)){
          data.hunts.push(id);b.hunt=true;b.bonus=preparation(w,data);
        }
      }
      resetHunt(w);w.calm=4;b.mob.rest=35;
      return gain;
    }
    resetHunt(w);[w.x,w.z]=w.spec.start;w.yaw=w.facing=0;w.pitch=.27;
    return 0;
  }
  return {wizard,mounts,rides,mount,saddle,ride,choose,choices,alternates,aimLabels,intent,rank,cardTarget,cleanName,sameName,podiums,training,train,allocation,wizardHP,order,hub,gateNear,canCross,unlocked,requirement,mission,visible,resetHunt,discover,horizon,goods,pets,petText,buy,equip,breed,breedCost,reward,loadout,nearby,safe,worlds,world,walk,dash,battle,spells,cast,blocked,tick,settle,level,read,write,SAVE_KEY};
})();
if(typeof module!=='undefined')module.exports=Arc;


export { Arc };