'use strict';
const $=id=>document.getElementById(id), W=1000,H=650,CX=500,CY=325, TAU=Math.PI*2, D=Math.PI/180;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), round=(x,n=3)=>Number.isFinite(x)?+x.toFixed(n):null, dist=(x,y)=>Math.hypot(x,y);
const angle=(x,y)=>Math.atan2(y,x)/D, delta=(a,b)=>((a-b+540)%360)-180, rot=(x,y,a)=>[x*Math.cos(a*D)-y*Math.sin(a*D),x*Math.sin(a*D)+y*Math.cos(a*D)];
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null, stamp=()=>new Date().toISOString();
const pc=(c,x,y,r,fill,stroke,width=1)=>{c.beginPath();c.arc(x,y,r,0,TAU);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}};
let device='pointer', session=null, plan=[], index=0, trial=null, state='idle', running=false, paused=false, input={x:CX,y:CY,known:false}, hold=0, lastFrame=0, endAt=0, feedback=null, gpId=null, gamepadLast=null, replayTrial=null, replayPlaying=false, replayPos=1, replayStart=0, replayStartPosition=0;
const game=$('game'), ctx=game.getContext('2d'), hero=$('hero'), replay=$('replay');

// Optional Web Audio sound effects. Audio is initialized only from a user gesture.
let fxEnabled=true,fxAudio=null;
const fxButton=$('sound');
if(fxButton)fxButton.addEventListener('click',()=>{
  fxEnabled=!fxEnabled;
  fxButton.setAttribute('aria-pressed',String(fxEnabled));
  fxButton.textContent='Sound effects: '+(fxEnabled?'ON':'OFF');
  if(!fxEnabled&&fxAudio?.state==='running'){
    try{fxAudio.suspend().catch(()=>{});}catch{}
  }
});
function prepareSound(){
  if(!fxEnabled)return;
  try{
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)return;
    if(!fxAudio||fxAudio.state==='closed')fxAudio=new Audio();
    if(fxAudio.state!=='running')fxAudio.resume().catch(()=>{});
  }catch{}
}
function fxTone(type,from,to,level,seconds,when){
  const o=fxAudio.createOscillator(),v=fxAudio.createGain();
  o.type=type;
  o.frequency.setValueAtTime(from,when);
  if(from!==to)o.frequency.exponentialRampToValueAtTime(to,when+seconds*.75);
  v.gain.setValueAtTime(.0001,when);
  v.gain.linearRampToValueAtTime(level,when+.009);
  v.gain.exponentialRampToValueAtTime(.0001,when+seconds);
  o.connect(v);v.connect(fxAudio.destination);
  o.onended=()=>{o.disconnect();v.disconnect()};
  o.start(when);o.stop(when+seconds+.01);
}
function playDeliverySound(){
  if(!fxEnabled||fxAudio?.state!=='running')return;
  try{
    const t=fxAudio.currentTime;
    // The same quiet harbor bell for EVERY completed delivery, including mist
    // and assisted docking. Never signals direction, accuracy, or trial phase.
    fxTone('sine',620,620,.043,.32,t);
    fxTone('sine',930,930,.014,.22,t);
  }catch{}
}

function setScreen(name){for(const id of ['setup','play','results'])$(id).hidden=id!==name;window.scrollTo({top:0,behavior:'instant'})}
function path(c,pts,fill,stroke,width=1,close=true){c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));if(close)c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}}

function boat(c,x,y,a=0,scale=1,ghost=false){
  c.save();c.translate(x,y);c.rotate(a*D+Math.PI/2);c.scale(scale,scale);
  if(ghost)c.globalAlpha=.78;
  c.shadowColor='#001a26b0';c.shadowBlur=8;c.shadowOffsetY=3;
  const hull=c.createLinearGradient(-13,0,13,0);hull.addColorStop(0,'#9fbfc6');hull.addColorStop(.3,'#f8ffff');hull.addColorStop(.66,'#fff');hull.addColorStop(1,'#9bb5c6');
  c.beginPath();c.moveTo(0,-22);c.bezierCurveTo(8,-19,12,-9,13,5);c.lineTo(11,18);c.quadraticCurveTo(0,22,-11,18);c.lineTo(-13,5);c.bezierCurveTo(-12,-9,-8,-19,0,-22);c.closePath();c.fillStyle=hull;c.fill();c.strokeStyle='#143b51';c.lineWidth=1.3;c.stroke();
  c.shadowBlur=0;c.shadowOffsetY=0;
  const deck=c.createLinearGradient(-10,0,10,0);deck.addColorStop(0,'#9a7750');deck.addColorStop(.42,'#dfbe88');deck.addColorStop(1,'#b68d5e');
  c.beginPath();c.moveTo(0,-16);c.quadraticCurveTo(9,-9,9,1);c.lineTo(8,15);c.lineTo(-8,15);c.lineTo(-9,1);c.quadraticCurveTo(-9,-9,0,-16);c.closePath();c.fillStyle=deck;c.fill();
  c.strokeStyle='#795a3d88';c.lineWidth=.7;for(let k=-6;k<=6;k+=3){c.beginPath();c.moveTo(k,-4);c.lineTo(k,14);c.stroke()}
  // A shaded navy wheelhouse, tinted windshield, cargo and outboard.
  const cab=c.createLinearGradient(-8,-9,8,7);cab.addColorStop(0,'#5dacc2');cab.addColorStop(.35,'#123f58');cab.addColorStop(1,'#102f43');c.fillStyle=cab;c.beginPath();c.roundRect(-8,-10,16,15,3);c.fill();c.strokeStyle='#e6f3f1';c.lineWidth=1.1;c.stroke();
  c.fillStyle='#a5dce1';c.beginPath();c.roundRect(-6,-8,12,4,1.5);c.fill();
  c.fillStyle='#f0c47f';c.fillRect(-6,8,12,7);c.strokeStyle='#946237';c.strokeRect(-6,8,12,7);c.beginPath();c.moveTo(-6,11);c.lineTo(6,11);c.stroke();
  c.fillStyle='#263b4a';c.beginPath();c.roundRect(-4,17,8,5,2);c.fill();c.fillStyle='#e8fbff';c.beginPath();c.moveTo(0,-19);c.lineTo(0,-14);c.strokeStyle='#f9ffff';c.lineWidth=1.2;c.stroke();c.restore();
}
function island(c,x,y,s,ang=0){
c.save();c.translate(x,y);c.rotate(ang);c.scale(s,s);c.shadowColor='#61cbb446';c.shadowBlur=26;
c.beginPath();c.moveTo(-150,-30);c.bezierCurveTo(-100,-120,35,-95,108,-52);c.bezierCurveTo(175,-12,73,90,0,78);c.bezierCurveTo(-77,60,-155,32,-150,-30);c.fillStyle='#91dfc9';c.fill();c.shadowBlur=0;
c.beginPath();c.moveTo(-130,-29);c.bezierCurveTo(-80,-95,18,-87,86,-42);c.bezierCurveTo(125,-10,57,65,-8,58);c.bezierCurveTo(-74,42,-137,21,-130,-29);c.fillStyle='#dfd6a1';c.fill();
c.beginPath();c.moveTo(-104,-25);c.bezierCurveTo(-60,-79,10,-65,68,-35);c.bezierCurveTo(99,-1,38,44,-13,40);c.bezierCurveTo(-57,32,-110,13,-104,-25);c.fillStyle='#448864';c.fill();
for(let i=0;i<11;i++){const tx=-82+i*14,ty=Math.sin(i*1.5)*20-7;pc(c,tx,ty,10+(i%3)*3,'#2d6f56');pc(c,tx-2,ty-3,7+(i%3)*2,'#5f9b69')}
c.restore()
}

// Static scenery, selected before the first rendered delivery. Never encodes currents.
const harborBackdrop=document.createElement('img');harborBackdrop.src='harbor-water.webp';
let harborBackdropChoice=null;
function water(c,w=W,h=H,scene='game'){
  if(scene==='game'){
    if(harborBackdropChoice===null)harborBackdropChoice=harborBackdrop.complete&&harborBackdrop.naturalWidth>0;
    if(harborBackdropChoice){
      c.drawImage(harborBackdrop,0,0,w,h);
      c.fillStyle='#05293936';c.fillRect(0,0,w,h);return;
    }
  }
  const g=c.createLinearGradient(0,0,w,h);g.addColorStop(0,'#1a777c');g.addColorStop(.45,'#075362');g.addColorStop(1,'#0a3e55');c.fillStyle=g;c.fillRect(0,0,w,h);
  for(let i=0;i<155;i++){let x=((i*97.7+43)%w),y=((i*57.31+25)%h),s=8+(i%6)*6;c.strokeStyle=i%3?'#bbf6e014':'#75d6cf21';c.lineWidth=1.2;c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+s*.5,y-3,x+s,y);c.stroke()}
  if(scene==='game'){island(c,5,8,1.15,.3);island(c,w-12,h-5,1.2,.3);island(c,w-5,0,.72,-.6);island(c,2,h,.83,-.7)}
}
function renderHero(){
const c=hero.getContext('2d'),w=hero.width,h=hero.height;water(c,w,h,'hero');island(c,670,80,1.85,.25);island(c,905,530,1.7,-.8);island(c,65,600,1.5,-.12);
c.save();c.translate(685,210);c.rotate(-.55);c.fillStyle='#c7a87b';c.fillRect(-24,-105,48,145);for(let i=-100;i<40;i+=12){c.strokeStyle='#7e6b52';c.beginPath();c.moveTo(-24,i);c.lineTo(24,i);c.stroke()}c.fillStyle='#c7a87b';c.fillRect(-80,15,160,32);for(const x of [-74,74])pc(c,x,32,6,'#fff2a9');c.restore();
c.strokeStyle='#a8ffe135';c.lineWidth=4;c.setLineDash([12,18]);c.beginPath();c.moveTo(312,565);c.bezierCurveTo(301,435,400,346,625,265);c.stroke();c.setLineDash([]);
c.save();c.translate(475,380);c.rotate(.75);c.fillStyle='#a3f5de27';path(c,[[-15,20],[15,20],[37,150],[-45,160]],'#a6f7dd23',null);for(let i=0;i<9;i++){c.strokeStyle='#a8f5e049';c.lineWidth=3;c.beginPath();c.moveTo(-12-i*4,25+i*13);c.quadraticCurveTo(0,32+i*13,12+i*4,25+i*13);c.stroke()}c.restore();boat(c,475,380,-47,3.1);
for(let i=0;i<3;i++){const x=625+i%2*75,y=265+i*20;pc(c,x,y,20,'#77f1cd22','#bcffe480',1.5)}
c.fillStyle='#d4fff1';c.font='bold 14px system-ui';c.fillText('SUPPLY DOCK',640,280);
c.save();c.translate(790,530);pc(c,0,0,41,'#07344d55','#b9e1dc88',1.5);path(c,[[0,-31],[7,5],[0,0],[-7,5]],'#d9faf4');path(c,[[0,31],[7,-5],[0,0],[-7,-5]],'#539aa6');c.fillStyle='#cff6f1';c.font='bold 12px system-ui';c.textAlign='center';c.fillText('N',0,-46);c.restore()
}
renderHero();
const harborHeroPhoto=document.createElement('img');
harborHeroPhoto.onload=()=>{const c=hero.getContext('2d'),w=hero.width,h=hero.height,k=Math.max(w/harborHeroPhoto.naturalWidth,h/harborHeroPhoto.naturalHeight);c.drawImage(harborHeroPhoto,(w-harborHeroPhoto.naturalWidth*k)/2,(h-harborHeroPhoto.naturalHeight*k)/2,harborHeroPhoto.naturalWidth*k,harborHeroPhoto.naturalHeight*k)};
harborHeroPhoto.src='harbor-hero.webp';
function sizeCanvas(canvas){const b=canvas.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);if(!b.width||!b.height)return false;let w=Math.round(b.width*d),h=Math.round(b.height*d);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}return true}
function world(c,canvas){c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0)}
function currentReach(){return session?.config.reach==='short'?{r:155,hit:38,home:29}:{r:232,hit:33,home:22}}

function dock(c,x,y,a,active,hit){
  c.save();c.translate(x,y);c.rotate(a*D);
  // Each floating platform keeps the original position and dimensions.
  const left=8,right=hit+24,top=-hit-8,bottom=hit+8;
  c.shadowColor='#001b27aa';c.shadowBlur=9;c.shadowOffsetY=4;
  const wood=c.createLinearGradient(left,top,right,bottom);wood.addColorStop(0,active?'#e9c99b':'#a8b7a9');wood.addColorStop(.5,active?'#c29a69':'#849c98');wood.addColorStop(1,active?'#a77b4f':'#738f8c');
  path(c,[[left,top],[right,top],[right,bottom],[left,bottom]],wood,'#294c52',1.5);
  c.shadowBlur=0;c.shadowOffsetY=0;
  for(let i=left+5;i<right;i+=6){
    c.fillStyle=active?'#634b3e48':'#294d4d40';c.fillRect(i,top+2,1,bottom-top-4);
    c.fillStyle=active?'#ffe5bc60':'#c5e5dd37';c.fillRect(i+1,top+2,1,bottom-top-4);
  }
  for(const y0 of [top+3,bottom-3]){c.strokeStyle=active?'#f5dfb1':'#a0c3bc';c.lineWidth=3;c.beginPath();c.moveTo(left+3,y0);c.lineTo(right-3,y0);c.stroke()}
  for(const y0 of [top,bottom]){
    for(const x0 of [left,right]){pc(c,x0,y0,4.6,'#183b43');pc(c,x0,y0,3.4,active?'#fff1bb':'#b7d3cc');pc(c,x0-1,y0-1,1.2,'#ffffff8f')}
  }
  // Restrained cargo details only on the far half, out of the capture area.
  for(const dy of [-12,7]){
    const bx=right-17,by=dy; c.fillStyle=active?'#99764b':'#6e8a84';c.fillRect(bx,by,12,11);c.strokeStyle=active?'#f3d9a4':'#adc5bd';c.lineWidth=1;c.strokeRect(bx,by,12,11);c.beginPath();c.moveTo(bx,by+5);c.lineTo(bx+12,by+5);c.stroke();
  }
  pc(c,0,0,hit,active?'#79f0c533':'#c4f5e011',active?'#8fffe4':'#86d5ce59',active?3:1.5);
  if(active){pc(c,0,0,hit+9,null,'#8fffe480',1.5);pc(c,0,0,5,'#d8fff2')}
  c.restore();
}
const DIRECTIONS=[-90,0,90,180];
const ORDERS=[[0,2,1,3],[1,0,3,2],[0,3,2,1],[3,1,0,2],[1,2,3,0],[2,0,1,3],[0,1,3,2],[3,2,0,1]];
function harbor(c,canvas,active=null,reach=currentReach(),fog=false,homeActive=false){
world(c,canvas);water(c);const r=reach.r;pc(c,CX,CY,r,null,'#c8f9ec26',1.3);for(const a of DIRECTIONS){const x=CX+r*Math.cos(a*D),y=CY+r*Math.sin(a*D);dock(c,x,y,a,active===a,reach.hit)}
pc(c,CX,CY,reach.home+9,homeActive?'#79f0c526':'#71dada14',homeActive?'#8fffe4b0':'#a3fff14d',homeActive?2.5:1.5);pc(c,CX,CY,reach.home,homeActive?'#79f0c555':'#063f50aa',homeActive?'#8fffe4':'#b4ffec',homeActive?4:2.4);pc(c,CX,CY,5,homeActive?'#d8fff2':'#fff4b9');pc(c,CX-1.2,CY-1.4,1.5,'#ffffff');c.fillStyle=homeActive?'#e8fff8':'#e3fcf0be';c.textAlign='center';c.font='bold 13px system-ui';c.fillText('LAUNCH BUOY',CX,CY+reach.home+24);
if(fog){c.fillStyle='#b3d4e124';c.fillRect(0,0,W,H);}
}
// Controller settings are frozen in the session rather than read from controls during a trial.
function getPad(){const cfg=session?.config?.controllerSettings;return inputControls.listPads().find(p=>p.index===gpId&&(!cfg||(p.id||('Controller '+(p.index+1)))===cfg.id))||null}
function padSettings(p){const cfg=session?.config?.controllerSettings;if(!p||!cfg)return null;let i=cfg.axes[0],x=p.axes[i],y=p.axes[i+1];if(!Number.isFinite(x)||!Number.isFinite(y))return null;let z=cfg.deadzone,r=Math.hypot(x,y),q=r>z?clamp((r-z)/(1-z),0,1)/r:0;return {id:cfg.id,index:p.index,rawX:x,rawY:y,x:x*q,y:y*q}}
function makePlan(mode,sign){
const p=[],add=(phase,n,rotation,visible=true)=>{for(let j=0;j<n;j++){let phaseOffset=({practice:0,baseline:1,adaptation:3,aftereffect_probe:5,washout:7})[phase];let a=DIRECTIONS[ORDERS[(Math.floor(j/4)+phaseOffset)%ORDERS.length][j%4]];p.push({phase,targetAngleDeg:a,rotationDeg:sign*(typeof rotation==='function'?rotation(j):rotation),feedbackVisible:visible,phaseTrial:j+1,planIndex:p.length+1})}};
add('practice',4,0);if(mode==='standard'){add('baseline',12,0);add('adaptation',32,j=>Math.min(20,(j+1)*2.5));add('aftereffect_probe',4,0,false);add('washout',12,0)}else{add('baseline',4,0);add('adaptation',12,j=>Math.min(20,(j+1)*5));add('aftereffect_probe',2,0,false);add('washout',4,0)}return p
}
function nowMs(t=performance.now()){return t-session.perfOrigin}
function iso(t){return new Date(session.epochOrigin+t).toISOString()}
function start(){
const inputSnapshot=inputControls.snapshot();if(!inputSnapshot)return;device=inputSnapshot.inputMode;
prepareSound();
const mode=$('mode').value,sign=+$('direction').value,reach=$('reach').value;
plan=makePlan(mode,sign);let epoch=Date.now(),perf=performance.now();
session={schemaVersion:'harbor-pilot-0.1.0',sessionId:globalThis.crypto?.randomUUID?.()||('hp-'+epoch+'-'+Math.random().toString(16).slice(2)),startedAt:new Date(epoch).toISOString(),epochOrigin:epoch,perfOrigin:perf,finishedAt:null,config:{mode,reach,device,...inputSnapshot,soundEffectsEnabled:fxEnabled,hand:$('hand').value,participantCode:$('code').value.trim(),notes:$('notes').value.trim(),currentDirection:sign===1?'clockwise':'counterclockwise',rotationSign:sign,rotationMaxDeg:20,joystickAxes:inputSnapshot.controllerSettings?.axes[0]??null,joystickDeadzone:inputSnapshot.controllerSettings?.deadzone??null,joystickSpeedWorldUnitsPerSecond:inputSnapshot.controllerSettings?.speedWorldUnitsPerSecond??null,controllerId:inputSnapshot.controllerSettings?.id??null,logicalWidth:W,logicalHeight:H,reachDistance:reach==='short'?155:232,dockRadius:reach==='short'?38:33,homeRadius:reach==='short'?29:22,homeHoldMs:350,headingRadiusFraction:.30,movementOnsetDisplacement:6,devicePixelRatio:devicePixelRatio||1,screenCssWidth:screen.width,screenCssHeight:screen.height,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,browser:navigator.userAgent},protocol:plan.map(x=>({...x})),trials:[],events:[],completion:null};
gpId=inputSnapshot.controllerSettings?.index??null;index=0;state='home';running=true;paused=false;input={x:CX,y:CY,known:device==='gamepad'};lastFrame=0;setScreen('play');sizeCanvas(game);nextTrial();requestAnimationFrame(tick)
}
$('start').onclick=start;
function nextTrial(){
if(index>=plan.length){finish('completed');return}const p=plan[index],reach=currentReach();state='home';hold=0;feedback=null;trial={...p,attemptId:session.trials.length+1,trialCreatedMs:round(nowMs()),trialCreatedAt:iso(nowMs()),targetShownMs:null,targetShownAt:null,movementOnsetMs:null,movementOnsetAt:null,endMs:null,endAt:null,status:'pending',targetX:round(CX+reach.r*Math.cos(p.targetAngleDeg*D)),targetY:round(CY+reach.r*Math.sin(p.targetAngleDeg*D)),samples:[],metrics:{},geometry:geometry()};
if(device==='gamepad'){input={x:CX,y:CY,known:true};gamepadLast=null}
updateUI()
}
function geometry(){const b=game.getBoundingClientRect();return {canvasLeft:round(b.left),canvasTop:round(b.top),canvasCssWidth:round(b.width),canvasCssHeight:round(b.height),canvasPixelWidth:game.width,canvasPixelHeight:game.height,devicePixelRatio:devicePixelRatio||1,viewportWidth:innerWidth,viewportHeight:innerHeight}}
function updateUI(){
if(!trial)return;let pcnt=plan.length-4,completed=Math.max(0,index-4),isPractice=trial.phase==='practice';$('voyageLabel').textContent=isPractice?'PRACTICE VOYAGE':'YOUR VOYAGE';$('progressText').textContent=isPractice?'Practice · '+(index+1)+' of 4':'Delivery '+Math.min(completed+1,pcnt)+' of '+pcnt;$('progressFill').style.width=(isPractice?((index)/4)*100:completed/pcnt*100)+'%';$('cargoText').textContent=completed+' of '+pcnt+' deliveries';$('skip').disabled=state==='feedback';showPrompt()
}
function showPrompt(){
let gamepad=device==='gamepad',touch=device==='touch';let title,hint;
if(state==='home'){title='Return to the launch buoy';hint=gamepad?'Release the joystick and wait for the dock to light up.':touch?'Place your finger in the center ring and hold briefly.':'Move into the center ring and hold briefly.'}
else if(state==='ready'||state==='moving'){title='Head for the illuminated dock';hint='Make one comfortable, direct movement toward the dock.'}
else if(state==='feedback'){title=feedback?.mist?'Cargo delivered through the mist!':feedback?.hit?'Safely docked!':'The harbor crew has your cargo!';hint='Get ready for the next delivery.'}
else{title='Take a break';hint='Resume when ready.'}
$('mission').textContent=title;$('hint').textContent=hint
}
function recordSample(t,source='frame',event=null,override=null){
if(!trial||!['ready','moving'].includes(state)||!input.known)return;
const x=override?.x??input.x,y=override?.y??input.y,rawX=x-CX,rawY=y-CY,[dx,dy]=rot(rawX,rawY,trial.rotationDeg),geo=geometry(),m=round(nowMs(t)),s={timeMs:m,source,state,rawX:round(x),rawY:round(y),boatX:round(CX+dx),boatY:round(CY+dy),boatVisible:trial.feedbackVisible||state==='ready',clientX:event?round(event.clientX):null,clientY:event?round(event.clientY):null,eventTimeStamp:event?round(event.timeStamp):null,pointerType:event?.pointerType||null,buttons:event?.buttons??null,axisX:gamepadLast?round(gamepadLast.rawX,5):null,axisY:gamepadLast?round(gamepadLast.rawY,5):null,canvasCssWidth:geo.canvasCssWidth,canvasCssHeight:geo.canvasCssHeight,canvasLeft:geo.canvasLeft,canvasTop:geo.canvasTop};
trial.samples.push(s)
}
function ready(t){state='ready';trial.targetShownMs=round(nowMs(t));trial.targetShownAt=iso(trial.targetShownMs);trial.startRawX=input.x;trial.startRawY=input.y;trial.lastPoint={x:input.x-CX,y:input.y-CY,t};trial.pathLength=0;recordSample(t,'target-onset');showPrompt()}
function cross(p,q,r){
let dx=q.x-p.x,dy=q.y-p.y,a=dx*dx+dy*dy;if(a<.00000001)return q;let b=2*(p.x*dx+p.y*dy),c=p.x*p.x+p.y*p.y-r*r,disc=Math.max(0,b*b-4*a*c),u=clamp((-b+Math.sqrt(disc))/(2*a),0,1);
return{x:p.x+u*dx,y:p.y+u*dy,t:p.t+u*(q.t-p.t)}
}
function capture(t,source,event=null){
if(!trial||!['ready','moving'].includes(state)||!input.known)return;
let x=input.x-CX,y=input.y-CY,r=dist(x,y),p=trial.lastPoint||{x,y,t},q={x,y,t};
if(state==='ready'&&dist(input.x-trial.startRawX,input.y-trial.startRawY)>=6){
const sx=trial.startRawX-CX,sy=trial.startRawY-CY;const onset=cross({x:p.x-sx,y:p.y-sy,t:p.t},{x:q.x-sx,y:q.y-sy,t:q.t},6);state='moving';trial.movementOnsetMs=round(nowMs(onset.t));trial.movementOnsetAt=iso(trial.movementOnsetMs);trial.pathLength=0;showPrompt();
}
// Use first outward crossing of an early radius as a movement heading estimate.
const rr=currentReach().r,hRadius=.30*rr,prevR=dist(p.x,p.y);
if(state==='moving'){
if(trial.metrics.rawHeadingErrorDeg==null&&r>=hRadius){const z=prevR<hRadius?cross(p,q,hRadius):q,raw=delta(angle(z.x,z.y),trial.targetAngleDeg);trial.metrics.rawHeadingErrorDeg=round(raw);trial.metrics.displayHeadingErrorDeg=round(delta(angle(z.x,z.y)+trial.rotationDeg,trial.targetAngleDeg));trial.metrics.headingAtMs=round(nowMs(z.t));}
if(r>=rr){const z=prevR<rr?cross(p,q,rr):q;trial.pathLength+=dist(z.x-p.x,z.y-p.y);recordSample(z.t,'boundary',event,{x:CX+z.x,y:CY+z.y});completeTrial(z,t);return;}
trial.pathLength+=dist(q.x-p.x,q.y-p.y)
}
trial.lastPoint=q;recordSample(t,source,event)
}
function completeTrial(z,t){
const a=angle(z.x,z.y),dispA=a+trial.rotationDeg,[dx,dy]=rot(z.x,z.y,trial.rotationDeg);const error=dist(CX+dx-trial.targetX,CY+dy-trial.targetY),hit=error<=currentReach().hit;
Object.assign(trial.metrics,{rawEndpointErrorDeg:round(delta(a,trial.targetAngleDeg)),displayEndpointErrorDeg:round(delta(dispA,trial.targetAngleDeg)),endpointDistanceError:round(error),movementTimeMs:trial.movementOnsetMs==null?null:round(nowMs(z.t)-trial.movementOnsetMs),reactionTimeMs:trial.movementOnsetMs==null?null:round(trial.movementOnsetMs-trial.targetShownMs),pathLength:round(trial.pathLength),directDock:trial.feedbackVisible?hit:null});
trial.endMs=round(nowMs(z.t));trial.endAt=iso(trial.endMs);trial.status='completed';saveTrial();state='feedback';feedback={hit,mist:!trial.feedbackVisible,fromX:CX+dx,fromY:CY+dy,start:t};endAt=t+700;showPrompt();$('skip').disabled=true;playDeliverySound()
}
function saveTrial(){if(!trial)return;delete trial.lastPoint;delete trial.pathLength;session.trials.push(trial)}
function abortTrial(status){
if(!trial||state==='feedback'||trial.status!=='pending')return;trial.status=status;trial.endMs=round(nowMs());trial.endAt=iso(trial.endMs);saveTrial()
}
function getPointer(e){const b=game.getBoundingClientRect();return{x:clamp((e.clientX-b.left)/b.width*W,0,W),y:clamp((e.clientY-b.top)/b.height*H,0,H),known:true}}
function pointer(e){
if(!running||paused||!acceptsPointer(session.config,e))return;
if(device==='touch'&&e.type==='pointermove'&&!e.buttons&&!game.hasPointerCapture(e.pointerId))return;
input=getPointer(e);if(state==='home'&&dist(input.x-CX,input.y-CY)>currentReach().home)hold=0;
if(state==='ready'||state==='moving')capture(performance.now(),'pointer',e)
}
game.addEventListener('pointermove',pointer);game.addEventListener('pointerdown',e=>{if(device==='touch'&&e.pointerType==='touch'&&e.isPrimary!==false){e.preventDefault();game.setPointerCapture(e.pointerId)}pointer(e)});game.addEventListener('pointerup',e=>{if(device==='touch'&&e.pointerType==='touch'&&e.isPrimary!==false){if(game.hasPointerCapture(e.pointerId))game.releasePointerCapture(e.pointerId);if(running&&!paused&&['ready','moving'].includes(state)){abortTrial('touch_released');nextTrial()}input.known=false}});
game.addEventListener('pointercancel',e=>{if(running&&!paused&&acceptsPointer(session.config,e))pause('Input was interrupted. The current delivery will restart.')});
game.addEventListener('pointerleave',()=>{if(device==='pointer'&&running&&!paused&&state==='home'){input.known=false;hold=0}});
function tick(t){
if(!running)return;let dt=lastFrame?clamp(t-lastFrame,0,50):0;lastFrame=t;
if(!paused){
sizeCanvas(game);
if(device==='gamepad'){
let p=getPad(),s=padSettings(p);if(!s||p.index!==gpId){pause('Controller disconnected. Reconnect it and resume.')}else{gamepadLast=s;input.known=true;if(state==='home'){input.x=CX;input.y=CY;if(Math.hypot(s.x,s.y)>.035)hold=0}else if(state==='ready'||state==='moving'){input.x=clamp(input.x+s.x*session.config.joystickSpeedWorldUnitsPerSecond*dt/1000,0,W);input.y=clamp(input.y+s.y*session.config.joystickSpeedWorldUnitsPerSecond*dt/1000,0,H)}}
}
if(!paused){
if(state==='home'){
let centered=input.known&&dist(input.x-CX,input.y-CY)<=currentReach().home&&(device!=='gamepad'||Math.hypot(gamepadLast?.x||0,gamepadLast?.y||0)<.035);
hold=centered?hold+dt:0;if(hold>=350)ready(performance.now())
}else if(state==='ready'||state==='moving')capture(performance.now(),'frame');
else if(state==='feedback'&&t>=endAt){index++;nextTrial()}
if(running)drawPlay(t)
}
}
if(running)requestAnimationFrame(tick)
}
function drawPlay(t){
let active=['ready','moving','feedback'].includes(state)?trial.targetAngleDeg:null,reach=currentReach(),mist=trial.phase==='aftereffect_probe'&&state==='moving';
harbor(ctx,game,active,reach,mist,state==='home');
if(state==='home'){if(hold>0){ctx.beginPath();ctx.arc(CX,CY,reach.home+5,-Math.PI/2,-Math.PI/2+TAU*Math.min(1,hold/350));ctx.strokeStyle='#ffd581';ctx.lineWidth=5;ctx.stroke()}if(input.known)boat(ctx,input.x,input.y,-90,.65,true)}
if((state==='ready'||state==='moving')&&!mist&&input.known){let [dx,dy]=rot(input.x-CX,input.y-CY,trial.rotationDeg);boat(ctx,CX+dx,CY+dy,dist(dx,dy)>10?angle(dx,dy):trial.targetAngleDeg,.82)}
if(state==='feedback'&&feedback&&!feedback.mist){boat(ctx,feedback.fromX,feedback.fromY,angle(feedback.fromX-CX,feedback.fromY-CY),.82)}
if(state==='feedback'&&feedback?.mist){ctx.fillStyle='#143e49d0';ctx.fillRect(CX-153,CY-32,306,64);ctx.font='bold 23px system-ui';ctx.fillStyle='#e8faf0';ctx.textAlign='center';ctx.fillText('Cargo received!',CX,CY+8)}
}
function pause(reason='Resume whenever you’re ready.'){
if(!running||paused)return;paused=true;session.events.push({type:'pause',timeMs:round(nowMs()),at:stamp(),reason,planIndex:index+1});if(state!=='feedback')abortTrial('interrupted');$('pauseReason').textContent=reason;$('pauseOverlay').hidden=false;$('pause').disabled=true;$('skip').disabled=true
}
function resume(){if(!paused)return;prepareSound();if(device==='gamepad'){let cfg=session.config.controllerSettings,p=getPad()||inputControls.listPads().find(q=>(q.id||('Controller '+(q.index+1)))===cfg.id);if(!padSettings(p)){$('pauseReason').textContent='Reconnect the controller to resume.';return}gpId=p.index;session.events.push({type:'controller_resumed',id:p.id,index:p.index,at:stamp(),timeMs:round(nowMs())})}paused=false;$('pauseOverlay').hidden=true;$('pause').disabled=false;session.events.push({type:'resume',timeMs:round(nowMs()),at:stamp()});if(state==='feedback')index++;nextTrial()}
$('pause').onclick=()=>pause();$('resume').onclick=resume;$('finish').onclick=()=>finish('ended_early');$('pausedFinish').onclick=()=>finish('ended_early');$('skip').onclick=()=>{if(!running||paused||state==='feedback')return;abortTrial('skipped');index++;nextTrial()};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running&&!paused)pause('The game was hidden. The current delivery will restart.')});
window.addEventListener('blur',()=>{if(running&&!paused)pause('The game lost focus. The current delivery will restart.')});
function finish(reason){
if(!running)return;if(trial?.status==='pending')abortTrial('ended_early');running=false;paused=false;state='idle';session.finishedAt=stamp();session.elapsedMs=round(nowMs());session.completion=reason;$('pauseOverlay').hidden=true;$('pause').disabled=false;setScreen('results');showResults()
}
function resultTrials(){return session.trials.filter(t=>t.phase!=='practice'&&t.status==='completed')}
function summary(){
let tr=resultTrials(),base=tr.filter(t=>t.phase==='baseline'),adapt=tr.filter(t=>t.phase==='adaptation'&&Math.abs(t.rotationDeg)===20),probe=tr.filter(t=>t.phase==='aftereffect_probe'),v=t=>t.metrics.displayHeadingErrorDeg,raw=t=>t.metrics.rawHeadingErrorDeg;
const b=new Map(DIRECTIONS.map(a=>[a,mean(base.filter(t=>t.targetAngleDeg===a).map(raw).filter(Number.isFinite))]));
const corrected=probe.map(t=>Number.isFinite(raw(t))&&Number.isFinite(b.get(t.targetAngleDeg))?delta(raw(t),b.get(t.targetAngleDeg)):null).filter(Number.isFinite);
const early=adapt.slice(0,4),late=adapt.slice(-4);
return {completedTrials:tr.length,skippedTrials:session.trials.filter(t=>t.status==='skipped'&&t.phase!=='practice').length,visibleDirectDockCount:tr.filter(t=>t.metrics.directDock===true).length,visibleDockTrials:tr.filter(t=>t.feedbackVisible).length,baselineHeadingByTargetDeg:Object.fromEntries(b),earlyFullRotationMeanAbsDisplayHeadingErrorDeg:early.length===4&&early.every(t=>Number.isFinite(v(t)))?round(mean(early.map(v))):null,lateFullRotationMeanAbsDisplayHeadingErrorDeg:adapt.length>=8&&late.every(t=>Number.isFinite(v(t)))?round(mean(late.map(v))):null,mistAftereffectMeanBaselineCorrectedHeadingDeg:round(mean(corrected)),mistAftereffectValidTrialCount:corrected.length}
}
const deg=x=>Number.isFinite(x)?(x>0?'+':'')+x.toFixed(1)+'°':'—';
function showResults(){
const s=summary();session.summary=s;$('resultSub').textContent=session.completion==='completed'?'Your voyage is complete. Thank you for playing!':'Your voyage has ended. Thank you for the time you spent playing!';
$('rTrials').textContent=s.completedTrials+' / '+(plan.length-4);$('practiceCount').textContent=session.trials.filter(t=>t.phase==='practice'&&t.status==='completed').length+' of 4 practice deliveries completed.';$('rHits').textContent=s.visibleDirectDockCount+' / '+s.visibleDockTrials;$('rTime').textContent=Math.floor(session.elapsedMs/60000)+'m '+Math.floor(session.elapsedMs%60000/1000)+'s';
$('earlyError').textContent=deg(s.earlyFullRotationMeanAbsDisplayHeadingErrorDeg);$('lateError').textContent=deg(s.lateFullRotationMeanAbsDisplayHeadingErrorDeg);$('aftereffect').textContent=deg(s.mistAftereffectMeanBaselineCorrectedHeadingDeg);
$('researchNote').textContent='Mist heading estimate uses '+s.mistAftereffectValidTrialCount+' valid trial(s) with a same-direction baseline. Negative angles are counterclockwise relative to the target; positive angles are clockwise. The adaptation error values above are absolute values. Interrupted and skipped trials are excluded.';
$('protocolText').textContent=(session.config.mode==='standard'?'4 practice + 12 baseline + 32 rotation (ramped to 20° across 8 trials) + 4 mist probes + 12 washout.':'4 practice + 4 baseline + 12 rotation (ramped to 20° across 4 trials) + 2 mist probes + 4 washout. Short voyage (default).')+' Rotation direction, geometry, controller settings, all attempts, and session timestamps are recorded.';
const tr=session.trials.filter(t=>t.samples.length);$('trialSelect').replaceChildren();tr.forEach(t=>{let o=document.createElement('option');o.value=t.attemptId;o.textContent=(t.phase==='practice'?'Practice '+t.phaseTrial:'Delivery '+(t.planIndex-4))+' · '+t.phase.replaceAll('_',' ')+' · '+t.status;$('trialSelect').append(o)});replayTrial=tr.find(t=>t.phase==='adaptation'&&t.status==='completed')||tr[0]||null;
if(replayTrial)$('trialSelect').value=replayTrial.attemptId;
$('replayToggle').disabled=!replayTrial;$('scrub').disabled=!replayTrial;replayPlaying=false;replayPos=1;$('scrub').value=1000;$('replayToggle').textContent='Play replay';requestAnimationFrame(()=>{drawReplay(1);drawChart()})
}
function drawReplay(frac){
if(!sizeCanvas(replay))return;let c=replay.getContext('2d');harbor(c,replay,replayTrial?.targetAngleDeg??null);
if(!replayTrial){c.fillStyle='#fff';c.textAlign='center';c.font='bold 24px system-ui';c.fillText('No recorded movements yet',CX,CY-50);$('replayMeta').textContent='';return}
const ss=replayTrial.samples,first=ss[0].timeMs,last=ss[ss.length-1].timeMs,limit=first+(last-first)*frac;let cut=ss.findIndex(s=>s.timeMs>limit);if(cut===-1)cut=ss.length;const shown=ss.slice(0,Math.max(1,cut)),tail=shown[shown.length-1];
for(const [keys,color,offset] of [[['rawX','rawY'],'#ffd48b',0],[['boatX','boatY'],'#64e8c5',0]]){c.lineCap='round';c.lineJoin='round';path(c,shown.map(s=>[s[keys[0]],s[keys[1]]]),null,color,3,false);pc(c,tail[keys[0]],tail[keys[1]],5,color,'#062c36',1.5)}
boat(c,tail.boatX,tail.boatY,angle(tail.boatX-CX,tail.boatY-CY),.7);
$('replayMeta').textContent='Current rotation: '+deg(replayTrial.rotationDeg)+' · '+((limit-first)/1000).toFixed(2)+' / '+((last-first)/1000).toFixed(2)+' s';
}
$('trialSelect').onchange=()=>{replayTrial=session.trials.find(t=>t.attemptId===+$('trialSelect').value);replayPlaying=false;$('replayToggle').textContent='Play replay';replayPos=1;$('scrub').value=1000;drawReplay(1)};
$('scrub').oninput=()=>{replayPlaying=false;$('replayToggle').textContent='Play replay';replayPos=+$('scrub').value/1000;drawReplay(replayPos)};
$('replayToggle').onclick=()=>{if(!replayTrial)return;replayPlaying=!replayPlaying;$('replayToggle').textContent=replayPlaying?'Pause replay':'Play replay';if(replayPlaying){replayStart=performance.now();replayStartPosition=replayPos>=1?0:replayPos;requestAnimationFrame(replayTick)}};
function replayTick(t){if(!replayPlaying)return;const samples=replayTrial.samples,dur=Math.max(500,samples.at(-1).timeMs-samples[0].timeMs);replayPos=clamp(replayStartPosition+(t-replayStart)/dur,0,1);$('scrub').value=Math.round(replayPos*1000);drawReplay(replayPos);if(replayPos<1)requestAnimationFrame(replayTick);else{replayPlaying=false;$('replayToggle').textContent='Play replay'}}
function drawChart(){
let canvas=$('chart');if(!sizeCanvas(canvas))return;let c=canvas.getContext('2d'),w=canvas.width,h=canvas.height,scale=Math.min(devicePixelRatio||1,2),pad=42*scale,r=18*scale,top=35*scale,bottom=34*scale,n=plan.length-4,ts=resultTrials(),max=Math.max(35,...ts.map(t=>Math.abs(t.metrics.rawHeadingErrorDeg||0)+4),...ts.map(t=>Math.abs(t.metrics.displayHeadingErrorDeg||0)+4)),x=i=>pad+(i-.5)/n*(w-pad-r),y=v=>top+(max-v)/(2*max)*(h-top-bottom);
c.clearRect(0,0,w,h);c.font=12*scale+'px system-ui';c.textAlign='center';
let start=1;for(const phase of ['baseline','adaptation','aftereffect_probe','washout']){let count=plan.filter(t=>t.phase===phase).length,sx=pad+(start-1)/n*(w-pad-r),ex=pad+(start+count-1)/n*(w-pad-r);c.fillStyle=phase==='adaptation'?'#ffd48b10':phase==='aftereffect_probe'?'#b8c1ff18':'#64e8c508';c.fillRect(sx,top,ex-sx,h-top-bottom);c.fillStyle='#c5dfdf';c.fillText(({baseline:'Baseline',adaptation:'Current',aftereffect_probe:'Mist',washout:'Washout'})[phase],(sx+ex)/2,20*scale);start+=count}
c.strokeStyle='#92b9bb70';c.setLineDash([4*scale,4*scale]);c.beginPath();c.moveTo(pad,y(0));c.lineTo(w-r,y(0));c.stroke();c.setLineDash([]);
c.fillStyle='#a7c7cc';c.textAlign='right';for(let v of [-max,0,max])c.fillText(Math.round(v)+'°',pad-5*scale,y(v)+4*scale);
for(const [k,color] of [['rawHeadingErrorDeg','#ffd48b'],['displayHeadingErrorDeg','#64e8c5']]){
let prev=null;for(const t of ts){let v=t.metrics[k];if(!Number.isFinite(v))continue;let p=[x(t.planIndex-4),y(v)];if(prev&&prev.i===t.planIndex-1){path(c,[prev.p,p],null,color,1.4*scale,false)}pc(c,...p,3*scale,color);prev={i:t.planIndex,p}}
}
c.fillStyle='#a7c7cc';c.textAlign='center';c.fillText('Delivery number',w/2,h-8*scale)
}
$('research').addEventListener('toggle',()=>{if($('research').open)requestAnimationFrame(drawChart)});
window.addEventListener('resize',()=>{if(running&&!paused&&trial&&['ready','moving'].includes(state)){pause('The display size changed. The current delivery will restart.')}if(!running&&session&&!$('results').hidden){drawReplay(replayPos);drawChart()}});
$('again').onclick=()=>{replayPlaying=false;setScreen('setup');session=null;inputControls.refresh()};
function download(content,type,ext){let b=new Blob([content],{type}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download='harbor-pilot_'+session.startedAt.replace(/[:.]/g,'-')+'_'+session.sessionId.slice(0,8)+'.'+ext;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000)}
$('json').onclick=()=>{const {perfOrigin,epochOrigin,...data}=session;download(JSON.stringify({...data,exportedAt:stamp(),coordinateConvention:'Origin top-left; x right; y down. Angles in clockwise degrees. Coordinates in logical canvas units. timeMs relative to session startedAt.'},null,2),'application/json','json')};
function csvEscape(x){if(x===null||x===undefined)return '';let s=String(x);if(typeof x==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s}
$('csv').onclick=()=>{
const cols=['schema_version','session_id','session_started_utc','session_finished_utc','participant_code','mode','device','hand','reach','current_direction','reach_distance','dock_radius','attempt_id','plan_index','phase','phase_trial','trial_status','target_angle_deg','rotation_deg','feedback_visible','target_x','target_y','trial_created_utc','target_shown_utc','movement_onset_utc','trial_end_utc','sample_session_ms','sample_utc','sample_source','state','raw_x','raw_y','boat_x','boat_y','boat_visible','client_x','client_y','pointer_type','pointer_buttons','pointer_event_timestamp','axis_x','axis_y','canvas_css_width','canvas_css_height','canvas_left','canvas_top','device_pixel_ratio','raw_heading_error_deg','display_heading_error_deg','raw_endpoint_error_deg','display_endpoint_error_deg','endpoint_distance_error','movement_time_ms','reaction_time_ms','path_length','direct_dock','sound_effects_enabled',...controlMetaColumns];
let rows=[cols.join(',')];for(const t of session.trials){let cfg=session.config,m=t.metrics;for(const s of t.samples.length?t.samples:[{}]){let vals=[session.schemaVersion,session.sessionId,session.startedAt,session.finishedAt,cfg.participantCode,cfg.mode,cfg.device,cfg.hand,cfg.reach,cfg.currentDirection,cfg.reachDistance,cfg.dockRadius,t.attemptId,t.planIndex,t.phase,t.phaseTrial,t.status,t.targetAngleDeg,t.rotationDeg,t.feedbackVisible,t.targetX,t.targetY,t.trialCreatedAt,t.targetShownAt,t.movementOnsetAt,t.endAt,s.timeMs,s.timeMs!=null?iso(s.timeMs):null,s.source,s.state,s.rawX,s.rawY,s.boatX,s.boatY,s.boatVisible,s.clientX,s.clientY,s.pointerType,s.buttons,s.eventTimeStamp,s.axisX,s.axisY,s.canvasCssWidth,s.canvasCssHeight,s.canvasLeft,s.canvasTop,cfg.devicePixelRatio,m.rawHeadingErrorDeg,m.displayHeadingErrorDeg,m.rawEndpointErrorDeg,m.displayEndpointErrorDeg,m.endpointDistanceError,m.movementTimeMs,m.reactionTimeMs,m.pathLength,m.directDock,cfg.soundEffectsEnabled,...controlMetaValues(cfg)];rows.push(vals.map(csvEscape).join(','))}}
download(rows.join('\r\n'),'text/csv;charset=utf-8','csv')
};

// Shared A-T Motion Games device setup and controller-to-cursor mapping.
// The selected device and settings are frozen at session start.
function makeInputControls(requiresAction){
  const el=id=>document.getElementById(id), select=el('device'), panel=el('controllerOptions'), picker=el('controllerPicker'), axis=el('axes'), dead=el('deadzone'), speed=el('joystickSpeed'), action=el('actionButton'), status=el('controllerStatus');
  const mode=()=>select.value==='Joystick / adaptive controller'?'gamepad':select.value==='Touchscreen'?'touch':'pointer';
  const listPads=()=>{try{return Array.from(navigator.getGamepads?.()||[]).filter(p=>p&&p.connected!==false)}catch{return []}};
  const label=p=>p.id||('Controller '+(p.index+1));
  function refresh(){
    const m=mode();panel.hidden=m!=='gamepad';
    if(m!=='gamepad'){el('start').disabled=false;return}
    const pads=listPads(), selected=picker.value, keys=pads.map(p=>String(p.index));
    if(Array.from(picker.options).map(o=>o.value).join(',')!==keys.join(',')){
      picker.replaceChildren(...pads.map(p=>new Option(label(p),String(p.index))));
      if(keys.includes(selected))picker.value=selected;
    }
    const p=pads.find(p=>String(p.index)===picker.value), i=Number(axis.value), b=Number(action?.value||0);
    const valid=!!p&&Number.isFinite(p.axes[i])&&Number.isFinite(p.axes[i+1])&&(!requiresAction||!!p.buttons[b]);
    el('start').disabled=!valid;
    const pressed=p?Array.from(p.buttons).map((b,i)=>b.pressed?i+1:null).filter(i=>i!==null):[];
    const reading=!p?'Connect your controller, then press any button. If it is not detected, try a browser that supports gamepads.':!valid?'Controller detected. Choose a joystick axis pair and'+(requiresAction?' a button that are available.':' make sure both axes are available.'):'Controller connected. Move the joystick to test: '+p.axes[i].toFixed(2)+', '+p.axes[i+1].toFixed(2)+(requiresAction?' · Pressed buttons: '+(pressed.join(', ')||'none'):'');
    if(status.textContent!==reading)status.textContent=reading;
  }
  function snapshot(){
    refresh();
    const inputMode=mode(), p=listPads().find(p=>String(p.index)===picker.value), base={inputDevice:select.value,inputMode,deviceNotes:el('deviceNotes').value.trim(),controllerSettings:null};
    if(inputMode!=='gamepad')return base;
    if(!p||el('start').disabled)return null;
    return {...base,controllerSettings:{id:label(p),index:p.index,axes:[Number(axis.value),Number(axis.value)+1],deadzone:Number(dead.value),speedWorldUnitsPerSecond:Number(speed.value),actionButtonIndex:requiresAction?Number(action.value):null}};
  }
  if(window.matchMedia?.('(pointer: coarse)').matches&&navigator.maxTouchPoints>0)select.value='Touchscreen';
  select.addEventListener('change',refresh);for(const x of [picker,axis,dead,speed,action])x?.addEventListener('change',refresh);
  window.addEventListener('gamepadconnected',refresh);window.addEventListener('gamepaddisconnected',refresh);
  setInterval(()=>{if(el('intro')&&!el('intro').hidden||el('setup')&&!el('setup').hidden)refresh()},200);
  refresh();
  return {snapshot,refresh,listPads};
}
const controlMetaColumns=['input_device','input_mode','device_notes','controller_id','joystick_axes','joystick_deadzone','joystick_speed_world_units_per_second','action_button_index'];
function controlMetaValues(s){const a=s.controllerSettings;return [s.inputDevice,s.inputMode,s.deviceNotes,a?.id,a?.axes.join('/'),a?.deadzone,a?.speedWorldUnitsPerSecond,a?.actionButtonIndex]}

// Cursor mode: same canvas coordinates as mouse input. No assistance, target snapping or aim filtering.
// Action inputs are triggered on the selected button's rising edge only.
function makeGamepadCursor(controls){
  let cfg=null,lastTime=0,x=0,y=0,previousButton=false;
  function reset(settings,w,h,t){
    cfg=settings; x=w/2;y=h/2;lastTime=t;
    const pad=settings&&getPad();
    previousButton=!!pad&&cfg.actionButtonIndex!==null&&!!pad.buttons[cfg.actionButtonIndex]?.pressed;
  }
  function getPad(){return controls.listPads().find(p=>p.index===cfg.index&&(p.id||('Controller '+(p.index+1)))===cfg.id)}
  function poll(t,w,h){
    if(!cfg)return null;
    const p=getPad(), ai=cfg.axes[0],rawX=p?.axes[ai],rawY=p?.axes[ai+1],button=cfg.actionButtonIndex===null?null:p?.buttons[cfg.actionButtonIndex];
    if(!p||!Number.isFinite(rawX)||!Number.isFinite(rawY)||(cfg.actionButtonIndex!==null&&!button))return {disconnected:true};
    const dt=Math.max(0,Math.min(50,t-lastTime))/1000;lastTime=t;
    const r=Math.hypot(rawX,rawY),gain=r>cfg.deadzone?Math.min(1,(r-cfg.deadzone)/(1-cfg.deadzone))/r:0;
    x=Math.max(0,Math.min(w,x+rawX*gain*cfg.speedWorldUnitsPerSecond*dt));
    y=Math.max(0,Math.min(h,y+rawY*gain*cfg.speedWorldUnitsPerSecond*dt));
    const pressed=!!button?.pressed,click=pressed&&!previousButton;previousButton=pressed;
    return {x,y,rawX,rawY,pressed,click};
  }
  function draw(ctx){
    if(!cfg)return;
    ctx.save();ctx.translate(x,y);ctx.lineCap='round';
    for(const [stroke,width] of [['#071625',5],['#fff4b5',2.5]]){
      ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.beginPath();ctx.arc(0,0,12,0,Math.PI*2);
      ctx.moveTo(-19,0);ctx.lineTo(-9,0);ctx.moveTo(9,0);ctx.lineTo(19,0);
      ctx.moveTo(0,-19);ctx.lineTo(0,-9);ctx.moveTo(0,9);ctx.lineTo(0,19);ctx.stroke();
    }
    ctx.restore();
  }
  // Reuse the original pointer event processing path without dispatching OS events.
  function pointerSample(q,canvas,w,h,t){
    const r=canvas.getBoundingClientRect();
    return {clientX:r.left+q.x*r.width/w,clientY:r.top+q.y*r.height/h,timeStamp:t,pointerType:'gamepad',button:0,axisX:q.rawX,axisY:q.rawY,actionPressed:q.pressed,preventDefault(){}};
  }
  return {reset,poll,draw,pointerSample};
}
function acceptsPointer(s,e){return !!s&&s.inputMode!=='gamepad'&&e.isPrimary!==false&&(s.inputMode==='touch'?e.pointerType==='touch':e.pointerType!=='touch')}
function gamepadSampleMeta(e){return e.pointerType==='gamepad'?{axisX:e.axisX,axisY:e.axisY,actionPressed:e.actionPressed}:{}}

const inputControls=makeInputControls(false);

