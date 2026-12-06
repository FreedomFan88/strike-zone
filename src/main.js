/*SCORING-END*/
(function(){
var $=function(id){return document.getElementById(id)};
// v26 'Your Voice' master switch (see setVoiceAll). v27 default: a stored '1'/'0' is kept as is; no value + other saved app data
// (an upgrade from v26 where the switch was never touched) = On, written as '1'; no value on a fresh install = Off, written as '0'
var VOICE_ALL=false;try{var vaS=localStorage.getItem('szVoiceAll');if(vaS==='1'||vaS==='0')VOICE_ALL=vaS==='1';else{VOICE_ALL=localStorage.length>0;localStorage.setItem('szVoiceAll',VOICE_ALL?'1':'0');}}catch(e){}
// ---------------- constants (meters) ----------------
var LANE_HW=0.533,GUT=0.24,HEADZ=-18.29,BALL_R=0.109,PIN_R=0.062,PIN_H=0.381,SPACING=0.3048,ROWD=0.264;
var PIT_Z=HEADZ-3*ROWD-0.45,WALL_X=LANE_HW+GUT-0.02,LANE_PITCH=2*(LANE_HW+GUT)+0.32;
var SPOTS=[];for(var r=0;r<4;r++)for(var k=0;k<=r;k++)SPOTS.push({x:(k-r/2)*SPACING,z:HEADZ-r*ROWD});
// ---------------- game state ----------------
var pins=[],ball=null,state='title',rolls=[],muted=false,popTimer=null,rollTime=0,hitSnd=0,camZ=1.6;
function setupPins(full){
  if(full)pins=SPOTS.map(function(p,i){return {n:i+1,x:p.x,z:p.z,vx:0,vz:0,hit:false,gone:false,tilt:0,tdx:0,tdz:-1,y:0,spin:0,yaw:0}});
  else pins.forEach(function(p){if(p.hit){p.removed=true}});
  pins.forEach(function(p){if(!p.removed){p.vx=p.vz=0;}});
}
function livePins(){return pins.filter(function(p){return !p.removed})}
var HOOK_ACC=0.22,HOOK_START=-4.5,MAX_VX=0.6,introT=0,trail=[];
function newBall(){ball={x:0,z:0,y:BALL_R,vx:0,vz:0,rolling:false,rot:0,inGutter:false,gone:false,passed:false,hook:0};trail=[];}
// ---------------- physics ----------------
function collide(a,b,ra,rb,ma,mb,e){
  var dx=b.x-a.x,dz=b.z-a.z,d=Math.sqrt(dx*dx+dz*dz),R=ra+rb;if(d>=R||d===0)return 0;
  var nx=dx/d,nz=dz/d,ov=R-d,tot=ma+mb;
  a.x-=nx*ov*mb/tot;a.z-=nz*ov*mb/tot;b.x+=nx*ov*ma/tot;b.z+=nz*ov*ma/tot;
  var rv=(b.vx-a.vx)*nx+(b.vz-a.vz)*nz;if(rv>0)return 0;
  var j=-(1+e)*rv/(1/ma+1/mb);a.vx-=j*nx/ma;a.vz-=j*nz/ma;b.vx+=j*nx/mb;b.vz+=j*nz/mb;
  return j;
}
function knock(p,sp){if(p.hit)return;p.hit=true;snd.knock(sp);var l=Math.hypot(p.vx,p.vz)||1;p.tdx=p.vx/l;p.tdz=p.vz/l;
  p.vx+=(Math.random()-.5)*1.4;p.vz+=(Math.random()-.5)*0.6;p.spin=(Math.random()-.5)*14;p.tspeed=4+Math.random()*4+sp;}
function step(dt){
  if(state!=='roll')return;rollTime+=dt;var b=ball,ps=livePins();snd.roll(b.rolling&&!b.gone&&b.y>0?Math.hypot(b.vx,b.vz):0,b.inGutter);
  if(b.rolling){
    // v28 finger-drawn path (spin on + a bent drag): the ball is steered along the drawn line, scaled to the lane, until the pins
    if(b.path&&!b.inGutter&&!b.passed&&!b.path.hit&&!b.path.done)spinSteer(b,dt);
    if(b.hook&&!b.inGutter&&b.z<HOOK_START&&!b.passed){b.vx+=b.hook*HOOK_ACC*(b.vz*b.vz/64)*dt;if(b.vx>MAX_VX)b.vx=MAX_VX;if(b.vx<-MAX_VX)b.vx=-MAX_VX;}
    b.x+=b.vx*dt;b.z+=b.vz*dt;b.rot+=b.vz*dt/BALL_R;
    if(!trail.length||trail[trail.length-1].z-b.z>0.45)trail.push({x:b.x,z:b.z});
    if(!b.inGutter&&!b.passed&&Math.abs(b.x)>LHW+0.01){b.inGutter=true;b.x=(b.x<0?-1:1)*(LHW+GUT/2);b.vx=0;sfx('gutter');}
    if(b.inGutter){b.vx=0;b.y+=(BALL_R-0.07-b.y)*0.3;}
    if(b.z<HEADZ+0.5)b.passed=true;
    if(b.z<PIT_Z+0.2){b.vy=(b.vy||0)-9.8*dt;b.y+=b.vy*dt;if(b.y<-0.6){b.rolling=false;b.gone=true;snd.thud(1);}}
    if(!b.inGutter)ps.forEach(function(p){if(p.gone)return;var j=collide(b,p,BALL_R,PIN_R+Math.sin(p.tilt)*0.08,7,1.6,0.8);if(j>0&&b.path){b.path.hit=true;if(j>0.35)p.vx+=b.path.dir*b.path.k*Math.min(1.4,0.3*j);}if(j>0.35){if(!p.hit)snd.impact(Math.hypot(b.vx,b.vz),j);knock(p,j);}});
    // ball keeps its line through the deck (it is much heavier)
  }
  hitSnd-=dt;
  for(var i=0;i<ps.length;i++){var p=ps[i];if(p.gone){p.y-=3*dt;continue;}
    p.x+=p.vx*dt;p.z+=p.vz*dt;
    var damp=Math.exp(-(p.tilt>1.4?1.8:0.6)*dt);p.vx*=damp;p.vz*=damp;
    if(p.hit){p.tilt=Math.min(Math.PI/2,p.tilt+p.tspeed*dt);p.yaw+=p.spin*dt;p.spin*=Math.exp(-2*dt);}
    if(Math.abs(p.x)>WALL_X){p.x=(p.x<0?-1:1)*WALL_X;p.vx=-p.vx*0.5;if(!p.hit)knock(p,1);}
    if(p.z<PIT_Z){p.gone=true;if(!p.hit)snd.knock(0.5);p.hit=true;snd.thud(0.5);}
    if(p.z>HEADZ+0.6&&p.vz>0){p.vz=-p.vz*0.3}
    var nb=PAIRS?PAIRS(ps,i):null;for(var jx=0,jn=nb?nb.length:ps.length-i-1;jx<jn;jx++){var j=nb?nb[jx]:i+1+jx;var q=ps[j];if(q.gone)continue;var im=collide(p,q,PIN_R+Math.sin(p.tilt)*0.11,PIN_R+Math.sin(q.tilt)*0.11,1.6,1.6,0.75);
      if(im>0.25){knock(p,im);knock(q,im);if(hitSnd<=0){snd.clack(im);hitSnd=0.035;}}}
  }
  var moving=ps.some(function(p){return !p.gone&&(Math.abs(p.vx)+Math.abs(p.vz)>0.06||(p.hit&&p.tilt<Math.PI/2))});
  if(((b.gone||!b.rolling)&&!moving&&rollTime>1)||rollTime>9)endRoll();
}
// ---------------- flow ----------------
// ---------------- v16 game modes (outside the physics block) ----------------
// 'orig' = Original 10-pin game (exactly as v15). 'p100' = 100 Pins: a 10x10 diamond (rows 1..10..1 = 100) of smaller doll pins.
// The physics code is shared; the mode only swaps the rack (SPOTS), the pin radius, and turns on a spatial-grid broadphase.
var MODE='orig',NPIN=10,PAIRS=null,SPOTS10=SPOTS,PIN_R10=PIN_R,PIN_R100=0.057,P100_D=0.24,P100_FRONT=3.0,PIN_S=1,WALL_X10=WALL_X,HW100=1.26,LHW=LANE_HW,WALL_X100=1.26+GUT-0.02;
var P100Q=/p100d=([\d.]+)/.exec(location.search);if(P100Q){P100_D=+P100Q[1];P100_FRONT=+(/p100f=([\d.]+)/.exec(location.search)||[0,P100_FRONT])[1];WALL_X100=+(/p100w=([\d.]+)/.exec(location.search)||[0,WALL_X100])[1];}
var SPOTS100=(function(){var a=[],dz=P100_D*Math.sqrt(3)/2;for(var r=0;r<19;r++){var n=r<10?r+1:19-r;for(var k=0;k<n;k++)a.push({x:(k-(n-1)/2)*P100_D,z:HEADZ+P100_FRONT-r*dz});}return a;})();
// uniform grid, rebuilt once per physics step (when i===0); returns the indices j>i in the 3x3 neighbouring cells
var GRID_C=0.36,gridCells={},gridKeyOf=[],gridOut=[];
function gridPairs(ps,i){if(i===0){gridCells={};for(var a=0;a<ps.length;a++){var p=ps[a],cx=Math.floor(p.x/GRID_C),cz=Math.floor(p.z/GRID_C),key=cx*1000+cz;gridKeyOf[a]=[cx,cz];(gridCells[key]||(gridCells[key]=[])).push(a);}}
  gridOut.length=0;var c=gridKeyOf[i];for(var ox=-1;ox<=1;ox++)for(var oz=-1;oz<=1;oz++){var L=gridCells[(c[0]+ox)*1000+c[1]+oz];if(!L)continue;for(var t=0;t<L.length;t++)if(L[t]>i)gridOut.push(L[t]);}
  gridOut.sort(function(a,b){return a-b});return gridOut;}
function setMode(m){MODE=(m==='p100'||m==='gem'||m==='obst'||m==='golf')?m:'orig';var big=MODE==='p100';NPIN=big?100:10;SPOTS=big?SPOTS100:SPOTS10;PIN_R=big?PIN_R100:PIN_R10;WALL_X=big?WALL_X100:WALL_X10;LHW=big?HW100:LANE_HW;PIN_S=PIN_R/PIN_R10;PAIRS=big?gridPairs:null;
  HS.KEY=HS_KEYS[MODE]||HS_KEYS.orig;['p100','gem','obst','golf'].forEach(function(c){document.body.classList.toggle(c,MODE===c)});
  try{localStorage.setItem('strikeZoneMode',MODE)}catch(e){}if(R3&&R3.setMode)R3.setMode(MODE);}
// N-pin scoring (100 Pins). The Original game keeps calling the untouched 10-pin scoreGame/playState.
function scoreGameN(rolls,N){var frames=[],i=0,cum=0,f,mkN=function(n){return n===0?'-':String(n)};
  for(f=0;f<10;f++){var fr={rolls:[],marks:[],total:null};if(i>=rolls.length){frames.push(fr);continue;}
    if(f<9){if(rolls[i]===N){fr.rolls=[N];fr.marks=['','X'];if(i+2<rolls.length){cum+=N+rolls[i+1]+rolls[i+2];fr.total=cum;}i+=1;}
      else{fr.rolls=[rolls[i]];fr.marks=[mkN(rolls[i])];if(i+1<rolls.length){fr.rolls.push(rolls[i+1]);
          if(rolls[i]+rolls[i+1]===N){fr.marks.push('/');if(i+2<rolls.length){cum+=N+rolls[i+2];fr.total=cum;}}
          else{fr.marks.push(mkN(rolls[i+1]));cum+=rolls[i]+rolls[i+1];fr.total=cum;}}i+=2;}}
    else{var r=rolls.slice(i,i+3),a=r[0],b=r[1],c=r[2];fr.rolls=r;
      if(a!==undefined)fr.marks.push(a===N?'X':mkN(a));
      if(b!==undefined)fr.marks.push(a===N?(b===N?'X':mkN(b)):(a+b===N?'/':mkN(b)));
      if(c!==undefined){if(a===N&&b!==N)fr.marks.push(b+c===N?'/':mkN(c));else fr.marks.push(c===N?'X':mkN(c));}
      var need=(a===N||(a+b===N))?3:2;if(r.length>=need){cum+=r.slice(0,need).reduce(function(x,y){return x+y},0);fr.total=cum;}i+=r.length;}
    frames.push(fr);}
  return frames;}
function playStateN(rolls,N){var i=0,f=0;for(f=0;f<9;f++){if(i>=rolls.length)return {frame:f,roll:0,standing:N,done:false};if(rolls[i]===N){i++;continue;}
    if(i+1>=rolls.length)return {frame:f,roll:1,standing:N-rolls[i],done:false};i+=2;}
  var r=rolls.slice(i);if(r.length===0)return {frame:9,roll:0,standing:N,done:false};if(r.length===1)return {frame:9,roll:1,standing:r[0]===N?N:N-r[0],done:false};
  if(r.length===2){if(r[0]===N)return {frame:9,roll:2,standing:r[1]===N?N:N-r[1],done:false};if(r[0]+r[1]===N)return {frame:9,roll:2,standing:N,done:false};return {frame:9,roll:2,standing:0,done:true};}
  return {frame:9,roll:3,standing:0,done:true};}
function p100Settle(){if(MODE!=='p100'||state!=='roll'||rollTime<1.2)return;var b=ball;if(!b.gone&&b.rolling&&Math.hypot(b.vx,b.vz)>0.35)return;
  var ps=livePins();for(var i=0;i<ps.length;i++){var p=ps[i];if(!p.gone&&(Math.abs(p.vx)+Math.abs(p.vz)>0.06||(p.hit&&p.tilt<Math.PI/2)))return;}endRoll();}
// ---------------- v17 modes ----------------
// High-score tables per mode. The 100 Pins rules changed in v17 (no bonuses, max 2000), so it starts a fresh table; the old one is dropped.
var HS_KEYS={orig:'strikeZoneHighScores',p100:'strikeZoneHighScores100v17',obst:'strikeZoneHighScoresObst'},GEM_BEST_KEY='strikeZoneGemBest';
try{localStorage.removeItem('strikeZoneHighScores100')}catch(e){}
// 100 Pins (v17): 10 frames x 2 balls, every pin = 1, no strikes/spares/bonuses. If ball 1 clears all 100 the rack is refilled for ball 2,
// so the maximum is 20 x 100 = 2000. Marks are just the counts.
function scoreP100(rolls){var fr=[],cum=0;for(var f=0;f<10;f++){var r=rolls.slice(2*f,2*f+2),o={rolls:r,marks:r.map(String),total:null};if(r.length===2){cum+=r[0]+r[1];o.total=cum;}fr.push(o);}return fr;}
function playStateP100(rolls){var n=rolls.length;if(n>=20)return {frame:9,roll:2,standing:0,done:true};var f=n>>1,r=n&1;
  return {frame:f,roll:r,standing:r===0?100:(rolls[n-1]>=100?100:100-rolls[n-1]),done:false};}
// which voice rotation fits a 100 Pins ball: no strike/spare/gutter/zero lines; keeps 'only one pin', 'one pin left' and 'missed the last pin'
function voiceEventP100(before,knocked,inGutter,firstBall){if(!firstBall&&before===1&&knocked===0)return 'missone';if(knocked===0)return null;
  if(firstBall&&knocked===1&&!inGutter)return 'onehit';if(before-knocked===1)return 'onepin';return null;}
// Gem Hunt: 10 balls, a full 10-pin rack every ball, one random pin is the gem. Gem down = 1 star, all 10 down = +1 bonus star.
var gemIdx=-1,gemLog=[],gemFeedback='';
function pickGem(){gemIdx=Math.floor(Math.random()*10);if(R3&&R3.gemChanged)R3.gemChanged();}
function gemStars(log){var t=0;(log||gemLog).forEach(function(g){t+=g.stars});return t;}
function gemResult(gem,hitList,knocked){var hit=!!hitList[gem],all=knocked===10;return {gem:gem,hit:hit,all:all,stars:(hit?1:0)+(all?1:0)};}
// Obstacles: static ice blocks (boxes), springy snowman bumpers (cylinders) and a sliding ice block, between the foul line and the pins.
// Four layouts, each with a way through; the layout changes every frame (shuffled per game). Scoring and rules are the Original game's.
var OBST_LAYOUTS=[   // v22: easier - 2-3 smaller obstacles per layout, wide gaps, slower slider, softer bounces (v19-v21 had 4 each)
  [{t:'block',x:-0.33,z:-9,hw:0.06,hd:0.06},{t:'block',x:0.33,z:-9,hw:0.06,hd:0.06},{t:'bumper',x:0.31,z:-14,r:0.065}],   // ice gate: straight down the middle
  [{t:'bumper',x:-0.27,z:-7,r:0.07},{t:'bumper',x:0.28,z:-12,r:0.07}],   // snowman slalom: two, far apart
  [{t:'mover',x:0,z:-10,hw:0.11,hd:0.06,amp:0.3,per:4.2},{t:'bumper',x:-0.33,z:-14.5,r:0.06}], // sliding block: smaller and slower
  [{t:'block',x:0.34,z:-7,hw:0.06,hd:0.06},{t:'bumper',x:-0.31,z:-12,r:0.065},{t:'bumper',x:0.31,z:-12,r:0.065}]];  // snowman pair: wide gap
var obstOrder=[0,1,2,3],obstLayout=0,obT=0,obstHits=[];
var OB_E_BLOCK=0.35,OB_E_BUMP=0.45,OB_KICK=0.5,OB_VMAX=11,OB_KEEP=0.97;   // v22 softer: less bounce-back, keeps more forward speed on glancing hits
function pickLayout(frame){obstLayout=obstOrder[frame%obstOrder.length];if(R3&&R3.obstLayout)R3.obstLayout(obstLayout);}
function obstX(o){return o.t==='mover'?o.x+o.amp*Math.sin(obT*2*Math.PI/o.per):o.x;}
function obstVX(o){return o.t==='mover'?o.amp*2*Math.PI/o.per*Math.cos(obT*2*Math.PI/o.per):0;}
// ball vs obstacle (top-down: sphere vs box = circle vs rectangle, sphere vs cylinder = circle vs circle). Reflect the velocity relative to
// the obstacle with restitution, keep some of the sliding speed, push the ball out, and calm the hook. Only ever called in Obstacles mode.
function obstCollide(b){if(!b.rolling||b.gone||b.inGutter||b.passed)return;var L=OBST_LAYOUTS[obstLayout];
  for(var i=0;i<L.length;i++){var o=L[i],ox=obstX(o),ovx=obstVX(o),dx=b.x-ox,dz=b.z-o.z,nx,nz,d,e;
    if(o.t==='bumper'){var R=o.r+BALL_R;d=Math.sqrt(dx*dx+dz*dz);if(d>=R||d===0)continue;nx=dx/d;nz=dz/d;b.x=ox+nx*R;b.z=o.z+nz*R;e=OB_E_BUMP;}
    else{var cx=Math.max(-o.hw,Math.min(o.hw,dx)),cz=Math.max(-o.hd,Math.min(o.hd,dz)),px=dx-cx,pz=dz-cz;d=Math.sqrt(px*px+pz*pz);if(d>=BALL_R)continue;
      if(d>1e-6){nx=px/d;nz=pz/d;}else{var ex=o.hw-Math.abs(dx),ez=o.hd-Math.abs(dz);if(ex<ez){nx=dx<0?-1:1;nz=0;}else{nx=0;nz=dz<0?-1:1;}}
      b.x=ox+cx+nx*BALL_R;b.z=o.z+cz+nz*BALL_R;if(d<=1e-6){b.x=ox+(nx?nx*(o.hw+BALL_R):dx);b.z=o.z+(nz?nz*(o.hd+BALL_R):dz);}e=OB_E_BLOCK;}
    var rx=b.vx-ovx,rz=b.vz,vn=rx*nx+rz*nz;if(vn>=0)continue;
    var tx=rx-vn*nx,tz=rz-vn*nz,out=-vn*e;if(o.t==='bumper')out=Math.max(out,OB_KICK);
    rx=tx*OB_KEEP+nx*out;rz=tz*OB_KEEP+nz*out;b.vx=rx+ovx;b.vz=rz;var sp=Math.hypot(b.vx,b.vz);if(sp>OB_VMAX){b.vx*=OB_VMAX/sp;b.vz*=OB_VMAX/sp;}
    b.hook*=0.4;o.hitT=obT;obstHits.push({t:o.t,layout:obstLayout,i:i,speed:+(-vn).toFixed(2)});}}   // v22: obstacle hit sound removed
// called after every physics step (outside the physics code); does nothing outside Obstacles mode
// v18 Obstacles gutter bumpers: rails over both gutters, every background. The ball centre is kept inside BUMP_X (ball edge touching the
// rail's inner face), so it can never reach the gutter line (LANE_HW+0.01) in the next physics step: the outward speed is reflected
// ahead of time when the next move would cross it. Obstacles leave either no gap to the rail or room for the ball, and a ball that
// is pinned or nearly stopped is ended by the existing 'nearly stopped' rule below, so it cannot get stuck.
var BUMP_X=LANE_HW+0.035-BALL_R,BUMP_E=0.55,bumpHits=0,bumpPinch=0;
function bumperRails(b){if(!b.rolling||b.gone||b.inGutter||b.passed)return;var ax=Math.abs(b.x),s=b.x<0?-1:1,nx=b.x+b.vx*DT;
  if(ax>BUMP_X){b.x=s*BUMP_X;}else if(Math.abs(nx)<=BUMP_X)return;else s=nx<0?-1:1;
  if(b.vx*s>0){var v=Math.abs(b.vx);b.vx=-s*Math.max(0.12,v*BUMP_E);b.hook*=0.5;bumpHits++;}   // v22: rail knock sound removed
  // pinch guard: a gap between an obstacle and the rail that is narrower than the ball is treated as closed - the ball bounces off the
  // obstacle's front (or back) face and is steered back toward the middle instead of being squeezed between the two
  var L=OBST_LAYOUTS[obstLayout];for(var i=0;i<L.length;i++){var o=L[i],ox=obstX(o),dx=b.x-ox,dz=b.z-o.z,hz,hit;
    if(o.t==='bumper'){hit=dx*dx+dz*dz<(o.r+BALL_R)*(o.r+BALL_R);hz=o.r;}else{var cx=Math.max(-o.hw,Math.min(o.hw,dx)),cz=Math.max(-o.hd,Math.min(o.hd,dz));hit=(dx-cx)*(dx-cx)+(dz-cz)*(dz-cz)<BALL_R*BALL_R;hz=o.hd;}
    if(!hit)continue;var sz=dz>=0?1:-1;b.z=o.z+sz*(hz+BALL_R+0.003);if(b.vz*sz<0)b.vz=-b.vz*0.5;b.vx=-s*Math.max(0.3,Math.abs(b.vx));b.hook=0;bumpPinch++;}}
// with bumpers a ball knocked back by an obstacle can't drop into the gutter any more, so it is finished after rolling back for 1 s
// instead of zig-zagging between the rails all the way to the foul line
var bumpBackT=0;function bumpBack(b,dt){if(b.rolling&&!b.gone&&!b.passed&&b.vz>0){bumpBackT+=dt;if(bumpBackT>1.0){b.rolling=false;b.vx=b.vz=0;}}else bumpBackT=0;}
function modeStep(dt){if(MODE!=='obst')return;obT+=dt;if(state!=='roll')return;var b=ball;obstCollide(b);bumperRails(b);bumpBack(b,dt);
  // a ball knocked back toward the bowler, or one that has nearly stopped, is finished (the roll then ends normally once the pins settle)
  if(b.rolling&&!b.gone&&!b.passed&&((b.vz>0&&b.z>-0.3)||Math.hypot(b.vx,b.vz)<0.35)){b.rolling=false;b.vx=b.vz=0;}}
function SG(r){return MODE==='p100'?scoreP100(r):scoreGame(r);}
function PS(r){return MODE==='p100'?playStateP100(r):MODE==='gem'?{frame:Math.min(9,r.length),roll:0,standing:10,done:r.length>=10}:playState(r);}
function TS(r){if(MODE==='gem')return gemStars();var fr=SG(r),t=0;fr.forEach(function(x){if(x.total!==null)t=x.total});return t;}
function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t;}return a;}
// ================= v19 Mini Golf Bowling (MODE 'golf') =================
// Everything golf lives here and in R3's golf* functions: its own top-down physics (golfStep) runs INSTEAD of the bowling step() only
// while MODE==='golf', so Original / Gem Hunt / Obstacles / 100 Pins never touch it. Holes are data: a fairway polygon (walls on every
// edge) plus pieces: w=wall, b=bumper, s=sand, h=water, m=windmill, g=moving gate, r=ramp/jump, l=loop-de-loop. Directions: a=0 is
// straight down the screen (-z), a=PI/2 is to the right (+x). Each hole is compiled + built when it starts and disposed when it ends.
var GOLF_HOLES=[
 {n:'Warm Up',p:2,f:[-0.6,0.4,0.6,0.4,0.6,-9,-0.6,-9],t:[0,0],c:[0,-8.2],w:[[0,0],[0,-8.2]],o:[]},
 {n:'Bumper Pair',p:3,f:[-0.8,0.4,0.8,0.4,0.8,-10,-0.8,-10],t:[0,0],c:[0,-9.3],w:[[0,0],[0,-9.3]],o:[['b',-0.38,-3.4,0.14],['b',0.38,-3.4,0.14],['b',0.3,-4.9,0.12],['b',-0.42,-7.0,0.13],['b',0.2,-8.0,0.12]]},
 {n:'Right Turn',p:3,f:[-0.6,0.4,0.6,0.4,0.6,-4.4,4.2,-4.4,4.2,-5.6,-0.6,-5.6],t:[0,0],c:[3.5,-5],w:[[0,0],[0,-5],[3.5,-5]],o:[['w',-0.6,-4.9,-0.1,-5.6]]},
 {n:'Sand Trap',p:3,f:[-0.8,0.4,0.8,0.4,0.8,-10.6,-0.8,-10.6],t:[0,0],c:[0,-9.9],w:[[0,0],[0.5,-3.9],[-0.45,-7.3],[0,-9.9]],o:[['s',-0.8,-3.2,0.25,-4.6],['s',-0.2,-6.5,0.8,-8.0]]},
 {n:'Barn Run',p:3,f:[-0.7,0.4,0.7,0.4,0.7,-8,-0.7,-8],t:[0,0],c:[0,-7],w:[[0,0],[0,-7]],o:[['n',0,-3.8,0,1.4,0.27,0.3],['b',0.34,-5.5,0.15],['b',-0.42,-6.25,0.14],['b',-0.4,-2.3,0.14]]},
 {n:'Splash Jump',p:3,f:[-0.7,0.4,0.7,0.4,0.7,-8.5,-0.7,-8.5],t:[0,0],c:[0,-7.4],w:[[0,0],[0,-7.4]],o:[['r',0,-2.4,0,1.35,0.8],['h',-0.7,-3.2,0.7,-3.9]]},
 {n:'Left Dogleg',p:3,f:[-0.6,0.4,0.6,0.4,0.6,-5,-4,-5,-4,-3.8,-0.6,-3.8],t:[0,0],c:[-3.3,-4.4],w:[[0,0],[0,-4.4],[-3.3,-4.4]],o:[['b',-2,-4.7,0.12],['w',0.1,-5,0.6,-4.5]]},
 {n:'Moving Gate',p:3,f:[-0.7,0.4,0.7,0.4,0.7,-11,-0.7,-11],t:[0,0],c:[0,-10],w:[[0,0],[0,-10]],o:[['g',0,-4,0,0.6,0.32,2.6],['g',0,-7.4,0,0.6,0.32,2.0]]},
 {n:'Loop-de-Loop',p:3,f:[-0.8,0.4,0.8,0.4,0.8,-3,0.3,-3.6,0.3,-4.6,0.8,-5.1,0.8,-8.5,-0.8,-8.5,-0.8,-5.1,-0.3,-4.6,-0.3,-3.6,-0.8,-3],t:[0,0],c:[0,-7.4],w:[[0,0],[0,-7.4]],o:[['l',0,-3.7,0]]},
 {n:'Zig Zag',p:3,f:[-0.6,0.4,0.6,0.4,0.6,-2.2,2.6,-2.2,2.6,-7.5,1.4,-7.5,1.4,-3.4,-0.6,-3.4],t:[0,0],c:[2,-6.8],w:[[0,0],[0,-2.8],[2,-2.8],[2,-6.8]],o:[['w',-0.6,-2.8,0,-3.4],['w',2,-2.2,2.6,-2.8]]},
 {n:'Windmill & Sand',p:3,f:[-0.7,0.4,0.7,0.4,0.7,-9,-0.7,-9],t:[0,0],c:[-0.2,-7.8],w:[[0,0],[0,-5],[-0.2,-7.8]],o:[['m',0,-3.5,0,1.4,2.4],['s',-0.15,-5.2,0.7,-6.2]]},
 {n:'Island Bridge',p:3,f:[-1.2,0.4,1.2,0.4,1.2,-11.5,-1.2,-11.5],t:[0,0],c:[0,-10.5],w:[[0,0],[0,-10.5]],o:[['h',-1.2,-2.5,-0.4,-5.5],['h',0.4,-2.5,1.2,-5.5],['h',-1.2,-7.0,-0.5,-9.0],['h',0.5,-7.0,1.2,-9.0]]},
 {n:'Pinball',p:4,f:[-1.1,0.4,1.1,0.4,1.1,-11.5,-1.1,-11.5],t:[0,0],c:[0,-10.5],w:[[0,0],[0.3,-3.2],[0.3,-5.6],[-0.2,-8.6],[0,-10.5]],o:[['b',-0.5,-3,0.13],['b',0.5,-3,0.13],['b',0,-4,0.15],['b',-0.6,-5,0.13],['b',0.6,-5,0.13],['b',0.25,-7.4,0.14],['b',-0.55,-8.0,0.13],['b',0.55,-9.0,0.13]]},
 {n:'Ramp Corner',p:4,f:[-0.7,0.4,0.7,0.4,0.7,-6.4,3.8,-6.4,3.8,-7.6,-0.7,-7.6],t:[0,0],c:[3.1,-7],w:[[0,0],[0,-7],[3.1,-7]],o:[['r',0,-2,0,1.35,0.8],['h',-0.7,-2.8,0.7,-3.5],['w',-0.7,-6.9,-0.2,-7.6]]},
 {n:'Loop & Gate',p:4,f:[-0.8,0.4,0.8,0.4,0.8,-3,0.3,-3.6,0.3,-4.6,0.8,-5.1,0.8,-9.5,-0.8,-9.5,-0.8,-5.1,-0.3,-4.6,-0.3,-3.6,-0.8,-3],t:[0,0],c:[0,-8.6],w:[[0,0],[0,-8.6]],o:[['l',0,-3.7,0],['g',0,-6.4,0,0.7,0.37,2.4]]},
 {n:'Double Windmill',p:4,f:[-0.7,0.4,0.7,0.4,0.7,-11,-0.7,-11],t:[0,0],c:[0,-9.8],w:[[0,0],[0,-9.8]],o:[['m',0,-3.5,0,1.4,3],['m',0,-7,0,1.4,2.2]]},
 {n:'Sand & Jump',p:4,f:[-0.8,0.4,0.8,0.4,0.8,-10.5,-0.8,-10.5],t:[0,0],c:[-0.2,-9.4],w:[[0,0],[0,-9.4]],o:[['s',-0.8,-1.8,0.1,-3],['r',0,-4.4,0,1.55,0.8],['h',-0.8,-5.2,0.8,-5.9],['b',0.4,-8,0.12]]},
 {n:'Grand Finale',p:4,f:[-0.7,0.4,0.7,0.4,0.7,-5.6,-4.6,-5.6,-4.6,-4.4,-0.7,-4.4],t:[0,0],c:[-3.9,-5],w:[[0,0],[0,-5],[-3.9,-5]],o:[['m',0,-2.6,0,1.4,2.8],['w',0.1,-5.6,0.7,-5],['b',-2,-5,0.13]]}];
var GOLF_PACKS={classic:{name:'Classic',holes:GOLF_HOLES}};
// ================= v21: five new 18-hole courses (data). corridor(path,w) builds the fairway polygon round a centre line =================
function g21Cor(pts,w,back,front){back=back==null?0.4:back;front=front==null?0.8:front;var P=pts.map(function(p){return p.slice();}),n=P.length;
  function dir(a,b){var dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz);return [dx/L,dz/L];}
  var d0=dir(P[0],P[1]),d1=dir(P[n-2],P[n-1]);P[0]=[P[0][0]-d0[0]*back,P[0][1]-d0[1]*back];P[n-1]=[P[n-1][0]+d1[0]*front,P[n-1][1]+d1[1]*front];
  var L=[],Rr=[],h=w/2;for(var i=0;i<n;i++){var a=i?dir(P[i-1],P[i]):null,b=i<n-1?dir(P[i],P[i+1]):null,nx,nz,k=1;
    if(a&&b){var mx=-(a[1]+b[1]),mz=a[0]+b[0],ml=Math.hypot(mx,mz);nx=mx/ml;nz=mz/ml;k=1/Math.max(0.3,(nx*-a[1]+nz*a[0]));}else{var d=a||b;nx=-d[1];nz=d[0];}
    L.push([+(P[i][0]+nx*h*k).toFixed(3),+(P[i][1]+nz*h*k).toFixed(3)]);Rr.push([+(P[i][0]-nx*h*k).toFixed(3),+(P[i][1]-nz*h*k).toFixed(3)]);}
  var poly=L.concat(Rr.reverse()),f=[];poly.forEach(function(p){f.push(p[0],p[1]);});return f;}
function g21Circ(cx,cz,r,n,gapW){var f=[];for(var i=0;i<n;i++){var a=i/n*Math.PI*2;f.push(+(cx+Math.sin(a)*r).toFixed(3),+(cz+Math.cos(a)*r).toFixed(3));}return f;}
function g21H(n,p,path,w,o,h,x){var H={n:n,p:p,f:g21Cor(path,w),t:path[0].slice(),c:path[path.length-1].slice(),w:path,o:o||[],h:h};if(x)for(var k in x)H[k]=x[k];return H;}
// loop hole fairway (same footprint as the classic loop holes), cup at z
function g21Loop(n,p,len,o,h){return {n:n,p:p,f:[-0.8,0.4,0.8,0.4,0.8,-3,0.3,-3.6,0.3,-4.6,0.8,-5.1,0.8,-len-1.1,-0.8,-len-1.1,-0.8,-5.1,-0.3,-4.6,-0.3,-3.6,-0.8,-3],t:[0,0],c:[0,-len],w:[[0,0],[0,-len]],o:[['l',0,-3.7,0]].concat(o||[]),h:h};}
var GP_ICE=[
 g21H('Snowflake Start',2,[[0,0],[0,-7]],1.3,[],'snowman'),
 g21H('Icicle Alley',3,[[0,0],[0,-9]],1.5,[['b',-0.36,-3,0.13],['b',0.36,-4.6,0.13],['b',-0.32,-6.1,0.13],['b',0.3,-7.4,0.12]],'polarBear'),
 g21H('Slippery Slide',3,[[0,0],[0,-10]],1.3,[['i',-0.65,-2.4,0.65,-7.6]],'penguin'),
 g21H('Snowball Roll',3,[[0,0],[0,-9]],1.8,[['mb',0,-4.6,0,0.18,0.36,3.4,0,'snowball']],'yeti'),
 g21H('Icy Pond',3,[[0,0],[0,-10]],2.2,[['h',-1.1,-3.6,-0.32,-6.2,'pond'],['h',0.32,-3.6,1.1,-6.2,'pond'],['i',-0.32,-3.6,0.32,-6.2]],'seal'),
 g21H('Igloo Tunnel',3,[[0,0],[0,-9]],1.4,[['n',0,-4.6,0,1.4,0.27,0.3,'igloo'],['b',0.34,-6.6,0.13],['b',-0.4,-2.4,0.13]],'arcticFox'),
 g21H('Snow Drifts',3,[[0,0],[0,-9]],1.5,[['z',-0.75,-2.8,0.12,-4.1,'drift'],['z',-0.12,-5.3,0.75,-6.6,'drift']],'snowOwl'),
 g21H('Ice Castle Gate',3,[[0,0],[0,-10]],1.4,[['g',0,-5,0,0.6,0.3,2.6,0,'ice'],['i',-0.7,-6.2,0.7,-8]],'iceQueen'),
 g21H('Reindeer Run',3,[[0,0],[0,-4.6],[3.2,-4.6]],1.3,[['b',-0.2,-5.0,0.12,'pine'],['b',1.6,-4.25,0.12,'pine'],['b',2.4,-5.0,0.12,'pine']],'reindeer'),
 g21H('Crystal Cave',3,[[0,0],[0,-9.5]],1.6,[['b',-0.4,-3.2,0.13,'crystal'],['b',0.4,-3.2,0.13,'crystal'],['b',0,-4.8,0.15,'crystal'],['b',-0.45,-6.4,0.13,'crystal'],['b',0.45,-7.4,0.13,'crystal']],'crystalTroll'),
 g21H('Sled Jump',3,[[0,0],[0,-9]],1.4,[['r',0,-2.4,0,1.35,0.8],['h',-0.7,-3.2,0.7,-3.9,'crevasse']],'huskySled'),
 g21Loop('Frosty Loop',3,7.6,[['i',-0.8,-5.4,0.8,-6.6]],'snowAngel'),
 g21H('Avalanche Alley',4,[[0,0],[0,-11]],1.8,[['mb',0,-4,0,0.2,0.34,3.0,0,'pile'],['mb',0,-7.4,0,0.2,0.34,2.6,1.6,'pile']],'mountainGoat'),
 g21H('Northern Lights',3,[[0,0],[0,-3.2],[1.4,-4.8],[1.4,-8.2]],1.4,[['i',0.75,-5.6,2.05,-7.2]],'narwhal',{v:'aurora'}),
 g21H('Skating Rink',4,[[0,0],[0,-10]],2.4,[['i',-1.2,-2,1.2,-8.2],['b',-0.5,-3.6,0.12,'icicle'],['b',0.55,-4.6,0.12,'icicle'],['b',-0.3,-6,0.12,'icicle'],['b',0.6,-7.0,0.12,'icicle']],'skatingBunny'),
 {n:'Snowglobe',p:3,f:g21Circ(0,-2.2,2.5,32),t:[0,0],c:[0,-2.7],w:[[0,0],[0,-2.7]],o:[['G',0,-2.7,0.9,0.9,'pull'],['b',-0.9,-3.4,0.14,'icicle'],['b',0.95,-1.6,0.14,'icicle'],['b',0.6,-3.9,0.12,'icicle'],['b',-0.7,-1.3,0.12,'icicle']],h:'snowglobe'},
 g21H('Ice Dragon Bridge',3,[[0,0],[0,-10]],2.0,[['h',-1.0,-3,-0.35,-7.4,'crevasse'],['h',0.35,-3,1.0,-7.4,'crevasse']],'iceDragon'),
 g21H('Icy Throne',4,[[0,0],[0,-12]],1.6,[['g',0,-4,0,0.6,0.3,2.4,0,'ice'],['i',-0.8,-5.2,0.8,-7.2],['g',0,-8.6,0,0.6,0.3,2.0,1.2,'ice'],['b',-0.45,-10,0.12,'icicle']],'snowKing')];
var GP_DINO=[
 g21H('Egg Nest',2,[[0,0],[0,-7]],1.3,[],'babyDino'),
 g21H('Fern Forest',3,[[0,0],[0,-9]],1.5,[['b',-0.35,-2.9,0.13],['b',0.38,-4.2,0.13],['b',-0.1,-5.6,0.13],['b',0.4,-7,0.12],['b',-0.4,-7.4,0.12]],'stegosaurus'),
 g21H('T-Rex Tail',3,[[0,0],[0,-9.5]],1.8,[['b',0.72,-4.8,0.16,'rock'],['sw',0.72,-4.8,0.82,0.06,'s',0.55,3.2,-Math.PI/2,'tail']],'trex'),
 g21H('Tar Pit',3,[[0,0],[0,-9]],1.5,[['z',-0.75,-3,0.75,-4.1,'tar'],['z',-0.75,-5.8,0.1,-7.0,'tar']],'mammoth'),
 g21H('Volcano Ramp',3,[[0,0],[0,-8.5]],1.4,[['r',0,-2.4,0,1.35,0.8],['h',-0.7,-3.2,0.7,-3.9,'lava']],'volcanoFace'),
 g21H('Bone Bridge',3,[[0,0],[0,-10]],2.0,[['h',-1.0,-3.2,-0.34,-7,'lava'],['h',0.34,-3.2,1.0,-7,'lava'],['b',-0.55,-2.6,0.13,'bone'],['b',0.55,-7.6,0.13,'bone']],'fossilDino'),
 g21H('Pterodactyl Peak',3,[[0,0],[0,-9]],1.5,[['c',-0.75,-3,0.75,-6.5,0,1.1,0,'hill']],'pterodactyl'),
 g21H('Raptor Run',3,[[0,0],[0,-2.8],[2,-2.8],[2,-5.6],[0.2,-5.6],[0.2,-8.2]],1.2,[],'raptor'),
 g21H('Waterfall Cave',3,[[0,0],[0,-9]],1.4,[['n',0,-4.4,0,1.4,0.27,0.3,'cave'],['b',-0.35,-6.6,0.13,'fern']],'dinoTurtle'),
 g21H('Stomp Zone',3,[[0,0],[0,-10]],1.4,[['g',0,-4.2,0,0.6,0.3,2.6,0,'foot'],['g',0,-7.2,0,0.6,0.3,2.2,2,'foot']],'brontosaurus'),
 g21H('Lava River',3,[[0,0],[0,-9.5]],2.2,[['h',-1.1,-4,-0.55,-5.4,'lava'],['h',-0.05,-4,0.05,-5.4,'lava'],['h',0.55,-4,1.1,-5.4,'lava'],['b',0,-3.4,0.12,'rock']],'fireSalamander'),
 g21H('Footprint Trail',3,[[0,0],[0,-9.5]],1.6,[['G',-0.35,-3.2,0.42,1.3,'pull','foot'],['G',0.35,-5,0.42,1.3,'pull','foot'],['G',-0.3,-6.9,0.42,1.3,'pull','foot']],'triceratops'),
 g21H('Boulder Roll',4,[[0,0],[0,-11]],1.8,[['mb',0,-4,0,0.2,0.34,3.0,0,'boulder'],['mb',0,-7.2,0,0.2,0.34,2.4,2.2,'boulder']],'caveman'),
 g21Loop('Jungle Loop',3,7.6,[['b',0.45,-6.4,0.12,'fern']],'monkey'),
 g21H('Geyser Jump',3,[[0,0],[0,-9.5]],1.6,[['pu',-0.3,-3.6,0.16,3,0.45,0,'geyser'],['pu',0.32,-5.4,0.16,3,0.45,0.5,'geyser'],['pu',-0.2,-7.2,0.16,2.6,0.45,0.25,'geyser']],'ankylosaurus'),
 g21H('Dino Dig',3,[[0,0],[0,-9.5]],1.6,[['s',-0.8,-2.8,0.1,-4.2],['s',-0.1,-5.6,0.8,-7.0],['b',-0.4,-4.8,0.12,'bone'],['b',0.45,-7.8,0.12,'bone']],'paleontologist'),
 g21H('Rumble Valley',4,[[0,0],[0,-10.5]],1.7,[['c',-0.85,-2.6,0.85,-8,1.3,0,1.8,'quake']],'spinosaurus'),
 g21H('Volcano Summit',4,[[0,0],[0,-12]],1.6,[['G',0.3,-2.6,0.42,1.2,'pull','foot'],['r',0,-4.2,0,1.55,0.8],['h',-0.8,-5,0.8,-5.7,'lava'],['g',0,-8.6,0,0.6,0.3,2.4,0,'foot']],'giantTrex')];
var GP_CANDY=[
 g21H('Lollipop Lane',2,[[0,0],[0,-7]],1.3,[],'lollipopKid'),
 g21H('Gumdrop Garden',3,[[0,0],[0,-10]],1.6,[['p',0,-2.4,0,0.22,3.6],['b',-0.42,-4.2,0.13],['b',0.42,-5.4,0.13],['b',-0.3,-7,0.13],['p',0.1,-6.0,0,0.22,3.0]],'gummy'),
 g21H('Chocolate River',3,[[0,0],[0,-9.5]],1.8,[['h',-0.9,-4.2,-0.25,-5.4,'choc'],['h',0.25,-4.2,0.9,-5.4,'choc'],['b',0.45,-7,0.12,'gumdrop']],'chocFrog'),
 g21H('Candy Cane Corner',3,[[0,0],[0,-5],[3.2,-5]],1.3,[['b',1.5,-4.65,0.12,'gumdrop']],'pepperPenguin'),
 g21H('Cotton Candy Clouds',3,[[0,0],[0,-9]],1.5,[['z',-0.75,-2.6,0.2,-3.8,'cotton'],['z',-0.2,-5,0.75,-6.2,'cotton']],'cottonSheep'),
 g21H('Cupcake Castle',3,[[0,0],[0,-9]],1.4,[['n',0,-4.4,0,1.4,0.27,0.3,'cupcake'],['b',0.36,-2.4,0.13,'gumdrop']],'cupcakeQueen'),
 g21H('Jelly Bean Pinball',4,[[0,0],[0.3,-3.2],[-0.2,-6.5],[0,-10]],2.0,[['b',-0.5,-2.8,0.13,'jellybean'],['b',0.5,-2.8,0.13,'jellybean'],['b',0,-3.9,0.15,'jellybean'],['b',-0.55,-5,0.13,'jellybean'],['b',0.6,-5.2,0.13,'jellybean'],['b',0.2,-7,0.14,'jellybean'],['b',-0.5,-7.8,0.13,'jellybean'],['b',0.55,-8.6,0.13,'jellybean']],'jellyBean'),
 g21H('Marshmallow Bridge',3,[[0,0],[0,-10]],2.0,[['h',-1.0,-3.4,-0.36,-7,'choc'],['h',0.36,-3.4,1.0,-7,'choc']],'marshmallowMan'),
 g21Loop('Donut Loop',3,7.6,[['p',0,-1.6,0,0.2,3.4]],'donutCop'),
 g21H('Licorice Twist',3,[[0,0],[0,-2.6],[-1.8,-4.2],[-1.8,-6.2],[0,-7.8],[0,-9.6]],1.3,[],'licoriceSnake'),
 g21H('Sprinkle Slide',3,[[0,0],[0,-10.5]],1.4,[['c',-0.7,-2,0.7,-8,0,-0.9,0,'hill'],['b',0.32,-5,0.12,'gumdrop'],['b',-0.32,-6.5,0.12,'gumdrop']],'coneFace'),
 g21H('Gingerbread House',3,[[0,0],[0,-10]],1.4,[['g',0,-4.4,0,0.6,0.3,2.6,0,'door'],['n',0,-7.2,0,1.4,0.27,0.3,'cupcake']],'gingerbreadMan'),
 g21H('Caramel Swamp',3,[[0,0],[0,-9.5]],1.6,[['z',-0.8,-2.8,0.0,-4.0,'caramel'],['z',0.0,-4.6,0.8,-5.8,'caramel'],['z',-0.8,-6.6,0.0,-7.6,'caramel']],'caramelTurtle'),
 g21H('Rock Candy Cave',3,[[0,0],[0,-9.5]],1.6,[['b',-0.38,-3,0.13,'rockcandy'],['b',0.4,-3.6,0.13,'rockcandy'],['n',0,-5.4,0,1.6,0.27,0.3,'cave'],['b',-0.4,-7.2,0.13,'rockcandy']],'candyTroll'),
 g21H('Bubble Gum Pop',3,[[0,0],[0,-9.5]],1.6,[['pu',-0.3,-3.4,0.17,3,0.5,0,'bubble'],['pu',0.3,-5.2,0.17,3,0.5,0.5,'bubble'],['pu',-0.2,-7,0.17,2.4,0.5,0.2,'bubble']],'gumBlob'),
 g21H('Taffy Pull',4,[[0,0],[0,-11]],1.5,[['g',0,-4,0,0.55,0.32,2.6,0,'taffy'],['g',0,-4.5,0,0.55,0.32,2.6,Math.PI,'taffy'],['g',0,-7.6,0,0.55,0.32,2.2,1,'taffy']],'taffyCat'),
 g21H('Cake Tower',4,[[0,0],[0,-10.5]],1.5,[['c',-0.75,-2.6,0.75,-8.4,0,1.0,0,'hill'],['p',0,-2.2,0,0.22,4.2],['b',0.35,-5.8,0.12,'gumdrop']],'birthdayCake'),
 g21H("Candy Queen's Palace",4,[[0,0],[0,-12]],1.6,[['p',0,-2,0,0.22,3.8],['g',0,-4.6,0,0.6,0.3,2.4,0,'taffy'],['n',0,-7.4,0,1.6,0.27,0.3,'cupcake'],['b',-0.4,-9.6,0.12,'gumdrop'],['b',0.4,-10.2,0.12,'gumdrop']],'candyQueen')];
var GP_PIRATE=[
 g21H('Dock Start',2,[[0,0],[0,-7]],1.3,[],'parrot'),
 g21H('Treasure Beach',3,[[0,0],[0,-9.5]],1.6,[['s',-0.8,-2.6,0.15,-4],['s',-0.15,-5.4,0.8,-6.8],['b',-0.4,-7.8,0.12,'palm']],'crab'),
 g21H('Cannon Cove',3,[[0,0],[0,-9.5]],1.6,[['b',-0.4,-3,0.14],['b',0.4,-3.9,0.14],['b',-0.25,-5.4,0.14],['b',0.45,-6.6,0.13],['b',-0.4,-7.6,0.13]],'pirateCaptain'),
 g21H('Shark Waters',3,[[0,0],[0,-10]],2.2,[['h',-1.1,-2.8,0.2,-3.6,'sea'],['h',-0.2,-5,1.1,-5.8,'sea'],['h',-1.1,-7.2,0.2,-8,'sea']],'shark'),
 g21H('Plank Walk',3,[[0,0],[0,-10]],2.0,[['h',-1.0,-3,-0.33,-7.4,'sea'],['h',0.33,-3,1.0,-7.4,'sea']],'pirateCat'),
 g21H('Sunken Ship',3,[[0,0],[0,-9]],1.4,[['n',0,-4.4,0,1.4,0.27,0.3,'wreck'],['b',0.36,-6.8,0.13]],'octopus'),
 g21H('Whirlpool',3,[[0,0],[0,-9]],2.2,[['G',0,-4.4,1.0,1.2,'spin']],'seaTurtle'),
 g21H('Skull Rock',3,[[0,0],[0,-9]],1.4,[['n',0,-4.6,0,1.4,0.27,0.3,'skull'],['b',-0.36,-2.6,0.13]],'skeletonPirate'),
 g21H('Anchor Swing',3,[[0,0],[0,-9.5]],1.8,[['b',-0.72,-4.6,0.16,'rock'],['sw',-0.72,-4.6,0.82,0.06,'s',0.55,3.4,Math.PI/2,'anchor']],'whale'),
 g21H('Mermaid Lagoon',3,[[0,0],[0,-9.5]],1.8,[['c',-0.9,-2.8,0.9,-4.6,1.0,0,0,'wave'],['c',-0.9,-5.4,0.9,-7.2,-1.0,0,0,'wave']],'mermaid'),
 g21H('Barrel Run',4,[[0,0],[0,-11]],1.8,[['mb',0,-3.8,0,0.18,0.36,3.0,0,'barrel'],['mb',0,-6,0,0.18,0.36,2.6,1.4,'barrel'],['mb',0,-8.2,0,0.18,0.36,3.2,2.6,'barrel']],'piratePig'),
 g21H('Treasure Map',3,[[0,0],[0,-2.4],[1.8,-4],[1.8,-5.8],[-0.2,-7.4],[-0.2,-9.2]],1.3,[],'pirateMonkey'),
 g21Loop('Lighthouse Loop',3,7.6,[['b',-0.45,-6.4,0.12]],'lighthouse'),
 g21H('Jellyfish Reef',3,[[0,0],[0,-9.5]],1.7,[['b',-0.45,-3,0.14,'jelly'],['b',0.45,-3.4,0.14,'jelly'],['b',0,-4.8,0.15,'jelly'],['b',-0.5,-6.2,0.13,'jelly'],['b',0.5,-6.6,0.13,'jelly'],['b',0,-7.8,0.13,'coral']],'jellyfish'),
 g21H('Kraken Tentacles',4,[[0,0],[0,-11]],1.9,[['b',0.77,-4,0.16,'rock'],['sw',0.77,-4,0.8,0.06,'s',0.5,3.2,-Math.PI/2,'tentacle'],['b',-0.77,-7.2,0.16,'rock'],['sw',-0.77,-7.2,0.8,0.06,'s',0.5,2.8,Math.PI/2,'tentacle']],'kraken'),
 g21H("Crow's Nest",4,[[0,0],[0,-10.5]],1.5,[['c',-0.75,-3,0.75,-8.6,0,0.9,0,'hill'],['b',-0.32,-5.6,0.12,'palm']],'seagull'),
 g21H('Ghost Ship',4,[[0,0],[0,-11]],1.5,[['g',0,-3.8,0,1.42,0,2.4,0,'fade'],['g',0,-6.4,0,1.42,0,2.0,0.4,'fade'],['g',0,-8.8,0,1.42,0,2.8,0.7,'fade']],'ghostPirate'),
 g21H('Treasure Chest',4,[[0,0],[0,-12]],1.8,[['c',-0.9,-2.6,0.9,-4.2,0.9,0,0,'wave'],['b',-0.4,-5.4,0.14],['b',0.4,-6,0.14],['g',0,-8.4,0,0.6,0.34,2.4,0],['b',0,-10.2,0.12,'coral']],'treasureChest')];
var GP_SPACE=[
 g21H('Launch Pad',2,[[0,0],[0,-7.5]],1.3,[['p',0,-1.6,0,0.2,3.0]],'rocketBig'),
 g21H('Asteroid Field',3,[[0,0],[0,-9.5]],1.6,[['b',-0.38,-3,0.14],['b',0.42,-3.8,0.13],['b',-0.1,-5.2,0.15],['b',0.45,-6.6,0.13],['b',-0.42,-7.4,0.13]],'spaceRock'),
 g21H('Moon Craters',3,[[0,0],[0,-9.5]],1.6,[['G',-0.4,-3.4,0.55,1.3,'pull','grav'],['G',0.4,-5.4,0.55,1.3,'pull','grav'],['G',-0.35,-7.2,0.5,1.2,'pull','grav']],'moonFace'),
 g21H('Alien Base',3,[[0,0],[0,-9]],1.4,[['n',0,-4.6,0,1.4,0.27,0.3,'dock'],['b',0.36,-2.6,0.13]],'alien'),
 g21H('Gravity Well',3,[[0,0],[0,-9.5]],2.0,[['b',0.25,-4.6,0.22,'planet'],['G',0.25,-4.6,1.0,1.6,'pull','grav']],'ringPlanet'),
 g21H('Comet Dash',3,[[0,0],[0,-10]],1.6,[['mb',0,-4.2,0,0.17,0.4,2.4,0,'comet'],['g',0,-7,0,0.6,0.34,2.6,0,'comet']],'comet'),
 g21H('Space Station',3,[[0,0],[0,-4.6],[2.6,-4.6],[2.6,-8]],1.4,[['n',2.6,-6.4,0,1.4,0.27,0.3,'dock']],'astronaut'),
 g21H('Low Gravity Jump',3,[[0,0],[0,-9.5]],1.4,[['r',0,-2.2,0,1.35,0.8,0.45],['h',-0.7,-3.2,0.7,-5.0,'nebula']],'spaceBunny'),
 g21H('Black Hole',3,[[0,0],[0,-10]],2.2,[['H',0.3,-4.8,0.3,'black'],['G',0.3,-4.8,1.0,1.0,'spin']],'robotBig'),
 g21H('Satellite Spin',4,[[0,0],[0,-10]],2.2,[['b',0,-4.8,0.16,'sat'],['sw',0,-4.8,0.62,0.05,'r',0,6,0,'sat',2]],'satellite'),
 g21H('Mars Rover',3,[[0,0],[0,-3],[-1.4,-4.6],[-1.4,-8.4]],1.5,[['z',-2.15,-5.6,-0.65,-6.6,'dust'],['b',-1.0,-7.4,0.13,'rock']],'rover',{v:'mars'}),
 g21H('Wormhole',3,[[0,0],[0,-10]],1.6,[['w',-0.45,-4.8,0.45,-4.8],['T',0,-3.2,0,-6.6,0,'worm']],'spaceCat'),
 g21Loop('Star Loop',3,7.6,[['b',0.45,-6.3,0.12]],'starBuddy'),
 g21H('Meteor Shower',4,[[0,0],[0,-11]],1.8,[['b',-0.4,-3,0.14,'meteor'],['b',0.45,-3.6,0.13,'meteor'],['mb',0,-5.6,0,0.18,0.36,2.8,0,'meteor'],['b',-0.4,-7.6,0.13,'meteor'],['b',0.4,-8.4,0.13,'meteor']],'meteorBuddy'),
 g21H("Saturn's Rings",3,[[0,0],[0,-3.6],[1.8,-5.4],[1.8,-7.4],[0.2,-9]],1.3,[['b',0.95,-5.4,0.2,'planet']],'saturn'),
 g21H('UFO Abduction',3,[[0,0],[0,-10]],1.8,[['h',-0.9,-4.4,0.9,-6.4,'nebula'],['T',0,-3.4,0,-7.2,0,'ufo']],'ufo'),
 g21H('Nebula Cloud',3,[[0,0],[0,-9.5]],1.6,[['z',-0.8,-2.8,0.15,-4.4,'nebula'],['z',-0.15,-5.4,0.8,-7,'nebula']],'spaceJelly'),
 g21H('Galaxy Finale',4,[[0,0],[0,-12]],2.0,[['b',-0.35,-3.4,0.2,'planet'],['G',-0.35,-3.4,0.9,1.3,'pull','grav'],['g',0,-6,0,0.7,0.34,2.4,0,'comet'],['w',-0.5,-8.4,0.5,-8.4],['T',0.62,-7.6,0,-9.8,0,'worm']],'alienKing')];

// v22 Bonus Holes (6). New golf-only pieces: ['kp',x,z,r] knockable pin (a light pin: the ball knocks it over and loses 30% speed,
// it never deflects the ball); ['tt',x0,z0,x1,z1,acc] teeter bridge along -z (tips toward whichever half the ball is on).
var GP_BONUS=[
 g21H('Bowling Alley Run',3,[[0,0],[0,-9]],1.0,[['z',-0.5,-1.5,-0.38,-8.2,'gutter'],['z',0.38,-1.5,0.5,-8.2,'gutter'],['kp',0,-7.55,0.055],['kp',-0.15,-7.85,0.055],['kp',0.15,-7.85,0.055],['kp',-0.3,-8.15,0.055],['kp',0,-8.15,0.055],['kp',0.3,-8.15,0.055]],'trophy'),
 g21H('Teeter Bridge',3,[[0,0],[0,-10]],1.8,[['h',-0.9,-3.4,-0.27,-7.6,'pond'],['h',0.27,-3.4,0.9,-7.6,'pond'],['tt',-0.27,-7.6,0.27,-3.4,1.3]],'starBuddy'),
 g21H('Spinning Teacups',3,[[0,0],[0,-9]],2.0,[['b',-0.62,-4.6,0.27,'teacup'],['b',0.62,-4.6,0.27,'teacup'],['b',0,-6.5,0.27,'teacup']],'cupcakeQueen'),
 g21H('Volcano Hill',3,[[0,0],[0,-9.2]],1.6,[['c',-0.8,-3.4,0.8,-5.7,0,1.25,0,'hill'],['G',0,-6.4,0.42,0.9,'pull'],['c',-0.8,-7.0,0.8,-8.3,0,-1.5,0,'hill'],['h',-0.8,-8.5,0.8,-9.6,'lava']],'volcanoFace',{c:[0,-6.4]}),
 g21H('Split Path Maze',3,[[0,0],[0,-10]],2.4,[['w',0,-1.7,0,-8.0],['g',-0.6,-4.0,0,1.15,0.55,2.6,0],['g',-0.6,-6.0,0,1.15,0.55,2.2,0.5],['w',0,-3.4,0.7,-3.4],['w',0.45,-5.4,1.2,-5.4],['w',0,-7.2,0.7,-7.2]],'robotBig',{c:[0,-9.3]}),
 g21H('Rainbow Slide',3,[[0,0],[0,-3],[1.2,-4.6],[1.2,-6.6],[0,-8.2],[0,-10]],1.1,[['c',-0.5,-0.6,0.5,-2.8,0,-0.5,0,'wave'],['c',0.7,-4.8,1.7,-6.4,0,-0.5,0,'wave'],['b',-0.32,-9.0,0.1,'star'],['b',0.34,-9.35,0.1,'star'],['b',0,-8.6,0.08,'star']],'lollipopKid')];
GOLF_PACKS.iceking={name:'Icy Kingdom',em:'❄️',sub:'Slippery ice, snowballs and bowling TV pictures',sty:'iceking',holes:GP_ICE};
GOLF_PACKS.dino={name:'Dinosaur Island',em:'🦖',sub:'Lava, tar pits and a swinging T-Rex tail',sty:'dinoisle',holes:GP_DINO};
GOLF_PACKS.candy={name:'Candy Kingdom',em:'🍭',sub:'Gumdrop boost pads and chocolate rivers',sty:'candyk',holes:GP_CANDY};
GOLF_PACKS.pirate={name:'Pirate Seas',em:'🏴‍☠️',sub:'Wave currents, shipwrecks and a kraken',sty:'pirate',holes:GP_PIRATE};
GOLF_PACKS.space={name:'Outer Space Adventure',em:'🪐',sub:'Low gravity, planets and wormholes',sty:'spacead',holes:GP_SPACE};
GOLF_PACKS.bonus={name:'Bonus Holes',em:'🎁',sub:'6 crazy holes: bowling pins, teeter bridge, teacups',sty:'bonus',holes:GP_BONUS,six:true};
GOLF_PACKS.classic.em='⛳';GOLF_PACKS.classic.sub='The original 18 holes (4 looks)';

var GOLF_ROUNDS={bonus:{label:'6 Bonus Holes',holes:[0,1,2,3,4,5]},front:{label:'9 Holes – Front',holes:[0,1,2,3,4,5,6,7,8]},back:{label:'9 Holes – Back',holes:[9,10,11,12,13,14,15,16,17]},full:{label:'18 Holes',holes:[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17]}};
var GOLF_NAME='Mini Golf Bowling',GOLF_MAX=8,G_CUP=0.16,G_CUP_PULL_R=0.3,G_CUP_PULL=1.1,G_WALL_TH=0.065,G_RAMP_H=0.22,G_RAMP_A=2.6,G_LOOP_R=0.38,G_LOOP_V=2.6,G_SHOT_MAX=25;
var golf={round:'front',list:[],idx:0,hole:0,cur:0,scores:[],t:0,P:null,prev:null,shotT:0,yaw:0,res:null};
try{var gr0=localStorage.getItem('strikeZoneGolfRound');if(GOLF_ROUNDS[gr0])golf.round=gr0;}catch(e){}
golf.course='mixed';try{var gc0=localStorage.getItem('strikeZoneGolfCourse');if(['mixed','racing','royal','space'].indexOf(gc0)>=0)golf.course=gc0;}catch(e){}
var GOLF_COURSES={mixed:'🎨 Mixed',racing:'🏁 Racing',royal:'🏰 Royal Castle',space:'🚀 Starry Space'};
golf.pack='classic';try{var gk0=localStorage.getItem('strikeZoneGolfPack');if(GOLF_PACKS[gk0])golf.pack=gk0;}catch(e){}if(golf.pack!=='classic')GOLF_HOLES=GOLF_PACKS[golf.pack].holes;
function golfSetPack(id){if(!GOLF_PACKS[id])return;golf.pack=id;GOLF_HOLES=GOLF_PACKS[id].holes;if(window.__G)window.__G.HOLES=GOLF_HOLES;try{localStorage.setItem('strikeZoneGolfPack',id)}catch(e){}}
function gDir(a){return [Math.sin(a),-Math.cos(a)];}
function gLocal(o,x,z){var dx=x-o.x,dz=z-o.z;return [dx*o.dx+dz*o.dz,dx*o.nx+dz*o.nz];} // [u along dir, s to the right]
function gWorld(o,u,s){return [o.x+o.dx*u+o.nx*s,o.z+o.dz*u+o.nz*s];}
function gFrame(x,z,a){var d=gDir(a);return {x:x,z:z,a:a,dx:d[0],dz:d[1],nx:-d[1],nz:d[0]};}
function golfCompile(H){var P={H:H,segs:[],circ:[],sand:[],water:[],ramps:[],loops:[],mills:[],gates:[],tunnels:[],poly:[],ice:[],slow:[],pads:[],cur:[],wells:[],holes:[],mb:[],arms:[],pops:[],tps:[],kp:[],tt:[],cup:{x:H.c[0],z:H.c[1]},path:H.w,par:H.p};
  for(var i=0;i<H.f.length;i+=2)P.poly.push([H.f[i],H.f[i+1]]);
  function seg(x1,z1,x2,z2,th,k){P.segs.push({x1:x1,z1:z1,x2:x2,z2:z2,th:th||0,k:k||'w'});}
  for(var j=0;j<P.poly.length;j++){var a=P.poly[j],b=P.poly[(j+1)%P.poly.length];seg(a[0],a[1],b[0],b[1],0.025,'edge');}
  H.o.forEach(function(it){var k=it[0];
    if(k==='w')seg(it[1],it[2],it[3],it[4],G_WALL_TH,'w');
    else if(k==='b')P.circ.push({x:it[1],z:it[2],r:it[3],sk:it[4]});
    else if(k==='s')P.sand.push(gRect(it,5));
    else if(k==='i')P.ice.push(gRect(it,5));else if(k==='z')P.slow.push(gRect(it,5));
    else if(k==='c'){var rc=gRect(it,9);rc.fx=it[5];rc.fz=it[6];rc.per=it[7]||0;rc.sk=it[8]||'wave';P.cur.push(rc);}
    else if(k==='p'){var op=gFrame(it[1],it[2],it[3]);op.r=it[4]||0.2;op.boost=it[5]||3.4;P.pads.push(op);}
    else if(k==='G')P.wells.push({x:it[1],z:it[2],R:it[3],k:it[4],mode:it[5]||'pull',sk:it[6]});
    else if(k==='H')P.holes.push({x:it[1],z:it[2],r:it[3],sk:it[4]||'pit'});
    else if(k==='mb'){var om=gFrame(it[1],it[2],it[3]);om.r=it[4];om.amp=it[5];om.per=it[6];om.ph=it[7]||0;om.sk=it[8]||'ball';P.mb.push(om);}
    else if(k==='sw')P.arms.push({x:it[1],z:it[2],len:it[3],th:it[4],mode:it[5],amp:it[6],per:it[7],a0:it[8],sk:it[9]||'bar',n:it[10]||1,seg:{th:it[4],k:'arm'}});
    else if(k==='pu')P.pops.push({x:it[1],z:it[2],r:it[3],per:it[4],on:it[5],ph:it[6]||0,sk:it[7]||'bubble'});
    else if(k==='T')P.tps.push({x:it[1],z:it[2],x2:it[3],z2:it[4],a2:it[5],r:0.17,sk:it[6]||'portal'});
    else if(k==='h')P.water.push(gRect(it,5));
    else if(k==='kp')P.kp.push({x:it[1],z:it[2],r:it[3],down:0,dx:0,dz:-1,t:0});
    else if(k==='tt'){var rt=gRect(it,9);rt.acc=it[5];rt.tilt=-1;rt.mid=(rt.z0+rt.z1)/2;P.tt.push(rt);}
    else if(k==='m'){var o=gFrame(it[1],it[2],it[3]),w=it[4],hw=w/2,op=0.2,D=0.25;o.w=w;o.per=it[5];P.mills.push(o);
      function ls(u1,s1,u2,s2){var p=gWorld(o,u1,s1),q=gWorld(o,u2,s2);seg(p[0],p[1],q[0],q[1],0.01,'mill');}
      ls(-D,-hw,-D,-op);ls(-D,op,-D,hw);ls(D,-hw,D,-op);ls(D,op,D,hw);ls(-D,-op,D,-op);ls(-D,op,D,op);
      }
    else if(k==='n'){var on=gFrame(it[1],it[2],it[3]),nhw=it[4]/2,nop=it[5],nD=it[6];on.w=it[4];on.op=nop;on.D=nD;on.sk=it[7];P.tunnels.push(on);
      function ns(u1,s1,u2,s2){var p=gWorld(on,u1,s1),q=gWorld(on,u2,s2);seg(p[0],p[1],q[0],q[1],0.01,'tunnel');}
      ns(-nD,-nhw,-nD,-nop);ns(-nD,nop,-nD,nhw);ns(nD,-nhw,nD,-nop);ns(nD,nop,nD,nhw);ns(-nD,-nop,nD,-nop);ns(-nD,nop,nD,nop);}
    else if(k==='g'){var o2=gFrame(it[1],it[2],it[3]);o2.w=it[4];o2.amp=it[5];o2.per=it[6];o2.ph=it[7]||0;o2.fade=it[8]==='fade';o2.sk=it[8]&&it[8]!=='fade'?it[8]:null;o2.seg={th:0.05,k:'gate'};P.gates.push(o2);}
    else if(k==='r'){var o3=gFrame(it[1],it[2],it[3]);o3.w=it[4];o3.len=it[5];o3.gs=it[6]||1;P.ramps.push(o3);[-1,1].forEach(function(sd){var a1=gWorld(o3,0,sd*(o3.w/2+0.03)),a2=gWorld(o3,o3.len,sd*(o3.w/2+0.03));seg(a1[0],a1[1],a2[0],a2[1],0.03,'ramp');});}
    else if(k==='l'){var o4=gFrame(it[1],it[2],it[3]);P.loops.push(o4);}});
  return P;}
function gRect(it,ki){return {x0:Math.min(it[1],it[3]),x1:Math.max(it[1],it[3]),z0:Math.min(it[2],it[4]),z1:Math.max(it[2],it[4]),sk:it[ki]};}
// v21 moving pieces (all pure functions of golf.t, so the solver / audit / renderer agree)
function golfMbPos(o,t){var off=o.amp*Math.sin(t*2*Math.PI/o.per+o.ph);return gWorld(o,0,off);}
function golfMbVel(o,t){var v=o.amp*2*Math.PI/o.per*Math.cos(t*2*Math.PI/o.per+o.ph);return [o.nx*v,o.nz*v];}
function golfArmAng(o,t){return o.mode==='r'?o.a0+t*2*Math.PI/o.per:o.a0+o.amp*Math.sin(t*2*Math.PI/o.per);}
function golfArmW(o,t){return o.mode==='r'?2*Math.PI/o.per:o.amp*2*Math.PI/o.per*Math.cos(t*2*Math.PI/o.per);}
// pop-ups: scale 0 -> 1 over 0.25 s, held, back to 0 over 0.25 s; the collider radius is r*scale, so what you see is what you hit
function golfPopS(o,t){var u=((t/o.per+o.ph)%1+1)%1*o.per,on=o.on*o.per,e=0.25;if(u>=on)return 0;return Math.min(1,u/e,(on-u)/e);}
function golfGateOn(o,t){if(!o.fade)return 1;var u=((t/o.per/2+o.ph+0.37)%1+1)%1;return u<0.62?1:0;} // fade gates: solid (and drawn) 62% of the time
function golfMillAngle(o,t){return t*2*Math.PI/o.per;}
// v20: each of the 4 sails is the drawn rectangle (radius 0.12..0.56 from a hub 0.62 m up, 0.15 m wide on the leading side, 1.2 cm thick)
// in the vertical plane 0.32 m in front of the tunnel; the ball (a sphere) is tested against it in 3D and pushed out sideways/back
var G_HUB_Y=0.62,G_BL_U=-0.32,G_BL_R0=0.12,G_BL_R1=0.56,G_BL_W=0.15,G_BL_T=0.006;
function golfBladeHit(b,o,t,e){var l=gLocal(o,b.x,b.z),du=l[0]-G_BL_U,R=BALL_R+G_BL_T;if(du>R||du<-R)return 0;var th=golfMillAngle(o,t),px=l[1],py=BALL_R-G_HUB_Y,bs=null;
  for(var k=0;k<4;k++){var a=th+k*Math.PI/2,Ax=Math.sin(a),Ay=-Math.cos(a),Bx=Math.cos(a),By=Math.sin(a),r=px*Ax+py*Ay,w=px*Bx+py*By;r=r<G_BL_R0?G_BL_R0:r>G_BL_R1?G_BL_R1:r;w=w<0?0:w>G_BL_W?G_BL_W:w;
    var ds=px-(r*Ax+w*Bx),dy=py-(r*Ay+w*By),d2=ds*ds+dy*dy+du*du;if(!bs||d2<bs.d2)bs={d2:d2,ds:ds,dy:dy,r:r,w:w,Ax:Ax,Bx:Bx};}
  if(bs.d2>=R*R)return 0;var Hh=Math.sqrt(du*du+bs.ds*bs.ds),hu,hs;if(Hh>1e-6){hu=du/Hh;hs=bs.ds/Hh;}else{hu=-1;hs=0;Hh=0;}
  var Ht=Math.sqrt(Math.max(0,R*R-bs.dy*bs.dy)),mv=Ht-Hh;b.x+=(o.dx*hu+o.nx*hs)*mv;b.z+=(o.dz*hu+o.nz*hs)*mv;
  var om=2*Math.PI/o.per,vsb=om*(bs.r*bs.Bx-bs.w*bs.Ax),vu=b.vx*o.dx+b.vz*o.dz,vs=b.vx*o.nx+b.vz*o.nz-vsb,vn=vu*hu+vs*hs;
  gTouch=1;gCNx=o.dx*hu+o.nx*hs;gCNz=o.dz*hu+o.nz*hs;if(vn>=0)return 0;vu-=(1+e)*vn*hu;vs-=(1+e)*vn*hs;vs+=vsb;b.vx=o.dx*vu+o.nx*vs;b.vz=o.dz*vu+o.nz*vs;return -vn;}
function golfMillBlocked(o,t){var th=golfMillAngle(o,t);for(var k=0;k<4;k++){var a=th+k*Math.PI/2;a=Math.atan2(Math.sin(a),Math.cos(a));if(Math.abs(a)<0.26)return true;}return false;}
function golfGateOff(o,t){return o.amp*Math.sin(t*2*Math.PI/o.per+(o.ph||0));}
function golfGateVel(o,t){return o.amp*2*Math.PI/o.per*Math.cos(t*2*Math.PI/o.per+(o.ph||0));}
function gInPoly(P,x,z){var c=false,p=P.poly;for(var i=0,j=p.length-1;i<p.length;j=i++){var a=p[i],b=p[j];if(((a[1]>z)!==(b[1]>z))&&(x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0]))c=!c;}return c;}
function gInRect(r,x,z){return x>=r.x0&&x<=r.x1&&z>=r.z0&&z<=r.z1;}
// circle (ball) vs a segment with a little thickness; e = restitution; mvx/mvz = the segment's own velocity (moving gate)
var gTouch=0,gCNx=0,gCNz=0;function gTouchLog(kind,i,b){if(gTouch&&golf.onContact)golf.onContact(kind,i,b,gCNx,gCNz);gTouch=0;}
function gSeg(b,s,e,mvx,mvz){var ex=s.x2-s.x1,ez=s.z2-s.z1,L2=ex*ex+ez*ez,t=L2?((b.x-s.x1)*ex+(b.z-s.z1)*ez)/L2:0;t=t<0?0:t>1?1:t;
  var cx=s.x1+ex*t,cz=s.z1+ez*t,dx=b.x-cx,dz=b.z-cz,d=Math.sqrt(dx*dx+dz*dz),R=BALL_R+(s.th||0);if(d>=R)return 0;
  var nx,nz;if(d>1e-6){nx=dx/d;nz=dz/d;}else{nx=-ez;nz=ex;var l=Math.hypot(nx,nz)||1;nx/=l;nz/=l;}gTouch=1;gCNx=nx;gCNz=nz;
  b.x=cx+nx*R;b.z=cz+nz*R;var rvx=b.vx-(mvx||0),rvz=b.vz-(mvz||0),vn=rvx*nx+rvz*nz;if(vn>=0)return 0;
  rvx-=(1+e)*vn*nx;rvz-=(1+e)*vn*nz;var tx=rvx-(rvx*nx+rvz*nz)*nx,tz=rvz-(rvx*nx+rvz*nz)*nz;rvx-=tx*0.04;rvz-=tz*0.04;b.vx=rvx+(mvx||0);b.vz=rvz+(mvz||0);return -vn;}
function golfAimYaw(P,x,z){var w=P.path,best=0,bd=1e9;for(var i=0;i<w.length-1;i++){var a=w[i],b=w[i+1],ex=b[0]-a[0],ez=b[1]-a[1],L2=ex*ex+ez*ez,t=L2?((x-a[0])*ex+(z-a[1])*ez)/L2:0;t=Math.max(0,Math.min(1,t));
    var d=Math.hypot(x-a[0]-ex*t,z-a[1]-ez*t);if(d<bd-1e-9){bd=d;best=i;}}
  var tg=w[best+1];if(Math.hypot(tg[0]-x,tg[1]-z)<0.7&&best+2<w.length)tg=w[best+2];
  if(Math.hypot(tg[0]-x,tg[1]-z)<0.05)tg=w[w.length-1];return Math.atan2(tg[0]-x,-(tg[1]-z));}
function golfRemain(P,x,z){var w=P.path,best=0,bd=1e9,bt=0;for(var i=0;i<w.length-1;i++){var a=w[i],b=w[i+1],ex=b[0]-a[0],ez=b[1]-a[1],L2=ex*ex+ez*ez,t=L2?((x-a[0])*ex+(z-a[1])*ez)/L2:0;t=Math.max(0,Math.min(1,t));
    var d=Math.hypot(x-a[0]-ex*t,z-a[1]-ez*t);if(d<bd){bd=d;best=i;bt=t;}}
  var r=bd,s=w[best],e=w[best+1];r+=Math.hypot(e[0]-s[0],e[1]-s[1])*(1-bt);for(var k=best+1;k<w.length-1;k++)r+=Math.hypot(w[k+1][0]-w[k][0],w[k+1][1]-w[k][1]);return r;}
// one physics tick of the golf ball (dt = DT; 2 substeps). Returns nothing; sets golf.res when a shot ends ('stop','sink','oob')
var gSnd=0;
function golfStep(dt){golf.t+=dt;if(state!=='roll'||!golf.P)return;var P=golf.P,b=ball;golf.shotT+=dt;gSnd-=dt;
  if(b.sink){b.sink+=dt;var k=Math.min(1,b.sink/0.35);b.x+=(P.cup.x-b.x)*0.25;b.z+=(P.cup.z-b.z)*0.25;b.y=BALL_R-0.3*k;b.vx*=0.8;b.vz*=0.8;if(b.sink>0.45){b.rolling=false;golfShotEnd('sink');}return;}
  // v27 Power Shot: a power stroke (up to 1.5x launch speed) runs 3 sub-steps instead of 2, so it never moves farther per sub-step
  // than the fastest normal stroke (no tunnelling through walls or past the cup); normal strokes keep exactly 2
  var n=b.pw?3:2,h=dt/n;for(var it=0;it<n;it++){if(golfSub(P,b,h))return;}
  if(snd&&snd.roll)snd.roll(b.loop||b.fly?0:Math.hypot(b.vx,b.vz)*0.7,false);
  if(golf.shotT>G_SHOT_MAX){b.vx=b.vz=0;b.loop=null;b.fly=null;golfSettle(P,b);golfShotEnd('stop');}}
function golfSettle(P,b){b.y=BALL_R;if(!gInPoly(P,b.x,b.z)){b.x=golf.prev.x;b.z=golf.prev.z;}}
// v20: a flying ball only meets the edge rail where the drawn rail is (0.2 m high); above it the ball sails over (and lands out of bounds)
// v20: a ball caught between a moving gate's end and a rail is squeezed out along the gate's normal (instead of being pushed into the rail)
function golfSqueeze(P,b){for(var i=0;i<P.segs.length;i++){gTouch=0;gSeg(b,P.segs[i],0.7);gTouchLog(P.segs[i].k,i,b);}
  for(var g=0;g<P.gates.length;g++){var go=P.gates[g],sg=go.seg,l=gLocal(go,b.x,b.z),c=golfGateOff(go,golf.t);if(!golfGateOn(go,golf.t))continue;var ds=l[1]-c,hl=go.w/2,ex=Math.abs(ds)>hl?Math.abs(ds)-hl:0,Rr=BALL_R+sg.th;
    if(ex>=Rr)continue;var need=Math.sqrt(Rr*Rr-ex*ex);if(Math.abs(l[0])>=need)continue;var sgn=l[0]>=0?1:-1,mv=sgn*need-l[0];b.x+=go.dx*mv;b.z+=go.dz*mv;
    var vu=b.vx*go.dx+b.vz*go.dz;if(vu*sgn<0.3){var dv=sgn*0.3-vu;b.vx+=go.dx*dv;b.vz+=go.dz*dv;}}}
function golfRailClear(y){var dy=y-0.135,Rr=BALL_R+0.065;if(dy<=0)return BALL_R;if(dy>=Rr)return -1;return Math.sqrt(Rr*Rr-dy*dy)-0.065;}
function golfWallClear(y,top){var dy=y-top;if(dy<=0)return BALL_R;if(dy>=BALL_R)return -1;return Math.sqrt(BALL_R*BALL_R-dy*dy);}
var G_RAIL_TOP=0.2,gSFly={x1:0,z1:0,x2:0,z2:0,th:0,k:'edge'};
function golfSub(P,b,h){var t=golf.t;
  if(b.loop&&b.loop.slow){var L=b.loop,o=L.o;L.v-=(9.8*Math.sin(L.ph)+0.4)*h;L.ph+=L.v/G_LOOP_R*h;if(L.ph<=0){var vb=L.v0;b.loop=null;var pe=gWorld(o,-0.02,L.lat*0.5);b.x=pe[0];b.z=pe[1];b.y=BALL_R;
      b.vx=-o.dx*vb*0.55+o.nx*L.vl*0.5;b.vz=-o.dz*vb*0.55+o.nz*L.vl*0.5;golf.loops.push('back');if(snd&&snd.thud)snd.thud(0.3);return false;}
    var ph1=L.ph,sl=L.lat*Math.max(0.5,1-ph1/1.2),p1=gWorld(o,0.05*Math.min(1,ph1*3)+G_LOOP_R*Math.sin(ph1)+0.75*ph1/(2*Math.PI),sl);b.x=p1[0];b.z=p1[1];b.y=BALL_R+G_LOOP_R*(1-Math.cos(ph1));var cv=L.v*Math.cos(ph1);b.vx=o.dx*cv;b.vz=o.dz*cv;return false;}
  if(b.loop){var L=b.loop,o=L.o;L.v*=(1-0.12*h);L.ph+=L.v/G_LOOP_R*h;var ph=Math.min(L.ph,2*Math.PI),u=0.05+G_LOOP_R*Math.sin(ph)+0.75*ph/(2*Math.PI),p=gWorld(o,u,(L.lat||0)*Math.max(0,1-ph/1.6));
    var px=b.x,pz=b.z;b.x=p[0];b.z=p[1];b.y=BALL_R+G_LOOP_R*(1-Math.cos(ph));b.vx=o.dx*L.v*Math.cos(ph);b.vz=o.dz*L.v*Math.cos(ph);
    if(L.ph>=2*Math.PI){b.loop=null;b.y=BALL_R;b.vx=o.dx*L.v*0.85;b.vz=o.dz*L.v*0.85;golf.loops.push('through');if(typeof sfx==='function')sfx('gem');}return false;}
  if(b.fly){b.fly.vy-=9.8*(b.fly.g||1)*h;b.y+=b.fly.vy*h;b.x+=b.vx*h;b.z+=b.vz*h;
    var gTop=b.y-G_RAIL_TOP;if(gTop<BALL_R&&!gInPoly(P,b.x,b.z)&&b.fly.vy<0){golfOOB(P,b);return true;}
    if(golf.pack!=='classic'&&!gInPoly(P,b.x,b.z)&&golfOutBy(P,b.x,b.z)>0.2){golfOOB(P,b);return true;}/* v21 courses: a jump that sails off the course is out at once (never flies through the scenery) */var gIn=gInPoly(P,b.x,b.z),gRc=golfRailClear(b.y),gWc=golfWallClear(b.y,G_RAMP_H+0.2);
    for(var i=0;i<P.segs.length;i++){var gS=P.segs[i],gC=gS.k==='edge'?(gIn?gRc:-1):gS.k==='ramp'?gWc:-1;if(gC<0)continue;gSFly.x1=gS.x1;gSFly.z1=gS.z1;gSFly.x2=gS.x2;gSFly.z2=gS.z2;gSFly.th=gS.th-(BALL_R-gC);gTouch=0;gSeg(b,gSFly,0.5);gTouchLog(gS.k,i,b);}
    if(b.y<=BALL_R){b.y=BALL_R;b.fly=null;b.vx*=0.8;b.vz*=0.8;if(snd&&snd.thud)snd.thud(0.4);
      for(var w=0;w<P.water.length;w++)if(gInRect(P.water[w],b.x,b.z)){golfOOB(P,b);return true;}for(var hz2=0;hz2<P.holes.length;hz2++)if(Math.hypot(b.x-P.holes[hz2].x,b.z-P.holes[hz2].z)<P.holes[hz2].r){golfOOB(P,b);return true;}
      if(!gInPoly(P,b.x,b.z)){golfOOB(P,b);return true;}}
    return false;}
  var v=Math.hypot(b.vx,b.vz),ax=0,az=0,onRamp=null,sand=false;
  for(var r=0;r<P.ramps.length;r++){var o=P.ramps[r],l=gLocal(o,b.x,b.z);if(l[0]>=0&&l[0]<=o.len&&Math.abs(l[1])<=o.w/2){onRamp=o;b.y=BALL_R+G_RAMP_H*l[0]/o.len;ax-=o.dx*G_RAMP_A;az-=o.dz*G_RAMP_A;}}
  if(!onRamp)b.y=BALL_R;
  for(var s=0;s<P.sand.length;s++)if(gInRect(P.sand[s],b.x,b.z))sand=true;
  var slow=false,ice=false;for(var s1=0;s1<P.slow.length;s1++)if(gInRect(P.slow[s1],b.x,b.z))slow=true;for(var s2=0;s2<P.ice.length;s2++)if(gInRect(P.ice[s2],b.x,b.z))ice=true;
  for(var cu=0;cu<P.cur.length;cu++){var C=P.cur[cu];if(gInRect(C,b.x,b.z)){var cm=(C.per?Math.sin(t*2*Math.PI/C.per):1)*Math.max(0,Math.min(1,1-(golf.shotT-8)/4));if(!C.per&&v<0.3)cm=0;ax+=C.fx*cm;az+=C.fz*cm;}} /* v21: a slow ball can settle on a slope, and currents fade after 8 s so no shot rocks for ever */
  for(var wl=0;wl<P.wells.length;wl++){var W=P.wells[wl],wx=W.x-b.x,wz=W.z-b.z,wd=Math.hypot(wx,wz);if(wd<W.R&&wd>1e-4){var wk=W.k*(1-0.5*wd/W.R)*(W.mode==='spin'?Math.max(0,1-golf.shotT/5):1);wx/=wd;wz/=wd;
      if(W.mode==='spin'){ax+=(-wz*wk+wx*wk*0.35);az+=(wx*wk+wz*wk*0.35);}else{ax+=wx*wk;az+=wz*wk;}}}
  for(var tq2=0;tq2<P.tt.length;tq2++){var TT=P.tt[tq2],onT=gInRect(TT,b.x,b.z),tg=onT?(b.z>TT.mid?-1:1):-1;TT.tilt+=Math.max(-4*h,Math.min(4*h,tg-TT.tilt));if(onT)az-=TT.acc*TT.tilt;} /* v22 teeter: near half down = rolls back, past the middle it tips forward */
  if(b.gp){var GP=b.gp,ex=b.x-GP.ox,ez=b.z-GP.oz,sA=ex*GP.fx+ez*GP.fz,lA=ex*GP.rx+ez*GP.rz;if(sA>=GP.D||sA<-0.3||Math.abs(lA)>3)b.gp=null;else{   /* v28 drawn-path putt */
    var lT=spinAt(GP.dv,(sA+0.6)/GP.D)*GP.D*GSPIN_G,vF=b.vx*GP.fx+b.vz*GP.fz,vL=b.vx*GP.rx+b.vz*GP.rz,aL=Math.max(-3,Math.min(3,((lT-lA)*Math.max(0.3,vF)/0.6-vL)*5));ax+=GP.rx*aL;az+=GP.rz*aL;}}
  var dc=Math.hypot(P.cup.x-b.x,P.cup.z-b.z);if(dc<G_CUP_PULL_R&&v<1.2&&dc>1e-4){ax+=(P.cup.x-b.x)/dc*G_CUP_PULL;az+=(P.cup.z-b.z)/dc*G_CUP_PULL;}
  b.vx+=ax*h;b.vz+=az*h;v=Math.hypot(b.vx,b.vz);
  var dec=(sand?4.6+1.4*v:slow?2.2+0.9*v:ice?0.2+0.07*v:0.8+0.3*v)*h;if(v>0){var nv=Math.max(0,v-dec);b.vx*=nv/v;b.vz*=nv/v;v=nv;}
  var ox=b.x,oz=b.z;b.x+=b.vx*h;b.z+=b.vz*h;
  for(var pd=0;pd<P.pads.length;pd++){var PD=P.pads[pd];if(Math.hypot(b.x-PD.x,b.z-PD.z)<PD.r){var vf3=b.vx*PD.dx+b.vz*PD.dz;if(vf3<PD.boost){b.vx+=PD.dx*(PD.boost-vf3);b.vz+=PD.dz*(PD.boost-vf3);if(!b.padT||t-b.padT>0.3){if(typeof sfx==='function'&&!golf.sim)sfx('gem');golf.pads=(golf.pads||0)+1;}b.padT=t;}}}
  if(!(b.tpT>t))for(var tp=0;tp<P.tps.length;tp++){var TP=P.tps[tp];if(Math.hypot(b.x-TP.x,b.z-TP.z)<TP.r){var tv=Math.max(1.4,Math.hypot(b.vx,b.vz)*0.9),td=gDir(TP.a2);b.x=TP.x2+td[0]*0.05;b.z=TP.z2+td[1]*0.05;b.vx=td[0]*tv;b.vz=td[1]*tv;b.tpT=t+0.8;golf.tele=(golf.tele||0)+1;if(typeof sfx==='function'&&!golf.sim)sfx('gem');ox=b.x;oz=b.z;break;}}
  // ramp top edge -> jump
  if(onRamp){var l2=gLocal(onRamp,b.x,b.z),vf=b.vx*onRamp.dx+b.vz*onRamp.dz;if(l2[0]>onRamp.len&&vf>0){b.fly={vy:vf*0.5,g:onRamp.gs};b.y=BALL_R+G_RAMP_H;golf.jumps++;return false;}}
  // loop entrance
  for(var lp=0;lp<P.loops.length;lp++){var lo=P.loops[lp],a0=gLocal(lo,ox,oz),a1=gLocal(lo,b.x,b.z);if(a0[0]<0&&a1[0]>=0&&Math.abs(a1[1])<0.32){var vf2=b.vx*lo.dx+b.vz*lo.dz;
      if(vf2>=G_LOOP_V){b.loop={o:lo,v:vf2,ph:0,lat:a1[1]};return false;}
      b.loop={o:lo,v:vf2,v0:vf2,ph:0,slow:true,lat:a1[1],vl:b.vx*lo.nx+b.vz*lo.nz};return false;}}
  // walls, windmill, gates, bumpers
  var hit=0,gW=0,gG=0;for(var i2=0;i2<P.segs.length;i2++){gTouch=0;hit=Math.max(hit,gSeg(b,P.segs[i2],0.7));if(gTouch)gW=1;gTouchLog(P.segs[i2].k,i2,b);}
  for(var m=0;m<P.mills.length;m++){gTouch=0;hit=Math.max(hit,golfBladeHit(b,P.mills[m],t,0.6));gTouchLog('blade',m,b);}
  for(var g=0;g<P.gates.length;g++){var go=P.gates[g],c=golfGateOff(go,t),gv=golfGateVel(go,t),e1=gWorld(go,0,c-go.w/2),e2=gWorld(go,0,c+go.w/2),sg=go.seg;sg.x1=e1[0];sg.z1=e1[1];sg.x2=e2[0];sg.z2=e2[1];
    if(!golfGateOn(go,t))continue;gTouch=0;hit=Math.max(hit,gSeg(b,sg,0.35,go.nx*gv,go.nz*gv));if(gTouch)gG=1;gTouchLog('gate',g,b);}
  for(var am=0;am<P.arms.length;am++){var AR=P.arms[am],aw=golfArmW(AR,t);for(var an=0;an<AR.n;an++){var aa=golfArmAng(AR,t)+an*Math.PI,ad=gDir(aa),sgA=AR.seg;sgA.x1=AR.x;sgA.z1=AR.z;sgA.x2=AR.x+ad[0]*AR.len;sgA.z2=AR.z+ad[1]*AR.len;
      var tq=Math.max(0,Math.min(AR.len,(b.x-AR.x)*ad[0]+(b.z-AR.z)*ad[1]));gTouch=0;hit=Math.max(hit,gSeg(b,sgA,0.5,aw*tq*Math.cos(aa),aw*tq*Math.sin(aa)));gTouchLog('arm',am,b);}}
  if(gG&&gW)golfSqueeze(P,b);
  if(b.gp&&(hit>0||gW||gG))b.gp=null;
  for(var q=0;q<P.circ.length;q++){var cb=P.circ[q],dx=b.x-cb.x,dz=b.z-cb.z,d=Math.hypot(dx,dz),R=cb.r+BALL_R;if(d<R&&d>1e-6){var nx=dx/d,nz=dz/d;b.x=cb.x+nx*R;b.z=cb.z+nz*R;var vn=b.vx*nx+b.vz*nz;if(golf.onContact)golf.onContact('bump',q,b,nx,nz);
      if(vn<0){var out=Math.max(-vn*1.0,0.9);b.vx+=(-vn+out)*nx;b.vz+=(-vn+out)*nz;hit=Math.max(hit,-vn+0.5);golf.bumps++;b.gp=null;}}}
  for(var mq=0;mq<P.mb.length;mq++){var MB=P.mb[mq],mp=golfMbPos(MB,t),mv=golfMbVel(MB,t);golfDisc(b,mp[0],mp[1],MB.r,mv[0],mv[1],'mbump',mq);}
  for(var kq=0;kq<P.kp.length;kq++){var KP=P.kp[kq];if(KP.down)continue;var kd=Math.hypot(b.x-KP.x,b.z-KP.z);if(kd<KP.r+BALL_R){var ks=Math.hypot(b.vx,b.vz)||1;KP.down=1;KP.t=t;KP.dx=b.vx/ks;KP.dz=b.vz/ks;b.vx*=0.7;b.vz*=0.7;golf.pins=(golf.pins||0)+1;if(!golf.sim&&snd&&snd.clack)snd.clack(1.2);}} /* v22 knockable pins: never deflect */
  for(var pq=0;pq<P.pops.length;pq++){var PU=P.pops[pq],ps=golfPopS(PU,t);if(ps>0.02)golfDisc(b,PU.x,PU.z,PU.r*ps,0,0,'pop',pq);}
  if(golf.onSubEnd)golf.onSubEnd(b);
  if(hit>0.3&&gSnd<=0&&snd&&snd.clack){snd.clack(Math.min(4,hit*1.2));gSnd=0.06;}
  // water / out of bounds
  for(var wt=0;wt<P.water.length;wt++)if(gInRect(P.water[wt],b.x,b.z)){golfOOB(P,b);return true;}
  for(var hz=0;hz<P.holes.length;hz++)if(Math.hypot(b.x-P.holes[hz].x,b.z-P.holes[hz].z)<P.holes[hz].r){golfOOB(P,b);return true;}
  if(!gInPoly(P,b.x,b.z)){golfOOB(P,b);return true;}
  // cup
  v=Math.hypot(b.vx,b.vz);dc=Math.hypot(P.cup.x-b.x,P.cup.z-b.z);
  if(dc<G_CUP){if(v<2.1){b.sink=0.0001;if(typeof sfx==='function')sfx('gem');return true;}else{b.vx*=0.995;b.vz*=0.995;}}
  if(v<0.05&&!onRamp){b.vx=b.vz=0;golfSettle(P,b);golfShotEnd('stop');return true;}
  return false;}
// disc obstacle moving with (mvx,mvz): ball pushed out, relative velocity reflected (e 0.8) with a small minimum kick like the bumpers
function golfDisc(b,x,z,r,mvx,mvz,kind,i){var dx=b.x-x,dz=b.z-z,d=Math.hypot(dx,dz),R=r+BALL_R;if(d>=R||d<1e-6)return;var nx=dx/d,nz=dz/d;b.x=x+nx*R;b.z=z+nz*R;if(golf.onContact)golf.onContact(kind,i,b,nx,nz);
  var rvx=b.vx-mvx,rvz=b.vz-mvz,vn=rvx*nx+rvz*nz;if(vn<0){var out=Math.max(-vn*0.8,0.5);rvx+=(-vn+out)*nx;rvz+=(-vn+out)*nz;b.vx=rvx+mvx;b.vz=rvz+mvz;golf.bumps++;if(snd&&snd.clack&&gSnd<=0&&!golf.sim){snd.clack(Math.min(4,-vn*1.2+0.5));gSnd=0.06;}}}
function golfOutBy(P,x,z){var p=P.poly,best=1e9;for(var i=0,j=p.length-1;i<p.length;j=i++){var a=p[i],c=p[j],ex=c[0]-a[0],ez=c[1]-a[1],L2=ex*ex+ez*ez,t=L2?((x-a[0])*ex+(z-a[1])*ez)/L2:0;t=t<0?0:t>1?1:t;best=Math.min(best,Math.hypot(x-a[0]-ex*t,z-a[1]-ez*t));}return best;}
function golfOOB(P,b){b.vx=b.vz=0;b.fly=null;b.loop=null;b.x=golf.prev.x;b.z=golf.prev.z;b.y=BALL_R;golf.cur++;golf.oob++;golfShotEnd('oob');}
function golfShoot(a,v){if(state!=='aim'||MODE!=='golf'||!golf.P)return;if(golf.sim&&golf.P.kp)golf.P.kp.forEach(function(k){k.down=0;});var d=gDir(a);
  // v27 Power Shot armed (never in simulations): this stroke's swipe speed x1.5, cap 6.5 -> 9.75; then it disarms by itself
  ball.pw=false;ball.gp=null;if(GPW.armed&&!golf.sim){v=Math.min(G_PW_MAX,v*G_PW_K);ball.pw=true;golf.pwShots=(golf.pwShots||0)+1;golf.pwLastV=v;gpwArm(false);}golf.prev={x:ball.x,z:ball.z};golf.cur++;golf.shotT=0;
  ball.vx=d[0]*v;ball.vz=d[1]*v;ball.rolling=true;ball.sink=0;ball.fly=null;ball.loop=null;state='roll';golf.tgt=null;if(snd&&snd.newRoll)snd.newRoll();golfHud();}
// ---- v24 Mini Golf aim point: before every shot the player picks a target spot on the course.
// Touch: tap the course = glowing marker + dotted aim line from the ball; drag the marker (or tap elsewhere) to move it. The swipe-up
// throw is unchanged for POWER (golfSwipe's speed mapping); its direction now comes from the marker (the sideways part of the swipe is
// ignored). No target = no throw (hint). The marker clears after every shot. TV remote / controller: the marker starts 2 m straight ahead
// along the camera (= toward the hole); ◀ ▶ swing it (the old aim offset), ▲ ▼ move it farther/nearer; OK sets it, then Hold OK = power.
var GOLF_TAP_HINT='👆 Tap where you want the ball to go';
function golfTvTgt(){var d=golf.tvDist||2.0,a=golf.yaw+tvAimOff(),x,z;for(var k=0;k<14;k++){x=ball.x+Math.sin(a)*d;z=ball.z-Math.cos(a)*d;if(gInPoly(golf.P,x,z))break;d*=0.85;}return {x:x,z:z};}
function golfTarget(){if(MODE!=='golf'||!golf.P)return null;return TV.on?golfTvTgt():golf.tgt;}
function golfTgtHead(){var t=golfTarget();return t?Math.atan2(t.x-ball.x,-(t.z-ball.z)):null;}
function golfSetTgtScreen(cx,cy){if(MODE!=='golf'||state!=='aim'||!golf.P||!R3||!R3.golfPick)return false;var q=R3.golfPick(cx,cy);if(!q||!gInPoly(golf.P,q.x,q.z))return false;
  if(Math.hypot(q.x-ball.x,q.z-ball.z)<0.12)return false;golf.tgt=q;return true;}
function golfHintPulse(){var h=$('ghint');if(!h||!h.classList)return;h.classList.remove('pulse');void h.offsetWidth;h.classList.add('pulse');}
function golfTouchUp(d0,p){if(state!=='aim')return;if(d0.mk){golfSetTgtScreen(p.x,p.y);return;}
  var mv=Math.max(d0.mv||0,Math.hypot(p.x-d0.sx,p.y-d0.sy));
  if(mv<14){if(!golfSetTgtScreen(p.x,p.y))golfHintPulse();return;}     // a tap (or a press without moving) places / moves the marker
  var gs=golfSwipe(d0.pts);if(!gs)return;var ah=golfTgtHead();if(ah==null){golfHintPulse();return;}   // no target yet: no throw
  golf.lastTouch={a:ah,v:gs.v,swipeA:gs.a};golfShoot(ah,gs.v);golfPathOn(d0.pts,ah);}
// v28: a bent drag (spin on) bends the putt: the drawn line's sideways bend (relative to its straight chord) is laid along the
// expected roll distance; followed until the first wall / gate / bumper hit, the roll distance, a jump, loop or teleport
function golfPathOn(pts,ah){var sq=spinPath(pts);if(!sq||state!=='roll')return;var v=Math.hypot(ball.vx,ball.vz);if(v<=0)return;var A=0.8,B=0.3,D=(v-A/B*Math.log(1+B*v/A))/B;
  var dv=[],xe=sq.xs[16];for(var i=0;i<=16;i++)dv.push((sq.xs[i]-xe*i/16)/sq.F);var d=gDir(ah);ball.gp={ox:ball.x,oz:ball.z,fx:d[0],fz:d[1],rx:-d[1],rz:d[0],D:D,dv:dv};}
// ---- v24 Mini Golf control buttons (camera + aim UI only; physics untouched)
function golfCtlSync(){var w=$('gwide'),c=$('gclose');if(w&&w.classList)w.classList.toggle('on',golf.view==='w');if(c&&c.classList)c.classList.toggle('on',golf.view==='c');}
function golfView(v){golf.view=golf.view===v?'n':v;golfCtlSync();tvToast(golf.view==='w'?'🔭 Wide view':golf.view==='c'?'🔍 Close view':'🎥 Normal view');}
function golfViewCycle(){golfView(golf.view==='n'||!golf.view?'w':golf.view==='w'?'c':golf.view);}
// Aim ◀ ▶: rotate the target around the ball by 3 deg; with no target yet the first nudge puts one 1.5 m straight ahead (camera = toward the hole)
function golfNudge(s){if(MODE!=='golf'||state!=='aim'||!golf.P)return;var st=3*Math.PI/180;
  if(TV.on){tvAimAdd(s*st);return;}
  var t=golf.tgt,a,d;if(!t){a=golf.yaw;d=1.5;}else{a=Math.atan2(t.x-ball.x,-(t.z-ball.z))+s*st;d=Math.max(0.3,Math.hypot(t.x-ball.x,t.z-ball.z));}
  if(!t){for(var k=0;k<14;k++){var x0=ball.x+Math.sin(a)*d,z0=ball.z-Math.cos(a)*d;if(gInPoly(golf.P,x0,z0)&&d>=0.12){golf.tgt={x:x0,z:z0};return;}d*=0.85;}return;}
  for(var j=0;j<14;j++){var x=ball.x+Math.sin(a)*d,z=ball.z-Math.cos(a)*d;if(gInPoly(golf.P,x,z)&&d>=0.12){golf.tgt={x:x,z:z};return;}d*=0.85;}}
(function(){function hold(id,fn){var b=$(id);if(!b||!b.addEventListener)return;var tm=null,iv=null,lastP=0;
    function stop(){clearTimeout(tm);clearInterval(iv);tm=iv=null;}
    b.addEventListener('pointerdown',function(e){e.preventDefault();lastP=performance.now();audio();fn();stop();tm=setTimeout(function(){iv=setInterval(fn,120);},380);});
    ['pointerup','pointerleave','pointercancel','touchend','touchcancel','lostpointercapture'].forEach(function(ev){b.addEventListener(ev,function(){if(tm||iv)lastP=performance.now();stop();});});
    b.addEventListener('click',function(){if(performance.now()-lastP<700)return;fn();});   // TV OK / keyboard
    b.addEventListener('contextmenu',function(e){e.preventDefault();});}
  hold('gaiml',function(){golfNudge(-1);});hold('gaimr',function(){golfNudge(1);});
  var w=$('gwide'),c=$('gclose'),pw=$('gpwr');if(w)w.onclick=function(){golfView('w');};if(c)c.onclick=function(){golfView('c');};if(pw)pw.onclick=function(){audio();gpwToggle();};})();
// ---- v24 golf Power Bar (touch): fills live while swiping with the exact v golfSwipe() will give the throw; setting saved as szGolfPowerBar
var GPOW_ON=true;try{GPOW_ON=localStorage.getItem('szGolfPowerBar')!=='0';}catch(e){GPOW_ON=true;}
function gpowUi(){var e=$('gpows');if(e)e.textContent=GPOW_ON?'On':'Off';}
function gpowShow(v){var p=$('gpow');if(!p||!p.classList)return;if(v==null||!GPOW_ON){p.classList.remove('on');return;}var f=(v-0.35)/(6.5-0.35);p.classList.add('on');p.classList.toggle('pw',GPW.armed);
  p.querySelector('i').style.height=(Math.max(0,Math.min(1,f))*100).toFixed(1)+'%';p.querySelector('b').textContent=Math.round(Math.max(0,Math.min(1,f))*(GPW.armed?150:100))+'%';}
// ---- v27 Mini Golf Power Shot: ⚡ in the golf buttons arms it (glows gold), tap again to disarm. The next stroke leaves at up to 1.5x
// the normal top speed (same swipe, mapping and cap both x1.5), then it disarms. Friction, walls, cup and everything else unchanged.
var G_PW_K=1.5,G_PW_MAX=6.5*1.5,GPW={armed:false};
function gpwArm(on){GPW.armed=!!on;var e=$('gpwr');if(e&&e.classList){e.classList.toggle('on',GPW.armed);e.setAttribute('aria-pressed',GPW.armed?'true':'false');}var p=$('gpow');if(p&&p.classList)p.classList.toggle('pw',GPW.armed);}
function gpwToggle(){if(MODE!=='golf'||state!=='aim')return;gpwArm(!GPW.armed);tvToast(GPW.armed?'⚡ Power Shot ready: next stroke goes up to 1.5x':'Power Shot off');}
function gpowLive(pts){if(MODE!=='golf'||!GPOW_ON){gpowShow(null);return;}var keep=golf.lastPts,gs=null;try{gs=golfSwipe(pts);}catch(e){}golf.lastPts=keep;gpowShow(gs?gs.v:0.35);}
function golfShotEnd(res){var b=ball;b.rolling=false;golf.res=res;b.pw=false;b.gp=null;
  if(golf.sim){state='aim';return;}
  if(res==='sink'){golfHoled();return;}
  if(res==='oob'){if(typeof sfx==='function')sfx('sad');flash('💦 Out of bounds! +1 stroke');}
  if(golf.cur>=GOLF_MAX){golf.cur=GOLF_MAX;state='holed';golfHud();setTimeout(function(){golfHoled(true)},0);return;}
  state='aim';golfHud();}
// swipe -> shot: the same swipe as bowling, but its direction is taken relative to the camera's view (the camera looks along golf.yaw)
// v20.1 drift fix: v20 took the aim from the chord lowest-point -> last sample, with x scaled by screen WIDTH and y by HEIGHT (x 2.2x on a
// phone) and x1.5 on top, so a thumb's natural arc / release flick of a few px turned into a 10-25 deg hook left or right. Now the finger's
// true direction is the best-fit line through every sample of the swipe (an arc bows both ways and cancels; a release flick is only a few
// samples), measured 1:1; within +-3 deg of vertical it is dead straight, 3-6 deg ramps in, beyond 6 deg the angle is fed through the
// exact v20 mapping (same gain/feel for deliberate aims).
var G_SNAP0=3*Math.PI/180,G_SNAP1=6*Math.PI/180;
function golfSwipeAng(seg){var n=seg.length,mx=0,my=0,i;for(i=0;i<n;i++){mx+=seg[i].x;my+=seg[i].y;}mx/=n;my/=n;var sxx=0,syy=0,sxy=0;
  for(i=0;i<n;i++){var u=seg[i].x-mx,w=seg[i].y-my;sxx+=u*u;syy+=w*w;sxy+=u*w;}var th=0.5*Math.atan2(2*sxy,sxx-syy),ux=Math.cos(th),uy=Math.sin(th),
  a=seg[0],e=seg[n-1];if(ux*(e.x-a.x)+uy*(e.y-a.y)<0){ux=-ux;uy=-uy;}if(uy>-1e-6)return Math.atan2((e.x-a.x)/innerWidth,-(e.y-a.y)/innerHeight)*1.5;
  var f=Math.atan2(ux,-uy),af=Math.abs(f);if(af<=G_SNAP0)return 0;if(af<G_SNAP1)f*=(af-G_SNAP0)/(G_SNAP1-G_SNAP0);
  return Math.atan(Math.tan(f)*innerHeight/innerWidth)*1.5;}
function golfSwipe(pts){golf.lastPts=pts.map(function(p){return [Math.round(p.x),Math.round(p.y),Math.round(p.t)]});if(pts.length<3)return null;var s0=0;for(var i=0;i<pts.length;i++)if(pts[i].y>=pts[s0].y)s0=i;
  var seg=pts.slice(s0);if(seg.length<3)return null;var a=seg[0],e=seg[seg.length-1];if((e.y-a.y)/SWH()>-0.04)return null;
  var old=seg[0];for(var k=seg.length-1;k>=0;k--){old=seg[k];if(e.t-seg[k].t>130)break;}var dt=Math.max(16,e.t-old.t),dy=(e.y-old.y)/SWH();
  var raw=-dy/dt*1000*4.2,v=Math.max(0.35,Math.min(6.5,raw*0.62));
  // v22: direction like bowling's swipe (swipeParams): aim from the early part of the swipe (start -> time midpoint), measured in real
  // pixels and mapped through the camera (golfScreenAim). v21 bug: golfSwipeAng re-stretched the angle by height/width (~2.2 on a phone)
  // and then x1.5, so a 30 deg swipe became ~78 deg and 45+ deg hit the 80 deg clamp = the ball went sideways.
  var tm=(a.t+e.t)/2,m=seg[0];for(var j=0;j<seg.length;j++){if(seg[j].t<=tm)m=seg[j];}if(m===a)m=seg[Math.floor(seg.length/2)];
  var th=Math.atan2(m.x-a.x,-(m.y-a.y));if(!isFinite(th)||Math.hypot(m.x-a.x,m.y-a.y)<2)th=Math.atan2(e.x-a.x,-(e.y-a.y));
  var A=R3&&R3.golfScreenAim?R3.golfScreenAim(th):null;
  return {a:A?A.a:golf.yaw+Math.max(-1.4,Math.min(1.4,th)),v:v,th:th};}
// ---- round flow
function golfHoleIds(){return GOLF_ROUNDS[golf.round].holes;}
function golfPackName(){return golf.pack==='classic'?GOLF_NAME:GOLF_PACKS[golf.pack].name;}
function golfPacks(){golfPacksBest();show('golfpacks');Array.prototype.forEach.call(document.querySelectorAll('.gpack'),function(b){b.classList.toggle('sel',b.getAttribute('data-p')===golf.pack)});document.body.classList.remove('playing');state='title';}
function golfPacksBest(){Array.prototype.forEach.call(document.querySelectorAll('.gpack'),function(b){var p=b.getAttribute('data-p'),el=b.querySelector('i');if(!el)return;var six=GOLF_PACKS[p]&&GOLF_PACKS[p].six,t=[];(six?[['bonus','6']]:[['full','18'],['front','F9'],['back','B9']]).forEach(function(r){var v=0;try{v=+localStorage.getItem(golfBestKey(r[0],p))||0}catch(e){}if(v)t.push(r[1]+' '+v);});el.textContent=t.length?'Best '+t.join(' · '):(six?'6 holes':'18 holes');});}
function golfPick(){if(typeof golfPickBest==='function')golfPickBest();golfMarkCourse();show('golfpick');var pe=$('golfpick');if(pe&&pe.classList){pe.classList.toggle('nolook',golf.pack!=='classic');var pn=$('gpname');if(pn)pn.textContent=(GOLF_PACKS[golf.pack].em||'⛳')+' '+GOLF_PACKS[golf.pack].name;}var r=golf.round;Array.prototype.forEach.call(document.querySelectorAll('.gpick'),function(b){b.classList.toggle('sel',b.getAttribute('data-r')===r)});
  document.body.classList.remove('playing');state='title';}
// v22: the 1P/2P 'Who's playing?' screen is switched off: picking Front 9 / Back 9 / 18 (or the Bonus Holes pack) starts a 1-player round.
// The 2-player code (golfStartTurn2, per-player scorecards, the #golfplayers screen) stays in place for v23 multiplayer: set GOLF_2P=true to bring it back.
var GOLF_2P=false;
function golfPlayers(r){if(golf.mpPick){golf.mpPick=false;mpSend({t:'game',game:{mode:'golf',pack:golf.pack,round:r}});show('mplobby');mpUi();return;}if(!GOLF_2P){golf.pendR=r;audio();golfStartRound(r,1);return;}golf.pendR=r;show('golfplayers');$('gplsub').textContent=(GOLF_PACKS[golf.pack].em||'⛳')+' '+GOLF_PACKS[golf.pack].name+' · '+GOLF_ROUNDS[r].label;Array.prototype.forEach.call(document.querySelectorAll('.gplay'),function(b){b.classList.toggle('sel',+b.getAttribute('data-n')===(golf.np||1))});document.body.classList.remove('playing');state='title';}
function golfStartRound(r,np){golf.view='n';golfCtlSync();gpwArm(false);golf.round=r;golf.np=np===2?2:1;golf.pl=0;try{localStorage.setItem('strikeZoneGolfRound',r)}catch(e){}golf.list=golfHoleIds();golf.sc=[[],[]];golf.scores=golf.sc[0];golf.idx=0;show(null);document.body.classList.add('playing');golfStartHole(0);}
function golfLoad(i){golf.hole=i;golf.pads=0;golf.tele=0;golf.P=golfCompile(GOLF_HOLES[i]);golf.cur=0;golf.oob=0;golf.jumps=0;golf.bumps=0;golf.loops=[];newBall();var H=GOLF_HOLES[i];ball.x=H.t[0];ball.z=H.t[1];ball.y=BALL_R;golf.prev={x:ball.x,z:ball.z};golf.yaw=golfAimYaw(golf.P,ball.x,ball.z);golf.t=0;golf.tgt=null;}
// v24: the only golf pop-up left between turns is local 2-player 'Player 2's turn' (same hole), 0.25 s in total; no fixed waits between holes
var GOLF_POP_MS=250;
var gTurnT=0;function golfTurnBanner(p){var e=$('gturn');if(!e||!e.classList)return;e.className='p'+(p+1)+' q';e.querySelector('b').textContent='Player '+(p+1)+'\'s turn';e.querySelector('span').textContent=p?'Pass to Player 2 · same hole from the tee':'Hole '+(golf.list[golf.idx]+1)+' · '+GOLF_HOLES[golf.list[golf.idx]].n;void e.offsetWidth;e.classList.add('on');clearTimeout(gTurnT);gTurnT=setTimeout(function(){e.classList.remove('on')},GOLF_POP_MS+10);}
function golfStartTurn2(){var i=golf.list[golf.idx];golf.pl=1;golfLoad(i);if(R3&&R3.golfBuild)R3.golfBuild(golf.P);state='aim';$('gnextbox').classList.remove('on');golfTurnBanner(1);golfHud();}
// v24: no "Hole N" pop-up between holes (no card, no banner, no fade, no wait): the next hole is playable at once; the HUD plaque shows the hole
function golfStartHole(k){golf.idx=k;golf.pl=0;var i=golf.list[k];golfLoad(i);if(R3&&R3.golfBuild)R3.golfBuild(golf.P);state='aim';$('gnextbox').classList.remove('on');
  var c=$('golfcard');clearTimeout(golf.cardT);c.classList.remove('on');var e=$('gturn');if(e&&e.classList){clearTimeout(gTurnT);e.classList.remove('on');}golfHud();}
function golfRel(s,p){var d=s-p;return d===0?'E':(d>0?'+'+d:''+d);}
function golfHoled(capped){if(state==='over')return;state='holed';var i=golf.list[golf.idx],H=GOLF_HOLES[i],s=Math.min(GOLF_MAX,golf.cur);(golf.sc?golf.sc[golf.pl||0]:golf.scores)[golf.idx]=s;
  var d=s-H.p,txt=capped?'Max '+GOLF_MAX+' strokes – on to the next one!':s===1?'⛳ Hole in one!':d<=-2?'🦅 Eagle!':d===-1?'🐦 Birdie!':d===0?'👍 Par!':d===1?'Bogey – nice try!':'Holed it!';
  if(s===1&&typeof sfx==='function')sfx('cheer');
  var last=golf.idx>=golf.list.length-1,c=$('gnextbox');$('gnexttxt').innerHTML='<b>'+txt+'</b><span>Hole '+(i+1)+': '+s+' stroke'+(s===1?'':'s')+' (par '+H.p+')</span>';$('gnext').textContent=last?'📋 Scorecard':'Next hole ▶';if(golf.np===2){$('gnexttxt').querySelector('span').textContent='Player '+(golf.pl+1)+' · Hole '+(i+1)+': '+s+' stroke'+(s===1?'':'s')+' (par '+H.p+')';if(golf.pl===0)$('gnext').textContent='Player 2\'s turn ▶';}c.classList.add('on');golfHud();if(MP.on&&MP.inGame)mpGolfHoled(last);}
function golfNext(){if(MP.on&&MP.inGame){mpGolfDone();return;}$('gnextbox').classList.remove('on');if(golf.np===2&&golf.pl===0){golfStartTurn2();return;}if(golf.idx>=golf.list.length-1)golfEnd();else golfStartHole(golf.idx+1);}
function golfBestKey(r,pk){pk=pk||golf.pack;return 'strikeZoneGolfBest_'+(pk==='classic'?'':pk+'_')+r;}
function golfEnd2(){var t=[0,0],par=0;golf.list.forEach(function(i,k){t[0]+=golf.sc[0][k]||0;t[1]+=golf.sc[1][k]||0;par+=GOLF_HOLES[i].p;});
  $('gcard').innerHTML=golfCardHtml();$('gtotal').innerHTML='<div class="g2t"><span style="color:#ffb0dc">Player 1: '+t[0]+' ('+golfRel(t[0],par)+')</span><br><span style="color:#b0dcff">Player 2: '+t[1]+' ('+golfRel(t[1],par)+')</span><br><small>Par '+par+'</small></div>';
  var w=t[0]===t[1]?-1:(t[0]<t[1]?0:1);$('gbest').innerHTML='<div class="gwin">'+(w<0?'🤝 It\'s a tie!':'🏆 Player '+(w+1)+' wins!')+'</div>';golf.winner=w;golf.lastTotals=t;
  $('gtitle').textContent=golfPackName()+' – '+GOLF_ROUNDS[golf.round].label;if(typeof sfx==='function')sfx('cheer');show('golfover');golfConfetti();}
function golfConfetti(){var c=$('gconf');if(!c||!c.appendChild)return;c.innerHTML='';var cols=['#ff4fa8','#3a9cff','#ffe94a','#4ef08a','#b06aff','#ffffff'];for(var i=0;i<70;i++){var e=document.createElement('i');e.style.left=(Math.random()*100)+'vw';e.style.background=cols[i%cols.length];e.style.animationDuration=(2.2+Math.random()*2.2)+'s';e.style.animationDelay=(Math.random()*1.2)+'s';c.appendChild(e);}setTimeout(function(){c.innerHTML='';},5200);}
function golfEnd(){if(golf.np===2){state='over';document.body.classList.remove('playing');golfEnd2();return;}state='over';document.body.classList.remove('playing');var tot=0,par=0;golf.list.forEach(function(i,k){tot+=golf.scores[k]||0;par+=GOLF_HOLES[i].p;});
  var best=0,nb=false;try{best=+localStorage.getItem(golfBestKey(golf.round))||0;if(!best||tot<best){nb=true;best=tot;localStorage.setItem(golfBestKey(golf.round),String(tot));}}catch(e){}
  $('gcard').innerHTML=golfCardHtml();$('gtotal').textContent='Total '+tot+' (par '+par+', '+golfRel(tot,par)+')';$('gbest').textContent=(nb?'🏆 New best! ':'Best ')+golfPackName()+' ('+GOLF_ROUNDS[golf.round].label+'): '+best;
  $('gtitle').textContent=golfPackName()+' – '+GOLF_ROUNDS[golf.round].label;if(typeof sfx==='function')sfx('cheer');show('golfover');golf.lastTotal=tot;}
function golfCardHtml(){var L=golf.list,h='',chunks=[];if(golf.round==='full')chunks=[[0,9,'Out'],[9,18,'In']];else chunks=[[0,9,golf.round==='front'?'Out':golf.round==='bonus'?'Tot':'In']];
  var two=golf.np===2,gt=0,gp=0;chunks.forEach(function(c){var r1='<tr><th>Hole</th>',r2='<tr><th>Par</th>',r3='<tr><th'+(two?' class="p1n">P1':'>You')+'</th>',r4='<tr><th class="p2n">P2</th>',ts=0,tp=0,t2=0;
    for(var k=c[0];k<c[1]&&k<L.length;k++){var i=L[k],s=(two?golf.sc[0]:golf.scores)[k];r1+='<td>'+(i+1)+'</td>';r2+='<td>'+GOLF_HOLES[i].p+'</td>';r3+='<td class="'+(s==null?'':s<GOLF_HOLES[i].p?'u':s>GOLF_HOLES[i].p?'o':'e')+'">'+(s==null?'–':s)+'</td>';ts+=s||0;tp+=GOLF_HOLES[i].p;if(two){var s2=golf.sc[1][k];r4+='<td class="'+(s2==null?'':s2<GOLF_HOLES[i].p?'u':s2>GOLF_HOLES[i].p?'o':'e')+'">'+(s2==null?'–':s2)+'</td>';t2+=s2||0;}}
    r1+='<th>'+c[2]+'</th></tr>';r2+='<th>'+tp+'</th></tr>';r3+='<th>'+ts+'</th></tr>';r4+='<th>'+t2+'</th></tr>';gt+=ts;gp+=tp;h+='<table>'+r1+r2+r3+(two?r4:'')+'</table>';});
  if(chunks.length>1&&!two)h+='<div class="gtot">Total: '+gt+' · Par '+gp+'</div>';return h;}
function golfHud(){var el=$('golfhud');if(!el||MODE!=='golf')return;var i=golf.list[golf.idx],H=GOLF_HOLES[i];if(!H)return;var tot=0,par=0;for(var k=0;k<golf.idx;k++){tot+=golf.scores[k]||0;par+=GOLF_HOLES[golf.list[k]].p;}
  if(golf.scores[golf.idx]!=null&&!(golf.np===2&&golf.pl===1)){tot+=golf.scores[golf.idx];par+=H.p;}if(golf.np===2){var SS=golf.sc[golf.pl];tot=0;par=0;for(var k3=0;k3<golf.idx;k3++){tot+=SS[k3]||0;par+=GOLF_HOLES[golf.list[k3]].p;}if(SS[golf.idx]!=null){tot+=SS[golf.idx];par+=H.p;}}
  var g2='';if(golf.np===2){var T2=[0,0],PP=[0,0];for(var q=0;q<2;q++){for(var k2=0;k2<golf.list.length;k2++){var sv=golf.sc[q][k2];if(sv!=null){T2[q]+=sv;PP[q]+=GOLF_HOLES[golf.list[k2]].p;}}}var cs=golf.pl===0&&golf.sc[0][golf.idx]==null?golf.cur:0,cs2=golf.pl===1&&golf.sc[1][golf.idx]==null?golf.cur:0;
    g2='<div class="g2p"><span class="p1'+(golf.pl===0?' cur':'')+'">Player 1 · '+T2[0]+' ('+golfRel(T2[0],PP[0])+')'+(golf.pl===0?' · now '+cs:'')+'</span><span class="p2'+(golf.pl===1?' cur':'')+'">Player 2 · '+T2[1]+' ('+golfRel(T2[1],PP[1])+')'+(golf.pl===1?' · now '+cs2:'')+'</span></div>';}
  el.innerHTML=g2+'<div class="gplaque"><small>⛳ '+golfPackName()+'</small><b>Hole '+(i+1)+'</b><span>'+H.n+'</span></div><div class="gright"><div class="gcoinrow"><div class="gpar">Par '+H.p+'</div><div class="gcoin"><b>'+golf.cur+'</b></div></div><div class="gtotal">Strokes · Total '+(golf.idx||golf.scores[0]!=null?golfRel(tot,par):'E')+'</div></div>';}
function golfMarkCourse(){Array.prototype.forEach.call(document.querySelectorAll('.gcourse'),function(b){b.classList.toggle('sel',b.getAttribute('data-c')===golf.course)});}
function golfSetCourse(c){if(!GOLF_COURSES[c])return;golf.course=c;try{localStorage.setItem('strikeZoneGolfCourse',c)}catch(e){}golfMarkCourse();}
window.__G={setPack:golfSetPack,PACKS:GOLF_PACKS,setCourse:golfSetCourse,swipe:golfSwipe,HOLES:GOLF_HOLES,ROUNDS:GOLF_ROUNDS,golf:golf,compile:golfCompile,load:golfLoad,shoot:golfShoot,step:golfStep,aimYaw:golfAimYaw,remain:golfRemain,
  millBlocked:golfMillBlocked,startRound:golfStartRound,next:golfNext,holed:golfHoled,cardHtml:golfCardHtml};

function newGame(){try{document.body.classList.remove('thrown')}catch(e){}lastThrowStrike=false;lastStrikeClip=null;if(MODE==='golf'){tvHide();if(themeId==='surprise')applyTheme(themeForGame());pins=[];newBall();introT=0;golfPacks();return;}tvHide();bumpHits=0;bumpPinch=0;bumpBackT=0;gemFeedback='';if(themeId==='surprise')applyTheme(themeForGame());rolls=[];gemLog=[];obstHits=[];setupPins(true);newBall();introT=1.9;
  if(MODE==='gem')pickGem();if(MODE==='obst'){shuffle(obstOrder);pickLayout(0);}
  state='aim';show(null);document.body.classList.add('playing');updateHud();flash(MODE==='gem'?'Find the gem! Ball 1 of 10':'Frame 1');}
var lastThrowStrike=false; // v19: was the previous throw of this game a strike (drives 'after-strike-miss')
function endRoll(){
  if(state!=='roll')return;state='wait';
  var ps=PS(rolls),before=ps.standing;
  var knocked=Math.min(livePins().filter(function(p){return p.hit}).length,before);
  var big=MODE==='p100',gem=MODE==='gem',gr=null;
  if(gem){gr=gemResult(gemIdx,pins.map(function(p){return p.hit}),knocked);gemLog.push(gr);}
  rolls.push(knocked);var ns=PS(rolls);updateHud();if(MP.on)mpLive();
  var strike=!big&&!gem&&knocked===NPIN&&before===NPIN,spare=!big&&!gem&&!strike&&ps.roll>0&&knocked===before&&knocked>0;
  var after0=function(){if(ns.done){gameOver();return;}
    var reset=gem||(ns.frame!==ps.frame)||(ns.standing===NPIN);setupPins(reset);newBall();if(reset)introT=1.9;
    if(gem)pickGem();if(MODE==='obst'&&ns.frame!==ps.frame)pickLayout(ns.frame);state='aim';updateHud();
    flash(gem?'Ball '+(rolls.length+1)+' of 10':'Frame '+(ns.frame+1)+(ns.roll>0?' · Ball '+(ns.roll+1):''));};
  var after=function(){if(MP.on&&mpEndTurn(ps,ns,after0))return;after0();}; // v23 Party: at a frame's end the turn passes to the next phone
  snd.roll(0,false);
  var gut=knocked===0&&ball.inGutter;
  // v16: TV events use the same 1.4 s next-ball timing as any other ball; the TV is a pointer-events:none overlay that shows/hides on its own.
  if(gem){ // v18 Gem Hunt: strike lines + STRIKE! TV ONLY on a real strike (all 10 down; every Gem Hunt ball is a fresh first ball).
    // Knocking the gem down without a strike gets its own feedback: a sparkle chime, the gem burst and a 'Gem!' message, no strike voice.
    var gStrike=knocked===10&&before===10,gAm=lastThrowStrike&&!gStrike&&amOk();lastThrowStrike=gStrike;
    if(gStrike){say('strike');sfx('cheer');tvShow('p_slide','STRIKE!');pinFw();gemBurst(true);gemFeedback='strike';}
    else if(gr.hit){sfx('gem');flash('💎 Gem! +1 ⭐');gemBurst(false);gemFeedback='gem';}
    else if(gut){sfx('sad');tvShow('p_grumpy','Gutter ball!');}
    else flash(knocked+(knocked===1?' pin':' pins')+' · missed the gem');
    // one voice line per ball: after-strike-miss replaces the gutter / two-pins-left line (every Gem Hunt ball is a first ball)
    if(!gStrike){if(gAm)say('aftermiss');else if((knocked===3||knocked===4)&&isFz(liveTheme))say('icy34');else if(gut)say('gutter');else if(before-knocked===2)say('twopin');else if(before-knocked===3)say('threepin');}
    setTimeout(after,1400);return;}
  if(big){ // v17 100 Pins: no strikes, spares or gutter balls; a gutter just counts 0 quietly
    lastThrowStrike=false;var v1=voiceEventP100(before,knocked,ball.inGutter,ps.roll===0);if(v1)say(v1);
    flash(knocked+(knocked===1?' pin!':' pins!')+(v1==='onepin'?' One left!':''));setTimeout(after,1400);return;}
  var vev=voiceEvent(before,knocked,strike,spare,ball.inGutter,ps.roll===0);if(lastThrowStrike&&!strike&&amOk())vev='aftermiss';else if(!spare&&(knocked===3||knocked===4)&&isFz(liveTheme))vev='icy34';lastThrowStrike=strike;if(vev)say(vev);
  if(strike){sfx('cheer');tvShow('p_slide','STRIKE!');pinFw();setTimeout(after,1400);}
  else if(spare){sfx('cheer');tvShow('p_spare','SPARE!');setTimeout(after,1400);}
  else if(gut){sfx('sad');tvShow('p_grumpy','Gutter ball!');setTimeout(after,1400);}
  else if(knocked===0){sfx('sad');flash('Oh no! Try again!');setTimeout(after,1400);}
  else{flash(knocked+(knocked===1?' pin!':' pins!')+(vev==='onepin'?' One left!':''));setTimeout(after,1400);}
}
// v22: Icy-only strike fireworks (visual only; Original / Gem Hunt / Obstacles on the Icy background, never 100 Pins or golf)
function pinFw(){if(isFz(liveTheme)&&(MODE==='orig'||MODE==='gem'||MODE==='obst')&&R3&&R3.pinFireworks)R3.pinFireworks();}
function gemBurst(all){var el=$('gemburst');if(!el)return;$('gbtxt').textContent=all?'+2 ⭐ ALL 10!':'+1 ⭐';
  if(el.animate)el.animate([{opacity:0,transform:'translate(-50%,-50%) scale(.3) rotate(-20deg)'},{opacity:1,transform:'translate(-50%,-50%) scale(1.15) rotate(6deg)',offset:.25},{opacity:1,transform:'translate(-50%,-50%) scale(1)',offset:.7},{opacity:0,transform:'translate(-50%,-50%) scale(1.4)'}],{duration:1500,easing:'ease-out'});}
// v13: preload and decode every full-screen photo at startup so a pop-up never decodes a 720px JPEG on demand
var PHOTO_CACHE=['p_slide','p_spare','p_grumpy','p_dad','p_icehero','over_trophy'].map(function(n){var im=new Image();im.decoding='async';im.src='img/'+n+'.jpg';if(im.decode)im.decode().catch(function(){});return im;});
var PHOTO_POS={p_slide:'30% 25%',p_spare:'58% 22%',p_grumpy:'45% 40%'}; // keep faces in frame when the photo is cropped to fill the screen
// which voice rotation fits a finished ball (pure, unit-tested). One pin left fires after the first OR the second ball;
// spare lines only on a real spare (all remaining pins down on a later ball).
function voiceEvent(before,knocked,strike,spare,inGutter,firstBall){if(strike)return 'strike';if(spare)return 'spare';
  if(!firstBall&&before===1&&knocked===0)return 'missone';
  if(knocked===0)return inGutter?'gutter':'zero';if(firstBall&&knocked===1&&!inGutter)return 'onehit';if(before-knocked===1)return 'onepin';if(firstBall&&before-knocked===2)return 'twopin';if(firstBall&&before-knocked===3)return 'threepin';return null;}
function gameOver(){state='over';document.body.classList.remove('playing');sfx('cheer');
  if(MODE==='gem'){var st=gemStars(),best=0;try{best=+localStorage.getItem(GEM_BEST_KEY)||0}catch(e){}var nb=st>best;if(nb){best=st;try{localStorage.setItem(GEM_BEST_KEY,String(st))}catch(e){}}
    $('final').textContent='⭐ '+st;$('finalmsg').textContent='Awesome bowling! 🎳';$('finalbest').textContent=(nb?'New best! ':'Best: ')+best+' ⭐';show('over');return;}
  var s=TS(rolls),u=MODE==='p100'?2000/300:1;$('final').textContent=s;$('finalbest').textContent='';
  $('finalmsg').textContent=s>=150*u?'Bowling superstar! 🌟':s>=90*u?'Awesome bowling! 🎳':s>=40*u?'Nice job! Play again?':'Good try! You can do it!';
  show('over');
  if(HS.qualifies(HS.load(),s)){hsPending=s;setTimeout(function(){if(state==='over'&&hsPending===s)openInitials(s);},1300);}}
// v22 end screen picture: Icy keeps a photo (p_dad); every other background shows the trophy picture
function overPic(){var ob=document.querySelector('#over .bleed');if(!ob)return;var fz=isFz(liveTheme),src=fz?'img/p_dad.jpg':'img/over_trophy.jpg';if(ob.getAttribute('src')!==src)ob.setAttribute('src',src);ob.style.objectPosition=fz?'52% 30%':'50% 22%';}
function show(id){if(id==='over')overPic();['title','over','ini','hs','modesp','golfpacks','golfpick','golfplayers','golfover','mpmenu','mpjoin','mplobby','mpover'].forEach(function(x){$(x).classList.toggle('on',x===id)});if(id)tvHide();}
// v14 TV: after a strike, spare or gutter ball pop-up closes, the TV switches on with that photo and stays on at least 2.6 s, or until the
// event's voice line has finished (it only reads voiceUntil; it never starts, stops or ducks audio), then switches off.
var tvTimer=0,tvLog=[];
// v16: the three TV photos are separate, already-decoded <img>s that are only shown/hidden, so turning the TV on never decodes or re-lays out an image mid-play
// v21.1: plain bowling pictures drawn in code (no image files): lane + 10 white pins + a ball, optional big word.
// Used by the home screen backdrop, the lane TV on non-Icy backgrounds and the golf TV panels on non-Icy courses.
function bowlPin(g,x,y,s,tilt){g.save();g.translate(x,y);if(tilt)g.rotate(tilt);var w=s*0.36;
  g.beginPath();g.moveTo(-w*0.42,0);g.bezierCurveTo(-w*0.62,-s*0.18,-w*0.55,-s*0.42,-w*0.24,-s*0.6);g.bezierCurveTo(-w*0.14,-s*0.7,-w*0.36,-s*0.86,-w*0.28,-s*0.94);
  g.bezierCurveTo(-w*0.18,-s*1.02,w*0.18,-s*1.02,w*0.28,-s*0.94);g.bezierCurveTo(w*0.36,-s*0.86,w*0.14,-s*0.7,w*0.24,-s*0.6);g.bezierCurveTo(w*0.55,-s*0.42,w*0.62,-s*0.18,w*0.42,0);g.closePath();
  var gr=g.createLinearGradient(-w*0.5,0,w*0.5,0);gr.addColorStop(0,'#c9ccd6');gr.addColorStop(0.35,'#ffffff');gr.addColorStop(1,'#aeb2c0');g.fillStyle=gr;g.fill();
  g.lineWidth=Math.max(1,s*0.012);g.strokeStyle='rgba(60,60,80,.45)';g.stroke();g.fillStyle='#d8262e';
  [0.66,0.73].forEach(function(k){g.fillRect(-w*0.26,-s*k-s*0.022,w*0.52,s*0.032);});g.restore();}
function bowlBall(g,x,y,r,c1,c2){var gr=g.createRadialGradient(x-r*0.35,y-r*0.4,r*0.1,x,y,r);gr.addColorStop(0,c1||'#6fa8ff');gr.addColorStop(0.55,c2||'#1d3fae');gr.addColorStop(1,'#0a1440');
  g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=gr;g.fill();g.fillStyle='rgba(5,10,30,.9)';[[-0.22,-0.32,0.11],[0.12,-0.36,0.11],[-0.04,-0.05,0.13]].forEach(function(h){g.beginPath();g.ellipse(x+h[0]*r,y+h[1]*r,h[2]*r,h[2]*r*0.85,0,0,Math.PI*2);g.fill();});
  g.beginPath();g.ellipse(x-r*0.38,y-r*0.5,r*0.22,r*0.12,-0.6,0,Math.PI*2);g.fillStyle='rgba(255,255,255,.55)';g.fill();}
// o: {hz: horizon (0..1 of h), ball:[x,y,r] in fractions of w/h (r of w), word:'STRIKE!', scatter:true, dim:0..1}
function bowlPic(g,w,h,o){o=o||{};var hz=o.hz==null?0.3:o.hz,Y=h*hz;
  var bg=g.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#141033');bg.addColorStop(0.5,'#2a1e55');bg.addColorStop(1,'#120c28');g.fillStyle=bg;g.fillRect(0,0,w,h);
  // ceiling lights + back wall glow
  for(var i=0;i<7;i++){var cx0=w*(0.08+i*0.14);g.fillStyle="rgba(255,236,190,.16)";g.beginPath();g.ellipse(cx0,Y*0.35,w*0.05,Y*0.05,0,0,Math.PI*2);g.fill();}
  var wg=g.createRadialGradient(w/2,Y,w*0.02,w/2,Y,w*0.6);wg.addColorStop(0,'rgba(120,170,255,.45)');wg.addColorStop(1,'rgba(120,170,255,0)');g.fillStyle=wg;g.fillRect(0,0,w,h);
  var tL=w*0.41,tR=w*0.59,bL=-w*0.05,bR=w*1.05,gt=0.07;
  function lx(f,y){var t=(y-Y)/(h-Y);return (tL+(bL-tL)*t)+((tR+(bR-tR)*t)-(tL+(bL-tL)*t))*f;}
  // gutters
  g.fillStyle='#3a3f52';g.beginPath();g.moveTo(tL-(tR-tL)*gt,Y);g.lineTo(tR+(tR-tL)*gt,Y);g.lineTo(bR+(bR-bL)*gt,h);g.lineTo(bL-(bR-bL)*gt,h);g.closePath();g.fill();
  // lane wood
  var lw=g.createLinearGradient(0,Y,0,h);lw.addColorStop(0,'#d9a46a');lw.addColorStop(1,'#f3c88e');g.fillStyle=lw;g.beginPath();g.moveTo(tL,Y);g.lineTo(tR,Y);g.lineTo(bR,h);g.lineTo(bL,h);g.closePath();g.fill();
  g.strokeStyle='rgba(120,70,30,.28)';g.lineWidth=Math.max(1,w*0.002);for(var k=1;k<20;k++){g.beginPath();g.moveTo(lx(k/20,Y),Y);g.lineTo(lx(k/20,h),h);g.stroke();}
  // shine + arrows
  var sh=g.createLinearGradient(0,Y,0,h);sh.addColorStop(0,'rgba(255,255,255,.35)');sh.addColorStop(0.4,'rgba(255,255,255,0)');g.fillStyle=sh;g.beginPath();g.moveTo(lx(0.3,Y),Y);g.lineTo(lx(0.7,Y),Y);g.lineTo(lx(0.6,h),h);g.lineTo(lx(0.4,h),h);g.closePath();g.fill();
  var ay=Y+(h-Y)*0.55;g.fillStyle='#7a2a20';for(var a=1;a<7;a++){var f=a/7,ax=lx(f,ay),s=w*0.012*(1+(ay-Y)/(h-Y));g.beginPath();g.moveTo(ax,ay-s*2);g.lineTo(ax-s,ay);g.lineTo(ax+s,ay);g.closePath();g.fill();}
  // pins: back row first; scattered if o.scatter
  var ps=w*0.08,rows=[[ -1.5,-0.5,0.5,1.5],[-1,0,1],[-0.5,0.5],[0]],R=function(n){var x=Math.sin(n*91.7+3.1)*43758.5;return x-Math.floor(x);},n=0;
  rows.forEach(function(row,ri){var py=Y+(h-Y)*0.025+ri*w*0.02,sc=ps*(1+ri*0.07);row.forEach(function(c){n++;var px=w/2+c*sc*0.5;
    if(o.scatter){var dx=(R(n)-0.5)*w*0.5,dy=-R(n+7)*h*0.12-h*0.02;bowlPin(g,px+dx,py+dy,sc*0.95,(R(n+3)-0.5)*3);}else bowlPin(g,px,py,sc,0);});});
  if(o.scatter){g.strokeStyle='rgba(255,240,150,.8)';g.lineWidth=w*0.006;for(var b=0;b<10;b++){var an=b/10*Math.PI*2,r1=w*0.1,r2=w*0.17;g.beginPath();g.moveTo(w/2+Math.cos(an)*r1,Y-w*0.03+Math.sin(an)*r1*0.6);g.lineTo(w/2+Math.cos(an)*r2,Y-w*0.03+Math.sin(an)*r2*0.6);g.stroke();}}
  var bl=o.ball||[0.5,0.78,0.11];if(bl)bowlBall(g,w*bl[0],h*bl[1],w*bl[2]);
  if(o.dim){g.fillStyle='rgba(10,6,30,'+o.dim+')';g.fillRect(0,0,w,h);}
  if(o.word){var fs=o.fs||w*0.17;g.save();g.font='900 '+fs+'px "Arial Black",Impact,sans-serif';g.textAlign='center';g.textBaseline='middle';var ty=h*(o.wy||0.5);
    g.lineJoin='round';g.lineWidth=fs*0.16;g.strokeStyle='#2a0a3a';g.strokeText(o.word,w/2,ty);var tg=g.createLinearGradient(0,ty-fs/2,0,ty+fs/2);tg.addColorStop(0,o.c1||'#fff27a');tg.addColorStop(1,o.c2||'#ff7a1a');g.fillStyle=tg;g.fillText(o.word,w/2,ty);g.restore();}}
function bowlPicURL(w,h,o,type){var c=document.createElement('canvas');c.width=w;c.height=h;bowlPic(c.getContext('2d'),w,h,o);return c.toDataURL(type||'image/jpeg',0.88);}
var TVIMG={};(function(){var sc=document.querySelector('#tv .scrn'),ref=$('tvimg');if(ref)ref.style.display='none';['p_slide','p_spare','p_grumpy'].forEach(function(n){var im=new Image();im.className='tvp';im.decoding='async';im.src='img/'+n+'.jpg';
  im.style.objectPosition=PHOTO_POS[n]||'50% 30%';if(im.decode)im.decode().catch(function(){});sc.insertBefore(im,$('tvcap'));TVIMG[n]=im;});
  var tx=document.createElement('div');tx.id='tvtxt';tx.innerHTML='<b></b>';try{tx.style.backgroundImage='url('+bowlPicURL(384,288,{hz:0.3,ball:[0.5,0.86,0.08],dim:0.38})+')';}catch(e){}sc.insertBefore(tx,$('tvcap'));})();
// v21.1: which TV look: Icy (also when Surprise Me lands on Icy) = the photos; every other background = bowling words
var TVWORD={p_slide:['STRIKE','strike'],p_spare:['SPARE','spare'],p_grumpy:['GUTTER<br>BALL','gutter']},tvLast=null;
function tvShow(im,cap){var tv=$('tv');if(!tv)return;var fz=isFz(liveTheme),wd=TVWORD[im],tx=$('tvtxt');for(var k in TVIMG)TVIMG[k].classList.toggle('cur',fz&&k===im);
  tv.classList.toggle('words',!fz);if(tx){tx.className='';if(!fz&&wd){tx.firstChild.innerHTML=wd[0];void tx.offsetWidth;tx.className='on '+wd[1];}}tvLast={theme:liveTheme,photo:fz?im:null,word:!fz&&wd?wd[0].replace('<br>',' '):null};$('tvcap').textContent=fz?cap:'';
  var rest=AC?Math.max(0,(voiceUntil-AC.currentTime)*1000+400):0,hold=Math.max(2600,rest);clearTimeout(tvTimer);tv.classList.add('on');tvTimer=setTimeout(tvHide,hold);tvLog.push(im+':'+cap+':'+Math.round(hold));}
function tvHide(){clearTimeout(tvTimer);var tv=$('tv');if(tv)tv.classList.remove('on');}
var msgTimer;function flash(t){var m=$('msg');m.textContent=t;m.style.opacity=1;clearTimeout(msgTimer);msgTimer=setTimeout(function(){m.style.opacity=0},1300);}
// v17 home: 'Play Now' always starts Original; the Modes panel lists every mode (Original first) and starts the one tapped
var lastMode='orig';try{lastMode=localStorage.getItem('strikeZoneMode')||'orig';}catch(e){}
function startMode(m){golf.mpPick=false;audio();lastMode=m;setMode(m);var tb0=themeId;bgFor(m);if(themeId!==tb0&&themeId!=='surprise')applyTheme(themeId);muteSync(true);newGame();}   // v26: each mode's own background (unchanged unless that mode picked one)
function markModes(){Array.prototype.forEach.call(document.querySelectorAll('.mitem'),function(b){b.classList.toggle('sel',b.getAttribute('data-m')===lastMode)});}
Array.prototype.forEach.call(document.querySelectorAll('.mitem'),function(b){b.onclick=function(){startMode(b.getAttribute('data-m'))};});
$('playbig').onclick=function(){startMode('orig')};$('modesbtn').onclick=function(){markModes();$('modesp').classList.add('on')};$('mclose').onclick=function(){$('modesp').classList.remove('on')};$('again').onclick=function(){newGame()};
// ---- v24 Pin Dodge: hop the ball through gaps in columns of stacked pins. Own RNG (never Math.random), own 3D scene (R3.pdRender),
// sound effects only (no voice), best score in localStorage 'szPinDodgeBest' (validated). Tap / click / Space / OK / A = hop.
var PD={H:2.6,on:false,st:'ready',y:1.3,vy:0,bx:0,dist:0,spin:0,cols:[],score:0,best:0,t:0,next:0,shake:0,flash:0,deadT:0,seed:1,rng:null,gc:1.3,hops:0};
var PD_S=1.5,PD_G=9.0,PD_HOP=3.3,PD_PW=0.045*PD_S,PD_BR=BALL_R*PD_S*0.86;   // ball + pins drawn 1.5x so they read well on a phone
try{var pb0=localStorage.getItem('szPinDodgeBest');PD.best=(pb0&&/^\d{1,5}$/.test(pb0))?+pb0:0;}catch(e){PD.best=0;}
function pdRng(seed){var a=seed>>>0||1;return function(){a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function pdLevel(){var s=PD.passed||0;   // difficulty follows columns passed
  return {sp:1.3+Math.min(0.7,s*0.018),gap:Math.max(0.98,1.38-s*0.011),dx:Math.max(1.9,2.4-s*0.012)};}   // gentle start, slow ramp
function pdReset(seed){PD.seed=(seed!=null?seed:((Date.now()^(performance.now()*1000))>>>0))||1;PD.rng=pdRng(PD.seed);var asp=innerWidth/Math.max(1,innerHeight);PD.H=asp<1?Math.min(5.4,Math.max(3.4,1.5/asp*2*0.85)):3.4;PD.st='ready';PD.y=PD.H*0.52;PD.vy=0;PD.dist=0;PD.spin=0;PD.cols=[];PD.score=0;PD.passed=0;PD.t=0;PD.next=3.0;PD.shake=0;PD.flash=0;PD.deadT=0;PD.gc=PD.H/2;PD.hops=0;pdUi();}
// v25: Pin Dodge's own sound toggle (only Pin Dodge's game sounds; saved in 'szPinDodgeMute', anything but '1' = sound on)
try{PD.mute=localStorage.getItem('szPinDodgeMute')==='1';}catch(e){PD.mute=false;}
function pdMuteUi(){var b=$('pdmute');if(!b||!b.classList)return;b.textContent=PD.mute?'🔇':'🔊';b.classList.toggle('off',PD.mute);b.classList.toggle('tvf',!!(PD.on&&PD.tvMute&&PD.st!=='over'));var pg=$('pdgame');if(pg&&pg.classList)pg.classList.toggle('tvf',!!(PD.on&&PD.tvGame&&!PD.pick&&PD.st!=='over'));var g=$('pdbgbtn');if(g&&g.classList){g.classList.toggle('tvf',!!(PD.on&&PD.tvBg&&!PD.pick&&PD.st!=='over'));var ui=$('pdui');ui.classList.toggle('pddead',PD.st==='dead'||PD.st==='over');}b.setAttribute('aria-pressed',PD.mute?'true':'false');}
// v25: per-mode sound mute (🔊 button in every mode). One switch per mode, saved on this device only as szMute_<mode> ('1' = muted,
// anything else = sound on; Pin Dodge keeps its v25 key szPinDodgeMute). While a mode is muted the app's own 'muted' flag is set, which every
// game sound, voice line, rumble and music path already obeys, so nothing at all plays. Unmuted (the default) leaves 'muted' false = as before.
var MUTE_MODES=['orig','golf','gem','p100','obst','party','slicer'],MUTE={};
MUTE_MODES.forEach(function(k){try{MUTE[k]=localStorage.getItem('szMute_'+k)==='1';}catch(e){MUTE[k]=false;}});
function muteKey(){if(PD.on)return 'dodge';if(typeof SL!=='undefined'&&SL.on)return 'slicer';if(MP.on)return 'party';if(state==='title')return null;return MODE;}
function muteOf(k){return k==='dodge'?!!PD.mute:!!(k&&MUTE[k]);}
function muteHush(){try{snd.roll(0,false);}catch(e){}try{voiceSrcs.forEach(function(x){try{x.stop()}catch(e){}});voiceSrcs=[];}catch(e){}
  if(typeof SL!=='undefined'&&SL.on){try{psVoiceStop();}catch(e){}try{psRumbleSync();}catch(e){}}}
function muteSync(force){var m=muteOf(muteKey());if(m!==muted){muted=m;if(m)muteHush();muteUi();}else if(force)muteUi();}
function muteUi(){var b=$('mute');if(b&&b.classList){b.textContent=muted?'🔇':'🔊';b.classList.toggle('off',muted);b.setAttribute('aria-pressed',muted?'true':'false');}
  var c=$('psmute');if(c&&c.classList){var m2=!!MUTE.slicer;c.textContent=m2?'🔇':'🔊';c.classList.toggle('off',m2);c.setAttribute('aria-pressed',m2?'true':'false');}}
function muteToggle(){var k=muteKey()||MODE;if(k==='dodge'){pdMuteToggle();return;}MUTE[k]=!MUTE[k];try{localStorage.setItem('szMute_'+k,MUTE[k]?'1':'0');}catch(e){}muteSync(true);}
function pdMuteToggle(){PD.mute=!PD.mute;try{localStorage.setItem('szPinDodgeMute',PD.mute?'1':'0');}catch(e){}pdMuteUi();muteSync();if(!PD.mute)pdSnd('pt');}
// v25: Pin Dodge backgrounds = the plain Strike Zone neon alley or any of the app's picture backgrounds (not Icy: no Icy assets in Pin Dodge),
// picked from the 🖼️ button (start card or mid-run: pauses, then 3-2-1 and the run carries on exactly where it was). Saved in 'szPinDodgeBg'.
// v26: two polished Icy backgrounds made from the Icy Bowling art (img/bg_icy.jpg behind the pins, img/lane_icy.jpg on the lane):
// colour/glow/snow/vignette/icy edge baked in, a portrait (720x1280) and a landscape (1280x720) cut each. Offered only in Pin Dodge and Pin Slicer.
// v27: hp/hl = how far down the picture (portrait / landscape file) the highest hair top sits, bp/bl = where the lowest face we must show ends;
// Pin Dodge keeps every head below its score/buttons and above the floor
var ICX={iclane:{label:'Icy Lane',p:'img/icx_lane_p.jpg',l:'img/icx_lane_l.jpg',hp:0.06,hl:0.09,bp:0.45,bl:0.45},icsky:{label:'Icy Sky',p:'img/icx_sky_p.jpg',l:'img/icx_sky_l.jpg',hp:0.11,hl:0.11,bp:0.75,bl:0.72},
  // v29: three Icy friends pictures (snow friends); manual pick only, never in any random/auto rotation
  fzsunset:{label:'Icy: Ice Palace Sunset',p:'img/icx_sunset_p.jpg',l:'img/icx_sunset_l.jpg',hp:0.28,hl:0.12,bp:0.50,bl:0.62},
  fzinterior:{label:'Icy: Ice Palace Interior',p:'img/icx_interior_p.jpg',l:'img/icx_interior_l.jpg',hp:0.30,hl:0.22,bp:0.50,bl:0.66},
  fzforest:{label:'Icy: Enchanted Forest',p:'img/icx_forest_p.jpg',l:'img/icx_forest_l.jpg',hp:0.30,hl:0.22,bp:0.50,bl:0.66}};
var ICX3=['fzsunset','fzinterior','fzforest'];
function pdBgList(){var L=[{id:'neon',label:'Strike Zone Alley',thumb:null},{id:'iclane',label:ICX.iclane.label,thumb:ICX.iclane.p},{id:'icsky',label:ICX.icsky.label,thumb:ICX.icsky.p}].concat(ICX3.map(function(k){return {id:k,label:ICX[k].label,thumb:ICX[k].l};})),TH=THEMES||{};Object.keys(TH).forEach(function(k){var t=TH[k];if(t&&t.backdrop&&!isFz(k))L.push({id:k,label:t.label,thumb:t.thumb});});return L;}
function pdBgOk(id){return pdBgList().some(function(b){return b.id===id;});}
try{PD.bg=String(localStorage.getItem('szPinDodgeBg')||'neon');}catch(e){PD.bg='neon';}   // validated against the list on entry (THEMES is defined later)
function pdBgSet(id){if(!pdBgOk(id))id='neon';PD.bg=id;try{localStorage.setItem('szPinDodgeBg',id);}catch(e){}}
function pdBgOpen(){if(!PD.on||PD.pick||(PD.st!=='ready'&&PD.st!=='fly'&&PD.st!=='count'))return;PD.pickFrom=PD.st==='ready'?'ready':'fly';if(PD.st!=='ready')PD.st='paused';PD.pick=true;PD.tvMute=false;PD.tvBg=false;
  var L=pdBgList(),el=$('pdbgl');el.innerHTML='';PD.bgFoc=Math.max(0,L.findIndex(function(b){return b.id===PD.bg;}));
  L.forEach(function(b,i){var r=document.createElement('button');r.className='pdbgi'+(b.id===PD.bg?' cur':'');r.setAttribute('data-bg',b.id);var sw=document.createElement('i');
    if(b.thumb)sw.style.backgroundImage='url('+b.thumb+')';else sw.style.background='linear-gradient(135deg,#020806 20%,#1f9a3a 50%,#5aff3a 52%,#020806 56%,#0b100d)';
    var nm=document.createElement('b');nm.textContent=b.label;r.appendChild(sw);r.appendChild(nm);r.onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();pdBgPick(b.id);};el.appendChild(r);});
  $('pdbgp').classList.add('on');$('pdbgp').setAttribute('aria-hidden','false');$('pdcount').classList.remove('on');pdBgFocUi(true);pdUi();}
function pdBgFocUi(scroll){var rows=$('pdbgl').children;for(var i=0;i<rows.length;i++){var on=TV.on&&PD.pick&&i===PD.bgFoc&&!PD.bgX;rows[i].classList.toggle('tvf',on);if((on||(scroll&&rows[i].classList.contains('cur')))&&rows[i].scrollIntoView)rows[i].scrollIntoView({block:'nearest'});}
  $('pdbgx').classList.toggle('tvf',!!(TV.on&&PD.pick&&PD.bgX));}
function pdBgClose(){if(!PD.pick)return;PD.pick=false;PD.bgX=false;$('pdbgp').classList.remove('on');$('pdbgp').setAttribute('aria-hidden','true');
  if(PD.pickFrom==='fly'){PD.st='count';PD.cd=3;}pdCountUi();pdUi();}
function pdBgPick(id){pdBgSet(id);pdBgClose();}
function pdCountUi(){var c=$('pdcount');if(!c||!c.classList)return;var on=PD.on&&PD.st==='count';c.classList.toggle('on',on);if(on)c.textContent=String(Math.max(1,Math.ceil(PD.cd)));}
function pdSnd(k){if(muted||PD.mute||!AC)return;try{if(k==='hop')tone(540,0,0.09,'sine',0.1,820);else if(k==='pt'){tone(988,0,0.1,'square',0.05);tone(1480,0.07,0.16,'square',0.045);}
  else if(k==='crash'){tone(170,0,0.38,'sawtooth',0.16,55);tone(90,0,0.45,'sine',0.3,38);[1200,1700,2300].forEach(function(f,i){tone(f,0.02+i*0.05,0.06,'square',0.04,f*0.7);});}
  else if(k==='best')[784,988,1175,1568].forEach(function(f,i){tone(f,0.25+i*0.1,0.22,'square',0.06);});}catch(e){}}
function pdHop(){if(!PD.on)return;if(PD.st==='ready'){PD.st='fly';$('pdstart').classList.remove('on');}if(PD.st!=='fly')return;PD.vy=PD_HOP;PD.hops++;pdSnd('hop');}
function pdCrash(){if(PD.st!=='fly')return;PD.st='dead';PD.deadT=0;PD.shake=1;PD.flash=1;pdSnd('crash');
  var nb=PD.score>PD.best;if(nb){PD.best=PD.score;try{localStorage.setItem('szPinDodgeBest',String(PD.best));}catch(e){}}PD.newBest=nb;}
function pdStep(dt){if(!PD.on)return;PD.t+=dt;PD.shake=Math.max(0,PD.shake-dt*2.2);PD.flash=Math.max(0,PD.flash-dt*2.5);
  if(PD.st==='paused')return;if(PD.st==='count'){PD.cd-=dt;if(PD.cd<=0){PD.st='fly';PD.cd=0;}pdCountUi();return;}   // picker open / 3-2-1: the run is icy exactly as it was
  if(PD.st==='ready'){PD.y=PD.H*0.52+Math.sin(PD.t*3)*0.08;PD.dist+=dt*0.6;PD.spin+=dt*0.6/BALL_R;return;}
  if(PD.st==='dead'||PD.st==='over'){PD.deadT+=dt;PD.cols.forEach(function(c){if(c.fly)c.ft+=dt;});if(PD.y>PD_BR){PD.vy-=PD_G*dt;PD.y=Math.max(PD_BR,PD.y+PD.vy*dt);}
    if(PD.st==='dead'&&PD.deadT>0.8){PD.st='over';pdUi();}return;}
  var L=pdLevel(),dx=L.sp*dt;PD.dist+=dx;PD.spin+=dx/(BALL_R*PD_S);PD.vy=Math.max(-5.2,PD.vy-PD_G*dt);PD.y+=PD.vy*dt;
  PD.cols.forEach(function(c){c.x-=dx;});PD.cols=PD.cols.filter(function(c){return c.x>-5;});
  PD.next-=dx;if(PD.next<=0){var r=PD.rng,gap=L.gap,m=0.35+gap/2,lo=Math.max(m,PD.gc-1.1),hi=Math.min(PD.H-m,PD.gc+1.1),gc=lo+(hi-lo)*r();PD.gc=gc;
    PD.cols.push({x:PD.bx+4.6+PD.next,gc:gc,gap:gap,passed:false,spin:(r()-0.5)*0.6,fly:null,ft:0});PD.next+=L.dx;}
  if(PD.y-PD_BR<=0||PD.y+PD_BR>=PD.H){PD.y=Math.max(PD_BR,Math.min(PD.H-PD_BR,PD.y));pdCrash();return;}
  for(var i=0;i<PD.cols.length;i++){var c=PD.cols[i],ex=Math.max(c.x-PD_PW,Math.min(PD.bx,c.x+PD_PW))-PD.bx;
    var yl=c.gc-c.gap/2,yh=c.gc+c.gap/2;if(Math.abs(c.x-PD.bx)<PD_PW+PD_BR){var ey=PD.y<yl+PD_BR?Math.max(0,PD.y-yl):PD.y>yh-PD_BR?Math.max(0,yh-PD.y):1;
      var hitLo=PD.y-yl<PD_BR&&(Math.abs(ex)<PD_BR&&(PD.y<=yl||ex*ex+(PD.y-yl)*(PD.y-yl)<PD_BR*PD_BR)),hitHi=yh-PD.y<PD_BR&&(Math.abs(ex)<PD_BR&&(PD.y>=yh||ex*ex+(yh-PD.y)*(yh-PD.y)<PD_BR*PD_BR));
      if(hitLo||hitHi){var r2=PD.rng,f=[];for(var k=0;k<9;k++)f.push([0.4+r2()*1.6,(hitLo?1:-0.4)*(0.5+r2()*1.8),(r2()-0.5)*1.6,(r2()-0.5)*9]);c.fly=f;c.ft=0;pdCrash();return;}}
    if(!c.passed&&c.x+PD_PW<PD.bx-PD_BR){c.passed=true;PD.passed++;PD.score+=1;pdSnd('pt');pdUi();}}}
// +1 for every single pin in the column you fly past (bottom stack + hanging stack, the pins inside the play area = the ones drawn)
function pdPins(c){var PH=PIN_H*PD_S,lo=Math.max(0,Math.ceil((c.gc-c.gap/2)/PH-1e-6)),hi=Math.max(0,Math.ceil((PD.H-(c.gc+c.gap/2))/PH-1e-6));return lo+hi;}
function pdUi(){pdMuteUi();var s=$('pdscore');if(s)s.textContent=String(PD.score);var st=$('pdstart');if(st&&st.classList)st.classList.toggle('on',PD.on&&PD.st==='ready');var sst=$('pdstarts');if(sst){var tx=TV.on?'Press OK to hop. 1 point for every gap you pass!':'Tap to hop. 1 point for every gap you pass!';if(sst.textContent!==tx)sst.textContent=tx;}
  var o=$('pdover');if(o&&o.classList){var ov=PD.on&&PD.st==='over';o.classList.toggle('on',ov);if(ov){$('pdos').textContent=String(PD.score);$('pdob').textContent=String(PD.best);$('pdnew').style.display=PD.newBest?'block':'none';if(PD.newBest)pdSnd('best');if(TV.on)setTimeout(tvFix,0);}}
  var b=$('pdbest');if(b)b.textContent='Best '+PD.best;}
function pdEnter(){audio();if(!R3||!R3.pdRender)return;PD.tvMute=false;if(!pdBgOk(PD.bg))PD.bg='neon';PD.tvBg=false;if(PD.pick){PD.pick=false;$('pdbgp').classList.remove('on');}pdMuteUi();$('modesp').classList.remove('on');show(null);document.body.classList.remove('playing');document.body.classList.add('pd');state='pd';PD.on=true;muteSync(true);R3.pdShow(true);pdReset();if(TV.on)setTimeout(tvFix,0);}
function pdBack(){['gmenu','gskyp','mswp'].forEach(ovClose);PD.tvGame=false;if(PD.pick){PD.pick=false;$('pdbgp').classList.remove('on');}$('pdcount').classList.remove('on');PD.on=false;PD.st='ready';document.body.classList.remove('pd');$('pdover').classList.remove('on');$('pdstart').classList.remove('on');if(R3&&R3.pdShow)R3.pdShow(false);state='title';show('title');markModes();$('modesp').classList.add('on');if(TV.on)setTimeout(tvFix,0);}
$('playdodge').onclick=pdEnter;$('pdagain').onclick=function(){audio();pdReset();if(TV.on)setTimeout(tvFix,0);};$('pdback').onclick=pdBack;
$('pdmute').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();audio();pdMuteToggle();};$('pdmute').addEventListener('pointerdown',function(e){e.stopPropagation();});
$('pdbgbtn').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();audio();pdBgOpen();};$('pdbgbtn').addEventListener('pointerdown',function(e){e.stopPropagation();});
$('pdbgx').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();pdBgClose();};$('pdbgp').addEventListener('pointerdown',function(e){e.stopPropagation();});
$('pdui').addEventListener('pointerdown',function(e){if(!PD.on||PD.st==='over'||PD.pick||PD.st==='paused'||(e.target&&e.target.closest&&(e.target.closest('button')||e.target.closest('#pdbgp'))))return;e.preventDefault();audio();pdHop();});
function pdKey(type,k,rep){if(PD.st==='over')return null;
  if(PD.pick){if(type!=='down')return true;var n=$('pdbgl').children.length;   // background picker: up/down walk the list, right = close button, OK picks, Back closes
    if(k==='back'){pdBgClose();return true;}if(k==='up'||k==='down'){PD.bgX=false;PD.bgFoc=Math.max(0,Math.min(n-1,PD.bgFoc+(k==='down'?1:-1)));pdBgFocUi();return true;}
    if(k==='right'){PD.bgX=true;pdBgFocUi();return true;}if(k==='left'){PD.bgX=false;pdBgFocUi();return true;}
    if(k==='ok'){if(PD.bgX)pdBgClose();else{var row=$('pdbgl').children[PD.bgFoc];if(row)pdBgPick(row.getAttribute('data-bg'));}return true;}return true;}
  if(type==='down'&&!rep){if(k==='back'){pdBack();return true;}
    // D-pad right: game -> 🔊 -> 🖼️ ; left / down step back toward the game; OK presses the focused button, otherwise OK / up = hop
    if(k==='right'){if(PD.tvMute){PD.tvMute=false;PD.tvBg=true;}else if(PD.tvBg){PD.tvBg=false;PD.tvGame=true;}else if(!PD.tvGame)PD.tvMute=true;pdMuteUi();return true;}   // v26: ... -> 🎮
    if((k==='left'||k==='down')&&(PD.tvMute||PD.tvBg||PD.tvGame)){if(PD.tvGame&&k==='left'){PD.tvGame=false;PD.tvBg=true;}else if(PD.tvBg&&k==='left'){PD.tvBg=false;PD.tvMute=true;}else{PD.tvMute=false;PD.tvBg=false;PD.tvGame=false;}pdMuteUi();return true;}
    if(k==='ok'&&PD.tvMute){pdMuteToggle();return true;}if(k==='ok'&&PD.tvBg){pdBgOpen();return true;}if(k==='ok'&&PD.tvGame){PD.tvGame=false;pdMuteUi();mswOpen();return true;}if(PD.st==='count'||PD.st==='paused')return true;if(k==='ok'||k==='up')pdHop();}return true;}
// ---- v24 Pin Slicer: pins are tossed up in arcs; swipe (glowing trail) to slice them, +1 per pin, combo bonus for 3+ in one swipe.
// A swipe that touches a tossed bowling ball ends the round (crack + boom + one of the user's recorded lines). Missed pins don't end it.
// Own RNG (never Math.random), own 3D scene with 6 themes (never the same twice in a row), best in localStorage 'szPinSlicerBest' (validated).
var SL={on:false,st:'ready',objs:[],halves:[],sparks:[],score:0,best:0,t:0,next:0,theme:0,lastTheme:-1,rng:null,seed:1,Hv:6,Wv:8,shake:0,flash:0,fx:0,fy:0,deadT:0,
  trail:[],segs:[],strokeN:0,blade:false,cx:0,cy:3,keys:{},keyT:{},combo:0,sliced:0,lastClip:-1,vbuf:null,rum:null,tvCur:false};
SL.voice=true;try{SL.voice=localStorage.getItem('szPinSlicerVoice')!=='0';}catch(e){}
SL.bg='random';try{var psb0=localStorage.getItem('szPinSlicerBg');if(psb0==='iclane'||psb0==='icsky'||ICX3.indexOf(psb0)>=0)SL.bg=psb0;}catch(e){}   // v26: 'random' (default, the 6 rotating scenes exactly as before) or an Icy picture, only ever by an explicit pick   // v25 💬 voice lines on/off (Pin Slicer only)
try{var ps0=localStorage.getItem('szPinSlicerBest');SL.best=(ps0&&/^\d{1,5}$/.test(ps0))?+ps0:0;}catch(e){SL.best=0;}
var PS_IGN=0.7,PS_PANEL=0.6;function TIER_LO(){return !!(R3&&R3.lowGfx&&R3.lowGfx());}
var PS_SC=2.6,PS_PR=0.0605*PS_SC+0.05,PS_PL=PIN_H*PS_SC,PS_BR=BALL_R*PS_SC*0.92;
function psView(){var asp=innerWidth/Math.max(1,innerHeight);SL.Hv=asp<1?Math.min(11,6*Math.max(1,0.78/asp)):6;SL.Wv=SL.Hv*asp;}
function psToWorld(sx,sy){return {x:(sx/innerWidth-0.5)*SL.Wv,y:(1-sy/innerHeight)*SL.Hv};}
function psToScr(x,y){return {x:(x/SL.Wv+0.5)*innerWidth,y:(1-y/SL.Hv)*innerHeight};}
function psReset(seed){SL.seed=(seed!=null?seed:((Date.now()^(performance.now()*1000))>>>0))||1;SL.rng=pdRng(SL.seed^0x5bd1e995);psView();
  var th;do{th=Math.floor(SL.rng()*6);}while(th===SL.lastTheme);SL.theme=th;SL.lastTheme=th;
  SL.boom=null;SL.st='ready';SL.objs=[];SL.halves=[];SL.sparks=[];SL.score=0;SL.sliced=0;SL.t=0;SL.next=0.6;SL.shake=0;SL.flash=0;SL.deadT=0;SL.trail=[];SL.segs=[];SL.strokeN=0;SL.blade=false;SL.combo=0;SL.cx=0;SL.cy=SL.Hv*0.5;SL.newBest=false;psUi();psRumbleSync();}
function psLevel(){var t=SL.t,s=SL.sliced;return {gap:Math.max(0.85,1.6-t*0.008-s*0.004),n:1+Math.min(3,Math.floor(t/25+s/30)),ball:t<6?0:Math.min(0.34,0.14+t*0.002+s*0.002)};}
function psToss(kind){var r=SL.rng,H=SL.Hv,W=SL.Wv,g=1.25*H,x0=(r()-0.5)*W*0.8,h=H*(0.55+r()*0.33),vy=Math.sqrt(2*g*h),tp=vy/g,xt=(r()-0.5)*W*0.6;
  SL.objs.push({kind:kind,x:x0,y:-0.9,vx:(xt-x0)/(2*tp),vy:vy,a:(r()-0.5)*1.2,va:(r()-0.5)*6,sp:r()*6,vsp:2+r()*3});}
function psSnd(k){if(muted||!AC)return;try{
  if(k==='slice'){tone(1500,0,0.08,'sawtooth',0.05,500);tone(2400,0.01,0.05,'square',0.03,1800);}
  else if(k==='combo')[880,1175,1568,2093].forEach(function(f,i){tone(f,i*0.06,0.14,'square',0.05);});
  else if(k==='toss')tone(220,0,0.16,'sine',0.04,420);
  else if(k==='fizz'){tone(70,0,PS_IGN,'sawtooth',0.12,240);tone(300,0.05,PS_IGN-0.05,'square',0.025,1400);var r=pdRng(31337);for(var i=0;i<9;i++)tone(2000+r()*2500,0.05+i*0.07,0.03,'square',0.03,900);}
  else if(k==='boom'){[2600,1900,3100].forEach(function(f,i){tone(f,i*0.012,0.05,'square',0.07,f*0.4);});tone(140,0.02,0.6,'sawtooth',0.2,40);tone(70,0.02,0.8,'sine',0.38,28);}
  else if(k==='best')[784,988,1175,1568].forEach(function(f,i){tone(f,0.9+i*0.1,0.22,'square',0.06);});}catch(e){}}
// the user's recorded ball-hit lines (psvoice.js). v25: decoded up front (mode entry, retried at every hit), played on their own bus
// (not the bowling voice bus / list, so bowling cooldowns, Replay or 'one line at a time' can never block or stop it), started 0.15 s
// after the hit (during the ignite, not buried under the boom), effects ducked under it, queued if a clip is still decoding or the
// audio context is waking up. Respects sound mute and the Voice setting. One clip per hit, picked with the Pin Slicer RNG, no repeat.
var PSV_SPECIAL='psball30',PSV_SCORE=30,PSV_ALL=Object.keys(window.PS_VOICE||{}).sort(),PSV_KEYS=PSV_ALL.filter(function(k){return k!==PSV_SPECIAL;});   // v25: psball30 = the special 'you made it farther' line, only for hits at a run score of 30+
function psVoiceLoad(){if(!AC)return;if(!SL.vbuf)SL.vbuf={};if(!SL.vdec)SL.vdec={};var V=window.PS_VOICE||{};PSV_ALL.forEach(function(k){if(SL.vbuf[k]||SL.vdec[k])return;SL.vdec[k]=1;
  try{var bin=atob(V[k]),buf=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i);
    AC.decodeAudioData(buf.buffer,function(d){SL.vbuf[k]=d;SL.vdec[k]=0;if(SL.vpend&&SL.vpend.k===k)psVoiceGo();},function(){SL.vdec[k]=0;});}catch(e){SL.vdec[k]=0;}});}
function psVoiceBus(){if(!SL.vbus){OUT();SL.vbus=AC.createGain();SL.vbus.gain.value=1.0;SL.vbus.connect(MASTER);}return SL.vbus;}
function psVoice(delay){if(!PSV_KEYS.length)return 0;var k;
  if(SL.score>=PSV_SCORE&&PSV_ALL.indexOf(PSV_SPECIAL)>=0)k=PSV_SPECIAL;   // run score 30 or more: always the special line (pool + its no-repeat memory untouched)
  else{var opts=PSV_KEYS.length>1?PSV_KEYS.filter(function(k){return k!==SL.lastClipK;}):PSV_KEYS;k=opts[Math.floor(SL.rng()*opts.length)];SL.lastClipK=k;}
  SL.vlog=SL.vlog||[];var e={k:k,hit:SL.hits=(SL.hits||0)+1,started:false,why:''};SL.vlog.push(e);if(SL.vlog.length>200)SL.vlog.shift();
  if(muted||!voiceOn||!SL.voice||!VOICE_ALL){e.why=muted?'muted':!VOICE_ALL?'your voice off':!SL.voice?'ps voice off':'voice off';return 0;}if(!AC){e.why='no audio';return 0;}
  SL.vpend={k:k,e:e,at:performance.now()+(delay||0.15)*1000,dl:performance.now()+2500};psVoiceLoad();psVoiceGo();return SL.vbuf[k]?SL.vbuf[k].duration:0;}
function psVoiceGo(){var P=SL.vpend;if(!P||!AC)return;if(performance.now()>P.dl){P.e.why='timeout';SL.vpend=null;return;}if(muted||!voiceOn||!VOICE_ALL){P.e.why='muted';SL.vpend=null;return;}
  var b=SL.vbuf&&SL.vbuf[P.k];if(!b){psVoiceLoad();return;}   // decode still running: played the moment it lands (decode callback / psStep retry)
  if(AC.state!=='running'){try{AC.resume().then(psVoiceGo,function(){});}catch(e){}if(!P.rs){P.rs=1;}return;}
  SL.vpend=null;var t=AC.currentTime+Math.max(0.02,(P.at-performance.now())/1000),src=AC.createBufferSource();src.buffer=b;if(P.k===PSV_SPECIAL){var sg=AC.createGain();sg.gain.value=1.6;src.connect(sg);sg.connect(psVoiceBus());}else src.connect(psVoiceBus());src.start(t);   // special take (psball30) is quieter/peakier: +4 dB on playback, the master compressor holds the peaks
  SL.vsrc=src;SL.lastClip=P.k;P.e.started=true;P.e.t=t;P.e.d=b.duration;src.onended=function(){if(SL.vsrc===src)SL.vsrc=null;};
  var d=b.duration;if(FX){FX.gain.cancelScheduledValues(AC.currentTime);FX.gain.setTargetAtTime(0.4,t-0.03,0.05);FX.gain.setTargetAtTime(1.0,t+d,0.25);}   // effects (fizz/boom) ducked under the voice line
  if(SL.rum){var g=SL.rum.g.gain;g.cancelScheduledValues(AC.currentTime);g.setTargetAtTime(SL.rum.lvl*0.316,t-0.05,0.08);g.setTargetAtTime(SL.st==='play'?SL.rum.lvl:0.0001,t+d,0.3);}}   // duck the lava rumble ~-10 dB under the voice line
function psVoiceStop(){SL.vpend=null;if(SL.vsrc){try{SL.vsrc.stop();}catch(e){}SL.vsrc=null;}if(AC&&FX){FX.gain.cancelScheduledValues(AC.currentTime);FX.gain.setTargetAtTime(1.0,AC.currentTime,0.05);}}
// lava scene ambience: filtered brown noise (30-80 Hz) + slow LFO swell, seamless loop; only while the lava round is being played
function psRumbleSync(){var want=SL.on&&(SL.st==='play'||SL.st==='dead')&&PS_THEMES_X(SL.theme)==='lava'&&!ICX[SL.bg]&&!muted&&!document.hidden&&!!AC;if(want&&!SL.rum)psRumbleStart();else if(!want&&SL.rum)psRumbleStop();}
function PS_THEMES_X(i){return ['','stars','ice','sun','disco','lava'][i]||'';}
function psRumbleStart(){try{var sr=AC.sampleRate,n=Math.floor(sr*6),xf=Math.floor(sr*0.5),buf=AC.createBuffer(1,n+xf,sr),d=buf.getChannelData(0),r=pdRng(90210),last=0,i;
    for(i=0;i<n+xf;i++){last=(last+0.02*(r()*2-1))/1.02;d[i]=last*3.5;}for(i=0;i<xf;i++){var f=i/xf;d[i]=d[i]*f+d[n+i]*(1-f);}   // crossfade the tail into the head = seamless loop
    var lp=buf.getChannelData(0).subarray(0,n),b2=AC.createBuffer(1,n,sr);b2.copyToChannel?b2.copyToChannel(lp,0):b2.getChannelData(0).set(lp);
    var src=AC.createBufferSource();src.buffer=b2;src.loop=true;var hp=AC.createBiquadFilter();hp.type='highpass';hp.frequency.value=30;var lpf=AC.createBiquadFilter();lpf.type='lowpass';lpf.frequency.value=80;lpf.Q.value=0.7;
    var sw=AC.createGain();sw.gain.value=0.75;var lfo=AC.createOscillator();lfo.frequency.value=0.09;var ld=AC.createGain();ld.gain.value=0.25;lfo.connect(ld);ld.connect(sw.gain);
    var g=AC.createGain(),lvl=0.35;g.gain.value=0.0001;src.connect(hp);hp.connect(lpf);lpf.connect(sw);sw.connect(g);g.connect(OUT());src.start();lfo.start();g.gain.setTargetAtTime(lvl,AC.currentTime,0.5);
    SL.rum={src:src,lfo:lfo,g:g,lvl:lvl};}catch(e){SL.rum=null;}}
function psRumbleStop(){var R=SL.rum;SL.rum=null;if(!R||!AC)return;try{R.g.gain.cancelScheduledValues(AC.currentTime);R.g.gain.setTargetAtTime(0.0001,AC.currentTime,0.25);var t=AC.currentTime+1.4;R.src.stop(t);R.lfo.stop(t);}catch(e){}}
document.addEventListener('visibilitychange',function(){if(document.hidden&&SL.on&&SL.st==='play'){SL.st='paused';psUi();}psRumbleSync();});
function psBurst(x,y,n){var r=SL.rng;for(var i=0;i<n;i++){var a=r()*6.283,v=1.5+r()*4;SL.sparks.push({x:x,y:y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,l:0.35+r()*0.4});}if(SL.sparks.length>240)SL.sparks.splice(0,SL.sparks.length-240);}
function segDist(ax,ay,bx,by,cx,cy,dx,dy){function pt(px,py,x1,y1,x2,y2){var vx=x2-x1,vy=y2-y1,l=vx*vx+vy*vy,t=l?Math.max(0,Math.min(1,((px-x1)*vx+(py-y1)*vy)/l)):0,ex=x1+vx*t-px,ey=y1+vy*t-py;return Math.sqrt(ex*ex+ey*ey);}
  var d1=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax),d2=(bx-ax)*(dy-ay)-(by-ay)*(dx-ax),d3=(dx-cx)*(ay-cy)-(dy-cy)*(ax-cx),d4=(dx-cx)*(by-cy)-(dy-cy)*(bx-cx);if(d1*d2<0&&d3*d4<0)return 0;
  return Math.min(pt(ax,ay,cx,cy,dx,dy),pt(bx,by,cx,cy,dx,dy),pt(cx,cy,ax,ay,bx,by),pt(dx,dy,ax,ay,bx,by));}
function psCut(s){var hit=false;for(var i=SL.objs.length-1;i>=0;i--){var o=SL.objs[i];
    if(o.kind==='ball'){var bd=segDist(s[0],s[1],s[2],s[3],o.x,o.y,o.x,o.y);if(bd<PS_BR){psBallHit(o);return;}continue;}
    var ux=-Math.sin(o.a),uy=Math.cos(o.a),h=PS_PL/2,d=segDist(s[0],s[1],s[2],s[3],o.x-ux*h,o.y-uy*h,o.x+ux*h,o.y+uy*h);
    if(d<PS_PR){SL.objs.splice(i,1);SL.score++;SL.sliced++;SL.strokeN++;if(SL.strokeN>=3){SL.score++;SL.combo=SL.strokeN;psComboUi(SL.strokeN,o.x,o.y);}hit=true;
      var nx=-(s[3]-s[1]),ny=s[2]-s[0],nl=Math.hypot(nx,ny)||1;nx/=nl;ny/=nl;if(nx*ux+ny*uy<0){nx=-nx;ny=-ny;}
      SL.halves.push({top:true,x:o.x+ux*h*0.5,y:o.y+uy*h*0.5,vx:o.vx+nx*1.4,vy:o.vy+ny*1.4+0.5,a:o.a,va:o.va+2.5,sp:o.sp,vsp:o.vsp});
      SL.halves.push({top:false,x:o.x-ux*h*0.5,y:o.y-uy*h*0.5,vx:o.vx-nx*1.4,vy:o.vy-ny*1.4,a:o.a,va:o.va-2.5,sp:o.sp,vsp:o.vsp});psBurst(o.x,o.y,18);}}
  if(hit){psSnd(SL.strokeN>=3?'combo':'slice');psUi();}}
function psComboUi(n,x,y){var e=$('pscombo');if(!e)return;var p=psToScr(x,y);e.textContent='Combo ×'+n+'  +'+(n-2);e.style.left=Math.round(Math.max(60,Math.min(innerWidth-60,p.x)))+'px';e.style.top=Math.round(Math.max(90,Math.min(innerHeight-60,p.y)))+'px';e.classList.remove('on');void e.offsetWidth;e.classList.add('on');}
function psBallHit(o){if(SL.st!=='play')return;SL.st='dead';SL.deadT=0;SL.flash=0.5;SL.fx=o.x;SL.fy=o.y;SL.shake=0.3;o.hit=true;SL.boom={t:0,x:o.x,y:o.y,a:o.a,blown:false,bt:0,fr:[],em:[]};SL.blade=false;psSnd('fizz');psVoice(0.15);
  if(SL.score>SL.best){SL.best=SL.score;SL.newBest=true;try{localStorage.setItem('szPinSlicerBest',String(SL.best));}catch(e){}}psRumbleSync();}
function psBoomStep(X,dt,g){X.bt+=dt;X.fr.forEach(function(q){q.vy-=g*0.7*dt;q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt;q.rx+=q.wx*dt;q.ry+=q.wy*dt;q.rz+=q.wz*dt;});X.em.forEach(function(e){e.vy-=3*dt;e.x+=e.vx*dt;e.y+=e.vy*dt;e.vx*=0.98;e.l-=dt;});}
function psStep(dt){if(!SL.on)return;psView();var ks=SL.keys,now=performance.now();SL.shake=Math.max(0,SL.shake-dt*2);SL.flash=Math.max(0,SL.flash-dt*(SL.boom&&SL.boom.blown?3.2:1.4));
  if(SL.rum&&muted)psRumbleStop();
  if(SL.vpend)psVoiceGo();if((SL.vsrc||SL.vpend)&&(muted||!voiceOn||!SL.voice||!VOICE_ALL))psVoiceStop();
  // TV / controller cursor: D-pad / stick moves it, OK / A held = blade
  if(SL.tvCur&&SL.st!=='over'){var sp=SL.Hv*0.95*dt,mx=0,my=0;['left','right','up','down'].forEach(function(k){if(ks[k]&&now-(SL.keyT[k]||0)>650&&PAD&&TV.kind==='pad')ks[k]=false;});
    if(ks.left)mx-=1;if(ks.right)mx+=1;if(ks.up)my+=1;if(ks.down)my-=1;if(typeof PAD!=='undefined'&&PAD.ax){mx+=padDZ(PAD.ax.x||0);my-=padDZ(PAD.ax.y||0);}
    var px=SL.cx,py=SL.cy;SL.cx=Math.max(-SL.Wv/2,Math.min(SL.Wv/2,SL.cx+mx*sp));SL.cy=Math.max(0,Math.min(SL.Hv,SL.cy+my*sp));
    if(SL.blade&&(SL.cx!==px||SL.cy!==py)){SL.segs.push([px,py,SL.cx,SL.cy]);SL.trail.push({x:SL.cx,y:SL.cy,t:now});}}
  SL.sparks.forEach(function(q){q.x+=q.vx*dt;q.y+=q.vy*dt;q.vy-=6*dt;q.l-=dt;});SL.sparks=SL.sparks.filter(function(q){return q.l>0;});
  var g=1.25*SL.Hv;SL.halves.forEach(function(h){h.vy-=g*dt;h.x+=h.vx*dt;h.y+=h.vy*dt;h.a+=h.va*dt;h.sp+=h.vsp*dt;});SL.halves=SL.halves.filter(function(h){return h.y>-2.5;});
  if(SL.st==='ready'||SL.st==='paused'||SL.st==='over'){SL.segs=[];if(SL.st==='over'){SL.objs.forEach(function(o){if(!o.hit){o.vy-=g*dt;o.x+=o.vx*dt;o.y+=o.vy*dt;o.a+=o.va*dt;}});if(SL.boom&&SL.boom.blown&&SL.boom.bt<4)psBoomStep(SL.boom,dt,g);}return;}
  if(SL.st==='dead'){SL.deadT+=dt;SL.segs=[];var sl=dt*0.12,X=SL.boom;   // everything else drifts in slow motion while the ball ignites
    SL.objs.forEach(function(o){if(o.hit)return;o.vy-=g*sl;o.x+=o.vx*sl;o.y+=o.vy*sl;o.a+=o.va*sl;});
    if(X){X.t+=dt;if(!X.blown&&X.t>=PS_IGN){X.blown=true;X.bt=0;var r=SL.rng,cs=(R3&&R3.psChunkCenters)?R3.psChunkCenters():[];
        X.fr=cs.map(function(c){var l=Math.hypot(c[0],c[1],c[2])||1,dx=c[0]/l,dy=c[1]/l,v=3+r()*4;return {x:X.x+c[0]*PS_SC*1.3,y:X.y+c[1]*PS_SC*1.3,z:c[2]*PS_SC*1.3,vx:dx*v+(r()-0.5),vy:dy*v+1.5+r()*2,vz:c[2]/l*v*0.5,rx:r()*6,ry:r()*6,rz:r()*6,wx:(r()-0.5)*14,wy:(r()-0.5)*14,wz:(r()-0.5)*14};});
        var NE=TIER_LO()?50:140;for(var i=0;i<NE;i++){var a=r()*6.283,v=2+r()*7;X.em.push({x:X.x,y:X.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v+1,l:0.5+r()*0.9});}
        psBurst(X.x,X.y,TIER_LO()?12:30);SL.flash=1;SL.shake=1.4;psSnd('boom');}
      if(X.blown)psBoomStep(X,dt,g);}
    if(X&&X.blown&&X.bt>=PS_PANEL){SL.st='over';psUi();}return;}
  SL.t+=dt;var L=psLevel();SL.next-=dt;if(SL.next<=0){var r=SL.rng,nb=0;for(var i=0;i<L.n;i++){var ball=r()<L.ball&&nb<(SL.t>40?2:1);if(ball)nb++;psToss(ball?'ball':'pin');}psSnd('toss');SL.next=L.gap*(0.8+r()*0.4);}
  SL.objs.forEach(function(o){o.vy-=g*dt;o.x+=o.vx*dt;o.y+=o.vy*dt;o.a+=o.va*dt;o.sp+=o.vsp*dt;});SL.objs=SL.objs.filter(function(o){return o.y>-1.5||o.vy>0;});
  var segs=SL.segs;SL.segs=[];for(var k=0;k<segs.length&&SL.st==='play';k++)psCut(segs[k]);}
function psUi(){var s=$('psscore');if(s)s.textContent=String(SL.score);var b=$('psbest');if(b)b.textContent='Best '+SL.best;
  var st=$('psstart');if(st&&st.classList){st.classList.toggle('on',SL.on&&(SL.st==='ready'||SL.st==='paused'));$('psstartb').textContent=SL.st==='paused'?'Paused':'Swipe to slice!';}
  var o=$('psover');if(o&&o.classList){var ov=SL.on&&SL.st==='over';o.classList.toggle('on',ov);if(ov){$('psos').textContent=String(SL.score);$('psob').textContent=String(SL.best);$('psnew').style.display=SL.newBest?'block':'none';if(SL.newBest)psSnd('best');if(TV.on)setTimeout(tvFix,0);}}
  var th=$('psth');if(th)th.textContent=ICX[SL.bg]?ICX[SL.bg].label:(['Strike Zone Alley','Cosmic Alley','Ice Glow Alley','Sunset Arcade','Rainbow Disco','Lava Alley'][SL.theme]||'');
  var c=$('pscur');if(c&&c.classList)c.classList.toggle('on',SL.on&&SL.tvCur&&SL.st!=='over');psRumbleSync();}
function psGo(){if(SL.st==='ready'||SL.st==='paused'){SL.st='play';psUi();}}
function psEnter(){audio();if(!R3||!R3.psRender)return;psVoiceLoad();$('modesp').classList.remove('on');show(null);document.body.classList.remove('playing');document.body.classList.add('ps');state='ps';SL.on=true;muteSync(true);psVoiceUi();psFzUi();SL.tvCur=TV.on;R3.psShow(true);psReset();if(TV.on)setTimeout(tvFix,0);}
function psVoiceUi(){var b=$('psvoicebtn');if(b&&b.classList){b.classList.toggle('off',!SL.voice||!VOICE_ALL);b.classList.toggle('vlock',!VOICE_ALL);b.setAttribute('aria-pressed',SL.voice&&VOICE_ALL?'true':'false');b.title=!VOICE_ALL?'Your Voice is off (Scores & Style)':SL.voice?'Voice: on':'Voice: off';}
  var m=$('psmute');if(m&&m.classList)m.classList.toggle('tvf',!!(SL.on&&SL.tvBtn==='mute'));var gb=$('psbgbtn');if(gb&&gb.classList)gb.classList.toggle('tvf',!!(SL.on&&SL.tvBtn==='bg'));var fb=$('psfzbtn');if(fb&&fb.classList)fb.classList.toggle('tvf',!!(SL.on&&SL.tvBtn==='fz'));if(b&&b.classList)b.classList.toggle('tvf',!!(SL.on&&SL.tvBtn==='voice'));var sg=$('psgame');if(sg&&sg.classList)sg.classList.toggle('tvf',!!(SL.on&&SL.tvBtn==='game'));muteUi();}
function psBgList(){return [{id:'random',label:'Random scenes (default)',thumb:null},{id:'iclane',label:ICX.iclane.label,thumb:ICX.iclane.p},{id:'icsky',label:ICX.icsky.label,thumb:ICX.icsky.p}].concat(ICX3.map(function(k){return {id:k,label:ICX[k].label,thumb:ICX[k].l};}));}
// v29 ❄️ button: Random -> Ice Palace Sunset -> Ice Palace Interior -> Enchanted Forest -> Random (manual only; saved in szPinSlicerBg like the picker)
function psFzCycle(){var i=ICX3.indexOf(SL.bg),n=i<0?ICX3[0]:i<ICX3.length-1?ICX3[i+1]:'random';SL.bg=n;try{localStorage.setItem('szPinSlicerBg',n);}catch(e){}psFzUi(true);psUi();}
function psFzUi(flash){var b=$('psfzbtn');if(!b||!b.classList)return;var on=ICX3.indexOf(SL.bg)>=0;b.classList.toggle('off',!on);b.title=on?ICX[SL.bg].label:'Icy backgrounds: Random scenes';b.setAttribute('aria-label',b.title);
  if(flash){var t=$('psth');if(t)t.textContent=on?ICX[SL.bg].label:'Random scenes';}}
function psBgOpen(){if(!SL.on||SL.pick||SL.st==='dead')return;if(SL.st==='play'){SL.st='paused';}SL.pick=true;SL.tvBtn=null;SL.blade=false;SL.keys={};var L=psBgList(),el=$('psbgl');el.innerHTML='';SL.bgFoc=Math.max(0,L.findIndex(function(b){return b.id===SL.bg;}));SL.bgX=false;
  L.forEach(function(b){var r=document.createElement('button');r.className='pdbgi'+(b.id===SL.bg?' cur':'');r.setAttribute('data-bg',b.id);var sw=document.createElement('i');
    if(b.thumb)sw.style.backgroundImage='url('+b.thumb+')';else sw.style.background='linear-gradient(135deg,#0b0420,#3a0a6a 30%,#ff3ad0 48%,#3affd8 62%,#0a1a40)';
    var nm=document.createElement('b');nm.textContent=b.label;r.appendChild(sw);r.appendChild(nm);r.onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();psBgPick(b.id);};el.appendChild(r);});
  $('psbgp').classList.add('on');$('psbgp').setAttribute('aria-hidden','false');psBgFocUi(true);psVoiceUi();psUi();}
function psBgFocUi(scroll){var rows=$('psbgl').children;for(var i=0;i<rows.length;i++){var on=TV.on&&SL.pick&&i===SL.bgFoc&&!SL.bgX;rows[i].classList.toggle('tvf',on);if((on||(scroll&&rows[i].classList.contains('cur')))&&rows[i].scrollIntoView)rows[i].scrollIntoView({block:'nearest'});}
  $('psbgx').classList.toggle('tvf',!!(TV.on&&SL.pick&&SL.bgX));}
function psBgClose(){if(!SL.pick)return;SL.pick=false;SL.bgX=false;$('psbgp').classList.remove('on');$('psbgp').setAttribute('aria-hidden','true');psUi();}   // a paused run stays paused: swipe (or OK) to carry on
function psBgPick(id){if(id!=='iclane'&&id!=='icsky'&&ICX3.indexOf(id)<0)id='random';SL.bg=id;try{localStorage.setItem('szPinSlicerBg',id);}catch(e){}psFzUi();psBgClose();}
function psVoiceToggle(){if(!VOICE_ALL){voiceToast(VOICE_LOCK_MSG);return;}SL.voice=!SL.voice;try{localStorage.setItem('szPinSlicerVoice',SL.voice?'1':'0');}catch(e){}if(!SL.voice)psVoiceStop();psVoiceUi();}
function psBack(){SL.tvBtn=null;['gmenu','gskyp','mswp'].forEach(ovClose);if(SL.pick){SL.pick=false;$('psbgp').classList.remove('on');}SL.on=false;SL.st='ready';psRumbleStop();document.body.classList.remove('ps');$('psover').classList.remove('on');$('psstart').classList.remove('on');if(R3&&R3.psShow)R3.psShow(false);state='title';show('title');markModes();$('modesp').classList.add('on');if(TV.on)setTimeout(tvFix,0);}
$('playslicer').onclick=psEnter;['psmute','psvoicebtn','psbgbtn','psfzbtn','psbgp','psgame'].forEach(function(id){$(id).addEventListener('pointerdown',function(e){e.stopPropagation();});});$('psmute').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();audio();muteToggle();};$('psvoicebtn').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();audio();psVoiceToggle();};$('psbgbtn').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();audio();psBgOpen();};$('psfzbtn').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();audio();psFzCycle();};psFzUi();$('psbgx').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();psBgClose();};$('psbgp').addEventListener('click',function(e){if(e.target===$('psbgp'))psBgClose();});$('psagain').onclick=function(){audio();psReset();if(TV.on)setTimeout(tvFix,0);};$('psback').onclick=psBack;
(function(){var ui=$('psui'),down=false,last=null;
  function P(e){return psToWorld(e.clientX,e.clientY);}
  ui.addEventListener('pointerdown',function(e){if(!SL.on||SL.st==='over'||SL.pick||(e.target&&e.target.closest&&(e.target.closest('button')||e.target.closest('#psbgp'))))return;e.preventDefault();audio();SL.tvCur=false;psUi();
    if(SL.st==='ready'||SL.st==='paused')psGo();down=true;last=P(e);SL.strokeN=0;SL.trail.push({x:last.x,y:last.y,t:performance.now(),s:1});try{ui.setPointerCapture(e.pointerId);}catch(_){}});
  ui.addEventListener('pointermove',function(e){if(!down||!SL.on)return;var evs=e.getCoalescedEvents?e.getCoalescedEvents():[e];if(!evs.length)evs=[e];evs.forEach(function(ev){var p=P(ev);if(Math.hypot(p.x-last.x,p.y-last.y)<0.01)return;SL.segs.push([last.x,last.y,p.x,p.y]);last=p;SL.trail.push({x:p.x,y:p.y,t:performance.now()});});});
  function up(){down=false;SL.strokeN=0;}ui.addEventListener('pointerup',up);ui.addEventListener('pointercancel',up);})();
function psKey(type,k,rep){if(SL.st==='over')return null;var now=performance.now();SL.tvCur=true;
  if(SL.pick){if(type!=='down'||rep)return true;var pn=$('psbgl').children.length;   // v26 picker: ▲▼ walk the list, ▶ = ✕, OK picks / closes, Back closes
    if(k==='back'){psBgClose();return true;}if(k==='up'||k==='down'){SL.bgX=false;SL.bgFoc=Math.max(0,Math.min(pn-1,SL.bgFoc+(k==='down'?1:-1)));psBgFocUi();return true;}
    if(k==='right'){SL.bgX=true;psBgFocUi();return true;}if(k==='left'){SL.bgX=false;psBgFocUi();return true;}
    if(k==='ok'){if(SL.bgX)psBgClose();else{var prw=$('psbgl').children[SL.bgFoc];if(prw)psBgPick(prw.getAttribute('data-bg'));}return true;}return true;}
  // v26: one more stop on the TV button row: ◀ from 🖼️ = 🎮 Switch game
  if(SL.tvBtn){if(type!=='down'||rep)return true;   // v25: TV focus on the 🖼️ / 💬 / 🔊 buttons (◀ ▶ switch, OK presses, ▼ or Back = back to the blade)
    if(k==='left')SL.tvBtn=SL.tvBtn==='mute'?'voice':SL.tvBtn==='voice'?'bg':SL.tvBtn==='bg'?'fz':'game';else if(k==='right')SL.tvBtn=SL.tvBtn==='game'?'fz':SL.tvBtn==='fz'?'bg':SL.tvBtn==='bg'?'voice':'mute';else if(k==='ok'){if(SL.tvBtn==='mute')muteToggle();else if(SL.tvBtn==='fz')psFzCycle();else if(SL.tvBtn==='bg'){psBgOpen();return true;}else if(SL.tvBtn==='game'){SL.tvBtn=null;psVoiceUi();mswOpen();return true;}else psVoiceToggle();}else if(k==='down'||k==='back')SL.tvBtn=null;psVoiceUi();return true;}
  if(k==='up'&&type==='down'&&!rep&&!SL.blade&&SL.cy>=SL.Hv-1e-6){SL.tvBtn='mute';SL.keys={};psVoiceUi();return true;}   // ▲ again at the top edge = the buttons
  if(k==='back'){if(type==='down'&&!rep)psBack();return true;}
  if(k==='ok'){if(type==='down'&&!rep){if(SL.st!=='play')psGo();SL.blade=true;SL.strokeN=0;SL.trail.push({x:SL.cx,y:SL.cy,t:now,s:1});}else if(type==='up'){SL.blade=false;SL.strokeN=0;}psUi();return true;}
  if(k==='up'||k==='down'||k==='left'||k==='right'){SL.keys[k]=type!=='up';SL.keyT[k]=now;return true;}return true;}
// glowing finger trail (2D overlay on top of the 3D view): last ~0.2 s of the swipe, theme-coloured core + neon-green glow
function psTrailDraw(){var cv=$('pstrail');if(!cv||!cv.getContext)return;var dpr=Math.min(2,window.devicePixelRatio||1),W=Math.round(innerWidth*dpr),H=Math.round(innerHeight*dpr);if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
  var g=cv.getContext('2d'),now=performance.now();g.clearRect(0,0,W,H);SL.trail=SL.trail.filter(function(p){return now-p.t<220;});var tr=SL.trail;
  if(SL.tvCur){var c=$('pscur');if(c&&c.style){var q=psToScr(SL.cx,SL.cy);c.style.transform='translate('+Math.round(q.x)+'px,'+Math.round(q.y)+'px)';c.classList.toggle('blade',SL.blade);}}
  if(tr.length<2)return;g.lineCap='round';g.lineJoin='round';
  for(var pass=0;pass<2;pass++){for(var i=1;i<tr.length;i++){if(tr[i].s)continue;var a=psToScr(tr[i-1].x,tr[i-1].y),b=psToScr(tr[i].x,tr[i].y),f=1-(now-tr[i].t)/220;
    g.strokeStyle=pass?'rgba(240,255,230,'+(0.95*f)+')':'rgba(90,255,60,'+(0.55*f)+')';g.lineWidth=(pass?4:16)*dpr*(0.35+0.65*f);g.shadowColor='#5aff3a';g.shadowBlur=pass?0:18*dpr;g.beginPath();g.moveTo(a.x*dpr,a.y*dpr);g.lineTo(b.x*dpr,b.y*dpr);g.stroke();}}g.shadowBlur=0;}
$('home').onclick=function(){var wasGolf=MODE==='golf';state='title';show('title');document.body.classList.remove('playing');if(wasGolf){$('gnextbox').classList.remove('on');$('golfcard').classList.remove('on');if(R3&&R3.golfOff)R3.golfOff();}};
Array.prototype.forEach.call(document.querySelectorAll('.gpick'),function(b){b.onclick=function(){audio();golfPlayers(b.getAttribute('data-r'))};});
Array.prototype.forEach.call(document.querySelectorAll('.gplay'),function(b){b.onclick=function(){audio();golfStartRound(golf.pendR||golf.round||'front',+b.getAttribute('data-n'))};});$('gplback').onclick=function(){if(GOLF_PACKS[golf.pack]&&GOLF_PACKS[golf.pack].six)golfPacks();else golfPick();};
$('gpclose').onclick=function(){if(golf.mpPick){golf.mpPick=false;show('mplobby');mpUi();return;}state='title';show('title');markModes();$('modesp').classList.add('on');};$('gnext').onclick=function(e){e.stopPropagation();golfNext();};
['pointerdown','touchstart','mousedown'].forEach(function(ev){$('gnextbox').addEventListener(ev,function(e){e.stopPropagation();},{passive:true});});
Array.prototype.forEach.call(document.querySelectorAll('.gcourse'),function(b){b.onclick=function(){golfSetCourse(b.getAttribute('data-c'))};});
$('golfagain').onclick=function(){if(GOLF_PACKS[golf.pack]&&GOLF_PACKS[golf.pack].six)golfPlayers('bonus');else golfPick();};$('gpback').onclick=function(){golfPacks();};$('gkclose').onclick=function(){if(golf.mpPick){golf.mpPick=false;show('mplobby');mpUi();return;}state='title';show('title');markModes();$('modesp').classList.add('on');};
Array.prototype.forEach.call(document.querySelectorAll('.gpack'),function(b){b.onclick=function(){audio();golfSetPack(b.getAttribute('data-p'));if(GOLF_PACKS[golf.pack].six)golfPlayers('bonus');else golfPick();};});$('golfhome').onclick=function(){state='title';show('title');if(R3&&R3.golfOff)R3.golfOff();};
function golfPickBest(){Object.keys(GOLF_ROUNDS).forEach(function(r){var el=document.querySelector('.gpick[data-r="'+r+'"] i');if(!el)return;var b=0;try{b=+localStorage.getItem(golfBestKey(r))||0}catch(e){}var par=0,ok=true;GOLF_ROUNDS[r].holes.forEach(function(i){if(GOLF_HOLES[i])par+=GOLF_HOLES[i].p;else ok=false;});el.textContent=ok?'Par '+par+(b?' · Best '+b:''):'';});}try{golfPickBest();}catch(e){}
/* v21: the title Voice switch was removed; voice is toggled in game by the HUD 🎤 button (still persisted) */
$('gpowbtn').onclick=function(){GPOW_ON=!GPOW_ON;try{localStorage.setItem('szGolfPowerBar',GPOW_ON?'1':'0');}catch(e){}gpowUi();if(!GPOW_ON)gpowShow(null);};gpowUi();
$('vallbtn').onclick=function(){setVoiceAll(!VOICE_ALL);};vallUi();
var hsFromX=false;$('extrasbtn').onclick=function(){$('extrasp').classList.add('on');};$('xclose').onclick=$('xback').onclick=function(){$('extrasp').classList.remove('on');};(function(b){var t0=0,ring=null,down=false;
  // tap vs hold is decided on release from the input events' own timestamps, so a busy frame can't turn a tap into a hold (or back)
  function stop(e){e.stopPropagation();}
  ['touchstart','touchend','touchmove','mousedown','mouseup','click'].forEach(function(ev){b.addEventListener(ev,stop,{passive:true});});
  b.addEventListener('pointerdown',function(e){e.stopPropagation();e.preventDefault();down=true;t0=e.timeStamp;b.classList.add('holding');
    clearTimeout(ring);ring=setTimeout(function(){if(down)voiceToast(!VOICE_ALL&&!vExempt()?VOICE_LOCK_MSG:voiceOn?'🔁 Replay':'🎤 Voice is off');},500);audio();});
  function end(e){e.stopPropagation();e.preventDefault();if(!down)return;down=false;clearTimeout(ring);b.classList.remove('holding');var held=e.timeStamp-t0;
    if(held<400){if(!VOICE_ALL&&!vExempt())voiceToast(VOICE_LOCK_MSG);else{setVoice(!voiceOn);voiceToast();}}else if(held>=500){replayVoice();}}
  b.addEventListener('pointerup',end);b.addEventListener('pointercancel',function(){down=false;clearTimeout(ring);b.classList.remove('holding');});
  b.addEventListener('contextmenu',function(e){e.preventDefault();});})($('voice2'));
var vtT=null;function voiceToast(msg){var t=$('vtoast');if(!t)return;t.textContent=msg||(voiceOn?'🎤 Voice on':'🎤 Voice off');t.classList.add('on');clearTimeout(vtT);vtT=setTimeout(function(){t.classList.remove('on')},1300);}voiceUi();
$('mute').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();muteToggle();};
// ---------------- HUD ----------------
(function(){var h='';for(var i=0;i<10;i++){if(i===5)h+='<div id="avatar"><img src="img/f_tiara.jpg"><img class="szb" src="img/szball.png" alt=""></div>';
  h+='<div class="fr" id="fr'+i+'" style="grid-row:'+(i<5?1:2)+';grid-column:'+(i%5+1)+'"><div class="n">'+(i+1)+'</div><div class="mk"></div><div class="t"></div></div>';}
  h+='<div id="tot"><div class="l">Total</div><div class="v">0</div></div>';$('board').innerHTML=h;})();
function updateHud(){if(MODE==='gem'){$('gstars').textContent=gemStars();$('gball').textContent='Ball '+Math.min(10,rolls.length+1)+' / 10';return;}
  var fr=SG(rolls),ps=PS(rolls),tot=0;
  for(var i=0;i<10;i++){var el=$('fr'+i),m=fr[i].marks.slice(),n=i===9&&MODE!=='p100'?3:2;if(i<9&&m[0]===''&&MODE!=='p100')m=['','X'];
    var hs='';for(var k=0;k<n;k++){var v=m[k]||'';hs+='<span class="'+(k===n-1&&i<9?'box ':'')+(v==='X'?'x':v==='/'?'s':'')+'">'+v+'</span>';}
    el.querySelector('.mk').innerHTML=hs;el.querySelector('.t').textContent=fr[i].total===null?'':fr[i].total;if(fr[i].total!==null)tot=fr[i].total;
    el.classList.toggle('cur',i===ps.frame&&!ps.done);}
  document.querySelector('#tot .v').textContent=tot;if(NPIN===10)drawTri();else{var lf=0;for(var pi=0;pi<pins.length;pi++)if(!pins[pi].removed&&!pins[pi].hit)lf++;$('pleft').textContent=lf;}}
function drawTri(){var c=$('tri'),g=c.getContext('2d');g.clearRect(0,0,176,160);
  g.fillStyle='rgba(255,255,255,.22)';g.strokeStyle='rgba(255,255,255,.85)';g.lineWidth=3;g.beginPath();g.moveTo(6,8);g.lineTo(170,8);g.lineTo(88,154);g.closePath();g.fill();g.stroke();
  var pos=[[88,128],[66,92],[110,92],[44,56],[88,56],[132,56],[22,22],[66,22],[110,22],[154,22]];
  pins.forEach(function(p,i){var up=!p.removed&&!p.hit;var x=pos[i][0],y=pos[i][1];
    g.beginPath();g.arc(x,y+6,17,0,7);g.fillStyle=up?'#fff':'rgba(60,60,70,.55)';g.fill();g.strokeStyle=up?'#c8102e':'rgba(255,255,255,.4)';g.lineWidth=2.5;g.stroke();
    g.fillStyle=up?'#111':'rgba(255,255,255,.45)';g.font='bold 20px Arial';g.textAlign='center';g.textBaseline='middle';g.fillText(i+1,x,y+7);});}
// ---------------- input ----------------
var drag=null;
// v22 touch units: swipes are measured in dp (CSS px = Android dp). A phone held upright keeps its exact v21 feel (fractions of its own
// screen); tablets and landscape use a fixed 412 x 915 dp reference (a typical phone), so the same physical swipe gives the same throw everywhere.
function swPh(){return innerHeight>=innerWidth&&Math.min(innerWidth,innerHeight)<600;}
function SWW(){return swPh()?innerWidth:412;}function SWH(){return swPh()?innerHeight:915;}
// v22 automatic layout (no setting): tablet = smallest side >= 600 dp, 'land' = wider than tall; TV (AndroidTV bridge / remote) wins.
// Rotating the device resizes the WebView in place (configChanges in the manifest), so nothing reloads; a swipe in progress is cancelled.
function layoutMode(){var w=innerWidth,h=innerHeight,tv=!!window.IS_TV,B=document.body;if(!B)return;
  B.classList.toggle('tablet',!tv&&Math.min(w,h)>=600);B.classList.toggle('land',!tv&&w>h);}
addEventListener('resize',function(){if(drag)drag=null;layoutMode();});addEventListener('orientationchange',function(){if(drag)drag=null;});
layoutMode();setTimeout(layoutMode,0);
function pt(e){var t=e.changedTouches?e.changedTouches[0]:e;return {x:t.clientX,y:t.clientY,t:performance.now()};}
function down(e){if(state!=='aim')return;e.preventDefault();audio();var p=pt(e);drag={pts:[p],bx:ball.x,sx:p.x,lowY:p.y,sy:p.y,t0:p.t};
  if(MODE==='golf'&&golf.tgt&&R3&&R3.golfScr){var sp=R3.golfScr(golf.tgt.x,golf.tgt.z);if(sp&&Math.hypot(p.x-sp[0],p.y-sp[1])<Math.max(44,Math.min(innerWidth,innerHeight)*0.09))drag.mk=true;}}
function move(e){if(!drag)return;e.preventDefault();var p=pt(e);if(drag.mk){golfSetTgtScreen(p.x,p.y);return;}drag.pts.push(p);if(drag.pts.length>90)drag.pts.shift();if(Math.hypot(p.x-drag.sx,p.y-drag.sy)>(drag.mv||0))drag.mv=Math.hypot(p.x-drag.sx,p.y-drag.sy);if(MODE==='golf'&&drag.mv>=14)gpowLive(drag.pts);
  if(MODE!=='golf'&&p.y>drag.lowY-30){ball.x=Math.max(-LHW+BALL_R,Math.min(LHW-BALL_R,drag.bx+(p.x-drag.sx)/SWW()*1.4*(LHW/LANE_HW)));}
  if(p.y>drag.lowY)drag.lowY=p.y;}
// swipe analysis: aim from the early part of the swipe, speed from the last ~130ms, hook from how much the swipe bends
function swipeParams(pts){
  if(pts.length<3)return null;var s0=0;for(var i=0;i<pts.length;i++)if(pts[i].y>=pts[s0].y)s0=i;
  var seg=pts.slice(s0);if(seg.length<3)return null;var a=seg[0],e=seg[seg.length-1];
  var DY=(e.y-a.y)/SWH();if(DY>-0.04)return null;
  var old=seg[0];for(var k=seg.length-1;k>=0;k--){old=seg[k];if(e.t-seg[k].t>130)break;}
  var dt=Math.max(16,e.t-old.t),dy=(e.y-old.y)/SWH();
  var spd=Math.min(10.5,Math.max(5.5,-dy/dt*1000*4.2));
  var tm=(a.t+e.t)/2,m=seg[0];for(var j=0;j<seg.length;j++){if(seg[j].t<=tm)m=seg[j];}
  if(m===a)m=seg[Math.floor(seg.length/2)];
  function ang(p,q){return Math.atan2((q.x-p.x)/SWW(),-(q.y-p.y)/SWH());}
  var a1=ang(a,m),a2=ang(m,e);if(!isFinite(a1))a1=ang(a,e);
  var hook=(a2-a1)/0.55;hook=Math.max(-1,Math.min(1,hook));if(Math.abs(hook)<0.15)hook=0;
  var lat=Math.max(-0.5,Math.min(0.5,Math.tan(a1)*0.55));
  return {vx:lat*spd*0.18,vz:-spd,hook:hook};
}
function up(e){if(!drag)return;e.preventDefault();var p=pt(e);drag.pts.push(p);if(MODE==='golf'){var d0=drag;drag=null;gpowShow(null);golfTouchUp(d0,p);return;}var pts=drag.pts;drag=null;bowlShot(pts);}
// v28 spin: with spin on (szSpin, default on; two-finger tap toggles) a one-finger drag that bends is followed by the ball.
// A straight drag (bend under 6% of its length) or spin off = exactly the v27 throw (swipeParams + the old hidden hook).
var SPIN_ON=true;try{SPIN_ON=localStorage.getItem('szSpin')!=='0';}catch(e){}
var SPIN_G=1.3,SPIN_LOOK=1.6,SPIN_AMAX=3.2,SPIN_VMAX=1.8,SPIN_STRAIGHT=0.06,GSPIN_G=0.8;
function spinPath(pts){if(!SPIN_ON||!pts||pts.length<4)return null;var s0=0;for(var i=0;i<pts.length;i++)if(pts[i].y>=pts[s0].y)s0=i;var seg=pts.slice(s0);if(seg.length<4)return null;
  var a=seg[0],W=SWW(),H=SWH(),X=[],Y=[],my=0;for(var j=0;j<seg.length;j++){var y=-(seg[j].y-a.y)/H;if(y<my)continue;my=y;X.push((seg[j].x-a.x)/W);Y.push(y);}
  var F=my,n=X.length;if(F<0.04||n<4)return null;var Xe=X[n-1],cl=Math.hypot(Xe,F),md=0;for(var k=0;k<n;k++){var dv=(X[k]*F-Y[k]*Xe)/cl;if(Math.abs(dv)>Math.abs(md))md=dv;}
  if(Math.abs(md)/cl<SPIN_STRAIGHT)return null;
  var xs=[],q=0;for(var m=0;m<=16;m++){var f=m/16*F;while(q<n-2&&Y[q+1]<f)q++;var y0=Y[q],y1=Y[q+1],t=y1>y0?Math.max(0,Math.min(1,(f-y0)/(y1-y0))):0;xs.push(X[q]+(X[q+1]-X[q])*t);}
  var late=(xs[16]-xs[8])-(xs[8]-xs[0]);return {xs:xs,F:F,dir:late>=0?1:-1,k:Math.min(1,Math.abs(md)/cl/0.25),hit:false};}
function spinAt(xs,f){f=Math.max(0,Math.min(1,f))*16;var i=Math.min(15,Math.floor(f));return xs[i]+(xs[i+1]-xs[i])*(f-i);}
function spinSteer(b,dt){var P=b.path;if(b.z<=P.z1){P.done=true;return;}var Lh=P.z0-P.z1,zA=b.z-SPIN_LOOK,f=(P.z0-zA)/Lh,xA=P.x0+(f>1?P.lat[16]+P.es*(f-1)*Lh:spinAt(P.lat,f)),vxT=(xA-b.x)*Math.abs(b.vz)/SPIN_LOOK,ax=Math.max(-SPIN_AMAX,Math.min(SPIN_AMAX,(vxT-b.vx)*5));
  if(P.lat)ax=P.dir>0?Math.max(0,ax):Math.min(0,ax);   // v29 bowling: the ball only ever turns the path's one way
  b.vx=Math.max(-SPIN_VMAX,Math.min(SPIN_VMAX,b.vx+ax*dt));}
// v29 Bowling-only drawn-path rules (Mini Golf keeps v28's spinPath/golfPathOn untouched; spin off / straight drags = v27 throw):
//  1) draw length: the drawn line is followed from the foul line (SPIN_FOULZ, where the ball starts and the foul-line mesh sits)
//     to exactly halfway to the head pin, SPIN_MIDZ=(SPIN_FOULZ+HEADZ)/2. On screen the finger may rise at most SPIN_DRAW_MAX
//     of the swipe area's height (366 px on a 412x915 phone) = that halfway point; anything drawn past it is ignored for the
//     path (speed still comes from the whole swipe, so releasing throws as before). A shorter line covers proportionally less lane.
//     When the ball reaches the end of the drawn part, following stops for good and it rolls on with the heading it has.
//  2) one direction: curve side = sign of the line's net turn (end heading minus start heading = sum of all its signed curvature;
//     a tie falls back to the side of its biggest bulge). Every step turning the other way is flattened (heading held), so the
//     followed line is one same-side curve, possibly with straight stretches; carry-on and pin push use that side.
//     The corrected line is then tilted back (linear term only, curvature unchanged) so it still ends where the finger's line ended.
//  3) curve cap: lane scale = v28's angles (SPIN_G2 = SPIN_G x halfway distance / v28 path length, metres per swipe width over a
//     full-limit line). "Curve" = how far the bend moves the ball at the head pin compared with rolling along the drawn line's
//     straight chord (bend over the drawn half + carry-on with the bent end heading). It stays exactly as drawn up to
//     SPIN_CURVE_MAX metres, then is held flat at the cap (the bend is scaled down to land exactly there). Pin push k capped at SPIN_KMAX.
var SPIN_FOULZ=0,SPIN_MIDZ=(SPIN_FOULZ+HEADZ)/2,SPIN_DRAW_MAX=0.40,SPIN_CURVE_MAX=0.12,SPIN_KMAX=0.45,SPIN_LFULL=SPIN_FOULZ-(HEADZ+0.3),SPIN_G2=SPIN_G*(SPIN_FOULZ-SPIN_MIDZ)/SPIN_LFULL;
function spinTrim(pts){var s0=0,i;for(i=0;i<pts.length;i++)if(pts[i].y>=pts[s0].y)s0=i;var a=pts[s0],lim=SPIN_DRAW_MAX*SWH(),out=pts.slice(0,s0+1);
  for(i=s0+1;i<pts.length;i++){var r=a.y-pts[i].y;if(r<=lim){out.push(pts[i]);continue;}var q=pts[i-1],rq=a.y-q.y,t=r>rq?(lim-rq)/(r-rq):0;
    if(t>0)out.push({x:q.x+(pts[i].x-q.x)*t,y:a.y-lim,t:q.t!=null&&pts[i].t!=null?q.t+(pts[i].t-q.t)*t:pts[i].t});break;}return out;}
function spinOneWay(sq){var xs=sq.xs,n=xs.length-1,sl=[],m,tot,dir;for(m=0;m<n;m++)sl.push(xs[m+1]-xs[m]);tot=sl[n-1]-sl[0];
  if(Math.abs(tot)>1e-9)dir=tot>0?1:-1;else{var c=(xs[n]-xs[0])/n,md=0;for(m=0;m<=n;m++){var dv=xs[m]-(xs[0]+c*m);if(Math.abs(dv)>Math.abs(md))md=dv;}dir=md>0?1:-1;}
  for(m=1;m<n;m++)sl[m]=dir>0?Math.max(sl[m],sl[m-1]):Math.min(sl[m],sl[m-1]);   // never turn back the other way
  var X=[0];for(m=0;m<n;m++)X.push(X[m]+sl[m]);var fix=(xs[n]-xs[0]-X[n])/n;for(m=0;m<=n;m++)X[m]+=fix*m;   // re-anchor: same end point as drawn (a linear term adds no curvature)
  sq.xs=X;sq.dir=dir;sq.k=Math.min(SPIN_KMAX,sq.k);return sq;}
function spinPathB(pts,x0,z0){if(!spinPath(pts))return null;var sq=spinPath(spinTrim(pts));if(!sq)return 'flat';spinOneWay(sq);
  var X=sq.xs,u=Math.min(1,sq.F/SPIN_DRAW_MAX),Lh=u*(z0-SPIN_MIDZ),Rm=(z0-Lh)-(HEADZ+0.3),G2=SPIN_G2,ch=X[16]/16,d=[],m;
  for(m=0;m<=16;m++)d.push(X[m]-ch*m);var cRaw=G2*16*(d[16]-d[15])*Rm/Lh,cOut=Math.sign(cRaw)*Math.min(Math.abs(cRaw),SPIN_CURVE_MAX),sc=Math.abs(cRaw)>1e-12?cOut/cRaw:1;
  sq.lat=[];for(m=0;m<=16;m++)sq.lat.push(G2*(ch*m+d[m]*sc));sq.es=(sq.lat[16]-sq.lat[15])*16/Lh;sq.cRaw=cRaw;sq.cPins=cOut;sq.xPins=sq.lat[16]+sq.es*Rm;
  sq.x0=x0;sq.z0=z0;sq.z1=z0-Lh;return sq;}
function spinGuide(sq){var out=[],L=sq.z0-sq.z1;for(var z=sq.z0;z>=sq.z1-1e-6;z-=0.55)out.push({x:sq.x0+spinAt(sq.lat,(sq.z0-z)/L),z:z});return out;}
function bowlShot(pts){var sp=swipeParams(pts);if(!sp)return;var sq=(MODE==='orig'&&!(typeof MP!=='undefined'&&MP.on))?spinPathB(pts,ball.x,ball.z):null;
  if(!sq){throwBall(ball.x,sp.vx,sp.vz,sp.hook);return;}
  if(sq==='flat'){throwBall(ball.x,sp.vx,sp.vz,0);return;}
  throwBall(ball.x,Math.max(-SPIN_VMAX,Math.min(SPIN_VMAX,(sq.lat[1]-sq.lat[0])*16/(sq.z0-sq.z1)*Math.abs(sp.vz))),sp.vz,0);ball.path=sq;}   // starts along the path's own first heading   // 'flat' = only the ignored part (past the draw limit) bent: plain straight roll
function spinSet(on){SPIN_ON=!!on;try{localStorage.setItem('szSpin',SPIN_ON?'1':'0');}catch(e){}flash(SPIN_ON?'🌀 Spin on':'Spin off');}
// predicted path for the aim guide (same rules as the physics)
function predictPath(x,vx,vz,hook){var out=[],z=0,d=1/60;for(var i=0;i<400&&z>HEADZ+0.3;i++){
  if(hook&&z<HOOK_START){vx+=hook*HOOK_ACC*(vz*vz/64)*d;vx=Math.max(-MAX_VX,Math.min(MAX_VX,vx));}x+=vx*d;z+=vz*d;
  if(Math.abs(x)>LHW){out.push({x:x,z:z,g:1});break;}if(!out.length||out[out.length-1].z-z>0.55)out.push({x:x,z:z});}return out;}
function throwBall(x,vx,vz,hook){try{document.body.classList.add('thrown')}catch(e){}introT=0;ball.path=null;ball.x=x;ball.vx=vx;ball.vz=vz;ball.hook=hook||0;ball.rolling=true;state='roll';rollTime=0;snd.newRoll();}
var C=$('c');
// v28: a two-finger tap on the play area (Bowling / Mini Golf) toggles spin; any two-finger touch cancels the drag (ball put back), so it never throws or putts
var TF=null;C.addEventListener('touchstart',function(e){if(e.touches.length<2)return;e.stopImmediatePropagation();if(drag&&MODE!=='golf'&&state==='aim')ball.x=drag.bx;drag=null;if(MODE==='golf')gpowShow(null);var a=e.touches[0],c=e.touches[1];
  if(!TF)TF={t:performance.now(),p:[[a.clientX,a.clientY],[c.clientX,c.clientY]],mv:false,n:2};else TF.n=Math.max(TF.n,e.touches.length);},{passive:true});
C.addEventListener('touchmove',function(e){if(!TF)return;for(var i=0;i<e.touches.length&&i<2;i++){var t=e.touches[i];if(Math.hypot(t.clientX-TF.p[i][0],t.clientY-TF.p[i][1])>24)TF.mv=true;}},{passive:true});
C.addEventListener('touchend',function(e){if(!TF||e.touches.length)return;var T0=TF;TF=null;drag=null;if(T0.mv||T0.n>2||performance.now()-T0.t>500)return;
  if((MODE==='orig'&&!(typeof MP!=='undefined'&&MP.on))||MODE==='golf'){if(state==='aim'||state==='roll')spinSet(!SPIN_ON);}},{passive:true});
C.addEventListener('touchcancel',function(){TF=null;},{passive:true});
C.addEventListener('touchstart',down,{passive:false});C.addEventListener('touchmove',move,{passive:false});C.addEventListener('touchend',up,{passive:false});C.addEventListener('touchcancel',function(){drag=null;},{passive:true});
C.addEventListener('mousedown',down);addEventListener('mousemove',move);addEventListener('mouseup',up);
// ---------------- audio ----------------
// Pin crash = real CC0 recording (Yarmonics, freesound #441856) layered with synthesized wooden clacks, thump, rumble and pit thuds.
var AC=null,SAMPLES=[];
function audio(){if(!AC){try{AC=new (window.AudioContext||window.webkitAudioContext)();OUT();loadSamples();loadVoice();}catch(e){}}if(AC&&AC.state==='suspended')AC.resume();}
function loadSamples(){(window.PIN_SOUNDS||[]).forEach(function(b64,i){try{var bin=atob(b64),buf=new Uint8Array(bin.length);for(var k=0;k<bin.length;k++)buf[k]=bin.charCodeAt(k);
  AC.decodeAudioData(buf.buffer,function(d){SAMPLES[i]=d},function(){});}catch(e){}});}
var NOISE=null;function noiseBuf(){if(!NOISE){var n=AC.sampleRate*2;NOISE=AC.createBuffer(1,n,AC.sampleRate);var a=NOISE.getChannelData(0),last=0;for(var i=0;i<n;i++){a[i]=Math.random()*2-1;}}return NOISE;}
function tone(f,t0,d,type,vol,f2){var o=AC.createOscillator(),g=AC.createGain();o.type=type||'sine';o.frequency.setValueAtTime(f,AC.currentTime+t0);
  if(f2)o.frequency.exponentialRampToValueAtTime(f2,AC.currentTime+t0+d);g.gain.setValueAtTime(0.0001,AC.currentTime+t0);g.gain.exponentialRampToValueAtTime(vol||0.2,AC.currentTime+t0+0.004);
  g.gain.exponentialRampToValueAtTime(0.0001,AC.currentTime+t0+d);o.connect(g);g.connect(OUT());o.start(AC.currentTime+t0);o.stop(AC.currentTime+t0+d+0.05);}
function burst(t0,d,vol,type,freq,Q){var s=AC.createBufferSource();s.buffer=noiseBuf();var f=AC.createBiquadFilter();f.type=type;f.frequency.value=freq;f.Q.value=Q||1;
  var g=AC.createGain(),t=AC.currentTime+t0;g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(vol,t+0.002);g.gain.exponentialRampToValueAtTime(0.0001,t+d);
  s.connect(f);f.connect(g);g.connect(OUT());s.start(t,Math.random()*1.5);s.stop(t+d+0.02);}
var snd={crash:null,count:0,spd:0,rum:null,lastThud:0,
  newRoll:function(){this.crash=null;this.count=0;},
  // ball meets the first pin: low thump + hollow clack + the recorded crash, louder for faster balls
  impact:function(speed,j){if(muted||!AC||this.crash)return;var sf=Math.max(0.2,Math.min(1,(speed-4)/6.5));this.spd=sf;
    tone(95,0,0.22,'sine',0.55*sf+0.15,42);burst(0,0.05,0.5*sf+0.15,'bandpass',1500,3);burst(0.004,0.07,0.35*sf+0.1,'bandpass',2400,6);
    var buf=SAMPLES[Math.random()<0.6?0:1]||SAMPLES[0];
    if(buf){var src=AC.createBufferSource();src.buffer=buf;src.playbackRate.value=0.94+Math.random()*0.12;var g=AC.createGain();g.gain.value=0.22+0.3*sf;
      src.connect(g);g.connect(OUT());src.start();this.crash={g:g};}
    else this.crash={g:null};},
  // every pin that falls: louder crash + a staggered resonant clatter
  knock:function(sp){if(muted||!AC)return;this.count++;var c=this.count,sf=this.spd||0.6;
    if(this.crash&&this.crash.g)this.crash.g.gain.setTargetAtTime(Math.min(1.0,(0.18+c*0.09)*(0.6+0.5*sf)),AC.currentTime,0.05);
    var n=1+(c>3?1:0)+(c>6?1:0),v=Math.min(0.5,0.12+sp*0.05);
    for(var i=0;i<n;i++)burst(0.01+Math.random()*0.09+i*0.05,0.04+Math.random()*0.05,v*(1-i*0.25),'bandpass',1000+Math.random()*2000,6+Math.random()*6);
    if(!(this.crash&&this.crash.g))for(var k=0;k<3;k++)burst(0.08+Math.random()*0.5,0.05+Math.random()*0.08,v*0.5,'bandpass',900+Math.random()*1800,5); // synthesized rattle fallback
  },
  clack:function(im){if(muted||!AC)return;burst(Math.random()*0.02,0.03+Math.random()*0.04,Math.min(0.4,0.06+im*0.06),'bandpass',1200+Math.random()*1800,8);},
  thud:function(v){if(muted||!AC)return;var now=AC.currentTime;if(now-this.lastThud<0.07)return;this.lastThud=now;
    tone(70,0,0.3,'sine',0.25*v+0.05,38);burst(0,0.18,0.15*v+0.04,'lowpass',260,1);},
  // v7: ball-rolling rumble (incl. gutter variant) removed; physics still calls snd.roll(), so it stays as a silent no-op
  roll:function(){}
};
function sfx(k){if(muted||!AC)return;try{
  if(k==='cheer')[523,659,784,1047].forEach(function(f,i){tone(f,i*0.11,0.3,'square',0.08)});
  if(k==='gem')[1319,1568,2093,2637,3136].forEach(function(f,i){tone(f,i*0.07,0.35,'sine',0.07)});
  if(k==='sad')[392,370,349,294].forEach(function(f,i){tone(f,i*0.28,i===3?0.7:0.3,'sawtooth',0.07)});
}catch(e){}}
// mix bus: effects -> FX (ducked while a voice plays), voice -> VOX, both -> soft compressor/limiter so nothing clips
var FX=null,VOX=null,MASTER=null,VBUF={},lastVoice='',voiceUntil=0;
function OUT(){if(!FX){MASTER=AC.createDynamicsCompressor();MASTER.threshold.value=-10;MASTER.knee.value=8;MASTER.ratio.value=6;MASTER.attack.value=0.003;MASTER.release.value=0.2;
  var post=AC.createGain();post.gain.value=0.9;MASTER.connect(post);post.connect(AC.destination);FX=AC.createGain();FX.connect(MASTER);VOX=AC.createGain();VOX.gain.value=1.0;VOX.connect(MASTER);}return FX;}
// v13: decode the user's clips one at a time in the background (previously every clip was base64-decoded and handed to the decoder at once,
// on the first tap). Each decoded clip is cached in VBUF; say() only picks clips that are ready.
function loadVoice(){var V=window.VOICE_CLIPS||{},keys=Object.keys(V),n=0;
  function next(){if(n>=keys.length)return;var k=keys[n++];try{var bin=atob(V[k]),buf=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i);
    AC.decodeAudioData(buf.buffer,function(d){VBUF[k]=d;setTimeout(next,15);},function(){setTimeout(next,15);});}catch(e){setTimeout(next,15);}}
  next();next();next();} // three small decode chains: quick to be ready, no burst of 50 at once
// To add a clip: put it in voice.js VOICE_CLIPS under a new name and list that name here. Missing names are skipped automatically.
// 'ninepins' is reserved for a future "9 pins!" line; it joins the rotation with the one-pin-left clips as soon as it exists.
var VOICE_POOLS={
  strike:['strike1','strike2','strike3','strike4','strike5','strike6','strike7','strike8','strike9','strike10','strike11','strike12','strike13','strike14'],
  spare:['spare1','spare2','spare3','spare4','spare5','spare6','spare7','spare8','spare9','spare10','spare11','spare12','spare13','spare14'],
  gutter:['gutter1','gutter2','gutter3','gutter4','gutter5','gutter6','gutter7','gutter8','gutter9','gutter10','gutter11','gutter12','gutter13','gutter14','gutter15','gutter16','gutter18','gutter19','gutter20','gutter21','gutter22','gutter23','gutter24','gutter25','gutter26','gutter27'],   // ball went in the gutter, 0 pins
  zero:['gutter5','gutter6'],                                             // 0 pins without a gutter ball ("supposed to hit the pins")
  onepin:['onepin','missed1','missed2','missed3','missed4','missed5','missed6','leftone','ninepins'],
  missone:['missone1','missone2','missone3','missone4'],              // v16: 1 pin left before a later ball and it is still standing (incl. a gutter on that ball)
  icy34:['icyfew1','icyfew2','icyfew3','icyfew4','icyfew5'], // v19 'icy-3-4': exactly 3 or 4 pins down, Icy background only
  aftermiss:['aftermiss1','aftermiss2','aftermiss3','aftermiss4','aftermiss5'], // v19 'after-strike-miss': the throw after a strike is not a strike
  threepin:['threeleft1','threeleft2','threeleft3','threeleft4'], // v20 'three-pins-left': first ball of a frame leaves exactly 3 pins standing
  twopin:['twoleft1','twoleft2','twoleft3','twoleft4'],             // v19: first ball of a frame leaves exactly 2 pins standing (Original, Obstacles, Gem Hunt)
  onehit:['onehit1','onehit2','onehit3','onehit4','onehit5','onehit6','onehit7']}; // v16: exactly 1 pin down on the first ball of a frame (not a gutter)
// events that share clips also share their no-repeat memory
var VOICE_GROUP={zero:'gutter'};
var lastVoiceBy={};
// v19 Voice toggle: when off, say() plays nothing (SFX, chimes and the gem sound are not affected); switching it off mid-clip stops the clip
// v26 'Your Voice' (Scores & Style): one master On/Off for Bowling (non-Icy) lines + Pin Slicer ball lines (incl. psball30); Icy Bowling exempt; Pin Dodge has no lines.
// Default On = exactly the v25 behaviour. Off: no clip starts, nothing playing keeps going, so the effects are never ducked; game sounds and music are not touched.
// The per-mode switches (🎤 in bowling, 💬 in Pin Slicer) keep their own saved state and simply have no effect while this is Off.
// Exempt: Bowling on the Icy background keeps every one of its lines exactly as in v25 (incl. the Icy-only 3-4 pins lines), whatever this switch says;
// there only the 🔊 mute and that mode's own 🎤 switch apply, as before.
function vExempt(){return MODE==='orig'&&!(typeof MP!=='undefined'&&MP&&MP.on)&&isFz(liveTheme);}
// (VOICE_ALL itself is read at the top of the file, before any button is drawn)
function setVoiceAll(on){VOICE_ALL=!!on;try{localStorage.setItem('szVoiceAll',VOICE_ALL?'1':'0');}catch(e){}
  if(!VOICE_ALL&&!vExempt()){voiceSrcs.forEach(function(x){try{x.stop()}catch(e){}});voiceSrcs=[];voiceUntil=0;psVoiceStop();if(AC&&FX){FX.gain.cancelScheduledValues(AC.currentTime);FX.gain.setTargetAtTime(1.0,AC.currentTime,0.05);}}
  vallUi();voiceUi();psVoiceUi();}
function vallUi(){var b=$('vallbtn'),e=$('valls');if(e)e.textContent=VOICE_ALL?'On':'Off';if(b){b.classList.toggle('off',!VOICE_ALL);b.setAttribute('aria-pressed',VOICE_ALL?'true':'false');}}
var VOICE_LOCK_MSG='🎤 Your Voice is Off (Scores & Style)';
var VOICE_KEY='strikeZoneVoice',voiceOn=true,voiceSrcs=[];try{voiceOn=localStorage.getItem(VOICE_KEY)!=='0';}catch(e){}
function setVoice(on){voiceOn=!!on;try{localStorage.setItem(VOICE_KEY,voiceOn?'1':'0')}catch(e){}
  if(!voiceOn){voiceSrcs.forEach(function(x){try{x.stop()}catch(e){}});voiceSrcs=[];voiceUntil=0;if(AC&&FX){FX.gain.cancelScheduledValues(AC.currentTime);FX.gain.setTargetAtTime(1.0,AC.currentTime,0.05);}}
  voiceUi();}
function voiceUi(){var b=document.getElementById('voicebtn');if(b)b.textContent='🎤 Voice: '+(voiceOn?'On':'Off');b=document.getElementById('voice2');var lk=!VOICE_ALL&&!vExempt();if(b){b.classList.toggle('off',!voiceOn||lk);b.classList.toggle('vlock',lk);b.title=lk?'Your Voice is off (Scores & Style)':'Voice '+(voiceOn?'on':'off');}
  var hb=document.getElementById('voicebtn');if(hb)hb.classList.toggle('off',!voiceOn);}
var lastClip=null;
// hold on the 🎤 button: replay the last clip that played (stops a clip that is still playing first, so they never overlap)
function replayVoice(){if(!VOICE_ALL&&!vExempt()){voiceToast(VOICE_LOCK_MSG);return false;}if(!voiceOn){voiceToast('🎤 Voice is off');return false;}if(!voiceHere())return false;if(!lastClip||!AC||!VBUF[lastClip]||muted)return false;
  voiceSrcs.forEach(function(x){try{x.stop()}catch(e){}});voiceSrcs=[];var t=AC.currentTime+0.05,d=VBUF[lastClip].duration;voiceUntil=t+d;
  var src=AC.createBufferSource();src.buffer=VBUF[lastClip];src.connect(VOX);src.start(t);voiceSrcs.push(src);src.onended=function(){var i=voiceSrcs.indexOf(src);if(i>=0)voiceSrcs.splice(i,1);};
  FX.gain.cancelScheduledValues(AC.currentTime);FX.gain.setTargetAtTime(0.45,t-0.05,0.06);FX.gain.setTargetAtTime(1.0,t+d,0.25);voiceToast('🔁 Replay');replays++;return true;}
var replays=0;
voiceUi();
window.__voice=function(){return {on:voiceOn,playing:voiceSrcs.length,last:lastClip,replays:replays,until:voiceUntil}};
var AM_STRIKES=['strike6','strike7','strike10'],lastStrikeClip=null; // v20: strike clip that actually played on the last strike (null = none / plain)
function amOk(){return AM_STRIKES.indexOf(lastStrikeClip)>=0;}
// v24: spoken lines (the voice recordings) play only on the Icy bowling background / the Icy Kingdom golf course;
// every other background and course has no spoken lines at all (sound effects only). The v22 TTS lines are gone.
// v24: spoken lines only on the Icy bowling background in Original / 100 Pins and on the Ice Kingdom golf course; Gem Hunt and Obstacles are always silent (sound effects only)
// v26: the voice recordings play in Bowling (MODE 'orig') on EVERY background, with the same say() rules as before v24 (no TTS lines).
// Icy-only lines (icy34) stay Icy-only at their call sites. 100 Pins, Gem Hunt, Obstacles, Mini Golf (incl. Ice Kingdom) and Party: no spoken lines.
function voiceHere(){if(MP.on)return false;return MODE==='orig';}
function say(kind,delay){if(kind==='strike')lastStrikeClip=null;if(muted||!AC||!voiceOn||(!VOICE_ALL&&!vExempt()))return 0;if(!voiceHere())return 0;var pool=(VOICE_POOLS[kind]||[]).filter(function(k){return VBUF[k]});if(!pool.length)return 0;
  var opts=pool.length>1?pool.filter(function(k){return k!==lastVoiceBy[VOICE_GROUP[kind]||kind]}):pool,k=opts[Math.floor(Math.random()*opts.length)];
  var t=AC.currentTime+(delay||0.25),d=VBUF[k].duration;if(t<voiceUntil)return 0;voiceUntil=t+d;lastVoiceBy[VOICE_GROUP[kind]||kind]=k;
  var src=AC.createBufferSource();src.buffer=VBUF[k];src.connect(VOX);src.start(t);voiceSrcs.push(src);src.onended=function(){var i=voiceSrcs.indexOf(src);if(i>=0)voiceSrcs.splice(i,1);};lastClip=k;if(kind==='strike')lastStrikeClip=k;
  FX.gain.cancelScheduledValues(AC.currentTime);FX.gain.setTargetAtTime(0.45,t-0.05,0.06);FX.gain.setTargetAtTime(1.0,t+d,0.25);return d;}
// ---------------- themes / background picker ----------------
var THEMES={
  classic:{id:'classic',label:'Classic',thumb:'img/th_classic.jpg'},
  icy:{id:'icy',label:'Icy',thumb:'img/th_icy.jpg',backdrop:'img/bg_icy.jpg',ice:true,iceOpacity:0.92,laneArt:'img/lane_icy.jpg',laneArtUnder:false,iceOverArt:true,laneArtBlur:0,laneArtNear:0,laneArtFar:HEADZ+0.6,laneArtAcross:1,aspect:614/922,height:5.0,bottom:1.3,laneTint:0xe2f2ff,bg:0x0b1a3a}
};
// v17 themed backgrounds (listed after the v16 Icy + Classic, which are unchanged). Each: 16:9 backdrop picture behind the pins
// (decoded only when chosen), a lane tint over the wood with readable arrows, and matching light / fog / gutter / accent colours.
// [id, label, laneTint, arrow, gutter, cap, bg+fog, light(sky/sun/lane), ground, accent(deck/side)]
[['rainforest','Rainforest',0xd8f0c8,0x1d3a12,0x2f6a3a,0x3a8a4a,0x1e5a3a,0xf0fff0,0x3a5a2a,0xd8ffd0],
 ['dino','Dinosaur',0xeedcc0,0x3a2410,0x5a7a3a,0x7a5a3a,0x5aa0c8,0xfff8e8,0x5a4a2a,0xffe8c0],
 ['racing','Racing',0xd8dce6,0x1a1a22,0x2a2d36,0xd83a3a,0x6ab0e8,0xffffff,0x4a4a55,0xfff0e0],
 ['football','Football',0xd0eac8,0xffffff,0x2a6a32,0xffd400,0x3a2a6a,0xfff4e8,0x2a4a2a,0xffe8c8],
 ['nightsky','Night Sky',0xb8c0f0,0xfff2a0,0x1a1f4a,0x4a4ab0,0x0c0c34,0xc8d0ff,0x1a1a4a,0xa8b0ff],
 ['candy','Candy Factory',0xffd8ec,0x8a1a5a,0xff8ac2,0x7fe0c8,0xffc8e4,0xfff0f8,0x8a5a7a,0xffd0ea],
 ['pcove','Pirate Cove',0xf4e2b8,0x3a2410,0x2a7a8a,0x8a5a2b,0x3a9ad0,0xfff8e8,0x6a5a3a,0xffecc8],
 ['pship','Pirate Ship',0xe6cfa8,0x2a1608,0x1a4a8a,0x6a4020,0x2a6ac0,0xfff4e4,0x3a3a5a,0xffe4c0],
 ['snowmtn','Snow Mountain',0xeaf4ff,0x1a3a6a,0x6aaee0,0x3a7ac8,0x5a9ad8,0xf0f8ff,0x4a6a9a,0xd8ecff],
 ['temple','Jungle Temple',0xdcd8b0,0x2a2a10,0x5a6a3a,0x8a8a6a,0x2a5a2a,0xfff8d8,0x3a4a2a,0xe8ffc8],
 ['lava','Lava Land',0xf0c8a8,0x2a0a2a,0x6a3a8a,0xff8a1a,0x5a2a6a,0xffe0c8,0x5a2a4a,0xffc890],
 ['farm','Farm',0xf2e0b8,0x3a2410,0x5a8a3a,0xd8322a,0x7ac0f0,0xfffaf0,0x5a5a2a,0xfff0d0],
 ['castle','Fairy-Tale Castle',0xe0c8f0,0xfff2a0,0x3a2a8a,0xe8b8e8,0x1a1450,0xe8d8ff,0x2a2a5a,0xffd8f0],
 ['robot','Robot Arena',0xc8d4f0,0x3cf0ff,0x2a2a5a,0xff4fd0,0x180c40,0xd8e0ff,0x2a2a5a,0xb0e8ff],
 ['crystal','Crystal Cavern',0xdcc8ff,0xffffff,0x4a3a9a,0x7af0ff,0x2a1a5a,0xe8d8ff,0x3a2a6a,0xf0b8ff],
 ['west','Wild West',0xf2d4a0,0x3a1a08,0x9a6a3a,0xc8603a,0x6ab0e8,0xfff4e0,0x6a4a2a,0xffe0b0],
 ['icecream','Ice Cream Shop',0xffe4ee,0x8a1a4a,0xff9ab8,0x9fe8c8,0xffd0e4,0xfff4f8,0x8a6a7a,0xffe0ee],
 ['station','Space Station',0xd8dcf0,0x1a2a6a,0x5a6aa8,0x3cf0ff,0x14206a,0xe8ecff,0x3a3a6a,0xc8f0ff],
 ['enchanted','Enchanted Forest',0xd8ecd0,0x1a3a1a,0x3a7a5a,0xd870c8,0x1f4a42,0xf0fff0,0x2a4a3a,0xfff0b0],
 ['space','Outer Space',0xc8c0f0,0xfff2a0,0x2a1a5a,0x9a6ae0,0x120a3a,0xd8d0ff,0x2a1a4a,0xf0b8ff],
 ['sea','Under the Sea',0xc8ecf4,0x0a3a5a,0x2a8ac0,0xff8ab8,0x1a7ad0,0xe0f8ff,0x2a5a7a,0xc0f0ff],
 ['unicorn','Unicorn Rainbow',0xffe0f4,0x8a2a7a,0xc8a8ff,0xff9ac8,0xe8c8f0,0xfff4fc,0x8a6a9a,0xffe0f4],
 ['halloween','Halloween Hollow',0xe8c8f0,0xff8a1a,0x3a1a5a,0xff8a1a,0x2a1450,0xffd8a8,0x2a1a3a,0xffb060],
 ['beach','Sunny Beach',0xfff0d0,0x2a7ab0,0x2a9ad0,0xffffff,0xf8a070,0xfff4e0,0xd8b070,0xffe0b0],
 ['xmas','Christmas Village',0xf8f2f0,0xc81a2a,0xd8262e,0xffffff,0x1a2a6a,0xfff4e8,0xe8eef8,0xffd8d8],
 ['hero','Superhero City',0xc8d0f0,0xffd400,0x1a2a6a,0xff3a3a,0x0c1440,0xd8e0ff,0x1a2040,0xffe070],
 ['safari','Safari',0xf8e0b0,0x6a3a10,0x8a6a3a,0x6a8a3a,0xf0b050,0xfff0d0,0xb09040,0xffe0a0],
 ['fairygarden','Fairy Garden',0xdcf4d4,0x8a2a7a,0x6ab070,0xff9ad8,0xc8e8d8,0xf8fff4,0x6a9a5a,0xf0d0ff]
].forEach(function(a){THEMES[a[0]]={id:a[0],label:a[1],thumb:'img/th_'+a[0]+'.jpg',backdrop:'img/bg_'+a[0]+'.jpg',wide:true,aspect:16/9,height:5.6,bottom:1.25,
  laneTint:a[2],arrow:a[3],gut:a[4],cap:a[5],bg:a[6],pal:{sky:a[7],gnd:a[8],lane:a[7],sun:a[7],deck:a[9],deck2:0xffffff,side:a[9]}};});
// v28: 'Icy Classic' = the v26 multi-piece Icy lane, listed right after 'Icy' (now the concept-art lane on every screen).
// It is Icy in every other way (voice lines, sounds, gameplay); isFz() is used wherever the game asks "is this Icy?".
(function(){var o={};Object.keys(THEMES).forEach(function(k){o[k]=THEMES[k];if(k==='icy')o.icyc=Object.assign({},THEMES.icy,{id:'icyc',label:'Icy Classic',thumb:'img/th_icy.jpg'});});THEMES=o;THEMES.icy.thumb='img/th_icy2.jpg';})();
function isFz(k){return k==='icy'||k==='icyc';}
var themeId='icy';try{themeId=localStorage.getItem('strikeZoneTheme')||null||'icy';}catch(e){}if(themeId!=='surprise'&&!THEMES[themeId])themeId='icy'; // a returning player's saved choice is kept; new players start on Icy
var themeBowl=themeId;   // v26: the Bowling background choice (see bgOf: other modes start from it)
// v18 themed lanes: per theme a lane look (tint for the wood + motif layer painted once into a cached canvas at theme switch),
// gutter / cap / rail / post / foul-line / arrow colours, and decor beside the lane (small row on the dividers, big row further out).
// [id, wood tint, gutter, cap, rail, post, foul, arrow, small decor, big decor]
[['rainforest','#a6d88c',0x2f6a3a,0x5a3a1f,0x9adf7a,0x6a4a2a,0x1d3a12,0x1d3a12,'fern,bush,flower,mushroom,rock,fern','tree,tree,palm,bush'],
 ['dino','#e2c08c',0x5a7a3a,0x7a5a3a,0xd8c090,0x6a5030,0x3a2410,0x3a2410,'egg,fern,rock,egg,fern','palm,volcano,dino,dino'],
 ['racing','#5c6068',0x2a2d36,0xd83a3a,0xffffff,0xd83a3a,'chk',0xffffff,'tires,cone,cone,flagChk,tires','grandstand,tires,flagChk'],
 ['football','#6cbc5a',0x2a6a32,0xffffff,0xffd400,0xffd400,0xffffff,0xffffff,'pylon,marker,pylon,footballB','goalpost,marker,goalpost'],
 ['nightsky','#3c4494',0x1a1f4a,0x4a4ab0,0xc8d0ff,0x2a2f6a,0xfff2a0,0xfff2a0,'lantern,starGlow,bushDark,lantern,starGlow','moon,pineDark,lantern,pineDark'],
 ['candy','#ffc0dc',0xff8ac2,0x7fe0c8,0xffffff,0xff5aa8,0xff3a8a,0x8a1a5a,'lollipop,gumdrop,candycane,gumdrop,lollipop','lollipop,candycane,cupcake'],
 ['pcove','#f2dca8',0x2a7a8a,0x8a5a2b,0xf0d8a0,0x6a4020,0x3a2410,0x3a2410,'shell,chest,rock,barrel,starfish','palm,palm,barrel,chest'],
 ['pship','#c89a68',0x1a4a8a,0x6a4020,0xd8b060,0x4a2a10,0x2a1608,0x2a1608,'barrel,cannon,ropeCoil,chest','mast,barrel,cannon,mast'],
 ['snowmtn','#e8f2ff',0x6aaee0,0x3a7ac8,0xffffff,0x3a7ac8,0x1a3a6a,0x1a3a6a,'pineSnow,snowman,rockSnow,pineSnow','pineSnow,pineSnow,snowman'],
 ['temple','#c8c098',0x5a6a3a,0x8a8a6a,0xc8b878,0x6a6a4a,0x2a2a10,0x2a2a10,'fern,rock,pillar,idol,fern','pillar,tree,idol,pillar'],
 ['lava','#b45c4a',0x3a1a2a,0x2a1a24,0xff8a1a,0x3a2030,0xff6a1a,0xffd040,'lavaRock,crystalDark,lavaRock,rock','volcano,lavaRock,volcano'],
 ['farm','#f0d8a0',0x5a8a3a,0xd8322a,0xffffff,0xd8322a,0x3a2410,0x3a2410,'haybale,pumpkin,sunflower,fence,pumpkin','barn,tree,haybale,sunflower'],
 ['castle','#dcc4f2',0x3a2a8a,0xe8b8e8,0xffd34a,0x6a5ab0,0xffd34a,0x5a2a8a,'roseBush,lantern,banner,roseBush','tower,banner,tower'],
 ['robot','#9aa8c8',0x2a2a5a,0xff4fd0,0x3cf0ff,0x2a2a5a,0x3cf0ff,0x3cf0ff,'gear,robot,antennaLight,crate','robot,gear,antennaLight'],
 ['crystal','#c4acf2',0x4a3a9a,0x7af0ff,0xf0b8ff,0x4a3a9a,0xffffff,0x2a1a6a,'crystal,crystal,glowShroom,rock','crystal,crystal,glowShroom'],
 ['west','#e8c088',0x9a6a3a,0xc8603a,0xd8a060,0x6a4a2a,0x3a1a08,0x3a1a08,'cactus,barrel,rock,wagonWheel,haybale','cactus,cactus,wagonWheel'],
 ['icecream','#ffdae8',0xff9ab8,0x9fe8c8,0xffffff,0xff9ab8,0x8a1a4a,0x8a1a4a,'icecream,gumdrop,cupcake,icecream','icecream,cupcake,lollipop'],
 ['station','#b8c0d8',0x5a6aa8,0x3cf0ff,0xc8f0ff,0x2a3a7a,0xffd400,0x1a2a6a,'crate,antennaLight,dish,crate','rocket,dish,antennaLight'],
 ['enchanted','#b2d6aa',0x3a7a5a,0xd870c8,0xfff0b0,0x4a3a2a,0x1a3a1a,0x1a3a1a,'glowShroom,flower,fern,fairyLight,glowShroom','treeMagic,glowShroom,fairyLight,treeMagic'],
 ['space','#4c4098',0x2a1a5a,0x9a6ae0,0xf0b8ff,0x2a1a5a,0xfff2a0,0xfff2a0,'asteroid,starGlow,rocket,asteroid','planet,rocket,planet'],
 ['sea','#a8d6e2',0x2a8ac0,0xff8ab8,0xc0f0ff,0x1a6a9a,0x0a3a5a,0x0a3a5a,'coral,seaweed,shell,starfish,bubble','coral,seaweed,coral'],
 ['unicorn','#ffd6f0',0xc8a8ff,0xff9ac8,0xffffff,0xc8a8ff,0x8a2a7a,0x8a2a7a,'flower,starGlow,cloud,lollipop','rainbow,cloud,starGlow'],
 ['halloween','#d8a8e8',0x3a1a5a,0xff8a1a,0xff8a1a,0x3a1a5a,0xff8a1a,0xff8a1a,'pumpkin,lantern,bushDark,pumpkin,starGlow','pineDark,moon,pumpkin,pineDark'],
 ['beach','#f2dca8',0x2a9ad0,0xffffff,0xffe080,0x2a9ad0,0x2a7ab0,0x2a7ab0,'shell,starfish,rock,shell,bubble','palm,palm,cloud,palm'],
 ['xmas','#f4ece8',0xd8262e,0xffffff,0xffffff,0xd8262e,0xd8262e,0xd8262e,'candycane,pineSnow,lantern,candycane','pineSnow,candycane,pineSnow'],
 ['hero','#a8b4e0',0x1a2a6a,0xff3a3a,0xffd400,0x1a2a6a,0xffd400,0xffd400,'antennaLight,crate,starGlow,crate','antennaLight,starGlow,antennaLight'],
 ['safari','#ecd09a',0x8a6a3a,0x6a8a3a,0xd8b060,0x6a4a2a,0x3a2410,0x3a2410,'bush,rock,fern,bush','tree,palm,tree,bush'],
 ['fairygarden','#c8e8b8',0x6ab070,0xff9ad8,0xfff0b0,0x4a7a3a,0x2a5a2a,0x2a5a2a,'flower,mushroom,glowShroom,fairyLight,flower','flower,glowShroom,treeMagic,sunflower']
].forEach(function(a){var t=THEMES[a[0]];if(!t)return;t.ln={tint:a[1],rail:a[4],post:a[5],foul:a[6],small:a[8].split(','),big:a[9].split(',')};t.gut=a[2];t.cap=a[3];t.arrow=a[7];});
if(THEMES.icy)THEMES.icy.ln={small:'iceCrystal,pineSnow,snowman,iceCrystal'.split(','),big:'pineSnow,iceCrystal,snowman,pineSnow'.split(',')};
if(THEMES.classic)THEMES.classic.ln={small:'ballStack,pinStatue,plant'.split(','),big:'pinStatue,plant,ballStack'.split(',')};
var THEME_KEYS=Object.keys(THEMES).filter(function(k){return k!=='icyc';}),liveTheme=themeId;function themeForGame(){if(themeId!=='surprise')return themeId;var k;do{k=THEME_KEYS[Math.floor(Math.random()*THEME_KEYS.length)]}while(k===liveTheme&&THEME_KEYS.length>1);return k;}
function applyTheme(id){liveTheme=id;if(R3)R3.setTheme(id);avatarSync();voiceUi();}
// v24: the score display shows her photo only on the Icy background; every other background shows the Strike Zone ball icon
function avatarSync(){var a=$('avatar');if(a)a.classList.toggle('sz',!isFz(liveTheme));}avatarSync();
// v24 title layout: the Strike Zone ball (title_sz.jpg: ball centre 351,546, radius 155 of 720x1280) sits above the lettering, the
// lettering sits just above the Modes button (buttons are not moved). Phone/tablet upright: the background itself is scaled/shifted so the
// ball bottom lands there (still covering the screen). Landscape / TV (no room for a covering scale): the cover background stays and a
// masked cut-out of the ball + burst (#tball) is drawn in the space above the buttons ('hero' mode). Pure layout, no Math.random.
(function(){var IW=720,IH=1280,BX=351,BY=546,BR=155,T=$('title'),G=$('gname'),Z=G&&G.querySelector('.gz'),HB=$('tball'),GL=$('tglow'),last='',info=null;
  function px(v){return v.toFixed(1)+'px';}
  function lay(force){if(!T||!Z||!T.classList.contains('on'))return;var mb=$('modesbtn');if(!mb)return;var m=mb.getBoundingClientRect();if(!m.height)return;
    var vw=innerWidth,vh=innerHeight,key=vw+'x'+vh+':'+Math.round(m.top)+':'+(document.fonts&&document.fonts.status);if(key===last&&!force)return;last=key;
    var top0=Math.max(8,vh*0.02),gap=Math.max(6,vh*0.012),f=Math.min(vw*0.9/7.45,vh*0.11,96),lh=f*1.12,B=m.top-gap*1.4-lh-gap;
    var sMin=Math.max(vw/IW,vh/IH,(vh-B)/(IH-BY-BR),B/(BR+BY)),sMax=(B-top0)/(2*BR),hero=!(sMin<=sMax),cx,cy,R;
    T.classList.toggle('hero',hero);
    if(!hero){var s=sMin,ox=Math.min(0,Math.max(vw-IW*s,vw/2-BX*s)),oy=B-(BY+BR)*s;
      T.style.setProperty('background-size',px(IW*s)+' '+px(IH*s),'important');T.style.setProperty('background-position',px(ox)+' '+px(oy),'important');
      cx=ox+BX*s;cy=oy+BY*s;R=BR*s;}
    else{T.style.removeProperty('background-size');T.style.removeProperty('background-position');
      var D=Math.max(40,B-top0),k=D/(2*BR);R=D/2;cx=vw/2;cy=B-R;var bw=D*4.4,bh=D*2.3,ex=bw/2,ey=bh*0.5;
      HB.style.left=px(cx-ex);HB.style.top=px(cy-ey);HB.style.width=px(bw);HB.style.height=px(bh);
      HB.style.backgroundSize=px(IW*k)+' '+px(IH*k);HB.style.backgroundPosition=px(ex-BX*k)+' '+px(ey-BY*k);
      var mk='radial-gradient(ellipse '+px(R*2.15)+' '+px(R*1.55)+' at '+px(ex)+' '+px(ey)+',#000 0,#000 '+(R*1.02).toFixed(1)+'px,rgba(0,0,0,.6) 46%,rgba(0,0,0,0) 100%)';
      HB.style.webkitMaskImage=mk;HB.style.maskImage=mk;}
    GL.style.left=px(cx-R*1.42);GL.style.top=px(cy-R*1.42);GL.style.width=GL.style.height=px(R*2.84);
    Z.style.fontSize=px(f);G.style.top=px(B+gap);G.style.setProperty('--szw',px(f*7.45));
    info={hero:hero,ball:[Math.round(cx-R),Math.round(cy-R),Math.round(cx+R),Math.round(cy+R)],f:+f.toFixed(1)};}
  window.__titleBall=function(){lay(true);return info&&info.ball;};window.__titleInfo=function(){return info;};
  addEventListener('resize',function(){lay();});if(window.MutationObserver&&T)new MutationObserver(function(){lay();}).observe(T,{attributes:true,attributeFilter:['class']});
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){lay(true);});setInterval(lay,700);lay(true);})();
// v26: background saved per mode. Bowling, Party and the home Scores & Style picker keep the v25 key strikeZoneTheme; 100 Pins, Gem Hunt and
// Obstacles each get their own key (szBg_p100 / szBg_gem / szBg_obst), which follows the Bowling choice until that mode's own in-game 🖼 is used.
var BGM='orig';
function bgKeyOf(m){return (m==='p100'||m==='gem'||m==='obst')?'szBg_'+m:null;}
function bgOf(m){var k=bgKeyOf(m);if(k){try{var v=localStorage.getItem(k);if(v&&(THEMES[v]||v==='surprise'))return v;}catch(e){}}return themeBowl;}
function bgFor(m){BGM=(bgKeyOf(m)&&!(typeof MP!=='undefined'&&MP.on))?m:'orig';themeId=bgOf(BGM);}
function pickTheme(id){themeId=id;var k=bgKeyOf(BGM);try{localStorage.setItem(k||'strikeZoneTheme',id)}catch(e){}if(!k)themeBowl=id;applyTheme(themeForGame());renderPicker();}
function renderPicker(){var h='';Object.keys(THEMES).forEach(function(k){var t=THEMES[k];h+='<div class="th'+(k===themeId?' sel':'')+'" data-id="'+k+'"><img loading="lazy" src="'+t.thumb+'"><div>'+t.label+'</div></div>';});
  h+='<div class="th surp'+(themeId==='surprise'?' sel':'')+'" data-id="surprise"><div class="sicon">🎲</div><div>Surprise me</div></div>';
  var g=$('thgrid');g.innerHTML=h;Array.prototype.forEach.call(g.querySelectorAll('.th'),function(el){el.onclick=function(){pickTheme(el.getAttribute('data-id'));};});}
$('bgbtn').onclick=function(){bgFor('orig');renderPicker();$('picker').classList.add('on');};
$('bgbtn2').onclick=function(){ovClose('gmenu');if(MODE==='golf'){gskyOpen();return;}bgFor(MODE);renderPicker();$('picker').classList.add('on');if(TV.on)setTimeout(tvFix,0);};
// v17 ball picker: ten designs, thumbnails painted once on first open, the choice is saved and used in every mode (visual only)
var BALLS=['Ice Blue','Pink Sparkle','Purple Galaxy','Gold Crown','Rainbow','Mint Snowflake','Ruby Glitter','Midnight Stars','Aqua Wave','Rose Gold','Strike Zone','Dino Stomp','Race Car','Unicorn','Space Rocket','Shark Bite','Rainbow','Candy Land','Puppy Pals'],bthDone=false;
// v22: picker order (index = ballRGB style id; stored ids 0-9 from older versions stay valid). Strike Zone (10) is first and the default.
var BALL_ORDER=[10,0,1,2,3,4,5,6,7,8,9,11,12,13,14,15,16,17,18];   // v24: + 8 themed kid balls (ids 11-18) at the end
// v24 picker: vertically scrolling grid of big round thumbnails (native touch scrolling = momentum), 3 columns upright, 4-5 when wide;
// bouncing ▲ ▼ + edge fade show there are more balls, hidden at the ends. TV: D-pad cell by cell (tvSet keeps focus scrolled into view), OK picks, Back closes.
function bpCols(){var w=innerWidth;return w<600?3:w<1100?4:5;}
function bpEdges(){var g=$('bgrid'),w=$('bwrap');if(!g||!w||!w.classList)return;var top=g.scrollTop>3,more=g.scrollTop+g.clientHeight<g.scrollHeight-3;
  w.classList.toggle('mtop',top);w.classList.toggle('mbot',more);}
function bpScrollTo(el){var g=$('bgrid');if(!g||!el)return;var t=el.offsetTop-g.offsetTop,h=el.offsetHeight;if(t<g.scrollTop)g.scrollTop=t-6;else if(t+h>g.scrollTop+g.clientHeight)g.scrollTop=t+h-g.clientHeight+6;bpEdges();}
function renderBallPicker(){var g=$('bgrid'),cur=R3&&R3.ballStyle?R3.ballStyle():0;g.style.setProperty('--bc',bpCols());
  if(!bthDone&&R3&&R3.ballThumb){var h='';BALL_ORDER.forEach(function(i){var n=BALLS[i];h+='<div class="bth" data-i="'+i+'"><canvas width="144" height="144"></canvas><span>'+n+'</span></div>';});g.innerHTML=h;
    Array.prototype.forEach.call(g.querySelectorAll('.bth'),function(el){var i=+el.getAttribute('data-i');R3.ballThumb(i,el.querySelector('canvas'),0);
      el.onclick=function(){if(R3&&R3.setBall)R3.setBall(i);renderBallPicker();};});bthDone=true;g.addEventListener('scroll',bpEdges,{passive:true});}
  var sel=null;Array.prototype.forEach.call(g.querySelectorAll('.bth'),function(el){var on=+el.getAttribute('data-i')===cur;el.classList.toggle('sel',on);if(on)sel=el;});$('bname').textContent=BALLS[cur]||'';
  setTimeout(bpEdges,0);return sel;}
addEventListener('resize',function(){var g=$('bgrid');if(g&&g.style){g.style.setProperty('--bc',bpCols());bpEdges();}});
$('ballbtn').onclick=function(){var sel=renderBallPicker();$('bpicker').classList.add('on');bpScrollTo(sel);};
// v26 in-game ball switch (🎳 Ball in the ⋯ game menu): the same picker and the same saved choice (strikeZoneBall) as Scores & Style -> Ball.
// Looks only: setBall repaints the ball texture; size, mass and every physics number stay the same. Between throws only: while a ball is rolling
// (or the pins are settling) the tap is ignored with a short note, and the picker covers the lane so nothing can be thrown while it is open.
// In Party it changes only this phone's ball. Mini Golf uses the same ball, so the button works there too.
$('ball2').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();ovClose('gmenu');if(state==='roll'||state==='wait'){voiceToast('🎳 Change the ball after this roll');return;}
  var sel=renderBallPicker();$('bpicker').classList.add('on');bpScrollTo(sel);if(TV.on)setTimeout(tvFix,0);};
// v26 game menu: ⋯ in the bowling / golf button row opens Background, Ball and Switch game, so the row stays at 4 buttons as in v25.
// It covers the lane while open, so nothing can be thrown through it; the game itself is not paused or changed.
function szOv(){return tvOn('gmenu')||tvOn('gskyp')||tvOn('mswp');}
function ovOpen(id){var e=$(id);e.classList.add('on');e.setAttribute('aria-hidden','false');if(TV.on)setTimeout(tvFix,0);}
function ovClose(id){var e=$(id);if(!e.classList.contains('on'))return;e.classList.remove('on');e.setAttribute('aria-hidden','true');if(TV.on)setTimeout(tvFix,0);}
$('more2').onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();$('msw2').style.display=MP.on?'none':'';ovOpen('gmenu');};
$('gmenux').onclick=function(){ovClose('gmenu');};
$('msw2').onclick=function(){ovClose('gmenu');mswOpen();};
['gmenu','gskyp','mswp'].forEach(function(id){$(id).addEventListener('click',function(e){if(e.target===this){if(id==='mswp')mswClose();else ovClose(id);}});});
// v26 Mini Golf sky: 🖼 in golf picks the sky + haze colours from the golf scenery looks. 'Course sky' (default) = each hole's own sky, as before
// (so Icy Kingdom looks exactly the same unless a sky is picked). Saved in szGolfSky. Looks only: the holes, walls and ball are untouched.
var GOLF_SKY='course';try{var gsk0=localStorage.getItem('szGolfSky');if(gsk0)GOLF_SKY=gsk0;}catch(e){}
var GSKY_NAMES={course:'Course sky (default)',iceking:'Ice Kingdom',aurora:'Aurora',candyk:'Candy Kingdom',dinoisle:'Dino Island',spacead:'Space Adventure',mars:'Mars',pirate:'Pirate Cove',bonus:'Bonus',racing:'Race Track',royal:'Royal',space:'Space'};
function gskyName(id){return GSKY_NAMES[id]||(THEMES[id]&&THEMES[id].label)||(id.charAt(0).toUpperCase()+id.slice(1));}
function gskyOpen(){var L=$('gskyl');L.innerHTML='';var list=[['course',null]].concat(R3&&R3.golfSkies?R3.golfSkies():[]);
  list.forEach(function(x){var r=document.createElement('button');r.className='pdbgi'+(x[0]===GOLF_SKY?' cur':'');r.setAttribute('data-sky',x[0]);var sw=document.createElement('i');
    sw.style.background=x[1]?'linear-gradient('+x[1][0]+','+x[1][1]+')':'linear-gradient(135deg,#0a2a6a,#2a8ad8 45%,#7ad86a 55%,#1a5a2a)';var nm=document.createElement('b');nm.textContent=gskyName(x[0]);
    r.appendChild(sw);r.appendChild(nm);r.onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();gskyPick(x[0]);};L.appendChild(r);});
  ovOpen('gskyp');var c=L.querySelector('.cur');if(c&&c.scrollIntoView)c.scrollIntoView({block:'nearest'});}
function gskyPick(id){GOLF_SKY=id||'course';try{localStorage.setItem('szGolfSky',GOLF_SKY);}catch(e){}if(R3&&R3.golfSkyApply)R3.golfSkyApply();ovClose('gskyp');}
$('gskyx').onclick=function(){ovClose('gskyp');};
// v26 Switch game: 🎮 (⋯ menu in bowling / golf, its own button in Pin Dodge and Pin Slicer) -> list of games -> 'Leave this game?' -> the chosen game
// starts straight away (Mini Golf: the saved course and holes, 1 player). Leaving works like 🏠: a game in progress is not scored; finished games
// were already saved. Not offered during a Party (the party decides the game). Pin Dodge / Pin Slicer runs pause while the list is open.
var MSW=[['orig','🎳','Bowling'],['dodge','⚡','Pin Dodge'],['slicer','✨','Pin Slicer'],['golf','⛳','Mini Golf'],['gem','💎','Gem Hunt'],['p100','💯','100 Pins'],['obst','⛄','Obstacles']];
var mswTo=null,mswPd=null;
function mswCur(){return PD.on?'dodge':SL.on?'slicer':MODE;}
function mswOpen(){if(MP.on)return;if(PD.on){if(PD.pick)return;mswPd=PD.st;if(PD.st==='fly'||PD.st==='count')PD.st='paused';PD.tvMute=PD.tvBg=PD.tvGame=false;pdMuteUi();pdCountUi();}
  if(SL.on){if(SL.pick)return;if(SL.st==='play')SL.st='paused';SL.tvBtn=null;SL.blade=false;SL.keys={};psVoiceUi();psUi();}
  var L=$('mswl'),cur=mswCur();L.innerHTML='';MSW.forEach(function(x){var r=document.createElement('button');r.className='pdbgi'+(x[0]===cur?' cur':'');r.setAttribute('data-m',x[0]);
    var ic=document.createElement('i');ic.textContent=x[1];var nm=document.createElement('b');nm.textContent=x[2];r.appendChild(ic);r.appendChild(nm);
    r.onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();mswAsk(x[0]);};L.appendChild(r);});
  $('mswp').classList.remove('conf');$('mswh').textContent='Switch game';ovOpen('mswp');}
function mswAsk(m){if(m===mswCur()){mswClose();return;}mswTo=m;var x=MSW.filter(function(y){return y[0]===m;})[0];$('mswh').textContent='Leave this game?';
  $('mswcn').textContent='The game you are playing now ends and '+x[1]+' '+x[2]+' starts.';$('mswp').classList.add('conf');if(TV.on)setTimeout(tvFix,0);}
function mswClose(){ovClose('mswp');$('mswp').classList.remove('conf');mswTo=null;if(PD.on&&PD.st==='paused'&&(mswPd==='fly'||mswPd==='count')){PD.st='count';PD.cd=3;pdCountUi();pdUi();}mswPd=null;}
function mswGo(){var m=mswTo;ovClose('mswp');$('mswp').classList.remove('conf');mswTo=null;mswPd=null;if(!m||MP.on)return;
  if(PD.on)pdBack();else if(SL.on)psBack();else $('home').onclick();
  ['modesp','extrasp','picker','bpicker'].forEach(function(id){$(id).classList.remove('on');});
  if(m==='dodge')pdEnter();else if(m==='slicer')psEnter();
  else if(m==='golf'){startMode('golf');var six=GOLF_PACKS[golf.pack]&&GOLF_PACKS[golf.pack].six,r=six?'bonus':(golf.round&&golf.round!=='bonus'?golf.round:'front');golfSetPack(golf.pack);golfStartRound(r,1);}
  else startMode(m);if(TV.on){TV.hud=!PD.on&&!SL.on;setTimeout(tvFix,0);}}
$('mswx').onclick=mswClose;$('mswno').onclick=function(){if(mswTo){$('mswp').classList.remove('conf');$('mswh').textContent='Switch game';mswTo=null;if(TV.on)setTimeout(tvFix,0);}else mswClose();};
$('mswyes').onclick=mswGo;
['pdgame','psgame'].forEach(function(id){var b=$(id);b.addEventListener('pointerdown',function(e){e.stopPropagation();});b.onclick=function(e){if(e&&e.stopPropagation)e.stopPropagation();audio();mswOpen();};});$('bpdone').onclick=function(){$('bpicker').classList.remove('on');};

$('pickdone').onclick=function(){$('picker').classList.remove('on');};
// ---------------- 3D ----------------
var R3=null;
try{R3=init3D();}catch(e){console.error(e);if(location.search.indexOf('selftest')<0&&location.search.indexOf('fullgame')<0)$('err').style.display='flex';}
function init3D(){
  var T=THREE,renderer=new T.WebGLRenderer({canvas:C,antialias:true,powerPreference:'high-performance'});
  // v14 phone GPU budget: cap the pixel ratio at 1.5 (2x-3x phones were shading 4-7x more pixels), and drop to 1.0 + a smaller shadow map
  // automatically if frames stay slow. The quality tier is remembered; ?q=hi / ?q=lo force a tier, ?q=auto keeps adaptive in headless tests.
  var QS=location.search,LOWQ=false,TIER=0;try{TIER=+(localStorage.getItem('strikeZoneGfxTier')||(localStorage.getItem('strikeZoneLowGfx')==='1'?2:0))||0;}catch(e){}
  // v27 large screens (tablets): smallest side >= 600 CSS px, or an Android browser string without 'Mobile' (Samsung tablets). TVs are left as v26.
  // Phones never match, so every phone renders exactly as v26. ?large=1 / ?large=0 force it (tests).
  var LARGE=(function(){var q=/[?&]large=([01])/.exec(QS);if(q)return q[1]==='1';var tv=false,tq=/[?&]istv=([01])/.exec(QS);if(tq)tv=tq[1]==='1';else{try{tv=!!(window.AndroidTV&&AndroidTV.isTv&&AndroidTV.isTv());}catch(e){}}
    if(tv)return false;var ua=navigator.userAgent||'';return Math.min(innerWidth,innerHeight)>=600||(/Android/i.test(ua)&&!/Mobile/i.test(ua));})();window.__large=LARGE;
  // v27: large screens start one quality tier lower (a saved slower tier is kept)
  if(LARGE)TIER=Math.max(TIER,1);
  if(QS.indexOf('q=hi')>=0)TIER=0;if(QS.indexOf('q=lo')>=0)TIER=2;TIER=Math.max(0,Math.min(2,TIER));LOWQ=TIER===2;var TIER_DPR=[1.5,1.25,1];
  // v27: large screens draw a fixed pixel budget per tier (1.0 / 0.9 / 0.75 MP), so the render scale may go below 1; phones keep the v22 rule below
  var BIG_MP=[1.0e6,0.9e6,0.75e6];
  var ADAPT=QS.indexOf('q=hi')<0&&QS.indexOf('q=lo')<0&&(QS.indexOf('q=auto')>=0||!/selftest|fullgame|shot|demo|midroll|popup|photopop|hsentry|hsboard|onepin|theme=|voiceready|over/.test(QS));
  // v22: also cap the rendered pixel count (~1.4 MP) so big tablets don't render 3-4x a phone's pixels; phones are below the cap and unchanged.
  function dpr(){var d=Math.min(TIER_DPR[TIER],window.devicePixelRatio||1),px=innerWidth*innerHeight;
    if(LARGE)return Math.max(0.5,Math.min(d,Math.sqrt(BIG_MP[TIER]/Math.max(1,px))));
    return Math.max(1,Math.min(d,Math.sqrt(1.4e6/Math.max(1,px))));}
  renderer.setPixelRatio(dpr());renderer.setSize(innerWidth,innerHeight,false);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;renderer.outputColorSpace=T.SRGBColorSpace;
  var scene=new T.Scene();scene.background=new T.Color(0x081226);scene.fog=new T.Fog(0x081226,24,48);
  var cam=new T.PerspectiveCamera(52,innerWidth/innerHeight,0.05,80);
  var lastW=innerWidth,lastH=innerHeight;addEventListener('resize',function(){if(innerWidth===lastW&&innerHeight===lastH)return;lastW=innerWidth;lastH=innerHeight;renderer.setPixelRatio(dpr());renderer.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();});
  // environment map for gloss
  var env=new T.Scene();env.background=new T.Color(0x13223c);
  var em=new T.MeshBasicMaterial({color:0xffffff});
  for(var z=-30;z<=10;z+=5){var m=new T.Mesh(new T.PlaneGeometry(6,0.8),em);m.position.set(0,6,z);m.rotation.x=Math.PI/2;env.add(m);}
  var warm=new T.Mesh(new T.PlaneGeometry(14,3),new T.MeshBasicMaterial({color:0xc4ecff}));warm.position.set(0,1.5,-25);env.add(warm);
  var side=new T.Mesh(new T.PlaneGeometry(40,2),new T.MeshBasicMaterial({color:0x3a5a86}));side.position.set(-8,2,0);side.rotation.y=Math.PI/2;env.add(side);
  var pm=new T.PMREMGenerator(renderer),envTex=pm.fromScene(env,0.02).texture;scene.environment=envTex;
  // ---- textures
  function canvasTex(w,h,fn,rep){var c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);var t=new T.CanvasTexture(c);
    t.colorSpace=T.SRGBColorSpace;t.anisotropy=renderer.capabilities.getMaxAnisotropy();if(rep){t.wrapS=t.wrapT=T.RepeatWrapping;}return t;}
  function rnd(s){return function(){s=(s*16807)%2147483647;return (s-1)/2147483646}}
  var woodTex=canvasTex(512,2048,function(g,w,h){var R=rnd(7),boards=39,bw=w/boards;g.fillStyle='#e0a050';g.fillRect(0,0,w,h);
    for(var b=0;b<boards;b++){var y=-R()*300;
      while(y<h){var len=180+R()*420,hue=32+R()*7,l=60+R()*12,s=72+R()*18;
        g.fillStyle='hsl('+hue+','+s+'%,'+l+'%)';g.fillRect(b*bw,y,bw,len);
        for(var k=0;k<7;k++){g.strokeStyle='hsla('+(hue-6)+','+(s+10)+'%,'+(l-18-R()*14)+'%,'+(0.25+R()*0.35)+')';g.lineWidth=0.6+R()*1.2;
          var gx=b*bw+R()*bw;g.beginPath();g.moveTo(gx,y);for(var q=0;q<=len;q+=40)g.lineTo(gx+Math.sin(q*0.02+R()*6)*1.4,y+q);g.stroke();}
        // knot-ish flecks
        for(var k2=0;k2<4;k2++){g.fillStyle='rgba(120,60,10,'+(0.15+R()*0.2)+')';g.fillRect(b*bw+R()*bw,y+R()*len,1+R()*2,6+R()*20);}
        g.fillStyle='rgba(80,40,10,.55)';g.fillRect(b*bw,y,bw,1.5);y+=len;}
      g.fillStyle='rgba(90,50,15,.35)';g.fillRect(b*bw,0,1,h);}
    var gr=g.createLinearGradient(0,0,w,0);gr.addColorStop(0,'rgba(255,255,255,0)');gr.addColorStop(.5,'rgba(255,240,200,.08)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,w,h);},true);
  woodTex.repeat.set(1,5);
  // procedural ice for the Icy theme: pale blue-white, faint blue depth, cracks, frost swirls, skate scratches (visual only)
  // cartoon ice for the Icy theme (visual only): flat cel-shaded icy blues, bold outlined cracks and snowflakes, chunky shine bars, sparkle stars.
  // detailOnly=true paints just the line-art layer (same random layout) that sits over the Icy 2 picture.
  function paintIce(detailOnly){return function(g,w,h){var R=rnd(23);g.lineCap='round';g.lineJoin='round';
    var OUT='#1d5fae',CY='#3fd0ff';
    function blob(x,y,r,n){var pts=[];for(var k=0;k<n;k++){var a=k/n*Math.PI*2,rr=r*(0.75+R()*0.4);pts.push([x+Math.cos(a)*rr,y+Math.sin(a)*rr*1.5]);}
      g.beginPath();pts.forEach(function(p,k){var q=pts[(k+1)%n],mx=(p[0]+q[0])/2,my=(p[1]+q[1])/2;if(k===0)g.moveTo(mx,my);else g.quadraticCurveTo(p[0],p[1],mx,my);});
      var p0=pts[0],q0=pts[1];g.quadraticCurveTo(p0[0],p0[1],(p0[0]+q0[0])/2,(p0[1]+q0[1])/2);g.closePath();}
    // --- base: flat bright cyan with big cel-shaded patches (skipped in the overlay, but random calls are kept in step)
    g.globalAlpha=detailOnly?0:1;g.fillStyle='#4fc8fb';g.fillRect(0,0,w,h);
    var cols=['#22a6ec','#8fe6ff','#1590dc','#b4f3ff','#36d6f5'];
    for(var i=0;i<34;i++){var x=R()*w,y=R()*h,r=40+R()*90,c=cols[Math.floor(R()*cols.length)];blob(x,y,r,7);g.fillStyle=c;g.fill();g.strokeStyle='rgba(20,80,160,.75)';g.lineWidth=4;g.stroke();}
    g.globalAlpha=1;
    // --- bold outlined cracks (navy outline, white core)
    function crackPath(x,y,ang,len,depth,paths){var pts=[[x,y]];for(var k=0;k<len;k+=22){ang+=(R()-0.5)*0.9;x+=Math.cos(ang)*22;y+=Math.sin(ang)*22;pts.push([x,y]);
        if(depth<1&&R()<0.22)crackPath(x,y,ang+(R()<0.5?-1:1)*(0.7+R()*0.6),len*0.45,depth+1,paths);}paths.push(pts);}
    var cracks=[];for(var c2=0;c2<10;c2++)crackPath(R()*w,R()*h,R()*6,120+R()*200,0,cracks);
    [[OUT,9],['#ffffff',4]].forEach(function(st){g.strokeStyle=st[0];g.lineWidth=st[1];cracks.forEach(function(pts){g.beginPath();pts.forEach(function(p,k){if(k)g.lineTo(p[0],p[1]);else g.moveTo(p[0],p[1]);});g.stroke();});});
    // --- chunky cartoon shine bars (pairs of rounded diagonal strokes)
    for(var b=0;b<14;b++){var bx=R()*w,by=R()*h,bl=50+R()*70;g.strokeStyle='rgba(255,255,255,.92)';
      g.lineWidth=14;g.beginPath();g.moveTo(bx,by);g.lineTo(bx+bl*0.5,by-bl);g.stroke();g.lineWidth=7;g.beginPath();g.moveTo(bx+22,by+6);g.lineTo(bx+22+bl*0.25,by+6-bl*0.5);g.stroke();}
    // --- outlined snowflakes
    function flake(x,y,r,rot){g.save();g.translate(x,y);g.rotate(rot);g.scale(1,1.5);
      [[OUT,10],['#ffffff',4.5]].forEach(function(st){g.strokeStyle=st[0];g.lineWidth=st[1];g.beginPath();
        for(var a=0;a<6;a++){var ca=Math.cos(a*Math.PI/3),sa=Math.sin(a*Math.PI/3);g.moveTo(0,0);g.lineTo(ca*r,sa*r);
          var bx2=ca*r*0.55,by2=sa*r*0.55,l=r*0.32;[-1,1].forEach(function(sg){var aa=a*Math.PI/3+sg*0.75;g.moveTo(bx2,by2);g.lineTo(bx2+Math.cos(aa)*l,by2+Math.sin(aa)*l);});}
        g.stroke();});
      g.fillStyle=CY;g.strokeStyle=OUT;g.lineWidth=3;g.beginPath();g.arc(0,0,r*0.16,0,Math.PI*2);g.fill();g.stroke();g.restore();}
    for(var f=0;f<9;f++)flake(R()*w,R()*h,26+R()*26,R()*1);
    // --- playful sparkle stars (4-point, outlined) + dots
    function star(x,y,r){g.beginPath();for(var k=0;k<8;k++){var a=k*Math.PI/4-Math.PI/2,rr=k%2?r*0.28:r;g.lineTo(x+Math.cos(a)*rr,y+Math.sin(a)*rr*1.4);}g.closePath();
      g.fillStyle='#ffffff';g.fill();g.strokeStyle=CY;g.lineWidth=3;g.stroke();}
    for(var st2=0;st2<26;st2++)star(R()*w,R()*h,9+R()*16);
    for(var d=0;d<70;d++){g.fillStyle=R()<0.5?'#ffffff':'#e8fbff';g.beginPath();g.arc(R()*w,R()*h,2+R()*3,0,Math.PI*2);g.fill();}
  };}
  var iceTex=canvasTex(512,2048,paintIce(false),true);iceTex.repeat.set(1,5);
  // v27 light Icy (large screens only): the same pictures at half size, and a lane without the gloss coat / see-through layers
  function halfTex(src){var a=src.image,c=document.createElement('canvas');c.width=Math.max(1,a.width>>1);c.height=Math.max(1,a.height>>1);var g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(a,0,0,c.width,c.height);
    var t=new T.CanvasTexture(c);t.colorSpace=src.colorSpace;t.anisotropy=src.anisotropy;t.wrapS=src.wrapS;t.wrapT=src.wrapT;t.repeat.copy(src.repeat);t.offset.copy(src.offset);return t;}
  var iceTexL=null;function iceTexLite(){if(!iceTexL){iceTexL=halfTex(iceTex);if(LARGE)iceTexL.anisotropy=Math.min(4,iceTexL.anisotropy);}return iceTexL;}
  function fzLite(th){return LARGE&&!!th&&isFz(th.id);}
  // v28: both Icy lanes are ONE flat baked picture on one opaque material on phones and tablets (TV keeps its v27 lanes).
  // Icy = concept art (lane_icy_lite.jpg); Icy Classic = the old v26 lane baked flat (lane_icy_classic.jpg).
  var FZTV=(function(){var tq=/[?&]istv=([01])/.exec(QS);if(tq)return tq[1]==='1';try{return !!(window.AndroidTV&&AndroidTV.isTv&&AndroidTV.isTv());}catch(e){return false;}})();
  function fzConcept(th){return !FZTV&&!!th&&isFz(th.id);}
  var laneLen=HEADZ-3*ROWD-0.3; // negative
  var arrowMats=[];
  var laneMat=new T.MeshPhysicalMaterial({map:woodTex,roughness:0.32,metalness:0,clearcoat:1,clearcoatRoughness:0.1,envMapIntensity:0.55,transparent:true,opacity:0.88});
  var laneMatSide=new T.MeshPhysicalMaterial({map:woodTex,roughness:0.35,clearcoat:1,clearcoatRoughness:0.08,envMapIntensity:0.8});
  var gutMat=new T.MeshStandardMaterial({color:0x24262c,metalness:0.55,roughness:0.4,side:T.DoubleSide});
  var chromeMat=new T.MeshStandardMaterial({color:0xdaf0ff,metalness:1,roughness:0.18});
  var capMat=new T.MeshStandardMaterial({color:0x3a3d46,metalness:0.7,roughness:0.3});
  var L=-laneLen+3; // length incl. approach
  // v15: static lane parts (arrows, dots, chrome rails, gutters, caps, posts) merged into one mesh per material per lane:
  // identical pixels, ~100 fewer draw calls per frame
  var postMat=new T.MeshStandardMaterial({color:0xbfe2f6,metalness:0.8,roughness:0.25});
  function mergeStatic(g,mats){mats.forEach(function(mat){var list=g.children.filter(function(o){return o.isMesh&&o.material===mat});if(list.length<2)return;
      var pos=[],nor=[],uv=[];list.forEach(function(o){o.updateMatrix();var ge=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();ge.applyMatrix4(o.matrix);
        var P=ge.attributes.position.array,N=ge.attributes.normal.array,U=ge.attributes.uv?ge.attributes.uv.array:null;for(var i=0;i<P.length;i++){pos.push(P[i]);nor.push(N[i]);}
        for(var j=0;j<P.length/3;j++){uv.push(U?U[j*2]:0,U?U[j*2+1]:0);}g.remove(o);});
      var mg=new T.BufferGeometry();mg.setAttribute('position',new T.Float32BufferAttribute(pos,3));mg.setAttribute('normal',new T.Float32BufferAttribute(nor,3));mg.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      mg.computeBoundingSphere();var m=new T.Mesh(mg,mat);m.castShadow=list[0].castShadow;m.receiveShadow=list[0].receiveShadow;g.add(m);});}
  var foulMeshes=[],WHITE1=canvasTex(4,4,function(g,w,h){g.fillStyle='#fff';g.fillRect(0,0,w,h);}),
    CHK=canvasTex(256,16,function(g,w,h){for(var i=0;i<32;i++)for(var j=0;j<2;j++){g.fillStyle=(i+j)%2?'#111':'#fff';g.fillRect(i*8,j*8,8,8);}}),foulMat=new T.MeshBasicMaterial({color:0x111111,map:WHITE1});
  function buildLane(cx,main){var g=new T.Group();g.position.x=cx;
    var lane=new T.Mesh(new T.PlaneGeometry(LANE_HW*2,L),main?laneMat:laneMatSide);lane.rotation.x=-Math.PI/2;lane.position.z=3-L/2;lane.receiveShadow=true;g.add(lane);
    // v17: the gutters, rails and caps are split where the 100-pin deck starts; the deck-side pieces (group ds) are hidden in 100 Pins,
    // where the wide deck covers that area. Same geometry and pixels as before in every other mode.
    var dsA=new T.Group(),dsB=new T.Group();g.add(dsA);g.add(dsB);g.userData.deckSide={'-1':dsA,'1':dsB};var zS=HEADZ+P100_FRONT+0.3,SEG=[[null,3,zS],[1,zS,laneLen]];
    SEG.forEach(function(sg){var sl=sg[1]-sg[2],sz=(sg[1]+sg[2])/2;[-1,1].forEach(function(sd){var par=sg[0]?(sd<0?dsA:dsB):g;var gu=new T.Mesh(new T.CylinderGeometry(GUT/2,GUT/2,sl,20,1,true,-Math.PI/2,Math.PI),gutMat);
      gu.rotation.x=Math.PI/2;gu.rotation.y=0;gu.position.set(sd*(LANE_HW+GUT/2),0.005,sz);gu.rotation.z=0;par.add(gu);
      var e=new T.Mesh(new T.BoxGeometry(0.018,0.02,sl),chromeMat);e.position.set(sd*(LANE_HW+0.006),0.002,sz);par.add(e);
      var e2=new T.Mesh(new T.BoxGeometry(0.03,0.05,sl),chromeMat);e2.position.set(sd*(LANE_HW+GUT+0.01),0.01,sz);par.add(e2);
      var cap=new T.Mesh(new T.BoxGeometry(0.16,0.05,sl),capMat);cap.position.set(sd*(LANE_HW+GUT+0.1),0.025,sz);par.add(cap);});});
    // arrows & dots
    var dm=new T.MeshStandardMaterial({color:0x2a1206,roughness:0.5,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-8});arrowMats.push(dm);
    for(var k=-3;k<=3;k++){var sh=new T.Shape();sh.moveTo(0,0.09);sh.lineTo(-0.022,-0.05);sh.lineTo(0.022,-0.05);sh.closePath();
      var a=new T.Mesh(new T.ShapeGeometry(sh),dm);a.rotation.x=-Math.PI/2;a.position.set(k*5*0.0266,0.003,-4.6-Math.abs(k)*0.3);g.add(a);
      var d=new T.Mesh(new T.CircleGeometry(0.012,12),dm);d.rotation.x=-Math.PI/2;d.position.set(k*5*0.0266+(k<0?-0.04:0.04),0.003,-2.1);if(k)g.add(d);
      var d2=new T.Mesh(new T.CircleGeometry(0.007,10),dm);d2.rotation.x=-Math.PI/2;d2.position.set(k*0.12,0.003,-11.5);g.add(d2);}
    var foul=new T.Mesh(new T.PlaneGeometry(LANE_HW*2,0.02),foulMat);foulMeshes.push(foul);foul.rotation.x=-Math.PI/2;foul.position.set(0,0.003,0);g.add(foul);
    // pit + back wall
    var pit=new T.Mesh(new T.BoxGeometry(LANE_HW*2+GUT*2+0.3,0.02,2),new T.MeshBasicMaterial({color:0x050505}));pit.position.set(0,-0.02,PIT_Z-1);g.add(pit);
    var wall=new T.Mesh(new T.PlaneGeometry(LANE_HW*2+GUT*2+0.3,1.4),new T.MeshStandardMaterial({color:0x0c1830,roughness:0.9}));wall.position.set(0,0.7,PIT_Z-0.9);g.add(wall);
    var mask=new T.Mesh(new T.PlaneGeometry(LANE_HW*2+GUT*2+0.32,0.55),maskMat);mask.position.set(0,1.05,HEADZ-1.1);g.add(mask);
    [-1,1].forEach(function(sd){var post=new T.Mesh(new T.BoxGeometry(0.16,1.4,0.16),postMat);post.position.set(sd*(LANE_HW+GUT+0.1),0.7,HEADZ-1.1);g.add(post);});
    mergeStatic(g,[dm,chromeMat,gutMat,capMat,postMat]);mergeStatic(dsA,[chromeMat,gutMat,capMat]);mergeStatic(dsB,[chromeMat,gutMat,capMat]);scene.add(g);return g;}
  // v22 lane sign per background: [name, top colour, bottom colour, glow]. Icy keeps the v21 sign exactly.
  var SIGNS={icy:['ROYAL STRIKE','#123d72','#0b2148','#5fe6ff'],classic:['CLASSIC LANES','#7a1020','#3a0810','#ffd36b'],rainforest:['JUNGLE JAM','#1d5a2a','#0b2a12','#8aff7a'],
    dino:['DINO STOMP','#5a3a12','#2a1a08','#ffb04a'],racing:['PIT STOP STRIKE','#2a2a2a','#0a0a0a','#ff4a3a'],football:['TOUCHDOWN BOWL','#1a5a2a','#0a2a10','#ffffff'],
    nightsky:['STARLIGHT LANES','#1a1050','#080428','#c8b0ff'],candy:['SWEET STRIKE','#c03a8a','#7a1a5a','#ffd0f0'],pcove:['TREASURE COVE','#0a4a6a','#052a40','#ffd36b'],
    pship:['CAPTAIN\u2019S CANNONBALL','#4a2a12','#22120a','#ffd36b'],snowmtn:['SNOWBALL SUMMIT','#3a6aa0','#1a3a6a','#ffffff'],temple:['TEMPLE OF PINS','#6a4a1a','#33220a','#ffe08a'],
    lava:['LAVA ROLL','#6a1a0a','#2a0804','#ff8a2a'],farm:['BARNYARD BOWL','#8a2a1a','#4a140a','#ffe68a'],castle:['CASTLE KINGPIN','#4a1a6a','#220a36','#ffd36b'],
    robot:['ROBO STRIKE','#2a3a4a','#101a24','#5affd0'],crystal:['CRYSTAL KINGPIN','#3a1a6a','#1a0a3a','#d0a0ff'],west:['WILD WEST ALLEY','#7a4a1a','#3a2008','#ffd08a'],
    icecream:['SUNDAE STRIKE','#e06aa0','#a03a70','#fff0c0'],station:['ORBIT ALLEY','#1a2a4a','#080e1e','#8ad0ff'],enchanted:['FAIRY FOREST LANES','#1a4a3a','#0a2a1e','#c0ffd0'],
    space:['GALAXY BOWL','#120a3a','#04021a','#a0c0ff'],sea:['MERMAID LANES','#0a4a7a','#042a4a','#7affea'],unicorn:['RAINBOW ROLL','#9a4ac8','#5a1a8a','#fff0ff'],
    halloween:['SPOOKY SPARE','#3a1a5a','#1a0a2a','#ff8a1a'],beach:['BEACH BALL BOWL','#2a8ac0','#145a8a','#ffe080'],xmas:['JINGLE PINS','#b81a2a','#6a0a14','#ffffff'],
    hero:['SUPER STRIKE','#1a2a6a','#0a1030','#ffd400'],safari:['SAFARI STRIKE','#8a5a1a','#4a2a08','#ffd070'],fairygarden:['PETAL PINS','#3a7a4a','#1a4a2a','#ffb0e8']};
  var signId='icy';
  function paintSign(g,w,h){if(signId==='icy'){var gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#123d72');gr.addColorStop(1,'#0b2148');g.fillStyle=gr;g.fillRect(0,0,w,h);var fr=rnd(91);for(var si=0;si<70;si++){g.fillStyle='rgba(220,250,255,'+(0.25+fr()*0.6)+')';var sx=fr()*w,sy=fr()*h,sr=0.6+fr()*1.8;g.fillRect(sx-sr,sy-sr,sr*2,sr*2);}
    g.font='bold 64px "Comic Sans MS",Arial';g.textAlign='center';g.textBaseline='middle';g.shadowColor='#5fe6ff';g.shadowBlur=20;g.fillStyle='#effcff';g.fillText("★ ROYAL STRIKE ★",w/2,h/2+4,w-30);
    g.shadowBlur=0;g.fillStyle='#bff6ff';g.fillRect(0,h-6,w,6);g.fillRect(0,0,w,4);g.fillStyle='#ff7ac8';g.fillRect(0,h-9,w,3);return;}
    var S=SIGNS[signId]||['BOWLING LANES','#123d72','#0b2148','#ffd36b'];var gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,S[1]);gr.addColorStop(1,S[2]);g.fillStyle=gr;g.fillRect(0,0,w,h);var fr=rnd(91);
    for(var si=0;si<70;si++){g.fillStyle='rgba(255,250,235,'+(0.2+fr()*0.5)+')';var sx=fr()*w,sy=fr()*h,sr=0.6+fr()*1.8;g.fillRect(sx-sr,sy-sr,sr*2,sr*2);}
    var t='\u2605 '+S[0]+' \u2605',fs=64;g.textAlign='center';g.textBaseline='middle';do{g.font='bold '+fs+'px "Comic Sans MS",Arial';if(g.measureText(t).width<=w-40)break;fs-=2;}while(fs>40);
    g.lineJoin='round';g.lineWidth=6;g.strokeStyle='rgba(0,0,0,.55)';g.strokeText(t,w/2,h/2+4,w-30);g.shadowColor=S[3];g.shadowBlur=20;g.fillStyle='#fffaf0';g.fillText(t,w/2,h/2+4,w-30);
    g.shadowBlur=0;g.fillStyle=S[3];g.fillRect(0,h-6,w,6);g.fillRect(0,0,w,4);g.fillStyle='#ff7ac8';g.fillRect(0,h-9,w,3);}
  var maskTex=canvasTex(1024,128,paintSign);
  function setSign(id){id=SIGNS[id]?id:(id||'classic');if(id===signId)return;signId=id;var c=maskTex.image,g=c.getContext('2d');g.save();g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,c.width,c.height);g.shadowBlur=0;paintSign(g,c.width,c.height);g.restore();maskTex.needsUpdate=true;}
  var maskMat=new T.MeshBasicMaterial({map:maskTex});
  // ---- pin geometry
  var prof=[[0,0],[0.026,0],[0.035,0.012],[0.049,0.05],[0.059,0.1],[0.0605,0.125],[0.057,0.16],[0.047,0.2],[0.034,0.235],[0.025,0.262],[0.0228,0.282],[0.026,0.305],[0.031,0.328],[0.032,0.345],[0.029,0.365],[0.019,0.377],[0,0.381]];
  var curve=new T.SplineCurve(prof.map(function(p){return new T.Vector2(p[0],p[1])}));var pts=curve.getPoints(48);pts[0].set(0,0);pts[pts.length-1].set(0,0.381);
  var pinGeo=new T.LatheGeometry(pts,28);var cols=[],pa=pinGeo.attributes.position;
  for(var i=0;i<pa.count;i++){var y=pa.getY(i),red=(y>0.252&&y<0.266)||(y>0.276&&y<0.29);cols.push(red?0.75:0.96,red?0.03:0.95,red?0.06:0.93);}
  pinGeo.setAttribute('color',new T.Float32BufferAttribute(cols,3));pinGeo.computeVertexNormals();
  var pinMat=new T.MeshPhysicalMaterial({vertexColors:true,roughness:0.22,clearcoat:1,clearcoatRoughness:0.05,envMapIntensity:1});
  // face decal: a curved patch hugging the belly, facing +z (toward the bowler), UVs projected straight-on
  var DC=0.128,DR=0.054,dpts=[];for(var di=0;di<=14;di++){var yy=DC-DR+di*(2*DR/14),rr=0;
    for(var pj=0;pj<pts.length-1;pj++){if(pts[pj].y<=yy&&pts[pj+1].y>=yy){var f=(yy-pts[pj].y)/((pts[pj+1].y-pts[pj].y)||1);rr=pts[pj].x+(pts[pj+1].x-pts[pj].x)*f;break;}}
    dpts.push(new T.Vector2(rr+0.0012,yy));}
  var decalGeo=new T.LatheGeometry(dpts,20,-1.15,2.3),dpos=decalGeo.attributes.position,duv=decalGeo.attributes.uv;
  for(var dk=0;dk<dpos.count;dk++)duv.setXY(dk,0.5+dpos.getX(dk)/(2*DR),0.5+(dpos.getY(dk)-DC)/(2*DR));duv.needsUpdate=true;
  // ---- dolls (procedural, toy-like). Collision/physics still use the pin model.
  var FACE_NAMES=['doll1','doll2','doll3','doll4','doll5','doll6','doll7','doll8','doll9','doll10'];
  var HEAD_Y=0.318,HR=0.044,matCache={};
  function M(c,o){var k=c+JSON.stringify(o||{});if(matCache[k])return matCache[k];o=o||{};
    var m=new T.MeshPhysicalMaterial({color:c,roughness:o.r!=null?o.r:0.38,clearcoat:o.cc!=null?o.cc:0.8,clearcoatRoughness:0.15,metalness:o.metal||0,
      transparent:!!o.op,opacity:o.op||1,side:o.ds?T.DoubleSide:T.FrontSide,vertexColors:!!o.vc,emissive:o.em||0x000000,sheen:o.sheen||0,sheenColor:0xffffff,depthWrite:o.op?false:true});
    return matCache[k]=m;}
  function mesh(g,m,x,y,z){var o=new T.Mesh(g,m);o.position.set(x||0,y||0,z||0);o.castShadow=true;return o;}
  function lathe(pts,seg,ps,pl,dn){dn=dn||3;var d=[];for(var i=0;i<pts.length;i++){if(i>0){for(var k=1;k<dn;k++){var f=k/dn;d.push(new T.Vector2(pts[i-1][0]+(pts[i][0]-pts[i-1][0])*f,pts[i-1][1]+(pts[i][1]-pts[i-1][1])*f));}}d.push(new T.Vector2(pts[i][0],pts[i][1]));}return new T.LatheGeometry(d,seg||22,ps||0,pl||Math.PI*2);}
  function colorBy(g,fn){var p=g.attributes.position,c=[],col=new T.Color();for(var i=0;i<p.count;i++){col.setHex(fn(p.getX(i),p.getY(i),p.getZ(i)));c.push(col.r,col.g,col.b);}
    g.setAttribute('color',new T.Float32BufferAttribute(c,3));return g;}
  var SPH=new T.SphereGeometry(1,10,7),SPHS=new T.SphereGeometry(1,7,5);
  function sphr(r,m,x,y,z,sx,sy,sz){var o=mesh(r>0.012?SPH:SPHS,m,x,y,z);o.scale.set(r*(sx||1),r*(sy||1),r*(sz||1));return o;}
  function tube(points,r,m,seg){var cv=new T.CatmullRomCurve3(points.map(function(p){return new T.Vector3(p[0],p[1],p[2])}));return mesh(new T.TubeGeometry(cv,seg||16,r,7,false),m);}
  function braid(g,points,r,m,n){var cv=new T.CatmullRomCurve3(points.map(function(p){return new T.Vector3(p[0],p[1],p[2])}));
    for(var i=0;i<n;i++){var t=i/(n-1),p=cv.getPoint(t),rr=r*(1-t*0.35);g.add(sphr(rr,m,p.x,p.y,p.z,1,1.15,1));}return cv;}
  // geometry shared by all dolls
  var SKIRT=lathe([[0,0],[0.064,0],[0.066,0.008],[0.061,0.04],[0.052,0.09],[0.04,0.14],[0.03,0.175],[0.026,0.19],[0,0.19]],24,0,0,5);
  var SKIRT_SLIM=lathe([[0,0],[0.05,0],[0.05,0.01],[0.046,0.05],[0.04,0.11],[0.033,0.16],[0.028,0.19],[0,0.19]],20);
  var BODICE=lathe([[0,0.188],[0.027,0.188],[0.029,0.212],[0.027,0.235],[0.023,0.255],[0.013,0.268],[0,0.27]],18,0,0,8);
  var NECK=new T.CylinderGeometry(0.0085,0.0095,0.03,10);
  var HEAD=new T.SphereGeometry(HR,18,12);
  var ARM=new T.CylinderGeometry(0.0068,0.0078,0.072,8);ARM.translate(0,-0.036,0);
  var HAIRCAP=new T.SphereGeometry(HR*1.08,18,12,Math.PI/2+0.92,Math.PI*2-1.84,0,2.05);
  var HAIRTOP=new T.SphereGeometry(HR*1.075,18,6,0,Math.PI*2,0,0.62);
  var BOB=new T.SphereGeometry(HR*1.1,18,12,Math.PI/2+0.98,Math.PI*2-1.96,0,2.25);
  // face decal on the front of the head, UVs projected straight on so the crop isn't stretched
  var FACEG=new T.SphereGeometry(HR*1.004,20,16,Math.PI/2-1.15,2.3,Math.PI/2-1.15,2.3);(function(){var p=FACEG.attributes.position,uv=FACEG.attributes.uv,Rd=HR*1.06;
    for(var i=0;i<p.count;i++)uv.setXY(i,0.5+p.getX(i)/(2*Rd),0.5+p.getY(i)/(2*Rd));uv.needsUpdate=true;})();
  function faceMat(n){var c=document.createElement('canvas');c.width=c.height=256;var t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
    var im=new Image();im.onload=function(){var g=c.getContext('2d');g.clearRect(0,0,256,256);g.drawImage(im,0,0,256,256);
      var rg=g.createRadialGradient(128,128,74,128,128,120);rg.addColorStop(0,'rgba(0,0,0,1)');rg.addColorStop(1,'rgba(0,0,0,0)');g.globalCompositeOperation='destination-in';g.fillStyle=rg;g.fillRect(0,0,256,256);t.needsUpdate=true;};
    im.src='img/f_'+n+'.jpg';return new T.MeshPhysicalMaterial({map:t,transparent:true,alphaTest:0.08,roughness:0.4,clearcoat:0.6,polygonOffset:true,polygonOffsetFactor:-3});}
  var GOLD=M(0xf5c542,{metal:0.9,r:0.25}),WHITE=M(0xffffff);
  function crown(g,y,big){var c=mesh(new T.CylinderGeometry(0.02,0.022,0.012,14,1,true),GOLD,0,y,-0.004);c.material=M(0xf5c542,{metal:0.9,r:0.25,ds:1});g.add(c);
    for(var i=0;i<(big?5:3);i++){var a=(i-(big?2:1))*0.5,sp=mesh(new T.ConeGeometry(0.0045,0.016,6),GOLD,Math.sin(a)*0.021,y+0.013,Math.cos(a)*0.021-0.004);g.add(sp);}
    g.add(sphr(0.0045,M(0xe8336b,{r:0.1}),0,y+0.004,0.017));}
  function headband(g,col,tilt){var t=mesh(new T.TorusGeometry(HR*1.06,0.0042,6,24,Math.PI*1.1),M(col),0,HEAD_Y+0.008,0);t.rotation.set(-0.35+(tilt||0),0,Math.PI*-0.05);t.rotation.order='YXZ';t.rotation.set(Math.PI/2-1.25,0,0);
    t.geometry.rotateZ(-Math.PI*0.05);g.add(t);return t;}
  // config per doll
  var P={
   doll1:{skin:0xfbe4d8,hair:0x141018,dress:0x1f3d93,skirt:0xf7d54a,style:'bob',sleeves:'puffRB',collar:1,bow:0xd8232a},
   doll2:{skin:0xf8dccb,hair:0xf2cf74,dress:0x9fd4f2,skirt:0x9fd4f2,style:'updo',band:0x2c3e8c,sleeves:'puff',puff:0xc6e8fb,choker:1},
   doll3:{skin:0xf3cfb2,hair:0x6a3a1c,dress:0xf2b51e,skirt:0xf5bd25,style:'halfup',off:1,sleeves:'off'},
   doll4:{skin:0xc68b5e,hair:0x0e0c14,dress:0x7d3fb2,skirt:0x8a4cc0,style:'pony',band:0xf5c542,pants:1,midriff:1},
   doll5:{skin:0xf8dbc8,hair:0xf1c34c,dress:0xf38fbf,skirt:0xf59cc6,style:'long',crown:1,sleeves:'long'},
   doll6:{skin:0xf8dccb,hair:0xd8262e,dress:0xf8dccb,skirt:0x1ea86c,style:'longred',tail:1,shells:0x8b3fc4},
   doll7:{skin:0xf6d6bf,hair:0xf5d36a,dress:0xc4a6e6,skirt:0x7e4fb0,style:'braid',laces:1,hem:0x3f9b5a,sleeves:'puff',puff:0xe7d4f6},
   doll8:{skin:0x9a6038,hair:0x1c120c,dress:0xc8242c,skirt:0xd9b88a,style:'wavy',flower:1,stripes:1,midriff:1},
   doll9:{skin:0xfbe8df,hair:0xf3f0e8,dress:0x8fd3f5,skirt:0x9ad8f7,style:'cape',cape:0xbfe9ff,sparkle:1,sleeves:'long'},
   doll10:{skin:0xf7d6c2,hair:0xd27a3e,dress:0x1a1a2c,skirt:0x1f8a8c,style:'twin',cape:0x2e7d32,sleeves:'long',sleeveCol:0x1a1a2c}
  };
  function buildDoll(name){var c=P[name],g=new T.Group(),skin=M(c.skin),hair=M(c.hair,{r:0.45,cc:0.5});
    // skirt / tail / pants
    if(c.tail){var tg=lathe([[0,0],[0.058,0.0],[0.05,0.012],[0.024,0.03],[0.03,0.07],[0.036,0.115],[0.033,0.16],[0.028,0.19],[0,0.19]],20);g.add(mesh(tg,M(c.skirt,{r:0.2,cc:1})));
      var fin=new T.ConeGeometry(0.03,0.05,10);[-1,1].forEach(function(s){var f=mesh(fin,M(0x2fc58a,{r:0.2}),s*0.028,0.012,0.012);f.rotation.set(Math.PI/2.4,0,s*1.1);f.scale.set(1,1,0.35);g.add(f);});}
    else if(c.pants){var pg=colorBy(lathe([[0,0],[0.05,0],[0.054,0.02],[0.05,0.06],[0.042,0.12],[0.034,0.17],[0.028,0.19],[0,0.19]],20),function(x,y,z){return y<0.018?0xf5c542:c.skirt});g.add(mesh(pg,M(0xffffff,{vc:1,r:0.3})));
      }
    else{var sg=SKIRT.clone();colorBy(sg,function(x,y,z){
        if(c.stripes)return (y>0.16?0xc8242c:(y<0.022||(y>0.085&&y<0.1))?0xc8242c:0xd9b88a);
        if(c.hem&&y<0.03)return c.hem;
        if(c.sparkle&&Math.random()<0.12)return 0xffffff;
        if(name==='snow'&&y<0.012)return 0xfff4c8;
        return c.skirt;});
      g.add(mesh(sg,M(0xffffff,{vc:1,r:c.sparkle?0.15:0.35,sheen:c.sparkle?1:0,em:c.sparkle?0x0b2030:0})));}
    // bodice (Belle off-shoulder, Jasmine/Moana midriff)
    var bc=c.dress,bg=colorBy(BODICE.clone(),function(x,y,z){
      if(c.midriff&&y<0.228)return c.skin; if(c.off&&y>0.25)return c.skin; if(c.tail&&!(y>0.232&&y<0.252))return c.skin;
      if(c.tail)return c.shells; if(c.collar&&y>0.258)return 0xffffff; return bc;});
    g.add(mesh(bg,M(0xffffff,{vc:1,r:0.35})));
    if(c.midriff&&c.pants){g.add(mesh(new T.TorusGeometry(0.0285,0.003,5,20),GOLD,0,0.193,0)).children;g.children[g.children.length-1].rotation.x=Math.PI/2;}
    if(c.tail){[-1,1].forEach(function(s){var sh=sphr(0.012,M(c.shells,{r:0.2}),s*0.012,0.244,0.02,1,0.8,0.6);g.add(sh);});}
    if(c.laces){var lm=M(0xe86aa8);for(var k=0;k<3;k++){var l1=mesh(new T.BoxGeometry(0.02,0.0018,0.002),lm,0,0.205+k*0.014,0.029);l1.rotation.z=0.6;g.add(l1);var l2=l1.clone();l2.rotation.z=-0.6;g.add(l2);}}
    if(name==='snow'){var cl=mesh(new T.CylinderGeometry(0.034,0.016,0.03,16,1,true,Math.PI*0.62,Math.PI*0.76),M(0xffffff,{ds:1}),0,0.288,-0.004);g.add(cl);}
    // neck, arms, sleeves
    g.add(mesh(NECK,skin,0,0.278,0));
    if(c.choker){var ch=mesh(new T.TorusGeometry(0.0092,0.0022,5,14),M(0x111111),0,0.283,0);ch.rotation.x=Math.PI/2;g.add(ch);}
    [-1,1].forEach(function(s){var sleeveCol=c.sleeveCol||c.dress,longS=c.sleeves==='long';
      var a=mesh(ARM,longS?M(sleeveCol):skin,s*0.031,0.258,0.004);a.rotation.z=s*0.32;a.rotation.x=-0.25;g.add(a);
      var hx=s*(0.031+Math.sin(0.32)*0.072),hy=0.258-Math.cos(0.32)*0.072;g.add(sphr(0.0085,skin,hx,hy,0.022));
      if(c.sleeves==='puffRB'){g.add(sphr(0.016,M(0x1f3d93),s*0.032,0.256,0.002));g.add(sphr(0.0105,M(0xd8232a),s*0.037,0.254,0.012));}
      else if(c.sleeves==='puff')g.add(sphr(0.0175,M(c.puff),s*0.032,0.256,0.002));
      else if(c.sleeves==='off')g.add(sphr(0.011,M(c.dress),s*0.037,0.243,0.004,1.2,0.7,1.1));
      else if(longS)g.add(sphr(0.011,M(sleeveCol),s*0.03,0.256,0.002));
      else if(c.midriff||c.tail){} });
    // head + face
    var head=mesh(HEAD,skin,0,HEAD_Y,0);g.add(head);g.add(mesh(FACEG,faceMat(name),0,HEAD_Y,0));
    // hair styles
    var H=HEAD_Y,st=c.style;
    if(st==='bob'){g.add(mesh(BOB,hair,0,H,0));g.add(mesh(HAIRTOP,hair,0,H,0));
      var bm=M(c.bow,{r:0.25});[-1,1].forEach(function(s){g.add(sphr(0.011,bm,s*0.013,H+0.044,0.004,1.2,0.75,0.6));});g.add(sphr(0.006,bm,0,H+0.045,0.008));}
    else{g.add(mesh(HAIRCAP,hair,0,H,0));g.add(mesh(HAIRTOP,hair,0,H,0));}
    if(st==='updo'){g.add(sphr(0.024,hair,0,H+0.04,-0.016));var hb=mesh(new T.TorusGeometry(HR*1.08,0.004,6,26,Math.PI),M(c.band),0,H+0.004,0);hb.rotation.set(-0.5,0,0);g.add(hb);}
    if(st==='halfup'){g.add(sphr(0.05,hair,0,H-0.05,-0.03,1.0,1.9,0.5));g.add(sphr(0.013,M(0xf2b51e),0,H+0.01,-0.046,1.2,0.8,0.6));
      [-1,1].forEach(function(s){g.add(tube([[s*0.035,H-0.005,0.012],[s*0.042,H-0.04,0.012],[s*0.034,H-0.075,0.022]],0.0085,hair,10));});}
    if(st==='pony'){var hb2=mesh(new T.TorusGeometry(HR*1.08,0.0045,6,26,Math.PI),M(c.band,{metal:0.8,r:0.25}),0,H+0.006,0);hb2.rotation.set(-0.45,0,0);g.add(hb2);g.add(sphr(0.006,M(0x2ec4b6,{r:0.1}),0,H+0.047,0.016));
      var pv=braid(g,[[0,H+0.02,-0.048],[0,H-0.03,-0.06],[0,H-0.09,-0.052],[0,H-0.15,-0.045],[0,H-0.2,-0.05]],0.016,hair,9);
      for(var b=1;b<4;b++){var bp=pv.getPoint(b/4),bt=mesh(new T.TorusGeometry(0.012,0.0028,5,12),GOLD,bp.x,bp.y,bp.z);bt.rotation.x=Math.PI/2;g.add(bt);}}
    if(st==='long'||st==='longred'||st==='wavy'){var w=st==='wavy'?1.25:1.1;g.add(sphr(0.05,hair,0,H-0.06,-0.026,w,2.1,0.55));
      [-1,1].forEach(function(s){g.add(tube([[s*0.036,H,0.01],[s*0.046,H-0.04,0.014],[s*0.04,H-0.08,0.022],[s*0.044,H-0.11,0.02]],st==='wavy'?0.011:0.0095,hair,12));});
      if(st==='longred')g.add(sphr(0.02,hair,0,H+0.03,0.02,1.6,0.7,0.8)); // bangs volume
      if(c.crown)crown(g,H+0.047,1);
      if(c.flower){g.add(sphr(0.009,M(0xffffff),-0.04,H+0.018,0.012));for(var f=0;f<5;f++){var a2=f/5*Math.PI*2;g.add(sphr(0.0075,M(0xf7f2f2),-0.042+Math.cos(a2)*0.009,H+0.02+Math.sin(a2)*0.009,0.016));}g.add(sphr(0.004,M(0xf5c542),-0.042,H+0.02,0.024));}}
    if(st==='braid'){g.add(sphr(0.05,hair,0,H-0.05,-0.028,1.1,1.8,0.55));
      var rc=new T.CatmullRomCurve3([[0,H-0.04,-0.045],[0.01,H-0.14,-0.06],[-0.012,0.12,-0.075],[0.01,0.05,-0.085],[0.03,0.008,-0.1],[0.08,0.008,-0.08],[0.09,0.008,-0.02]].map(function(p){return new T.Vector3(p[0],p[1],p[2])}));
      g.add(mesh(new T.TubeGeometry(rc,30,0.015,7,false),hair));
      var fl=[0xf06aa6,0xffffff,0xb48be0,0xf5c542];for(var k2=0;k2<9;k2++){var fp=rc.getPoint(0.08+k2*0.1);g.add(sphr(0.0065,M(fl[k2%4]),fp.x+0.01,fp.y,fp.z+0.008));}
      g.add(sphr(0.006,M(0xf06aa6),0.03,H+0.03,0.025));}
    if(st==='cape'){g.add(sphr(0.03,hair,0,H+0.035,-0.012,1.3,0.8,1));
      braid(g,[[0.034,H+0.01,-0.008],[0.044,H-0.03,0.008],[0.036,H-0.07,0.026],[0.03,H-0.11,0.034],[0.026,H-0.15,0.036]],0.0125,hair,10);
      var cape=mesh(lathe([[0.03,0.262],[0.04,0.22],[0.05,0.15],[0.068,0.06],[0.078,0.0]],16,Math.PI*0.6,Math.PI*0.8),M(c.cape,{op:0.45,ds:1,r:0.1,sheen:1}),0,0,-0.006);cape.castShadow=false;g.add(cape);}
    if(st==='twin'){[-1,1].forEach(function(s){braid(g,[[s*0.036,H-0.005,0.0],[s*0.04,H-0.04,0.012],[s*0.034,H-0.08,0.026],[s*0.03,H-0.12,0.03]],0.0095,hair,13);});
      var cape2=mesh(lathe([[0.024,0.272],[0.036,0.25],[0.044,0.2],[0.052,0.14]],16,Math.PI*0.55,Math.PI*0.9),M(c.cape,{ds:1}),0,0,-0.004);g.add(cape2);
      g.add(mesh(new T.CylinderGeometry(0.028,0.03,0.012,16,1,true),M(c.cape,{ds:1}),0,0.27,0));}
    if(c.cape&&st==='twin'){}
    g.traverse(function(o){if(o.isMesh)o.castShadow=true;});
    return mergeDoll(g);}
  // bake each doll's many small parts into a few meshes (one per material type) to keep draw calls low on phones
  function mergeDoll(g){g.updateMatrixWorld(true);var buckets={},keep=[];
    g.children.slice().forEach(function(m){if(!m.isMesh)return;var mt=m.material;if(mt.map||mt.transparent){keep.push(m);return;}
      var key=(mt.metalness>0.5?'metal':'std');var b=buckets[key]||(buckets[key]={pos:[],nor:[],col:[],mat:mt});
      var geo=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();geo.applyMatrix4(m.matrix);
      var P=geo.attributes.position,N=geo.attributes.normal,C=geo.attributes.color,base=mt.color;
      for(var i=0;i<P.count;i++){b.pos.push(P.getX(i),P.getY(i),P.getZ(i));b.nor.push(N.getX(i),N.getY(i),N.getZ(i));
        if(C&&mt.vertexColors)b.col.push(C.getX(i)*base.r,C.getY(i)*base.g,C.getZ(i)*base.b);else b.col.push(base.r,base.g,base.b);}
      g.remove(m);});
    Object.keys(buckets).forEach(function(k){var b=buckets[k],geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(b.pos,3));
      geo.setAttribute('normal',new T.Float32BufferAttribute(b.nor,3));geo.setAttribute('color',new T.Float32BufferAttribute(b.col,3));
      var mat=k==='metal'?M(0xffffff,{vc:1,metal:0.9,r:0.25}):M(0xffffff,{vc:1,r:0.36,cc:0.85});var mm=new T.Mesh(geo,mat);mm.castShadow=true;g.add(mm);});
    return g;}
  // ---- ball texture: marbled blue + excited face decal (orthographic projection so it isn't stretched)
  var faceImg=new Image();faceImg.src='img/f_excited.jpg';
  var ballCanvas=document.createElement('canvas');ballCanvas.width=1024;ballCanvas.height=512;
  var ballTex=new T.CanvasTexture(ballCanvas);ballTex.colorSpace=T.SRGBColorSpace;ballTex.anisotropy=4;
  var ballCanvasP=document.createElement('canvas');ballCanvasP.width=1024;ballCanvasP.height=512;var ballTexP=new T.CanvasTexture(ballCanvasP);ballTexP.colorSpace=T.SRGBColorSpace;ballTexP.anisotropy=4;var ballFace=true;
  // v17: ten selectable ball designs, painted from one colour function (same face decal as before). Style 0 is the original Ice Blue swirl,
  // pixel-for-pixel. Only the texture (and roughness/metalness uniforms) change, so switching never compiles a shader.
  function n3(x,y,z){var s=Math.sin(x*1.7+Math.sin(y*2.3+z*1.1)*1.5)+Math.sin(y*2.9+Math.sin(z*1.9+x*0.7)*1.7)+Math.sin(z*2.1+Math.sin(x*2.7+y*1.3)*1.3);return s/3;}
  function hsh(x,y,z){var h=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return h-Math.floor(h);}
  function glit(dx,dy,dz,sc,th){var qx=Math.floor(dx*sc),qy=Math.floor(dy*sc),qz=Math.floor(dz*sc);return hsh(qx,qy,qz)>th?hsh(qz,qx,qy):0;}
  var FLAKES=(function(){var R=rnd(5),a=[];for(var k=0;k<26;k++){var u=R()*2-1,ph=R()*6.283,q=Math.sqrt(1-u*u);a.push([q*Math.cos(ph),u,q*Math.sin(ph),0.12+R()*0.1]);}return a;})();
  function hsv(h,s,v){h=(h%1+1)%1*6;var i=Math.floor(h),f=h-i,p=v*(1-s),q=v*(1-s*f),t=v*(1-s*(1-f));var c=[[v,t,p],[q,v,p],[p,v,t],[p,q,v],[t,p,v],[v,p,q]][i%6];return [c[0]*255,c[1]*255,c[2]*255];}
  // ---- v24: eight themed kid balls (ids 11-18). Each is a 1024x512 equirectangular "sticker sheet" painted once with plain canvas shapes
  // (no emoji fonts, no images, no Math.random: seeded rnd), sampled by direction in ballRGB, plus three finger holes like the Strike Zone ball.
  var SHEETS={},SW=1024,SH=512;
  function sheetOf(st){if(SHEETS[st])return SHEETS[st];var cv=document.createElement('canvas');cv.width=SW;cv.height=SH;var g=cv.getContext('2d');
    try{SHEET_PAINT[st-11](g);}catch(e){g.fillStyle='#888';g.fillRect(0,0,SW,SH);}return (SHEETS[st]=g.getImageData(0,0,SW,SH).data);}
  function sheetRGB(st,dx,dy,dz,out){var S=sheetOf(st),ph=Math.atan2(dz,-dx);if(ph<0)ph+=Math.PI*2;var x=Math.min(SW-1,(ph/(Math.PI*2)*SW)|0),
      y=Math.min(SH-1,Math.max(0,(Math.acos(Math.max(-1,Math.min(1,dy)))/Math.PI*SH)|0)),o=(y*SW+x)*4;out[0]=S[o];out[1]=S[o+1];out[2]=S[o+2];
    for(var k=0;k<3;k++){var hx=SZH[k],hd=dx*hx[0]+dy*hx[1]+dz*hx[2];if(hd>0.9962){out[0]=18;out[1]=16;out[2]=22;}else if(hd>0.9945){out[0]*=0.45;out[1]*=0.45;out[2]*=0.45;}}}
  // stamp(g,lonDeg,latDeg,size,fn): draw fn at that spot, widened by 1/cos(lat) so it looks round on the ball, wrapped around the seam
  function stamp(g,lon,lat,s,fn,rot){var x=((lon%360)+360)%360/360*SW,y=(90-lat)/180*SH,k=1/Math.max(0.35,Math.cos(lat*Math.PI/180));
    [x-SW,x,x+SW].forEach(function(xx){if(xx<-s*k*1.6||xx>SW+s*k*1.6)return;g.save();g.translate(xx,y);g.scale(k,1);if(rot)g.rotate(rot);fn(g,s);g.restore();});}
  function rows(g,R,list,size,fn){var lats=[-42,-14,14,42],n=[5,7,7,5];lats.forEach(function(lat,ri){for(var i=0;i<n[ri];i++){var lon=i*360/n[ri]+ri*23+R()*14;
      fn(g,lon,lat+(R()-0.5)*8,size*(0.9+R()*0.2),list[(i+ri)%list.length],R);}});}
  function bg(g,c0,c1){var gr=g.createLinearGradient(0,0,0,SH);gr.addColorStop(0,c0);gr.addColorStop(1,c1);g.fillStyle=gr;g.fillRect(0,0,SW,SH);}
  function dots(g,R,n,cols,r0,r1){for(var i=0;i<n;i++){var lat=(R()*2-1)*70,lon=R()*360,r=r0+R()*(r1-r0),c=cols[i%cols.length];stamp(g,lon,lat,r,function(g,s){g.fillStyle=c;g.beginPath();g.arc(0,0,s,0,7);g.fill();});}}
  function ell(g,x,y,rx,ry,c,a){g.fillStyle=c;g.beginPath();g.ellipse(x,y,rx,ry,a||0,0,7);g.fill();}
  function star(g,x,y,r,c,n){n=n||5;g.fillStyle=c;g.beginPath();for(var i=0;i<n*2;i++){var a=i*Math.PI/n-Math.PI/2,rr=i%2?r*0.45:r;g.lineTo(x+Math.cos(a)*rr,y+Math.sin(a)*rr);}g.closePath();g.fill();}
  function heart(g,x,y,r,c){g.fillStyle=c;g.beginPath();g.moveTo(x,y+r*0.9);g.bezierCurveTo(x-r*1.4,y-r*0.1,x-r*0.6,y-r*1.1,x,y-r*0.35);g.bezierCurveTo(x+r*0.6,y-r*1.1,x+r*1.4,y-r*0.1,x,y+r*0.9);g.fill();}
  function poly(g,pts,c){g.fillStyle=c;g.beginPath();pts.forEach(function(p){g.lineTo(p[0],p[1]);});g.closePath();g.fill();}
  function eye(g,x,y,r){ell(g,x,y,r,r,'#fff');ell(g,x+r*0.2,y,r*0.55,r*0.6,'#1a1020');ell(g,x+r*0.35,y-r*0.3,r*0.2,r*0.2,'#fff');}
  var SHEET_PAINT=[
   function(g){var R=rnd(111);bg(g,'#8fe36b','#3fae4a');dots(g,R,70,['rgba(255,255,255,.18)','rgba(20,90,30,.25)'],6,16);                 // 11 Dino Stomp
     rows(g,R,['#ff8a2a','#9b5cff','#19c3c3','#ffd23a'],34,function(g,lon,lat,s,c,R){stamp(g,lon,lat,s,function(g,s){var sp=c==='#ffd23a'?'#ff5a8a':'#ffe25a';
       for(var i=0;i<4;i++)poly(g,[[-s*0.6+i*s*0.32,-s*0.28],[-s*0.44+i*s*0.32,-s*0.62],[-s*0.28+i*s*0.32,-s*0.3]],sp);
       poly(g,[[-s*0.7,0],[-s*1.35,s*0.25],[-s*0.6,s*0.3]],c);ell(g,0,0,s*0.75,s*0.42,c);g.fillStyle=c;g.fillRect(s*0.35,-s*0.75,s*0.3,s*0.7);ell(g,s*0.68,-s*0.78,s*0.38,s*0.26,c);
       g.fillRect(-s*0.45,s*0.2,s*0.22,s*0.45);g.fillRect(s*0.2,s*0.2,s*0.22,s*0.45);ell(g,-s*0.1,s*0.08,s*0.45,s*0.22,'rgba(255,255,255,.28)');eye(g,s*0.78,-s*0.86,s*0.11);
       g.strokeStyle='#5a2a10';g.lineWidth=s*0.05;g.beginPath();g.arc(s*0.82,-s*0.72,s*0.14,0.2,1.3);g.stroke();});
       stamp(g,lon+28,lat-14,s*0.3,function(g,s){ell(g,0,0,s*0.7,s,'rgba(40,90,30,.45)');for(var t=-1;t<=1;t++)ell(g,t*s*0.6,-s*1.1,s*0.25,s*0.3,'rgba(40,90,30,.45)');});});},
   function(g){var R=rnd(222);bg(g,'#ff3b3b','#c4121f');var y0=SH*0.46,cs=SH*0.04;for(var x=0;x<SW;x+=cs)for(var r=0;r<2;r++){g.fillStyle=((x/cs+r)&1)?'#111':'#fff';g.fillRect(x,y0+r*cs,cs,cs);} // 12 Race Car
     dots(g,R,40,['rgba(255,255,255,.25)'],3,7);
     [-40,-22,22,40].forEach(function(lat,ri){var n=ri%3?6:5;for(var i=0;i<n;i++){var lon=i*360/n+ri*31,c=['#ffd400','#1e88ff','#22c55e','#ff8ad8','#ffffff'][(i+ri)%5];
       stamp(g,lon,lat,30,function(g,s){g.fillStyle=c;g.beginPath();g.roundRect?g.roundRect(-s,-s*0.15,s*2,s*0.5,s*0.18):g.rect(-s,-s*0.15,s*2,s*0.5);g.fill();
         poly(g,[[-s*0.45,-s*0.15],[-s*0.2,-s*0.55],[s*0.35,-s*0.55],[s*0.6,-s*0.15]],c);poly(g,[[-s*0.3,-s*0.18],[-s*0.12,-s*0.46],[s*0.28,-s*0.46],[s*0.45,-s*0.18]],'#bfefff');
         ell(g,-s*0.55,s*0.38,s*0.27,s*0.27,'#222');ell(g,s*0.55,s*0.38,s*0.27,s*0.27,'#222');ell(g,-s*0.55,s*0.38,s*0.11,s*0.11,'#ddd');ell(g,s*0.55,s*0.38,s*0.11,s*0.11,'#ddd');
         ell(g,s*0.05,s*0.1,s*0.2,s*0.2,'#fff');g.fillStyle='#111';g.font='bold '+(s*0.3)+'px Arial';g.textAlign='center';g.textBaseline='middle';g.fillText(String((i+ri)%9+1),s*0.05,s*0.11);
         g.fillStyle='rgba(255,255,255,.7)';for(var k=0;k<3;k++)g.fillRect(-s*1.5,-s*0.05+k*s*0.16,s*0.38,s*0.06);});}});},
   function(g){var R=rnd(333);bg(g,'#ffd6f5','#c9b6ff');dots(g,R,90,['#fff7a8','#ffffff','#ff9ee3','#a8f0ff'],2,5);                         // 13 Unicorn
     rows(g,R,['#ff6fae','#9b7bff','#3fd6ff','#ffb84a'],32,function(g,lon,lat,s,c,R){stamp(g,lon,lat,s,function(g,s){var mane=['#ff5f9e','#ffb02e','#ffe94a','#5ee36a','#4ab8ff','#a878ff'];
       for(var i=0;i<6;i++)ell(g,-s*0.42,-s*0.55+i*s*0.2,s*0.26,s*0.15,mane[i]);ell(g,0,-s*0.1,s*0.5,s*0.55,'#ffffff');ell(g,s*0.4,s*0.32,s*0.36,s*0.26,'#ffffff');
       ell(g,s*0.55,s*0.36,s*0.05,s*0.05,'#e78cc0');poly(g,[[s*0.05,-s*0.6],[s*0.3,-s*1.25],[s*0.28,-s*0.55]],'#ffd23a');g.strokeStyle='#e7a400';g.lineWidth=s*0.04;
       for(var k=1;k<4;k++){g.beginPath();g.moveTo(s*(0.08+k*0.05),-s*(0.62+k*0.14));g.lineTo(s*(0.27+k*0.005),-s*(0.6+k*0.16));g.stroke();}
       poly(g,[[-s*0.15,-s*0.55],[-s*0.05,-s*0.9],[s*0.05,-s*0.55]],'#ffffff');eye(g,s*0.1,-s*0.15,s*0.11);ell(g,s*0.15,s*0.08,s*0.1,s*0.06,'#ffb3d6');});
       stamp(g,lon+30,lat+10,s*0.35,function(g,s){(R()>0.5?heart:star)(g,0,0,s,c);});});},
   function(g){var R=rnd(444);bg(g,'#14204f','#070b26');dots(g,R,160,['#ffffff','#fff3a8','#a8d8ff'],1,3.4);                                // 14 Space Rocket
     [[-30,'#ff9a3c',30,1],[40,'#4ad1ff',22,0],[-5,'#c48cff',26,1],[25,'#7cf06a',18,0],[-45,'#ffd23a',20,0]].forEach(function(p,i){stamp(g,i*72+40,p[0],p[2],function(g,s){
       ell(g,0,0,s,s,p[1]);ell(g,-s*0.3,-s*0.3,s*0.35,s*0.3,'rgba(255,255,255,.35)');ell(g,s*0.3,s*0.25,s*0.2,s*0.16,'rgba(0,0,0,.18)');if(p[3]){g.strokeStyle='#ffe9b0';g.lineWidth=s*0.16;g.beginPath();g.ellipse(0,0,s*1.6,s*0.4,-0.35,0,7);g.stroke();ell(g,0,-s*0.12,s*0.96,s*0.6,p[1]);}});});
     for(var i=0;i<7;i++){var lat=[10,-22,40,-40,22,-8,0][i];stamp(g,i*51+10,lat,30,function(g,s){poly(g,[[-s*0.25,s*0.55],[-s*0.6,s*0.95],[-s*0.25,s*0.85]],'#ff3b5c');poly(g,[[s*0.25,s*0.55],[s*0.6,s*0.95],[s*0.25,s*0.85]],'#ff3b5c');
       ell(g,0,s*1.0,s*0.18,s*0.35,'#ffb02e');ell(g,0,s*0.95,s*0.09,s*0.2,'#fff3a0');ell(g,0,0,s*0.32,s*0.9,'#f4f6ff');poly(g,[[-s*0.3,-s*0.4],[0,-s*1.05],[s*0.3,-s*0.4]],'#ff3b5c');
       ell(g,0,-s*0.05,s*0.15,s*0.15,'#3a7bff');ell(g,-s*0.04,-s*0.09,s*0.05,s*0.05,'#bfe4ff');},0.5);}
     for(i=0;i<12;i++)stamp(g,R()*360,(R()*2-1)*55,10,function(g,s){star(g,0,0,s,'#fff3a0');});},
   function(g){var R=rnd(555);bg(g,'#59c8ff','#0a5fb4');g.strokeStyle='rgba(255,255,255,.35)';g.lineWidth=4;for(var y=40;y<SH;y+=56){g.beginPath();for(var x=0;x<=SW;x+=8)g.lineTo(x,y+Math.sin(x/30)*6);g.stroke();} // 15 Shark Bite
     dots(g,R,60,['rgba(255,255,255,.5)'],2,6);
     rows(g,R,['#8a9bb0','#6f86a3','#9aa9bf'],36,function(g,lon,lat,s,c,R){stamp(g,lon,lat,s,function(g,s){poly(g,[[-s*0.8,0],[-s*1.35,-s*0.45],[-s*1.15,0],[-s*1.35,s*0.45]],c);
       poly(g,[[-s*0.1,-s*0.3],[s*0.1,-s*0.85],[s*0.35,-s*0.3]],c);ell(g,0,0,s,s*0.4,c);ell(g,s*0.1,s*0.14,s*0.75,s*0.2,'#f2f6fa');poly(g,[[-s*0.1,s*0.2],[s*0.05,s*0.55],[s*0.25,s*0.25]],c);
       eye(g,s*0.55,-s*0.1,s*0.09);g.fillStyle='#fff';g.strokeStyle='#3a2a3a';g.lineWidth=s*0.03;g.beginPath();g.moveTo(s*0.38,s*0.14);for(var k=0;k<5;k++){g.lineTo(s*(0.43+k*0.09),s*0.24);g.lineTo(s*(0.47+k*0.09),s*0.14);}g.closePath();g.fill();g.stroke();
       for(var b=0;b<3;b++)ell(g,s*(1.1+b*0.12),-s*(0.3+b*0.3),s*(0.06+b*0.03),s*(0.06+b*0.03),'rgba(255,255,255,.65)');});});},
   function(g){var R=rnd(666);bg(g,'#9fe3ff','#4fb8ff');dots(g,R,50,['rgba(255,255,255,.6)'],2,5);                                          // 16 Rainbow
     var band=['#ff3b3b','#ff9a2e','#ffe23a','#4ed964','#3aa8ff','#5b5bff','#b05bff'];
     rows(g,R,[0],34,function(g,lon,lat,s,c,R){stamp(g,lon,lat,s,function(g,s){for(var i=0;i<7;i++){g.strokeStyle=band[i];g.lineWidth=s*0.13;g.beginPath();g.arc(0,s*0.3,s*(1.05-i*0.13),Math.PI,0);g.stroke();}
       [-1,1].forEach(function(sd){ell(g,sd*s*0.85,s*0.35,s*0.32,s*0.22,'#fff');ell(g,sd*s*0.62,s*0.4,s*0.25,s*0.18,'#fff');ell(g,sd*s*1.08,s*0.42,s*0.22,s*0.16,'#fff');});});
       stamp(g,lon+30,lat-12,s*0.3,function(g,s){heart(g,0,0,s,band[(R()*7)|0]);});});},
   function(g){var R=rnd(777);bg(g,'#ffc2e2','#ff8fc8');for(var i=0;i<260;i++){var x=R()*SW,y=R()*SH,a=R()*3;g.save();g.translate(x,y);g.rotate(a);g.fillStyle=['#fff','#ffe23a','#5be0ff','#7ef06a','#b07bff'][i%5];g.fillRect(-5,-1.6,10,3.2);g.restore();} // 17 Candy Land
     rows(g,R,['lolli','wrap','donut'],30,function(g,lon,lat,s,c,R){var col=['#ff3b7a','#ffb02e','#3ac8ff','#7ad957','#a970ff'][(R()*5)|0];stamp(g,lon,lat,s,function(g,s){
       if(c==='lolli'){g.fillStyle='#fff';g.fillRect(-s*0.07,s*0.3,s*0.14,s*0.95);ell(g,0,0,s*0.62,s*0.62,col);g.strokeStyle='#fff';g.lineWidth=s*0.12;g.beginPath();for(var a=0;a<12;a+=0.25)g.lineTo(Math.cos(a)*a*s*0.045,Math.sin(a)*a*s*0.045);g.stroke();}
       else if(c==='wrap'){poly(g,[[-s*0.5,0],[-s*1.05,-s*0.42],[-s*1.05,s*0.42]],col);poly(g,[[s*0.5,0],[s*1.05,-s*0.42],[s*1.05,s*0.42]],col);ell(g,0,0,s*0.58,s*0.45,col);
         g.strokeStyle='rgba(255,255,255,.85)';g.lineWidth=s*0.1;for(var k=-1;k<=1;k++){g.beginPath();g.moveTo(k*s*0.22-s*0.12,-s*0.4);g.lineTo(k*s*0.22+s*0.12,s*0.4);g.stroke();}}
       else{ell(g,0,0,s*0.7,s*0.7,'#d99a55');ell(g,0,-s*0.05,s*0.62,s*0.6,col);ell(g,0,0,s*0.22,s*0.22,'#ff8fc8');for(var j=0;j<10;j++){var aa=j*0.63,rr=s*0.42;g.fillStyle=j%2?'#fff':'#ffe23a';g.fillRect(Math.cos(aa)*rr-3,Math.sin(aa)*rr-1.5,6,3);}}
       ell(g,-s*0.2,-s*0.22,s*0.14,s*0.09,'rgba(255,255,255,.55)');});});},
   function(g){var R=rnd(888);bg(g,'#fff1b8','#ffd27a');                                                                                     // 18 Puppy Pals
     for(var i=0;i<40;i++)stamp(g,R()*360,(R()*2-1)*62,9,function(g,s){var c='rgba(150,90,40,.28)';ell(g,0,s*0.3,s*0.6,s*0.5,c);for(var t=0;t<4;t++)ell(g,(t-1.5)*s*0.42,-s*0.5+Math.abs(t-1.5)*s*0.18,s*0.2,s*0.24,c);},R()*2);
     rows(g,R,[['#c98a4b','#6b3d1e'],['#ffffff','#3b2a20'],['#e8c07a','#a0612b'],['#7a5a48','#2e1d14']],32,function(g,lon,lat,s,c,R){stamp(g,lon,lat,s,function(g,s){
       ell(g,-s*0.62,-s*0.05,s*0.28,s*0.55,c[1],0.35);ell(g,s*0.62,-s*0.05,s*0.28,s*0.55,c[1],-0.35);ell(g,0,0,s*0.68,s*0.62,c[0]);if(c[0]==='#ffffff')ell(g,-s*0.28,-s*0.22,s*0.2,s*0.2,'#3b2a20');
       ell(g,0,s*0.28,s*0.36,s*0.26,'#fff3e0');eye(g,-s*0.24,-s*0.1,s*0.11);eye(g,s*0.24,-s*0.1,s*0.11);ell(g,0,s*0.17,s*0.13,s*0.09,'#2a1a14');
       ell(g,0,s*0.47,s*0.1,s*0.13,'#ff6f8f');g.strokeStyle='#2a1a14';g.lineWidth=s*0.04;g.beginPath();g.arc(-s*0.09,s*0.3,s*0.09,0.2,2.9);g.stroke();g.beginPath();g.arc(s*0.09,s*0.3,s*0.09,0.2,2.9);g.stroke();
       heart(g,s*0.7,-s*0.65,s*0.14,'#ff5f8f');});});}];
  function ballRGB(st,dx,dy,dz,out){var t,t2,v,r,g,b,k;
    if(st>=11&&st<=18){sheetRGB(st,dx,dy,dz,out);return;}
    if(st===0){t=n3(dx*2.2,dy*2.2,dz*2.2);t2=n3(dx*5+3,dy*5,dz*5-2)*0.5;v=Math.abs(Math.sin((t+t2)*4.2));r=10+v*30+(1-v)*8;g=30+v*70;b=95+v*130;if(v>0.93){r+=120;g+=120;b+=80;}}
    else if(st===1){t=n3(dx*2,dy*2,dz*2);v=0.5+0.5*Math.sin(t*5);r=235+v*20;g=90+v*80;b=170+v*60;k=glit(dx,dy,dz,90,0.9);r+=k*120;g+=k*140;b+=k*120;}           // Pink Sparkle
    else if(st===2){t=n3(dx*1.6,dy*1.6,dz*1.6);t2=n3(dx*4-1,dy*4+2,dz*4);v=Math.max(0,Math.sin((t+t2*0.6)*3));r=25+v*150;g=8+v*30;b=60+v*150;var c2=Math.max(0,t2);b+=c2*90;g+=c2*40;
      k=glit(dx,dy,dz,140,0.985);r+=k*255;g+=k*255;b+=k*255;}                                                                                                     // Purple Galaxy
    else if(st===3){t=n3(dx*2.5,dy*2.5,dz*2.5);v=0.5+0.5*Math.sin(t*6+dy*3);r=200+v*55;g=150+v*70;b=30+v*50;var eq=Math.abs(dy);
      if(eq<0.06){var a=Math.atan2(dz,dx)*12;var jw=Math.abs(Math.sin(a));if(jw<0.35){r=230;g=20;b=70;}else{r=255;g=235;b=140;}}else if(eq<0.09){r=150;g=95;b=10;}
      k=glit(dx,dy,dz,110,0.93);r+=k*60;g+=k*60;b+=k*60;}                                                                                                         // Gold Crown
    else if(st===4){t=n3(dx*1.8,dy*1.8,dz*1.8);var c=hsv(dy*0.45+t*0.35+0.5,0.75,1);r=c[0];g=c[1];b=c[2];k=glit(dx,dy,dz,100,0.95);r+=k*80;g+=k*80;b+=k*80;}     // Rainbow
    else if(st===5){r=120;g=225;b=195;t=n3(dx*3,dy*3,dz*3);r+=t*20;g+=t*15;b+=t*20;for(k=0;k<FLAKES.length;k++){var f=FLAKES[k],dd=dx*f[0]+dy*f[1]+dz*f[2];if(dd<0.9)continue;
        var ex=dx-f[0]*dd,ey=dy-f[1]*dd,ez=dz-f[2]*dd,rr=Math.sqrt(ex*ex+ey*ey+ez*ez)/f[3];if(rr>1)continue;var e1x=f[2],e1z=-f[0],el=Math.hypot(e1x,e1z)||1;e1x/=el;e1z/=el;
        var e2x=f[1]*e1z,e2y=f[2]*e1x-f[0]*e1z,e2z=-f[1]*e1x,pu=ex*e1x+ez*e1z,pv=ex*e2x+ey*e2y+ez*e2z;
        var ang=Math.atan2(pv,pu),arm=Math.abs(Math.sin(ang*3))*rr;if(arm<0.09||(rr>0.45&&rr<0.6&&Math.abs(Math.sin(ang*3+1.57))*rr<0.12)||rr<0.12){r=250;g=255;b=255;}}}  // Mint Snowflake
    else if(st===6){t=n3(dx*2.4,dy*2.4,dz*2.4);v=0.5+0.5*Math.sin(t*4);r=150+v*80;g=5+v*20;b=25+v*25;k=glit(dx,dy,dz,120,0.86);r+=k*110;g+=k*70;b+=k*80;}        // Ruby Red glitter
    else if(st===7){t=n3(dx*1.5,dy*1.5,dz*1.5);r=8+t*8;g=14+t*10;b=48+t*30;k=glit(dx,dy,dz,160,0.975);r+=k*240;g+=k*240;b+=k*220;
      for(var s2=0;s2<8;s2++){var f2=FLAKES[s2*3],d2=dx*f2[0]+dy*f2[1]+dz*f2[2];if(d2>0.997){var w2=(d2-0.997)/0.003;r+=w2*255;g+=w2*235;b+=w2*150;}}}            // Midnight Starry
    else if(st===8){t=n3(dx*2,dy*2,dz*2);var w=Math.sin(dy*16+Math.sin(Math.atan2(dz,dx)*5)*1.2+t*2.5);r=10+(w*0.5+0.5)*40;g=150+(w*0.5+0.5)*70;b=190+(w*0.5+0.5)*55;
      if(w>0.88){r=235;g=255;b=255;}else if(w>0.75){r+=60;g+=40;b+=30;}}                                                                                           // Aqua Ocean wave
    else if(st===10){ // v22 Strike Zone: glossy black with neon-green swirls (like the launcher icon) + 3 finger holes at the top, barely visible
      t=n3(dx*1.25,dy*1.25+0.4,dz*1.25);t2=n3(dx*2.7+3.1,dy*2.7,dz*2.7-1.3);var sw=Math.sin((dy*1.6+t*2.4+t2*0.8+Math.atan2(dz,dx)*0.3)*3.1),aw=Math.abs(sw);
      var core=Math.max(0,1-aw/0.2),glow=Math.max(0,1-aw/0.62);glow*=glow;core=Math.min(1,core*1.3);r=4+glow*22;g=7+glow*120;b=5+glow*16;r+=core*125;g+=core*130;b+=core*50;
      var dk=Math.max(0,1-Math.abs(sw+0.6)/0.25)*0.6;r*=1-dk;g*=1-dk;b*=1-dk;
      for(k=0;k<3;k++){var hx=SZH[k],hd=dx*hx[0]+dy*hx[1]+dz*hx[2];if(hd>0.9962){r=1;g=2;b=1;}else if(hd>0.9945){r=26;g=34;b=26;}}}
    else{t=n3(dx*2.2,dy*2.2,dz*2.2);t2=n3(dx*6,dy*6+1,dz*6);v=Math.abs(Math.sin((t+t2*0.35)*5));r=225+v*20;g=160+v*30;b=150+v*30;if(v<0.06){r=150;g=90;b=85;}else if(v>0.96){r=255;g=245;b=240;}
      k=glit(dx,dy,dz,110,0.95);r+=k*40;g+=k*40;b+=k*40;}                                                                                                         // Rose Gold marble
    out[0]=r;out[1]=g;out[2]=b;}
  var BALL_FINISH=[[0.18,0],[0.2,0],[0.16,0.15],[0.14,0.55],[0.2,0],[0.24,0],[0.12,0.1],[0.16,0],[0.15,0],[0.13,0.45],[0.1,0.05],[0.2,0],[0.16,0.05],[0.2,0.05],[0.16,0.1],[0.18,0],[0.2,0],[0.16,0],[0.24,0]];
  var BALL_N=19,SZ_BALL=10,SZH=[[-0.14,0.975,-0.17],[0.14,0.975,-0.17],[0,0.99,0.14]].map(function(v){var l=Math.hypot(v[0],v[1],v[2]);return [v[0]/l,v[1]/l,v[2]/l];});
  // v24: the face ball (Icy bowling only) is the picker's chosen ball with the face decal composited on it (same face image, same decal mapping as v21/v23;
  // with the default Strike Zone ball it is pixel-identical to v23). The plain ball (every other background, all modes, all of Mini Golf) is the picker's choice, default Strike Zone.
  var ballStyle=SZ_BALL;try{var bs0=localStorage.getItem('strikeZoneBall');if(bs0!==null&&bs0!==''&&/^\d{1,2}$/.test(bs0)&&+bs0>=0&&+bs0<BALL_N)ballStyle=+bs0;}catch(e){}   // v24: unknown / bad saved id -> default Strike Zone
  function faceData(){if(!(faceImg.complete&&faceImg.naturalWidth))return null;var fc=document.createElement('canvas');fc.width=fc.height=256;var fg=fc.getContext('2d');fg.drawImage(faceImg,0,0,256,256);return fg.getImageData(0,0,256,256).data;}
  var FD=null,cone=Math.sin(0.78); // decal half-angle ~45deg
  function decal(dx,dy,dz,out){if(dz<=0.55)return;var fx=dx/cone,fy=-dy/cone,rr=Math.sqrt(fx*fx+fy*fy);
    if(rr<1&&FD){var sx=Math.min(255,Math.max(0,((fx+1)/2*256)|0)),sy=Math.min(255,Math.max(0,((fy+1)/2*256)|0)),so=(sy*256+sx)*4;out[0]=FD[so];out[1]=FD[so+1];out[2]=FD[so+2];}
    else if(rr<1.11){out[0]=255;out[1]=200;out[2]=235;if(rr>1.06){out[0]=233;out[1]=30;out[2]=140;}}}
  function paintBall(){var g=ballCanvas.getContext('2d'),W=1024,H=512,id=g.createImageData(W,H),d=id.data,c=[0,0,0];FD=faceData();var gp=ballCanvasP.getContext('2d'),idp=gp.createImageData(W,H),dp=idp.data;
    for(var y=0;y<H;y++){var th=y/H*Math.PI,st=Math.sin(th),ct=Math.cos(th);
      for(var x=0;x<W;x++){var ph=x/W*Math.PI*2,dx=-Math.cos(ph)*st,dy=ct,dz=Math.sin(ph)*st;ballRGB(ballStyle,dx,dy,dz,c);var o=(y*W+x)*4;
        dp[o]=Math.min(255,c[0]);dp[o+1]=Math.min(255,c[1]);dp[o+2]=Math.min(255,c[2]);dp[o+3]=255;decal(dx,dy,dz,c);
        d[o]=Math.min(255,c[0]);d[o+1]=Math.min(255,c[1]);d[o+2]=Math.min(255,c[2]);d[o+3]=255;}}
    g.putImageData(id,0,0);ballTex.needsUpdate=true;gp.putImageData(idp,0,0);ballTexP.needsUpdate=true;if(typeof ballMat!=='undefined')ballFinish();}
  function ballFinish(){var f=BALL_FINISH[ballStyle];ballMat.roughness=f[0];ballMat.metalness=f[1];}
  // picker thumbnail: a lit sphere seen from the face side, turned a little so the pattern shows (rot = extra turn for the spinning preview)
  function ballThumb(st,cv,rot){if(!FD&&!(faceImg.complete&&faceImg.naturalWidth)){faceImg.addEventListener('load',function(){FD=null;ballThumb(st,cv,rot);});}var S=cv.width,g=cv.getContext('2d'),id=g.createImageData(S,S),d=id.data,c=[0,0,0],a=0.55+(rot||0),ca=Math.cos(a),sa=Math.sin(a);if(!FD)FD=faceData();
    for(var y=0;y<S;y++)for(var x=0;x<S;x++){var u=(x+0.5)/S*2-1,v=1-(y+0.5)/S*2,q=1-u*u-v*v,o=(y*S+x)*4;if(q<=0){d[o+3]=0;continue;}var w=Math.sqrt(q);
      var dx=u*ca+w*sa,dz=-u*sa+w*ca;ballRGB(st,dx,v,dz,c);var L=0.55+0.45*Math.max(0,u*-0.45+v*0.55+w*0.7),sp=Math.pow(Math.max(0,-u*0.35+v*0.5+w*0.79),40)*170;
      var edge=Math.min(1,(1-Math.sqrt(u*u+v*v))*S*0.5);d[o]=Math.min(255,c[0]*L+sp);d[o+1]=Math.min(255,c[1]*L+sp);d[o+2]=Math.min(255,c[2]*L+sp);d[o+3]=255*edge;}
    g.putImageData(id,0,0);}
  paintBall();faceImg.onload=paintBall;
  var ballMat=new T.MeshPhysicalMaterial({map:ballTex,roughness:BALL_FINISH[SZ_BALL][0],metalness:BALL_FINISH[SZ_BALL][1],clearcoat:1,clearcoatRoughness:0.03,envMapIntensity:1.2});
  function setBallFace(on){on=!!on;if(on===ballFace&&ballMat.map)return;ballFace=on;ballMat.map=on?ballTex:ballTexP;ballFinish();if(renderer.initTexture)renderer.initTexture(ballMat.map);}
  var ballGeo=new T.SphereGeometry(BALL_R,64,40);
  // ---- lanes
  var lanes=[];for(var li=-2;li<=2;li++)lanes.push(buildLane(li*LANE_PITCH,li===0));
  // v19 100 Pins wide lane (hidden in the other modes). Same builder with the half-width swapped for HW100 during the build only.
  var DW=HW100-LANE_HW,WK=HW100/LANE_HW,LHW0=LANE_HW;LANE_HW=HW100;var wideLane=buildLane(0,true);LANE_HW=LHW0;wideLane.visible=false;
  var blankMaskTex=canvasTex(256,128,function(g,w,h){var gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#123d72');gr.addColorStop(1,'#0b2148');g.fillStyle=gr;g.fillRect(0,0,w,h);var fr=rnd(93);for(var si=0;si<20;si++){g.fillStyle='rgba(220,250,255,'+(0.25+fr()*0.6)+')';var sx=fr()*w,sy=fr()*h,sr=0.6+fr()*1.8;g.fillRect(sx-sr,sy-sr,sr*2,sr*2);}
    g.fillStyle='#bff6ff';g.fillRect(0,h-6,w,6);g.fillRect(0,0,w,4);g.fillStyle='#ff7ac8';g.fillRect(0,h-9,w,3);});
  wideLane.traverse(function(o){if(!o.isMesh)return;
    if(o.material===laneMat){var uv=o.geometry.attributes.uv;for(var ui=0;ui<uv.count;ui++)uv.setX(ui,0.5+(uv.getX(ui)-0.5)*WK);uv.needsUpdate=true;} // tile, don't stretch
    if(o.material===maskMat&&!o.userData.w19){var sw=LHW0*2+GUT*2+0.32,tw=HW100*2+GUT*2+0.32;o.geometry.dispose();o.geometry=new T.PlaneGeometry(sw,0.55);o.userData.w19=1; // sign keeps its size
      [-1,1].forEach(function(sd){var f=new T.Mesh(new T.PlaneGeometry((tw-sw)/2+0.002,0.55),new T.MeshBasicMaterial({map:blankMaskTex}));f.position.set(o.position.x+sd*(sw+tw)/4,o.position.y,o.position.z);f.userData.w19=1;o.parent.add(f);});}});
  scene.updateMatrixWorld(true);
  var nbBase=[];
  var pinGeoLo=new T.LatheGeometry(curve.getPoints(16),12);var pinColLo=[],pal=pinGeoLo.attributes.position;for(var ii=0;ii<pal.count;ii++){var yy2=pal.getY(ii),rd=(yy2>0.25&&yy2<0.292);pinColLo.push(rd?0.75:0.96,rd?0.03:0.95,rd?0.06:0.93);}pinGeoLo.setAttribute('color',new T.Float32BufferAttribute(pinColLo,3));
  // neighbour pins (static)
  var nbPins=new T.InstancedMesh(pinGeoLo,pinMat,40),nbO=new T.Object3D(),nbI=0;nbPins.castShadow=false; // v15: 40 static neighbour pins in 1 draw call
  for(var li2=-2;li2<=2;li2++){if(!li2)continue;SPOTS.forEach(function(s){nbO.position.set(li2*LANE_PITCH+s.x,0,s.z);nbO.rotation.y=Math.random()*6;nbO.updateMatrix();nbBase.push([li2<0?-1:1,nbO.matrix.clone()]);nbPins.setMatrixAt(nbI++,nbO.matrix);});}
  nbPins.instanceMatrix.needsUpdate=true;nbPins.computeBoundingSphere&&nbPins.computeBoundingSphere();scene.add(nbPins);
  var backTex=canvasTex(512,256,function(g,w,h){var gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#061226');gr.addColorStop(1,'#163a6a');g.fillStyle=gr;g.fillRect(0,0,w,h);
    for(var i=0;i<14;i++){var x=(i+0.5)*w/14,y=h*0.86,rg=g.createRadialGradient(x,y,0,x,y,12);rg.addColorStop(0,'rgba(240,252,255,1)');rg.addColorStop(.35,'rgba(150,225,255,.6)');rg.addColorStop(1,'rgba(120,200,255,0)');g.fillStyle=rg;g.fillRect(x-14,y-14,28,28);}
    var br=rnd(57);for(var j=0;j<90;j++){g.fillStyle='rgba('+(170+br()*85|0)+',235,255,'+(0.2+br()*0.7)+')';var bx=br()*w,by=br()*h*0.7,bs=1+br()*2;g.fillRect(bx,by,bs,bs);}});
  var back=new T.Mesh(new T.PlaneGeometry(16,5),new T.MeshBasicMaterial({map:backTex,fog:false}));back.position.set(0,3.6,PIT_Z-1.2);scene.add(back);
  // ---- themes (backgrounds). To add one: put a JPEG in img/ and add an entry to THEMES (see top of game code).
  var themeObjs={},texLoader=new T.TextureLoader();
  // wide (16:9) theme pictures: one texture shown twice - on the pit back wall right behind the pins (what the player sees while bowling)
  // and as the big wall above the sign (seen in the fly-in). Decoded only when the theme is chosen; freed when another one is picked.
  var PITW=LANE_HW*2+GUT*2+0.3;
  function buildWide(th){var m=new T.Group(),H=th.height||5.6,Wd=H*(th.aspect||16/9),mats=[0,1].map(function(){return new T.MeshBasicMaterial({color:th.bg||0x0b1a3a,fog:false})});
    var big=new T.Mesh(new T.PlaneGeometry(Wd,H),mats[0]);big.position.set(0,(th.bottom||1.25)+H/2,PIT_Z-1.35);m.add(big);
    var ph=PITW/(th.aspect||16/9),pic=new T.Mesh(new T.PlaneGeometry(PITW,ph),mats[1]);pic.position.set(0,ph/2-0.01,PIT_Z-0.885);m.add(pic);
    scene.add(m);
    var im=new Image();im.onload=function(){if(m.userData.dead)return;var tex=new T.Texture(im);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;tex.generateMipmaps=true;tex.needsUpdate=true;
      mats.forEach(function(mt){mt.map=tex;mt.color.set(0xffffff);mt.needsUpdate=true;});try{renderer.initTexture(tex)}catch(e){}m.userData.ready=true;m.userData.tex=tex;};
    im.src=th.backdrop;m.userData.wide=true;m.userData.mats=mats;return m;}
  function dropWide(k){var m=themeObjs[k];if(!m||!m.userData.wide)return;m.userData.dead=true;scene.remove(m);m.children.forEach(function(c){c.geometry.dispose()});if(m.userData.tex)m.userData.tex.dispose();m.userData.mats.forEach(function(mt){mt.dispose()});delete themeObjs[k];}
  function buildBackdrop(th){if(th.wide)return buildWide(th);var c=document.createElement('canvas'),mat=new T.MeshBasicMaterial({color:0x0b1a3a,fog:false});
    var H=th.height||5,Wd=H*(th.aspect||0.666)*3;
    var im=new Image();im.onload=function(){var w=im.width,h=im.height,k=fzLite(th)?0.5:1;c.width=Math.round(w*3*k);c.height=Math.round(h*k);var g=c.getContext('2d');if(k!==1)g.scale(k,k);   // v27: half size on large screens
      // sides: mirrored, blurred and darker copies so the wall is filled without competing with the centre poster
      g.save();g.filter='blur('+(10*k)+'px) brightness(0.55) saturate(0.8)';g.translate(w,0);g.scale(-1,1);g.drawImage(im,-6,-6,w+12,h+12);g.restore();
      g.save();g.filter='blur('+(10*k)+'px) brightness(0.55) saturate(0.8)';g.translate(3*w,0);g.scale(-1,1);g.drawImage(im,-6,-6,w+12,h+12);g.restore();
      g.drawImage(im,w,0);var tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;mat.map=tex;mat.color.set(0xffffff);mat.needsUpdate=true;};
    im.src=th.backdrop;
    var m=new T.Mesh(new T.PlaneGeometry(Wd,H),mat);m.position.set(0,(th.bottom||1.3)+H/2,PIT_Z-1.35);scene.add(m);return m;}
  // v14: the ORIGINAL lane picture (img/lane_icy.jpg = the user's 367x544 Icy 2 attachment, byte-for-byte) TILED along the lane with
  // RepeatWrapping: each copy keeps the photo's own aspect (one copy spans the lane width, 1.066 m x 1.580 m), no filter, no fade, no tint.
  // A ShadowMaterial layer on top keeps the ball/pin shadows; the cartoon ice line-art still sits over it.
  var laneArt={};
  function buildLaneArt(th){if(fzConcept(th))return buildFzLiteArt(th);var z0=th.laneArtNear,z1=th.laneArtFar,len=z0-z1,W=LANE_HW*2,rx=th.laneArtAcross||1;
    var tex=new T.Texture();tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    var m=new T.Mesh(new T.PlaneGeometry(W,len),new T.MeshBasicMaterial({map:tex,toneMapped:false,fog:false,transparent:true,opacity:1,depthWrite:false,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-2}));
    var im=new Image();im.onload=function(){var tileW=W/rx,tileL=tileW*im.naturalHeight/im.naturalWidth;tex.image=im;tex.repeat.set(rx,len/tileL);tex.offset.set(0,0);tex.needsUpdate=true;
      laneArt.info={file:th.laneArt,px:im.naturalWidth+'x'+im.naturalHeight,repeatX:rx,repeatY:+(len/tileL).toFixed(3),tileMeters:[+tileW.toFixed(3),+tileL.toFixed(3)],laneMeters:[+W.toFixed(3),+len.toFixed(3)]};};
    im.src=th.laneArt;
    m.rotation.x=-Math.PI/2;m.position.set(0,0.0015,(z0+z1)/2);m.renderOrder=2;scene.add(m);
    var shd=new T.Mesh(new T.PlaneGeometry(W,len),new T.ShadowMaterial({opacity:0.38,depthWrite:false,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-3}));shd.receiveShadow=true;shd.renderOrder=3;shd.position.set(0,0,0.0004);m.add(shd);
    if(th.ice&&th.iceOverArt){ // cracks/frost/scratches/sparkles drawn over the picture so it still reads as ice; UVs line up with the lane's ice texture
      var dt=canvasTex(512,2048,paintIce(true),true);dt.repeat.set(1,5*len/L);dt.offset.set(0,5*(3-z0)/L);var lt=fzLite(th);if(lt){var dt2=halfTex(dt);dt.dispose();dt=dt2;}
      var ov=new T.Mesh(new T.PlaneGeometry(LANE_HW*2,len),lt?new T.MeshStandardMaterial({map:dt,transparent:true,opacity:0.85,roughness:0.3,envMapIntensity:0.3,depthWrite:false,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-4}):new T.MeshPhysicalMaterial({map:dt,transparent:true,opacity:0.85,roughness:0.3,clearcoat:1,clearcoatRoughness:0.03,envMapIntensity:0.3,depthWrite:false,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-4}));
      ov.rotation.x=-Math.PI/2;ov.position.set(0,0.0022,(z0+z1)/2);ov.renderOrder=4;m.add(ov);ov.rotation.x=0;ov.position.set(0,0,0.0007);}
    return m;}
  // v27 large-screen Icy lane: ONE baked 512x910 JPEG (img/lane_icy_lite.jpg: light-blue ice edge to edge, ice castles at
  // the pin end and the foul-line end, snow, icy in full colour at ~65% in the middle) on one opaque material.
  // No transparent overlay layers, no extra geometry. The picture is laid along the lane so that from the aiming camera
  // (0,0.84,1.6 looking at 0,-0.42,-6.4, fov 52) it shows with its own proportions, foul-line castle at the bottom.
  var FZL_IMG='img/lane_icy_lite.jpg',FZC_IMG='img/lane_icy_classic.jpg';
  // v29 tablet (LARGE) Icy lane: the same single opaque picture, but a power-of-two 512x1024 copy (*_t.jpg, full mip chain), 4x
  // anisotropy instead of 8x (16x on the hidden ice under it), and the picture is drawn BEFORE the ice lane under it (renderOrder -1;
  // its polygon offset already puts it in front), so the GPU depth-rejects the fully covered ice lane instead of shading the lane
  // twice per pixel. Same final pixels. Phones keep v28 exactly; TV never uses this path.
  var FZL_IMG_T='img/lane_icy_lite_t.jpg',FZC_IMG_T='img/lane_icy_classic_t.jpg';
  function buildFzLiteArt(th){var z0=th.laneArtNear,z1=th.laneArtFar,len=z0-z1,W=LANE_HW*2,NS=64;
    var pitch=Math.atan2(0.84+0.42,8),tf=Math.tan(26*Math.PI/180);
    function ndc(z){return -Math.tan(Math.atan2(0.84,1.6-z)-pitch)/tf;}
    var n0=ndc(z0),n1=ndc(z1),geo=new T.PlaneGeometry(W,len,1,NS),pos=geo.attributes.position,uv=geo.attributes.uv;
    for(var i=0;i<pos.count;i++){var z=(z0+z1)/2-pos.getY(i);uv.setY(i,(ndc(z)-n0)/(n1-n0));}uv.needsUpdate=true;
    var tex=new T.Texture();tex.colorSpace=T.SRGBColorSpace;tex.wrapS=T.RepeatWrapping;tex.wrapT=T.ClampToEdgeWrapping;tex.anisotropy=Math.min(LARGE?4:8,renderer.capabilities.getMaxAnisotropy());
    var mat=new T.MeshStandardMaterial({map:tex,emissiveMap:tex,emissive:0xffffff,emissiveIntensity:0.3,roughness:0.42,metalness:0,envMapIntensity:0.3,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-2});
    var im=new Image();im.onload=function(){tex.image=im;tex.needsUpdate=true;laneArt.info={file:im.src.split('/').pop(),px:im.naturalWidth+'x'+im.naturalHeight,lite:true,repeatX:1,repeatY:1,laneMeters:[+W.toFixed(3),+len.toFixed(3)]};};
    im.src=LARGE?(th.id==='icyc'?FZC_IMG_T:FZL_IMG_T):(th.id==='icyc'?FZC_IMG:FZL_IMG);
    var m=new T.Mesh(geo,mat);m.rotation.x=-Math.PI/2;m.position.set(0,0.0015,(z0+z1)/2);m.renderOrder=LARGE?-1:2;m.receiveShadow=true;scene.add(m);
    return m;}
  // ---- v18 themed lane surfaces: wood (same tiled board texture) tinted with the theme colour, plus a soft motif layer.
  // Painted ONCE per theme switch into one 512x2048 canvas (cached; the previous theme's texture is freed). Motifs are drawn at
  // y, y-h and y+h with the same seed so the 1x5 tiling along the lane stays seamless.
  var PI2=Math.PI*2;
  function el(g,x,y,rx,ry,rot,fill){g.beginPath();g.ellipse(x,y,rx,ry,rot||0,0,PI2);g.fillStyle=fill;g.fill();}
  function star4(g,x,y,r,fill){g.beginPath();for(var k=0;k<8;k++){var a=k*Math.PI/4-Math.PI/2,rr=k%2?r*0.3:r;g.lineTo(x+Math.cos(a)*rr,y+Math.sin(a)*rr);}g.closePath();g.fillStyle=fill;g.fill();}
  function star5(g,x,y,r,fill){g.beginPath();for(var k=0;k<10;k++){var a=k*Math.PI/5-Math.PI/2,rr=k%2?r*0.45:r;g.lineTo(x+Math.cos(a)*rr,y+Math.sin(a)*rr);}g.closePath();g.fillStyle=fill;g.fill();}
  function heart(g,x,y,r,fill){g.beginPath();g.moveTo(x,y+r*0.9);g.bezierCurveTo(x-r*1.6,y-r*0.2,x-r*0.6,y-r*1.3,x,y-r*0.4);g.bezierCurveTo(x+r*0.6,y-r*1.3,x+r*1.6,y-r*0.2,x,y+r*0.9);g.fillStyle=fill;g.fill();}
  function wavy(g,x0,y0,len,amp,per,col,lw){g.beginPath();for(var y=0;y<=len;y+=8){var x=x0+Math.sin((y0+y)/per*PI2)*amp;if(y)g.lineTo(x,y0+y);else g.moveTo(x,y0);}g.strokeStyle=col;g.lineWidth=lw;g.stroke();}
  function leaf(g,x,y,len,ang,fill){g.save();g.translate(x,y);g.rotate(ang);g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(len*0.5,-len*0.32,len,0);g.quadraticCurveTo(len*0.5,len*0.32,0,0);g.fillStyle=fill;g.fill();g.restore();}
  function frond(g,x,y,len,ang,col){g.save();g.translate(x,y);g.rotate(ang);g.strokeStyle=col;g.lineWidth=3;g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(len*0.5,-len*0.15,len,0);g.stroke();
    for(var t=0.12;t<0.95;t+=0.11){var px=len*t,py=-len*0.15*4*t*(1-t)*0.5,l=len*0.22*(1-t*0.6);leaf(g,px,py,l,-1.0,col);leaf(g,px,py,l,1.0,col);}g.restore();}
  function spiral(g,x,y,r,col,lw){g.beginPath();for(var a=0;a<PI2*3;a+=0.2){var rr=r*a/(PI2*3);g.lineTo(x+Math.cos(a)*rr,y+Math.sin(a)*rr);}g.strokeStyle=col;g.lineWidth=lw;g.stroke();}
  function dots(g,R,w,h,n,cols,r0,r1){for(var i=0;i<n;i++){g.beginPath();g.arc(R()*w,R()*h,r0+R()*(r1-r0),0,PI2);g.fillStyle=cols[(R()*cols.length)|0];g.fill();}}
  function sprinkles(g,R,w,h,n,cols){for(var i=0;i<n;i++){g.save();g.translate(R()*w,R()*h);g.rotate(R()*6);g.fillStyle=cols[(R()*cols.length)|0];g.fillRect(-7,-2,14,4);g.restore();}}
  var LPAINT={
    rainforest:function(g,w,h,R){for(var i=0;i<16;i++){var rg=g.createRadialGradient(0,0,0,0,0,1);var x=R()*w,y=R()*h,r=50+R()*70;g.save();g.translate(x,y);g.scale(r,r);rg.addColorStop(0,'rgba(60,140,50,.32)');rg.addColorStop(1,'rgba(60,140,50,0)');g.fillStyle=rg;g.fillRect(-1,-1,2,2);g.restore();}
      [26,486].forEach(function(x0){wavy(g,x0,0,h,14,260,'rgba(40,110,40,.75)',5);for(var y=20;y<h;y+=46+R()*30){var xx=x0+Math.sin(y/260*PI2)*14;leaf(g,xx,y,30+R()*14,x0<w/2?-0.4-R()*0.5:Math.PI+0.4+R()*0.5,'rgba(50,150,60,.8)');}});
      for(var f=0;f<10;f++)frond(g,60+R()*(w-120),R()*h,70+R()*50,R()*6,'rgba(40,120,45,.33)');},
    dino:function(g,w,h,R){dots(g,R,w,h,240,['rgba(120,90,50,.25)','rgba(90,70,40,.22)','rgba(255,240,210,.25)'],1,4);
      function foot(x,y,a){g.save();g.translate(x,y);g.rotate(a);el(g,0,10,15,19,0,'rgba(80,50,25,.42)');[-1,0,1].forEach(function(k){el(g,k*15,-16-(k?0:6),6,14,k*0.45,'rgba(80,50,25,.42)');});g.restore();}
      var x=w*0.35,y=h;while(y>0){foot(x+(R()-0.5)*20,y,Math.PI+(R()-0.5)*0.3);x=x<w/2?w*0.65:w*0.35;y-=130;}
      for(var s=0;s<4;s++){spiral(g,40+R()*(w-80),R()*h,30+R()*16,'rgba(110,80,50,.4)',4);}},
    racing:function(g,w,h,R){dots(g,R,w,h,1400,['rgba(255,255,255,.18)','rgba(0,0,0,.25)','rgba(170,170,180,.22)'],0.6,2.2);
      g.fillStyle='rgba(255,255,255,.9)';g.fillRect(10,0,9,h);g.fillRect(w-19,0,9,h);
      for(var y=0;y<h;y+=64){g.fillStyle=(y/64)%2?'rgba(230,40,40,.9)':'rgba(255,255,255,.9)';g.fillRect(0,y,9,64);g.fillRect(w-9,y,9,64);}
      for(var d=0;d<h;d+=160){g.fillStyle='rgba(255,215,0,.6)';g.fillRect(w/2-4,d,8,80);}
      for(var t=0;t<5;t++){var x0=80+R()*(w-160),y0=R()*h,len=300+R()*400,cv=(R()-0.5)*160;[0,26].forEach(function(o){g.beginPath();g.moveTo(x0+o,y0);g.quadraticCurveTo(x0+o+cv,y0+len/2,x0+o+cv*0.3,y0+len);g.strokeStyle='rgba(10,10,12,.32)';g.lineWidth=14;g.stroke();});}},
    football:function(g,w,h,R){for(var b=0;b<h;b+=228){g.fillStyle=(b/228)%2?'rgba(255,255,255,.07)':'rgba(0,40,0,.10)';g.fillRect(0,b,w,228);}
      dots(g,R,w,h,900,['rgba(20,90,20,.28)','rgba(150,230,120,.2)'],0.8,2);
      for(var y=0;y<h;y+=457){g.fillStyle='rgba(255,255,255,.78)';g.fillRect(0,y,w,7);}
      for(var y2=0;y2<h;y2+=91){g.fillStyle='rgba(255,255,255,.6)';g.fillRect(150,y2,22,4);g.fillRect(w-172,y2,22,4);g.fillRect(12,y2,22,4);g.fillRect(w-34,y2,22,4);}
      g.fillStyle='rgba(255,255,255,.75)';g.fillRect(4,0,6,h);g.fillRect(w-10,0,6,h);},
    nightsky:function(g,w,h,R){for(var n=0;n<5;n++){var x=R()*w,y=R()*h,r=120+R()*120;g.save();g.translate(x,y);g.scale(r,r);var rg=g.createRadialGradient(0,0,0,0,0,1);rg.addColorStop(0,'rgba(120,110,255,.22)');rg.addColorStop(1,'rgba(120,110,255,0)');g.fillStyle=rg;g.fillRect(-1,-1,2,2);g.restore();}
      dots(g,R,w,h,420,['rgba(255,255,255,.85)','rgba(255,245,190,.8)','rgba(190,210,255,.7)'],0.7,2.2);
      for(var s=0;s<24;s++)star4(g,R()*w,R()*h,6+R()*10,'rgba(255,248,210,.9)');
      for(var k=0;k<4;k++){var sx=R()*w,sy=R()*h,len=160+R()*120,a=0.5+R()*0.4,ex=sx-Math.cos(a)*len,ey=sy-Math.sin(a)*len,lg=g.createLinearGradient(sx,sy,ex,ey);
        lg.addColorStop(0,'rgba(255,250,220,.95)');lg.addColorStop(1,'rgba(255,250,220,0)');g.strokeStyle=lg;g.lineWidth=5;g.beginPath();g.moveTo(sx,sy);g.lineTo(ex,ey);g.stroke();star4(g,sx,sy,10,'rgba(255,255,240,1)');}},
    candy:function(g,w,h,R){g.save();g.globalAlpha=0.16;g.fillStyle='#ffffff';for(var d=-w;d<h+w;d+=90){g.beginPath();g.moveTo(0,d);g.lineTo(w,d-w*0.5);g.lineTo(w,d-w*0.5+40);g.lineTo(0,d+40);g.fill();}g.restore();
      sprinkles(g,R,w,h,260,['rgba(255,80,160,.7)','rgba(80,200,255,.7)','rgba(255,220,60,.75)','rgba(120,230,150,.7)','rgba(180,120,255,.7)']);
      for(var l=0;l<6;l++){var x=50+R()*(w-100),y=R()*h;g.beginPath();g.arc(x,y,34,0,PI2);g.fillStyle='rgba(255,255,255,.35)';g.fill();spiral(g,x,y,32,'rgba(240,60,140,.5)',6);}},
    pcove:function(g,w,h,R){dots(g,R,w,h,600,['rgba(180,140,80,.25)','rgba(255,250,230,.3)'],0.8,2.5);
      [30,482].forEach(function(x){wavy(g,x,0,h,10,120,'rgba(40,150,190,.5)',8);wavy(g,x+(x<w/2?20:-20),0,h,8,150,'rgba(255,255,255,.45)',4);});
      for(var i=0;i<10;i++){var x=70+R()*(w-140),y=R()*h;if(R()<0.5)star5(g,x,y,18,'rgba(255,130,80,.45)');else{el(g,x,y,18,14,0,'rgba(255,215,200,.5)');for(var k=-2;k<=2;k++){g.strokeStyle='rgba(200,140,120,.5)';g.lineWidth=2;g.beginPath();g.moveTo(x,y+12);g.lineTo(x+k*7,y-12);g.stroke();}}}},
    pship:function(g,w,h,R){for(var y=0;y<h;y+=57){g.fillStyle='rgba(60,30,10,.25)';g.fillRect(0,y,w,3);for(var x=14;x<w;x+=125){g.beginPath();g.arc(x+(y/57%2)*60,y+10,3,0,PI2);g.fillStyle='rgba(40,25,10,.55)';g.fill();}}
      [16,496].forEach(function(x){for(var y=0;y<h;y+=18){el(g,x,y,7,10,0.6,'rgba(200,160,90,.75)');}});
      var cx=w/2,cy=h*0.62;g.strokeStyle='rgba(60,30,10,.4)';g.lineWidth=5;for(var a=0;a<8;a++){var r=a%2?40:80,an=a*Math.PI/4;g.beginPath();g.moveTo(cx,cy);g.lineTo(cx+Math.cos(an)*r,cy+Math.sin(an)*r);g.stroke();}
      g.beginPath();g.arc(cx,cy,56,0,PI2);g.stroke();g.lineWidth=8;g.strokeStyle='rgba(170,20,20,.45)';g.beginPath();g.moveTo(cx-30,h*0.2-30);g.lineTo(cx+30,h*0.2+30);g.moveTo(cx+30,h*0.2-30);g.lineTo(cx-30,h*0.2+30);g.stroke();},
    snowmtn:function(g,w,h,R){for(var i=0;i<14;i++){var x=R()*w,y=R()*h;el(g,x,y,60+R()*60,24+R()*20,0,'rgba(255,255,255,.35)');}
      [150,190,w-190,w-150].forEach(function(x){wavy(g,x,0,h,10,700,'rgba(120,160,220,.35)',4);});
      for(var f=0;f<14;f++){var fx=R()*w,fy=R()*h,r=12+R()*14;g.strokeStyle='rgba(90,150,230,.55)';g.lineWidth=3;g.beginPath();for(var a=0;a<6;a++){g.moveTo(fx,fy);g.lineTo(fx+Math.cos(a*Math.PI/3)*r,fy+Math.sin(a*Math.PI/3)*r);}g.stroke();}
      dots(g,R,w,h,160,['rgba(255,255,255,.8)'],1,3);},
    temple:function(g,w,h,R){g.strokeStyle='rgba(70,60,30,.35)';g.lineWidth=4;for(var y=0;y<h;y+=128){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();var off=(y/128)%2?0:85;for(var x=off;x<w;x+=170){g.beginPath();g.moveTo(x,y);g.lineTo(x,y+128);g.stroke();}}
      for(var i=0;i<6;i++){var x=80+R()*(w-160),y=R()*h;g.strokeStyle='rgba(80,70,30,.38)';g.lineWidth=5;g.strokeRect(x-26,y-26,52,52);g.beginPath();g.arc(x,y,12,0,PI2);g.stroke();g.beginPath();g.moveTo(x-26,y);g.lineTo(x-12,y);g.moveTo(x+12,y);g.lineTo(x+26,y);g.stroke();}
      [20,492].forEach(function(x0){wavy(g,x0,0,h,10,200,'rgba(50,110,40,.7)',4);for(var y=30;y<h;y+=60)leaf(g,x0+Math.sin(y/200*PI2)*10,y,24,x0<w/2?-0.5:Math.PI+0.5,'rgba(60,140,50,.75)');});},
    lava:function(g,w,h,R){dots(g,R,w,h,500,['rgba(30,10,20,.35)','rgba(90,40,40,.3)'],1,4);
      function crack(x,y,a,len,dp){var pts=[[x,y]];for(var k=0;k<len;k+=18){a+=(R()-0.5)*0.9;x+=Math.cos(a)*18;y+=Math.sin(a)*18;pts.push([x,y]);if(dp<1&&R()<0.15)crack(x,y,a+(R()<0.5?-1:1),len*0.5,dp+1);}
        [['rgba(255,90,20,.35)',14],['rgba(255,150,40,.85)',5],['rgba(255,240,150,.9)',2]].forEach(function(st){g.strokeStyle=st[0];g.lineWidth=st[1];g.beginPath();pts.forEach(function(p,i){i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]);});g.stroke();});}
      for(var c=0;c<9;c++)crack(R()*w,R()*h,R()*6,160+R()*220,0);dots(g,R,w,h,60,['rgba(255,170,60,.85)'],1.5,3.5);},
    farm:function(g,w,h,R){for(var i=0;i<220;i++){var x=R()*w,y=R()*h,a=R()*6,l=10+R()*22;g.strokeStyle='rgba(220,170,50,.45)';g.lineWidth=2;g.beginPath();g.moveTo(x,y);g.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l);g.stroke();}
      [0,w-22].forEach(function(x){for(var y=0;y<h;y+=22){g.fillStyle=((y/22)%2)?'rgba(220,40,40,.55)':'rgba(255,255,255,.6)';g.fillRect(x,y,11,22);g.fillStyle=((y/22)%2)?'rgba(255,255,255,.6)':'rgba(220,40,40,.55)';g.fillRect(x+11,y,11,22);}});
      for(var p=0;p<5;p++){var px=w*0.3+R()*w*0.4,py=R()*h;for(var k=0;k<4;k++){g.save();g.translate(px+(k%2)*30,py+k*44);g.rotate(Math.PI);[-0.5,0,0.5].forEach(function(an){g.strokeStyle='rgba(120,80,40,.45)';g.lineWidth=3;g.beginPath();g.moveTo(0,0);g.lineTo(Math.sin(an)*14,-Math.cos(an)*14);g.stroke();});g.restore();}}},
    castle:function(g,w,h,R){g.strokeStyle='rgba(120,90,170,.25)';g.lineWidth=3;for(var y=0;y<h;y+=96){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();}
      g.fillStyle='rgba(200,40,90,.28)';g.fillRect(120,0,w-240,h);g.fillStyle='rgba(255,210,70,.6)';g.fillRect(112,0,8,h);g.fillRect(w-120,0,8,h);
      for(var i=0;i<12;i++){var x=150+R()*(w-300),y=R()*h;if(R()<0.5)heart(g,x,y,14,'rgba(255,220,90,.5)');else{g.fillStyle='rgba(255,215,80,.55)';g.beginPath();g.moveTo(x-18,y+10);g.lineTo(x-18,y-8);g.lineTo(x-9,y+2);g.lineTo(x,y-14);g.lineTo(x+9,y+2);g.lineTo(x+18,y-8);g.lineTo(x+18,y+10);g.fill();}}},
    robot:function(g,w,h,R){for(var y=0;y<h;y+=26)for(var x=(y/26%2)*13;x<w;x+=26){g.save();g.translate(x,y);g.rotate(((x+y)/13)%2?0.7:-0.7);g.fillStyle='rgba(255,255,255,.18)';g.fillRect(-7,-2,14,4);g.restore();}
      for(var t=0;t<9;t++){var x0=60+R()*(w-120),y0=R()*h,x=x0,y=y0;g.strokeStyle='rgba(40,230,255,.55)';g.lineWidth=4;g.beginPath();g.moveTo(x,y);for(var s=0;s<5;s++){if(s%2)x+=(R()-0.5)*160;else y+=40+R()*90;g.lineTo(x,y);}g.stroke();
        g.beginPath();g.arc(x,y,7,0,PI2);g.fillStyle='rgba(255,80,210,.75)';g.fill();g.beginPath();g.arc(x0,y0,7,0,PI2);g.fillStyle='rgba(40,230,255,.8)';g.fill();}
      for(var y2=40;y2<h;y2+=160){[18,w-18].forEach(function(x){g.beginPath();g.arc(x,y2,6,0,PI2);g.fillStyle='rgba(60,60,80,.6)';g.fill();});}},
    crystal:function(g,w,h,R){for(var i=0;i<18;i++){var x=R()*w,y=R()*h,s=20+R()*40,a=R()*6;g.save();g.translate(x,y);g.rotate(a);g.beginPath();g.moveTo(0,-s);g.lineTo(s*0.4,0);g.lineTo(0,s);g.lineTo(-s*0.4,0);g.closePath();
        g.fillStyle=R()<0.5?'rgba(255,255,255,.3)':'rgba(140,90,240,.28)';g.fill();g.strokeStyle='rgba(255,255,255,.45)';g.lineWidth=2;g.stroke();g.restore();}
      for(var v=0;v<4;v++)wavy(g,60+R()*(w-120),R()*h,500,30,500,'rgba(150,80,230,.3)',6);
      for(var s2=0;s2<24;s2++)star4(g,R()*w,R()*h,5+R()*9,'rgba(255,255,255,.85)');},
    west:function(g,w,h,R){dots(g,R,w,h,500,['rgba(160,110,60,.25)','rgba(255,240,200,.25)'],1,3.5);
      for(var i=0;i<7;i++){var x=60+R()*(w-120),y=R()*h;g.strokeStyle='rgba(90,60,30,.42)';g.lineWidth=8;g.beginPath();g.arc(x,y,20,Math.PI*0.15,Math.PI*1.85,false);g.stroke();}
      for(var s=0;s<5;s++)star5(g,60+R()*(w-120),R()*h,20,'rgba(200,150,40,.45)');
      [22,490].forEach(function(x){for(var y=0;y<h;y+=20){el(g,x,y,6,11,0.7,'rgba(150,100,50,.6)');}});},
    icecream:function(g,w,h,R){g.strokeStyle='rgba(200,140,70,.22)';g.lineWidth=4;for(var d=-h;d<h+w;d+=60){g.beginPath();g.moveTo(0,d);g.lineTo(w,d+w);g.stroke();g.beginPath();g.moveTo(w,d);g.lineTo(0,d+w);g.stroke();}
      sprinkles(g,R,w,h,240,['rgba(255,80,160,.7)','rgba(80,200,255,.7)','rgba(255,220,60,.75)','rgba(120,230,150,.7)','rgba(150,90,60,.6)']);
      [0,w].forEach(function(x0){for(var y=0;y<h;y+=70){var r=16+R()*10;el(g,x0,y,r*1.4,r,0,'rgba(255,255,255,.55)');el(g,x0+(x0?-r:r)*0.6,y+r*1.2,r*0.45,r*0.8,0,'rgba(255,255,255,.55)');}});},
    station:function(g,w,h,R){g.strokeStyle='rgba(40,50,90,.35)';g.lineWidth=4;for(var y=0;y<h;y+=170){g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();}g.beginPath();g.moveTo(w/2,0);g.lineTo(w/2,h);g.stroke();
      for(var y2=0;y2<h;y2+=170)[[30,y2+20],[w-30,y2+20],[30,y2+150],[w-30,y2+150]].forEach(function(p){g.beginPath();g.arc(p[0],p[1],5,0,PI2);g.fillStyle='rgba(60,70,110,.6)';g.fill();});
      for(var y3=0;y3<h;y3+=28){g.save();g.beginPath();g.rect(0,y3,14,28);g.rect(w-14,y3,14,28);g.clip();g.fillStyle='rgba(255,210,0,.75)';g.fillRect(0,y3,w,28);g.strokeStyle='rgba(20,20,20,.75)';g.lineWidth=7;g.beginPath();g.moveTo(-10,y3+28);g.lineTo(30,y3-12);g.moveTo(w-30,y3+28);g.lineTo(w+10,y3-12);g.stroke();g.restore();}
      for(var i=0;i<20;i++){g.beginPath();g.arc(60+R()*(w-120),R()*h,4,0,PI2);g.fillStyle='rgba(60,240,255,.8)';g.fill();}},
    enchanted:function(g,w,h,R){for(var i=0;i<26;i++)leaf(g,R()*w,R()*h,24+R()*16,R()*6,R()<0.5?'rgba(60,140,80,.35)':'rgba(200,110,190,.3)');
      for(var m=0;m<6;m++){var x=60+R()*(w-120),y=R()*h;el(g,x,y-6,20,12,0,'rgba(220,90,200,.4)');g.fillStyle='rgba(255,250,230,.45)';g.fillRect(x-5,y,10,16);}
      for(var s=0;s<40;s++)star4(g,R()*w,R()*h,4+R()*7,'rgba(255,235,140,.85)');dots(g,R,w,h,90,['rgba(255,240,170,.75)','rgba(180,255,220,.6)'],1,3);},
    space:function(g,w,h,R){for(var n=0;n<4;n++){var x=R()*w,y=R()*h,r=130+R()*110;g.save();g.translate(x,y);g.scale(r,r);var rg=g.createRadialGradient(0,0,0,0,0,1);rg.addColorStop(0,'rgba(220,90,255,.25)');rg.addColorStop(1,'rgba(220,90,255,0)');g.fillStyle=rg;g.fillRect(-1,-1,2,2);g.restore();}
      dots(g,R,w,h,380,['rgba(255,255,255,.85)','rgba(255,230,180,.7)'],0.7,2.2);for(var s=0;s<16;s++)star4(g,R()*w,R()*h,6+R()*9,'rgba(255,250,220,.9)');
      for(var p=0;p<4;p++){var px=60+R()*(w-120),py=R()*h,pr=14+R()*12;g.beginPath();g.arc(px,py,pr,0,PI2);g.fillStyle=['rgba(255,150,80,.55)','rgba(80,220,200,.5)','rgba(255,120,200,.5)'][p%3];g.fill();g.beginPath();g.ellipse(px,py,pr*1.9,pr*0.45,-0.35,0,PI2);g.strokeStyle='rgba(255,230,180,.6)';g.lineWidth=3;g.stroke();}},
    sea:function(g,w,h,R){for(var c=0;c<26;c++){g.beginPath();var x=R()*w,y=R()*h;for(var k=0;k<6;k++){var a=k/6*PI2;g.lineTo(x+Math.cos(a)*(40+R()*20),y+Math.sin(a)*(30+R()*16));}g.closePath();g.strokeStyle='rgba(255,255,255,.28)';g.lineWidth=3;g.stroke();}
      for(var b=0;b<30;b++){g.beginPath();g.arc(R()*w,R()*h,4+R()*10,0,PI2);g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=2;g.stroke();}
      for(var f=0;f<6;f++){var fx=60+R()*(w-120),fy=R()*h,col=['rgba(255,140,60,.45)','rgba(255,200,60,.45)','rgba(255,110,170,.45)'][f%3];el(g,fx,fy,12,22,0,col);g.beginPath();g.moveTo(fx,fy+18);g.lineTo(fx-12,fy+34);g.lineTo(fx+12,fy+34);g.fillStyle=col;g.fill();}},
    unicorn:function(g,w,h,R){var rb=['rgba(255,90,120,.3)','rgba(255,170,60,.3)','rgba(255,230,80,.3)','rgba(120,220,120,.3)','rgba(90,170,255,.3)','rgba(170,110,255,.3)'];
      for(var a=0;a<3;a++){var cx=R()*w,cy=R()*h;rb.forEach(function(c,i){g.beginPath();g.arc(cx,cy,110-i*12,Math.PI,PI2);g.strokeStyle=c;g.lineWidth=12;g.stroke();});}
      for(var i=0;i<16;i++){var x=R()*w,y=R()*h;if(R()<0.5)heart(g,x,y,12,'rgba(255,110,190,.45)');else star5(g,x,y,14,'rgba(255,215,90,.55)');}
      for(var c2=0;c2<6;c2++){var x2=R()*w,y2=R()*h;[[-20,0,20],[0,-8,26],[22,0,18]].forEach(function(p){g.beginPath();g.arc(x2+p[0],y2+p[1],p[2],0,PI2);g.fillStyle='rgba(255,255,255,.4)';g.fill();});}}
  };
  var laneTex18=null;
  function themedLaneTex(th){var ln=th.ln,c=document.createElement('canvas');c.width=512;c.height=2048;var g=c.getContext('2d'),w=512,h=2048;
    g.drawImage(woodTex.image,0,0,w,h);g.globalCompositeOperation='multiply';g.fillStyle=ln.tint;g.fillRect(0,0,w,h);g.globalCompositeOperation='source-over';var WASH={racing:['#4a4d55',0.6],football:['#4fa040',0.4],nightsky:['#1c2258',0.35],space:['#1c1648',0.35],lava:['#3a1818',0.3],station:['#9aa2bc',0.25],robot:['#8a96b8',0.25]}[th.id];if(WASH){g.globalAlpha=WASH[1];g.fillStyle=WASH[0];g.fillRect(0,0,w,h);g.globalAlpha=1;}
    var seed=0;for(var i=0;i<th.id.length;i++)seed=seed*31+th.id.charCodeAt(i);seed=Math.abs(seed)%2147483000+1;
    var P=LPAINT[th.id]||LPAINT[{halloween:'nightsky',beach:'pcove',xmas:'snowmtn',hero:'nightsky',safari:'west',fairygarden:'enchanted'}[th.id]],NP={dino:2,pcove:2,pship:2,snowmtn:2,temple:2,castle:2,crystal:2,west:2,icecream:2,enchanted:2,sea:2,unicorn:2,candy:2}[th.id]||1; // themes with soft motifs get a second identical pass (stronger, same layout)
    if(P)for(var np=0;np<NP;np++)[0,-h,h].forEach(function(dy){g.save();g.translate(0,dy);g.lineCap='round';g.lineJoin='round';P(g,w,h,rnd(seed));g.restore();});
    var t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=renderer.capabilities.getMaxAnisotropy();t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(1,5);t.userData.id=th.id;return t;}
  // ---- v18 lane-side decor: purely visual (no colliders, no physics), outside the gutters. Every piece of one theme is merged into
  // two meshes (lit vertex-coloured Lambert + unlit glow), built at theme switch, the previous theme's geometry disposed.
  // Small row sits on the lane dividers (|x|~0.95, z -2.6..-11); big row stands further out (|x| 1.85..2.2, z -3.5..-13) so nothing
  // ever crosses the camera's view of the ball, the pins, the wide 100-pin deck or the obstacles.
  var DG={cyl:new T.CylinderGeometry(1,1,1,8),cone:new T.ConeGeometry(1,1,8),sph:new T.SphereGeometry(1,9,6),box:new T.BoxGeometry(1,1,1),
    tor:new T.TorusGeometry(1,0.28,5,14),arc:new T.TorusGeometry(1,0.07,4,18,Math.PI),ico:new T.IcosahedronGeometry(1,0),oct:new T.OctahedronGeometry(1,0)};
  Object.keys(DG).forEach(function(k){if(DG[k].index)DG[k]=DG[k].toNonIndexed();});
  var decorMat=new T.MeshLambertMaterial({vertexColors:true}),decorGlow=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  var dO=new T.Object3D(),BASE=new T.Matrix4(),dAcc=[],gAcc=[],decorObj=null,dR=Math.random;
  function p(geo,col,x,y,z,sx,sy,sz,rx,ry,rz,glow){dO.position.set(x,y,z);dO.rotation.set(rx||0,ry||0,rz||0);dO.scale.set(sx,sy==null?sx:sy,sz==null?sx:sz);dO.updateMatrix();
    (glow?gAcc:dAcc).push([DG[geo],col,new T.Matrix4().multiplyMatrices(BASE,dO.matrix)]);}
  function cy(c,x,y0,z,r,h,gl){p('cyl',c,x,y0+h/2,z,r,h,r,0,0,0,gl);}
  function co(c,x,y0,z,r,h,gl){p('cone',c,x,y0+h/2,z,r,h,r,0,0,0,gl);}
  function sp(c,x,y,z,r,sy,sz,gl){p('sph',c,x,y,z,r,r*(sy||1),r*(sz||sy||1),0,0,0,gl);}
  function bx(c,x,y,z,w,h,d,gl){p('box',c,x,y,z,w,h,d,0,0,0,gl);}
  function pk(a){return a[(dR()*a.length)|0];}
  function pineT(col,snow){cy(0x6a4426,0,0,0,0.02,0.06);co(col,0,0.05,0,0.11,0.16);co(col,0,0.14,0,0.085,0.14);co(col,0,0.23,0,0.06,0.13);
    if(snow){co(0xffffff,0,0.3,0,0.028,0.06);co(0xf4fbff,0,0.17,0,0.06,0.035);co(0xf4fbff,0,0.26,0,0.042,0.03);}}
  function crys(cols,glowTip){for(var k=0;k<5;k++){var a=k*1.3,hh=0.12+dR()*0.2,o=k?0.035:0;p('oct',cols[k%cols.length],Math.cos(a)*o,hh*0.45,Math.sin(a)*o,0.028,hh*0.55,0.028,Math.sin(a)*0.35*(k?1:0),0,Math.cos(a)*0.35*(k?1:0),glowTip&&k===0);}}
  function bushT(cols){sp(cols[0],0,0.07,0,0.09,0.8);sp(cols[1%cols.length],0.07,0.06,0.03,0.065,0.85);sp(cols[2%cols.length],-0.06,0.06,-0.02,0.07,0.85);}
  function treeT(trunk,cols,fruit){cy(trunk,0,0,0,0.025,0.22);sp(cols[0],0,0.27,0,0.11);sp(cols[1],0.07,0.23,0.03,0.08);sp(cols[2],-0.07,0.24,-0.02,0.085);sp(cols[1],0,0.36,0,0.07);
    if(fruit)for(var k=0;k<5;k++){var a=k*1.26;sp(fruit,Math.cos(a)*0.1,0.22+dR()*0.12,Math.sin(a)*0.1,0.014,1,1,true);}}
  var FLW=[0xff6fa8,0xffd23a,0xff5a4a,0xb87aff,0xffffff];
  var DECOR={
    tree:function(){treeT(0x6a4426,[0x2f8a3a,0x3aa848,0x23702e]);},
    treeMagic:function(){treeT(0x5a3a4a,[0x6a4ab0,0x3aa88a,0x8a5ad0],0xfff0a0);},
    palm:function(){for(var i=0;i<6;i++)cy(0x8a6a3a,i*0.008,i*0.05,0,0.018-i*0.0015,0.055);for(var k=0;k<7;k++){var a=k/7*PI2;p('sph',k%2?0x2f9a3a:0x3fb04a,0.04+Math.cos(a)*0.07,0.31,-Math.sin(a)*0.07,0.1,0.012,0.032,0,a,-0.4);}
      sp(0x6a4a20,0.05,0.29,0.015,0.018);sp(0x6a4a20,0.03,0.29,-0.02,0.018);},
    fern:function(){for(var k=0;k<7;k++){var a=k/7*PI2+dR()*0.3;p('sph',k%2?0x3a9a3a:0x2f8030,Math.cos(a)*0.06,0.05,-Math.sin(a)*0.06,0.085,0.012,0.022,0,a,0.6);}},
    bush:function(){bushT([0x2f8a3a,0x3aa848,0x267a30]);for(var k=0;k<4;k++)sp(0xd8322a,(dR()-0.5)*0.12,0.06+dR()*0.06,0.06,0.012);},
    bushDark:function(){bushT([0x1f3a4a,0x2a4a5a,0x1a3040]);for(var k=0;k<4;k++)sp(0xfff2a0,(dR()-0.5)*0.12,0.05+dR()*0.08,0.06,0.009,1,1,true);},
    flower:function(){for(var f=0;f<3;f++){var fx=(f-1)*0.05,h=0.12+dR()*0.08,c=pk(FLW);cy(0x3a8a3a,fx,0,0,0.005,h);for(var k=0;k<5;k++){var a=k/5*PI2;sp(c,fx+Math.cos(a)*0.022,h,Math.sin(a)*0.022,0.016,0.6);}sp(0xffd23a,fx,h+0.004,0,0.012);}},
    mushroom:function(){[[0,0.09,0.06],[0.07,0.05,0.035]].forEach(function(m){cy(0xf4ecd8,m[0],0,0,m[2]*0.33,m[1]);sp(0xd8322a,m[0],m[1],0,m[2],0.55);sp(0xffffff,m[0]+m[2]*0.4,m[1]+m[2]*0.35,0.01,m[2]*0.18);sp(0xffffff,m[0]-m[2]*0.4,m[1]+m[2]*0.3,-0.01,m[2]*0.15);});},
    rock:function(){p('ico',0x8a8a8a,0,0.04,0,0.08,0.055,0.065,dR(),dR(),dR());p('ico',0x9a9a9a,0.08,0.025,0.03,0.04,0.03,0.04,dR(),dR(),dR());},
    rockSnow:function(){DECOR.rock();sp(0xffffff,0,0.08,0,0.06,0.35);},
    egg:function(){p('tor',0x8a6a3a,0,0.015,0,0.06,0.06,0.12,Math.PI/2,0,0);sp(0xf4ead0,0,0.07,0,0.045,1.35);sp(0x8a6a4a,0.03,0.08,0.03,0.01);sp(0x8a6a4a,-0.02,0.05,0.035,0.012);sp(0x7a9a5a,0.07,0.05,-0.02,0.035,1.3);},
    volcano:function(){co(0x6a4a3a,0,0,0,0.15,0.3);co(0x7a5a40,0,0,0,0.11,0.26);sp(0xff7a1a,0,0.29,0,0.035,0.4,1,true);[[0.03,0.2],[-0.04,0.17]].forEach(function(l){p('box',0xff8a1a,l[0],l[1],0.07,0.012,0.12,0.01,0.4,0,l[0]*6,true);});sp(0xd8d0d0,0.02,0.4,0,0.05);sp(0xc8c0c0,-0.03,0.47,0,0.04);},
    dino:function(){var c=pk([0x5aa04a,0x4a90c8,0xd88a3a]);p('sph',c,0,0.12,0,0.11,0.07,0.065);[[-0.05,-0.03],[-0.05,0.03],[0.05,-0.03],[0.05,0.03]].forEach(function(l){cy(c,l[0],0,l[1],0.016,0.09);});
      p('cyl',c,0.11,0.22,0,0.02,0.18,0.02,0,0,-0.55);sp(c,0.165,0.3,0,0.032,0.8);sp(0x111111,0.18,0.31,0.022,0.006);p('cone',c,-0.16,0.11,0,0.035,0.16,0.035,0,0,1.45);for(var k=0;k<4;k++)co(0xffd23a,-0.06+k*0.04,0.18,0,0.012,0.03);},
    tires:function(){var cc=pk([0xd83a3a,0xffffff,0xffd400]);for(var i=0;i<3;i++)p('tor',0x1a1a1a,0,0.025+i*0.05,0,0.06,0.06,0.16,Math.PI/2,0,0);p('tor',cc,0,0.155,0,0.06,0.06,0.05,Math.PI/2,0,0);},
    cone:function(){bx(0xff7a1a,0,0.006,0,0.1,0.012,0.1);co(0xff7a1a,0,0.012,0,0.045,0.2);cy(0xffffff,0,0.08,0,0.031,0.03);},
    flagChk:function(){cy(0xd0d0d0,0,0,0,0.006,0.42);for(var i=0;i<4;i++)for(var j=0;j<3;j++)bx((i+j)%2?0x111111:0xffffff,0.02+i*0.03,0.39-j*0.03,0,0.03,0.03,0.004);},
    grandstand:function(){for(var i=0;i<4;i++){var hh=(i+1)*0.07,zl=0.1-i*0.07;bx(0x8a909a,0,hh/2,zl,0.42,hh,0.07);for(var k=0;k<9;k++)sp(pk([0xd83a3a,0x3a6ad8,0xffd400,0xffffff,0x3ab04a]),-0.18+k*0.045,hh+0.02,zl,0.016);}
      bx(0xd83a3a,0,0.36,-0.06,0.44,0.012,0.3);cy(0xb0b0b0,-0.2,0.28,-0.18,0.006,0.08);cy(0xb0b0b0,0.2,0.28,-0.18,0.006,0.08);},
    pylon:function(){bx(0xff7a1a,0,0.06,0,0.05,0.12,0.05);bx(0xffffff,0,0.09,0.026,0.03,0.03,0.002);},
    marker:function(){bx(0xffffff,0,0.11,0,0.12,0.12,0.02);bx(0xff7a1a,0,0.18,0,0.12,0.025,0.022);cy(0x333333,-0.04,0,0,0.006,0.05);cy(0x333333,0.04,0,0,0.006,0.05);bx(0x111111,-0.02,0.11,0.011,0.022,0.06,0.002);bx(0x111111,0.02,0.11,0.011,0.022,0.06,0.002);},
    footballB:function(){p('sph',0x8a4a1a,0,0.035,0,0.06,0.035,0.035);bx(0xffffff,0,0.07,0,0.04,0.004,0.006);},
    goalpost:function(){cy(0xffd400,0,0,0,0.012,0.22);p('cyl',0xffd400,0,0.22,0,0.01,0.32,0.01,Math.PI/2,0,0);cy(0xffd400,0,0.22,0.16,0.01,0.26);cy(0xffd400,0,0.22,-0.16,0.01,0.26);bx(0xd83a3a,0,0.5,0.16,0.004,0.04,0.02);bx(0xd83a3a,0,0.5,-0.16,0.004,0.04,0.02);},
    lantern:function(){cy(0x2a2a3a,0,0,0,0.008,0.3);bx(0xffe08a,0,0.33,0,0.05,0.06,0.05,true);co(0x2a2a3a,0,0.36,0,0.04,0.035);cy(0x2a2a3a,0,0.295,0,0.03,0.008);},
    starGlow:function(){var y=0.2+dR()*0.12;p('oct',0xfff2a0,0,y,0,0.06,0.06,0.02,0,0,0,true);p('oct',0xffffff,0.07,y-0.1,0.02,0.025,0.025,0.01,0,0,0,true);},
    moon:function(){sp(0xfff4c8,0,0.6,0,0.13,1,1,true);sp(0xe8dca8,0.05,0.64,0.1,0.03,0.4);sp(0xe8dca8,-0.04,0.56,0.11,0.022,0.4);p('oct',0xfff2a0,0.2,0.75,0,0.03,0.03,0.01,0,0,0,true);p('oct',0xfff2a0,-0.18,0.45,0,0.025,0.025,0.01,0,0,0,true);},
    pineDark:function(){pineT(0x1f4a3a,false);sp(0xfff2a0,0.05,0.12,0.06,0.008,1,1,true);sp(0xfff2a0,-0.04,0.2,0.05,0.008,1,1,true);},
    pineSnow:function(){pineT(0x2a6a5a,true);},
    lollipop:function(){var c=pk([0xff4f9a,0x4fc8ff,0xffd23a,0x9a6aff]);cy(0xffffff,0,0,0,0.006,0.26);p('cyl',c,0,0.31,0,0.07,0.02,0.07,Math.PI/2,0,0);p('tor',0xffffff,0,0.31,0.012,0.045,0.045,0.03);p('tor',0xffffff,0,0.31,0.012,0.02,0.02,0.03);},
    gumdrop:function(){for(var k=0;k<3;k++)p('sph',pk([0xff5a8a,0x5ad8a8,0xffd23a,0xa87aff,0xff8a3a]),(k-1)*0.06,0.02,(k%2)*0.03,0.035,0.045,0.035);},
    candycane:function(){for(var i=0;i<6;i++)cy(i%2?0xffffff:0xe8202a,0,i*0.05,0,0.015,0.05);p('arc',0xe8202a,0.04,0.3,0,0.04,0.04,0.2);},
    cupcake:function(){cy(0xff8ac2,0,0,0,0.05,0.06);sp(0xfff0f8,0,0.08,0,0.058,0.6);sp(0xffc8e4,0,0.11,0,0.04,0.6);sp(0xd8322a,0,0.14,0,0.014);},
    shell:function(){p('sph',0xffd8c8,0,0.02,0,0.05,0.025,0.045);p('sph',0xffc0b0,0.07,0.015,0.02,0.03,0.015,0.028,0,1,0);},
    starfish:function(){var c=pk([0xff8a50,0xff5a8a,0xffc040]);for(var k=0;k<5;k++){var a=k/5*PI2;p('box',c,Math.cos(a)*0.03,0.008,Math.sin(a)*0.03,0.06,0.012,0.022,0,-a,0);}},
    chest:function(){bx(0x8a5a2b,0,0.04,0,0.12,0.08,0.08);p('cyl',0x7a4a20,0,0.08,0,0.04,0.12,0.04,0,0,Math.PI/2);bx(0xffd34a,0,0.06,0.041,0.02,0.04,0.004);for(var k=0;k<5;k++)sp(0xffd34a,(dR()-0.5)*0.14,0.008,0.06+dR()*0.04,0.012,0.4,1,true);},
    barrel:function(){cy(0x8a5a2b,0,0,0,0.05,0.14);p('tor',0x3a2a1a,0,0.03,0,0.05,0.05,0.05,Math.PI/2,0,0);p('tor',0x3a2a1a,0,0.11,0,0.05,0.05,0.05,Math.PI/2,0,0);},
    cannon:function(){p('cyl',0x2a2a2a,0,0.08,0.02,0.025,0.18,0.025,Math.PI/2-0.35,0,0);p('sph',0x2a2a2a,0,0.05,-0.07,0.032);[-1,1].forEach(function(s){p('tor',0x6a4020,s*0.04,0.04,-0.02,0.035,0.035,0.06,0,Math.PI/2,0);});sp(0x1a1a1a,0.06,0.015,0.08,0.018);sp(0x1a1a1a,0.08,0.015,0.05,0.018);},
    ropeCoil:function(){p('tor',0xc8a060,0,0.012,0,0.05,0.05,0.1,Math.PI/2,0,0);p('tor',0xb89050,0,0.035,0,0.04,0.04,0.1,Math.PI/2,0,0);},
    mast:function(){cy(0x6a4020,0,0,0,0.012,0.46);bx(0xf4ecd8,0,0.28,0.014,0.22,0.17,0.006);p('cyl',0x6a4020,0,0.37,0.01,0.006,0.24,0.006,0,0,Math.PI/2);bx(0x1a1a1a,0.035,0.44,0,0.06,0.04,0.004);sp(0xffffff,0.035,0.44,0.003,0.008);},
    snowman:function(){sp(0xffffff,0,0.05,0,0.055);sp(0xffffff,0,0.13,0,0.04);sp(0xffffff,0,0.2,0,0.03);p('cone',0xff8a1f,0,0.2,0.04,0.008,0.03,0.008,Math.PI/2,0,0);
      p('tor',0x3fb6ff,0,0.165,0,0.03,0.03,0.04,Math.PI/2,0,0);cy(0x1a1a22,0,0.225,0,0.022,0.04);cy(0x1a1a22,0,0.225,0,0.032,0.006);},
    pillar:function(){for(var i=0;i<3;i++)bx(i%2?0x9a9a7a:0x8a8a6a,(dR()-0.5)*0.01,0.06+i*0.12,0,0.09,0.12,0.09);bx(0x7a7a5a,0,0.37,0,0.13,0.03,0.13);for(var k=0;k<6;k++)sp(0x3a8a3a,0.046,0.06+k*0.05,(dR()-0.5)*0.06,0.016);},
    idol:function(){bx(0x8a8a6a,0,0.1,0,0.12,0.2,0.1);bx(0x6fe06f,-0.028,0.14,0.051,0.025,0.015,0.004,true);bx(0x6fe06f,0.028,0.14,0.051,0.025,0.015,0.004,true);bx(0x4a4a3a,0,0.07,0.051,0.06,0.02,0.004);bx(0x7a7a5a,0,0.21,0,0.14,0.02,0.11);},
    lavaRock:function(){p('ico',0x2a1a24,0,0.05,0,0.08,0.06,0.07,dR(),dR(),dR());sp(0xff7a1a,0.03,0.07,0.05,0.016,1,1,true);sp(0xffb030,-0.04,0.05,0.05,0.012,1,1,true);sp(0xff6a1a,0,0.11,0,0.012,1,1,true);},
    crystalDark:function(){crys([0x6a2a8a,0x8a3aa8,0x4a1a6a],true);},
    crystal:function(){crys([0xb08aff,0x7af0ff,0xff9af0,0xd8c8ff],true);},
    iceCrystal:function(){crys([0x9fe8ff,0xd8f6ff,0x6fd2ff],true);},
    haybale:function(){p('cyl',0xe8c050,0,0.05,0,0.05,0.12,0.05,0,0,Math.PI/2);p('tor',0xb08a30,0.03,0.05,0,0.05,0.05,0.04,0,Math.PI/2,0);p('tor',0xb08a30,-0.03,0.05,0,0.05,0.05,0.04,0,Math.PI/2,0);},
    pumpkin:function(){sp(0xff8a1a,0,0.045,0,0.06,0.7);sp(0xf07a10,0.025,0.045,0,0.045,0.75);sp(0xf07a10,-0.025,0.045,0,0.045,0.75);cy(0x3a7a2a,0,0.08,0,0.008,0.03);},
    sunflower:function(){cy(0x3a8a3a,0,0,0,0.007,0.34);p('cyl',0x6a3a10,0,0.36,0.012,0.03,0.014,0.03,Math.PI/2,0,0);for(var k=0;k<10;k++){var a=k/10*PI2;sp(0xffd23a,Math.cos(a)*0.045,0.36+Math.sin(a)*0.045,0.008,0.02,0.5,0.4);}p('sph',0x3a9a3a,0.03,0.18,0,0.035,0.012,0.02,0,0,0.5);},
    fence:function(){[-0.1,0,0.1].forEach(function(x){bx(0xf4f0e8,x,0.07,0,0.018,0.14,0.018);});bx(0xf4f0e8,0,0.1,0.012,0.24,0.02,0.008);bx(0xf4f0e8,0,0.05,0.012,0.24,0.02,0.008);},
    barn:function(){bx(0xc8322a,0,0.12,0,0.3,0.24,0.22);p('box',0x6a2a1a,0,0.24,0,0.31,0.16,0.16,Math.PI/4,0,0);bx(0xffffff,0,0.08,0.111,0.1,0.15,0.004);bx(0xc8322a,0,0.08,0.113,0.08,0.13,0.004);bx(0xffffff,0,0.08,0.115,0.012,0.17,0.004);},
    roseBush:function(){bushT([0x2f7a3a,0x3a8a40,0x266a30]);for(var k=0;k<6;k++)sp(pk([0xd8204a,0xff6fa8,0xffffff]),(dR()-0.5)*0.15,0.05+dR()*0.08,0.04+dR()*0.04,0.017);},
    banner:function(){cy(0xc8a040,0,0,0,0.007,0.42);sp(0xffd34a,0,0.43,0,0.014);var c=pk([0x8a5ad0,0xff6fa8,0x3a6ad8]);bx(c,0,0.32,0.012,0.09,0.16,0.004);p('cone',c,0,0.225,0.012,0.045,0.04,0.004,Math.PI,0,0);bx(0xffd34a,0,0.33,0.015,0.04,0.04,0.002);},
    tower:function(){cy(0xd8d0e8,0,0,0,0.06,0.32);co(0x8a5ad0,0,0.32,0,0.075,0.15);cy(0xc8a040,0,0.47,0,0.004,0.06);bx(0xff6fa8,0.02,0.52,0,0.04,0.025,0.003);bx(0xffe08a,0,0.2,0.058,0.025,0.04,0.004,true);for(var k=0;k<8;k++){var a=k/8*PI2;bx(0xc8c0d8,Math.cos(a)*0.055,0.33,Math.sin(a)*0.055,0.02,0.025,0.02);}},
    gear:function(){var c=pk([0x8a90a0,0xb0b8c8,0xffd34a]);p('tor',c,0,0.1,0,0.07,0.07,0.1);for(var k=0;k<8;k++){var a=k/8*PI2;p('box',c,Math.cos(a)*0.09,0.1+Math.sin(a)*0.09,0,0.03,0.03,0.025,0,0,a);}p('cyl',0x3cf0ff,0,0.1,0,0.02,0.03,0.02,Math.PI/2,0,0,true);},
    robot:function(){var c=pk([0xb8c0d0,0xffd34a,0xff8ad8]);bx(0x5a6070,-0.025,0.03,0,0.025,0.06,0.03);bx(0x5a6070,0.025,0.03,0,0.025,0.06,0.03);bx(c,0,0.11,0,0.1,0.1,0.08);bx(0xd8e0f0,0,0.2,0,0.07,0.06,0.06);
      bx(0x3cf0ff,-0.016,0.205,0.031,0.016,0.012,0.003,true);bx(0x3cf0ff,0.016,0.205,0.031,0.016,0.012,0.003,true);cy(0x5a6070,0,0.23,0,0.004,0.04);sp(0xff4fd0,0,0.275,0,0.012,1,1,true);bx(0x5a6070,-0.065,0.11,0,0.02,0.08,0.02);bx(0x5a6070,0.065,0.11,0,0.02,0.08,0.02);bx(0x3cf0ff,0,0.12,0.041,0.04,0.025,0.003,true);},
    antennaLight:function(){cy(0x8a90a0,0,0,0,0.008,0.36);for(var k=1;k<4;k++)bx(0x8a90a0,0,k*0.09,0,0.06-k*0.01,0.006,0.006);sp(0xff4fd0,0,0.37,0,0.018,1,1,true);},
    glowShroom:function(){var c=pk([0x5ff0ff,0xff7ae0,0xb08aff]);[[0,0.1,0.055],[0.06,0.06,0.03],[-0.05,0.05,0.025]].forEach(function(m){cy(0xf4f0e0,m[0],0,0,m[2]*0.3,m[1]);sp(c,m[0],m[1],0,m[2],0.55,1,true);});},
    fairyLight:function(){for(var k=0;k<7;k++)sp(pk([0xfff0a0,0xffd0f0,0xc0fff0]),(dR()-0.5)*0.16,0.08+dR()*0.3,(dR()-0.5)*0.1,0.01,1,1,true);},
    cactus:function(){cy(0x4a9a4a,0,0,0,0.028,0.3);sp(0x4a9a4a,0,0.3,0,0.028);cy(0x4a9a4a,0.03,0.12,0,0.016,0.02);p('cyl',0x4a9a4a,0.045,0.13,0,0.016,0.04,0.016,0,0,Math.PI/2);cy(0x4a9a4a,0.065,0.13,0,0.016,0.09);sp(0x4a9a4a,0.065,0.22,0,0.016);
      p('cyl',0x4a9a4a,-0.045,0.17,0,0.016,0.04,0.016,0,0,Math.PI/2);cy(0x4a9a4a,-0.065,0.17,0,0.016,0.07);sp(0x4a9a4a,-0.065,0.24,0,0.016);sp(0xff6fa8,0,0.33,0,0.012);},
    wagonWheel:function(){p('tor',0x6a4a2a,0,0.12,0,0.11,0.11,0.1,0,0,0);for(var k=0;k<6;k++)p('box',0x8a6a3a,0,0.12,0,0.2,0.012,0.012,0,0,k*Math.PI/6);p('cyl',0x3a2a1a,0,0.12,0,0.02,0.03,0.02,Math.PI/2,0,0);},
    icecream:function(){p('cone',0xd8a050,0,0.1,0,0.04,0.2,0.04,Math.PI,0,0);sp(pk([0xffa8c8,0xfff0d8,0x8a5a3a]),0,0.22,0,0.045);sp(pk([0x9fe8c8,0xffd8a0,0xffa8c8]),0,0.285,0,0.04);sp(0xd8322a,0,0.33,0,0.012);},
    crate:function(){bx(0x8a90a8,0,0.06,0,0.12,0.12,0.12);bx(0x3cf0ff,0,0.06,0.061,0.08,0.015,0.002,true);bx(0x5a6080,0,0.125,0,0.13,0.01,0.13);},
    dish:function(){cy(0x8a90a0,0,0,0,0.01,0.18);p('sph',0xd8dce8,0,0.21,0,0.09,0.03,0.09,0.7,0,0);cy(0x8a90a0,0,0.21,0.02,0.004,0.06);sp(0xff4fd0,0,0.27,0.03,0.01,1,1,true);},
    rocket:function(){cy(0xf0f0f0,0,0.05,0,0.035,0.24);co(0xd83a3a,0,0.29,0,0.035,0.08);for(var k=0;k<3;k++){var a=k/3*PI2;p('box',0xd83a3a,Math.cos(a)*0.04,0.07,Math.sin(a)*0.04,0.03,0.07,0.006,0,-a,0);}sp(0x3cf0ff,0,0.2,0.032,0.014,1,0.4,true);p('cone',0xffa030,0,0.03,0,0.025,0.06,0.025,Math.PI,0,0,true);},
    asteroid:function(){p('ico',0x7a6a7a,0,0.06,0,0.06,0.05,0.055,dR(),dR(),dR());sp(0x5a4a5a,0.03,0.08,0.04,0.012);p('ico',0x8a7a8a,0.07,0.15,0,0.025,0.025,0.025,dR(),dR(),dR());},
    planet:function(){var c=pk([0xff9a50,0x50d8c8,0xff7ac8,0x8a7aff]);cy(0x5a5a8a,0,0,0,0.006,0.2);sp(c,0,0.3,0,0.09);p('tor',0xf0d8a0,0,0.3,0,0.13,0.13,0.04,1.2,0,0.3);},
    coral:function(){var c=pk([0xff7aa8,0xff9a50,0xb07aff]);for(var k=0;k<5;k++){var a=k/5*PI2,t=0.35;p('cyl',c,Math.cos(a)*0.03,0.08,Math.sin(a)*0.03,0.012,0.17,0.012,Math.sin(a)*t,0,-Math.cos(a)*t);sp(c,Math.cos(a)*0.06,0.165,Math.sin(a)*0.06,0.016);}},
    seaweed:function(){for(var s=0;s<3;s++){var ox=(s-1)*0.04;for(var i=0;i<6;i++)cy(i%2?0x3aa848:0x2f8a3a,ox+Math.sin(i*1.1+s)*0.012,i*0.05,0,0.011,0.055);}},
    bubble:function(){for(var k=0;k<5;k++)sp(0xd8f6ff,(dR()-0.5)*0.08,0.06+k*0.06,(dR()-0.5)*0.05,0.012+dR()*0.012,1,1,true);},
    cloud:function(){var y=0.25+dR()*0.1;sp(0xffffff,0,y,0,0.06);sp(0xfff4fc,0.06,y-0.01,0,0.045);sp(0xfff4fc,-0.06,y-0.01,0,0.045);sp(0xffffff,0.02,y+0.035,0,0.04);},
    rainbow:function(){[0xff4a6a,0xff9a3a,0xffe050,0x5ad85a,0x4aa8ff,0x9a6aff].forEach(function(c,i){p('arc',c,0,0,0,0.3-i*0.025,0.3-i*0.025,0.25);});sp(0xffffff,0.28,0.02,0,0.06);sp(0xffffff,-0.28,0.02,0,0.06);sp(0xfff4fc,0.22,0.03,0,0.045);sp(0xfff4fc,-0.22,0.03,0,0.045);},
    ballStack:function(){bx(0x3a3a44,0,0.04,0,0.2,0.08,0.08);[-0.06,0,0.06].forEach(function(x){sp(pk([0xd83a3a,0x3a6ad8,0x8a3ad8,0x1a1a1a,0xff8a1a]),x,0.105,0,0.028);});},
    pinStatue:function(){sp(0xf4f2ee,0,0.09,0,0.05,1.6);cy(0xf4f2ee,0,0.15,0,0.024,0.08);cy(0xc81a20,0,0.17,0,0.026,0.012);cy(0xc81a20,0,0.19,0,0.026,0.012);sp(0xf4f2ee,0,0.24,0,0.032,1.15);},
    plant:function(){cy(0xc0683a,0,0,0,0.04,0.07);for(var k=0;k<7;k++){var a=k/7*PI2;p('sph',0x3a9a3a,Math.cos(a)*0.03,0.1,-Math.sin(a)*0.03,0.07,0.012,0.022,0,a,0.9);}}
  };
  function mergeAcc(acc,mat){var n=0;acc.forEach(function(a){n+=a[0].attributes.position.count;});if(!n)return null;
    var P=new Float32Array(n*3),N=new Float32Array(n*3),C=new Float32Array(n*3),o=0,v=new T.Vector3(),nm=new T.Matrix3(),col=new T.Color();
    acc.forEach(function(a){var g=a[0],pa=g.attributes.position,na=g.attributes.normal;nm.getNormalMatrix(a[2]);col.setHex(a[1]);
      for(var i=0;i<pa.count;i++,o++){v.fromBufferAttribute(pa,i).applyMatrix4(a[2]);P[o*3]=v.x;P[o*3+1]=v.y;P[o*3+2]=v.z;v.fromBufferAttribute(na,i).applyMatrix3(nm).normalize();N[o*3]=v.x;N[o*3+1]=v.y;N[o*3+2]=v.z;C[o*3]=col.r;C[o*3+1]=col.g;C[o*3+2]=col.b;}});
    var geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(P,3));geo.setAttribute('normal',new T.BufferAttribute(N,3));geo.setAttribute('color',new T.BufferAttribute(C,3));geo.computeBoundingSphere();
    var m=new T.Mesh(geo,mat);m.matrixAutoUpdate=false;return m;}
  var dQ=new T.Quaternion(),dV=new T.Vector3(),dS=new T.Vector3(),DY=new T.Vector3(0,1,0);
  function buildDecor(th){if(decorObj){scene.remove(decorObj);decorObj.traverse(function(c){if(c.geometry)c.geometry.dispose();});decorObj=null;}
    var ln=th.ln;if(!ln||!ln.small)return;var seed=7;for(var i=0;i<th.id.length;i++)seed=(seed*31+th.id.charCodeAt(i))%2147483000+1;dR=rnd(seed);dAcc=[];gAcc=[];
    function place(kind,x,y,z,s,sd){var f=DECOR[kind];if(!f)return;dQ.setFromAxisAngle(DY,-sd*Math.PI/2+(dR()-0.5)*0.5);dV.set(x,y,z);dS.set(s,s,s);BASE.compose(dV,dQ,dS);f();}
    decorObj=new T.Group();decorObj.userData.tris=0;
    [-1,1].forEach(function(sd){for(var z=-2.6-dR()*0.4;z>-11;z-=0.95+dR()*0.35)place(pk(ln.small),sd*(LANE_HW+GUT+0.18+(dR()-0.5)*0.03),0.05,z,1.1+dR()*0.3,sd);
      for(var z2=-3.4-dR()*0.6;z2>-13;z2-=2.1+dR()*0.8){BASE.identity();var x2=sd*(1.9+dR()*0.3);place(pk(ln.big),x2,0,z2,2.7+dR()*0.5,sd);}
      var side=new T.Group();side.userData.sd=sd;var a=mergeAcc(dAcc,decorMat),b=mergeAcc(gAcc,decorGlow);if(a)side.add(a);if(b)side.add(b);decorObj.userData.tris+=dAcc.length+gAcc.length;dAcc=[];gAcc=[];decorObj.add(side);});
    scene.add(decorObj);wideKey='';}

  function applyLane18(th){var ln=th.ln,themed=!!(ln&&ln.tint&&!th.ice);
    if(laneTex18&&(!themed||laneTex18.userData.id!==th.id)){laneTex18.dispose();laneTex18=null;}
    if(themed){if(!laneTex18){laneTex18=themedLaneTex(th);try{renderer.initTexture(laneTex18)}catch(e){}}
      laneMat.map=laneMatSide.map=laneTex18;laneMat.color.set(0xffffff);laneMatSide.color.set(0xe2e2e2);
      if(typeof deckMat!=='undefined'){deckMat.map=laneTex18;deckMat.color.set(0xf2f2f2);}under.material.color.set(ln.tint).multiplyScalar(0.5);}
    chromeMat.color.set(themed&&ln.rail!=null?ln.rail:0xdaf0ff);postMat.color.set(themed&&ln.post!=null?ln.post:0xbfe2f6);
    var chk=themed&&ln.foul==='chk';foulMat.map=chk?CHK:WHITE1;foulMat.color.set(chk?0xffffff:(themed&&ln.foul!=null?ln.foul:0x111111));foulMeshes.forEach(function(f){f.scale.y=chk?4:1;});}
  var baseBg=scene.background.clone(),baseFog=scene.fog.color.clone(),LIGHTS=null;
  var curTh19=null;
  function setTheme(id){var th=THEMES[id]||THEMES.classic;curTh19=th;setBallFace(isFz(th.id));setSign(isFz(th.id)?'icy':th.id);
    Object.keys(themeObjs).forEach(function(k){if(k!==th.id)dropWide(k);if(themeObjs[k])themeObjs[k].visible=false});
    if(th.backdrop){if(!themeObjs[th.id])themeObjs[th.id]=buildBackdrop(th);themeObjs[th.id].visible=true;}
    back.visible=!th.backdrop;
    if(th.laneArt){if(!laneArt[th.id])laneArt[th.id]=buildLaneArt(th);laneArt[th.id].visible=true;}
    Object.keys(laneArt).forEach(function(k){if(k!==th.id)laneArt[k].visible=false;});
    var tint=new T.Color(th.laneTint||0xffffff);laneMat.color.copy(tint);laneMatSide.color.copy(tint);laneMat.envMapIntensity=th.backdrop?0.75:0.55;
    var ice=!!th.ice,lite=fzLite(th)||fzConcept(th);[laneMat,laneMatSide].forEach(function(m){m.map=ice?(lite?iceTexLite():iceTex):woodTex;m.clearcoat=lite?0:1;m.roughness=ice?0.3:(m===laneMat?0.32:0.35);m.clearcoatRoughness=ice?0.03:(m===laneMat?0.1:0.08);m.envMapIntensity=ice?0.4:(m===laneMat?(th.backdrop?0.75:0.55):0.8);m.needsUpdate=true;});
    if(ice)laneMat.color.set(0xffffff),laneMatSide.color.set(0xf0faff);if(typeof deckMat!=='undefined'){deckMat.map=laneMatSide.map;deckMat.color.copy(laneMatSide.color);deckMat.needsUpdate=true;}
    laneMat.opacity=ice?(th.iceOpacity||0.8):0.88;under.material.color.set(ice?0x3fb8f0:0x8a5a24);applyLane18(th);
    // v27 light Icy: solid ice lane (no see-through blend) and no mirrored doll copies under it (they showed through at 8%)
    var solid=lite||fzConcept(th);if(laneMat.transparent===solid){laneMat.transparent=!solid;laneMat.needsUpdate=true;}if(typeof mirror!=='undefined'&&mirror)mirror.visible=!solid;
    var ac=th.arrow!=null?th.arrow:(ice?0xffffff:0x2a1206),al=new T.Color(ac).getHSL({}).l>0.6;
    arrowMats.forEach(function(m){m.color.set(ac);m.emissive.set(ice?0x3a6f9a:(th.arrow!=null&&al?new T.Color(ac).multiplyScalar(0.35).getHex():0x000000));});
    gutMat.color.set(th.gut!=null?th.gut:(ice?0x6fd2ff:0x22303f));gutMat.roughness=ice?0.2:0.4;capMat.color.set(th.cap!=null?th.cap:(ice?0x3aa8e8:0x34465e));
    // v14 icy lighting palette (colour only, same lights): Icy = cool icy white/cyan; Classic = slightly cooler but the wood stays warm wood
    var LP=th.pal?th.pal:ice?{sky:0xe6f4ff,gnd:0x2f5c8f,lane:0xdcefff,sun:0xf2f8ff,deck:0xbfe6ff,deck2:0xeaf8ff,side:0xa8dcff}:{sky:0xfff6ec,gnd:0x5a4a3c,lane:0xfff4e4,sun:0xfff8ee,deck:0xffecd0,deck2:0xffffff,side:0xcfe6ff};
    if(LIGHTS){LIGHTS.hemi.color.set(LP.sky);LIGHTS.hemi.groundColor.set(LP.gnd);LIGHTS.lane.forEach(function(l){l.color.set(LP.lane)});LIGHTS.sun.color.set(LP.sun);LIGHTS.deck.color.set(LP.deck);LIGHTS.deck2.color.set(LP.deck2);LIGHTS.side.forEach(function(l){l.color.set(LP.side)});}
    scene.background.set(th.bg!=null?th.bg:baseBg);scene.fog.color.set(th.bg!=null?th.bg:baseFog);setPinStyle(isFz(th.id));buildDecor(th);
    if(typeof bumpMat!=='undefined'){var BC={icy:[0x6fd2ff,0xffffff],classic:[0xd83a3a,0xffffff],lava:[0xff8a1a,0xffd040]}[isFz(th.id)?'icy':th.id]||[th.cap!=null?th.cap:0xff7ac8,th.ln&&th.ln.rail!=null?th.ln.rail:0xffffff];bumpMat.color.set(BC[0]);bumpTrim.color.set(BC[1]);}}
  // floor below lanes for mirrored objects
  var under=new T.Mesh(new T.PlaneGeometry(4,60),new T.MeshBasicMaterial({color:0x8a5a24}));under.rotation.x=-Math.PI/2;under.position.set(0,-0.9,-15);scene.add(under);
  // main pins + mirror copies
  var mirror=new T.Group();mirror.scale.y=-1;scene.add(mirror);
  var pinMeshes=[],pinMirrors=[];for(var pi=0;pi<10;pi++){var pm2=buildDoll(FACE_NAMES[pi]);scene.add(pm2);pinMeshes.push(pm2);var mm=pm2.clone(true);mm.traverse(function(o){o.castShadow=false});mirror.add(mm);pinMirrors.push(mm);}
  var DOLLS=true,regPins=[],regMirrors=[],gemPinMat=pinMat.clone();gemPinMat.emissive.set(0x35c8ff);gemPinMat.emissiveIntensity=0.55;
  for(var ri=0;ri<10;ri++){var rp=new T.Mesh(pinGeo,pinMat);rp.castShadow=true;rp.visible=false;rp.position.set(SPOTS[ri%SPOTS.length].x,0,SPOTS[ri%SPOTS.length].z);scene.add(rp);regPins.push(rp);
    var rm=new T.Mesh(pinGeo,pinMat);rm.visible=false;mirror.add(rm);regMirrors.push(rm);}
  function pinStyleSync(){var big=MODE==='p100';for(var i=0;i<10;i++){var m=pinMeshes[i],mm=pinMirrors[i],r=regPins[i],rm=regMirrors[i];
      if(DOLLS||big){r.visible=rm.visible=false;continue;}
      r.visible=m.visible;rm.visible=mm.visible;r.position.copy(m.position);r.quaternion.copy(m.quaternion);rm.position.copy(mm.position);rm.quaternion.copy(mm.quaternion);m.visible=mm.visible=false;}}
  // v16 100 Pins: the 10 dolls repeated 10x as instanced batches (one InstancedMesh per doll part, 10 instances each):
  // ~30 draw calls for all 100 pins, no per-pin shadows, no mirror copies
  var p100Group=new T.Group();p100Group.visible=false;scene.add(p100Group);var p100Parts=[];
  pinMeshes.forEach(function(doll,pi){doll.updateMatrixWorld(true);var inv=new T.Matrix4().copy(doll.matrixWorld).invert();var parts=[];
    doll.traverse(function(o){if(!o.isMesh)return;var im=new T.InstancedMesh(o.geometry,o.material,10);im.castShadow=false;im.receiveShadow=false;im.frustumCulled=false;
      im.renderOrder=o.renderOrder;parts.push({im:im,rel:new T.Matrix4().multiplyMatrices(inv,o.matrixWorld)});p100Group.add(im);});p100Parts.push(parts);});
  var regIM=new T.InstancedMesh(pinGeo,pinMat,100);regIM.castShadow=false;regIM.receiveShadow=false;regIM.frustumCulled=false;regIM.visible=false;p100Group.add(regIM);
  function setPinStyle(pr){DOLLS=pr;p100Parts.forEach(function(ps){ps.forEach(function(pt){pt.im.visible=pr;});});regIM.visible=!pr;p100Dirty=true;}
  // widened pin deck for 100 Pins: lane-surface strips over the gutters beside the rack (visual only; the wider wall is WALL_X100)
  var deckMat=new T.MeshPhysicalMaterial({color:0xffffff,roughness:0.3,clearcoat:1,clearcoatRoughness:0.08,envMapIntensity:0.6});var deckLen=HEADZ+P100_FRONT+0.3-PIT_Z,deckW=LANE_PITCH-LANE_HW-LANE_HW+0.004; // v17: deck reaches the neighbour lanes
  // v19: (the v17 deck strips over the gutters are gone - 100 Pins now has its own wide lane, see wideLane)
  var pM=new T.Matrix4(),pM2=new T.Matrix4(),pV=new T.Vector3(),pS=new T.Vector3(),ZERO=new T.Matrix4().makeScale(0,0,0),p100Dirty=true,p100Seen=null,p100St='';
  function placeP100(){for(var k=0;k<100;k++){var parts=p100Parts[k%10],slot=(k/10)|0,p=pins[k],vis=!!p&&!p.removed&&p.y>-0.5&&!p.gone;
      if(vis){ax.set(p.tdz,0,-p.tdx).normalize();q.setFromAxisAngle(ax,p.tilt);qy.setFromAxisAngle(Y,p.yaw);q.multiply(qy);pV.set(p.x,p.y+Math.sin(p.tilt)*0.055*PIN_S,p.z);pS.set(PIN_S,PIN_S,PIN_S);pM.compose(pV,q,pS);}
      regIM.setMatrixAt(k,vis?pM:ZERO);for(var j=0;j<parts.length;j++){if(vis){pM2.multiplyMatrices(pM,parts[j].rel);parts[j].im.setMatrixAt(slot,pM2);}else parts[j].im.setMatrixAt(slot,ZERO);}}
    p100Parts.forEach(function(parts){parts.forEach(function(pt){pt.im.instanceMatrix.needsUpdate=true;});});regIM.instanceMatrix.needsUpdate=true;}
  var ballMesh=new T.Mesh(ballGeo,ballMat);ballMesh.castShadow=true;scene.add(ballMesh);var ballMirror=new T.Mesh(ballGeo,ballMat);mirror.add(ballMirror);
  // ---- lights
  var hemi=new T.HemisphereLight(0xfff1dc,0x6a4a24,1.7);scene.add(hemi);var laneLights=[];for(var lz=-2;lz>HEADZ;lz-=4){var ll=new T.PointLight(0xfff0d8,2.2,6,1.5);ll.position.set(0,1.3,lz);scene.add(ll);laneLights.push(ll);}
  var sun=new T.DirectionalLight(0xfff4e6,2.2);sun.castShadow=true;sun.shadow.mapSize.set(LOWQ?512:1024,LOWQ?512:1024);var sc=sun.shadow.camera;sc.left=-1.6;sc.right=1.6;sc.top=2.2;sc.bottom=-2.2;sc.near=0.5;sc.far=12;sun.shadow.bias=-0.0006;sun.shadow.normalBias=0.01;
  scene.add(sun);scene.add(sun.target);
  var sideLights=[];var deck=new T.PointLight(0xffe2b0,5,7,1.6);deck.position.set(0,1.6,HEADZ-0.2);scene.add(deck);
  var deck2=new T.PointLight(0xffffff,3,5,1.6);deck2.position.set(0,0.8,HEADZ+1.6);scene.add(deck2);
  for(var li3=-1;li3<=1;li3++){if(!li3)continue; // v15: the two far-lane deck lights (lanes +-2, almost off-screen) dropped: 14 -> 12 lights per pixel
    var pl=new T.PointLight(0xffe2b0,3,6,1.6);pl.position.set(li3*LANE_PITCH,1.4,HEADZ-0.2);scene.add(pl);sideLights.push(pl);}
  LIGHTS={hemi:hemi,lane:laneLights,sun:sun,deck:deck,deck2:deck2,side:sideLights};
  var front=new T.PointLight(0xfff0e0,2.5,9,1.4);scene.add(front);
  var q=new T.Quaternion(),ax=new T.Vector3(),qy=new T.Quaternion(),Y=new T.Vector3(0,1,0);
  var NG=40,guide=new T.InstancedMesh(new T.CircleGeometry(0.03,16),new T.MeshBasicMaterial({color:0x7ff0ff,transparent:true,opacity:0.9,depthWrite:false}),NG);
  guide.frustumCulled=false;guide.renderOrder=10;scene.add(guide);var gm=new T.Matrix4(),gq=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2),gv=new T.Vector3(),gs=new T.Vector3();
  var shown=[],lastBall=null,bq=new T.Quaternion(),wq=new T.Quaternion(),wv=new T.Vector3(),lastT=performance.now();
  function setGuide(path,trailMode){for(var i=0;i<NG;i++){var pp=path[i];
      if(!pp){gs.set(0,0,0);}else{var sm=shown[i];if(!sm||trailMode)sm=shown[i]={x:pp.x,z:pp.z};sm.x+=(pp.x-sm.x)*0.35;sm.z+=(pp.z-sm.z)*0.35;
        var f=trailMode?0.9:Math.max(0.35,1-i/NG);gs.set(f,f,f);gv.set(sm.x,0.004,sm.z);}
      gm.compose(gv,gq,gs);guide.setMatrixAt(i,gm);}guide.instanceMatrix.needsUpdate=true;guide.material.color.setHex(trailMode?0x38b6ff:0xff5fb4);}
  var shO=new T.Vector3(0.8,3.2,2.7),shZ=shO.clone().normalize(),shX=new T.Vector3(0,1,0).cross(shZ).normalize(),shY=shZ.clone().cross(shX),shT=new T.Vector3(),camY=null,camL=-0.42,camF=52;
  var hintEl=document.getElementById('hint'),hintVis=null,trailView=[],shState='',shN=0,shBx=0,shBz=0;
  // v19: 100 Pins wide-lane state (main lane <-> wide lane, neighbour lanes/pins and side decor slid out by DW, theme picture tiled wider)
var wideKey='';
function wideSync(){var big=MODE==='p100',art=null;for(var ak in laneArt){var la=laneArt[ak];if(la&&la.isMesh&&la.visible)art=la;}
  var key=(big?1:0)+'|'+(art?art.uuid:'')+'|'+(decorObj?decorObj.uuid:'');
  if(art){var mp=art.material.map,rx=art.userData.rx||(art.userData.rx=mp.repeat.x);if(mp.image&&!art.userData.rxOk){art.userData.rx=rx=mp.repeat.x;art.userData.rxOk=1;key+='+';}
    var want=big?rx*WK:rx;if(mp.image&&Math.abs(mp.repeat.x-want)>1e-6){mp.repeat.x=want;mp.offset.x=big?0.5*rx-0.5*want:0;}art.scale.x=big?WK:1;}
  if(key===wideKey)return;wideKey=key;
  lanes[2].visible=!big;wideLane.visible=big;for(var i=0;i<5;i++)if(i!==2)lanes[i].position.x=(i-2)*LANE_PITCH+(i<2?-1:1)*(big?DW:0);
  var m4=new T.Matrix4();nbBase.forEach(function(nb,i){m4.copy(nb[1]);m4.elements[12]+=nb[0]*(big?DW:0);nbPins.setMatrixAt(i,m4);});nbPins.instanceMatrix.needsUpdate=true;nbPins.computeBoundingSphere&&nbPins.computeBoundingSphere();
  if(decorObj)decorObj.children.forEach(function(sd){if(sd.userData.sd)sd.position.x=sd.userData.sd*(big?DW:0);});
  renderer.shadowMap.needsUpdate=true;shN=6;}
// v19 checks: every 100 Pins pin's visual footprint (doll or regular, from the instance matrices) vs the deck edge; and how many pins the camera sees
  // ---- v19 Mini Golf Bowling course art (render side only; colliders live in golf.js and are identical for every course theme).
  // Look: chunky rounded rails with carved grain + stump/tower/tyre corner posts, dark felt with a glowing tile grid, one big hero prop
  // per hole, layered theme props, gradient sky + fog, drifting glow particles, a wooden 'Hole N' sign at the tee. Everything is merged
  // low-poly (smooth normals) per hole and disposed between holes; canvas textures are cached per style and dropped on style change.
  var golfGroup=null,golfMov=null,golfHidden=false,golfThId='',golfKey='',golfStyleKey='',golfSaved=null;
  var GTEX={},GTEX_KEY='';
  function gTexDrop(){Object.keys(GTEX).forEach(function(k){GTEX[k].dispose();});GTEX={};}
  function gCanvas(w,h,draw,rep){var c=document.createElement('canvas');c.width=w;c.height=h;var g=c.getContext('2d');draw(g,w,h);var t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;
    t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());if(rep)t.repeat.set(rep[0],rep[1]);return t;}
  function hx(c){return '#'+new T.Color(c).getHexString();}
  function gTex(key,make){if(!GTEX[key])GTEX[key]=make();return GTEX[key];}
  // ---- style table. Mixed = one theme per hole; Racing / Royal Castle / Starry Space = one look on every hole (heroes rotate).
  // sky:[top,horizon], fog, felt:[base,line,pattern], rail:[colour,kind], post kind, glow accent, particles, hero list, props (DECOR kinds)
  var GSTY={
    icy:{sky:[0x061440,0x4a8ad8],fog:0x2a5aa0,felt:[0x14507e,0x9af0ff,'grid'],rail:[0xd6f2ff,'ice'],post:'stump',glow:0x7ff0ff,part:['snow',0xffffff],hero:['snowman'],props:'pineSnow,iceCrystal,snowman,pineSnow',hemi:[0xcfe8ff,0x1a3a6a]},
    candy:{sky:[0x3a0a4a,0xff8ac8],fog:0x9a3a8a,felt:[0x7a1a52,0xffb8ea,'grid'],rail:[0xff7ab8,'candy'],post:'gum',glow:0xff6fd8,part:['spark',0xffd0f0],hero:['gummy'],props:'lollipop,candycane,cupcake,gumdrop',hemi:[0xffe0f4,0x5a1a4a]},
    rainforest:{sky:[0x03140a,0x2a8a5a],fog:0x0f4a2a,felt:[0x103e1a,0x7aff7a,'grid'],rail:[0xd27a36,'wood'],post:'stump',glow:0xa0ff5a,part:['firefly',0xd8ff6a],hero:['toucan'],props:'tree,palm,fern,bush,flower',hemi:[0xd8ffd0,0x1a3a12]},
    dino:{sky:[0x2a0a04,0xf0903a],fog:0x8a3a14,felt:[0x34501a,0xe0ff6a,'grid'],rail:[0xc07438,'wood'],post:'stump',glow:0xffa040,part:['ember',0xffb060],hero:['dino'],props:'volcano,palm,egg,rock',hemi:[0xffe0c0,0x4a2a10]},
    farm:{bump:'hay',tunnel:'barn',sky:[0x0e2a7a,0x9ad8ff],fog:0x4a7ab8,felt:[0x22621e,0xc8ff8a,'grid'],rail:[0xdc8a40,'wood'],post:'stump',glow:0xffe070,part:['firefly',0xfff0a0],hero:['cow'],props:'barn,haybale,sunflower,fence,pumpkin',hemi:[0xfff4e0,0x3a5a2a]},
    lava:{sky:[0x120202,0x9a200a],fog:0x4a0a04,felt:[0x2e1414,0xff6a1a,'grid'],rail:[0x4a3434,'basalt'],post:'rock',glow:0xff7a1a,part:['ember',0xff8a2a],hero:['volcanoFace'],props:'lavaRock,volcano,lavaRock',hemi:[0xffc0a0,0x3a0a04]},
    west:{sky:[0x2a0e44,0xffa05a],fog:0x8a4a4a,felt:[0x524216,0xffd27a,'grid'],rail:[0xc8783a,'wood'],post:'stump',glow:0xffb040,part:['dust',0xffe0b0],hero:['cactusHat'],props:'cactus,wagonWheel,barrel,rock',hemi:[0xffe8c8,0x5a3a1a]},
    robot:{sky:[0x04060e,0x1a3a5a],fog:0x0a1a2a,felt:[0x14202e,0x3affff,'grid'],rail:[0x8a98aa,'metal'],post:'bolt',glow:0x3affff,part:['spark',0x7affff],hero:['robotBig'],props:'gear,robot,antennaLight,crate',hemi:[0xd0e8ff,0x1a2a3a]},
    sea:{sky:[0x01020e,0x0a2a8a],fog:0x061a4a,felt:[0x0b3418,0x3aff7a,'grid'],rail:[0xe07a30,'wood'],post:'stump',glow:0x3affd0,part:['bubble',0xa0e8ff],hero:['octopus'],props:'coral,seaweed,coral,starfish,shell',hemi:[0xa8d8ff,0x0a1a4a],jelly:true},
    temple:{sky:[0x061a10,0x6aa84a],fog:0x2a4a2a,felt:[0x22401e,0xffe08a,'grid'],rail:[0xb8a474,'stone'],post:'pillar',glow:0xffd040,part:['firefly',0xffe08a],hero:['tiki'],props:'idol,pillar,palm,fern',hemi:[0xfff0d0,0x2a3a1a]},
    enchanted:{sky:[0x12062e,0x5a3aa8],fog:0x2a1a5a,felt:[0x16341e,0xc8ff8a,'grid'],rail:[0xa8683a,'wood'],post:'stump',glow:0xff9aff,part:['firefly',0xffc0ff],hero:['mushroomFace'],props:'treeMagic,glowShroom,fairyLight,flower',hemi:[0xe8d8ff,0x2a1a4a]},
    pcove:{sky:[0x061632,0x3a8ac8],fog:0x1a4a7a,felt:[0x164434,0x8affe0,'grid'],rail:[0xc8783a,'wood'],post:'stump',glow:0xffd040,part:['spark',0xfff0a0],hero:['parrot'],props:'chest,barrel,palm,cannon,ropeCoil',hemi:[0xe0f4ff,0x1a3a4a]},
    nightsky:{sky:[0x01010e,0x1e1e64],fog:0x0a0a3a,felt:[0x0a1838,0x8a8aff,'grid'],rail:[0x9a643a,'wood'],post:'stump',glow:0xffe07a,part:['star',0xfff2c0],hero:['moonFace'],props:'pineDark,lantern,starGlow,bushDark',hemi:[0xc8d0ff,0x0a0a2a]},
    icecream:{sky:[0x2a0e4a,0xffc0e0],fog:0x8a4a8a,felt:[0x5e2242,0xfff0a0,'grid'],rail:[0xe0a860,'waffle'],post:'gum',glow:0xff9ad0,part:['spark',0xffe8f4],hero:['coneFace'],props:'icecream,cupcake,lollipop,gumdrop',hemi:[0xfff0f8,0x5a2a4a]},
    crystal:{sky:[0x06061e,0x4a2a8a],fog:0x1a0e3a,felt:[0x18184a,0xd08aff,'grid'],rail:[0x8a6ad8,'crystal'],post:'gem',glow:0xd08aff,part:['spark',0xe0c0ff],hero:['crystalBig'],props:'crystal,crystalDark,rock',hemi:[0xe8d8ff,0x1a0e3a]},
    // course themes
    racing:{tunnel:'pit',sky:[0x0a2a6a,0x8ac0f0],fog:0x4a6a9a,felt:[0x2c2e34,0xffffff,'check'],rail:[0xd83a3a,'kerb'],post:'tyre',glow:0xffd400,part:['spark',0xfff2a0],hero:['racecar','trophy','tyreBuddy','racecar2'],props:'tires,cone,flagChk,grandstand,tires',hemi:[0xffffff,0x4a4a58],mill:'flag',bump:'tyre'},
    royal:{tunnel:'gate',sky:[0x1a0a3a,0xff9ad8],fog:0x6a3a8a,felt:[0x8a1a4a,0xffd34a,'carpet'],rail:[0xd8c0f0,'royal'],post:'turret',glow:0xffd34a,part:['heart',0xffb0e0],hero:['dragon','unicorn','frogPrince','castleDragon'],props:'tower,banner,roseBush,lantern',hemi:[0xfff0ff,0x4a2a5a],mill:'tower',bump:'crown'},
    space:{tunnel:'hangar',sky:[0x01010a,0x2a1060],fog:0x0a0628,felt:[0x0a0c26,0x3ae8ff,'stars'],rail:[0x2a2a4a,'neon'],post:'orb',glow:0x3ae8ff,part:['star',0xffffff],hero:['rocketBig','alien','ringPlanet','astronaut'],props:'planet,asteroid,rocket,starGlow',hemi:[0xc0c8ff,0x0a0a2a],mill:'sat',bump:'planet',shooting:true}};
  GSTY.classic=GSTY.farm;
  // v21 course packs
  GSTY.iceking={sky:[0x0a2a6a,0xbfe8ff],fog:0x5a8ac8,felt:[0x1a5a8a,0xbff4ff,'grid'],rail:[0xe8f6ff,'frost'],post:'gem',glow:0xbff4ff,part:['snow',0xffffff],hero:['snowman'],props:'pineSnow,iceCrystal,rockSnow,iceCrystal,pineSnow',hemi:[0xe8f4ff,0x2a4a7a],bump:'icicle',tunnel:'igloo',water:'pond',sandC:0xf4fbff};
  GSTY.aurora=Object.assign({},GSTY.iceking,{sky:[0x020a1e,0x1a8a6a],fog:0x0a2a3a,felt:[0x0a3a3a,0x6affb0,'grid'],glow:0x6affb0,part:['star',0xb0ffd8]});
  GSTY.dinoisle={sky:[0x1a0a04,0xff8a2a],fog:0x6a3a14,felt:[0x2a5a1a,0xd8ff5a,'lava'],rail:[0xb8743a,'bone'],post:'stump',glow:0xff9a2a,part:['ember',0xffb060],hero:['dino'],props:'palm,fern,volcano,egg,rock,dino,palm',hemi:[0xffe8c8,0x3a2a10],bump:'fern',tunnel:'cave',water:'lava',sandC:0xd8b070};
  GSTY.candyk={sky:[0x3a0a5a,0xffa0d8],fog:0x9a4a9a,felt:[0x1e7a6a,0xffb0ea,'grid'],rail:[0xff6ab0,'candy'],post:'gum',glow:0xff7ae0,part:['spark',0xffe0f4],hero:['gummy'],props:'lollipop,candycane,cupcake,gumdrop,icecream',hemi:[0xfff0fa,0x5a2a5a],bump:'gumdrop',tunnel:'cupcake',water:'choc',sandC:0xffe0a0};
  GSTY.bonus={sky:[0x1a0a4a,0xffb0e0],fog:0x6a4aa0,felt:[0x2a7a3a,0xfff0a0,'grid'],rail:[0xffffff,'candy'],post:'gum',glow:0xffe070,part:['spark',0xfff0c0],hero:['trophy'],props:'pinStatue,ballStack,lollipop,cupcake,starGlow',hemi:[0xfff8f0,0x3a2a6a],bump:'star',tunnel:'cupcake',water:'pond',sandC:0xffe0a0};
  GSTY.pirate={sky:[0x0a2a5a,0x7ad0ff],fog:0x2a6a9a,felt:[0x0e5a6a,0xffd27a,'grid'],rail:[0x9a6234,'plank'],post:'stump',glow:0xffd040,part:['spark',0xfff0b0],hero:['parrot'],props:'palm,chest,barrel,cannon,ropeCoil,mast,shell,starfish',hemi:[0xfff4e0,0x1a3a5a],bump:'cannon',tunnel:'wreck',water:'sea',sandC:0xf2d68a,jelly:false};
  GSTY.spacead={sky:[0x020008,0x3a0a6a],fog:0x0a0420,felt:[0x0a2a1a,0x5aff9a,'stars'],rail:[0x2a1a4a,'neon'],post:'orb',glow:0xb06aff,part:['star',0xffffff],hero:['alien'],props:'planet,asteroid,rocket,starGlow',hemi:[0xd0c0ff,0x0a0a2a],bump:'asteroid',tunnel:'dock',water:'nebula',shooting:true,sandC:0xb8522a};
  GSTY.mars=Object.assign({},GSTY.spacead,{felt:[0x6a240e,0xffa060,'grid'],glow:0xff8a3a,sky:[0x1a0604,0xc8502a],fog:0x3a140a,part:['dust',0xffc090]});
  var GOLF_MIX=['icy','candy','rainforest','dino','farm','lava','west','robot','sea','temple','enchanted','pcove','nightsky','racing','space','icecream','royal','crystal'];
  function golfStyleFor(hole){if(golf.pack&&golf.pack!=='classic'){var H21=GOLF_HOLES[hole]||{},id21=H21.v||GOLF_PACKS[golf.pack].sty;return {id:id21,S:GSTY[id21],hero:H21.h||'snowman'};}var c=golf.course||'mixed';if(c!=='mixed'&&GSTY[c]){var S=GSTY[c],HI=[0,1,2,3,1,2,3,0,2,1,0,3,1,3,0,2,3,1];return {id:c,S:S,hero:S.hero[HI[hole]%S.hero.length]};}
    var id=GOLF_MIX[hole]||'farm',S2=GSTY[id];return {id:id,S:S2,hero:S2.hero[0]};}
  // ---- cached canvas textures
  function feltTex(S){var f=S.felt;return gTex('felt',function(){return gCanvas(512,512,function(g,w,h){var R=rnd(7);g.fillStyle=hx(f[0]);g.fillRect(0,0,w,h);
      for(var i=0;i<9000;i++){var v=R();g.fillStyle=v<0.5?'rgba(0,0,0,.10)':'rgba(255,255,255,.05)';g.fillRect(R()*w,R()*h,1.4,1.4);}
      var n=4,s=w/n;if(f[2]==='check'){for(var a=0;a<n;a++)for(var b=0;b<n;b++)if((a+b)%2){g.fillStyle='rgba(0,0,0,.28)';g.fillRect(a*s,b*s,s,s);}}
      if(f[2]==='carpet'){g.strokeStyle='rgba(255,215,90,.35)';g.lineWidth=3;for(var a2=0;a2<n;a2++)for(var b2=0;b2<n;b2++){var cx=a2*s+s/2,cy=b2*s+s/2;g.beginPath();g.moveTo(cx,cy-s*0.32);g.lineTo(cx+s*0.32,cy);g.lineTo(cx,cy+s*0.32);g.lineTo(cx-s*0.32,cy);g.closePath();g.stroke();
        g.fillStyle='rgba(255,220,120,.45)';g.beginPath();g.arc(cx,cy,4,0,7);g.fill();}}
      if(f[2]==='lava'){g.strokeStyle='rgba(255,120,30,.55)';g.lineWidth=3;g.shadowColor='#ff6a00';g.shadowBlur=8;for(var lc=0;lc<7;lc++){var lx=R()*w,ly=R()*h;g.beginPath();g.moveTo(lx,ly);for(var lj=0;lj<5;lj++){lx+=(R()-0.5)*90;ly+=(R()-0.5)*90;g.lineTo(lx,ly);}g.stroke();}g.shadowBlur=0;}
      if(f[2]==='stars'){for(var k=0;k<160;k++){g.fillStyle='rgba(255,255,255,'+(0.3+R()*0.6)+')';g.beginPath();g.arc(R()*w,R()*h,R()*1.6+0.4,0,7);g.fill();}}
      var lg=g.createLinearGradient(0,0,0,h);g.strokeStyle=hx(f[1]);g.globalAlpha=0.55;g.lineWidth=3;for(var i2=0;i2<=n;i2++){g.beginPath();g.moveTo(i2*s,0);g.lineTo(i2*s,h);g.stroke();g.beginPath();g.moveTo(0,i2*s);g.lineTo(w,i2*s);g.stroke();}g.globalAlpha=1;
      // soft inner shading per tile like a quilted green
      for(var a3=0;a3<n;a3++)for(var b3=0;b3<n;b3++){var rg=g.createRadialGradient(a3*s+s/2,b3*s+s/2,s*0.1,a3*s+s/2,b3*s+s/2,s*0.75);rg.addColorStop(0,'rgba(255,255,255,.05)');rg.addColorStop(1,'rgba(0,0,0,.16)');g.fillStyle=rg;g.fillRect(a3*s,b3*s,s,s);}});});}
  function feltGlow(S){var f=S.felt;return gTex('feltg',function(){return gCanvas(256,256,function(g,w,h){g.fillStyle='#000';g.fillRect(0,0,w,h);var n=4,s=w/n;g.strokeStyle='#fff';g.lineWidth=2;g.shadowColor='#fff';g.shadowBlur=6;
      for(var i=0;i<=n;i++){g.beginPath();g.moveTo(i*s,0);g.lineTo(i*s,h);g.stroke();g.beginPath();g.moveTo(0,i*s);g.lineTo(w,i*s);g.stroke();}});});}
  function railTex(S){var r=S.rail;return gTex('rail',function(){return gCanvas(512,128,function(g,w,h){var R=rnd(11),k=r[1],c=new T.Color(r[0]);g.fillStyle=hx(c);g.fillRect(0,0,w,h);
      function sw(){var dk2=k==='kerb'||k==='candy'?'rgba(90,10,20,.5)':'rgba(0,0,0,.4)',lt2=k==='neon'?hx(S.glow):'rgba(255,255,255,.45)';g.lineCap='round';for(var s=0;s<4;s++){var cx=60+s*128,cy=h*0.52;[[dk2,4,0],[lt2,2,-2]].forEach(function(q){g.strokeStyle=q[0];g.lineWidth=q[1];g.beginPath();for(var a=0;a<11;a+=0.2){var rr=3+a*3.0;g.lineTo(cx+q[2]+Math.cos(a)*rr,cy+q[2]+Math.sin(a)*rr*0.7);}g.stroke();});}}
      var dk=hx(c.clone().multiplyScalar(0.62)),lt=hx(c.clone().lerp(new T.Color(0xffffff),0.35));
      if(k==='kerb'){for(var x=0;x<w;x+=64){g.fillStyle=(x/64)%2?'#f4f4f4':'#d82a2a';g.fillRect(x,0,64,h);}g.fillStyle='rgba(0,0,0,.25)';g.fillRect(0,h-10,w,10);sw();return;}
      if(k==='candy'){for(var x2=-h;x2<w;x2+=48){g.fillStyle='#ffffff';g.beginPath();g.moveTo(x2,h);g.lineTo(x2+24,h);g.lineTo(x2+24+h,0);g.lineTo(x2+h,0);g.fill();}sw();return;}
      if(k==='waffle'){g.strokeStyle=dk;g.lineWidth=5;for(var x3=-h;x3<w+h;x3+=26){g.beginPath();g.moveTo(x3,0);g.lineTo(x3+h,h);g.stroke();g.beginPath();g.moveTo(x3+h,0);g.lineTo(x3,h);g.stroke();}sw();return;}
      if(k==='neon'){g.fillStyle='rgba(255,255,255,.06)';for(var x4=0;x4<w;x4+=32)g.fillRect(x4,0,2,h);g.fillStyle=hx(S.glow);g.fillRect(0,8,w,8);sw();return;}
      if(k==='royal'){g.fillStyle='rgba(120,80,170,.25)';for(var y=0;y<h;y+=32)for(var x5=(y/32)%2*32;x5<w;x5+=64)g.fillRect(x5+2,y+2,60,28);g.fillStyle='#ffd34a';g.fillRect(0,0,w,12);sw();return;}
      if(k==='stone'||k==='basalt'||k==='metal'||k==='crystal'||k==='ice'){g.strokeStyle=dk;g.lineWidth=2;for(var y2=0;y2<h;y2+=42){g.beginPath();g.moveTo(0,y2);g.lineTo(w,y2);g.stroke();for(var x6=(y2/42)%2*40;x6<w;x6+=80){g.beginPath();g.moveTo(x6,y2);g.lineTo(x6,y2+42);g.stroke();}}
        if(k==='basalt'){g.strokeStyle='#ff7a1a';g.lineWidth=3;g.shadowColor='#ff5a00';g.shadowBlur=8;for(var i=0;i<10;i++){g.beginPath();var x7=R()*w;g.moveTo(x7,0);for(var j=0;j<4;j++){x7+=(R()-0.5)*40;g.lineTo(x7,j*h/3);}g.stroke();}}
        if(k==='metal'){g.fillStyle='rgba(255,255,255,.5)';for(var x8=20;x8<w;x8+=80){g.beginPath();g.arc(x8,20,4,0,7);g.fill();g.beginPath();g.arc(x8,h-20,4,0,7);g.fill();}}
        if(k==='ice'||k==='crystal'){g.fillStyle='rgba(255,255,255,.35)';for(var i3=0;i3<40;i3++){g.fillRect(R()*w,R()*h,R()*30,2);}}sw();return;}
      // wood: long grain + carved swirls (the reference look)
      var EX=k==='frost'?function(){g.fillStyle='#ffffff';g.fillRect(0,0,w,20);for(var d=0;d<w;d+=22){var dl=8+R()*22;g.beginPath();g.moveTo(d,18);g.quadraticCurveTo(d+6,18+dl,d+11,18);g.fill();}g.fillStyle='rgba(200,240,255,.8)';for(var sp=0;sp<30;sp++)g.fillRect(R()*w,R()*h,2,2);}
        :k==='bone'?function(){g.fillStyle='#fff4e0';g.strokeStyle='rgba(90,60,30,.6)';g.lineWidth=2;for(var bx=40;bx<w;bx+=128){var by=h*0.62;g.fillRect(bx-26,by-6,52,12);[[-26,-6],[-26,6],[26,-6],[26,6]].forEach(function(q){g.beginPath();g.arc(bx+q[0],by+q[1],8,0,7);g.fill();g.stroke();});}g.fillStyle='#ff7a1a';g.fillRect(0,0,w,6);}
        :k==='plank'?function(){g.strokeStyle='rgba(40,20,5,.7)';g.lineWidth=3;for(var px=0;px<w;px+=96){g.beginPath();g.moveTo(px,22);g.lineTo(px,h);g.stroke();g.fillStyle='rgba(30,30,30,.7)';g.beginPath();g.arc(px+8,40,3,0,7);g.fill();g.beginPath();g.arc(px+8,h-14,3,0,7);g.fill();}
          for(var rx=0;rx<w;rx+=12){g.fillStyle=(rx/12)%2?'#e8c88a':'#b8945a';g.beginPath();g.moveTo(rx,0);g.lineTo(rx+12,0);g.lineTo(rx+20,22);g.lineTo(rx+8,22);g.fill();}}:null;
      g.strokeStyle=dk;g.globalAlpha=0.55;for(var i4=0;i4<14;i4++){g.lineWidth=1+R()*2.5;var y4=R()*h;g.beginPath();g.moveTo(0,y4);for(var x9=0;x9<=w;x9+=32)g.lineTo(x9,y4+Math.sin(x9*0.02+i4)*6*R());g.stroke();}
      g.globalAlpha=0.8;g.lineWidth=4;for(var s=0;s<4;s++){var cx=60+s*128+R()*30,cy=h*0.5;g.beginPath();for(var a=0;a<11;a+=0.2){var rr=3+a*3.2;g.lineTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr*0.7);}g.stroke();}
      g.globalAlpha=0.35;g.strokeStyle=lt;g.lineWidth=6;g.beginPath();g.moveTo(0,8);g.lineTo(w,8);g.stroke();g.globalAlpha=1;if(EX)EX();});});}
  function capTex(S){return gTex('cap',function(){return gCanvas(256,256,function(g,w,h){var c=new T.Color(S.rail[0]);g.fillStyle=hx(c.clone().lerp(new T.Color(0xffe0b0),0.25));g.fillRect(0,0,w,h);
      g.strokeStyle=hx(c.clone().multiplyScalar(0.55));g.lineWidth=5;for(var r=12;r<128;r+=16){g.beginPath();g.ellipse(128,128,r,r*0.92,0,0,7);g.stroke();}
      g.lineWidth=4;g.beginPath();g.moveTo(128,128);g.lineTo(240,70);g.stroke();});});}
  function skyTex(S){return gTex('sky',function(){return skyMake(S);});}
  function skyMake(S){return (function(){return gCanvas(64,512,function(g,w,h){var gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,hx(S.sky[0]));gr.addColorStop(0.62,hx(new T.Color(S.sky[0]).lerp(new T.Color(S.sky[1]),0.6)));gr.addColorStop(1,hx(S.sky[1]));g.fillStyle=gr;g.fillRect(0,0,w,h);
      var R=rnd(3);for(var i=0;i<70;i++){g.fillStyle='rgba(255,255,255,'+(R()*0.7)+')';g.fillRect(R()*w,R()*h*0.6,1,1);}});})();}
  // v26: picked golf sky (GOLF_SKY); 'course' = the hole's own sky. Only the sky dome texture, haze and clear colour change.
  function golfSkyApply(build){if(!build&&(MODE!=='golf'||!golfGroup||!golfGroup.parent||!golfMov||!golfMov.sky))return;var o=GOLF_SKY!=='course'&&GSTY[GOLF_SKY]?GSTY[GOLF_SKY]:null,S=o||golfStyleFor(golf.hole).S;
    scene.fog.color.set(S.fog);scene.background.set(S.fog);GM.sky.map=o?gTex('skyo_'+GOLF_SKY,function(){return skyMake(o);}):skyTex(S);GM.sky.needsUpdate=true;}
  function sandTex(S){return gTex('sand',function(){var c=S.sandC?S.sandC:S===GSTY.racing?0x8a8a90:S===GSTY.space?0x9a9ab8:S===GSTY.royal?0xffe08a:0xf2d68a;return gCanvas(256,256,function(g,w,h){var R=rnd(5);g.fillStyle=hx(c);g.fillRect(0,0,w,h);
      for(var i=0;i<3000;i++){g.fillStyle=R()<0.5?'rgba(0,0,0,.12)':'rgba(255,255,255,.15)';g.fillRect(R()*w,R()*h,2,2);}g.strokeStyle='rgba(120,90,40,.25)';g.lineWidth=3;for(var y=10;y<h;y+=22){g.beginPath();for(var x=0;x<=w;x+=16)g.lineTo(x,y+Math.sin(x*0.05+y)*4);g.stroke();}
      if(S===GSTY.space)for(var k=0;k<8;k++){g.strokeStyle='rgba(60,60,90,.5)';g.beginPath();g.arc(R()*w,R()*h,6+R()*14,0,7);g.stroke();}},[1.2,1.2]);});}
  function dotTex(){return gTex('dot',function(){return gCanvas(64,64,function(g){var rg=g.createRadialGradient(32,32,0,32,32,32);rg.addColorStop(0,'rgba(255,255,255,1)');rg.addColorStop(0.25,'rgba(255,255,255,.6)');rg.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=rg;g.fillRect(0,0,64,64);});});}
  function checkTex(){return gTex('chk',function(){return gCanvas(128,128,function(g){for(var a=0;a<4;a++)for(var b=0;b<4;b++){g.fillStyle=(a+b)%2?'#111':'#fafafa';g.fillRect(a*32,b*32,32,32);}});});}
  // ---- materials (created once; colours/maps set per hole)
  var GM={felt:new T.MeshStandardMaterial({roughness:0.82,emissive:0xffffff,emissiveIntensity:0.55}),rail:new T.MeshStandardMaterial({roughness:0.55}),cap:new T.MeshStandardMaterial({roughness:0.6}),
    glow:new T.MeshBasicMaterial({color:0xffffff,toneMapped:false}),hero:new T.MeshStandardMaterial({vertexColors:true,roughness:0.42,metalness:0.02}),
    sand:new T.MeshStandardMaterial({roughness:1}),water:new T.MeshStandardMaterial({color:0x2a9ae8,roughness:0.1,metalness:0.2,transparent:true,opacity:0.85,emissive:0x0a3a6a,emissiveIntensity:1}),
    cup:new T.MeshBasicMaterial({color:0x050505}),blade:new T.MeshStandardMaterial({roughness:0.5,side:T.DoubleSide}),sky:new T.MeshBasicMaterial({side:T.BackSide,fog:false,depthWrite:false}),
    part:new T.PointsMaterial({size:0.09,transparent:true,depthWrite:false,blending:T.AdditiveBlending,sizeAttenuation:true,toneMapped:false}),
    sign:new T.MeshStandardMaterial({roughness:0.7}),add:new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false})};
  // ---- smooth hero kit: merged vertex-coloured lit mesh + unlit glow mesh
  var HG={ring:new T.TorusGeometry(1,0.07,8,32),sph:new T.SphereGeometry(1,22,16),cyl:new T.CylinderGeometry(1,1,1,20),cone:new T.ConeGeometry(1,1,20),box:new T.BoxGeometry(1,1,1,1,1,1),tor:new T.TorusGeometry(1,0.3,10,24),
    cap:new T.CapsuleGeometry?new T.CapsuleGeometry(0.5,1,6,14):new T.CylinderGeometry(0.5,0.5,1,14),oct:new T.OctahedronGeometry(1,0),hemi:new T.SphereGeometry(1,20,10,0,Math.PI*2,0,Math.PI/2),
    star:(function(){var s=new T.Shape();for(var i=0;i<10;i++){var a=i/10*Math.PI*2-Math.PI/2,r=i%2?0.45:1;if(i)s.lineTo(Math.cos(a)*r,-Math.sin(a)*r);else s.moveTo(Math.cos(a)*r,-Math.sin(a)*r);}return new T.ExtrudeGeometry(s,{depth:0.3,bevelEnabled:false}).translate(0,0,-0.15);})(),
    tri:(function(){var s=new T.Shape();s.moveTo(-1,0);s.lineTo(1,0);s.lineTo(0,1);s.closePath();return new T.ExtrudeGeometry(s,{depth:1,bevelEnabled:false}).translate(0,0,-0.5);})(),
    heart:(function(){var s=new T.Shape();s.moveTo(0,-0.9);s.bezierCurveTo(-1.2,-0.1,-0.8,1.0,0,0.45);s.bezierCurveTo(0.8,1.0,1.2,-0.1,0,-0.9);return new T.ExtrudeGeometry(s,{depth:0.3,bevelEnabled:false,curveSegments:10}).translate(0,0,-0.15);})()};
  Object.keys(HG).forEach(function(k){HG[k].deleteAttribute&&HG[k].deleteAttribute('uv');if(HG[k].index)HG[k]=HG[k].toNonIndexed();});
  var hA=[],hGA=[],HB=new T.Matrix4(),hO=new T.Object3D();
  function hp(geo,col,x,y,z,sx,sy,sz,rx,ry,rz,gl){hO.position.set(x,y,z);hO.rotation.set(rx||0,ry||0,rz||0);hO.scale.set(sx,sy==null?sx:sy,sz==null?sx:sz);hO.updateMatrix();(gl?hGA:hA).push([HG[geo],col,new T.Matrix4().multiplyMatrices(HB,hO.matrix)]);}
  function hs(c,x,y,z,r,sy,sz,gl){hp('sph',c,x,y,z,r,r*(sy||1),r*(sz||sy||1),0,0,0,gl);}
  function hc(c,x,y0,z,r,h,gl,r2){hp('cyl',c,x,y0+h/2,z,r,h,r2||r,0,0,0,gl);}
  function hk(c,x,y0,z,r,h,gl){hp('cone',c,x,y0+h/2,z,r,h,r,0,0,0,gl);}
  function hb(c,x,y,z,w,h,d,gl,rx,ry,rz){hp('box',c,x,y,z,w,h,d,rx,ry,rz,gl);}
  function eyes(x,y,z,s,sep,pup){[-1,1].forEach(function(e){hs(0xffffff,x+e*sep,y,z,s);hs(pup||0x101018,x+e*sep,y,z+s*0.62,s*0.52);hs(0xffffff,x+e*sep+s*0.15,y+s*0.2,z+s*0.95,s*0.15,1,1,true);});}
  function smile(x,y,z,w,c){for(var i=0;i<7;i++){var a=(i/6-0.5)*2.2;hs(c||0x3a1020,x+Math.sin(a)*w,y-Math.cos(a)*w*0.45+w*0.2,z,w*0.12);}}
  var HERO={
    octopus:function(){var C=0x22e0ff,D=0x10a8f0;hs(C,0,1.55,0,0.62,1.12);hs(C,0,1.05,0.05,0.5,0.7);eyes(0,1.45,0.5,0.15,0.22);hs(0x8a3ad8,0,1.12,0.5,0.06);
      for(var t=0;t<8;t++){var a=t/8*Math.PI*2+0.2,cx=Math.sin(a),cz=Math.cos(a);for(var k=0;k<9;k++){var r=0.42+k*0.13,y=0.85-k*0.1+(k>5?(k-5)*0.12:0),rr=0.17-k*0.014;hs(k%2?C:D,cx*r,Math.max(rr,y),cz*r,rr);if(k%2)hs(0xd070ff,cx*r*1.02,Math.max(rr,y)-rr*0.6,cz*r*1.02,rr*0.32);}
        hp('tor',C,cx*1.65,0.2,cz*1.65,0.17,0.17,0.17,Math.PI/2,a,0);}
      // pirate hat
      hp('sph',0x3a2a8a,0,2.2,0,0.95,0.12,0.8);hp('sph',0x2a1a6a,0,2.42,-0.05,0.55,0.38,0.5);[[0,0.62,0.2],[-0.72,-0.25,0.0],[0.72,-0.25,0.0]].forEach(function(f){var a=Math.atan2(f[0],f[1]);hp('sph',0x4a3aa8,f[0]*1.05,2.42,f[1]*1.05,0.55,0.32,0.13,0.35,a,0);hp('ring',0xffb02a,f[0]*1.08,2.5,f[1]*1.08,0.5,0.22,1,0.35,a,0,true);});
      hs(0xffffff,0,2.5,0.52,0.13);[-1,1].forEach(function(s){hb(0xffffff,s*0.08,2.36,0.56,0.28,0.04,0.02,false,0,0,s*0.7);});},
    snowman:function(){hs(0xf4fbff,0,0.55,0,0.6);hs(0xf4fbff,0,1.4,0,0.45);hs(0xf4fbff,0,2.05,0,0.33);eyes(0,2.12,0.26,0.07,0.12);hp('cone',0xff8a2a,0,2.0,0.42,0.06,0.3,0.06,Math.PI/2,0,0);smile(0,1.9,0.3,0.12);
      hc(0x1a1a2a,0,2.3,0,0.36,0.05);hc(0x1a1a2a,0,2.33,0,0.24,0.4);hc(0xff4a7a,0,2.36,0,0.245,0.08);hp('tor',0xff4a7a,0,1.75,0,0.35,0.35,0.35,Math.PI/2,0,0);
      [-1,1].forEach(function(s){hb(0x6a4426,s*0.65,1.55,0,0.7,0.05,0.05,false,0,0,s*0.5);});[1.25,1.45,1.65].forEach(function(y){hs(0x1a1a2a,0,y,0.44,0.05);});
      for(var k=0;k<6;k++)hp('oct',0x9af0ff,Math.cos(k)*1.2,0.2+(k%3)*0.15,Math.sin(k)*0.8,0.15,0.4,0.15,0,k,0,true);},
    gummy:function(){var C=0xff4a8a;hs(C,0,0.75,0,0.6,1.1);hs(C,0,1.6,0,0.45);[-1,1].forEach(function(s){hs(C,s*0.33,1.95,0,0.15);hs(C,s*0.55,0.95,0.15,0.2,1.3);hs(C,s*0.32,0.18,0.1,0.22,0.9);});eyes(0,1.7,0.38,0.09,0.15);smile(0,1.5,0.42,0.12);hs(0xffffff,0,1.45,0.42,0.06);
      for(var k=0;k<5;k++)hs([0x7aff6a,0xffd23a,0x6ab0ff][k%3],Math.cos(k*1.3)*1.1,0.2,Math.sin(k*1.3)*0.8,0.18,0.8);},
    toucan:function(){hc(0x6a4426,0,0,0,0.08,1.4);hp('cyl',0x6a4426,0,1.35,0,0.06,1.2,0.06,0,0,Math.PI/2);hs(0x15151a,0,1.85,0,0.38,1.2);hs(0xfff4d0,0,1.8,0.22,0.24,1.1);hs(0x15151a,0,2.3,0.05,0.27);
      eyes(0,2.35,0.2,0.06,0.13,0x0a6aff);hp('sph',0xff8a1a,0,2.25,0.52,0.17,0.15,0.4);hs(0xffd23a,0,2.3,0.38,0.12);hs(0xff3a3a,0,2.25,0.86,0.06);hk(0x15151a,0,1.0,-0.15,0.15,0.5);
      for(var k=0;k<7;k++){hp('sph',[0x2a9a3a,0x3fb04a][k%2],Math.cos(k)*0.9,1.4+Math.sin(k*2)*0.1,Math.sin(k)*0.4-0.3,0.4,0.05,0.18,0,k,0.3);}hs(0xff6fa8,0.5,1.45,0.1,0.1,1,1,true);},
    dino:function(){var C=0x4ac85a,L=0xc8f07a;hs(C,0,1.1,0,0.65,0.9,1.1);hs(L,0,1.0,0.45,0.42,1);hs(C,0,1.95,0.35,0.42);hs(C,0,1.85,0.75,0.3,0.7);eyes(0,2.12,0.65,0.1,0.18);smile(0,1.8,0.98,0.14);
      for(var k=0;k<6;k++)hk(0xffd23a,0,1.6+(k<2?0.5-k*0.2:-(k-2)*0.25),0.1-k*0.22,0.1,0.25);for(var t=0;t<5;t++)hs(C,0,0.7-t*0.1,-0.7-t*0.28,0.35-t*0.06);
      [-1,1].forEach(function(s){hs(C,s*0.45,0.35,0.1,0.25,1.4);hs(C,s*0.4,1.25,0.6,0.1,1.6);});},
    cow:function(){hs(0xffffff,0,1.0,0,0.62,0.75,1.05);[[0.3,1.2,0.3],[-0.35,0.9,-0.2],[0.2,1.05,-0.6]].forEach(function(p){hs(0x15151a,p[0],p[1],p[2],0.24,0.7);});
      hs(0xffffff,0,1.45,0.82,0.36);hs(0xffa0b8,0,1.3,1.1,0.22,0.7);eyes(0,1.6,1.08,0.07,0.15);[-1,1].forEach(function(s){hk(0xfff0c0,s*0.25,1.75,0.8,0.05,0.2);hs(0xffffff,s*0.42,1.55,0.75,0.12,0.5);
      [0.35,-0.35].forEach(function(z){hc(0xffffff,s*0.32,0,z,0.1,0.55);hc(0x3a2a1a,s*0.32,0,z,0.11,0.1);});});hs(0xffd23a,0,1.12,0.95,0.07,1,1,true);},
    volcanoFace:function(){hk(0x3a2a2a,0,0,0,1.25,2.2);hk(0x2a1a1a,0,0,0,1.3,0.7);hc(0xff6a1a,0,2.0,0,0.32,0.2,true);for(var k=0;k<5;k++)hb(0xff7a1a,Math.cos(k*1.3)*0.6,1.2,Math.sin(k*1.3)*0.6+0.2,0.07,1.3,0.07,true,0.4*Math.sin(k*1.3),0,-0.4*Math.cos(k*1.3));
      [-1,1].forEach(function(s){hs(0xffd23a,s*0.28,1.2,0.62,0.12,1,1,true);});for(var i=0;i<7;i++){var a=(i/6-0.5)*2;hs(0xff8a2a,Math.sin(a)*0.3,0.9-Math.cos(a)*0.12,0.75,0.05,1,1,true);}},
    cactusHat:function(){var C=0x3aa84a;hp('cap',C,0,1.15,0,0.7,2.0,0.7);[-1,1].forEach(function(s){hp('cap',C,s*0.55,1.2,0,0.3,0.5,0.3,0,0,s*1.57);hp('cap',C,s*0.78,1.55,0,0.28,0.6,0.28);});eyes(0,1.65,0.32,0.09,0.13);smile(0,1.4,0.35,0.12);
      hp('cyl',0x8a5a2a,0,2.1,0,0.65,0.05,0.65);hc(0x8a5a2a,0,2.1,0,0.32,0.32);hc(0xff4a3a,0,2.13,0,0.33,0.07);for(var k=0;k<4;k++)hs(0xff6fa8,Math.cos(k)*0.2,2.0,Math.sin(k)*0.2,0.05,1,1,true);},
    robotBig:function(){var M=0x9aaabc,D=0x5a6a7a;hb(M,0,1.0,0,0.9,0.95,0.6);hb(M,0,1.8,0,0.65,0.5,0.5);[-1,1].forEach(function(s){hs(0x3affff,s*0.16,1.85,0.26,0.09,1,1,true);hc(D,s*0.3,0,0,0.13,0.55);hp('cyl',D,s*0.6,1.05,0,0.1,0.7,0.1,0,0,s*0.3);hs(M,s*0.75,0.75,0,0.14);});
      hc(D,0,2.05,0,0.02,0.3);hs(0xff3a6a,0,2.4,0,0.08,1,1,true);hb(0x3affff,0,1.05,0.31,0.45,0.25,0.02,true);for(var i=0;i<3;i++)hs([0xff3a6a,0xffd23a,0x7aff6a][i],-0.2+i*0.2,0.8,0.31,0.04,1,1,true);hb(D,0,1.65,0.26,0.3,0.05,0.02);},
    tiki:function(){hc(0x8a5a2a,0,0,0,0.55,2.0,false,0.5);hc(0x6a4020,0,0.6,0,0.58,0.12);hc(0x6a4020,0,1.3,0,0.56,0.12);[-1,1].forEach(function(s){hs(0xffd23a,s*0.2,1.6,0.45,0.13,1,0.5,true);hs(0x2a1a0a,s*0.2,1.6,0.5,0.06);});
      hb(0x2a1a0a,0,1.05,0.5,0.45,0.15,0.1);for(var i=0;i<5;i++)hb(0xffffff,-0.16+i*0.08,1.05,0.55,0.05,0.08,0.02);for(var k=0;k<9;k++){var a=k/9*Math.PI*2;hp('cone',[0x3aa84a,0x2a8a3a,0xffd23a][k%3],Math.cos(a)*0.3,2.35,Math.sin(a)*0.3,0.12,0.8,0.12,Math.sin(a)*0.5,0,-Math.cos(a)*0.5);}},
    mushroomFace:function(){hc(0xfff0d8,0,0,0,0.32,1.3,false,0.42);hp('hemi',0xe83a5a,0,1.2,0,1.05,0.7,1.05);for(var k=0;k<8;k++){var a=k*0.8;hs(0xffffff,Math.cos(a)*0.65,1.55+((k%3)*0.05),Math.sin(a)*0.65,0.12,0.6);}
      eyes(0,0.85,0.33,0.07,0.11);smile(0,0.65,0.38,0.1);for(var i=0;i<6;i++)hs(0xff9aff,Math.cos(i)*1.1,0.15+(i%2)*0.2,Math.sin(i)*1.0,0.1,1,1,true);},
    parrot:function(){hc(0x6a4426,0,0,0,0.06,1.6);hp('cyl',0x6a4426,0,1.6,0,0.05,0.9,0.05,0,0,Math.PI/2);hs(0x2ac84a,0,2.0,0,0.3,1.35);hs(0xff3a3a,0,2.45,0.05,0.24);eyes(0,2.5,0.2,0.05,0.1);hp('cone',0xffd23a,0,2.38,0.3,0.08,0.22,0.08,Math.PI/2+0.4,0,0);
      [-1,1].forEach(function(s){hp('sph',0x2a6aff,s*0.28,1.95,-0.05,0.1,0.32,0.22,0,0,s*0.3);});hp('cone',0x2a6aff,0,1.4,-0.1,0.12,0.6,0.12,Math.PI,0,0);
      hb(0x8a5a2a,0.9,0.25,0.2,0.6,0.4,0.4);hb(0xffd23a,0.9,0.5,0.2,0.62,0.06,0.42,true);for(var k=0;k<5;k++)hs(0xffd23a,0.75+k*0.07,0.52,0.2,0.06,0.4,1,true);},
    moonFace:function(){hs(0xffe27a,0,2.1,0,0.85,1,0.9);hp('ring',0xfff2a0,0,2.1,-0.05,0.95,0.95,1,0,0,0,true);[[0.3,2.4],[-0.35,1.8],[0.2,1.7]].forEach(function(c){hs(0xe8d88a,c[0],c[1],0.72,0.13,1,0.3);});[-1,1].forEach(function(s){hb(0x3a2a1a,s*0.25,2.25,0.8,0.18,0.03,0.02);});smile(0,2.0,0.82,0.18);
      hc(0x6a4426,0,0,0,0.05,1.25);for(var k=0;k<6;k++)hp('star',0xfff2a0,Math.cos(k)*1.4,1+k*0.3,Math.sin(k)*0.6,0.12,0.12,0.12,0,0,0,true);},
    coneFace:function(){hp('cone',0xe0a860,0,0.75,0,0.48,1.5,0.48,Math.PI,0,0);hs(0xffb8d8,0,1.6,0,0.52);hs(0xa8f0c8,0.1,2.05,0,0.45);hs(0xfff4d8,0,2.45,0,0.38);hs(0xff2a4a,0,2.9,0,0.12);hc(0x3aa84a,0,2.98,0,0.015,0.15);
      eyes(0,2.5,0.32,0.07,0.13);smile(0,2.33,0.35,0.1);for(var k=0;k<14;k++)hb([0xff6fa8,0x6ab0ff,0xffd23a,0x7aff6a][k%4],Math.cos(k)*0.38,1.8+k%3*0.25,Math.sin(k)*0.38,0.12,0.03,0.03,false,0,k,0);},
    crystalBig:function(){for(var k=0;k<9;k++){var a=k*0.7,o=k?0.3+k*0.04:0,h=k?0.9+(k%3)*0.4:2.2;hp('oct',[0xd08aff,0x8a6aff,0xff8ae8][k%3],Math.cos(a)*o,h*0.5,Math.sin(a)*o,0.22,h*0.55,0.22,Math.sin(a)*0.3*(k?1:0),0,Math.cos(a)*0.3*(k?1:0),k%2===0);}hs(0x2a1a4a,0,0.1,0,0.6,0.25);},
    // racing
    racecar:function(){hb(0xd8202a,0,0.4,0,0.9,0.3,2.0);hs(0xd8202a,0,0.45,0.95,0.45,0.32,0.4);hs(0x6ad0ff,0,0.68,-0.05,0.3,0.25,0.45);hb(0x15151a,0,0.95,-1.0,1.1,0.06,0.3);[-1,1].forEach(function(s){hb(0x15151a,s*0.4,0.75,-0.95,0.05,0.4,0.15);
      [0.65,-0.7].forEach(function(z){hp('cyl',0x15151a,s*0.55,0.3,z,0.3,0.25,0.3,0,0,Math.PI/2);hp('cyl',0xc8c8d0,s*0.68,0.3,z,0.14,0.02,0.14,0,0,Math.PI/2);});});
      hp('cyl',0xffffff,0.46,0.42,0,0.2,0.01,0.2,0,0,Math.PI/2);hb(0xffd400,0,0.56,0.4,0.9,0.02,0.15,true);hs(0xfff2a0,0.3,0.42,1.3,0.06,1,1,true);hs(0xfff2a0,-0.3,0.42,1.3,0.06,1,1,true);},
    racecar2:function(){HERO.racecar();HERO.trophyMini();},
    trophyMini:function(){hc(0x2a2a2a,1.6,0,0,0.3,0.3);hp('cone',0xffd23a,1.6,0.75,0,0.3,0.6,0.3,Math.PI,0,0,true);hp('tor',0xffd23a,1.6,1.05,0,0.3,0.3,0.3,Math.PI/2,0,0,true);},
    trophy:function(){hc(0x1a1a1a,0,0,0,0.6,0.35);hc(0x2a2a2a,0,0.35,0,0.45,0.3);hc(0xffd23a,0,0.65,0,0.08,0.5,true);hp('sph',0xffd23a,0,1.6,0,0.6,0.7,0.6,0,0,0,true);hc(0xffd23a,0,1.95,0,0.62,0.12,true);
      [-1,1].forEach(function(s){hp('tor',0xffd23a,s*0.62,1.6,0,0.25,0.25,0.25,0,0,0,true);});hp('star',0xffffff,0,1.55,0.6,0.18,0.18,0.18,0,0,0,true);},
    lights:function(){[-1,1].forEach(function(s){hc(0x2a2a2a,s*1.2,0,0,0.08,2.4);});hb(0x15151a,0,2.4,0,2.6,0.5,0.25);for(var i=0;i<5;i++)hs(i<3?0xff2a2a:0x2aff4a,-1+i*0.5,2.4,0.14,0.13,1,0.5,true);
      hb(0xffffff,0,1.95,0,2.4,0.3,0.05);for(var k=0;k<12;k++)hb(k%2?0x111111:0xffffff,-1.1+k*0.2,1.95,0.04,0.2,0.15,0.02);},
    // royal
    carriage:function(){var P=0xffb0e0;hs(P,0,1.25,0,0.75,0.85,0.95);for(var k=0;k<8;k++){var a=k/8*Math.PI*2;hs(0xff8ad0,Math.cos(a)*0.62,1.25,Math.sin(a)*0.78,0.25,2.5,0.5);}
      hp('hemi',0xffd34a,0,1.95,0,0.3,0.25,0.3,0,0,0,true);[[-1,1],[1,1],[-1,-1],[1,-1]].forEach(function(w){hp('tor',0xffd34a,w[0]*0.72,0.42,w[1]*0.55,0.4,0.4,0.4,0,Math.PI/2,0,true);hs(0xffd34a,w[0]*0.72,0.42,w[1]*0.55,0.08);});
      hs(0x8ad8ff,0,1.3,0.86,0.28,1.1,0.3,true);for(var i=0;i<5;i++)hk(0xffd34a,Math.cos(i*1.26)*0.18,2.15,Math.sin(i*1.26)*0.18,0.06,0.18,true);for(var j=0;j<8;j++)hp('star',0xfff4c0,Math.cos(j)*1.3,0.6+j*0.22,Math.sin(j)*0.5,0.08,0.08,0.08,0,0,0,true);},
    castleBig:function(){hb(0xe8d8f8,0,0.7,0,1.6,1.4,0.9);for(var i=-1;i<=1;i+=2){hc(0xe8d8f8,i*0.85,0,0,0.32,2.0);hk(0xff7ac8,i*0.85,2.0,0,0.4,0.8);hs(0xffd34a,i*0.85,2.85,0,0.06,1,1,true);}
      hc(0xe8d8f8,0,1.4,0,0.36,1.2);hk(0xff7ac8,0,2.6,0,0.45,0.95);hs(0xffd34a,0,3.6,0,0.07,1,1,true);hp('cyl',0x8a4ab0,0,0.45,0.45,0.32,0.03,0.45,Math.PI/2,0,0);hp('heart',0xff4a8a,0,1.15,0.47,0.16,0.16,0.16,0,0,0,true);
      for(var k=0;k<6;k++)hb(0xe8d8f8,-0.65+k*0.26,1.48,0.3,0.14,0.16,0.14);},
    crownBig:function(){hc(0xffd34a,0,0.6,0,0.75,0.55,true);for(var k=0;k<6;k++){var a=k/6*Math.PI*2;hk(0xffd34a,Math.cos(a)*0.62,1.1,Math.sin(a)*0.62,0.16,0.5,true);hs([0xff3a8a,0x6ab0ff,0x7aff8a][k%3],Math.cos(a)*0.76,0.85,Math.sin(a)*0.76,0.09);hs(0xffffff,Math.cos(a)*0.62,1.64,Math.sin(a)*0.62,0.06,1,1,true);}
      hc(0x8a3ab0,0,0,0,0.9,0.6);hp('tor',0xffffff,0,0.6,0,0.85,0.85,0.85,Math.PI/2,0,0);},
    frogPrince:function(){var C=0x5ad84a;hs(C,0,0.75,0,0.7,0.75);hs(0xd8ff9a,0,0.65,0.35,0.45,0.7);[-1,1].forEach(function(s){hs(C,s*0.3,1.3,0.2,0.22);hs(0xffffff,s*0.3,1.38,0.32,0.13);hs(0x101018,s*0.3,1.4,0.42,0.06);hs(C,s*0.6,0.2,0.3,0.25,0.4,1.3);});
      smile(0,0.95,0.68,0.25,0x2a5a1a);hc(0xffd34a,0,1.45,0,0.3,0.2,true);for(var k=0;k<5;k++){var a=k/5*Math.PI*2;hk(0xffd34a,Math.cos(a)*0.25,1.65,Math.sin(a)*0.25,0.07,0.18,true);}hp('heart',0xff4a8a,0.9,0.4,0.3,0.2,0.2,0.2,0,0,0,true);},
    // space
    rocketBig:function(){hc(0xf4f4ff,0,0.5,0,0.45,1.8);hk(0xff3a5a,0,2.3,0,0.45,0.8);hs(0x3ae8ff,0,1.6,0.4,0.17,1,0.4,true);hp('tor',0xb0b0c8,0,1.6,0.38,0.18,0.18,0.18);for(var k=0;k<3;k++){var a=k/3*Math.PI*2;hb(0xff3a5a,Math.cos(a)*0.5,0.6,Math.sin(a)*0.5,0.08,0.7,0.4,false,0,-a,0);}
      hk(0xff8a1a,0,-0.05,0,0.3,0.55,true);hp('cone',0xfff2a0,0,0.15,0,0.18,0.5,0.18,Math.PI,0,0,true);hc(0x5a5a7a,0,0.4,0,0.35,0.15);},
    alien:function(){var C=0x7aff6a;hp('cap',C,0,0.8,0,0.7,1.1,0.6);hs(C,0,1.75,0,0.55,0.85);[-1,1].forEach(function(s){hs(0x101018,s*0.22,1.8,0.42,0.17,1.3,0.5);hs(0xffffff,s*0.18,1.88,0.5,0.05,1,1,true);hc(C,s*0.2,2.15,0,0.02,0.35);hs(0xff4af0,s*0.2,2.55,0,0.08,1,1,true);});
      smile(0,1.5,0.48,0.12,0x1a4a1a);hp('tor',0x3ae8ff,0,0.25,0,0.9,0.9,0.4,Math.PI/2,0,0,true);},
    ringPlanet:function(){hc(0x3a3a5a,0,0,0,0.12,1.0);hs(0xff9a5a,0,1.8,0,0.8);hs(0xffc08a,0,2.1,0.2,0.6,0.3);hp('tor',0xfff0c0,0,1.8,0,1.3,1.3,0.15,1.2,0.3,0,true);hs(0xd0d0ff,1.4,2.6,0.3,0.2);},
    astronaut:function(){hp('cap',0xf4f4ff,0,0.9,0,0.65,0.8,0.55);hs(0xf4f4ff,0,1.7,0,0.45);hs(0x2a3aff,0,1.72,0.22,0.32,0.8,0.5,true);hs(0xffffff,0.1,1.85,0.36,0.06,1,1,true);hb(0xc8c8d8,0,1.0,-0.38,0.5,0.6,0.25);
      [-1,1].forEach(function(s){hp('cap',0xf4f4ff,s*0.48,1.0,0,0.2,0.5,0.2,0,0,s*0.4);hp('cap',0xf4f4ff,s*0.2,0.25,0,0.24,0.4,0.24);});hb(0xff3a5a,0,1.0,0.3,0.2,0.15,0.02,true);hc(0xc8c8d8,0.75,0.5,0,0.015,1.4);hb(0xff4a6a,0.95,1.8,0,0.4,0.25,0.01);}};
  // v19: characters for every hole — faces for the object heroes, plus a dragon, a unicorn and a tyre buddy
  function sub(x,y,z,sc,ry,f){var keep=HB.clone();HB.multiply(new T.Matrix4().makeRotationY(ry||0).scale(new T.Vector3(sc,sc,sc)).setPosition(x,y,z));f();HB.copy(keep);}
  function wrapFace(k,f){var o=HERO[k];HERO[k]=function(){o();f();};}
  wrapFace('racecar',function(){hs(0xffffff,0,0.74,0.24,0.17,0.75,0.35);eyes(0,0.76,0.3,0.1,0.14,0x1a4aff);hb(0x15151a,0,0.92,0.3,0.5,0.05,0.04,false,0.2,0,0);smile(0,0.36,1.36,0.16,0x1a0a0a);});
  wrapFace('trophy',function(){eyes(0,1.75,0.55,0.11,0.2);smile(0,1.45,0.6,0.15,0x7a4a00);hs(0xff8ab0,-0.35,1.5,0.5,0.08,0.6,0.3);hs(0xff8ab0,0.35,1.5,0.5,0.08,0.6,0.3);});
  wrapFace('rocketBig',function(){eyes(0,1.18,0.44,0.1,0.16);smile(0,0.92,0.45,0.13,0x2a0a1a);});
  wrapFace('ringPlanet',function(){eyes(0,1.95,0.72,0.13,0.26);smile(0,1.6,0.76,0.2,0x6a2a0a);hs(0xff6a8a,-0.45,1.7,0.62,0.1,0.6,0.3);hs(0xff6a8a,0.45,1.7,0.62,0.1,0.6,0.3);});
  wrapFace('crystalBig',function(){eyes(0,1.25,0.2,0.1,0.13,0x3a0a6a);smile(0,1.0,0.22,0.1,0x2a0a4a);});
  wrapFace('castleBig',function(){eyes(0,1.65,0.38,0.1,0.15);smile(0,1.42,0.38,0.12,0x5a2a6a);});
  HERO.dragon=function(){var C=0x46d86a,D=0x2aa84a,Y=0xffe07a,W=0xb06aff;
    hs(C,0,1.0,0,0.72,1.0,0.85);hs(Y,0,0.98,0.4,0.5,0.95,0.5);for(var i=0;i<4;i++)hb(0xf0c050,0,0.55+i*0.25,0.86-Math.abs(i-1.5)*0.04,0.42-Math.abs(i-1.5)*0.08,0.03,0.04);
    hs(C,0,1.75,0.22,0.36,0.9,0.8);hs(C,0,2.2,0.32,0.5,0.85,0.9);hs(C,0,2.05,0.78,0.34,0.62,0.55);hs(D,-0.11,2.12,1.05,0.05);hs(D,0.11,2.12,1.05,0.05);
    eyes(0,2.38,0.68,0.14,0.21);smile(0,1.92,0.98,0.16,0x1a3a1a);hb(0xffffff,-0.08,1.86,1.0,0.05,0.07,0.03);hb(0xffffff,0.08,1.86,1.0,0.05,0.07,0.03);
    [-1,1].forEach(function(e){hp('cone',0xfff0c0,e*0.26,2.75,0.18,0.09,0.42,0.09,-0.3,0,e*0.4);hs(C,e*0.44,2.5,0.3,0.12,0.6,0.35);
      hp('sph',W,e*0.95,1.75,-0.35,0.72,0.5,0.07,0.2,e*0.5,e*0.6,true);hp('sph',0xd8a8ff,e*0.88,1.72,-0.32,0.5,0.32,0.08,0.2,e*0.5,e*0.6);for(var f=0;f<3;f++)hp('cyl',D,e*(0.55+f*0.32),1.95-f*0.12,-0.35-f*0.06,0.03,0.6,0.03,0,e*0.5,e*(0.9+f*0.3));
      hs(C,e*0.48,0.32,0.32,0.3,0.75,1.2);for(var t=0;t<3;t++)hs(0xfff0c0,e*0.48+(t-1)*0.12,0.12,0.68,0.06);hs(C,e*0.55,1.2,0.48,0.14,1.7,1);});
    for(var k=0;k<7;k++){var a=k/6;hk(0xff7a2a,0,2.65-a*1.7+(k===0?0.05:0),-0.05-a*0.75,0.09-a*0.02,0.26);}
    for(var t2=0;t2<7;t2++){var u=t2/6,tx=0.25+Math.sin(u*2.4)*0.9,tz=-0.65-u*0.55;hs(C,tx,0.32-u*0.12,tz,0.3-u*0.19);if(t2%2)hk(0xff7a2a,tx,0.5-u*0.15,tz,0.06,0.18);}
    hp('cone',0xff7a2a,1.12,0.2,-1.2,0.12,0.3,0.05,0,0.4,-1.4);
    hc(0xffd34a,0,2.62,0.3,0.22,0.12,true);for(var c=0;c<5;c++){var ca=c/5*Math.PI*2;hk(0xffd34a,Math.cos(ca)*0.19,2.74,0.3+Math.sin(ca)*0.19,0.05,0.14,true);}
    for(var fl=0;fl<4;fl++)hs([0xffa02a,0xffd23a,0xff6a2a][fl%3],Math.sin(fl*1.7)*0.08,2.02+Math.cos(fl*1.3)*0.06,1.18+fl*0.13,0.06+fl*0.02,1,1,true);};
  HERO.unicorn=function(){var W=0xfff4ff,P=0xffb8e8;
    hs(W,0,1.05,0,0.58,0.62,0.88);[[-1,1],[1,1],[-1,-1],[1,-1]].forEach(function(l){hc(W,l[0]*0.3,0,l[1]*0.48,0.13,0.85);hc(0xb08aff,l[0]*0.3,0,l[1]*0.48,0.15,0.13);});
    hs(W,0,1.55,0.52,0.3,1.25,0.85);hs(W,0,2.05,0.72,0.36,0.9,1.0);hs(P,0,1.88,1.02,0.25,0.72,0.75);hs(0xd07ab8,-0.08,1.9,1.2,0.035);hs(0xd07ab8,0.08,1.9,1.2,0.035);
    eyes(0,2.16,0.98,0.1,0.19,0x8a3ad8);smile(0,1.8,1.12,0.1,0xa04a8a);[-1,1].forEach(function(e){hk(W,e*0.2,2.32,0.62,0.09,0.25);hs(0xff8ab8,e*0.3,2.0,0.98,0.07,0.6,0.3);});
    hp('cone',0xffd34a,0,2.6,0.92,0.075,0.6,0.075,0.45,0,0,true);hp('tor',0xffffff,0,2.45,0.85,0.08,0.08,0.08,1.1,0,0);
    var RB=[0xff4a6a,0xffa03a,0xffe04a,0x6aff8a,0x4ab0ff,0xb06aff];for(var m=0;m<6;m++){hs(RB[m],0,2.35-m*0.17,0.52-m*0.07,0.15,1,1,m%2===0);hs(RB[(m+3)%6],0,0.95-m*0.1,-0.85-m*0.06,0.15-m*0.01,1,1,m%2===1);}
    for(var s2=0;s2<6;s2++)hp('star',0xfff4c0,Math.cos(s2)*1.1,0.4+s2*0.3,Math.sin(s2)*0.5,0.09,0.09,0.09,0,0,0,true);};
  HERO.tyreBuddy=function(){for(var i=0;i<3;i++){hp('tor',0x1a1a20,0,0.3+i*0.52,0,0.5,0.5,0.62,Math.PI/2,0,0);hp('tor',[0xd82a2a,0xffffff,0xd82a2a][i],0,0.3+i*0.52,0,0.5,0.5,0.1,Math.PI/2,0,0,i===1);}
    hs(0xffffff,0,1.75,0.35,0.26,0.75,0.4);eyes(0,1.7,0.42,0.12,0.2);smile(0,1.38,0.62,0.18,0xffffff);
    [-1,1].forEach(function(e){hp('cyl',0x1a1a20,e*0.75,1.3,0.1,0.07,0.6,0.07,0,0,e*0.9);hs(0xffffff,e*1.0,1.55,0.15,0.16);});
    hc(0xc8c8d0,1.05,1.5,0.15,0.03,1.3);for(var a=0;a<4;a++)for(var b=0;b<3;b++)hb((a+b)%2?0x111111:0xffffff,1.25+a*0.16,2.55-b*0.16,0.15,0.16,0.16,0.02);
    hs(0xffd400,-0.9,0.25,0.4,0.15,0.6,1,true);hs(0xffd400,0.9,0.25,0.4,0.15,0.6,1,true);};
  HERO.castleDragon=function(){HERO.castleBig();sub(0.95,0.0,0.65,0.62,-0.5,HERO.dragon);};
  // ================= v21 course characters (one big cartoon character per hole) =================
  function h21HRe(fn,map){return function(){var a=hA.length,b=hGA.length;fn();for(var i=a;i<hA.length;i++)if(map[hA[i][1]]!=null)hA[i][1]=map[hA[i][1]];for(var j=b;j<hGA.length;j++)if(map[hGA[j][1]]!=null)hGA[j][1]=map[hGA[j][1]];};}
  function h21HWith(fn,extra){return function(){fn();extra();};}
  function h21Face(x,y,z,s,pup,mc){eyes(x,y,z,s*0.11,s*0.18,pup);smile(x,y-s*0.24,z+s*0.04,s*0.14,mc);hs(0xff8ab0,x-s*0.3,y-s*0.16,z-s*0.02,s*0.07,0.6,0.3);hs(0xff8ab0,x+s*0.3,y-s*0.16,z-s*0.02,s*0.07,0.6,0.3);}
  function h21Crown(x,y,z,r,c,gem){hc(c||0xffd34a,x,y,z,r,r*0.5,true);for(var i=0;i<5;i++){var a=i/5*6.28;hk(c||0xffd34a,x+Math.cos(a)*r*0.85,y+r*0.5,z+Math.sin(a)*r*0.85,r*0.22,r*0.5,true);}hs(gem||0xff3a6a,x,y+r*0.3,z+r,r*0.18,1,1,true);}
  function h21PirHat(x,y,z,s){hp('sph',0x1a1a24,x,y,z,s,0.14,s*0.8);hp('sph',0x22222e,x,y+s*0.2,z,s*0.55,0.42,s*0.5);hs(0xffffff,x,y+s*0.28,z+s*0.5,s*0.12);hp('ring',0xffd34a,x,y+s*0.05,z,s*0.9,s*0.12,s*0.72,Math.PI/2,0,0,true);}
  // biped: c body, h head colour, s scale-ish; o: belly, ears, horns, hat, feet colour, arms colour
  function h21Biped(c,o){o=o||{};var h=o.head||c;hs(c,0,0.95,0,0.6,1.15,0.85);if(o.belly)hs(o.belly,0,0.9,0.32,0.42,1.05,0.6);hs(h,0,1.95,0.05,0.5,0.95,0.9);h21Face(0,2.0,0.5,1.0,o.pup,o.mc);
    [-1,1].forEach(function(e){hs(o.arm||c,e*0.62,1.15,0.1,0.17,1.9,1);hs(o.feet||c,e*0.3,0.16,0.18,0.22,0.65,1.4);
      if(o.ears==='round')hs(h,e*0.4,2.35,0,0.16,1,0.5);if(o.ears==='point')hk(h,e*0.3,2.25,0,0.12,0.38);if(o.ears==='long'){hs(h,e*0.18,2.75,0,0.12,3.2,0.6);hs(o.inner||0xffb8d8,e*0.18,2.75,0.06,0.07,2.6,0.3);}
      if(o.horns)hp('cone',o.horns,e*0.32,2.4,0,0.08,0.4,0.08,0,0,-e*0.5);});
    if(o.top)o.top();}
  // quadruped facing +z
  function h21Quad(c,o){o=o||{};var L=o.len||1,H=o.leg||0.5;hs(c,0,H+0.42,0,0.55,0.8,1.05*L);if(o.belly)hs(o.belly,0,H+0.3,0.1,0.45,0.6,0.85*L);
    [[-1,1],[1,1],[-1,-1],[1,-1]].forEach(function(l){hc(o.legC||c,l[0]*0.3,0,l[1]*0.42*L,0.14,H+0.25);hs(o.foot||o.legC||c,l[0]*0.3,0.06,l[1]*0.42*L+0.04,0.16,0.5,1.2);});
    var nk=o.neck||0,hy=H+0.75+nk,hz=0.55*L+0.15+(nk?0.2:0);if(nk)for(var i=0;i<5;i++)hs(c,0,H+0.5+i*nk/5,0.45*L+i*0.05,0.24,1,1);
    hs(o.headC||c,0,hy,hz,0.4*(o.hs||1));if(o.snout)hs(o.snout,0,hy-0.12,hz+0.32*(o.hs||1),0.22*(o.hs||1),0.75,0.9);h21Face(0,hy+0.08,hz+0.34*(o.hs||1),0.9*(o.hs||1),o.pup);
    [-1,1].forEach(function(e){if(o.ears==='round')hs(o.headC||c,e*0.3,hy+0.32,hz-0.05,0.13,1,0.5);if(o.ears==='point'){hk(o.headC||c,e*0.22,hy+0.25,hz-0.05,0.12,0.36);hk(0xffd0e0,e*0.22,hy+0.27,hz-0.02,0.06,0.25);}
      if(o.ears==='flop')hs(o.headC||c,e*0.4,hy,hz-0.05,0.12,1.6,0.4);if(o.horns)hp('cone',o.horns,e*0.2,hy+0.38,hz+0.05,0.06,0.35,0.06,0.3,0,-e*0.35);
      if(o.antler){hp('cyl',0x8a5a2a,e*0.25,hy+0.55,hz-0.05,0.03,0.5,0.03,0,0,-e*0.5);hp('cyl',0x8a5a2a,e*0.42,hy+0.75,hz-0.05,0.025,0.3,0.025,0,0,-e*0.1);hp('cyl',0x8a5a2a,e*0.3,hy+0.8,hz,0.025,0.25,0.025,0.6,0,-e*0.2);}
      if(o.tusk)hp('cone',0xfff4e0,e*0.18,hy-0.3,hz+0.35,0.05,0.4,0.05,2.4,0,-e*0.3);});
    if(o.tail==='bush'){hs(o.tailC||c,0,H+0.5,-0.62*L,0.22,1,1.6);hs(0xffffff,0,H+0.55,-0.95*L,0.13);}else if(o.tail==='long')for(var t=0;t<5;t++)hs(c,0,H+0.4-t*0.06,-0.55*L-t*0.22,0.2-t*0.03);else if(o.tail)hs(o.tailC||c,0,H+0.55,-0.6*L,0.1);
    if(o.top)o.top(hy,hz);}
  function h21Bird(c,o){o=o||{};hs(c,0,1.0,0,0.62,1.1,0.9);if(o.belly)hs(o.belly,0,0.95,0.3,0.48,1.0,0.6);hs(o.head||c,0,1.85,0.05,0.42);h21Face(0,1.9,0.42,0.95,o.pup);
    hp('cone',o.beak||0xffa02a,0,1.72,0.5,0.1,0.3,0.1,Math.PI/2,0,0);[-1,1].forEach(function(e){hp('sph',o.wing||c,e*0.62,1.05,-0.05,0.18,0.6,0.42,0,0,e*0.35);hp('sph',0xffa02a,e*0.25,0.08,0.2,0.18,0.06,0.28);});
    if(o.crest)for(var i=0;i<3;i++)hp('cone',o.crest,0,2.25,0-i*0.12,0.06,0.35,0.06,-0.5-i*0.3,0,0);if(o.top)o.top();}
  function h21SeaC(c,o){o=o||{};hc(0x2a8ad8,0,0,0,1.0,0.05);hp('tor',0xbfefff,0,0.05,0,0.95,0.95,0.3,Math.PI/2,0,0,true);hs(c,0,0.85,0,0.62,1.2,0.75);if(o.belly)hs(o.belly,0,0.75,0.3,0.45,1.05,0.55);h21Face(0,1.35,0.5,1.0,o.pup);
    [-1,1].forEach(function(e){hp('sph',o.fin||c,e*0.6,0.65,0.15,0.12,0.4,0.25,0.3,0,e*0.8);});hp('sph',o.fin||c,0,0.25,-0.75,0.5,0.1,0.25,0,0,0);if(o.top)o.top();}
  function h21Blob(c,o){o=o||{};hs(c,0,0.8,0,0.8,o.sy||1,0.8);h21Face(0,1.0,0.68,1.15,o.pup,o.mc);if(o.top)o.top();}
  var H21={
    // ---- Icy Kingdom
    polarBear:function(){h21Quad(0xf8fbff,{ears:'round',snout:0xf0f4f8,tail:true,len:1.05});hs(0x1a1a24,0,1.15,1.17,0.06);},
    penguin:function(){h21Bird(0x1a1a2a,{belly:0xffffff,beak:0xffa02a,wing:0x1a1a2a});hp('tor',0xff4a7a,0,1.55,0,0.4,0.4,0.25,Math.PI/2,0,0);},
    yeti:function(){h21Biped(0xf4f8ff,{belly:0xd8e8f8,head:0xffffff,horns:0xbfd8f0,feet:0xbfd8f0});for(var i=0;i<8;i++)hs(0xffffff,Math.cos(i)*0.55,0.6+(i%3)*0.4,Math.sin(i)*0.5,0.15);},
    seal:function(){h21SeaC(0x9aa8b8,{belly:0xd8e0e8,fin:0x7a8898});hs(0x1a1a24,0,1.22,0.68,0.06);hs(0xff4a8a,0,2.12,0,0.22);},
    arcticFox:function(){h21Quad(0xffffff,{ears:'point',snout:0xffffff,tail:'bush',tailC:0xf4f8ff,len:0.95,leg:0.4});hs(0x1a1a24,0,0.98,1.2,0.05);},
    snowOwl:function(){h21Bird(0xffffff,{belly:0xf0f4ff,beak:0xffc02a,wing:0xe8eef8,pup:0x2a1a00,top:function(){[-1,1].forEach(function(e){hk(0xffffff,e*0.25,2.15,0,0.08,0.25);});for(var i=0;i<6;i++)hs(0x2a2a3a,Math.cos(i)*0.3,0.9+i*0.12,0.5,0.03);}});},
    iceQueen:function(){hk(0xbfefff,0,0,0,0.85,1.6);hk(0xffffff,0,0.6,0.1,0.55,1.0);hs(0xd8f4ff,0,1.6,0,0.32,1.2,0.8);hs(0xfff0f4,0,2.15,0.05,0.34);h21Face(0,2.18,0.38,0.75,0x2a6ad8);hs(0xf4f8ff,0,2.3,-0.12,0.36,0.9,0.9);hs(0xf4f8ff,0,1.7,-0.3,0.2,2.2,0.6);h21Crown(0,2.45,0,0.2,0xbff4ff,0x6ad0ff);
      [-1,1].forEach(function(e){hs(0xd8f4ff,e*0.42,1.5,0.05,0.1,2,1);});hc(0xbfe8ff,0,0,0,1.0,0.12);for(var k=0;k<6;k++)hp('oct',0xbff4ff,Math.cos(k)*0.95,0.3,Math.sin(k)*0.95,0.1,0.3,0.1,0,0,0,true);},
    reindeer:function(){h21Quad(0x9a6234,{belly:0xd8b080,antler:true,ears:'flop',snout:0xb8845a,tail:true,leg:0.6});hs(0xff2a2a,0,1.45,1.25,0.09,1,1,true);},
    crystalTroll:function(){h21Biped(0x8a6ad8,{belly:0xb8a0f0,ears:'point',feet:0x5a3aa8,top:function(){for(var i=0;i<6;i++)hp('oct',[0xd0aaff,0x9af0ff][i%2],(i-2.5)*0.15,2.45+(i%2)*0.1,-0.1,0.09,0.3,0.09,0,0,(i-2.5)*0.2,true);}});},
    huskySled:function(){h21Quad(0x8a92a0,{belly:0xffffff,ears:'point',snout:0xffffff,tail:'bush',tailC:0xffffff,leg:0.45,pup:0x3a8aff});hb(0xc8783a,0,0.25,-1.4,0.9,0.12,0.9);[-1,1].forEach(function(e){hb(0xd83a3a,e*0.45,0.12,-1.3,0.06,0.06,1.3);});hp('cyl',0xd83a3a,0,0.6,-0.95,0.03,0.9,0.03,1.2,0,0);},
    snowAngel:function(){h21Biped(0xffffff,{head:0xfff0f4,belly:0xf4f8ff,feet:0xf0f4ff,top:function(){hp('ring',0xffe07a,0,2.6,0,0.3,0.3,0.3,Math.PI/2,0,0,true);[-1,1].forEach(function(e){hp('sph',0xf4fbff,e*0.75,1.6,-0.35,0.5,0.75,0.08,0,e*0.5,e*0.5,true);});}});},
    mountainGoat:function(){h21Quad(0xf4f0e8,{horns:0xb8a888,ears:'flop',snout:0xe8e0d0,tail:true,leg:0.6,top:function(hy,hz){hp('cone',0xe8e0d0,0,hy-0.45,hz+0.2,0.08,0.3,0.06,Math.PI,0,0);}});},
    narwhal:function(){h21SeaC(0x6a9ad8,{belly:0xd8ecff,fin:0x4a7ab8,top:function(){hp('cone',0xfff4e0,0,1.95,0.35,0.06,0.9,0.06,-0.5,0,0);}});},
    skatingBunny:function(){h21Biped(0xfff4fa,{ears:'long',belly:0xffffff,feet:0xffffff,top:function(){hp('tor',0x6ab0ff,0,1.6,0,0.42,0.42,0.3,Math.PI/2,0,0);[-1,1].forEach(function(e){hb(0xc8d8e8,e*0.3,0.02,0.2,0.05,0.04,0.6,true);});}});},
    snowglobe:function(){hc(0x8a5a2a,0,0,0,0.75,0.35,false,0.75);hp('tor',0xffd34a,0,0.35,0,0.72,0.72,0.3,Math.PI/2,0,0,true);var o=HB.clone();hs(0xffffff,0,0.6,0,0.35);hs(0xffffff,0,1.05,0,0.26);hs(0xffffff,0,1.4,0,0.18);eyes(0,1.45,0.15,0.04,0.07);hp('cone',0xff8a2a,0,1.4,0.24,0.03,0.12,0.03,Math.PI/2,0,0);
      hs(0xbfefff,0,1.35,0,1.0,1,1,true);for(var i=0;i<14;i++)hs(0xffffff,Math.cos(i*2.1)*0.6,0.6+(i%5)*0.25,Math.sin(i*2.1)*0.6,0.04,1,1,true);h21Face(0,0.2,0.8,0.8);},
    iceDragon:null,
    snowKing:function(){h21Biped(0xf4f8ff,{head:0xffe8d8,belly:0x6ab0ff,arm:0x6ab0ff,feet:0x3a5a9a,top:function(){hs(0xffffff,0,1.75,0.38,0.32,1.3,0.6);h21Crown(0,2.42,0,0.24,0xbff4ff,0x3a8aff);hp('sph',0x3a6ad8,0,1.2,-0.4,0.75,1.3,0.2);hc(0xd8f4ff,0.85,0,0.2,0.04,2.0);hp('oct',0x9af0ff,0.85,2.1,0.2,0.12,0.22,0.12,0,0,0,true);}});},
    // ---- Dinosaur Island
    babyDino:function(){hs(0xfff4e0,0,0.55,0,0.62,0.85,1);for(var i=0;i<8;i++){var a=i/8*6.28;hk(0xfff4e0,Math.cos(a)*0.55,0.75,Math.sin(a)*0.55,0.13,0.25);}hs(0x7ad86a,0,1.25,0.05,0.42);hs(0x7ad86a,0,1.15,0.35,0.26,0.75,0.9);h21Face(0,1.35,0.4,0.9);for(var j=0;j<4;j++)hs(0xfff4e0,Math.cos(j*1.7)*0.7,0.12,Math.sin(j*1.7)*0.7,0.12);hp('sph',0xfff4e0,0,1.68,0,0.3,0.12,0.3);},
    stegosaurus:function(){h21Quad(0x5ab85a,{belly:0xc8f07a,tail:'long',hs:0.75,leg:0.4,top:function(){for(var i=0;i<6;i++)hp('tri',[0xffa02a,0xff6a2a][i%2],0,1.3-Math.abs(i-2.5)*0.08,0.5-i*0.22,0.2,0.4-Math.abs(i-2.5)*0.06,0.05,0,Math.PI/2,0);}});},
    trex:function(){var C=0x4ac85a;hs(C,0,1.0,0,0.6,1.0,0.8);hs(0xc8f07a,0,0.95,0.3,0.42,0.9,0.55);hs(C,0,2.0,0.25,0.5,0.8,0.9);hs(C,0,1.88,0.65,0.38,0.6,0.7);h21Face(0,2.15,0.6,1.0);for(var i=0;i<5;i++)hk(0xffffff,(i-2)*0.1,1.68,0.9,0.03,-0.08);
      [-1,1].forEach(function(e){hs(C,e*0.4,0.4,0.1,0.25,1.5,1.2);hs(C,e*0.5,1.35,0.5,0.08,1.2,1);});for(var t=0;t<5;t++)hs(C,0,0.6-t*0.08,-0.6-t*0.25,0.3-t*0.05);},
    mammoth:function(){h21Quad(0x8a5a3a,{trunk:1,ears:'flop',tusk:true,tail:true,leg:0.55,hs:1.15,top:function(hy,hz){for(var i=0;i<4;i++)hs(0x8a5a3a,0,hy-0.25-i*0.18,hz+0.42+i*0.05,0.12-i*0.015);hs(0x6a3a22,0,hy+0.4,hz-0.1,0.2,0.6,1);}});},
    fossilDino:function(){var W=0xfff4e0;for(var i=0;i<6;i++)hp('tor',W,0,1.0,0.5-i*0.2,0.35-Math.abs(i-2.5)*0.04,0.4,0.35,0,Math.PI/2,0);hc(W,0,0.95,-0.7,0.06,0.0001);hp('cyl',W,0,1.2,0,0.06,1.6,0.06,Math.PI/2,0,0);hs(W,0,1.65,0.95,0.32,0.85,1.1);h21Face(0,1.72,1.25,0.8,0x101010,0x101010);
      [[-1,1],[1,1],[-1,-1],[1,-1]].forEach(function(l){hc(W,l[0]*0.25,0,l[1]*0.4,0.05,1.0);});for(var t=0;t<6;t++)hs(W,0,1.15-t*0.06,-0.85-t*0.2,0.07);},
    pterodactyl:function(){h21Bird(0xff8a4a,{belly:0xffd0a0,beak:0xffd23a,wing:0xff6a3a,crest:0xd8501a,top:function(){[-1,1].forEach(function(e){hp('tri',0xff6a3a,e*0.9,1.4,0,0.7,0.5,0.04,0,0,e*-0.3);});}});},
    raptor:function(){var C=0x3aa8b8;hs(C,0,1.05,0,0.45,0.9,1.0);hs(C,0,1.75,0.4,0.33,0.8,1.0);h21Face(0,1.85,0.68,0.85);for(var i=0;i<4;i++)hb(0x1a5a6a,0,1.1+i*0.15,-0.1,0.9,0.04,0.6);[-1,1].forEach(function(e){hs(C,e*0.3,0.45,0.1,0.18,1.8,1);hs(C,e*0.4,1.3,0.45,0.06,1.5,1);hk(0xffffff,e*0.3,0.05,0.35,0.05,0.12);});for(var t=0;t<5;t++)hs(C,0,0.9-t*0.04,-0.5-t*0.22,0.22-t*0.035);hp('cone',0xff4a6a,0,2.12,0.3,0.07,0.3,0.07,-0.6,0,0);},
    dinoTurtle:function(){h21Quad(0x6ac85a,{leg:0.25,hs:0.8,tail:true,top:function(){hp('hemi',0x3a8a4a,0,0.55,0,0.85,0.75,1.0);for(var i=0;i<6;i++)hp('hemi',0x5aa85a,Math.cos(i)*0.4,0.98+(i%2)*0.08,Math.sin(i)*0.45,0.2,0.08,0.2);hp('sph',0x8ad8ff,0.7,1.6,0,0.04,0.6,0.04);}});},
    brontosaurus:function(){h21Quad(0x8a7ad8,{belly:0xc8b8ff,neck:1.4,tail:'long',hs:0.75,leg:0.7});},
    fireSalamander:function(){h21Quad(0x1a1a24,{leg:0.12,len:1.2,hs:0.85,tail:'long',top:function(){for(var i=0;i<8;i++)hs(0xffa01a,Math.cos(i*2.3)*0.3,0.62+(i%2)*0.08,0.5-i*0.15,0.1,0.6,1,true);for(var f=0;f<4;f++)hs([0xff6a1a,0xffd23a][f%2],Math.sin(f)*0.08,1.0+f*0.12,-1.3,0.09,1,1,true);}});},
    triceratops:function(){h21Quad(0x5a8ad8,{belly:0xa8c8ff,leg:0.45,hs:1.05,tail:true,top:function(hy,hz){hp('sph',0x3a6ab8,0,hy+0.2,hz-0.2,0.6,0.5,0.1);[-1,1].forEach(function(e){hp('cone',0xfff4e0,e*0.18,hy+0.3,hz+0.25,0.06,0.5,0.06,1.2,0,-e*0.2);});hp('cone',0xfff4e0,0,hy-0.05,hz+0.55,0.05,0.25,0.05,1.3,0,0);}});},
    caveman:function(){h21Biped(0xd8945a,{head:0xf0b080,belly:0x8a5a2a,feet:0xf0b080,top:function(){hs(0x5a3a1a,0,2.3,-0.05,0.5,0.55,0.9);hs(0x5a3a1a,0,1.7,0.38,0.3,0.5,0.4);hp('cyl',0x8a5a2a,0.8,1.3,0.2,0.07,1.0,0.07,0,0,-0.6);hs(0x8a5a2a,1.15,1.8,0.2,0.16,1.4,1);}});},
    monkey:function(){h21Biped(0x8a5a2a,{belly:0xe8b880,head:0x8a5a2a,ears:'round',feet:0x6a3a1a,top:function(){hs(0xf0c890,0,1.88,0.35,0.3,0.7,0.5);for(var t=0;t<6;t++)hs(0x8a5a2a,0.3+Math.sin(t)*0.3,0.4+t*0.15,-0.5-t*0.05,0.07);}});},
    ankylosaurus:function(){h21Quad(0xb88a4a,{leg:0.3,len:1.1,hs:0.8,tail:'long',top:function(){hp('hemi',0x8a6a3a,0,0.68,0,0.65,0.45,1.1);for(var i=0;i<10;i++)hk(0xfff4e0,Math.cos(i*1.9)*0.45,0.8+(i%2)*0.1,Math.sin(i*1.9)*0.8,0.06,0.18);hs(0x6a4a2a,0,0.5,-1.6,0.25,0.8,1);}});},
    paleontologist:function(){h21Biped(0xc8a05a,{head:0xffd8b8,belly:0xe8d8a8,feet:0x5a3a1a,top:function(){hp('cyl',0xd8b880,0,2.38,0,0.7,0.04,0.7);hc(0xd8b880,0,2.38,0,0.38,0.3);hc(0x8a5a2a,0,2.38,0,0.385,0.06);hp('tor',0x3a3a4a,0,1.98,0.42,0.1,0.1,0.1,0,0,0);hp('cyl',0xfff4e0,-0.8,1.2,0.2,0.05,0.7,0.05,0,0,0.8);}});},
    spinosaurus:function(){var C=0x3a9a8a;hs(C,0,1.0,0,0.55,0.9,1.0);hs(C,0,1.8,0.45,0.35,0.75,1.2);h21Face(0,1.95,0.8,0.85);hp('sph',0xff6a3a,0,1.7,-0.05,0.08,0.8,0.7,0,0,0);[-1,1].forEach(function(e){hs(C,e*0.35,0.4,0.1,0.22,1.6,1.2);});for(var t=0;t<5;t++)hs(C,0,0.75-t*0.06,-0.6-t*0.25,0.25-t*0.04);},
    giantTrex:null,
    // ---- Candy Kingdom
    lollipopKid:function(){h21Biped(0x6ab0ff,{head:0xffe0c8,belly:0xffffff,feet:0xff4a8a,top:function(){hp('cyl',0xffffff,0.75,1.3,0.15,0.03,1.6,0.03);hp('cyl',0xff4a8a,0.75,2.2,0.15,0.4,0.08,0.4,Math.PI/2,0,0);hp('tor',0xffffff,0.75,2.2,0.2,0.26,0.26,0.4,0,0,0);hs(0xff6ab0,0,2.42,0,0.4,0.4,0.9);}});},
    chocFrog:function(){h21Quad(0x6a3a1a,{leg:0.15,len:0.8,belly:0x9a6a3a,hs:1.1,top:function(hy,hz){[-1,1].forEach(function(e){hs(0x6a3a1a,e*0.22,hy+0.3,hz,0.15);hs(0xffffff,e*0.4,0.15,0.55,0.15,0.5,1.4);});for(var i=0;i<8;i++)hb([0xff4a8a,0x6aff8a,0xffd23a][i%3],Math.cos(i)*0.4,1.05,Math.sin(i)*0.5,0.08,0.02,0.02,true,0,i,0);}});},
    pepperPenguin:null,
    cottonSheep:function(){h21Quad(0x3a2a3a,{leg:0.45,headC:0x3a2a3a,ears:'flop',top:function(){for(var i=0;i<14;i++)hs([0xffb8e8,0xd8b8ff,0xffffff][i%3],Math.cos(i*2.3)*0.4,0.95+(i%4)*0.12,Math.sin(i*2.3)*0.5,0.28);hs(0xffb8e8,0,1.62,0.75,0.25);}});},
    cupcakeQueen:function(){hc(0xff8ac8,0,0,0,0.7,0.9,false,0.85);for(var i=0;i<10;i++){var a=i/10*6.28;hb(0xffffff,Math.cos(a)*0.73,0.45,Math.sin(a)*0.73,0.03,0.9,0.05,false,0,-a,0);}hs(0xfff0f8,0,1.05,0,0.85,0.45,0.85);hs(0xffd8f0,0,1.4,0,0.6,0.45,0.6);hs(0xfff0f8,0,1.7,0,0.35,0.5,0.35);h21Face(0,0.55,0.82,1.0);h21Crown(0,1.85,0,0.2);},
    jellyBean:function(){hp('cap',0x6aff8a,0,1.0,0,1.0,1.6,0.8,0,0,0.25);h21Face(0.08,1.2,0.42,0.95);hs(0xffffff,-0.25,1.5,0.32,0.12,1,0.4,true);[-1,1].forEach(function(e){hs(0x6aff8a,e*0.25,0.15,0.2,0.18,0.6,1.3);});},
    marshmallowMan:function(){hc(0xffffff,0,0.15,0,0.6,1.1);hc(0xfff0f4,0,1.25,0,0.6,0.08);hc(0xffffff,0,1.33,0,0.45,0.8);h21Face(0,1.8,0.45,1.0);[-1,1].forEach(function(e){hc(0xffffff,e*0.75,0.6,0,0.17,0.7);hc(0xffffff,e*0.3,0,0.1,0.2,0.2);});hp('tor',0xff6ab0,0,1.27,0,0.6,0.6,0.15,Math.PI/2,0,0);},
    donutCop:function(){hp('tor',0xe8a860,0,1.1,0,0.75,0.75,0.9,0,0,0);hp('tor',0xff6ab0,0,1.1,0.08,0.76,0.76,0.75,0,0,0);for(var i=0;i<12;i++){var a=i/12*6.28;hb([0xffd23a,0x6aff8a,0x6ab0ff][i%3],Math.cos(a)*0.75,1.1+Math.sin(a)*0.75,0.3,0.08,0.02,0.02,true,0,0,a);}h21Face(0,1.65,0.3,0.7);hc(0x1a2a6a,0,1.95,0,0.3,0.2);hp('cyl',0x1a2a6a,0,1.95,0.1,0.4,0.03,0.35);hp('star',0xffd34a,0,2.07,0.3,0.08,0.08,0.08,0,0,0,true);[-1,1].forEach(function(e){hc(0xe8a860,e*0.4,0,0,0.12,0.4);});},
    licoriceSnake:function(){for(var i=0;i<16;i++){var a=i*0.55,r=0.75-i*0.03;hs(i%2?0x1a1a1a:0xd82a3a,Math.cos(a)*r,0.2+i*0.05,Math.sin(a)*r,0.22);}hs(0xd82a3a,0,1.35,0.2,0.33);h21Face(0,1.42,0.5,0.8);hp('cone',0xff4a6a,0,1.22,0.55,0.03,0.2,0.03,Math.PI/2,0,0);},
    gingerbreadMan:function(){var C=0xb8743a;hp('cap',C,0,1.0,0,1.1,0.9,0.4);hs(C,0,1.95,0,0.45,1,0.5);h21Face(0,2.0,0.22,0.95,0x101010,0xffffff);[-1,1].forEach(function(e){hp('cap',C,e*0.7,1.25,0,0.32,0.8,0.32,0,0,e*1.2);hp('cap',C,e*0.3,0.25,0,0.32,0.7,0.32,0,0,e*0.25);});[0.8,1.05,1.3].forEach(function(y){hs([0xff4a6a,0x6aff8a,0xffffff][Math.round(y*4)%3],0,y,0.22,0.07);});for(var i=0;i<5;i++)hb(0xffffff,(i-2)*0.12,0.55,0.21,0.08,0.02,0.02);},
    caramelTurtle:null,candyTroll:null,
    gumBlob:function(){h21Blob(0xff7ac8,{sy:0.9,top:function(){hs(0xff9ad8,0.35,1.55,0.3,0.32,1,1,true);hs(0xffffff,-0.3,1.2,0.6,0.1,1,0.4,true);}});},
    taffyCat:function(){h21Quad(0xffc8e8,{ears:'point',snout:0xffffff,tail:'long',leg:0.45,pup:0x3a8aff,top:function(){for(var i=0;i<5;i++)hb([0xb0e8ff,0xfff0a0][i%2],0,1.0,0.4-i*0.22,0.9,0.03,0.08);}});},
    birthdayCake:function(){hc(0xfff0f8,0,0,0,0.85,0.6);hc(0xff8ac8,0,0.6,0,0.86,0.08);hc(0xfff0f8,0,0.68,0,0.6,0.5);hc(0x8ad8ff,0,1.18,0,0.61,0.08);hc(0xfff0f8,0,1.26,0,0.4,0.4);h21Face(0,0.4,0.86,0.9);for(var i=0;i<5;i++){var a=i/5*6.28;hc([0xff4a6a,0x6ab0ff,0xffd23a][i%3],Math.cos(a)*0.25,1.66,Math.sin(a)*0.25,0.03,0.3);hs(0xffd23a,Math.cos(a)*0.25,2.02,Math.sin(a)*0.25,0.05,1.6,1,true);}},
    candyQueen:function(){hk(0xff6ab0,0,0,0,0.85,1.5);for(var i=0;i<8;i++){var a=i/8*6.28;hb(0xffffff,Math.cos(a)*0.55,0.6,Math.sin(a)*0.55,0.05,1.1,0.05,false,0.15*Math.sin(a),0,-0.15*Math.cos(a));}hs(0xffb8e8,0,1.55,0,0.32,1.2,0.8);hs(0xffe0c8,0,2.1,0.05,0.34);h21Face(0,2.12,0.38,0.75);hs(0xd84a9a,0,2.3,-0.12,0.37,0.9,0.9);h21Crown(0,2.42,0,0.2,0xffd34a,0x6aff8a);
      hc(0xffffff,0.75,0,0.2,0.03,2.0);hp('cyl',0xff4a8a,0.75,2.15,0.2,0.22,0.06,0.22,Math.PI/2,0,0);hp('tor',0xffffff,0.75,2.15,0.24,0.14,0.14,0.4,0,0,0);},
    // ---- Pirate Seas
    crab:function(){var C=0xff5a3a;hs(C,0,0.6,0,0.7,0.5,0.55);h21Face(0,0.95,0.42,0.8);[-1,1].forEach(function(e){hc(C,e*0.2,0.85,0.2,0.04,0.35);hs(0xffffff,e*0.2,1.25,0.22,0.1);hs(0x101018,e*0.2,1.26,0.3,0.05);hs(C,e*0.95,0.85,0.35,0.3,0.8,0.5);hk(C,e*1.1,1.1,0.35,0.08,0.25);for(var l=0;l<3;l++)hp('cyl',C,e*0.75,0.25,-0.2+l*0.2,0.05,0.6,0.05,0,0,e*1.0);});},
    pirateCaptain:function(){h21Biped(0xc82a2a,{head:0xffd8b8,belly:0xffffff,feet:0x1a1a1a,arm:0xc82a2a,top:function(){hs(0x5a2a0a,0,1.72,0.35,0.35,0.7,0.5);h21PirHat(0,2.38,0,0.62);hs(0x101010,0.2,2.05,0.48,0.12,1,0.3);hb(0x101010,0,2.18,0.42,0.6,0.02,0.02,false,0,0,-0.4);hp('tor',0xc8c8d0,-0.85,0.95,0.15,0.12,0.12,0.12,0,0,0);}});},
    shark:function(){h21SeaC(0x8a9aaa,{belly:0xffffff,fin:0x6a7a8a,top:function(){hp('cone',0x6a7a8a,0,2.05,-0.1,0.25,0.5,0.08,-0.3,0,0);for(var i=0;i<6;i++)hk(0xffffff,(i-2.5)*0.08,1.0,0.66,0.03,-0.08);}});},
    pirateCat:function(){h21Quad(0xff9a3a,{ears:'point',snout:0xffffff,tail:'long',leg:0.45,top:function(hy,hz){h21PirHat(0,hy+0.4,hz-0.05,0.45);hs(0x101010,0.15,hy+0.12,hz+0.33,0.09,1,0.3);for(var i=0;i<4;i++)hb(0xd8701a,0,1.15,0.3-i*0.25,0.95,0.04,0.08);}});},
    seaTurtle:null,
    skeletonPirate:function(){var W=0xf4f0e0;hs(W,0,2.0,0.05,0.45,1,0.9);[-1,1].forEach(function(e){hs(0x101010,e*0.17,2.05,0.42,0.12,1,0.4);hc(W,e*0.3,0,0.05,0.06,0.9);hp('cyl',W,e*0.55,1.25,0,0.05,0.8,0.05,0,0,e*0.4);});for(var i=0;i<4;i++)hp('tor',W,0,1.0+i*0.15,0,0.32-i*0.02,0.32-i*0.02,0.4,Math.PI/2,0,0);hp('cyl',W,0,1.2,0,0.06,1.0,0.06);smile(0,1.8,0.42,0.13,0x101010);h21PirHat(0,2.42,0,0.6);},
    whale:function(){h21SeaC(0x3a6ad8,{belly:0xd8ecff,fin:0x2a4ab8,top:function(){for(var i=0;i<3;i++)hs(0xbfefff,(i-1)*0.12,2.1+i%2*0.15,0,0.08,1,1,true);hp('sph',0x2a4ab8,0,1.6,-0.85,0.5,0.1,0.25,0.6,0,0);}});},
    mermaid:function(){hs(0x2ad0a8,0,0.4,0,0.45,0.8,0.6);hs(0x2ad0a8,0,0.95,0,0.38,0.9,0.5);hp('sph',0x1ab088,0,0.12,0.5,0.5,0.08,0.3,0,0,0);hs(0xffd8c8,0,1.6,0,0.33,1,0.7);hs(0xffd8c8,0,2.15,0.05,0.33);h21Face(0,2.18,0.38,0.75,0x2a6ad8);hs(0xff6a8a,0,2.3,-0.15,0.4,1.1,0.8);hs(0xff6a8a,0,1.7,-0.3,0.22,2,0.6);
      [-1,1].forEach(function(e){hs(0xb06aff,e*0.15,1.72,0.25,0.12,0.9,0.5);hs(0xffd8c8,e*0.42,1.5,0.05,0.09,2,1);});hp('star',0xffd34a,0.25,2.45,0.1,0.1,0.1,0.1,0,0,0,true);},
    piratePig:function(){h21Quad(0xffa8c0,{ears:'flop',snout:0xff8aa8,tail:true,leg:0.4,top:function(hy,hz){h21PirHat(0,hy+0.4,hz-0.05,0.45);hb(0xd82a2a,0,hy-0.3,hz,0.7,0.12,0.1);}});},
    pirateMonkey:null,
    lighthouse:function(){for(var i=0;i<4;i++)hc(i%2?0xffffff:0xd82a2a,0,i*0.45,0,0.55-i*0.06,0.45,false,0.55-i*0.06);hc(0xffd34a,0,1.8,0,0.3,0.35,true);hk(0xd82a2a,0,2.15,0,0.42,0.4);hs(0xffffff,0,2.6,0,0.06,1,1,true);h21Face(0,1.0,0.5,1.0);hc(0x8a8a90,0,1.75,0,0.42,0.05);},
    jellyfish:function(){hp('hemi',0xff7ae0,0,1.2,0,0.85,0.8,0.85);hc(0xffb0f0,0,1.12,0,0.86,0.1,true);h21Face(0,1.55,0.72,1.0);for(var i=0;i<8;i++){var a=i/8*6.28;for(var k=0;k<5;k++)hs([0xff9af0,0xd08aff][k%2],Math.cos(a)*0.55,1.0-k*0.2,Math.sin(a)*0.55+Math.sin(k)*0.05,0.08,1,1,k%2===0);}},
    kraken:null,
    seagull:function(){h21Bird(0xffffff,{wing:0xb8c0c8,beak:0xffc02a,top:function(){hp('cyl',0x8a5a2a,0,0,0,0.12,0.06,0.12);}});},
    ghostPirate:function(){hs(0xc8fff0,0,1.3,0,0.65,1.2,0.65,true);for(var i=0;i<6;i++){var a=i/6*6.28;hs(0xc8fff0,Math.cos(a)*0.5,0.45,Math.sin(a)*0.5,0.22,1.4,1,true);}eyes(0,1.6,0.55,0.12,0.2,0x2a1a6a);hs(0x2a1a6a,0,1.25,0.6,0.1,1.2,0.5);h21PirHat(0,2.1,0,0.6);},
    treasureChest:function(){hb(0x8a5a2a,0,0.45,0,1.4,0.9,0.95);hp('cyl',0x9a6a3a,0,0.95,0,0.48,1.4,0.48,0,0,Math.PI/2);[-1,1].forEach(function(e){hb(0xffd34a,e*0.55,0.6,0,0.1,1.0,1.0,true);});hb(0xffd34a,0,0.9,0.48,0.25,0.25,0.06,true);h21Face(0,0.45,0.5,1.0);for(var i=0;i<9;i++)hc(0xffd34a,Math.cos(i)*0.5,1.3+(i%3)*0.06,Math.sin(i)*0.3,0.1,0.03,true);hp('oct',0x6aff8a,0.2,1.45,0,0.1,0.15,0.1,0,0,0,true);hp('oct',0xff3a6a,-0.3,1.42,0.1,0.09,0.14,0.09,0,0,0,true);},
    // ---- Outer Space Adventure
    spaceRock:function(){hs(0x8a8a9a,0,0.9,0,0.85,0.9,0.8);for(var i=0;i<6;i++)hs(0x6a6a7a,Math.cos(i*2)*0.6,0.9+Math.sin(i*3)*0.5,Math.sin(i*2)*0.5,0.2,0.4,1);h21Face(0,1.05,0.68,1.1);[-1,1].forEach(function(e){hs(0x8a8a9a,e*0.35,0.12,0.2,0.2,0.6,1.3);});},
    comet:function(){hs(0x9af0ff,0,1.1,0,0.65,1,1,true);for(var i=0;i<8;i++)hs([0x9af0ff,0xffffff,0x6ab0ff][i%3],0,1.2+i*0.08,-0.5-i*0.25,0.45-i*0.05,1,1,true);h21Face(0,1.15,0.62,1.0,0x1a2a6a);hc(0x3a3a5a,0,0,0,0.3,0.6);},
    spaceBunny:function(){h21Biped(0xffffff,{ears:'long',belly:0xf0f0ff,feet:0xc8c8e0,arm:0xd8d8f0,top:function(){hs(0x9af0ff,0,1.95,0.05,0.62,1,1,true);hb(0x3ae8ff,0,1.1,0.55,0.3,0.2,0.04,true);}});},
    satellite:function(){hb(0xc8c8e0,0,1.2,0,0.6,0.6,0.6);h21Face(0,1.25,0.31,0.9);[-1,1].forEach(function(e){hb(0x2a4aff,e*0.95,1.2,0,0.9,0.03,0.5,true);for(var i=0;i<3;i++)hb(0xc8c8e0,e*(0.62+i*0.28),1.2,0,0.02,0.04,0.52);});hp('hemi',0xffffff,0,1.5,0,0.3,0.2,0.3,Math.PI,0,0);hc(0xc8c8d0,0,1.5,0,0.02,0.5);hs(0xff3a6a,0,2.0,0,0.05,1,1,true);hc(0x5a5a7a,0,0,0,0.1,0.9);},
    rover:function(){hb(0xd8d8e8,0,0.75,0,1.0,0.35,1.3);[-1,1].forEach(function(e){[-0.45,0,0.45].forEach(function(z){hp('cyl',0x2a2a3a,e*0.6,0.25,z,0.22,0.15,0.22,0,0,Math.PI/2);});});hc(0xc8c8d0,0,0.92,0.3,0.06,0.5);hb(0xe8e8f0,0,1.55,0.3,0.6,0.35,0.3);h21Face(0,1.55,0.46,0.75);hb(0x2a4aff,0,1.0,-0.3,0.9,0.03,0.6,true);hc(0xc8c8d0,0.35,0.95,-0.4,0.02,0.6);hs(0xff3a6a,0.35,1.58,-0.4,0.05,1,1,true);},
    spaceCat:function(){h21Quad(0xa88ad8,{ears:'point',snout:0xe8d8ff,tail:'long',leg:0.45,pup:0x3aff8a,top:function(hy,hz){hs(0x9af0ff,0,hy,hz,0.55,1,1,true);}});},
    starBuddy:function(){hp('star',0xffd34a,0,1.3,0,1.0,1.0,1.0,0,0,0);h21Face(0,1.35,0.2,1.0,0x5a3a00);hc(0x5a5a7a,0,0,0,0.08,0.4);[-1,1].forEach(function(e){hs(0xffd34a,e*0.3,0.18,0.1,0.18,0.6,1.3);});},
    meteorBuddy:function(){hs(0x8a3a1a,0,0.95,0,0.8);for(var i=0;i<6;i++)hs(0xff8a2a,Math.cos(i*2)*0.55,0.95+Math.sin(i*3)*0.5,Math.sin(i*2)*0.5,0.16,0.5,1,true);for(var f=0;f<6;f++)hk([0xff6a1a,0xffd23a][f%2],Math.cos(f)*0.3,1.6,-0.2+Math.sin(f)*0.3,0.18,0.5,true);h21Face(0,1.1,0.7,1.05,0x2a0a00);},
    saturn:null,
    ufo:function(){hc(0x5a5a7a,0,0,0,0.12,0.9);hs(0xc8c8e0,0,1.05,0,1.0,0.25,1.0);hs(0x7aff6a,0,1.3,0,0.45,0.75,0.45,true);h21Face(0,1.35,0.4,0.75,0x0a2a0a);for(var i=0;i<8;i++){var a=i/8*6.28;hs([0xff3a6a,0xffd23a,0x3ae8ff][i%3],Math.cos(a)*0.85,1.0,Math.sin(a)*0.85,0.07,1,1,true);}},
    spaceJelly:null,
    alienKing:function(){HERO.alien();h21Crown(0,2.55,0,0.26,0xffd34a,0x7aff6a);hp('sph',0x8a2aff,0,1.2,-0.45,0.8,1.3,0.15);}
  };
  H21.iceDragon=h21HRe(HERO.dragon,{0x46d86a:0x9ad8ff,0x2aa84a:0x5aa8e8,0xffe07a:0xe8f8ff,0xb06aff:0xbff4ff,0xff7a2a:0xffffff,0xd8a8ff:0xe8f8ff});
  H21.giantTrex=h21HRe(h21HWith(H21.trex,function(){h21Crown(0,2.42,0.25,0.22);}),{0x4ac85a:0xb06aff,0xc8f07a:0xffd8f8});
  H21.pepperPenguin=h21HRe(h21HWith(H21.penguin,function(){for(var i=0;i<4;i++)hp('tor',0xd82a2a,0,0.6+i*0.25,0,0.6-Math.abs(i-1.5)*0.05,0.6-Math.abs(i-1.5)*0.05,0.12,Math.PI/2,0,0);}),{0x1a1a2a:0x2aa86a});
  H21.caramelTurtle=h21HRe(H21.dinoTurtle,{0x6ac85a:0xe8a860,0x3a8a4a:0xc8701a,0x5aa85a:0xffc070});
  H21.seaTurtle=h21HRe(H21.dinoTurtle,{0x6ac85a:0x5ad8a8,0x3a8a4a:0x2a8a6a,0x5aa85a:0x6ab88a});
  H21.candyTroll=h21HRe(H21.crystalTroll,{0x8a6ad8:0xff7ac8,0xb8a0f0:0xffd0f0,0x5a3aa8:0xd84a9a,0xd0aaff:0xff9ad8,0x9af0ff:0x9affd8});
  H21.kraken=h21HRe(HERO.octopus,{0x22e0ff:0xff4a5a,0x10a8f0:0xd82a3a,0xd070ff:0xffb0a0,0x8a3ad8:0x5a0a1a});
  H21.pirateMonkey=h21HWith(H21.monkey,function(){hp('sph',0xd82a2a,0,2.35,0,0.5,0.2,0.48);hs(0xd82a2a,0.3,2.3,-0.4,0.1,1.6,1);});
  H21.saturn=h21HRe(HERO.ringPlanet,{});H21.spaceJelly=h21HRe(H21.jellyfish,{0xff7ae0:0x8a6aff,0xffb0f0:0x9af0ff,0xff9af0:0x6ad8ff});
  Object.keys(H21).forEach(function(k){if(H21[k])HERO[k]=H21[k];});
  // measured box of the hero just built in local space (footprint radius + height), so the size can be as big as the spot allows
  function heroBox(){var fr=0.3,h=0.5,v=new T.Vector3();[hA,hGA].forEach(function(L){L.forEach(function(a){var g=a[0];if(!g.boundingBox)g.computeBoundingBox();var b=g.boundingBox;
      for(var c=0;c<8;c++){v.set(c&1?b.max.x:b.min.x,c&2?b.max.y:b.min.y,c&4?b.max.z:b.min.z).applyMatrix4(a[2]);fr=Math.max(fr,Math.hypot(v.x,v.z)*0.9);h=Math.max(h,v.y);}});});return {fr:fr,h:h};}
  // ---- helpers to merge non-indexed geometry with uv (rails, posts, felt pieces)
  function gMerge(list,mat){var n=0;list.forEach(function(a){n+=a[0].attributes.position.count;});if(!n)return null;var P=new Float32Array(n*3),N=new Float32Array(n*3),U=new Float32Array(n*2),o=0,v=new T.Vector3(),nm=new T.Matrix3();
    list.forEach(function(a){var g=a[0],pa=g.attributes.position,na=g.attributes.normal,ua=g.attributes.uv;nm.getNormalMatrix(a[1]);for(var i=0;i<pa.count;i++,o++){v.fromBufferAttribute(pa,i).applyMatrix4(a[1]);P[o*3]=v.x;P[o*3+1]=v.y;P[o*3+2]=v.z;
      v.fromBufferAttribute(na,i).applyMatrix3(nm).normalize();N[o*3]=v.x;N[o*3+1]=v.y;N[o*3+2]=v.z;U[o*2]=ua?ua.getX(i)*(a[2]||1):0;U[o*2+1]=ua?ua.getY(i)*(a[3]||1):0;}});
    var geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(P,3));geo.setAttribute('normal',new T.BufferAttribute(N,3));geo.setAttribute('uv',new T.BufferAttribute(U,2));geo.computeBoundingSphere();var m=new T.Mesh(geo,mat);m.castShadow=m.receiveShadow=true;return m;}
  function ni(g){return g.index?g.toNonIndexed():g;}
  var RAIL_W=0.17,RAIL_H=0.2;
  var railProfile=(function(){var s=new T.Shape(),w=RAIL_W,h=RAIL_H,r=0.065;s.moveTo(-w/2,0);s.lineTo(w/2,0);s.lineTo(w/2,h-r);s.quadraticCurveTo(w/2,h,w/2-r,h);s.lineTo(-w/2+r,h);s.quadraticCurveTo(-w/2,h,-w/2,h-r);s.closePath();return s;})();
  function railGeo(L){var g=new T.ExtrudeGeometry(railProfile,{depth:L,bevelEnabled:false,curveSegments:5});g=ni(g);g.computeVertexNormals();// uv: along length = z (metres), across = profile
    var pa=g.attributes.position,uv=g.attributes.uv;for(var i=0;i<pa.count;i++)uv.setXY(i,pa.getZ(i)*1.4,(pa.getY(i)+pa.getX(i)*0.5)*3.2);return g;}
  // v20: is the polygon corner at this edge end convex? (only there may a rail run past the corner)
  function gCornerConvex(P,s,end){var n=P.poly.length,i=-1;for(var k=0;k<n;k++){var a=P.poly[k],b=P.poly[(k+1)%n];if(a[0]===s.x1&&a[1]===s.z1&&b[0]===s.x2&&b[1]===s.z2){i=k;break;}}if(i<0)return true;
    var v=end?(i+1)%n:i,A=P.poly[(v+n-1)%n],B=P.poly[v],C=P.poly[(v+1)%n],cr=(B[0]-A[0])*(C[1]-B[1])-(B[1]-A[1])*(C[0]-B[0]),ar=polyArea(P.poly);return (cr>0)===(ar>0);}
  // v20: corner post centre pushed out along the outside bisector until the post (radius r) stays behind both rails' inner faces (0.02 inside the edge)
  function gPostSpot(P,i,r){var n=P.poly.length,A=P.poly[(i+n-1)%n],B=P.poly[i],C=P.poly[(i+1)%n];function nrm(p,q){var dx=q[0]-p[0],dz=q[1]-p[1],L=Math.hypot(dx,dz)||1,nx=-dz/L,nz=dx/L;
      if(gInPoly(P,(p[0]+q[0])/2+nx*0.05,(p[1]+q[1])/2+nz*0.05)){nx=-nx;nz=-nz;}return [nx,nz];}var n1=nrm(A,B),n2=nrm(B,C),bx=n1[0]+n2[0],bz=n1[1]+n2[1],bl=Math.hypot(bx,bz);
    if(bl<1e-6)return [B[0]+n1[0]*(r-0.02),B[1]+n1[1]*(r-0.02)];bx/=bl;bz/=bl;var need=r-0.02;
    for(var d=0;d<0.6;d+=0.005){var x=B[0]+bx*d,z=B[1]+bz*d,d1=(x-B[0])*n1[0]+(z-B[1])*n1[1],d2=(x-B[0])*n2[0]+(z-B[1])*n2[1];if(d1>=need&&d2>=need)return [x,z];}return [B[0]+bx*0.15,B[1]+bz*0.15];}
  function polyArea(p){var a=0;for(var i=0;i<p.length;i++){var j=(i+1)%p.length;a+=p[i][0]*p[j][1]-p[j][0]*p[i][1];}return a/2;}
  function golfHide(on){if(!on&&!golfHidden)return;
    lanes.forEach(function(l){l.visible=!on;});if(on)wideLane.visible=false;[mirror,under,nbPins,decorObj,back].forEach(function(o){if(o)o.visible=!on;});
    if(on){Object.keys(laneArt).forEach(function(k){laneArt[k].visible=false;});Object.keys(themeObjs).forEach(function(k){if(themeObjs[k])themeObjs[k].visible=false;});}
    if(on&&!golfSaved){golfSaved={fog:[scene.fog.near,scene.fog.far],sc:[sc.left,sc.right,sc.top,sc.bottom,sc.far],ll:laneLights.concat(sideLights,[deck,deck2]).map(function(l){return l.intensity}),hemi:hemi.intensity,sun:sun.intensity,front:front.intensity};
      laneLights.concat(sideLights,[deck,deck2]).forEach(function(l){l.intensity=0;});sc.left=-3.6;sc.right=3.6;sc.top=3.6;sc.bottom=-3.6;sc.far=16;sc.updateProjectionMatrix();scene.fog.near=9;scene.fog.far=34;}
    if(!on){golfHidden=false;golfClear();if(golfSaved){var S=golfSaved;scene.fog.near=S.fog[0];scene.fog.far=S.fog[1];sc.left=S.sc[0];sc.right=S.sc[1];sc.top=S.sc[2];sc.bottom=S.sc[3];sc.far=S.sc[4];sc.updateProjectionMatrix();
        laneLights.concat(sideLights,[deck,deck2]).forEach(function(l,i){l.intensity=S.ll[i];});hemi.intensity=S.hemi;sun.intensity=S.sun;front.intensity=S.front;golfSaved=null;}
      gTexDrop();GTEX_KEY='';wideKey='';p100Dirty=true;if(curTh19)setTheme(curTh19.id);}else golfHidden=true;renderer.shadowMap.needsUpdate=true;shN=6;}
  var GSHARED=null;function golfClear(){if(!GSHARED){GSHARED=[decorMat,decorGlow];Object.keys(GM).forEach(function(k){GSHARED.push(GM[k]);});}
    if(golfGroup){scene.remove(golfGroup);golfGroup.traverse(function(c){if(c.geometry)c.geometry.dispose();var ms=c.material?(Array.isArray(c.material)?c.material:[c.material]):[];ms.forEach(function(m){if(GSHARED.indexOf(m)<0)m.dispose();});});golfGroup=null;golfMov=null;}
    if(GTEX.sign){GTEX.sign.dispose();delete GTEX.sign;}if(GTEX.tvpic){GTEX.tvpic.dispose();delete GTEX.tvpic;}golfKey='';}
  // ================= v21 golf pieces: visuals (every solid one sits exactly on its collider) =================
  function g21Circle(x,z,r){var s=new T.Shape();s.absarc(x,-z,r,0,Math.PI*2,false);return s;}
  function g21Floor(G,shape,mat,y,seg){var m=new T.Mesh(new T.ShapeGeometry(shape,seg||20),mat);m.rotation.x=-Math.PI/2;m.position.y=y;m.receiveShadow=true;G.add(m);return m;}
  function g21Uv(geo,dx,dz,sc){var pa=geo.attributes.position,uv=geo.attributes.uv;for(var i=0;i<pa.count;i++){var x=pa.getX(i),z=-pa.getY(i);uv.setXY(i,(x*-dz+z*dx)*sc,(x*dx+z*dz)*sc);}uv.needsUpdate=true;}
  function g21Noise(base,dots,alpha,n,seed){return function(g,w,h){var R=rnd(seed||5);g.fillStyle=base;g.fillRect(0,0,w,h);for(var i=0;i<(n||400);i++){var r=2+R()*10;g.fillStyle=dots[(R()*dots.length)|0];g.globalAlpha=alpha*(0.4+R()*0.6);g.beginPath();g.arc(R()*w,R()*h,r,0,7);g.fill();}g.globalAlpha=1;};}
  var SLOWK={drift:['#eaf6ff',['#ffffff','#c8e4ff','#a8d0f0'],0.7],tar:['#1a1210',['#3a2a20','#0a0806','#5a4a3a'],0.8],cotton:['#ffb8e8',['#ffffff','#ffd8f4','#e8a0ff'],0.8],
    caramel:['#c8781a',['#ffb04a','#a05a10','#ffd080'],0.7],nebula:['#3a1a6a',['#ff6ad8','#6ad8ff','#b06aff'],0.6],dust:['#b8522a',['#e07a3a','#8a3a1a','#ffa060'],0.7],snow:['#f4fbff',['#ffffff','#d8ecff'],0.6]};
  function slowTex(k){var d=SLOWK[k]||SLOWK.drift;return gTex('slow_'+k,function(){return gCanvas(256,256,g21Noise(d[0],d[1],d[2],500,k.length*7),[1,1]);});}
  function g21IceTex(){return gTex('ice21',function(){return gCanvas(256,256,function(g,w,h){var R=rnd(21);var gr=g.createLinearGradient(0,0,w,h);gr.addColorStop(0,'#bfefff');gr.addColorStop(1,'#8ad8ff');g.fillStyle=gr;g.fillRect(0,0,w,h);
      g.strokeStyle='rgba(255,255,255,.75)';g.lineWidth=1.5;for(var i=0;i<14;i++){var x=R()*w,y=R()*h;g.beginPath();g.moveTo(x,y);for(var j=0;j<4;j++){x+=(R()-0.5)*70;y+=(R()-0.5)*70;g.lineTo(x,y);}g.stroke();}
      for(var k=0;k<40;k++){g.fillStyle='rgba(255,255,255,'+(0.4+R()*0.6)+')';var sx=R()*w,sy=R()*h,sr=1+R()*2.5;g.fillRect(sx-sr,sy-0.5,sr*2,1);g.fillRect(sx-0.5,sy-sr,1,sr*2);}},[1,1]);});}
  function chevTex(k){return gTex('chev_'+k,function(){return gCanvas(128,128,function(g,w,h){g.clearRect(0,0,w,h);var c=k==='quake'?'255,160,60':k==='hill'?'255,240,160':k==='wind'?'200,160,255':'210,250,255';
      g.strokeStyle='rgba('+c+',.9)';g.lineWidth=10;g.lineCap='round';g.lineJoin='round';for(var i=0;i<2;i++){var y=h*0.3+i*h*0.5;g.beginPath();g.moveTo(w*0.18,y+22);g.lineTo(w*0.5,y-10);g.lineTo(w*0.82,y+22);g.stroke();}
      if(k==='quake'){g.strokeStyle='rgba(255,90,20,.7)';g.lineWidth=3;g.beginPath();g.moveTo(10,0);g.lineTo(30,40);g.lineTo(14,80);g.lineTo(36,128);g.stroke();}
      if(k==='wave'){g.strokeStyle='rgba(255,255,255,.5)';g.lineWidth=3;for(var j=0;j<3;j++){g.beginPath();for(var x=0;x<=w;x+=8)g.lineTo(x,h*0.15+j*40+Math.sin(x*0.1)*5);g.stroke();}}});});}
  function ringTex(k){return gTex('ring_'+k,function(){return gCanvas(256,256,function(g,w,h){g.clearRect(0,0,w,h);var cx=w/2,cy=h/2;
      if(k==='foot'){var rg=g.createRadialGradient(cx,cy+10,10,cx,cy+10,110);rg.addColorStop(0,'rgba(60,30,10,.85)');rg.addColorStop(1,'rgba(60,30,10,0)');g.fillStyle=rg;g.beginPath();g.ellipse(cx,cy+20,70,90,0,0,7);g.fill();
        for(var t=0;t<3;t++){g.beginPath();g.ellipse(cx-50+t*50,cy-80+(t===1?-10:0),20,30,0,0,7);g.fill();}return;}
      if(k==='swirl'||k==='black'||k==='worm'){for(var a=0;a<5;a++){g.strokeStyle=k==='black'?'rgba(255,140,60,'+(0.8-a*0.12)+')':k==='worm'?'rgba(180,120,255,.8)':'rgba(220,250,255,.8)';g.lineWidth=7-a;g.beginPath();
          for(var u=0;u<1;u+=0.01){var r=10+u*110,an=u*9+a*1.26;g.lineTo(cx+Math.cos(an)*r,cy+Math.sin(an)*r);}g.stroke();}return;}
      for(var r2=30;r2<128;r2+=24){g.strokeStyle='rgba(255,255,255,'+(0.9-r2/160)+')';g.lineWidth=5;g.beginPath();g.arc(cx,cy,r2,0,7);g.stroke();}});});}
  var WATK={lava:[0xff5a00,0xff8a1a,1.2],choc:[0x5a2a12,0x2a1206,0.25],pond:[0x2a6ab8,0x6ad0ff,0.5],crevasse:[0x061a3a,0x2a6ab8,0.55],sea:[0x0a6ad8,0x2ad0ff,0.45],nebula:[0x2a0a5a,0x8a3aff,0.6],water:[0x1a7ae8,0x2ad0ff,0.45],tar:[0x15100c,0x2a1a10,0.2]};
  function g21WaterMat(k){var w=WATK[k]||WATK.water;return new T.MeshStandardMaterial({color:w[0],emissive:w[1],emissiveIntensity:w[2],roughness:0.1,metalness:0.2,transparent:true,opacity:0.9});}
  // static solid kit pieces (bumper skins); everything that blocks the ball is a cylinder of radius c.r up to at least 0.2 m (or a sphere centred at ball height)
  function g21Bump(c,k,S){var r=c.r;
    if(k==='teacup')return true; // v22: drawn as its own spinning mesh in golfBuild
    if(k==='star'){hc(0xffc83a,0,0,0,r,0.16);hc(0xfff0a0,0,0.16,0,r*0.7,0.02);for(var si=0;si<5;si++){var sa=si/5*6.28;hk(0xffe04a,Math.cos(sa)*r*0.75,0.17,Math.sin(sa)*r*0.75,r*0.3,0.14,true);}hs(0xffffff,0,0.2,0,r*0.25,1,1,true);return true;}
    if(k==='icicle'){hc(0xd8f4ff,0,0,0,r,0.2);hc(0xffffff,0,0.2,0,r,0.03);for(var i=0;i<5;i++){var a=i/5*6.28;hk(0xbfefff,Math.cos(a)*r*0.5,0.23,Math.sin(a)*r*0.5,r*0.22,0.18+0.08*(i%2),true);}hk(0xffffff,0,0.23,0,r*0.35,0.34,true);return true;}
    if(k==='crystal'||k==='rockcandy'){var cc=k==='crystal'?[0xa8f0ff,0x6ad0ff]:[0xff9ad8,0xb06aff];hc(cc[0],0,0,0,r,0.2);for(var j=0;j<4;j++){var b=j/4*6.28+0.4;hp('oct',cc[j%2],Math.cos(b)*r*0.45,0.32,Math.sin(b)*r*0.45,r*0.32,r*0.9,r*0.32,0,0,0,true);}hp('oct',0xffffff,0,0.36,0,r*0.4,r*1.2,r*0.4,0,0,0,true);return true;}
    if(k==='fern'){hc(0x7a4a2a,0,0,0,r,0.2);hc(0x3a2a1a,0,0.2,0,r*0.9,0.02);for(var f=0;f<7;f++){var fa=f/7*6.28;hp('sph',[0x3aa84a,0x6ad85a][f%2],Math.cos(fa)*r*0.9,0.34,Math.sin(fa)*r*0.9,r*0.7,0.03,r*0.22,0,-fa,0.5);}return true;}
    if(k==='cannon'||k==='cannonball'){hs(0x1a1a22,0,BALL_R,0,r);hs(0x3a3a4a,0,BALL_R+r*0.95,0,r*0.15);hs(0xffffff,-r*0.3,BALL_R+r*0.55,r*0.5,r*0.12,1,1,true);return true;}
    if(k==='jelly'){hc(0xff6ad8,0,0,0,r,0.2);hp('hemi',0xff9af0,0,0.2,0,r,r*0.8,r);for(var t=0;t<6;t++)hs(0xffffff,Math.cos(t)*r*0.6,0.26,Math.sin(t)*r*0.6,r*0.1,1,1,true);eyes(0,0.3,r*0.85,r*0.14,r*0.3);return true;}
    if(k==='asteroid'||k==='meteor'||k==='rock'||k==='boulder'){hs(k==='meteor'?0x8a3a1a:0x6a6a7a,0,BALL_R,0,r);for(var q=0;q<5;q++){var qa=q*1.3;hs(k==='meteor'?0xff8a2a:0x4a4a5a,Math.cos(qa)*r*0.55,BALL_R+0.04+(q%2)*0.05,Math.sin(qa)*r*0.55,r*0.28,0.5,1,k==='meteor');}return true;}
    if(k==='jellybean'){hc([0xff4a6a,0x6aff8a,0xffd23a,0x6ab0ff,0xb06aff][(Math.abs(c.x*7+c.z*3)|0)%5],0,0,0,r,0.22);hs(0xffffff,0,0.22,0,r,0.35,1);hs(0xffffff,-r*0.4,0.12,r*0.6,r*0.15,1,1,true);return true;}
    if(k==='gumdrop'){hc(0xff6ab0,0,0,0,r,0.2);hk(0xff6ab0,0,0.2,0,r,0.18);hs(0xffffff,0,0.38,0,r*0.15,1,1,true);return true;}
    if(k==='bone'){hc(0xfff4e0,0,0,0,r,0.2);hs(0xfff4e0,-r*0.5,0.24,0,r*0.35);hs(0xfff4e0,r*0.5,0.24,0,r*0.35);return true;}
    if(k==='sat'){hc(0x8a8aa8,0,0,0,r,0.22);hb(0x3a6aff,0,0.26,0,r*1.6,0.03,r*0.6,true);hs(0xffffff,0,0.32,0,r*0.4);hs(0xff3a6a,0,0.42,0,0.03,1,1,true);return true;}
    if(k==='snowman'){hs(0xf4fbff,0,BALL_R,0,r);hs(0xf4fbff,0,BALL_R+r*1.1,0,r*0.7);eyes(0,BALL_R+r*1.2,r*0.6,r*0.12,r*0.22);return true;}
    if(k==='pile'){hs(0xffffff,0,BALL_R,0,r,0.7);return true;}
    if(k==='coral'){hc(0xff7a6a,0,0,0,r,0.2);for(var o=0;o<4;o++)hc([0xff7a6a,0xffb05a][o%2],Math.cos(o*1.6)*r*0.4,0.2,Math.sin(o*1.6)*r*0.4,r*0.15,0.12+o*0.04);return true;}
    if(k==='palm'){hc(0x8a5a2a,0,0,0,r,0.2);hc(0x8a5a2a,0,0.2,0,r*0.3,0.4);for(var pl=0;pl<6;pl++){var pa=pl/6*6.28;hp('sph',0x3aa84a,Math.cos(pa)*0.18,0.62,Math.sin(pa)*0.18,0.22,0.03,0.07,0,-pa,0.3);}return true;}
    return false;}
  function g21Mesh(geo,mat,G,solid){var m=new T.Mesh(geo,mat);m.castShadow=true;if(solid)m.userData.solid=solid;G.add(m);return m;}
  function golfBuild21(P,G,M,S){M.mb=[];M.arms=[];M.pops=[];M.spin=[];M.chev=[];M.tele=[];M.fades=[];M.pads=[];
    // ice / slow zones / currents (flat, under 2.5 cm)
    if(P.ice.length){var im=new T.MeshStandardMaterial({map:g21IceTex(),roughness:0.05,metalness:0.35,emissive:0x2a8ad8,emissiveIntensity:0.35,transparent:true,opacity:0.92});
      P.ice.forEach(function(r){var m=g21Floor(G,roundRect(r,0.1),im,0.0035);g21Uv(m.geometry,0,1,0.9);var rim=new T.Mesh(ringRect(r,0.1,0.03),GM.cap);rim.position.y=0.004;G.add(rim);});}
    P.slow.forEach(function(r){var k=r.sk||'drift',mt=new T.MeshStandardMaterial({map:slowTex(k),roughness:k==='tar'||k==='caramel'?0.15:0.9,emissive:k==='nebula'?0x6a2aaa:0x000000,emissiveIntensity:0.6,transparent:k==='nebula',opacity:0.9});var m=g21Floor(G,roundRect(r,0.14),mt,0.004);g21Uv(m.geometry,0,1,1.1);
      if(k==='nebula'){var sm=new T.SpriteMaterial({map:dotTex(),color:0xd08aff,transparent:true,opacity:0.35,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});for(var i=0;i<4;i++){var sp=new T.Sprite(sm);sp.position.set(r.x0+(r.x1-r.x0)*(0.2+0.2*i),0.3+0.1*(i%2),(r.z0+r.z1)/2);sp.scale.set(0.9,0.6,1);G.add(sp);}}});
    P.cur.forEach(function(C){var k=C.sk||'wave',L=Math.hypot(C.fx,C.fz)||1,dx=C.fx/L,dz=C.fz/L,tx=chevTex(k),mt=new T.MeshBasicMaterial({map:tx,transparent:true,opacity:k==='quake'?0.75:0.8,depthWrite:false,toneMapped:false,color:0xffffff});
      var base=new T.MeshStandardMaterial({color:k==='wave'?0x2a8ad8:k==='quake'?0x6a3a1a:k==='hill'?0x6a4a2a:0x3a2a6a,roughness:0.6,transparent:true,opacity:0.55});var b=g21Floor(G,roundRect(C,0.1),base,0.0032);
      var m=g21Floor(G,roundRect(C,0.1),mt,0.0042);g21Uv(m.geometry,dx,dz,-2.2);M.chev.push({tx:tx,c:C});});
    // boost pads (flat gumdrop domes 2 cm high, arrow on top)
    P.pads.forEach(function(o){var col=[0xff4a8a,0x6aff8a,0xffd23a,0x6ab0ff][M.pads.length%4],mt=new T.MeshStandardMaterial({color:col,emissive:col,emissiveIntensity:0.5,roughness:0.25});
      var d=new T.Mesh(new T.SphereGeometry(o.r,24,10,0,Math.PI*2,0,Math.PI/2),mt);d.scale.y=0.02/o.r;d.position.set(o.x,0.002,o.z);G.add(d);
      var am=new T.MeshBasicMaterial({map:chevTex('pad'),transparent:true,depthWrite:false,toneMapped:false});var ar=new T.Mesh(new T.PlaneGeometry(o.r*1.4,o.r*1.4),am);ar.rotation.set(-Math.PI/2,0,-o.a);ar.position.set(o.x,0.024,o.z);G.add(ar);M.pads.push({m:mt,o:o,c:col});});
    // gravity wells / footprint dents / whirlpools: flat animated decals
    P.wells.forEach(function(W){var k=W.sk||(W.mode==='spin'?'swirl':'grav'),mt=new T.MeshBasicMaterial({map:ringTex(k==='foot'?'foot':k==='grav'?'grav':'swirl'),transparent:true,depthWrite:false,toneMapped:false,color:k==='grav'?S.glow:0xffffff,opacity:k==='foot'?1:0.8,blending:k==='foot'?T.NormalBlending:T.AdditiveBlending});
      var m=new T.Mesh(new T.PlaneGeometry(W.R*2,W.R*2),mt);m.rotation.x=-Math.PI/2;m.position.set(W.x,0.005,W.z);G.add(m);if(k!=='foot')M.spin.push({m:m,w:W.mode==='spin'?2.2:0.6});
      if(k==='swirl'){var wm=new T.MeshStandardMaterial({color:0x1a6ad8,emissive:0x2ad0ff,emissiveIntensity:0.3,transparent:true,opacity:0.6,roughness:0.1});g21Floor(G,g21Circle(W.x,W.z,W.R),wm,0.0033,40);}});
    // circle hazards
    P.holes.forEach(function(Hz){var k=Hz.sk,cols={black:[0x000000,0x000000],crevasse:[0x04102a,0x1a4a8a],lava:[0xff5a00,0xff8a1a],pit:[0x1a1210,0x000000],tar:[0x15100c,0x000000]}[k]||[0x0a0a12,0x000000];
      var mt=new T.MeshStandardMaterial({color:cols[0],emissive:cols[1],emissiveIntensity:k==='lava'?1.1:0.5,roughness:0.3});g21Floor(G,g21Circle(Hz.x,Hz.z,Hz.r),mt,0.003,40);
      var rim=new T.Mesh(new T.RingGeometry(Hz.r,Hz.r+0.04,40),k==='black'?new T.MeshBasicMaterial({color:0xff9a4a,toneMapped:false}):GM.cap);rim.rotation.x=-Math.PI/2;rim.position.set(Hz.x,0.0045,Hz.z);G.add(rim);
      if(k==='black'){var am=new T.MeshBasicMaterial({map:ringTex('black'),transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});var ac=new T.Mesh(new T.PlaneGeometry(Hz.r*3.2,Hz.r*3.2),am);ac.rotation.x=-Math.PI/2;ac.position.set(Hz.x,0.006,Hz.z);G.add(ac);M.spin.push({m:ac,w:-1.6});}});
    // moving bumpers (sphere centred at ball-centre height, so its silhouette at ball height is the collider circle)
    P.mb.forEach(function(o){var k=o.sk,g=new T.Group(),r=o.r,col={snowball:0xf4fbff,boulder:0x8a7a6a,cannonball:0x22222a,meteor:0x9a4a1a,comet:0x9af0ff,barrel:0x9a5a2a,gumball:0xff4a8a,pile:0xffffff,ball:S.glow}[k]||0xcccccc;
      var mt=new T.MeshStandardMaterial({color:col,roughness:k==='cannonball'?0.3:0.75,metalness:k==='cannonball'?0.6:0,emissive:k==='meteor'?0xff5a00:k==='comet'?0x3ad8ff:0x000000,emissiveIntensity:k==='meteor'||k==='comet'?0.5:0});
      var body;if(k==='barrel'){body=new T.Mesh(new T.CylinderGeometry(r,r,0.3,24),mt);body.position.y=0.15;g.add(body);[0.05,0.25].forEach(function(y){var bd=new T.Mesh(new T.CylinderGeometry(r+0.003,r+0.003,0.03,24),GM.cap);bd.position.y=y;g.add(bd);});}
      else if(k==='boulder'||k==='meteor'){body=new T.Mesh(new T.IcosahedronGeometry(r/0.98,2),mt);body.position.y=BALL_R;g.add(body);}
      else{body=new T.Mesh(new T.SphereGeometry(r,24,16),mt);body.position.y=BALL_R;if(k==='pile')body.scale.y=0.7;g.add(body);}
      if(k==='meteor'||k==='comet'){var fm=new T.SpriteMaterial({map:dotTex(),color:k==='meteor'?0xff8a2a:0x9af0ff,transparent:true,opacity:0.7,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});var f=new T.Sprite(fm);f.scale.set(r*3.5,r*3.5,1);f.position.y=BALL_R+r*1.3;g.add(f);}
      g.userData.solid='mbump';G.add(g);M.mb.push({o:o,g:g,body:body,last:null});});
    // swinging / spinning arms (capsule of radius th around the arm line, 0.16 m tall)
    P.arms.forEach(function(A){var g=new T.Group(),k=A.sk,col={tail:0x3ac85a,anchor:0x5a5a6a,tentacle:0x9a4ad8,sat:0x3a5aff,taffy:0xff8ad8,bar:S.glow}[k]||S.glow;
      var mt=new T.MeshStandardMaterial({color:col,roughness:k==='anchor'?0.35:0.55,metalness:k==='anchor'||k==='sat'?0.5:0,emissive:k==='sat'?0x1a3aff:col,emissiveIntensity:k==='sat'?0.4:0.12}),H=0.16;
      for(var n=0;n<A.n;n++){var sg=n?1:-1,arm=new T.Mesh(new T.BoxGeometry(A.th*2,H,A.len),mt);arm.position.set(0,H/2,sg*A.len/2);arm.castShadow=true;g.add(arm);
        var cap=new T.Mesh(new T.CylinderGeometry(A.th,A.th,H,16),mt);cap.position.set(0,H/2,sg*A.len);g.add(cap);
        if(k==='tail'||k==='tentacle'){for(var i=1;i<6;i++){var sp=new T.Mesh(k==='tail'?new T.ConeGeometry(A.th*0.45,0.1,8):new T.SphereGeometry(A.th*0.4,8,6),k==='tail'?new T.MeshStandardMaterial({color:0xffd23a}):new T.MeshStandardMaterial({color:0xffb0e8}));sp.position.set(0,H+0.03,sg*A.len*i/6);g.add(sp);}}
        if(k==='sat'){for(var j=1;j<5;j++){var ln=new T.Mesh(new T.BoxGeometry(A.th*2+0.004,0.01,0.01),GM.glow);ln.position.set(0,H*0.6,sg*A.len*j/5);g.add(ln);}}
        if(k==='anchor'){var hk2=new T.Mesh(new T.TorusGeometry(A.th*0.8,A.th*0.25,8,16,Math.PI),mt);hk2.position.set(0,H+0.05,sg*A.len);hk2.rotation.y=Math.PI/2;g.add(hk2);}}
      var hub=new T.Mesh(new T.CylinderGeometry(A.th,A.th,H,16),mt);hub.position.y=H/2;g.add(hub);g.position.set(A.x,0,A.z);g.userData.solid='arm';G.add(g);M.arms.push({o:A,g:g});});
    // pop-ups: geyser steam columns / gum bubbles, radius = collider radius * scale
    P.pops.forEach(function(o){var k=o.sk,g=new T.Group(),m;var base=new T.Mesh(new T.RingGeometry(o.r*0.6,o.r+0.03,32),GM.cap);base.rotation.x=-Math.PI/2;base.position.set(o.x,0.005,o.z);G.add(base);
      if(k==='geyser'){m=new T.Mesh(new T.CylinderGeometry(1,1,1,24,1,true),new T.MeshStandardMaterial({color:0xffffff,emissive:0xbfefff,emissiveIntensity:0.6,transparent:true,opacity:0.7,side:T.DoubleSide,depthWrite:false}));m.position.y=0.4;m.scale.set(o.r,0.8,o.r);var cap2=new T.Mesh(new T.CircleGeometry(1,24),m.material);cap2.rotation.x=-Math.PI/2;cap2.position.y=0.5;m.add(cap2);}
      else{m=new T.Mesh(new T.SphereGeometry(1,24,16),new T.MeshStandardMaterial({color:k==='bubble'?0xff7ac8:0x9af0ff,emissive:k==='bubble'?0xff3a9a:0x3ad8ff,emissiveIntensity:0.35,roughness:0.15,transparent:true,opacity:0.88}));m.position.y=BALL_R;}
      g.add(m);g.position.set(o.x,0,o.z);g.userData.solid='pop';G.add(g);M.pops.push({o:o,g:g,m:m});});
    // teleports: entry swirl + exit ring (UFO hovers over its exit, beam stops above ball height)
    P.tps.forEach(function(o){var k=o.sk,col=k==='ufo'?0x7aff6a:k==='dock'?0x3ae8ff:0xb06aff;[[o.x,o.z,1],[o.x2,o.z2,0]].forEach(function(q){var mt=new T.MeshBasicMaterial({map:ringTex(q[2]?'worm':'grav'),color:q[2]?0xffffff:col,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
        var d=new T.Mesh(new T.PlaneGeometry(0.5,0.5),mt);d.rotation.x=-Math.PI/2;d.position.set(q[0],0.006,q[1]);G.add(d);M.spin.push({m:d,w:q[2]?3:-1});var dk=new T.Mesh(new T.CircleGeometry(q[2]?o.r:0.12,28),GM.cup);dk.rotation.x=-Math.PI/2;dk.position.set(q[0],0.004,q[1]);if(q[2])G.add(dk);});
      if(k==='ufo'){var ug=new T.Group();ug.position.set(o.x,0.75,o.z);var um=new T.MeshStandardMaterial({color:0xc8c8e0,metalness:0.6,roughness:0.3});var dsk=new T.Mesh(new T.SphereGeometry(0.32,24,10),um);dsk.scale.y=0.25;ug.add(dsk);
        var dome=new T.Mesh(new T.SphereGeometry(0.14,18,10,0,Math.PI*2,0,Math.PI/2),new T.MeshStandardMaterial({color:0x7aff6a,emissive:0x3aff3a,emissiveIntensity:0.5,transparent:true,opacity:0.8}));dome.position.y=0.05;ug.add(dome);
        for(var i=0;i<6;i++){var lt=new T.Mesh(new T.SphereGeometry(0.03,8,6),GM.add);lt.position.set(Math.cos(i)*0.28,-0.02,Math.sin(i)*0.28);ug.add(lt);}
        var bm=new T.Mesh(new T.CylinderGeometry(0.1,0.22,0.45,20,1,true),new T.MeshBasicMaterial({color:0x7aff6a,transparent:true,opacity:0.25,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,toneMapped:false}));bm.position.y=-0.27;ug.add(bm);G.add(ug);M.tele.push(ug);}});
  }
  function g21Tunnel(o,k,hw,op,D,sw,xm){var T2={igloo:[0xf0faff,0xbfe8ff],cave:[0x6a5a4a,0x4a3a2a],cupcake:[0xff8ac8,0xffffff],wreck:[0x7a4a22,0x4a2a12],skull:[0xb8b0a0,0x8a8070],dock:[0x8a8aa8,0x3ae8ff]}[k];if(!T2)return false;var A=T2[0],B=T2[1];
    [-1,1].forEach(function(e){hb(A,e*xm,0.3,0,sw,0.6,2*D);hb(B,e*xm,0.6,0,sw+0.004,0.03,2*D+0.004,k==='dock');if(k==='wreck')for(var i=0;i<4;i++)hb(B,e*xm,0.08+i*0.15,D+0.002,sw,0.015,0.004);if(k==='cave')for(var j=0;j<3;j++)hs(B,e*(op+sw*(0.2+j*0.3)),0.62,(j-1)*D*0.6,sw*0.35,0.6,1);
      if(k==='cupcake')for(var c=0;c<4;c++)hb(0xffffff,e*(op+sw*(0.15+c*0.23)),0.3,D+0.003,0.02,0.58,0.004);if(k==='igloo')for(var r2=0;r2<3;r2++)hb(B,e*xm,0.15+r2*0.2,D+0.002,sw,0.012,0.004);});
    hb(A,0,0.47,0,2*op,0.26,2*D);
    if(k==='igloo'){hp('hemi',0xf4fbff,0,0.6,0,hw,0.5,D+0.05);hb(0xbfe8ff,0,0.36,D+0.004,2*op+0.06,0.03,0.006,true);}
    else if(k==='cave'){for(var q=0;q<6;q++)hs([0x7a6a5a,0x5a4a3a][q%2],(q-2.5)*hw*0.35,0.72+(q%2)*0.08,(q%3-1)*D*0.5,0.18,0.8,1);hp('cone',0x3aa84a,hw*0.6,0.8,0,0.06,0.3,0.06,0,0,0.2);}
    else if(k==='cupcake'){for(var f=0;f<4;f++)hp('tor',[0xfff0f8,0xffd8f0][f%2],0,0.64+f*0.09,0,hw*(0.9-f*0.2),hw*(0.9-f*0.2),0.5,Math.PI/2,0,0);hs(0xff2a4a,0,1.02,0,0.07);for(var sp=0;sp<10;sp++)hb([0xffd23a,0x6aff8a,0x6ab0ff][sp%3],Math.cos(sp)*hw*0.6,0.7+(sp%3)*0.08,Math.sin(sp)*D*0.8,0.04,0.012,0.012,true,0,sp,0);}
    else if(k==='wreck'){hb(0x5a3a1a,0,0.68,0,o.w+0.1,0.1,2*D+0.08,false,0,0,0.12);hc(0x6a4426,hw*0.3,0.7,0,0.035,0.8);hb(0xf4ecd8,hw*0.3+0.12,1.15,0,0.22,0.3,0.01,false,0,0,0);hs(0xffd23a,-hw*0.5,0.8,D,0.05,1,1,true);}
    else if(k==='skull'){hs(0xe8e0d0,0,0.72,0,hw*0.75,0.75,D+0.02);[-1,1].forEach(function(e){hs(0x101010,e*hw*0.28,0.78,D*0.9,hw*0.17,1,0.4);hs(0x7aff6a,e*hw*0.28,0.78,D*0.95,hw*0.07,1,0.4,true);});for(var tt=0;tt<4;tt++)hb(0xffffff,(tt-1.5)*0.06,0.5,D+0.005,0.04,0.06,0.01);}
    else if(k==='dock'){hb(0x8a8aa8,0,0.72,0,o.w+0.04,0.06,2*D);hc(0xc8c8d0,0,0.75,0,0.015,0.4);hs(0xff3a6a,0,1.17,0,0.035,1,1,true);for(var pn=0;pn<2;pn++)hb(0x3a5aff,(pn?1:-1)*(hw+0.25),0.8,0,0.4,0.02,0.25,true);}
    return true;}
  function golfSync21(M,t){if(!M||!M.mb)return;M.mb.forEach(function(q){var p=golfMbPos(q.o,t);q.g.position.set(p[0],0,p[1]);});M.arms.forEach(function(q){q.g.rotation.y=-golfArmAng(q.o,t);});
    M.pops.forEach(function(q){var s=golfPopS(q.o,t);q.g.visible=s>0.02;if(q.o.sk==='geyser')q.m.scale.set(q.o.r*Math.max(s,0.001),0.8,q.o.r*Math.max(s,0.001));else q.m.scale.setScalar(q.o.r*Math.max(s,0.001));});
    M.fades.forEach(function(q){var on=golfGateOn(q.o,t);q.m.visible=!!on;q.mat.opacity=on?1:0;});}
  function golfFrame21(M,t,fdt){if(!M||!M.mb)return;M.mb.forEach(function(q){var p=golfMbPos(q.o,t);if(q.last&&q.o.sk!=='barrel'){var dx=p[0]-q.last[0],dz=p[1]-q.last[1],d=Math.hypot(dx,dz);if(d>1e-5){q.body.rotateOnWorldAxis(new T.Vector3(dz/d,0,-dx/d),d/q.o.r);}}else if(q.last)q.body.rotation.y+=Math.hypot(p[0]-q.last[0],p[1]-q.last[1])/q.o.r;q.last=p;q.g.position.set(p[0],0,p[1]);});
    M.arms.forEach(function(q){q.g.rotation.y=-golfArmAng(q.o,t);});
    M.pops.forEach(function(q){var s=golfPopS(q.o,t);q.g.visible=s>0.02;if(q.o.sk==='geyser')q.m.scale.set(q.o.r*Math.max(s,0.001),0.8+Math.sin(t*20)*0.05,q.o.r*Math.max(s,0.001));else q.m.scale.setScalar(q.o.r*Math.max(s,0.001));});
    M.spin.forEach(function(q){q.m.rotation.z+=q.w*fdt;});M.chev.forEach(function(q){var c=q.c,m=c.per?Math.sin(t*2*Math.PI/c.per):1;q.tx.offset.y=(q.tx.offset.y+fdt*0.6*m)%1;});
    M.tele.forEach(function(u,i){u.rotation.y+=fdt*1.5;u.position.y=0.75+Math.sin(t*2+i)*0.04;});
    M.fades.forEach(function(q){var on=golfGateOn(q.o,t);q.a=(q.a==null?on:q.a)+((on?1:0)-(q.a==null?on:q.a))*Math.min(1,fdt*10);q.mat.opacity=on?Math.max(0.55,q.a):q.a*0.5;q.m.visible=on||q.a>0.03;});
    M.pads.forEach(function(q){q.m.emissiveIntensity=0.5+0.3*Math.sin(t*4+q.o.x);});}
  function golfBuild(P){golfClear();var st=golfStyleFor(golf.hole),S=st.S;golfThId=st.id;setBallFace(false); /* v24: Mini Golf never shows the face on the ball (incl. Icy Kingdom / Icy-look holes): plain Strike Zone ball */if(GTEX_KEY!==st.id){gTexDrop();GTEX_KEY=st.id;}golfStyleKey=st.id;
    var G=new T.Group(),M={mills:[],gates:[],parts:null,jelly:[],shoot:[]};golfGroup=G;golfMov=M;G.userData.P=P;golfHide(true);
    // lights / fog / sky
    hemi.color.set(S.hemi[0]);hemi.groundColor.set(S.hemi[1]);hemi.intensity=1.35;sun.color.set(0xffffff);sun.intensity=2.0;front.color.set(0xffffff);front.intensity=3.6;
    scene.fog.color.set(S.fog);scene.background.set(S.fog);GM.sky.map=skyTex(S);GM.sky.needsUpdate=true;var sky=new T.Mesh(new T.SphereGeometry(40,24,16),GM.sky);sky.renderOrder=-1;G.add(sky);M.sky=sky;if(GOLF_SKY!=='course'&&GSTY[GOLF_SKY])golfSkyApply(true);
    var x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;P.poly.forEach(function(p){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);z0=Math.min(z0,p[1]);z1=Math.max(z1,p[1]);});var cx=(x0+x1)/2,cz=(z0+z1)/2;sky.position.set(cx,0,cz);
    var gr=new T.Mesh(new T.CircleGeometry(30,40),new T.MeshStandardMaterial({color:new T.Color(S.fog).lerp(new T.Color(S.felt[0]),0.5),roughness:1}));gr.rotation.x=-Math.PI/2;gr.position.set(cx,-0.03,cz);gr.receiveShadow=true;G.add(gr);
    // felt with the glowing tile grid (tiles 0.25 m), raised slightly as a slab with a dark skirt
    GM.felt.map=feltTex(S);GM.felt.emissiveMap=feltGlow(S);GM.felt.emissive.set(S.felt[1]);GM.felt.emissiveIntensity=S.felt[2]==='carpet'?0.25:0.5;GM.felt.color.set(0xffffff);GM.felt.needsUpdate=true;
    var sh=new T.Shape();P.poly.forEach(function(p,i){if(i)sh.lineTo(p[0],-p[1]);else sh.moveTo(p[0],-p[1]);});
    var fg=new T.ShapeGeometry(sh),uv=fg.attributes.uv,pa=fg.attributes.position;for(var i=0;i<uv.count;i++)uv.setXY(i,pa.getX(i)*1.0,pa.getY(i)*1.0);
    var felt=new T.Mesh(fg,GM.felt);felt.rotation.x=-Math.PI/2;felt.position.y=0.001;felt.receiveShadow=true;G.add(felt);
    // rails (rounded, carved texture) + corner posts
    GM.rail.map=railTex(S);GM.rail.color.set(0xffffff);var rk=S.rail[1];GM.rail.metalness=rk==='metal'||rk==='neon'?0.5:0;GM.rail.roughness=rk==='ice'||rk==='crystal'?0.2:0.55;GM.rail.emissive.set(rk==='basalt'?0x401000:rk==='crystal'?0x200a40:0x000000);GM.rail.needsUpdate=true;
    GM.cap.map=capTex(S);GM.cap.needsUpdate=true;
    var rails=[],caps=[],glows=[],area=polyArea(P.poly),out=area>0?1:-1,m4=new T.Matrix4(),q4=new T.Quaternion(),Yax=new T.Vector3(0,1,0);
    P.segs.forEach(function(s){if(s.k!=='edge'&&s.k!=='w')return;var dx=s.x2-s.x1,dz=s.z2-s.z1,L=Math.hypot(dx,dz);if(L<1e-4)return;var ux=dx/L,uz=dz/L;
      // outward normal for edges (shape y = -z, so a CCW shape in (x,-z) has its outside on the right of travel)
      var nx=-uz,nz=ux,off=s.k==='edge'?RAIL_W/2-0.02:0;if(s.k==='edge'&&gInPoly(P,(s.x1+s.x2)/2+nx*0.05,(s.z1+s.z2)/2+nz*0.05)){nx=-nx;nz=-nz;}
      var e1=s.k==='edge'?(gCornerConvex(P,s,0)?RAIL_W*0.5:0.02):0.02,e2=s.k==='edge'?(gCornerConvex(P,s,1)?RAIL_W*0.5:0.02):0.02;q4.setFromAxisAngle(Yax,Math.atan2(dx,dz));m4.compose(new T.Vector3(s.x1+nx*off-ux*e1,0,s.z1+nz*off-uz*e1),q4,new T.Vector3(s.k==='w'?G_WALL_TH*2/RAIL_W:1,1,1));rails.push([railGeo(L+e1+e2),m4.clone()]);
      // glowing trim strip along the inner top edge
      var gm=new T.Matrix4().compose(new T.Vector3((s.x1+s.x2)/2+nx*(off-RAIL_W/2-0.004),0.012,(s.z1+s.z2)/2+nz*(off-RAIL_W/2-0.004)),q4,new T.Vector3(0.014,0.018,L));glows.push([ni(new T.BoxGeometry(1,1,1)),gm]);});
    // check polygon orientation by testing a point just inside the first edge; flip if rails landed inside
    P.poly.forEach(function(p,i){var c=gPostSpot(P,i,0.118);caps.push([postGeo(S),new T.Matrix4().makeTranslation(c[0],0,c[1])]);});
    P.segs.forEach(function(s){if(s.k==='w'){caps.push([postGeo(S,G_WALL_TH/0.118),new T.Matrix4().makeTranslation(s.x1,0,s.z1)]);caps.push([postGeo(S,G_WALL_TH/0.118),new T.Matrix4().makeTranslation(s.x2,0,s.z2)]);}});
    var rm=gMerge(rails,GM.rail);if(rm){rm.userData.solid='rail';G.add(rm);}var cm=gMerge(caps,GM.cap);if(cm){cm.userData.solid='post';G.add(cm);}var gm2=gMerge(glows,GM.glow);if(gm2){GM.glow.color.set(S.glow);G.add(gm2);}
    // sand / water
    GM.sand.map=sandTex(S);GM.sand.needsUpdate=true;
    P.sand.forEach(function(r){var g=new T.ShapeGeometry(roundRect(r,0.12));var m=new T.Mesh(g,GM.sand);m.rotation.x=-Math.PI/2;m.position.y=0.004;m.receiveShadow=true;G.add(m);var rim=new T.Mesh(ringRect(r,0.12,0.035),GM.cap);rim.position.y=0.0045;G.add(rim);});
    var wc=S===GSTY.space?[0x2a0a5a,0x8a3aff]:S===GSTY.lava?[0xff5a00,0xff8a1a]:S===GSTY.racing?[0x1a3a6a,0x2a8aff]:[0x1a7ae8,0x2ad0ff];GM.water.color.set(wc[0]);GM.water.emissive.set(wc[1]);GM.water.emissiveIntensity=S===GSTY.lava?1.2:0.45;
    P.water.forEach(function(r){var m=new T.Mesh(new T.ShapeGeometry(roundRect(r,0.1)),(r.sk||S.water)?g21WaterMat(r.sk||S.water):GM.water);m.rotation.x=-Math.PI/2;m.position.y=0.003;G.add(m);var rim=new T.Mesh(ringRect(r,0.1,0.04),GM.cap);rim.position.y=0.0045;G.add(rim);});
    hA=[];hGA=[];
    // bumpers (same radius as their colliders)
    P.circ.forEach(function(c){HB.makeTranslation(c.x,0,c.z);var k=c.sk||S.bump||'post';if(g21Bump(c,k,S))return;
      if(k==='hay'){for(var hi=0;hi<4;hi++)hc([0xe8c050,0xd8a838][hi%2],0,hi*0.06,0,c.r,0.06);hp('tor',0xb88a2a,0,0.241,0,c.r*0.5,c.r*0.5,0.12,Math.PI/2,0,0);hs(0xb88a2a,0,0.24,0,c.r*0.18,0.25);return;}
      if(k==='tyre'){hc(0x15151a,0,0,0,c.r*0.96,0.2);for(var i=0;i<3;i++){hp('tor',0x15151a,0,0.04+i*0.06,0,c.r/1.3,c.r/1.3,0.1,Math.PI/2,0,0);}hc(0xd82a2a,0,0.2,0,c.r*0.5,0.01);}
      else if(k==='crown'){hc(0xff9ad8,0,0,0,c.r,0.16);hc(0xffd34a,0,0.16,0,c.r,0.04,true);for(var j=0;j<5;j++){var a=j/5*Math.PI*2;hk(0xffd34a,Math.cos(a)*c.r*0.8,0.2,Math.sin(a)*c.r*0.8,0.03,0.08,true);}}
      else if(k==='planet'){hc(0x3a3a5a,0,0,0,c.r,0.12);hs(0x8a6aff,0,0.13,0,c.r,1,1);hp('tor',0x3ae8ff,0,0.29,0,c.r*0.9,c.r*0.9,0.2,1.42,0,0,true);}
      else{hc(new T.Color(S.rail[0]).getHex(),0,0,0,c.r,0.15);hp('tor',S.glow,0,0.15,0,c.r/1.3,c.r/1.3,0.15,Math.PI/2,0,0,true);hs(S.glow,0,0.16,0,c.r*0.45,0.4,1,true);}});
    // windmills: same tunnel walls + blade timing, reskinned per style
    P.mills.forEach(function(o){var g=new T.Group();g.position.set(o.x,0,o.z);g.rotation.y=-o.a;var hw=o.w/2,op=0.2,D=0.25,sw=hw-op,k=S.mill||'mill',wcol=new T.Color(S.rail[0]).getHex();
      HB.makeRotationY(-o.a).setPosition(o.x,0,o.z);
      if(k==='flag'){[-1,1].forEach(function(s){hb(0x1a1a20,s*(op+sw/2),0.25,0,sw,0.5,2*D);for(var i=0;i<3;i++)hb(i%2?0xffffff:0xd82a2a,s*(op+sw/2),0.08+i*0.16,0,sw+0.004,0.05,2*D+0.004);for(var j=0;j<2;j++)hp('tor',0x15151a,s*(op+sw/2),0.53+j*0.08,0,sw*0.3,sw*0.3,0.25,Math.PI/2,0,0);});hb(0xffd400,0,0.42,0,2*op+0.1,0.14,2*D,true);hc(0x9a9aa8,0,0.49,0,0.03,0.5);}
      else if(k==='tower'){[-1,1].forEach(function(s){hb(0xe8d8f8,s*(op+sw/2),0.27,0,sw,0.54,2*D);hk(0xff7ac8,s*(op+sw/2),0.54,0,sw*0.6,0.35);});hb(0xe8d8f8,0,0.45,0,2*op,0.18,2*D);hc(0xe8d8f8,0,0.45,-0.05,0.28,0.55);hk(0xff7ac8,0,1.0,-0.05,0.34,0.5);hs(0xffd34a,0,1.52,-0.05,0.04,1,1,true);}
      else if(k==='sat'){[-1,1].forEach(function(s){hb(0x4a4a6a,s*(op+sw/2),0.25,0,sw,0.5,2*D);hb(0x3ae8ff,s*(op+sw/2),0.5,0,sw*0.9,0.02,2*D*0.9,true);});hb(0x4a4a6a,0,0.42,0,2*op,0.16,2*D);hp('hemi',0xc8c8e0,0,0.62,0,0.3,0.2,0.3);hs(0xff3a6a,0,0.85,0,0.04,1,1,true);}
      else{[-1,1].forEach(function(s){hb(0xfff0dc,s*(op+sw/2),0.25,0,sw,0.5,2*D);hb(wcol,s*(op+sw/2),0.04,0,sw+0.004,0.08,2*D+0.004);});hb(0xfff0dc,0,0.4,0,2*op,0.2,2*D);hk(new T.Color(S.glow).multiplyScalar(0.85).getHex(),0,0.5,0,0.62,0.55);hb(wcol,0,0.4,D+0.01,2*op,0.2,0.02);
        hs(S.glow,-0.25,0.3,D+0.01,0.05,1,0.3,true);hs(S.glow,0.25,0.3,D+0.01,0.05,1,0.3,true);}
      var bl=new T.Group();bl.userData.solid='blade';bl.position.set(0,G_HUB_Y,-G_BL_U);var bm=new T.MeshStandardMaterial({roughness:0.5,side:T.DoubleSide,map:k==='flag'?checkTex():null,color:k==='flag'?0xffffff:k==='tower'?0xffd34a:k==='sat'?0x2a5aff:0xfff8f0,emissive:k==='sat'?0x1a3aff:0x000000,emissiveIntensity:0.6});
      for(var j=0;j<4;j++){var arm=new T.Group();arm.rotation.z=j*Math.PI/2;var spar=new T.Mesh(new T.BoxGeometry(0.012,0.56,0.013),GM.cap);spar.position.set(0.006,-0.28,0);arm.add(spar);var sail=new T.Mesh(new T.BoxGeometry(0.15,0.44,0.012),bm);sail.position.set(0.075,-0.34,0);sail.castShadow=true;arm.add(sail);bl.add(arm);}
      var hub=new T.Mesh(new T.CylinderGeometry(0.06,0.06,0.07,14),GM.cap);hub.rotation.x=Math.PI/2;bl.add(hub);g.add(bl);G.add(g);M.mills.push({o:o,bl:bl,mat:bm});});
    // v20 tunnels: side blocks exactly on the collider footprint (s in [op,hw], u in [-D,D]); everything over the opening starts above 0.34 m
    P.tunnels.forEach(function(o){var hw=o.w/2,op=o.op,D=o.D,sw=hw-op,k=o.sk||S.tunnel||'barn',xm=op+sw/2;HB.makeRotationY(-o.a).setPosition(o.x,0,o.z);if(g21Tunnel(o,k,hw,op,D,sw,xm))return;
      if(k==='pit'){[-1,1].forEach(function(e){hb(0x8a8e98,e*xm,0.3,0,sw,0.6,2*D);hb(0xffd400,e*xm,0.58,0,sw+0.004,0.04,2*D+0.004,true);for(var c=0;c<6;c++)hb(c%2?0x111111:0xffffff,e*(op+0.03+c*0.07),0.62,D-0.02,0.07,0.04,0.04);});
        hb(0x8a8e98,0,0.47,0,2*op,0.26,2*D);hp('cyl',0xc8c8d0,0,0.39,D-0.05,0.05,2*op,0.05,0,0,Math.PI/2);hb(0xd82a2a,0,0.75,D-0.02,0.5,0.2,0.04);hb(0xffffff,0,0.75,D,0.36,0.08,0.01,true);
        hb(0x2a2a30,0,0.62,0,o.w+0.06,0.05,2*D+0.1);}
      else if(k==='gate'){[-1,1].forEach(function(e){hb(0xe8d8f8,e*xm,0.35,0,sw,0.7,2*D);for(var c=0;c<3;c++)hb(0xe8d8f8,e*(op+0.06+c*0.17),0.75,D-0.05,0.08,0.1,0.1);hc(0xe8d8f8,e*xm,0.7,0,0.14,0.35);hk(0xff7ac8,e*xm,1.05,0,0.18,0.3);hs(0xffd34a,e*xm,1.4,0,0.035,1,1,true);});
        hb(0xd8c0f0,0,0.52,0,2*op,0.36,2*D);hb(0xffd34a,0,0.36,D+0.005,2*op,0.03,0.01,true);for(var b2=0;b2<5;b2++)hb(0x5a4a6a,-op+0.05+b2*(2*op-0.1)/4,0.44,D-0.04,0.02,0.12,0.02);hp('heart',0xff4a8a,0,0.6,D+0.02,0.08,0.08,0.08,0,0,0,true);}
      else if(k==='hangar'){[-1,1].forEach(function(e){hb(0x4a4a6a,e*xm,0.3,0,sw,0.6,2*D);hb(0x3ae8ff,e*xm,0.6,0,sw*0.9,0.02,2*D*0.9,true);hb(0x3ae8ff,e*(op+0.01),0.17,D+0.003,0.02,0.34,0.006,true);});
        hb(0x4a4a6a,0,0.47,0,2*op,0.26,2*D);hp('hemi',0xb0b0c8,0,0.6,0,hw,0.38,D);hs(0xff3a6a,0,1.0,0,0.04,1,1,true);hb(0x3ae8ff,0,0.36,D+0.003,2*op,0.02,0.006,true);}
      else{[-1,1].forEach(function(e){hb(0xc8282a,e*xm,0.3,0,sw,0.6,2*D);hb(0xffffff,e*(op+0.025),0.17,D+0.003,0.05,0.34,0.006);hb(0xffffff,e*(op+0.025),0.17,-D-0.003,0.05,0.34,0.006);
          hb(0xffffff,e*xm,0.3,D+0.003,sw*0.8,0.03,0.006,false,0,0,e*0.6);hb(0xffffff,e*xm,0.3,D+0.003,sw*0.8,0.03,0.006,false,0,0,-e*0.6);});
        hb(0xc8282a,0,0.47,0,2*op,0.26,2*D);hb(0xffffff,0,0.36,D+0.003,2*op+0.1,0.04,0.006);hb(0xffffff,0,0.36,-D-0.003,2*op+0.1,0.04,0.006);
        hp('tri',0xc8282a,0,0.6,0,hw+0.04,0.42,2*D);[-1,1].forEach(function(e){hb(0x6a2a1a,e*(hw+0.04)/2,0.82,0,Math.hypot(hw+0.04,0.42)+0.06,0.04,2*D+0.12,false,0,0,-e*Math.atan2(0.42,hw+0.04));});hb(0xfff4e0,0,0.75,D+0.003,0.22,0.16,0.006);hs(0xffd23a,0,0.75,D+0.01,0.04,1,0.3,true);}});
    golfBuild21(P,G,M,S);
    // moving gates
    P.gates.forEach(function(o){var mat=new T.MeshStandardMaterial({roughness:0.4,map:S===GSTY.racing?railTex(S):null,color:S===GSTY.racing?0xffffff:new T.Color(S.glow).lerp(new T.Color(0xffffff),0.2),emissive:S.glow,emissiveIntensity:S===GSTY.racing?0.1:0.35});
      if(o.sk){var GK={door:0xc8783a,foot:0x4ac85a,comet:0x9af0ff,tentacle:0x9a4ad8,taffy:0xff8ad8,ice:0xbff4ff,ghost:0xb8fff0,lava:0xff7a1a,bone:0xfff4e0};if(GK[o.sk]!=null){mat.color.set(GK[o.sk]);mat.emissive.set(GK[o.sk]);}}if(o.fade){mat.transparent=true;mat.color.set(0xc8fff0);mat.emissive.set(0x6affd0);mat.emissiveIntensity=0.6;}
      var g=new T.Mesh(new T.BoxGeometry(o.w,0.18,0.1),mat);g.castShadow=true;if(o.fade)M.fades.push({o:o,m:g,mat:mat});g.position.set(o.x,0.09,o.z);g.rotation.y=-o.a;[-1,1].forEach(function(sd){var cp=new T.Mesh(new T.CylinderGeometry(0.05,0.05,0.18,16),mat);cp.position.set(sd*o.w/2,0,0);g.add(cp);});g.userData.solid='gate';G.add(g);M.gates.push({o:o,m:g,mat:mat});
      [-1,1].forEach(function(sd){var sp=o.amp+o.w/2+0.06;while(sp<3&&gInPoly(P,gWorld(o,0,sd*sp)[0],gWorld(o,0,sd*sp)[1]))sp+=0.01;var p=gWorld(o,0,sd*(sp+0.07));HB.makeTranslation(p[0],0,p[1]);hc(new T.Color(S.rail[0]).getHex(),0,0,0,0.035,0.24);hs(S.glow,0,0.26,0,0.045,1,1,true);});});
    // ramps: felt top + wedge side rails; loops: smooth swooping felt band with rounded rails
    P.ramps.forEach(function(o){var g=new T.Group();g.position.set(o.x,0,o.z);g.rotation.y=-o.a;var hyp=Math.hypot(o.len,G_RAMP_H),ang=Math.atan2(G_RAMP_H,o.len);
      var top=new T.Mesh(new T.PlaneGeometry(o.w,hyp),GM.felt);top.rotation.x=-Math.PI/2+ang;top.position.set(0,G_RAMP_H/2+0.004,-o.len/2);top.receiveShadow=true;top.userData.floor=1;g.add(top);
      var wsh=new T.Shape();wsh.moveTo(0,0);wsh.lineTo(o.len,0);wsh.lineTo(o.len,G_RAMP_H+0.2);wsh.lineTo(0,0.2);wsh.closePath();
      [-1,1].forEach(function(sd){var wg=new T.ExtrudeGeometry(wsh,{depth:0.06,bevelEnabled:false});var w=new T.Mesh(wg,GM.rail);w.rotation.y=Math.PI/2;w.position.set(sd>0?o.w/2:-o.w/2-0.06,0,0);w.castShadow=true;w.userData.solid='ramp';g.add(w);});
      G.add(g);});
    P.loops.forEach(function(o){var g=new T.Group();g.position.set(o.x,0,o.z);g.rotation.y=-o.a;var R=G_LOOP_R+BALL_R,N=64,half=0.28;
      var pos=[],nor=[],uvs=[],idx=[];for(var i=0;i<=N;i++){var ph=i/N*Math.PI*2,u=0.05+0.75*ph/(Math.PI*2),cy=BALL_R+G_LOOP_R;var px=-(u+R*Math.sin(ph)),py=cy-R*Math.cos(ph),nx=Math.sin(ph),ny=Math.cos(ph);
        // inward-facing (towards the loop centre) running surface
        for(var s=0;s<2;s++){pos.push(s?half:-half,py,px);nor.push(0,ny,nx);uvs.push(s,i/N*3);}if(i<N){var a=i*2;idx.push(a,a+2,a+1,a+1,a+2,a+3);}}
      var lg=new T.BufferGeometry();lg.setAttribute('position',new T.Float32BufferAttribute(pos,3));lg.setAttribute('normal',new T.Float32BufferAttribute(nor,3));lg.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));lg.setIndex(idx);
      var lm=new T.Mesh(lg,new T.MeshStandardMaterial({map:GM.felt.map,emissiveMap:GM.felt.emissiveMap,emissive:S.felt[1],emissiveIntensity:0.5,roughness:0.8,side:T.DoubleSide}));lm.castShadow=true;lm.userData.floor=1;g.add(lm);M.loopMat=lm.material;
      [-1,1].forEach(function(sd){var pts=[];for(var i=0;i<=N;i++){var ph=0.75+i/N*(Math.PI*2-1.5),u=0.05+0.75*ph/(Math.PI*2);pts.push(new T.Vector3(sd*0.345,BALL_R+G_LOOP_R-(R+0.02)*Math.cos(ph)+0.03,-(u+(R+0.02)*Math.sin(ph))));}
        var tg=new T.TubeGeometry(new T.CatmullRomCurve3(pts),96,0.05,10,false);var tm=new T.Mesh(tg,GM.rail);tm.castShadow=true;g.add(tm);
        var gpts=pts.map(function(p){return new T.Vector3(sd*half*0.98,p.y-0.025,p.z);});var gt=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(gpts),96,0.008,5,false),GM.glow);g.add(gt);});
      G.add(g);});
    // cup with glowing rim + flag
    var cp=new T.Mesh(new T.CircleGeometry(G_CUP,28),GM.cup);cp.rotation.x=-Math.PI/2;cp.position.set(P.cup.x,0.006,P.cup.z);G.add(cp);
    var rim=new T.Mesh(new T.RingGeometry(G_CUP,G_CUP+0.03,32),GM.glow);rim.rotation.x=-Math.PI/2;rim.position.set(P.cup.x,0.007,P.cup.z);G.add(rim);
    var beam=new T.Mesh(new T.CylinderGeometry(0.012,0.03,0.62,10,1,true),new T.MeshBasicMaterial({color:S.glow,transparent:true,opacity:0.35,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));beam.position.set(P.cup.x,0.62,P.cup.z);G.add(beam);
    var fpole=new T.Mesh(new T.CylinderGeometry(0.012,0.012,0.4,8),GM.cap);fpole.position.set(P.cup.x+G_CUP*0.6,0.94+0.2-0.2,P.cup.z);G.add(fpole);var fball=new T.Mesh(new T.SphereGeometry(0.03,10,8),GM.add);fball.position.set(P.cup.x+G_CUP*0.6,1.15,P.cup.z);G.add(fball);
    var fs=new T.Shape();fs.moveTo(0,0);fs.quadraticCurveTo(0.18,0.02,0.32,-0.09);fs.quadraticCurveTo(0.18,-0.14,0,-0.2);var fl=new T.Mesh(new T.ShapeGeometry(fs,8),new T.MeshStandardMaterial({color:S.glow,emissive:S.glow,emissiveIntensity:0.5,side:T.DoubleSide}));fl.position.set(P.cup.x+G_CUP*0.6,0.94,P.cup.z);G.add(fl);M.flag=fl;
    // tee: mat + wooden 'Hole N' sign facing the camera
    var ty=golfAimYaw(P,P.H.t[0],P.H.t[1]),td=gDir(ty),tnx=-td[1],tnz=td[0];
    var tee=new T.Mesh(new T.BoxGeometry(0.4,0.008,0.4),new T.MeshStandardMaterial({color:new T.Color(S.felt[0]).multiplyScalar(0.6),roughness:1}));tee.position.set(P.H.t[0],0.004,P.H.t[1]);tee.rotation.y=-ty;G.add(tee);
    var signX=P.H.t[0]-tnx*1.05+td[0]*0.35,signZ=P.H.t[1]-tnz*1.05+td[1]*0.35;if(gInPoly(P,signX,signZ)){signX=P.H.t[0]-tnx*1.5;signZ=P.H.t[1]-tnz*1.5;}
    GTEX.sign=gCanvas(256,192,function(g,w,h){var R=rnd(9);g.fillStyle='#7a3a8a';g.fillRect(0,0,w,h);var wood=new T.Color(S.rail[1]==='wood'?S.rail[0]:0x8a5a3a);g.fillStyle=hx(wood);g.fillRect(0,0,w,h);
      g.strokeStyle=hx(wood.clone().multiplyScalar(0.6));g.globalAlpha=0.5;for(var i=0;i<10;i++){g.lineWidth=1+R()*2;var y=R()*h;g.beginPath();g.moveTo(0,y);g.bezierCurveTo(w/3,y+8,w*2/3,y-8,w,y);g.stroke();}g.globalAlpha=1;
      g.strokeStyle='rgba(0,0,0,.35)';g.lineWidth=10;g.strokeRect(5,5,w-10,h-10);g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.shadowColor='rgba(0,0,0,.6)';g.shadowBlur=6;
      g.font='bold 62px sans-serif';g.fillText('Hole',w/2,h*0.33);g.font='bold 78px sans-serif';g.fillText(String(golf.hole+1),w/2,h*0.72);});
    GM.sign.map=GTEX.sign;GM.sign.needsUpdate=true;var sg=new T.Group();sg.position.set(signX,0,signZ);sg.rotation.y=-ty+0.35*(1);
    var board=new T.Mesh(new T.BoxGeometry(0.62,0.46,0.05),[GM.rail,GM.rail,GM.rail,GM.rail,GM.sign,GM.rail]);board.position.y=0.78;board.rotation.y=Math.PI;board.castShadow=true;sg.add(board);
    var post=new T.Mesh(new T.BoxGeometry(0.07,0.6,0.07),GM.rail);post.position.y=0.3;sg.add(post);G.add(sg);
    // hero prop: big, beside the course, clear of the play line and of the camera's view down the path
    var km=mergeAcc(hA,GM.hero),kgl=mergeAcc(hGA,decorGlow);if(km){km.castShadow=km.receiveShadow=true;km.userData.solid='kit';G.add(km);}if(kgl)G.add(kgl);
    var ICEK=golf.pack==='iceking',TVBOX={fr:0.66,h:1.9};HB.identity();hA=[];hGA=[];if(!ICEK)(HERO[st.hero]||HERO.snowman)();var hbx=ICEK?TVBOX:heroBox();var hero=heroSpot(P,x0,x1,z0,z1,hbx);if(ICEK)hero.s=Math.min(hero.s,1.7);HB.makeRotationY(hero.yaw).scale(new T.Vector3(hero.s,hero.s,hero.s)).setPosition(hero.x,0,hero.z);hA.concat(hGA).forEach(function(a){a[2].premultiply(HB);});hero.kind=ICEK?'none':st.hero;hero.box=hbx;M.hero=hero;
    var hm=mergeAcc(hA,GM.hero),hg=mergeAcc(hGA,decorGlow);hA=[];hGA=[];if(hm){hm.castShadow=true;hm.receiveShadow=true;G.add(hm);}if(hg)G.add(hg);
    // v24: no TV sets on any Mini Golf course (incl. Icy Kingdom): no TV object, screen, picture or text. The TV was scenery only
    // (never a collider: golf physics uses the compiled hole P), so collisions / solver results are unaffected. Bowling lane TVs are unchanged.
    M.tv=null;
    g22Pieces(G,P,M);
    // layered theme props: near ring (scaled x3), far ring (x6), all outside the course
    dR=rnd(17+golf.hole*31);dAcc=[];gAcc=[];var kinds=S.props.split(',');
    function dist(x,z){var d=1e9;P.segs.forEach(function(s){if(s.k!=='edge')return;var ex=s.x2-s.x1,ez=s.z2-s.z1,L2=ex*ex+ez*ez,t=Math.max(0,Math.min(1,((x-s.x1)*ex+(z-s.z1)*ez)/L2));d=Math.min(d,Math.hypot(x-s.x1-ex*t,z-s.z1-ez*t));});return d;}
    function place(kind,x,z,s){var f=DECOR[kind];if(!f)return;var tv=M.tv;if(tv){if(Math.hypot(x-tv.x,z-tv.z)<tv.r+0.5)return;if(tv.cam){var tcx=tv.cam[0],tcz=tv.cam[1],tr=Math.hypot(tv.x-tcx,tv.z-tcz),tp=Math.hypot(x-tcx,z-tcz);if(tp<tr+0.3&&Math.abs(gWrap(Math.atan2(x-tcx,-(z-tcz))-Math.atan2(tv.x-tcx,-(tv.z-tcz))))<Math.atan2(tv.r+0.6,tr)+0.04)return;}}if(hero.cam){var hcx=hero.cam[0],hcz=hero.cam[1],hr=Math.hypot(hero.x-hcx,hero.z-hcz),pr2=Math.hypot(x-hcx,z-hcz);if(pr2<hr+0.3&&Math.abs(gWrap(Math.atan2(x-hcx,-(z-hcz))-Math.atan2(hero.x-hcx,-(hero.z-hcz))))<Math.atan2(hero.box.fr*hero.s+0.6,hr)+0.04)return;}dQ.setFromAxisAngle(DY,dR()*6.28);dV.set(x,0,z);dS.set(s,s,s);BASE.compose(dV,dQ,dS);f();}
    for(var x=x0-2;x<=x1+2;x+=0.7)for(var z=z0-2;z<=z1+1.6;z+=0.7){var px=x+(dR()-0.5)*0.4,pz=z+(dR()-0.5)*0.4;if(gInPoly(P,px,pz))continue;var d=dist(px,pz);if(Math.hypot(px-hero.x,pz-hero.z)<hero.box.fr*hero.s+0.4)continue;
      if(pz>P.H.t[1]-1.4&&Math.abs(px-P.H.t[0])<2.2)continue;if(Math.hypot(px-signX,pz-signZ)<0.5)continue;if(d>0.3&&d<1.6&&dR()<0.5)place(kinds[(dR()*kinds.length)|0],px,pz,(d<0.7?1.3:2.2)+dR()*0.6);}
    for(var k=0;k<40;k++){var a=k/40*6.28+dR()*0.2,rx=(x1-x0)/2+4+dR()*4,rz=(z1-z0)/2+4+dR()*4,bx=cx+Math.sin(a)*rx,bz=cz-Math.cos(a)*rz;if(bz>z1+1&&Math.abs(bx-P.H.t[0])<3)continue;place(kinds[(dR()*kinds.length)|0],bx,bz,5+dR()*4);}
    var dm=mergeAcc(dAcc,decorMat),dg=mergeAcc(gAcc,decorGlow);dAcc=[];gAcc=[];if(dm){dm.castShadow=false;G.add(dm);}if(dg)G.add(dg);
    var puffM=new T.SpriteMaterial({map:dotTex(),color:S.glow,transparent:true,opacity:0.22,blending:T.AdditiveBlending,depthWrite:false,fog:false,toneMapped:false});
    for(var pf=0;pf<12;pf++){var spr=new T.Sprite(pf%3?puffM:puffM.clone());if(pf%3===0)spr.material.color.set(S.part[1]);var pa2=pf/12*6.28;var sr=3+dR()*4;spr.scale.set(sr,sr,1);
      spr.position.set(cx+Math.sin(pa2)*((x1-x0)/2+6+dR()*5),0.6+dR()*2.5,Math.min(P.H.t[1]-3,cz-Math.cos(pa2)*((z1-z0)/2+6+dR()*5)));G.add(spr);}
    // ambient particles (bubbles / snow / fireflies / embers / stars / hearts), additive glow sprites
    var NPt=LOWQ?90:170,pp=new Float32Array(NPt*3),seed=new Float32Array(NPt);for(var i3=0;i3<NPt;i3++){pp[i3*3]=x0-3+dR()*(x1-x0+6);pp[i3*3+1]=dR()*2.6;pp[i3*3+2]=z0-3+dR()*(z1-z0+6);seed[i3]=dR()*100;}
    var pg=new T.BufferGeometry();pg.setAttribute('position',new T.BufferAttribute(pp,3));GM.part.map=dotTex();GM.part.color.set(S.part[1]);GM.part.size=S.part[0]==='snow'||S.part[0]==='bubble'?0.07:0.1;GM.part.needsUpdate=true;
    var pts=new T.Points(pg,GM.part);pts.frustumCulled=false;G.add(pts);M.parts={g:pg,p:pp,s:seed,kind:S.part[0],box:[x0-3,x1+3,z0-3,z1+3]};
    if(S.jelly){for(var j=0;j<6;j++){var jg=new T.Group(),jm=new T.MeshBasicMaterial({color:[0xff6ad8,0x6ad8ff,0xd08aff][j%3],transparent:true,opacity:0.75,toneMapped:false});var dome=new T.Mesh(new T.SphereGeometry(0.16,14,8,0,6.29,0,1.6),jm);jg.add(dome);
        for(var t=0;t<5;t++){var tl=new T.Mesh(new T.CylinderGeometry(0.006,0.003,0.35,4),jm);tl.position.set(Math.cos(t*1.3)*0.08,-0.17,Math.sin(t*1.3)*0.08);jg.add(tl);}
        var ja=j/6*6.28;jg.position.set(cx+Math.sin(ja)*((x1-x0)/2+1.6),1.2+j%3*0.5,Math.min(P.H.t[1]-1.8,cz+Math.cos(ja)*((z1-z0)/2+1.4)));jg.userData.y=jg.position.y;jg.userData.ph=j;G.add(jg);M.jelly.push(jg);}}
    if(S.shooting||S===GSTY.nightsky){for(var s2=0;s2<3;s2++){var st2=new T.Mesh(new T.PlaneGeometry(1.6,0.03),new T.MeshBasicMaterial({map:null,color:0xffffff,transparent:true,opacity:0.0,blending:T.AdditiveBlending,depthWrite:false,fog:false,toneMapped:false}));G.add(st2);M.shoot.push({m:st2,t:s2*2.3});}}
    scene.add(G);golfKey=P.H.n;renderer.shadowMap.needsUpdate=true;shN=6;try{renderer.compile(scene,cam);}catch(e){}}
  function roundRect(r,rad){var s=new T.Shape(),x0=r.x0,x1=r.x1,y0=-r.z1,y1=-r.z0;rad=Math.min(rad,(x1-x0)/2,(y1-y0)/2);s.moveTo(x0+rad,y0);s.lineTo(x1-rad,y0);s.quadraticCurveTo(x1,y0,x1,y0+rad);s.lineTo(x1,y1-rad);s.quadraticCurveTo(x1,y1,x1-rad,y1);
    s.lineTo(x0+rad,y1);s.quadraticCurveTo(x0,y1,x0,y1-rad);s.lineTo(x0,y0+rad);s.quadraticCurveTo(x0,y0,x0+rad,y0);return s;}
  function ringRect(r,rad,w){var g=[];var A=roundRect(r,rad).getPoints(6);for(var i=0;i<A.length;i++){var a=A[i],b=A[(i+1)%A.length];var L=Math.hypot(b.x-a.x,b.y-a.y);if(L<1e-4)continue;var m=new T.Matrix4().compose(new T.Vector3((a.x+b.x)/2,0.012,-(a.y+b.y)/2),new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),Math.atan2(b.x-a.x,-(b.y-a.y))),new T.Vector3(w,0.024,L+w));g.push([ni(new T.BoxGeometry(1,1,1)),m]);}
    var mm=gMerge(g,GM.cap);return mm.geometry;}
  function postGeo(S,sc){sc=sc||1;var k=S.post,g;
    if(k==='tyre'){g=ni(new T.TorusGeometry(0.075*sc,0.035*sc,8,16));g.rotateX(Math.PI/2);g.translate(0,0.21*sc,0);}
    else if(k==='turret'){g=ni(new T.ConeGeometry(0.1*sc,0.18*sc,12));g.translate(0,0.3*sc,0);}
    else if(k==='orb'){g=ni(new T.SphereGeometry(0.075*sc,14,10));g.translate(0,0.24*sc,0);}
    else if(k==='gem'){g=ni(new T.OctahedronGeometry(0.09*sc,0));g.translate(0,0.27*sc,0);}
    else{g=ni(new T.CylinderGeometry(0.105*sc,0.115*sc,0.24*sc,14,1));g.translate(0,0.12*sc,0);}
    if(k==='tyre'||k==='turret'||k==='orb'||k==='gem'){var b=ni(new T.CylinderGeometry(0.09*sc,0.1*sc,0.2*sc,14));b.translate(0,0.1*sc,0);var m=gMerge([[b,new T.Matrix4()],[g,new T.Matrix4()]],GM.cap);return m.geometry;}
    return g;}
  // hero spot: outside the rails (1.0-2.4 m clear of them), inside the opening tee view so the player sees it, but well off the line to the cup
  // v22 golf TV set (same look as the lane TV: purple set, gold trim, antennae). Screen = a photo (Icy Kingdom) or a bowling picture.
  function golfTvPaint(g,w,h,k,photo){if(photo){g.fillStyle='#000';g.fillRect(0,0,w,h);var im=TVIMG[k];if(im&&im.complete&&im.naturalWidth){var iw=im.naturalWidth,ih=im.naturalHeight,sc=Math.max(w/iw,h/ih),dw=iw*sc,dh=ih*sc,
      pp=(PHOTO_POS[k]||'50% 30%').split(' ').map(function(v){return parseFloat(v)/100;});g.drawImage(im,(w-dw)*pp[0],(h-dh)*pp[1],dw,dh);}return;}
    if(k==='strike')bowlPic(g,w,h,{hz:0.32,scatter:true,word:'STRIKE!',wy:0.56,ball:[0.5,0.88,0.09]});
    else if(k==='spare')bowlPic(g,w,h,{hz:0.3,word:'SPARE!',wy:0.58,c1:'#bff6ff',c2:'#3aa0ff',ball:[0.5,0.88,0.09]});
    else bowlPic(g,w,h,{hz:0.3,ball:[0.5,0.8,0.1]});}
  function golfTvProp(sp,k,photo){var g=new T.Group(),tex=gCanvas(512,384,function(gg,w,h){golfTvPaint(gg,w,h,k,photo);});tex.wrapS=tex.wrapT=T.ClampToEdgeWrapping;
    if(GTEX.tvpic)GTEX.tvpic.dispose();GTEX.tvpic=tex;
    if(photo){var im=TVIMG[k];if(im&&!(im.complete&&im.naturalWidth))im.addEventListener('load',function(){if(GTEX.tvpic!==tex)return;golfTvPaint(tex.image.getContext('2d'),512,384,k,true);tex.needsUpdate=true;},{once:true});}
    var purple=new T.MeshStandardMaterial({color:0xa050f0,roughness:0.45}),gold=new T.MeshStandardMaterial({color:0xffd84a,roughness:0.35,metalness:0.3}),pink=new T.MeshStandardMaterial({color:0xff7ac0,emissive:0xff7ac0,emissiveIntensity:0.4}),
      scr=new T.MeshBasicMaterial({map:tex,toneMapped:false});
    function box(w,h,d,m,x,y,z){var b=new T.Mesh(new T.BoxGeometry(w,h,d),m);b.position.set(x,y,z);b.castShadow=true;g.add(b);return b;}
    box(0.07,0.5,0.07,gold,-0.36,0.25,0);box(0.07,0.5,0.07,gold,0.36,0.25,0);
    box(1.3,1.04,0.12,gold,0,0.98,-0.01);box(1.22,0.96,0.18,purple,0,0.98,0);
    var pl=new T.Mesh(new T.PlaneGeometry(1.04,0.78),scr);pl.position.set(0,1.0,0.092);g.add(pl);
    [-1,1].forEach(function(sd){var a=new T.Mesh(new T.CylinderGeometry(0.015,0.015,0.42,6),gold);a.position.set(sd*0.13,1.64,0);a.rotation.z=-sd*0.5;g.add(a);
      var bl=new T.Mesh(new T.SphereGeometry(0.045,10,8),pink);bl.position.set(sd*0.23,1.82,0);g.add(bl);});
    [0.42,0.5].forEach(function(x){var kb=new T.Mesh(new T.SphereGeometry(0.03,8,6),gold);kb.position.set(x,0.55,0.09);g.add(kb);});
    g.position.set(sp.x,0,sp.z);g.rotation.y=sp.yaw;g.scale.setScalar(sp.s);g.userData.tv=k;return g;}
  // v22 bonus-hole pieces drawn as their own meshes: spinning teacups (static round colliders), knockable pins, teeter board
  function g22Pieces(G,P,M){M.cups=[];M.kp=[];M.tt=[];var cols=[0xff7ac0,0x6ad0ff,0xffd23a,0x9a7aff];
    P.circ.forEach(function(c,i){if(c.sk!=='teacup')return;var g=new T.Group(),col=cols[i%cols.length],mt=new T.MeshStandardMaterial({color:col,roughness:0.4}),wt=new T.MeshStandardMaterial({color:0xffffff,roughness:0.35});
      var sau=new T.Mesh(new T.CylinderGeometry(c.r*1.15,c.r*1.05,0.03,28),wt);sau.position.y=0.015;g.add(sau);var cup=new T.Mesh(new T.CylinderGeometry(c.r,c.r*0.72,0.26,28,1,true),mt);cup.material.side=T.DoubleSide;cup.position.y=0.16;g.add(cup);
      var rim=new T.Mesh(new T.TorusGeometry(c.r,0.018,8,28),wt);rim.rotation.x=Math.PI/2;rim.position.y=0.29;g.add(rim);var hd=new T.Mesh(new T.TorusGeometry(0.07,0.018,8,16),mt);hd.position.set(c.r+0.04,0.17,0);g.add(hd);
      for(var d=0;d<6;d++){var dot=new T.Mesh(new T.SphereGeometry(0.025,8,6),wt);var da=d/6*6.28;dot.position.set(Math.cos(da)*c.r*0.88,0.18,Math.sin(da)*c.r*0.88);g.add(dot);}
      g.position.set(c.x,0,c.z);g.traverse(function(o){o.castShadow=true;});G.add(g);M.cups.push({g:g,s:i%2?-1:1});});
    P.kp.forEach(function(k){var g=new T.Group(),wt=new T.MeshStandardMaterial({color:0xffffff,roughness:0.3}),rd=new T.MeshStandardMaterial({color:0xd8262e,roughness:0.4});
      var pts=[[0,0],[0.035,0.005],[0.05,0.06],[0.045,0.12],[0.022,0.18],[0.02,0.21],[0.03,0.25],[0.022,0.29],[0,0.3]].map(function(q){return new T.Vector2(q[0]*k.r/0.05,q[1]*k.r/0.05);});
      var body=new T.Mesh(new T.LatheGeometry(pts,16),wt);g.add(body);[0.2,0.225].forEach(function(y){var st=new T.Mesh(new T.CylinderGeometry(0.0215*k.r/0.05,0.0215*k.r/0.05,0.01*k.r/0.05,16),rd);st.position.y=y*k.r/0.05;g.add(st);});
      g.position.set(k.x,0,k.z);g.traverse(function(o){o.castShadow=true;});G.add(g);M.kp.push({g:g,k:k});});
    P.tt.forEach(function(t){var len=t.z1-t.z0,w=t.x1-t.x0,g=new T.Group(),wood=new T.MeshStandardMaterial({color:0xc8894a,roughness:0.7}),rail=new T.MeshStandardMaterial({color:0xffd23a,roughness:0.4});
      var bd=new T.Mesh(new T.BoxGeometry(w,0.03,len),wood);bd.position.y=-0.012;g.add(bd);for(var pl=0;pl<Math.floor(len/0.3);pl++){var ln=new T.Mesh(new T.BoxGeometry(w,0.004,0.012),rail);ln.position.set(0,0.004,-len/2+0.15+pl*0.3);g.add(ln);}
      var pv=new T.Mesh(new T.CylinderGeometry(0.05,0.05,w+0.3,12),rail);pv.rotation.z=Math.PI/2;pv.position.y=-0.04;G.add(pv);pv.position.set((t.x0+t.x1)/2,-0.04,t.mid);
      g.position.set((t.x0+t.x1)/2,0,t.mid);G.add(g);M.tt.push({g:g,t:t});});}
  function g22Anim(M,G){if(M.cups)M.cups.forEach(function(c){c.g.rotation.y=G.t*1.6*c.s;});
    if(M.kp)M.kp.forEach(function(p){var k=p.k;if(!k.down){p.g.rotation.set(0,0,0);p.g.position.set(k.x,0,k.z);return;}var u=Math.min(1,(G.t-k.t)/0.35);
      p.g.position.set(k.x+k.dx*0.35*u,0.02*u,k.z+k.dz*0.35*u);p.g.rotation.set(-k.dz*1.5*u,0,k.dx*1.5*u);});
    if(M.tt)M.tt.forEach(function(q){q.g.rotation.x=-q.t.tilt*0.02;});}
  function heroSpot(P,x0,x1,z0,z1,bx,av){bx=bx||{fr:1,h:2.5};var tee=P.H.t,cup=P.cup,ty=golfAimYaw(P,tee[0],tee[1]),d=gDir(ty),cx0=tee[0]-d[0]*1.95,cz0=tee[1]-d[1]*1.95,best=null;
    var vc=new T.PerspectiveCamera(cam.fov,cam.aspect||0.45,0.05,80);vc.position.set(cx0,1.1,cz0);vc.lookAt(tee[0]+d[0]*1.9,0.1,tee[1]+d[1]*1.9);vc.updateMatrixWorld();vc.updateProjectionMatrix();
    var pv=new T.Vector3();function pr(x,y,z){pv.set(x,y,z).project(vc);return pv;}var cupN=pr(cup.x,0,cup.z).x,cr=Math.hypot(cup.x-cx0,cup.z-cz0),TOP=0.8;
    function edist(x,z){var dd=1e9;P.segs.forEach(function(s){if(s.k!=='edge')return;var ex=s.x2-s.x1,ez=s.z2-s.z1,L2=ex*ex+ez*ez,t=Math.max(0,Math.min(1,((x-s.x1)*ex+(z-s.z1)*ez)/L2));dd=Math.min(dd,Math.hypot(x-s.x1-ex*t,z-s.z1-ez*t));});return dd;}
    for(var x=x0-5;x<=x1+5;x+=0.25)for(var z=z0-6;z<=z1;z+=0.25){if(gInPoly(P,x,z))continue;var dx=x-cx0,dz=z-cz0,r=Math.hypot(dx,dz);if(r<4.5||r>15)continue;if(dx*d[0]+dz*d[1]<3)continue;
      var e=edist(x,z);if(e<0.7||e>5.5)continue;var smax=Math.min(2.6,(e-0.1)/bx.fr);if(smax<0.75)continue;
      var nb=pr(x,0,z),nx=nb.x,ny=nb.y;if(nb.z>1||Math.abs(nx)>0.75||ny>0.5)continue;if(av&&(Math.hypot(x-av.x,z-av.z)<av.r||(av.nx!=null&&Math.abs(nx-av.nx)<0.32)))continue;
      // biggest size whose top stays under the HUD band
      var lo=0.75,hi=smax;if(pr(x,bx.h*lo,z).y>TOP)continue;if(pr(x,bx.h*hi,z).y<=TOP)lo=hi;else for(var it=0;it<9;it++){var m=(lo+hi)/2;if(pr(x,bx.h*m,z).y>TOP)hi=m;else lo=m;}
      var sz=lo,top=pr(x,bx.h*sz,z).y,hw=Math.abs(pr(x+(-dz/r)*bx.fr*sz,0,z+(dx/r)*bx.fr*sz).x-nx);
      if(r<cr+1.5&&Math.abs(nx-cupN)<hw+0.12)continue; // would hide the cup
      var scr=top-ny,side=Math.abs(nx);var sc=scr*3-Math.abs(side-0.42)*2.2-(side<hw*0.6?1:0);if(!best||sc>best.sc)best={x:x,z:z,sc:sc,s:sz,scr:scr,nx:nx};}
    if(!best){var mz=(z0+z1)/2;best={x:av?x0-1.6:x1+1.6,z:mz,s:Math.max(0.8,Math.min(1.25,1.5/bx.fr))};}
    return {x:best.x,z:best.z,s:best.s,yaw:Math.atan2(cx0-best.x,cz0-best.z),cam:[cx0,cz0],scr:best.scr,nx:best.nx};}
  // v20 collider debug overlay: magenta = what the ball can hit (drawn at ball-centre height, through everything), cyan = sand, blue = water,
  // orange = ramps, yellow = loop mouth / cup. Moving parts (sails, gates) are redrawn from the physics functions every frame.
  var DBGM=null,DBGF=null;function golfDbg(on){var M=golfMov,G=golfGroup;if(!G)return;if(on&&!DBGF){DBGF=[scene.fog.near,scene.fog.far];scene.fog.near=400;scene.fog.far=500;}if(!on&&DBGF){scene.fog.near=DBGF[0];scene.fog.far=DBGF[1];DBGF=null;}if(M.dbg){G.remove(M.dbg);M.dbg.traverse(function(c){if(c.geometry)c.geometry.dispose();});M.dbg=null;}if(!on)return;
    if(!DBGM)DBGM={c:new T.LineBasicMaterial({color:0xff00ff,depthTest:false,transparent:true,toneMapped:false}),s:new T.LineBasicMaterial({color:0x00ffff,depthTest:false,transparent:true,toneMapped:false}),
      w:new T.LineBasicMaterial({color:0x2a6aff,depthTest:false,transparent:true,toneMapped:false}),r:new T.LineBasicMaterial({color:0xff9a00,depthTest:false,transparent:true,toneMapped:false}),y:new T.LineBasicMaterial({color:0xffff00,depthTest:false,transparent:true,toneMapped:false})};
    var P=G.userData.P,D=new T.Group(),y=BALL_R;D.renderOrder=999;function L(pts,m){var g=new T.BufferGeometry().setFromPoints(pts.map(function(q){return new T.Vector3(q[0],q.length>2?q[2]:y,q[1]);}));var l=new T.Line(g,m);l.renderOrder=999;l.frustumCulled=false;D.add(l);return l;}
    function cap(x1,z1,x2,z2,r){var dx=x2-x1,dz=z2-z1,a=Math.atan2(dz,dx),pts=[];for(var i=0;i<=12;i++){var t=a+Math.PI/2+i/12*Math.PI;pts.push([x1+Math.cos(t)*r,z1+Math.sin(t)*r]);}for(var j=0;j<=12;j++){var t2=a-Math.PI/2+j/12*Math.PI;pts.push([x2+Math.cos(t2)*r,z2+Math.sin(t2)*r]);}pts.push(pts[0]);return pts;}
    function circ(x,z,r){var pts=[];for(var i=0;i<=32;i++){var t=i/32*Math.PI*2;pts.push([x+Math.cos(t)*r,z+Math.sin(t)*r]);}return pts;}
    function rect(r,m){L([[r.x0,r.z0],[r.x1,r.z0],[r.x1,r.z1],[r.x0,r.z1],[r.x0,r.z0]],m);}
    P.segs.forEach(function(sg){L(cap(sg.x1,sg.z1,sg.x2,sg.z2,Math.max(sg.th,0.004)),DBGM.c);});P.circ.forEach(function(c){L(circ(c.x,c.z,c.r),DBGM.c);});
    P.sand.forEach(function(r){rect(r,DBGM.s);});P.water.forEach(function(r){rect(r,DBGM.w);});
    P.ramps.forEach(function(o){var a=gWorld(o,0,-o.w/2),b2=gWorld(o,0,o.w/2),c=gWorld(o,o.len,o.w/2),d=gWorld(o,o.len,-o.w/2);L([a,b2,c,d,a],DBGM.r);});
    P.loops.forEach(function(o){L([gWorld(o,0,-0.32),gWorld(o,0,0.32)],DBGM.y);});L(circ(P.cup.x,P.cup.z,G_CUP),DBGM.y);
    var dyn=[];P.mills.forEach(function(o){for(var k=0;k<4;k++){var l=L([[0,0],[0,0],[0,0],[0,0],[0,0]],DBGM.c);dyn.push({m:o,k:k,l:l});}});
    P.gates.forEach(function(o){var l=L(cap(0,0,1,0,0.05),DBGM.c);dyn.push({g:o,l:l});});D.userData.dyn=dyn;M.dbg=D;G.add(D);golfDbgSync(golf.t||0);}
  function golfDbgSync(t){var D=golfMov&&golfMov.dbg;if(!D)return;D.userData.dyn.forEach(function(d){var pos=d.l.geometry.attributes.position,i;
    if(d.m){var o=d.m,a=golfMillAngle(o,t)+d.k*Math.PI/2,Ax=Math.sin(a),Ay=-Math.cos(a),Bx=Math.cos(a),By=Math.sin(a),C=[[G_BL_R0,0],[G_BL_R1,0],[G_BL_R1,G_BL_W],[G_BL_R0,G_BL_W],[G_BL_R0,0]];
      for(i=0;i<5;i++){var sv=C[i][0]*Ax+C[i][1]*Bx,yv=G_HUB_Y+C[i][0]*Ay+C[i][1]*By,w=gWorld(o,G_BL_U,sv);pos.setXYZ(i,w[0],yv,w[1]);}}
    else{var g=d.g,c=golfGateOff(g,t),e1=gWorld(g,0,c-g.w/2),e2=gWorld(g,0,c+g.w/2),dx=e2[0]-e1[0],dz=e2[1]-e1[1],an=Math.atan2(dz,dx),k=0;
      for(i=0;i<=12;i++){var t1=an+Math.PI/2+i/12*Math.PI;pos.setXYZ(k++,e1[0]+Math.cos(t1)*0.05,BALL_R,e1[1]+Math.sin(t1)*0.05);}for(i=0;i<=12;i++){var t2=an-Math.PI/2+i/12*Math.PI;pos.setXYZ(k++,e2[0]+Math.cos(t2)*0.05,BALL_R,e2[1]+Math.sin(t2)*0.05);}pos.setXYZ(k,e1[0]+Math.cos(an+Math.PI/2)*0.05,BALL_R,e1[1]+Math.sin(an+Math.PI/2)*0.05);}
    pos.needsUpdate=true;});}
  // v20 test hooks: put the moving parts where the physics has them at time t, and list every solid (ball-blocking) mesh
  function golfSync(t){var M=golfMov;if(!M)return;M.mills.forEach(function(m){m.bl.rotation.z=golfMillAngle(m.o,t);});M.gates.forEach(function(g){var c=golfGateOff(g.o,t),p=gWorld(g.o,0,c);g.m.position.set(p[0],0.09,p[1]);});golfSync21(M,t);golfDbgSync(t);golfGroup.updateMatrixWorld(true);}
  function golfSolids(){var out=[];if(!golfGroup)return out;golfGroup.updateMatrixWorld(true);golfGroup.traverse(function(c){if(!c.isMesh)return;var k=null,q=c;while(q&&q!==golfGroup){if(q.userData.solid){k=q.userData.solid;break;}q=q.parent;}out.push({kind:k,mesh:c});});return out;}
  var gMark=null;function golfMarkSync(b,G){if(G.np!==2){if(gMark)gMark.visible=false;return;}if(!gMark||gMark.parent!==golfGroup){gMark=new T.Mesh(new T.RingGeometry(0.135,0.19,40),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.9,depthWrite:false,toneMapped:false}));gMark.rotation.x=-Math.PI/2;golfGroup.add(gMark);}
    gMark.visible=!b.gone&&!b.sink;gMark.material.color.setHex(G.pl===1?0x3a9cff:0xff4fa8);gMark.position.set(b.x,Math.max(0.012,b.y-BALL_R+0.012),b.z);}
  function golfFrame(fdt,b,G){if(!golfGroup)return;var M=golfMov;golfMarkSync(b,G);if(lanes[1].visible||lanes[2].visible||(decorObj&&decorObj.visible)||wideLane.visible||back.visible)golfHide(true);
    for(var k in themeObjs)if(themeObjs[k]&&themeObjs[k].visible)themeObjs[k].visible=false;
    M.mills.forEach(function(m){m.bl.rotation.z=golfMillAngle(m.o,G.t);});g22Anim(M,G);
    M.gates.forEach(function(g){var c=golfGateOff(g.o,G.t),p=gWorld(g.o,0,c);g.m.position.set(p[0],0.09,p[1]);});golfFrame21(M,G.t,fdt);if(M.dbg)golfDbgSync(G.t);
    if(M.flag)M.flag.rotation.y=Math.sin(G.t*2.2)*0.25;
    var P=M.parts;if(P){var t=G.t,a=P.p,bx=P.box;for(var i=0;i<P.s.length;i++){var s=P.s[i],o=i*3;
        if(P.kind==='bubble'){a[o+1]+=0.006;a[o]+=Math.sin(t*1.3+s)*0.002;if(a[o+1]>3)a[o+1]=0;}
        else if(P.kind==='snow'){a[o+1]-=0.004;a[o]+=Math.sin(t+s)*0.002;if(a[o+1]<0)a[o+1]=2.6;}
        else if(P.kind==='ember'){a[o+1]+=0.005;if(a[o+1]>2.6)a[o+1]=0;}
        else if(P.kind==='star'){}
        else{a[o]+=Math.sin(t*0.7+s)*0.003;a[o+1]+=Math.cos(t*0.9+s*1.3)*0.002;a[o+2]+=Math.cos(t*0.6+s)*0.003;}}P.g.attributes.position.needsUpdate=true;}
    M.jelly.forEach(function(j){j.position.y=j.userData.y+Math.sin(G.t*0.8+j.userData.ph)*0.15;j.children[0].scale.y=1+Math.sin(G.t*2+j.userData.ph)*0.12;});
    M.shoot.forEach(function(s){s.t+=fdt;var T2=s.t%7;var m=s.m;if(T2<0.9){var u=T2/0.9;m.material.opacity=Math.sin(u*Math.PI);var h=M.hero;m.position.set(cam.position.x-4+u*6,4.5-u*1.2,cam.position.z-9);m.rotation.set(0,0,-0.2);m.lookAt(cam.position);}else m.material.opacity=0;});}
  // v24 camera views (camera only): normal = v23 numbers exactly; wide = pulled back + up to see past obstacles; close = tight behind the ball
  var GVIEW={n:[1.95,1.1,1.9,0.1],w:[3.7,3.5,2.7,0],c:[0.95,0.5,1.7,0.08]};
  var gCam={x:0,z:0,yaw:null,v:GVIEW.n.slice()};
  function gWrap(a){return Math.atan2(Math.sin(a),Math.cos(a));}
  function golfCam(fdt,b){var G=golf,P=G.P;if(!P)return;var kk=1-Math.pow(1-0.08,fdt*60);
    if(state==='aim'){var ty=golfAimYaw(P,b.x,b.z);if(gCam.yaw===null||G.snapCam){G.yaw=ty;G.snapCam=false;gCam.x=b.x;gCam.z=b.z;}else G.yaw+=gWrap(ty-G.yaw)*kk;}
    gCam.yaw=G.yaw;var k2=1-Math.pow(1-0.15,fdt*60);gCam.x+=(b.x-gCam.x)*k2;gCam.z+=(b.z-gCam.z)*k2;var d=gDir(G.yaw);
    var VT=GVIEW[golf.view]||GVIEW.n,cv=gCam.v,kv=1-Math.pow(1-0.12,fdt*60);for(var vi=0;vi<4;vi++)cv[vi]+=(VT[vi]-cv[vi])*kv;
      cam.position.set(gCam.x-d[0]*cv[0],cv[1],gCam.z-d[1]*cv[0]);cam.lookAt(gCam.x+d[0]*cv[2],cv[3],gCam.z+d[1]*cv[2]);}
  // v24: the dotted aim line runs from the ball to the target marker (no target = no line, the tap hint shows instead)
  var gpA=null,gpB=null,gMk=null;
  function golfPick(cx,cy){var r=renderer.domElement.getBoundingClientRect();if(!r.width)return null;var nx=(cx-r.left)/r.width*2-1,ny=1-(cy-r.top)/r.height*2;if(!gpA){gpA=new T.Vector3();gpB=new T.Vector3();}
    cam.updateMatrixWorld();gpA.set(nx,ny,-1).unproject(cam);gpB.set(nx,ny,1).unproject(cam);var dy=gpB.y-gpA.y;if(Math.abs(dy)<1e-9)return null;var t=-gpA.y/dy;if(t<0||t>1)return null;
    return {x:gpA.x+(gpB.x-gpA.x)*t,z:gpA.z+(gpB.z-gpA.z)*t};}
  function golfScr(x,z){var q=gfaScr(x,0.01,z);return q.z<1?[q.x,q.y]:null;}
  function golfMarker(tg){if(!gMk)gMk=document.getElementById('gtgt');if(!gMk)return;if(!tg){if(gMk.style.display!=='none')gMk.style.display='none';return;}
    var q=gfaScr(tg.x,0.01,tg.z);if(!(q.z<1)){gMk.style.display='none';return;}var d=gDir(golf.yaw),qa=gfaScr(tg.x+d[1]*0.2,0.01,tg.z-d[0]*0.2),qb=gfaScr(tg.x+d[0]*0.2,0.01,tg.z+d[1]*0.2),
      rx=Math.max(9,Math.min(80,Math.hypot(qa.x-q.x,qa.y-q.y))),ry=Math.max(5,Math.min(rx,Math.hypot(qb.x-q.x,qb.y-q.y)));
    gMk.style.display='block';gMk.style.transform='translate('+(q.x-rx).toFixed(1)+'px,'+(q.y-ry).toFixed(1)+'px)';gMk.style.width=(2*rx).toFixed(1)+'px';gMk.style.height=(2*ry).toFixed(1)+'px';}
  function golfGuide(b){if(state!=='aim'){setGuide([],false);golfMarker(null);document.body.classList.remove('gneedtgt');return;}
    var tg=golfTarget();document.body.classList.toggle('gneedtgt',!tg&&!TV.on);golfMarker(tg);if(!tg){setGuide([],false);return;}
    var dx=tg.x-b.x,dz=tg.z-b.z,n=24,pts=[];for(var i=1;i<=n;i++){var t=i/n;pts.push({x:b.x+dx*t,z:b.z+dz*t});}setGuide(pts,false);}

function pinFit(edge){edge=edge||HW100;var out=[],bb=new T.Box3(),tb=new T.Box3(),mm=new T.Matrix4();placeP100();
  for(var k=0;k<100;k++){var parts=DOLLS?p100Parts[k%10]:null,slot=(k/10)|0;bb.makeEmpty();
    if(parts){parts.forEach(function(pt){pt.im.getMatrixAt(slot,mm);if(!pt.im.geometry.boundingBox)pt.im.geometry.computeBoundingBox();tb.copy(pt.im.geometry.boundingBox).applyMatrix4(mm);bb.union(tb);});}
    else{regIM.getMatrixAt(k,mm);if(!regIM.geometry.boundingBox)regIM.geometry.computeBoundingBox();bb.copy(regIM.geometry.boundingBox).applyMatrix4(mm);}
    out.push({k:k,minX:+bb.min.x.toFixed(4),maxX:+bb.max.x.toFixed(4),margin:+(edge-Math.max(-bb.min.x,bb.max.x)).toFixed(4)});}
  return out;}
function viewCheck(){var v=new T.Vector3(),n=0,tot=0;cam.updateMatrixWorld();for(var k=0;k<pins.length;k++){var p=pins[k];if(!p||p.removed||p.gone)continue;[[0,0],[0,PIN_H*PIN_S]].forEach(function(o){[-1,1].forEach(function(sx){tot++;v.set(p.x+sx*0.06,o[1],p.z).project(cam);if(Math.abs(v.x)<=1&&Math.abs(v.y)<=1&&v.z<1)n++;});});}return {inView:n,points:tot};}
function sync(t){wideSync();var GV=MODE==='golf'&&golfGroup;if(GV)golfFrame(0,ball,golf);var hv=state==='aim'?'visible':'hidden';if(hv!==hintVis){hintVis=hv;hintEl.style.visibility=hv;}
    if(MODE==='p100'){for(var i0=0;i0<10;i0++){pinMeshes[i0].visible=pinMirrors[i0].visible=false;}if(state==='roll'||state==='wait'||p100Seen!==pins||p100Dirty||p100St!==state){p100Seen=pins;p100St=state;p100Dirty=false;placeP100();}}
    else for(var i=0;i<10;i++){var p=pins[i],m=pinMeshes[i],mm=pinMirrors[i];var vis=!!p&&!p.removed&&p.y>-0.5;m.visible=mm.visible=vis;if(!vis)continue;
      ax.set(p.tdz,0,-p.tdx).normalize();q.setFromAxisAngle(ax,p.tilt);qy.setFromAxisAngle(Y,p.yaw);m.quaternion.copy(q).multiply(qy);
      m.position.set(p.x,p.y+Math.sin(p.tilt)*0.055,p.z);mm.position.copy(m.position);mm.quaternion.copy(m.quaternion);mm.visible=!p.gone;}fwSync();
    pinStyleSync();var now=t||performance.now(),fdt=Math.max(0,Math.min(0.05,(now-lastT)/1000));lastT=now;if(forcedDt){fdt=forcedDt;forcedDt=0;}
    var b=ball;if(b!==lastBall){lastBall=b;bq.identity();shown=[];}
    if(b.rolling){wv.set(b.vz,0,-b.vx).multiplyScalar(1/BALL_R);var w=wv.length();if(w>0){wq.setFromAxisAngle(wv.normalize(),w*fdt);bq.premultiply(wq);}
      if(b.hook&&!b.inGutter){wq.setFromAxisAngle(Y,b.hook*9*fdt);bq.premultiply(wq);}}
    if(GV)golfGuide(b);else if(state==='aim'){var sqG=(drag&&MODE==='orig'&&SPIN_ON&&!(typeof MP!=='undefined'&&MP.on)&&drag.pts.length>3)?spinPathB(drag.pts,b.x,b.z):null;if(sqG&&sqG!=='flat'){setGuide(spinGuide(sqG),false);}else{var sp=(drag&&swipeParams(drag.pts))||window.__previewSwipe;setGuide(sp?predictPath(b.x,sp.vx,sp.vz,sp.hook):predictPath(b.x,0,-8,0),false);}}
    else if(state==='roll'||state==='wait'){var tn=Math.max(0,trail.length-NG);trailView.length=0;for(var ti=tn;ti<trail.length;ti++)trailView.push(trail[ti]);setGuide(trailView,true);}else setGuide([],false);
    ballMesh.visible=ballMirror.visible=!b.gone;ballMesh.position.set(b.x,b.y,b.z);ballMesh.quaternion.copy(bq);ballMirror.position.copy(ballMesh.position);ballMirror.visible=false;
    var BIG=MODE==='p100',target=Math.max(BIG?HEADZ+P100_FRONT+7.4:HEADZ+8.5,Math.min(1.6,b.z+1.6));if(state==='aim')target=1.6;
    var cd=state==='roll'?0.18:0.12;camZ+=(target-camZ)*(IP_ON?1-Math.pow(1-cd,fdt*60):cd); // v16: same 60 Hz feel, frame-rate independent
    if(Math.abs(target-camZ)<0.002)camZ=target;
    // v17 100 Pins framing: a little higher and tighter while rolling so the big rack fills the view; aiming keeps the ball in view
    var rl=BIG&&state!=='aim',tY=BIG?(rl?1.55:1.0):0.84,tL=BIG?(rl?-0.3:-0.36):-0.42,tF=BIG?(rl?50:50):52,kk=1-Math.pow(1-0.12,fdt*60);
    if(camY===null||!BIG){camY=tY;camL=tL;camF=tF;}else{camY+=(tY-camY)*kk;camL+=(tL-camL)*kk;camF+=(tF-camF)*kk;}
    if(Math.abs(cam.fov-camF)>1e-4){cam.fov=camF;cam.updateProjectionMatrix();}var cx=b.x*0.25,cy=camY,ly=camL;cam.position.set(cx,cy,camZ);cam.lookAt(cx*0.5,ly,camZ-8);if(GV)golfCam(fdt,b);
    if(window.__cam){var cc=window.__cam;cam.position.set(cc[0],cc[1],cc[2]);cam.lookAt(cc[3],cc[4],cc[5]);}
    else if(introT>0&&state==='aim'&&!GV){introT-=fdt;var k=Math.max(0,Math.min(1,introT/1.9));k=k>0.55?1:k/0.55;k=k*k*(3-2*k); // hold on the pins, then glide back
      if(BIG){cam.position.set(0,1.0+(1.7-1.0)*k,1.6+(HEADZ+P100_FRONT+6.6-1.6)*k);cam.lookAt(0,-0.36+(0.36)*k,1.6-8+(HEADZ+0.2-(1.6-8))*k);}
      else{cam.position.set(0,0.84+(0.42-0.84)*k,1.6+(HEADZ+3.0-1.6)*k);cam.lookAt(0,-0.42+(0.5)*k,1.6-8+(HEADZ-0.2-(1.6-8))*k);}}
    var fz=Math.min(b.z,camZ-1.8);if(b.passed||b.z<HEADZ+3)fz=HEADZ-0.3;
    // v16: instead of jumping 3.3 m when the ball reaches HEADZ+3 (ball shadow vanished, pin shadows popped in), ramp the shadow frustum over
    // the last 3 m so the ball and the rack stay covered the whole way (the v15 jump is kept with ?nointerp for comparison)
    else if(IP_ON&&b.z<HEADZ+6){var u=(b.z-HEADZ-3)/3;fz=HEADZ-0.3+u*(fz-(HEADZ-0.3));}
    // v16: the shadow camera follows the ball; snap its centre to whole shadow-map texels so shadow edges don't crawl/shimmer as it slides
    shT.set(GV?b.x:0,0,GV?b.z-0.6:fz-0.3);var tu=(sc.right-sc.left)/sun.shadow.mapSize.x,tv=(sc.top-sc.bottom)/sun.shadow.mapSize.y,uu=shT.dot(shX),vv=shT.dot(shY);
    if(IP_ON)shT.addScaledVector(shX,Math.round(uu/tu)*tu-uu).addScaledVector(shY,Math.round(vv/tv)*tv-vv);
    sun.target.position.copy(shT);sun.position.copy(shT).add(shO);front.position.set(0,1.4,camZ-1.2);if(GV)front.position.set(b.x,1.4,b.z-0.8);modeFx(fdt);
    // v14: the shadow depth pass re-draws every caster; skip it while nothing moves (aiming with a still ball)
    if(state!==shState){shState=state;shN=6;}if(b.x!==shBx||b.z!==shBz){shBx=b.x;shBz=b.z;shN=Math.max(shN,2);}
    if(state!=='aim'||introT>0||drag||shN>0||window.__cam||GV){renderer.shadowMap.needsUpdate=true;if(shN>0)shN--;}}
  // v13: warm up every shader program up front. Without this, three.js compiled the pin-deck shadow (depth) program the first time
  // the shadow camera followed the ball to the pins, i.e. in the middle of the first roll, freezing a frame at the moment of impact.
  function warmUp(){var pv=p100Group.visible;p100Group.visible=true;var wpv=pinMeshes.map(function(m){return m.visible});pinMeshes.forEach(function(m){m.visible=true});regPins.forEach(function(r){r.visible=true});regPins[0].material=gemPinMat;regIM.visible=true;p100Parts.forEach(function(ps){ps.forEach(function(pt){pt.im.visible=true;});});gemFx.visible=true;obstGroups.forEach(function(g){g.visible=true});bumpGroup.visible=true;var sp=sun.position.clone(),tp=sun.target.position.clone(),cp=cam.position.clone(),cq=cam.quaternion.clone();
    try{renderer.compile(scene,cam);[1.6,HEADZ+3.0].forEach(function(z){var fz=z<HEADZ+3.5?HEADZ-0.3:Math.min(0,z-1.8);
        sun.position.set(0.8,3.2,fz+2.4);sun.target.position.set(0,0,fz-0.3);sun.target.updateMatrixWorld();cam.position.set(0,0.84,z);cam.lookAt(0,-0.42,z-8);renderer.shadowMap.needsUpdate=true;renderer.render(scene,cam);});}catch(e){}renderer.shadowMap.needsUpdate=true;shN=6;
    sun.position.copy(sp);sun.target.position.copy(tp);sun.target.updateMatrixWorld();cam.position.copy(cp);cam.quaternion.copy(cq);p100Group.visible=pv;pinMeshes.forEach(function(m,i){m.visible=wpv[i]});regPins.forEach(function(r){r.visible=false;r.material=pinMat;});setPinStyle(DOLLS);gemFx.visible=false;obstGroups.forEach(function(g){g.visible=false});bumpGroup.visible=MODE==='obst';}
  // v15 adaptive quality: steps down one tier at a time (1.5x -> 1.25x -> 1.0x + 512 shadow map). Starts watching after 2 s, judges every
  // 40 frames on the rAF timestamps (average > 22 ms, i.e. under ~45 fps, twice in a row), and only switches between rolls, never mid-roll.
  var fA=0,fN=0,fLast=0,fStart=performance.now(),slowRuns=0;
  function setTier(n){TIER=n;LOWQ=n===2;try{localStorage.setItem('strikeZoneGfxTier',String(n))}catch(e){}renderer.setPixelRatio(dpr());renderer.setSize(innerWidth,innerHeight,false);
    if(LOWQ){sun.shadow.mapSize.set(512,512);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}}renderer.shadowMap.needsUpdate=true;shN=6;window.__gfxTier=n;}
  function adapt(t){var now=t||performance.now(),d=now-fLast;fLast=now;if(!ADAPT||TIER>=2||d>250||d<=0||now-fStart<2000)return;fA+=d;fN++;if(fN<(LARGE?30:40))return;var avg=fA/fN;fA=0;fN=0;
    slowRuns=avg>(LARGE?20:22)?slowRuns+1:0;if(slowRuns>=(LARGE?1:2)&&state!=='roll'){slowRuns=0;setTier(TIER+1);}}   // v27: large screens react to one slow window
  // ---- v17 Gem Hunt gem + Obstacles meshes (built once; shaders pre-warmed in warmUp) ----
  function glowTex(){var c=document.createElement('canvas');c.width=c.height=128;var g=c.getContext('2d'),gr=g.createRadialGradient(64,64,0,64,64,64);
    gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(0.18,'rgba(190,250,255,.9)');gr.addColorStop(0.5,'rgba(90,210,255,.35)');gr.addColorStop(1,'rgba(60,180,255,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);
    g.strokeStyle='rgba(255,255,255,.95)';g.lineWidth=3;g.beginPath();g.moveTo(64,6);g.lineTo(64,122);g.moveTo(6,64);g.lineTo(122,64);g.stroke();g.lineWidth=2;g.beginPath();g.moveTo(26,26);g.lineTo(102,102);g.moveTo(102,26);g.lineTo(26,102);g.stroke();
    var t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;}
  var gemFx=new T.Group();gemFx.visible=false;scene.add(gemFx);var GT=glowTex();
  var gemMat=new T.MeshPhysicalMaterial({color:0xa8f6ff,emissive:0x35c8ff,emissiveIntensity:1.1,roughness:0.05,metalness:0.1,clearcoat:1,envMapIntensity:1.5,flatShading:true});
  var gemStone=new T.Mesh(new T.OctahedronGeometry(0.05,0),gemMat);gemStone.scale.y=1.4;gemFx.add(gemStone);
  var gemGlow=new T.Sprite(new T.SpriteMaterial({map:GT,color:0x9ff4ff,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false}));gemGlow.scale.set(0.42,0.42,1);gemFx.add(gemGlow);
  var gemAura=new T.Sprite(new T.SpriteMaterial({map:GT,color:0x5fd8ff,transparent:true,opacity:0.55,blending:T.AdditiveBlending,depthWrite:false,fog:false}));gemAura.scale.set(0.55,0.75,1);gemFx.add(gemAura);
  var gemRing=new T.Mesh(new T.RingGeometry(0.075,0.105,28),new T.MeshBasicMaterial({color:0x7ff0ff,transparent:true,opacity:0.85,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));
  gemRing.rotation.x=-Math.PI/2;gemFx.add(gemRing);var gemT=0;
  // obstacles: ice-crystal blocks, snowman bumpers (with a little tiara), a sliding lilac ice block
  var iceMat=new T.MeshPhysicalMaterial({color:0x8fe2ff,emissive:0x2a9be8,emissiveIntensity:0.55,roughness:0.06,clearcoat:1,clearcoatRoughness:0.05,transparent:true,opacity:0.9,envMapIntensity:1.5});
  var moveMat=new T.MeshPhysicalMaterial({color:0xd9c6ff,emissive:0x6a3fd0,emissiveIntensity:0.35,roughness:0.06,clearcoat:1,transparent:true,opacity:0.85,envMapIntensity:1.4});
  var edgeMat=new T.LineBasicMaterial({color:0xf2fdff,transparent:true,opacity:0.9});
  var snowMat=new T.MeshStandardMaterial({color:0xfafdff,roughness:0.55,emissive:0x9fc8e8,emissiveIntensity:0.12});
  var coalMat=new T.MeshStandardMaterial({color:0x1a1a22,roughness:0.5}),carrotMat=new T.MeshStandardMaterial({color:0xff8a1f,roughness:0.5}),
      scarfMat=new T.MeshStandardMaterial({color:0x3fb6ff,roughness:0.6}),goldMat=new T.MeshStandardMaterial({color:0xffd34a,metalness:0.8,roughness:0.25,emissive:0x553300,emissiveIntensity:0.3});
  var SPH16=new T.SphereGeometry(1,16,12),SPH6=new T.SphereGeometry(1,6,4);
  function iceBlock(o,mat){var g=new T.Group(),h=0.2,bx=new T.Mesh(new T.BoxGeometry(o.hw*2,h,o.hd*2),mat);bx.position.y=h/2;bx.castShadow=true;g.add(bx);
    var ed=new T.LineSegments(new T.EdgesGeometry(bx.geometry),edgeMat);ed.position.y=h/2;g.add(ed);
    [[-0.5,0.2,0.07],[0.3,-0.3,0.1],[0.1,0.4,0.06]].forEach(function(c){var cr=new T.Mesh(new T.ConeGeometry(0.022,c[2],5),mat);cr.position.set(c[0]*o.hw,h+c[2]/2,c[1]*o.hd);cr.castShadow=true;g.add(cr);});return g;}
  function snowman(o){var g=new T.Group(),r=o.r,body=new T.Group();g.add(body);g.userData.body=body;
    function sb(rad,y){var m=new T.Mesh(SPH16,snowMat);m.scale.setScalar(rad);m.position.y=y;m.castShadow=true;body.add(m);return m;}
    sb(r,r*0.95);sb(r*0.72,r*2.25);sb(r*0.52,r*3.25);
    var sc=new T.Mesh(new T.TorusGeometry(r*0.6,r*0.12,6,16),scarfMat);sc.rotation.x=Math.PI/2;sc.position.y=r*2.8;body.add(sc);
    var nose=new T.Mesh(new T.ConeGeometry(r*0.1,r*0.45,8),carrotMat);nose.rotation.x=Math.PI/2;nose.position.set(0,r*3.25,r*0.6);body.add(nose);
    [-1,1].forEach(function(sd){var e=new T.Mesh(SPH6,coalMat);e.scale.setScalar(r*0.07);e.position.set(sd*r*0.2,r*3.42,r*0.45);body.add(e);
      var bt=new T.Mesh(SPH6,coalMat);bt.scale.setScalar(r*0.07);bt.position.set(0,r*(sd<0?2.1:2.45),r*0.7);body.add(bt);});
    var tiara=new T.Mesh(new T.CylinderGeometry(r*0.3,r*0.36,r*0.16,10,1,true),goldMat);tiara.position.y=r*3.72;body.add(tiara);
    var jewel=new T.Mesh(new T.OctahedronGeometry(r*0.1,0),gemMat);jewel.position.set(0,r*3.85,r*0.3);body.add(jewel);return g;}
  var bumpMat=new T.MeshStandardMaterial({color:0x7fd8ff,roughness:0.35,metalness:0.1,emissive:0x000000}),bumpTrim=new T.MeshStandardMaterial({color:0xffffff,roughness:0.3,emissive:0x222222});
  var bumpGroup=new T.Group();bumpGroup.visible=false;scene.add(bumpGroup);(function(){var z0=0.3,z1=HEADZ+0.25,len=z0-z1,rr=0.035,cx=LANE_HW+0.035+rr;
    [-1,1].forEach(function(sd){var r=new T.Mesh(new T.CylinderGeometry(rr,rr,len,12),bumpMat);r.rotation.x=Math.PI/2;r.position.set(sd*cx,rr+0.02,(z0+z1)/2);bumpGroup.add(r);
      var t=new T.Mesh(new T.BoxGeometry(0.012,0.012,len),bumpTrim);t.position.set(sd*cx,2*rr+0.024,(z0+z1)/2);bumpGroup.add(t);
      for(var z=z0-0.4;z>z1;z-=1.6){var po=new T.Mesh(new T.BoxGeometry(0.03,0.03,0.05),bumpTrim);po.position.set(sd*(cx+0.01),0.012,z);bumpGroup.add(po);}});
    mergeStatic(bumpGroup,[bumpTrim]);})();

  // v22 (user exception to the Icy lock): on a Icy STRIKE the doll pins shoot up like fireworks and burst into icy blue / pink /
  // white sparks. Purely visual: starts after the strike is scored, only moves the pin MESHES (the physics pins[] are never read-modified),
  // uses its own random generator (never Math.random), and all objects are made once here. Capped at 10 trails x 14 + 10 bursts x 36 sparks.
  var FW={on:false,t0:0,p:[]},fwSeed=0x9e3779b9;function fwR(){fwSeed^=fwSeed<<13;fwSeed>>>=0;fwSeed^=fwSeed>>>17;fwSeed^=fwSeed<<5;fwSeed>>>=0;return fwSeed/4294967296;}
  var FW_N=10*14+10*36,fwPos=new Float32Array(FW_N*3),fwCol=new Float32Array(FW_N*3),fwV=new Float32Array(FW_N*3),fwLife=new Float32Array(FW_N),fwMax=new Float32Array(FW_N);
  // v22: the fireworks objects get their three.js UUIDs from a private RNG, so Math.random's sequence (pin knock jitter) stays exactly as in v21
  var v22MR=Math.random,v22IS=0x2545F491;Math.random=function(){v22IS^=v22IS<<13;v22IS>>>=0;v22IS^=v22IS>>>17;v22IS^=v22IS<<5;v22IS>>>=0;return v22IS/4294967296;};
  try{
  var fwGeo=new T.BufferGeometry();fwGeo.setAttribute('position',new T.BufferAttribute(fwPos,3));fwGeo.setAttribute('color',new T.BufferAttribute(fwCol,3));
  var fwTex=(function(){var c=document.createElement('canvas');c.width=c.height=64;var g=c.getContext('2d'),gr=g.createRadialGradient(32,32,0,32,32,32);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(0.25,'rgba(255,255,255,.85)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);var tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;return tx;})();
  var fwPts=new T.Points(fwGeo,new T.PointsMaterial({size:0.22,toneMapped:false,map:fwTex,vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,sizeAttenuation:true}));fwPts.frustumCulled=false;fwPts.visible=false;fwPts.renderOrder=20;scene.add(fwPts);
  }finally{Math.random=v22MR;}
  var FW_COLS=[[0.25,0.65,1],[1,0.3,0.72],[0.85,0.9,1],[0.35,0.85,1],[1,0.5,0.85]],fwNext=0;
  function fwSpark(x,y,z,vx,vy,vz,life,ci,dim){var i=fwNext;fwNext=(fwNext+1)%FW_N;fwPos[i*3]=x;fwPos[i*3+1]=y;fwPos[i*3+2]=z;fwV[i*3]=vx;fwV[i*3+1]=vy;fwV[i*3+2]=vz;fwLife[i]=life;fwMax[i]=life;
    var c=FW_COLS[ci%FW_COLS.length];dim*=0.7;fwCol[i*3]=c[0]*dim;fwCol[i*3+1]=c[1]*dim;fwCol[i*3+2]=c[2]*dim;}
  function pinFireworks(){FW.on=true;FW.t=0;FW.last=performance.now();FW.p=[];for(var i=0;i<FW_N;i++){fwLife[i]=0;fwPos[i*3+1]=-50;}
    for(var k=0;k<10;k++){var m=pinMeshes[k],sp=SPOTS[k%SPOTS.length],vis=m.visible;FW.p.push({x:vis?m.position.x:sp.x,z:vis?m.position.z:sp.z,y0:vis?Math.max(0,m.position.y-0.03):0,
      d:k*0.035+fwR()*0.05,h:1.35+fwR()*0.55,dx:(fwR()-0.5)*0.9,spin:(fwR()-0.5)*14,c:k,burst:false,q:m.quaternion.clone()});}fwPts.visible=true;}
  function fwSync(){if(!FW.on)return;var now=performance.now(),dt=Math.min(0.05,Math.max(0,(now-FW.last)/1000));FW.last=now;FW.t+=dt;var t=FW.t;
    var live=state!=='aim'&&MODE!=='golf'&&MODE!=='p100'&&t<1.6;
    for(var k=0;k<FW.p.length&&live;k++){var P=FW.p[k],m=pinMeshes[k],mm=pinMirrors[k],u=(t-P.d)/0.72;if(u<0)continue;
      if(u<1){var e=1-Math.pow(1-u,2.2),x=P.x+P.dx*e,y=P.y0+P.h*e,z=P.z-0.4*e;m.visible=true;mm.visible=false;m.position.set(x,y,z);m.quaternion.copy(P.q);m.rotateY(P.spin*u);
        if(fwR()<0.8)fwSpark(x+(fwR()-0.5)*0.06,y-0.05,z,(fwR()-0.5)*0.3,-0.4-fwR()*0.4,(fwR()-0.5)*0.3,0.35+fwR()*0.2,P.c+((fwR()*3)|0),0.8);}
      else{m.visible=mm.visible=false;if(!P.burst){P.burst=true;var bx=P.x+P.dx,by=P.y0+P.h,bz=P.z-0.4;
        for(var j=0;j<36;j++){var th=fwR()*Math.PI*2,ph=Math.acos(2*fwR()-1),sp2=1.0+fwR()*0.8;fwSpark(bx,by,bz,Math.sin(ph)*Math.cos(th)*sp2,Math.cos(ph)*sp2,Math.sin(ph)*Math.sin(th)*sp2,0.7+fwR()*0.5,(P.c+j)%5,1);}}}}
    var any=false;for(var i=0;i<FW_N;i++){if(fwLife[i]<=0)continue;fwLife[i]-=dt;if(fwLife[i]<=0){fwPos[i*3+1]=-50;continue;}any=true;
      fwV[i*3+1]-=2.2*dt;fwV[i*3]*=0.985;fwV[i*3+2]*=0.985;fwPos[i*3]+=fwV[i*3]*dt;fwPos[i*3+1]+=fwV[i*3+1]*dt;fwPos[i*3+2]+=fwV[i*3+2]*dt;
      var f=fwLife[i]/fwMax[i],fd=f<0.5?f*2:1;fwCol[i*3]*=(0.97+0.03*fd);fwCol[i*3+1]*=(0.97+0.03*fd);fwCol[i*3+2]*=(0.97+0.03*fd);}
    fwGeo.attributes.position.needsUpdate=true;fwGeo.attributes.color.needsUpdate=true;
    if(!live&&!any){FW.on=false;fwPts.visible=false;}}
  // v22: the easier Obstacles layouts build a different number of three.js objects than v21. Build them with a private RNG for their UUIDs and
  // then advance Math.random by exactly what v21's layouts drew (912), so every later random draw (Original pin knock jitter) matches v21.
  var v22MR2=Math.random,v22IS2=0x68E31DA4;Math.random=function(){v22IS2^=v22IS2<<13;v22IS2>>>=0;v22IS2^=v22IS2>>>17;v22IS2^=v22IS2<<5;v22IS2>>>=0;return v22IS2/4294967296;};
  try{
  var obstGroups=OBST_LAYOUTS.map(function(L){var lg=new T.Group();lg.visible=false;scene.add(lg);lg.userData.items=L.map(function(o){
      var m=o.t==='bumper'?snowman(o):iceBlock(o,o.t==='mover'?moveMat:iceMat);m.position.set(o.x,0,o.z);lg.add(m);return {o:o,m:m};});return lg;});
  }finally{Math.random=v22MR2;}for(var v21d=0;v21d<912;v21d++)Math.random();

  function modeFx(fdt){gemT+=fdt;var gp=MODE==='gem'&&gemIdx>=0&&pins[gemIdx]&&!pins[gemIdx].hit&&!pins[gemIdx].removed&&(state==='aim'||state==='roll');gemFx.visible=!!gp;for(var gi=0;gi<10;gi++)regPins[gi].material=(gp&&gi===gemIdx)?gemPinMat:pinMat;
    if(gp){var pm=pinMeshes[gemIdx];gemFx.position.set(pm.position.x,0,pm.position.z);gemStone.position.y=0.5+Math.sin(gemT*2.4)*0.02;gemStone.rotation.y=gemT*1.8;
      gemGlow.position.y=gemStone.position.y;var pu=1+Math.sin(gemT*5)*0.12;gemGlow.scale.set(0.42*pu,0.42*pu,1);gemAura.position.y=0.22;gemAura.material.opacity=0.45+Math.sin(gemT*3)*0.12;gemRing.position.y=0.004;
      var rs=1+((gemT*0.8)%1)*0.5;gemRing.scale.set(rs,rs,rs);gemRing.material.opacity=0.85*(1.5-rs)*2;}
    bumpGroup.visible=MODE==='obst';for(var li=0;li<obstGroups.length;li++){var lg=obstGroups[li];lg.visible=MODE==='obst'&&li===obstLayout;if(!lg.visible)continue;var it=lg.userData.items;
      for(var k=0;k<it.length;k++){var o=it[k].o,m=it[k].m;if(o.t==='mover'){m.position.x=obstX(o);shN=Math.max(shN,1);}
        if(o.t==='bumper'){var a=o.hitT!=null?obT-o.hitT:9,sq=a<0.5?Math.sin(a*25)*Math.exp(-a*7)*0.18:0;m.userData.body.scale.set(1+sq,1-sq,1+sq);}}}}
  // v22 golf touch aim (bowling-style swipe): the swipe's on-screen direction (real pixels, no width/height stretch, no gain) is turned
  // into the course direction whose on-screen line from the ball has that same angle, so the ball rolls along the line you swiped,
  // whatever the camera angle. Within +-2.5 deg of straight up = dead straight (no blend outside it).
  var G_FSNAP=2.5*Math.PI/180;
  var gfaV=new T.Vector3();function gfaScr(x,y,z){gfaV.set(x,y,z).project(cam);var r=renderer.domElement.getBoundingClientRect();return {x:r.left+(gfaV.x*0.5+0.5)*r.width,y:r.top+(0.5-gfaV.y*0.5)*r.height,z:gfaV.z,nx:gfaV.x,ny:gfaV.y};}
  function golfScreenAim(th){var G=golf;if(!G.P||!isFinite(th))return null;var bx=ballMesh.position.x,by=ballMesh.position.y,bz=ballMesh.position.z,q=gfaScr(bx,by,bz),off,
      onS=q.z<1&&Math.abs(q.nx)<=1.2&&Math.abs(q.ny)<=1.2;
    if(Math.abs(th)<=G_FSNAP)off=0;
    else if(!onS)off=Math.max(-1.4,Math.min(1.4,th));
    else{var sa=function(a){var d=gDir(a),p=gfaScr(bx+d[0]*0.35,by,bz+d[1]*0.35);return Math.atan2(p.x-q.x,q.y-p.y);};
      var lo=G.yaw-1.4,hi=G.yaw+1.4,a;if(th<=sa(lo))a=lo;else if(th>=sa(hi))a=hi;else{for(var i=0;i<30;i++){var m=(lo+hi)/2;if(sa(m)<th)lo=m;else hi=m;}a=(lo+hi)/2;}off=gWrap(a-G.yaw);}
    return {a:G.yaw+off,th:th,off:off};}
  function golfBallScr(){var q=gfaScr(ballMesh.position.x,ballMesh.position.y,ballMesh.position.z);return [q.x,q.y];}
  // ---- v24 Pin Dodge 3D scene (own scene + camera, same renderer / tone mapping / env map; same pin + ball meshes & materials; built on first use)
  var PDS=null;
  function pdBuild(){if(PDS)return PDS;var lo=TIER===2,s=new T.Scene(),c=new T.PerspectiveCamera(42,innerWidth/innerHeight,0.05,70);
    s.background=new T.Color(0x020806);s.fog=new T.Fog(0x020806,12,34);s.environment=envTex;
    s.add(new T.HemisphereLight(0xbfffd0,0x08140c,0.75));var dl=new T.DirectionalLight(0xffffff,1.7);dl.position.set(-2.5,6,7);s.add(dl);
    var bl=new T.PointLight(0x66ff44,2.4,6,1.7);s.add(bl);var rim=new T.DirectionalLight(0x7dff9a,0.8);rim.position.set(3,1,-4);s.add(rim);
    var neon=function(col,op){return new T.MeshBasicMaterial({color:col,transparent:op!=null,opacity:op==null?1:op,toneMapped:false,fog:true});};
    var G=new T.Group();s.add(G);var H=2.6,P0={};
    // floor = dark glossy alley, lane lines glowing green running along the flight; ceiling slab with a neon strip
    var floor=new T.Mesh(new T.PlaneGeometry(120,40),new T.MeshStandardMaterial({color:0x0b100d,roughness:0.9,metalness:0,envMapIntensity:0.08}));floor.rotation.x=-Math.PI/2;floor.position.set(0,0,-18);G.add(floor);
    var laneLine=new T.BoxGeometry(120,0.006,0.035),lnM=neon(0x3dff5a),lnM2=neon(0x1f9a3a);
    for(var li=0;li<9;li++){var lz=0.55-li*1.45;var ln=new T.Mesh(laneLine,li%2?lnM2:lnM);ln.position.set(0,0.004,lz);G.add(ln);}
    var ceil=P0.ceil=new T.Mesh(new T.BoxGeometry(120,4,40),new T.MeshStandardMaterial({color:0x050806,roughness:0.6}));ceil.position.set(0,H+2,-18);G.add(ceil);
    var cs=P0.cs=new T.Mesh(new T.BoxGeometry(120,0.03,0.03),neon(0x5cff3a));cs.position.set(0,H-0.01,-0.3);G.add(cs);var cs2=cs.clone();cs2.position.set(0,0.012,0.35);G.add(cs2);
    var wall=new T.Mesh(new T.PlaneGeometry(140,12),new T.MeshStandardMaterial({color:0x07100a,roughness:0.8}));wall.position.set(0,4,-13);G.add(wall);
    for(var wi=0;wi<3;wi++){var ws=new T.Mesh(new T.BoxGeometry(140,0.05,0.02),neon(wi===1?0x7dff4a:0x1e7a33));ws.position.set(0,0.6+wi*1.05,-12.95);G.add(ws);}
    // scrolling decor (each band wraps over its own span so far bands look slower = parallax)
    var bands=[];function band(mk,n,sp,z,y){var it=[];for(var k=0;k<n;k++){var o=mk(k);o.position.set(k*sp,y,z);G.add(o);it.push(o);}bands.push({it:it,span:n*sp});}
    var arrG=new T.ConeGeometry(0.07,0.18,3);arrG.rotateZ(-Math.PI/2);arrG.rotateX(Math.PI/2);var arrM=neon(0x48ff5c,0.85);
    for(var ai=0;ai<(lo?2:4);ai++)band(function(){var m=new T.Mesh(arrG,arrM);m.scale.y=0.05;return m;},lo?8:11,2.2,-0.2-ai*1.45,0.006);
    var colG=new T.BoxGeometry(0.35,9,0.35),colM=new T.MeshStandardMaterial({color:0x0c1410,roughness:0.5,metalness:0.3}),stG=new T.BoxGeometry(0.05,9,0.05),stM=neon(0x52ff3a);
    band(function(){var g=new T.Group();g.add(new T.Mesh(colG,colM));var a=new T.Mesh(stG,stM);a.position.z=0.18;g.add(a);return g;},10,4.2,-11.2,4.5);
    var ringG=new T.TorusGeometry(0.5,0.035,8,40),ringM=neon(0x63ff3f,0.9),ringM2=neon(0xc8ff7a,0.7);
    band(function(k){var g=new T.Group();var r=new T.Mesh(ringG,k%2?ringM2:ringM);g.add(r);var r2=new T.Mesh(ringG,ringM);r2.scale.setScalar(0.55);g.add(r2);return g;},7,6.3,-12.6,2.4);
    // far pin decks: little glowing racks at the end of lanes
    var deckG=pinGeoLo;   // far decks: low-poly pins (perf)
    band(function(){var g=new T.Group();for(var r=0;r<4;r++)for(var q=0;q<=r;q++){var p=new T.Mesh(deckG,pinMat);p.scale.setScalar(1.6);p.position.set((r)*0.3,0,(q-r/2)*0.32);g.add(p);}
      var gl=new T.Mesh(new T.PlaneGeometry(1.6,0.9),neon(0x3dff5a,0.18));gl.position.set(0.5,0.45,-0.7);g.add(gl);return g;},6,7.5,-9.5,0);
    // sparkles
    var NS=lo?50:130,sp=new Float32Array(NS*3),gt=glowTex();for(var si=0;si<NS;si++){sp[si*3]=(si*7.31)%28-6;sp[si*3+1]=((si*3.17)%1)*6-0.1;sp[si*3+2]=-1-((si*2.71)%9);}
    var spg=new T.BufferGeometry();spg.setAttribute('position',new T.BufferAttribute(sp,3));
    var spm=new T.PointsMaterial({map:gt,size:0.16,color:0xb9ff8a,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});var pts3=new T.Points(spg,spm);G.add(pts3);
    // columns of pins: one instanced mesh, the same pin geometry + glossy material as the lanes
    var PG=lo?pinGeoLo:pinGeo,pins=new T.InstancedMesh(PG,pinMat,220);pins.frustumCulled=false;s.add(pins);
    var ball=new T.Mesh(ballGeo,ballMat);s.add(ball);var sh=new T.Mesh(new T.CircleGeometry(BALL_R*1.1,24),new T.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.35,depthWrite:false}));sh.rotation.x=-Math.PI/2;sh.position.y=0.003;s.add(sh);
    var flash=new T.Mesh(new T.SphereGeometry(1,16,12),new T.MeshBasicMaterial({color:0x9dff6a,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));s.add(flash);
    var bdM=new T.MeshBasicMaterial({color:0x7a7a7a,toneMapped:false,fog:false,depthWrite:false}),bd=new T.Mesh(new T.PlaneGeometry(1,1),bdM);bd.position.z=-12.9;bd.visible=false;s.add(bd);
    PDS={G:G,ceil:P0.ceil,cs:P0.cs,s:s,c:c,bl:bl,bands:bands,pins:pins,ball:ball,sh:sh,flash:flash,sp:sp,spg:spg,NS:NS,o:new T.Object3D(),H:H,face:null,bd:bd,bdM:bdM,bdId:'neon',bdTex:{}};return PDS;}
  // v25 picture backdrop behind the alley (the app's background pictures; textures loaded on first use, kept while Pin Dodge is open)
  function pdBackdrop(P,D,cx,dist,fv,asp){var id=D.bg||'neon',t=THEMES[id];if(ICX[id]){pdBackdropFz(P,id,cx,dist,fv,asp);return;}if(P.bdFz){P.bdFz=false;P.bdM.color.set(0x7a7a7a);}if(id==='neon'||!t||!t.backdrop){P.bd.visible=false;P.ceil.visible=true;return;}P.ceil.visible=false;   // picture backdrops: drop the dark ceiling slab so the picture fills the sky
    if(!P.bdTex[id]){var tx=new T.TextureLoader().load(t.backdrop);tx.colorSpace=T.SRGBColorSpace;tx.wrapS=T.MirroredRepeatWrapping;P.bdTex[id]=tx;}
    var tx2=P.bdTex[id];if(P.bdM.map!==tx2){P.bdM.map=tx2;P.bdM.needsUpdate=true;}
    var dep=dist+12.9,hh=2*fv*dep,ww=hh*asp,w=Math.max(ww,hh*16/9)*1.04;P.bd.scale.set(w,w*9/16,1);P.bd.position.set(cx,P.c.position.y,-12.9);P.bd.visible=true;tx2.offset.x=(D.dist*0.0035)%2;}
  // v26 Icy pictures in Pin Dodge: portrait or landscape cut by screen shape, cover-fitted (never stretched), no scrolling/mirroring
  function icxTex(url,cache){if(!cache[url]){var tx=new T.TextureLoader().load(url);tx.colorSpace=T.SRGBColorSpace;tx.userData.ia=/_p\.jpg$/.test(url)?720/1280:1280/720;cache[url]=tx;}return cache[url];}
  function pdBackdropFz(P,id,cx,dist,fv,asp){var tx=icxTex(asp<1?ICX[id].p:ICX[id].l,P.bdTex);if(P.bdM.map!==tx){P.bdM.map=tx;P.bdM.needsUpdate=true;}tx.offset.set(0,0);
    if(!P.bdFz){P.bdFz=true;P.bdM.color.set(0xb4b4b4);}var ia=tx.userData.ia,dep=dist+12.9,hh=2*fv*dep,ww=hh*asp,w=Math.max(ww,hh*ia)*1.02,hP=w/ia,cy=P.c.position.y,yc=cy+(asp<1?0.12*hh:0.04*hh);
    // v27: lower the picture until the highest hair top sits under the score / top buttons with a small margin, and shrink it
    // if the faces would then reach the floor; whatever the picture no longer covers is filled by its own clamped edge pixels
    var top=yc+hP/2,scrTop=pdPlaneY(P.c,1),hudY=pdPlaneY(P.c,1-2*(pdHudPx()+14)/Math.max(1,innerHeight)),pt=asp<1,hf=pt?ICX[id].hp:ICX[id].hl,bf=pt?ICX[id].bp:ICX[id].bl,flY=0.03*hh;
    if(top-hf*hP>hudY){top=hudY+hf*hP;if(top-bf*hP<flY){hP=Math.max(hP*0.5,(hudY-flY)/(bf-hf));w=hP*ia;top=hudY+hf*hP;}}
    var Wp=Math.max(w,ww*1.02),pTop=Math.max(top,scrTop+0.02*hh),pBot=Math.min(top-hP,-1),Hp=pTop-pBot;
    tx.repeat.set(Wp/w,Hp/hP);tx.offset.set((w-Wp)/(2*w),(pBot-(top-hP))/hP);
    P.bd.scale.set(Wp,Hp,1);P.bd.position.set(cx,(pTop+pBot)/2,-12.9);P.bd.visible=true;P.ceil.visible=false;}
  var pdV=null;function pdPlaneY(c,ny){if(!pdV)pdV=new T.Vector3();c.updateMatrixWorld();pdV.set(0,ny,0.5).unproject(c).sub(c.position);return c.position.y+pdV.y*(-12.9-c.position.z)/pdV.z;}
  var pdHud={k:'',v:0};function pdHudPx(){var k=innerWidth+'x'+innerHeight;if(pdHud.k===k&&pdHud.v>0)return pdHud.v;var b=0;
    ['pdscore','pdbest','pdbgbtn','pdmute','pdgame'].forEach(function(i){var e=document.getElementById(i);if(!e)return;var r=e.getBoundingClientRect();if(r.height>0&&r.top<innerHeight*0.3)b=Math.max(b,r.bottom);});
    pdHud.k=k;pdHud.v=b;return b>0?b:Math.min(110,innerHeight*0.12);}
  function pdShow(on){if(on){var P=pdBuild();P.face=ballFace;setBallFace(false);}else if(PDS&&PDS.face!=null){setBallFace(PDS.face);PDS.face=null;}}
  function pdRender(t,D){var P=pdBuild(),c=P.c,H=D.H||P.H,asp=innerWidth/innerHeight,fv=Math.tan(c.fov*Math.PI/360);
    var halfH=Math.max((H+0.7)/2,1.5/asp);P.ceil.position.y=H+2;P.cs.position.y=H-0.01,dist=halfH/fv,visW=halfH*2*asp;c.aspect=asp;c.updateProjectionMatrix();
    var shake=D.shake>0?D.shake:0,sx=shake?Math.sin(t*0.09)*0.04*shake:0,sy=shake?Math.cos(t*0.11)*0.04*shake:0;
    var cx=D.bx+visW*0.22;c.position.set(cx+sx,H/2+0.3+sy,dist);c.lookAt(cx,H/2-0.05,0);
    P.ball.position.set(D.bx,D.y,0);P.ball.scale.setScalar(PD_S);P.ball.rotation.set(0.25,0.4,-D.spin);P.sh.position.x=D.bx;var hh=Math.max(0,D.y-BALL_R*PD_S);P.sh.scale.setScalar(PD_S*Math.max(0.25,1-hh/3));P.sh.material.opacity=0.35*Math.max(0.15,1-hh/2);
    P.bl.position.set(D.bx-0.2,D.y+0.25,0.6);pdBackdrop(P,D,cx,dist,fv,asp);
    P.bands.forEach(function(b){for(var k=0;k<b.it.length;k++){var o=b.it[k],x=((k*b.span/b.it.length-D.dist)%b.span+b.span)%b.span;o.position.x=cx-b.span*0.45+x;}});
    var sp=P.sp;for(var i=0;i<P.NS;i++){var w=28,x=(((i*7.31)%28)-D.dist*(0.55+(i%5)*0.08))%w;if(x<0)x+=w;sp[i*3]=cx-12+x;}P.spg.attributes.position.needsUpdate=true;
    var o=P.o,n=0,PH=PIN_H*PD_S,top=H/2+halfH+0.6;o.scale.setScalar(PD_S);
    D.cols.forEach(function(col){var yl=col.gc-col.gap/2,yh=col.gc+col.gap/2,k,base;
      for(k=0;yl-(k+1)*PH>-PH;k++){if(n>=220)break;var f=col.fly&&col.fly[n%col.fly.length];base=yl-(k+1)*PH;o.position.set(col.x,base,0);o.rotation.set(0,col.spin*(k+1),0);
        if(col.fly){var q=col.fly[k%col.fly.length],tt=col.ft;o.position.x+=q[0]*tt;o.position.y+=q[1]*tt-3*tt*tt;o.position.z+=q[2]*tt;o.rotation.z=q[3]*tt;}
        o.updateMatrix();P.pins.setMatrixAt(n++,o.matrix);}
      for(k=0;yh+k*PH<top;k++){if(n>=220)break;base=yh+(k+1)*PH;o.position.set(col.x,base,0);o.rotation.set(0,col.spin*(k+2),Math.PI);
        if(col.fly){var q2=col.fly[(k+3)%col.fly.length],t2=col.ft;o.position.x+=q2[0]*t2;o.position.y+=q2[1]*t2-3*t2*t2;o.position.z+=q2[2]*t2;o.rotation.z=Math.PI+q2[3]*t2;}
        o.updateMatrix();P.pins.setMatrixAt(n++,o.matrix);}});
    P.pins.count=n;P.pins.instanceMatrix.needsUpdate=true;
    var fl=D.flash||0;P.flash.material.opacity=fl*0.45;P.flash.visible=fl>0.01;P.flash.position.set(D.bx,D.y,0);P.flash.scale.setScalar(0.15+(1-fl)*0.9);
    renderer.render(P.s,c);}
  // ---- v24 Pin Slicer 3D scene: front view down a neon alley, 6 themes; same pin/ball geometry + materials, renderer, env map, quality tier
  var PSC=null,PSS=2.6;
  var PS_THEMES=[
    {n:'Strike Zone',bg:0x020806,fl:0x0b100d,l1:0x3dff5a,l2:0x1f9a3a,ring:0x63ff3f,sp:0xb9ff8a,wall:0x07100a,hemi:0xbfffd0,pt:0x66ff44,pinE:0x000000,x:''},
    {n:'Cosmic',bg:0x0a0420,fl:0x120a22,l1:0xff4fd8,l2:0x8a5cff,ring:0xc46bff,sp:0xffc8f5,wall:0x0d0624,hemi:0xe0c8ff,pt:0xd070ff,pinE:0x000000,x:'stars'},
    {n:'Ice',bg:0x020a16,fl:0x0a1624,l1:0x6fe3ff,l2:0x2a7fd6,ring:0x9ff0ff,sp:0xe8ffff,wall:0x061424,hemi:0xd0f0ff,pt:0x7fdcff,pinE:0x000000,x:'ice'},
    {n:'Sunset Arcade',bg:0x1a0612,fl:0x1a0c10,l1:0xffa33a,l2:0xff5a7a,ring:0xffc94a,sp:0xffe0a0,wall:0x220a14,hemi:0xffe0c0,pt:0xff9a40,pinE:0x000000,x:'sun'},
    {n:'Rainbow Disco',bg:0x07040e,fl:0x0e0a16,l1:0xffffff,l2:0xffffff,ring:0xffffff,sp:0xffffff,wall:0x0a0614,hemi:0xffffff,pt:0xff60d0,pinE:0x000000,x:'disco'},
    {n:'Lava',bg:0x140200,fl:0x1a0602,l1:0xff3a1a,l2:0xff8a2a,ring:0xff5a1a,sp:0xffb060,wall:0x1a0402,hemi:0xffd0b0,pt:0xff6a20,pinE:0x2a2a2a,x:'lava'}];   // lava: pins lifted with a soft white glow so they pop on red
  function halfGeo(lo){var P=curve.getPoints(40),cut=0.19,rc=0,i,a=[];for(i=1;i<P.length;i++)if(P[i-1].y<=cut&&P[i].y>=cut){var f=(cut-P[i-1].y)/((P[i].y-P[i-1].y)||1);rc=P[i-1].x+(P[i].x-P[i-1].x)*f;}
    if(lo){P.forEach(function(p){if(p.y<cut)a.push(new T.Vector2(p.x,p.y));});a.push(new T.Vector2(rc,cut),new T.Vector2(0,cut));}
    else{a.push(new T.Vector2(0,cut),new T.Vector2(rc,cut));P.forEach(function(p){if(p.y>cut)a.push(new T.Vector2(p.x,p.y));});}
    var g=new T.LatheGeometry(a,TIER===2?12:24),pa=g.attributes.position,cl=[];for(var k=0;k<pa.count;k++){var y=pa.getY(k),red=(y>0.252&&y<0.266)||(y>0.276&&y<0.29),cap=Math.abs(y-cut)<1e-4;cl.push(cap?0.98:red?0.75:0.96,cap?0.94:red?0.03:0.95,cap?0.86:red?0.06:0.93);}
    g.setAttribute('color',new T.Float32BufferAttribute(cl,3));g.computeVertexNormals();return g;}
  function psBuild(){if(PSC)return PSC;var lo=TIER===2,s=new T.Scene(),c=new T.PerspectiveCamera(50,innerWidth/innerHeight,0.05,90),gt=glowTex();s.environment=envTex;s.fog=new T.Fog(0,18,60);
    var neon=function(col,op){return new T.MeshBasicMaterial({color:col,transparent:op!=null,opacity:op==null?1:op,toneMapped:false});};
    var hemi=new T.HemisphereLight(0xffffff,0x101010,0.8);s.add(hemi);var dl=new T.DirectionalLight(0xffffff,1.8);dl.position.set(-3,8,10);s.add(dl);var pl=new T.PointLight(0xffffff,lo?0:3,14,1.5);pl.position.set(0,4,3);s.add(pl);
    var floorM=new T.MeshStandardMaterial({color:0x0b100d,roughness:0.85,metalness:0,envMapIntensity:0.08,emissive:0x000000});var floor=new T.Mesh(new T.PlaneGeometry(60,80),floorM);floor.rotation.x=-Math.PI/2;floor.position.set(0,-0.4,-34);s.add(floor);
    var lines=[],lg=new T.BoxGeometry(0.05,0.01,80);for(var li=-6;li<=6;li++){var m=new T.Mesh(lg,neon(0xffffff));m.position.set(li*1.3,-0.39,-34);s.add(m);lines.push(m);}
    var wallM=new T.MeshStandardMaterial({color:0x07100a,roughness:0.8});var wall=new T.Mesh(new T.PlaneGeometry(90,40),wallM);wall.position.set(0,8,-62);s.add(wall);
    var rings=[],rg=new T.TorusGeometry(1.4,0.08,8,48);for(var ri=-3;ri<=3;ri++){var r=new T.Mesh(rg,neon(0xffffff,0.9));r.position.set(ri*5.2,7.5,-61);s.add(r);rings.push(r);var r2=new T.Mesh(rg,r.material);r2.scale.setScalar(0.55);r2.position.copy(r.position);s.add(r2);}
    var strips=[];for(var si2=0;si2<3;si2++){var st=new T.Mesh(new T.BoxGeometry(90,0.12,0.05),neon(0xffffff));st.position.set(0,2.2+si2*2.4,-61.5);s.add(st);strips.push(st);}
    var pilM=new T.MeshStandardMaterial({color:0x0c1410,roughness:0.5,metalness:0.3}),pils=[];for(var pi=-1;pi<=1;pi+=2)for(var pz=0;pz<5;pz++){var pg=new T.Group();pg.add(new T.Mesh(new T.BoxGeometry(0.6,16,0.6),pilM));var ps=new T.Mesh(new T.BoxGeometry(0.08,16,0.08),neon(0xffffff));ps.position.x=-pi*0.31;pg.add(ps);pils.push(ps);pg.position.set(pi*(9+pz*0.6),7.6,-8-pz*11);s.add(pg);}
    var deck=new T.InstancedMesh(pinGeoLo,pinMat,60),o=new T.Object3D(),dn=0;for(var dl2=-2;dl2<=2;dl2++)for(var rr=0;rr<4;rr++)for(var q=0;q<=rr;q++){if(dn>=60)break;o.position.set(dl2*5.2+(q-rr/2)*0.55,-0.4,-50-rr*0.5);o.scale.setScalar(2.2);o.updateMatrix();deck.setMatrixAt(dn++,o.matrix);}deck.count=dn;s.add(deck);
    // theme extras
    var X={};X.stars=new T.Group();var NSt=lo?120:360,spos=new Float32Array(NSt*3),R=rnd(4242);for(var k=0;k<NSt;k++){spos[k*3]=(R()-0.5)*90;spos[k*3+1]=R()*30-2;spos[k*3+2]=-58-R()*3;}
      var sgeo=new T.BufferGeometry();sgeo.setAttribute('position',new T.BufferAttribute(spos,3));X.stars.add(new T.Points(sgeo,new T.PointsMaterial({map:gt,size:0.5,color:0xffe8ff,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false})));
      var pln=new T.Mesh(new T.SphereGeometry(3,32,20),new T.MeshStandardMaterial({color:0x8a4cff,emissive:0x3a1060,roughness:0.6}));pln.position.set(-14,14,-56);X.stars.add(pln);var prg=new T.Mesh(new T.TorusGeometry(5,0.25,6,60),neon(0xff9ae8,0.7));prg.rotation.x=1.2;prg.position.copy(pln.position);X.stars.add(prg);s.add(X.stars);
    X.ice=new T.Group();for(k=0;k<(lo?8:18);k++){var cr=new T.Mesh(new T.OctahedronGeometry(0.4+R()*0.6,0),new T.MeshPhysicalMaterial({color:0xbff4ff,roughness:0.05,transmission:0,metalness:0.1,clearcoat:1,emissive:0x1a4a6a,transparent:true,opacity:0.85}));cr.position.set((R()-0.5)*30,R()*12,-20-R()*30);cr.userData.s=0.2+R()*0.5;X.ice.add(cr);}s.add(X.ice);
    X.sun=new T.Group();var sunC=document.createElement('canvas');sunC.width=8;sunC.height=256;var sg=sunC.getContext('2d'),sgr=sg.createLinearGradient(0,0,0,256);sgr.addColorStop(0,'#2a0640');sgr.addColorStop(0.45,'#c2276a');sgr.addColorStop(0.75,'#ff8a3a');sgr.addColorStop(1,'#ffd27a');sg.fillStyle=sgr;sg.fillRect(0,0,8,256);
      var sunT=new T.CanvasTexture(sunC);sunT.colorSpace=T.SRGBColorSpace;var sky=new T.Mesh(new T.PlaneGeometry(90,40),new T.MeshBasicMaterial({map:sunT,toneMapped:false}));sky.position.set(0,8,-61.8);X.sun.add(sky);
      var sun=new T.Mesh(new T.CircleGeometry(7,64),neon(0xffc64a));sun.position.set(0,6,-61.6);X.sun.add(sun);for(k=0;k<5;k++){var bar=new T.Mesh(new T.PlaneGeometry(15,0.35+k*0.12),neon(0x2a0a20));bar.position.set(0,1.5+k*1.3,-61.5);X.sun.add(bar);}s.add(X.sun);
    X.disco=new T.Group();var db=new T.Mesh(new T.IcosahedronGeometry(2.2,2),new T.MeshStandardMaterial({color:0xdddddd,metalness:1,roughness:0.15,flatShading:true,envMapIntensity:2}));db.position.set(0,13,-30);X.disco.add(db);X.db=db;
      var beams=[];for(k=0;k<(lo?3:6);k++){var bm=new T.Mesh(new T.ConeGeometry(2.2,26,16,1,true),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.12,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,toneMapped:false}));bm.geometry.translate(0,-13,0);bm.position.copy(db.position);X.disco.add(bm);beams.push(bm);}X.beams=beams;s.add(X.disco);
    X.lava=new T.Group();for(k=0;k<(lo?6:12);k++){var ck=new T.Mesh(new T.PlaneGeometry(0.25+R()*0.5,8+R()*14),neon(k%2?0xff5a10:0xff9a20,0.55));ck.rotation.x=-Math.PI/2;ck.rotation.z=(R()-0.5)*0.6;ck.position.set((R()-0.5)*20,-0.385,-14-R()*36);X.lava.add(ck);}s.add(X.lava);
    // sparkles / embers (theme colour), sparks for slices
    var NS=lo?60:160,spp=new Float32Array(NS*3);for(k=0;k<NS;k++){spp[k*3]=(R()-0.5)*26;spp[k*3+1]=R()*14;spp[k*3+2]=-3-R()*30;}var spG=new T.BufferGeometry();spG.setAttribute('position',new T.BufferAttribute(spp,3));
    var spM=new T.PointsMaterial({map:gt,size:0.35,color:0xffffff,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});s.add(new T.Points(spG,spM));
    var NK=240,kp=new Float32Array(NK*3);var kG=new T.BufferGeometry();kG.setAttribute('position',new T.BufferAttribute(kp,3));var kM=new T.PointsMaterial({map:gt,size:0.32,color:0xffffff,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});var kPts=new T.Points(kG,kM);kPts.frustumCulled=false;s.add(kPts);
    var pinM=pinMat.clone(),PG=lo?pinGeoLo:pinGeo,pins=new T.InstancedMesh(PG,pinM,24),hb=new T.InstancedMesh(halfGeo(true),pinM,48),ht=new T.InstancedMesh(halfGeo(false),pinM,48);[pins,hb,ht].forEach(function(m){m.frustumCulled=false;s.add(m);});
    var balls=[];for(k=0;k<4;k++){var b=new T.Mesh(ballGeo,ballMat);b.visible=false;b.scale.setScalar(PSS);s.add(b);balls.push(b);}
    var flash=new T.Mesh(new T.SphereGeometry(1,20,14),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));s.add(flash);
    var room=s.children.filter(function(o){return !o.isLight&&o!==pins&&o!==hb&&o!==ht&&o!==flash&&balls.indexOf(o)<0&&!(o.isPoints&&(o.material===spM||o.material===kM));});   // v26: the scene's room (for a picture background)
    PSC={room:room,s:s,c:c,hemi:hemi,pl:pl,floorM:floorM,lines:lines,wallM:wallM,rings:rings,strips:strips,pils:pils,X:X,spp:spp,spG:spG,spM:spM,NS:NS,kp:kp,kG:kG,kM:kM,NK:NK,pinM:pinM,pins:pins,hb:hb,ht:ht,balls:balls,flash:flash,o:new T.Object3D(),m:new T.Matrix4(),m2:new T.Matrix4(),th:-1};return PSC;}
  function psTheme(i){var P=psBuild(),th=PS_THEMES[i]||PS_THEMES[0];P.th=i;P.s.background=new T.Color(th.bg);P.s.fog.color.set(th.bg);P.floorM.color.set(th.fl);P.floorM.emissive.set(th.x==='lava'?0x2a0600:0x000000);P.wallM.color.set(th.wall);
    P.hemi.color.set(th.hemi);P.pl.color.set(th.pt);P.lines.forEach(function(m,k){m.material.color.set(th.x==='disco'?new T.Color().setHSL(k/13,1,0.6):(k%2?th.l2:th.l1));});
    P.rings.forEach(function(m,k){m.material.color.set(th.x==='disco'?new T.Color().setHSL(k/7,1,0.6):th.ring);});P.strips.forEach(function(m,k){m.material.color.set(th.x==='disco'?new T.Color().setHSL(k/3+0.1,1,0.6):(k===1?th.l1:th.l2));});
    P.pils.forEach(function(m,k){m.material.color.set(th.x==='disco'?new T.Color().setHSL(k/10,1,0.6):th.l1);});P.spM.color.set(th.sp);P.kM.color.set(th.sp);P.pinM.emissive.set(th.pinE);P.pinM.emissiveIntensity=1;
    ['stars','ice','sun','disco','lava'].forEach(function(k){P.X[k].visible=th.x===k;});}
  // v26: an Icy picture picked in Pin Slicer = full-screen cover-fitted scene background; the rotating scene's own room (floor, lines, back
  // wall, rings, strips, pillars, far pins, theme extras) is hidden; pins, balls, slices, sparks and the explosion are drawn exactly as before.
  function psBgApply(P,S,asp){var fz=ICX[S.bg],room=P.room;
    if(!fz){if(P.fzOn){P.fzOn=false;room.forEach(function(m){m.visible=true;});P.th=-1;psTheme(S.theme);}return;}   // psTheme restores the extras' visibility
    var tx=icxTex(asp<1?fz.p:fz.l,P.fzTex||(P.fzTex={})),ia=tx.userData.ia;if(P.s.background!==tx)P.s.background=tx;
    if(asp<ia){tx.repeat.set(asp/ia,1);tx.offset.set((1-asp/ia)/2,0);}else{tx.repeat.set(1,ia/asp);tx.offset.set(0,(1-ia/asp)/2);}
    if(!P.fzOn||P.fzTh!==P.th){P.fzOn=true;P.fzTh=P.th;room.forEach(function(m){m.visible=false;});['stars','ice','sun','disco','lava'].forEach(function(k){P.X[k].visible=false;});}}
  // ---- v24 Pin Slicer ball explosion: a burning copy of the ball (own material: glow + spreading cracks), then chunk fragments cut from the
  // ball's own sphere mesh (same UVs = the ball's texture), fiery flash, shockwave ring, embers. Fixed-seed rnd only (no Math.random).
  function psBoomBuild(P){if(P.boom)return P.boom;var lo=TIER===2,B={};
    var cc=document.createElement('canvas');cc.width=512;cc.height=256;B.cc=cc;B.ct=new T.CanvasTexture(cc);B.ct.colorSpace=T.SRGBColorSpace;
    B.hot=new T.MeshPhysicalMaterial({map:ballTexP,roughness:0.3,metalness:0.1,clearcoat:1,emissive:0xffffff,emissiveMap:B.ct,emissiveIntensity:1});
    B.ball=new T.Mesh(ballGeo,B.hot);B.ball.visible=false;P.s.add(B.ball);
    var R=rnd(7177),cr=[];for(var k=0;k<(lo?7:12);k++){var x=256+(R()-0.5)*60,y=128+(R()-0.5)*40,a=R()*6.283,pl=[[x,y]];for(var j=0;j<14;j++){a+=(R()-0.5)*1.1;x+=Math.cos(a)*14;y+=Math.sin(a)*9;pl.push([x,y]);
        if(R()<0.18){var b=a+(R()<0.5?1:-1)*(0.7+R()*0.6),bx=x,by=y,br=[[bx,by]];for(var q=0;q<5;q++){b+=(R()-0.5)*0.9;bx+=Math.cos(b)*11;by+=Math.sin(b)*7;br.push([bx,by]);}cr.push({p:br,s:j/14});}}cr.push({p:pl,s:0});}B.cracks=cr;
    // chunks: triangles of the ball sphere grouped around seed directions
    var g=ballGeo.index?ballGeo.toNonIndexed():ballGeo.clone(),pos=g.attributes.position,uv=g.attributes.uv,nrm=g.attributes.normal,K=lo?8:14,seeds=[];
    for(k=0;k<K;k++){var u=R()*2-1,ph=R()*6.283,s0=Math.sqrt(1-u*u);seeds.push([s0*Math.cos(ph),u,s0*Math.sin(ph)]);}
    var buck=seeds.map(function(){return {p:[],u:[],n:[]};});for(var t=0;t<pos.count;t+=3){var cx=(pos.getX(t)+pos.getX(t+1)+pos.getX(t+2)),cy=(pos.getY(t)+pos.getY(t+1)+pos.getY(t+2)),cz=(pos.getZ(t)+pos.getZ(t+1)+pos.getZ(t+2)),bi=0,bd=-9;
      for(k=0;k<K;k++){var d=cx*seeds[k][0]+cy*seeds[k][1]+cz*seeds[k][2];if(d>bd){bd=d;bi=k;}}for(var v=0;v<3;v++){buck[bi].p.push(pos.getX(t+v),pos.getY(t+v),pos.getZ(t+v));buck[bi].u.push(uv.getX(t+v),uv.getY(t+v));buck[bi].n.push(nrm.getX(t+v),nrm.getY(t+v),nrm.getZ(t+v));}}
    B.frag=new T.MeshPhysicalMaterial({map:ballTexP,roughness:0.3,clearcoat:1,side:T.DoubleSide,emissive:0xff6a1a,emissiveIntensity:1});B.chunks=[];
    buck.forEach(function(bk,k){if(!bk.p.length)return;var c=[0,0,0],n=bk.p.length/3;for(var i=0;i<bk.p.length;i++)c[i%3]+=bk.p[i]/n;for(i=0;i<bk.p.length;i++)bk.p[i]-=c[i%3];
      var gg=new T.BufferGeometry();gg.setAttribute('position',new T.Float32BufferAttribute(bk.p,3));gg.setAttribute('uv',new T.Float32BufferAttribute(bk.u,2));gg.setAttribute('normal',new T.Float32BufferAttribute(bk.n,3));
      var m=new T.Mesh(gg,B.frag);m.visible=false;P.s.add(m);B.chunks.push({m:m,c:c});});
    B.ring=new T.Mesh(new T.RingGeometry(0.8,1,64),new T.MeshBasicMaterial({color:0xffc070,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,toneMapped:false}));B.ring.visible=false;P.s.add(B.ring);
    var NE=lo?60:160,ep=new Float32Array(NE*3);B.eG=new T.BufferGeometry();B.eG.setAttribute('position',new T.BufferAttribute(ep,3));B.ep=ep;B.NE=NE;
    B.eP=new T.Points(B.eG,new T.PointsMaterial({map:glowTex(),size:0.45,color:0xffa040,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));B.eP.frustumCulled=false;P.s.add(B.eP);
    P.boom=B;return B;}
  function psCrackPaint(B,f){var g=B.cc.getContext('2d'),W=512,H=256;g.fillStyle='rgb('+Math.round(255*f*0.55)+','+Math.round(95*f*0.55)+','+Math.round(20*f*0.4)+')';g.fillRect(0,0,W,H);
    g.lineCap='round';g.strokeStyle='rgb(255,'+Math.round(200+55*f)+','+Math.round(120+100*f)+')';g.shadowColor='#ffb040';g.shadowBlur=8;
    B.cracks.forEach(function(c){var len=c.p.length-1,upto=(f*1.25-c.s)/(1-c.s+1e-6)*len;if(upto<=0)return;g.lineWidth=c.s?1.6:2.6;g.beginPath();g.moveTo(c.p[0][0],c.p[0][1]);
      for(var i=1;i<=len&&i<=Math.ceil(upto);i++){var a=c.p[i-1],b=c.p[i],k=Math.min(1,upto-(i-1));g.lineTo(a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k);}g.stroke();});g.shadowBlur=0;B.ct.needsUpdate=true;}
  function psBoomRender(P,S,tt){var B=psBoomBuild(P),X=S.boom;if(!X){B.ball.visible=false;B.ring.visible=false;B.chunks.forEach(function(c){c.m.visible=false;});B.eG.setDrawRange(0,0);return;}
    B.hot.map=B.frag.map=ballTexP;
    if(!X.blown){var f=Math.min(1,X.t/0.7);B.ball.visible=true;var j=0.02*f*PSS;B.ball.position.set(X.x+Math.sin(tt*90)*j,X.y+Math.cos(tt*77)*j,0);B.ball.rotation.set(X.a*0.7,X.a,0);B.ball.scale.setScalar(PSS*(1+0.3*f*f));
      if(Math.abs((X.pf||0)-f)>0.04||f===1){psCrackPaint(B,f);X.pf=f;}B.hot.emissiveIntensity=0.6+2.2*f;}
    else{B.ball.visible=false;var bt=X.bt;B.chunks.forEach(function(c,k){var q=X.fr[k];if(!q){c.m.visible=false;return;}c.m.visible=true;c.m.position.set(q.x,q.y,q.z);c.m.rotation.set(q.rx,q.ry,q.rz);c.m.scale.setScalar(PSS*1.3);});
      B.frag.emissiveIntensity=Math.max(0,1.6-bt*2.2);B.ring.visible=bt<0.7;B.ring.position.set(X.x,X.y,0.1);B.ring.scale.setScalar(0.4+bt*7);B.ring.material.opacity=Math.max(0,0.9-bt*1.3);}
    var ep=B.ep,n=0;(X.em||[]).forEach(function(e){if(n<B.NE&&e.l>0){ep[n*3]=e.x;ep[n*3+1]=e.y;ep[n*3+2]=0.4;n++;}});B.eG.setDrawRange(0,n);B.eG.attributes.position.needsUpdate=true;}
  function psChunkCenters(){var B=psBoomBuild(psBuild());return B.chunks.map(function(c){return c.c.slice();});}
  function psShow(on){if(on){var P=psBuild();P.face=ballFace;setBallFace(false);}else if(PSC&&PSC.face!=null){setBallFace(PSC.face);PSC.face=null;}}
  function psRender(t,S){var P=psBuild(),c=P.c,asp=innerWidth/innerHeight;if(P.th!==S.theme)psTheme(S.theme);psBgApply(P,S,asp);var Hv=S.Hv,dist=Hv/2/Math.tan(c.fov*Math.PI/360);c.aspect=asp;c.updateProjectionMatrix();
    var sh=S.shake>0?S.shake:0;c.position.set(sh?Math.sin(t*0.08)*0.08*sh:0,Hv/2+(sh?Math.cos(t*0.1)*0.08*sh:0),dist);c.lookAt(c.position.x,Hv/2,0);
    var o=P.o,m=P.m,m2=P.m2,n=0,nb=0,nt=0,bi=0,tt=t/1000;
    function put(mesh,idx,x,y,a,sp,cy){o.position.set(x,y,0);o.rotation.set(0.15,sp,a,'ZYX');o.scale.setScalar(PSS);o.updateMatrix();m2.makeTranslation(0,-cy,0);m.multiplyMatrices(o.matrix,m2);mesh.setMatrixAt(idx,m);}
    S.objs.forEach(function(ob){if(ob.kind==='pin'){if(n<24)put(P.pins,n++,ob.x,ob.y,ob.a,ob.sp,0.19);}else if(!ob.hit&&bi<4){var b=P.balls[bi++];b.visible=true;b.position.set(ob.x,ob.y,0);b.rotation.set(ob.a*0.7,ob.a,0);}});
    for(var k=bi;k<4;k++)P.balls[k].visible=false;
    S.halves.forEach(function(h){if(h.top){if(nt<48)put(P.ht,nt++,h.x,h.y,h.a,h.sp,0.285);}else if(nb<48)put(P.hb,nb++,h.x,h.y,h.a,h.sp,0.1);});
    P.pins.count=n;P.hb.count=nb;P.ht.count=nt;P.pins.instanceMatrix.needsUpdate=P.hb.instanceMatrix.needsUpdate=P.ht.instanceMatrix.needsUpdate=true;
    var kp=P.kp,kn=0;S.sparks.forEach(function(q){if(kn<P.NK){kp[kn*3]=q.x;kp[kn*3+1]=q.y;kp[kn*3+2]=0.3;kn++;}});P.kG.setDrawRange(0,kn);P.kG.attributes.position.needsUpdate=true;
    var spp=P.spp,lava=PS_THEMES[S.theme].x==='lava';for(k=0;k<P.NS;k++){var y=spp[k*3+1]+(lava?0.025:0.004);if(y>14)y=0;spp[k*3+1]=y;}P.spG.attributes.position.needsUpdate=true;
    if(P.X.disco.visible){P.X.db.rotation.y=tt*0.4;P.X.beams.forEach(function(bm,k){bm.rotation.set(0.5+0.35*Math.sin(tt*0.7+k),0,Math.sin(tt*0.5+k*1.7)*0.9);bm.material.color.setHSL(((tt*0.1+k/6)%1),1,0.55);});}
    if(P.X.ice.visible)P.X.ice.children.forEach(function(cr){cr.rotation.y=tt*cr.userData.s;cr.rotation.x=tt*cr.userData.s*0.6;});
    psBoomRender(P,S,tt);P.flash.material.color.set(S.boom&&S.boom.blown?0xffd27a:0xffffff);
    var fl=S.flash||0;P.flash.visible=fl>0.01;P.flash.material.opacity=fl*0.6;P.flash.position.set(S.fx,S.fy,0.2);P.flash.scale.setScalar(0.3+(1-fl)*1.6);
    renderer.render(P.s,c);}
  var fcV=new T.Vector3();function scr(x,y,z){fcV.set(x,y,z).project(cam);return [+((fcV.x*0.5+0.5)*innerWidth).toFixed(2),+((0.5-fcV.y*0.5)*innerHeight).toFixed(2)];}
  function fcInfo(){return {camX:+cam.position.x.toFixed(4),camZ:+cam.position.z.toFixed(4),meshZ:+ballMesh.position.z.toFixed(4),meshX:+ballMesh.position.x.toFixed(4),ballScr:scr(ballMesh.position.x,ballMesh.position.y,ballMesh.position.z),
    headPinScr:scr(SPOTS[0].x,0.2,SPOTS[0].z),sunZ:+sun.target.position.z.toFixed(5),tier:TIER,dpr:renderer.getPixelRatio()};}
  return {golfSkyApply:function(){golfSkyApply(false);},golfSkies:function(){return Object.keys(GSTY).map(function(k){return [k,[hx(GSTY[k].sky[0]),hx(GSTY[k].sky[1])]];});},ballFace:function(){return ballFace&&ballMat.map===ballTex;},ballCanvases:function(){return [ballCanvas,ballCanvasP];},setBall:function(i){i=+i;if(!(i>=0&&i<BALL_N&&i===Math.floor(i)))return;ballStyle=i;try{localStorage.setItem('strikeZoneBall',String(i))}catch(e){}paintBall();if(renderer.initTexture){renderer.initTexture(ballTex);renderer.initTexture(ballTexP);}},ballStyle:function(){return ballStyle},ballThumb:ballThumb,
    psShow:psShow,psRender:psRender,lowGfx:function(){return TIER===2;},psScene:function(){return PSC;},psChunkCenters:psChunkCenters,pdShow:pdShow,pdRender:pdRender,pdScene:function(){return PDS;},pinFireworks:pinFireworks,fwOn:function(){return FW.on},signName:function(){return (SIGNS[signId]||['BOWLING LANES'])[0];},signId:function(){return signId;},fcInfo:fcInfo,golfScreenAim:golfScreenAim,golfBallScr:golfBallScr,golfPick:golfPick,golfScr:golfScr,golfBuild:golfBuild,golfDbg:golfDbg,golfSync:golfSync,golfSolids:golfSolids,golfGroupObj:function(){return golfGroup;},T:T,golfOff:function(){golfHide(false);golfClear();},golfInfo:function(){return {group:!!golfGroup,hidden:golfHidden,theme:golfThId,decor:!!golfGroup,lanes:lanes.map(function(l){return l.visible}),style:golfStyleKey,tex:Object.keys(GTEX).length,progs:renderer.info.programs?renderer.info.programs.length:0,geos:renderer.info.memory.geometries,texs:renderer.info.memory.textures,hero:golfMov&&golfMov.hero?golfMov.hero:null,tv:golfMov&&golfMov.tv?golfMov.tv.kind:null};},setMode:function(m){if(m!=='golf'){golfHide(false);golfClear();}var big=m==='p100'||m===true;p100Group.visible=big;wideKey='';p100Dirty=true;renderer.shadowMap.needsUpdate=true;shN=6;},themeDbg:function(){var o={};Object.keys(themeObjs).forEach(function(k){var m=themeObjs[k];o[k]={vis:m.visible,ready:!!m.userData.ready,wide:!!m.userData.wide,inScene:!!m.parent}});return o;},gemChanged:function(){shN=6;},obstLayout:function(){shN=6;renderer.shadowMap.needsUpdate=true;},laneInfo:function(){return laneArt.info||null},pinFit:pinFit,viewCheck:viewCheck,wide:function(){return {HW100:HW100,LANE_HW:LANE_HW,DW:DW,wideVisible:wideLane.visible,mainVisible:lanes[2].visible,nb1x:lanes[1].position.x,decorX:decorObj?decorObj.children.map(function(c){return c.position.x}):[]}},lane18:function(){return {bumpers:bumpGroup.visible,bumpColor:bumpMat.color.getHexString(),tex:laneTex18?laneTex18.userData.id:null,decorParts:decorObj?decorObj.userData.tris:0,decorTris:decorObj?(function(){var n=0;decorObj.traverse(function(c){if(c.geometry)n+=c.geometry.attributes.position.count/3;});return n;})():0,dolls:DOLLS,regVisible:regPins.filter(function(r){return r.visible}).length,dollVisible:pinMeshes.filter(function(m){return m.visible}).length}},gfx:function(){return {dpr:renderer.getPixelRatio(),tier:TIER,shadow:sun.shadow.mapSize.x,low:LOWQ,adaptive:ADAPT,calls:renderer.info.render.calls,tris:renderer.info.render.triangles,programs:renderer.info.programs.length}},warm:warmUp,setTheme:function(id){setTheme(id);warmUp();},render:function(t){if(PD.on){pdRender(t,PD);adapt(t);return;}if(SL.on){psRender(t,SL);psTrailDraw();adapt(t);return;}if((state==='title'||state==='over')&&!window.__cam){fLast=0;return;} // v15: an opaque menu/game-over photo covers the 3D view; don't draw it
    sync(t);renderer.render(scene,cam);adapt(t);},snap:function(){camZ=Math.max(HEADZ+8.5,Math.min(1.6,ball.z+1.6));}};
}
var forcedDt=0;
// ---------------- high scores (logic) ----------------
// Pure helpers so they can be unit-tested headlessly. Ties: an earlier score keeps the higher rank.
// v28: high-score dates use the device's LOCAL day (toISOString gave tomorrow's date after 8 PM Eastern); same YYYY-MM-DD format
function localDay(d){d=d||new Date();var m=d.getMonth()+1,y=d.getDate();return d.getFullYear()+'-'+(m<10?'0':'')+m+'-'+(y<10?'0':'')+y;}
var HS={KEY:'strikeZoneHighScores',IKEY:'strikeZoneInitials',MAX:5,
  load:function(){try{var a=JSON.parse(localStorage.getItem(this.KEY)||'[]');return Array.isArray(a)?a.filter(function(e){return e&&typeof e.score==='number'}).slice(0,this.MAX):[];}catch(e){return [];}},
  save:function(list){try{localStorage.setItem(this.KEY,JSON.stringify(list))}catch(e){}},
  qualifies:function(list,score){return list.length<this.MAX||score>list[list.length-1].score;},
  insert:function(list,entry){var out=list.slice(),i=0;while(i<out.length&&out[i].score>=entry.score)i++;out.splice(i,0,entry);out=out.slice(0,this.MAX);return {list:out,rank:i<this.MAX?i:-1};},
  lastInitials:function(){try{return localStorage.getItem(this.IKEY)||'AAA'}catch(e){return 'AAA'}},
  add:function(score,initials,date){var ini=(initials||'').replace(/[^A-Z]/g,'').slice(0,3)||'???',r=this.insert(this.load(),{score:score,initials:ini,date:date||localDay()});
    this.save(r.list);try{localStorage.setItem(this.IKEY,ini)}catch(e){}return r;}};
// ---------------- end high scores logic ----------------
var hsPending=null,iniLetters=['A','A','A'],AZ=' ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function openInitials(score){var li=HS.lastInitials();iniLetters=[0,1,2].map(function(i){return li[i]||' '});$('inisc').textContent=score;renderSlots();show('ini');}
function renderSlots(){var h='';iniLetters.forEach(function(c,i){h+='<div class="slot"><button class="arr" data-i="'+i+'" data-d="1">▲</button><div class="let'+(c===' '?' blank':'')+'" data-i="'+i+'">'+(c===' '?'–':c)+'</div><button class="arr" data-i="'+i+'" data-d="-1">▼</button></div>';});
  var el=$('slots');el.innerHTML=h;Array.prototype.forEach.call(el.querySelectorAll('[data-i]'),function(b){b.onclick=function(){var i=+b.getAttribute('data-i'),d=+(b.getAttribute('data-d')||1);
    var n=AZ.length,k=(AZ.indexOf(iniLetters[i])+d+n)%n;if(i===0&&k===0)k=(k+d+n)%n; // first letter can't be blank
    iniLetters[i]=AZ[k];renderSlots();};});}
$('inisave').onclick=function(){if(hsPending==null)return;var r=HS.add(hsPending,iniLetters.join('').replace(/ /g,''));hsPending=null;openBoard(r.rank);};
function openBoard(hi){var L=HS.load(),h='';for(var i=0;i<HS.MAX;i++){var e=L[i];
    if(!e){h+='<li class="empty">'+(i+1)+'. — — —</li>';continue;}
    h+='<li class="r'+(i+1)+(i===hi?' new':'')+'"><span class="rk">'+(i+1)+'</span><span class="in">'+e.initials+'</span><span class="sc">'+e.score+'</span><span class="dt">'+(e.date||'').slice(5).replace('-','/')+'</span></li>';}
  if(MODE==='gem'){var gb=0;try{gb=+localStorage.getItem(GEM_BEST_KEY)||0}catch(e){}h='<li class="r1"><span class="rk">💎</span><span class="in">Best</span><span class="sc">'+gb+' ⭐</span><span class="dt"></span></li>';}
  $('hslist').innerHTML=h;$('hsmode').textContent={orig:'Bowling',gem:'Gem Hunt',p100:'100 Pins',obst:'Obstacles'}[MODE];
  [['tabo','orig'],['tabgem','gem'],['tab100','p100'],['tabobs','obst']].forEach(function(t){$(t[0]).classList.toggle('sel',MODE===t[1])});show('hs');document.body.classList.remove('playing');}
$('hsbtn').onclick=function(){hsFromX=$('extrasp').classList.contains('on');$('extrasp').classList.remove('on');openBoard(-1)};$('overhs').addEventListener('click',function(){hsFromX=false;});$('tabo').onclick=function(){setMode('orig');openBoard(-1)};$('tab100').onclick=function(){setMode('p100');openBoard(-1)};$('tabgem').onclick=function(){setMode('gem');openBoard(-1)};$('tabobs').onclick=function(){setMode('obst');openBoard(-1)};$('overhs').onclick=function(){openBoard(-1)};
$('hsplay').onclick=function(){audio();newGame()};
$('hshome').onclick=$('overhome').onclick=function(){var x=hsFromX&&this&&this.id==='hshome';hsFromX=false;state='title';show('title');document.body.classList.remove('playing');if(x)$('extrasp').classList.add('on');};
// ---------------- loop ----------------
var acc=0,last=performance.now(),DT=1/60;
// v16 render interpolation (render-only; physics untouched). The physics runs in fixed 1/60 s steps, but the screen refreshes at its own
// rate (90/120 Hz phones, or a jittery 60 Hz), so a frame got 0, 1 or 2 steps and the rolling ball/camera moved in uneven jumps.
// We keep the state before the last step and draw the ball/pins blended between the last two physics states by the leftover time,
// then put the true values back before the next physics step, so the simulation never sees the blended values.
var IP={b:null,bx:0,by:0,bz:0,ps:null,px:[],py:[],pz:[],pt:[],ok:false,sv:[]},IP_ON=location.search.indexOf('nointerp')<0;
function ipSave(){var b=ball;IP.b=b;IP.bx=b.x;IP.by=b.y;IP.bz=b.z;IP.ps=pins;for(var i=0;i<pins.length;i++){var p=pins[i];IP.px[i]=p.x;IP.py[i]=p.y;IP.pz[i]=p.z;IP.pt[i]=p.tilt;}IP.ok=true;}
function ipRender(t){var a=acc/DT,b=ball,live=IP_ON&&IP.ok&&IP.b===b&&IP.ps===pins&&(state==='roll'||state==='wait')&&a>0&&a<1;
  if(!live){if(R3)R3.render(t);return;}var sv=IP.sv,k=0,i,p;sv[k++]=b.x;sv[k++]=b.y;sv[k++]=b.z;
  b.x=IP.bx+(b.x-IP.bx)*a;b.y=IP.by+(b.y-IP.by)*a;b.z=IP.bz+(b.z-IP.bz)*a;
  for(i=0;i<pins.length;i++){p=pins[i];sv[k++]=p.x;sv[k++]=p.y;sv[k++]=p.z;sv[k++]=p.tilt;p.x=IP.px[i]+(p.x-IP.px[i])*a;p.y=IP.py[i]+(p.y-IP.py[i])*a;p.z=IP.pz[i]+(p.z-IP.pz[i])*a;p.tilt=IP.pt[i]+(p.tilt-IP.pt[i])*a;}
  try{if(R3)R3.render(t);}finally{k=0;b.x=sv[k++];b.y=sv[k++];b.z=sv[k++];for(i=0;i<pins.length;i++){p=pins[i];p.x=sv[k++];p.y=sv[k++];p.z=sv[k++];p.tilt=sv[k++];}}}
function frame(t){var dt=Math.min(0.1,(t-last)/1000);last=t;acc+=dt;while(acc>=DT){if(PD.on){if(!window.__pdManual)pdStep(DT);acc-=DT;continue;}if(SL.on){if(!window.__psManual)psStep(DT);acc-=DT;continue;}ipSave();if(MODE==='golf')golfStep(DT);else{step(DT);p100Settle();modeStep(DT);}acc-=DT;}ipRender(t);}
var FC=location.search.indexOf('framecap')>=0;if(FC)window.__fc={frame:frame,info:function(){var p=R3&&R3.fcInfo?R3.fcInfo():{};p.ballZ=+ball.z.toFixed(4);p.ballX=+ball.x.toFixed(4);p.acc=+acc.toFixed(5);p.state=state;return p;},
  start:function(t0){newGame();introT=0;throwBall(0.05,-0.02,-8.2,0);last=t0;acc=0;},get state(){return state}};
function loop(t){muteSync();if(!FC||!window.__fcManual)frame(t);requestAnimationFrame(loop);}
setupPins(true);newBall();updateHud();if(R3)applyTheme(themeForGame());requestAnimationFrame(loop);
// ================= v21 TV remote (D-pad) =================
// Android forwards DPAD/OK/ENTER/BACK as raw KEYCODEs to __tvKeyCode(type,code,repeat); in a browser the same keys arrive as keydown/keyup.
// Remote mode starts on TV (window.IS_TV) and also switches on with any D-pad/OK key; a touch switches back to the normal phone controls.
var TV={kind:'remote',on:false,isTv:false,foc:null,sig:null,hud:false,chg:null,pw:0,spin:0,okEl:null,okT:0,log:[]};
(function(){var q=/[?&]istv=([01])/.exec(location.search);if(q)window.IS_TV=q[1]==='1';else{try{if(window.AndroidTV&&AndroidTV.isTv)window.IS_TV=!!AndroidTV.isTv();}catch(e){}}TV.isTv=!!window.IS_TV;})();
var TVK={19:'up',20:'down',21:'left',22:'right',23:'ok',66:'ok',160:'ok',4:'back'};
var TVB={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Enter:'ok',' ':'ok',Escape:'back',Backspace:'back',GoBack:'back',BrowserBack:'back'};
var TV_HINT={bowl:'🎮 ◀ ▶ move · ▲ ▼ spin · Hold OK to throw',golf:'🎮 ◀ ▶ ▲ ▼ move target · OK set · Hold OK to putt',title:'Hold OK to throw the ball!'},TV_HINT0=null;
var PAD_HINT={bowl:'🎮 Stick move · ▲ ▼ spin · Hold Ⓐ to throw · Ⓑ back',golf:'🎮 Stick/✚ move target · Ⓐ set · Hold Ⓐ to putt · Ⓑ back',title:'Hold Ⓐ to throw the ball!'};
function tvVis(el){if(!el||el.disabled)return false;var r=el.getBoundingClientRect();if(r.width<2||r.height<2)return false;var s=getComputedStyle(el);return s.visibility!=='hidden'&&s.display!=='none';}
function tvOn(id){var e=$(id);return e&&e.classList.contains('on');}
// the menu layer that has the remote's attention right now (topmost first): [items selector, back action]
function tvLayer(){
  if(tvOn('mswp'))return $('mswp').classList.contains('conf')?{k:'mswc',sel:'#mswyes,#mswno',back:function(){$('mswno').click();},first:'#mswno'}:{k:'msw',sel:'#mswl .pdbgi,#mswx',back:mswClose,first:'#mswl .pdbgi.cur'};
  if(tvOn('gskyp'))return {k:'gsky',sel:'#gskyl .pdbgi,#gskyx',back:function(){ovClose('gskyp');},first:'#gskyl .pdbgi.cur'};
  if(tvOn('gmenu'))return {k:'gmenu',sel:'#gmenu .pdbgi,#gmenux',back:function(){ovClose('gmenu');},first:'#bgbtn2'};
  if(SL.on)return SL.st==='over'?{k:'psover',sel:'#psagain,#psback,#psgame,#psfzbtn,#psbgbtn,#psvoicebtn,#psmute',back:function(){psBack();},first:'#psagain'}:{k:'ps',sel:'#psui .psnone',back:function(){psBack();}};
  if(PD.on)return PD.st==='over'?{k:'pdover',sel:'#pdagain,#pdback,#pdgame',back:function(){pdBack();},first:'#pdagain'}:{k:'pd',sel:'#pdui .pdnone',back:function(){pdBack();}};
  if(tvOn('mpwait'))return {k:'mpwait',sel:'#mpwait button',back:function(){if(MP.myTurn){MP.peek=false;mpUi();}},first:'#mpwclose'};
  if(tvOn('mpmenu'))return {k:'mpmenu',sel:'#mpmenu .mitem,#mpmclose',back:function(){$('mpmclose').click();},first:'#mphostbtn'};
  if(tvOn('mpjoin'))return {k:'mpjoin',sel:'#mpjoin .mpk,#mpjclose',back:function(){$('mpjclose').click();},first:'#mpjoin .mpk[data-k="1"]'};
  if(tvOn('mplobby'))return {k:'mplobby',sel:'#mplobby .mpg,#mpstart,#mplclose',back:function(){$('mplclose').click();},first:MP.isHost?'#mpstart':'#mplclose'};
  if(tvOn('mpover'))return {k:'mpover',sel:'#mpoagain,#mpohome',back:function(){$('mpohome').click();},first:'#mpohome'};
  if(tvOn('picker'))return {k:'picker',sel:'#thgrid .th,#pickdone',back:function(){$('pickdone').click();}};
  if(tvOn('bpicker'))return {k:'bpicker',sel:'#bgrid .bth,#bpdone',back:function(){$('bpdone').click();},first:'#bgrid .bth.sel'};
  if(tvOn('extrasp'))return {k:'extrasp',sel:'#extrasp .xitem,#xback,#xclose',back:function(){$('xback').click();},first:'#hsbtn'};
  if(tvOn('modesp'))return {k:'modesp',sel:'#modesp .mitem,#mclose',back:function(){$('mclose').click();},first:'#modesp .mitem.sel'};
  if(tvOn('ini'))return {k:'ini',sel:'#slots .arr,#inisave',back:function(){$('inisave').click();},first:'#inisave'};
  if(tvOn('golfpacks'))return {k:'golfpacks',sel:'#golfpacks .gpack,#gkclose',back:function(){$('gkclose').click();},first:'#golfpacks .gpack.sel'};
  if(tvOn('golfplayers'))return {k:'golfplayers',sel:'#gplback,#golfplayers .gplay',back:function(){$('gplback').click();},first:'#golfplayers .gplay.sel'};
  if(tvOn('golfpick'))return {k:'golfpick',sel:'#gpback,#gpclose,#golfpick .gcourse,#golfpick .gpick',back:function(){$('gpback').click();},first:'#golfpick .gpick.sel'};
  if(tvOn('hs'))return {k:'hs',sel:'#hs .tab,#hsplay,#hshome',back:function(){$('hshome').click();},first:'#hsplay'};
  if(tvOn('golfover'))return {k:'golfover',sel:'#golfagain,#golfhome',back:function(){$('golfhome').click();}};
  if(tvOn('over'))return {k:'over',sel:'#again,#overhs,#overhome',back:function(){$('overhome').click();}};
  if(tvOn('title'))return {k:'title',sel:'#modesbtn,#playbig,#extrasbtn',back:null};
  if(tvOn('gnextbox'))return {k:'gnext',sel:'#gnext',back:function(){$('home').click();}};
  if(TV.hud)return {k:'hud',sel:MODE==='golf'?'#gctl .round,#btns .round':'#btns .round',back:function(){TV.hud=false;$('home').click();},first:'#home'};
  return null;}
function tvSig(el){if(!el)return null;if(el.id)return '#'+el.id;var s='.'+el.className.split(' ')[0];['data-id','data-i','data-d','data-m','data-p','data-c','data-r'].forEach(function(a){var v=el.getAttribute(a);if(v!=null)s+='['+a+'="'+v+'"]';});return s;}
function tvItems(L){return Array.prototype.filter.call(document.querySelectorAll(L.sel),tvVis);}
function tvSet(el){if(TV.foc&&TV.foc!==el)TV.foc.classList.remove('tvf');TV.foc=el;TV.sig=tvSig(el);if(el){el.classList.add('tvf');if(el.scrollIntoView)try{el.scrollIntoView({block:'nearest'})}catch(e){}}}
// keep the ring on a live element (menus re-render their buttons) and on the current layer
function tvFix(){if(TV.hud&&!document.body.classList.contains('playing'))TV.hud=false;var L=tvLayer();if(!TV.on||!L){if(TV.foc){TV.foc.classList.remove('tvf');TV.foc=null;}TV.lk=L&&L.k;return L;}
  var it=tvItems(L);if(TV.lk!==L.k||!TV.foc||it.indexOf(TV.foc)<0){var el=null;if(TV.lk===L.k&&TV.sig){try{el=document.querySelector(TV.sig);}catch(e){}if(it.indexOf(el)<0)el=null;}
    if(!el&&L.first){var f=document.querySelector(L.first);if(it.indexOf(f)>=0)el=f;}tvSet(el||it[0]||null);}TV.lk=L.k;return L;}
function tvMove(L,dir){var it=tvItems(L),c=TV.foc;if(!c){tvSet(it[0]);return;}if(L.k==='modesp'&&(dir==='up'||dir==='down')){var li=it.filter(function(e){return e.offsetParent!==null;}),ix=li.indexOf(c);if(ix>=0){var nx=li[ix+(dir==='down'?1:-1)];if(nx)tvSet(nx);return;}}   // v25: ▲▼ in Modes walk the list order (also in the 2-column landscape/TV grid)
  var a=c.getBoundingClientRect(),ax=a.left+a.width/2,ay=a.top+a.height/2,best=null,bs=1e9;
  it.forEach(function(el){if(el===c)return;var r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,dx=x-ax,dy=y-ay,f,s;
    if(dir==='up'){f=-dy;s=Math.abs(dx);}else if(dir==='down'){f=dy;s=Math.abs(dx);}else if(dir==='left'){f=-dx;s=Math.abs(dy);}else{f=dx;s=Math.abs(dy);}
    if(f<=4)return;var sc=f+s*2.2;if(sc<bs){bs=sc;best=el;}});if(best)tvSet(best);}
function tvRemote(on){if(TV.on===on)return;TV.on=on;document.body.classList.toggle('remote',on);if(!on){TV.hud=false;TV.chg=null;golf.tvOff=0;if(TV.prevSet){window.__previewSwipe=null;TV.prevSet=false;}window.__tvPow=null;}tvFix();tvHints();}
function tvHints(){document.body.classList.toggle('tvmode',!!TV.on);var h=$('hint'),t=document.querySelector('#title .bottom div[style]');if(!h)return;if(!TV_HINT0)TV_HINT0={h:h.textContent,t:t?t.textContent:''};
  var HT=TV.kind==='pad'?PAD_HINT:TV_HINT;var hv=TV.on?(MODE==='golf'?HT.golf:HT.bowl):TV_HINT0.h;if(h.textContent!==hv)h.textContent=hv;if(t){var tv=TV.on?HT.title:TV_HINT0.t;if(t.textContent!==tv)t.textContent=tv;}}
function tvPlaying(){return document.body.classList.contains('playing')&&!tvLayer();}
// power: rises 0 -> 1 in 1.1 s while OK is held, then sweeps back down and up again (so a long hold never gets stuck at full)
function tvPow(){if(!TV.chg)return 0;if(TV.freeze!=null)return TV.freeze;var u=(performance.now()-TV.chg)/1100%2;return u<=1?u:2-u;}
function tvBowlPrev(){var spd=TV.chg?5.5+tvPow()*5:8;window.__previewSwipe={vx:0,vz:-spd,hook:TV.spin};TV.prevSet=true;}
function tvGame(type,k,rep){if(state!=='aim'){if(type==='down'&&k==='ok')TV.chg=null;return true;}var golfM=MODE==='golf';
  if(type==='down'&&(k==='left'||k==='right')){var s=k==='left'?-1:1;
    if(golfM){var st=Math.min(3,0.6+rep*0.2)*Math.PI/180;tvAimAdd(s*st);}
    else{var stx=Math.min(0.05,0.015+rep*0.004),lim=LHW-BALL_R;ball.x=Math.max(-lim,Math.min(lim,ball.x+s*stx));}}
  else if(type==='down'&&(k==='up'||k==='down')&&golfM){tvAimOff();golf.tvDist=Math.max(0.6,Math.min(7,(golf.tvDist||2.0)+(k==='up'?1:-1)*Math.min(0.35,0.1+rep*0.03)));}
  else if(type==='down'&&(k==='up'||k==='down')){if(!golfM&&!rep){TV.spin=Math.max(-1,Math.min(1,TV.spin+(k==='up'?0.25:-0.25)));tvToast('Spin '+(TV.spin===0?'straight':(TV.spin<0?'↺ ':'↻ ')+Math.abs(TV.spin*4)));}}
  else if(k==='ok'&&type==='down'&&!rep&&golfM&&!(tvAimOff(),golf.tvConf)){audio();TV.tgtOk=true;}
  else if(k==='ok'&&type==='up'&&TV.tgtOk){TV.tgtOk=false;golf.tvConf=true;TV.log.push('target '+golf.tvOff.toFixed(4)+' '+(golf.tvDist||2).toFixed(2));tvToast('🎯 Target set · Hold OK to putt');}
  else if(k==='ok'&&type==='down'&&!rep){audio();TV.chg=performance.now();}
  else if(k==='ok'&&type==='up'&&TV.chg){var p=tvPow();TV.chg=null;window.__tvPow=null;TV.lastP=p;
    if(golfM){var v=0.35+6.15*Math.pow(p,1.5),aa=golf.yaw+tvAimOff();TV.log.push('putt '+aa.toFixed(4)+' '+v.toFixed(3));golf.tvOff=0;golfShoot(aa,v);}
    else{var spd=5.5+p*5;TV.log.push('throw '+ball.x.toFixed(3)+' '+spd.toFixed(3)+' '+TV.spin);throwBall(ball.x,0,-spd,TV.spin);}}
  if(!golfM)tvBowlPrev();return true;}
// golf remote aim = an offset on top of the camera's own direction (the camera keeps easing to the path, as with touch); reset every shot
function tvAimOff(){var k=golf.hole+':'+golf.cur;if(golf.tvKey!==k){golf.tvKey=k;golf.tvOff=0;golf.tvDist=2.0;golf.tvConf=false;}return golf.tvOff||0;}
function tvAimAdd(d){tvAimOff();golf.tvOff=Math.max(-1.4,Math.min(1.4,(golf.tvOff||0)+d));}
var tvTT=0;function tvToast(m){var t=$('vtoast');if(!t)return;t.textContent=m;t.classList.add('on');clearTimeout(tvTT);tvTT=setTimeout(function(){t.classList.remove('on')},900);}
// one remote key. type 'down'|'up', k up/down/left/right/ok/back. Returns false only for BACK on the title screen (the app then exits).
function tvKey(type,k,rep){rep=rep||0;TV.log.push(type+':'+k+(rep?'*'+rep:''));if(PD.on&&!szOv()){var pk=pdKey(type,k,rep);if(pk!==null)return pk;}if(SL.on&&!szOv()){var sk=psKey(type,k,rep);if(sk!==null)return sk;}if(!TV.on){if(k==='back'){if(type!=='down'||rep)return true;var L0=tvLayer();if(L0){if(!L0.back)return false;L0.back();return true;}if(document.body.classList.contains('playing')){$('home').click();return true;}return false;}tvRemote(true);if(type==='down'){TV.swallow=k;return true;}}
  if(TV.swallow){if(type==='up'&&TV.swallow===k){TV.swallow=null;return true;}if(type==='down'&&rep&&TV.swallow===k)return true;TV.swallow=null;}
  var L=tvFix();
  if(!L){ // in play
    if(k==='back'){if(type==='down'&&!rep){TV.chg=null;TV.hud=true;tvFix();tvToast('Back again = Home 🏠');}return true;}
    if(!tvPlaying())return true;return tvGame(type,k,rep);}
  if(k==='back'){if(type!=='down'||rep)return true;if(!L.back)return false;L.back();setTimeout(tvFix,0);return true;}
  if(k==='ok'){var el=TV.foc;if(!el)return true;
    if(el.id==='voice2'){ // mic: OK = voice on/off, long-press OK (0.5 s) = replay the last line, same timing as the touch button
      if(type==='down'&&!rep){TV.okEl=el;TV.okT=performance.now();el.classList.add('holding');}
      else if(type==='up'&&TV.okEl===el){var held=performance.now()-TV.okT;TV.okEl=null;el.classList.remove('holding');if(held<400){if(!VOICE_ALL&&!vExempt())voiceToast(VOICE_LOCK_MSG);else{setVoice(!voiceOn);voiceToast();}}else if(held>=500)replayVoice();}return true;}
    if(type==='up'&&TV.okEl===el){TV.okEl=null;audio();el.click();setTimeout(tvFix,0);}else if(type==='down'&&!rep)TV.okEl=el;return true;}
  if(type!=='down')return true;
  if(L.k==='hud'&&(k==='up'||k==='down')){var gc=TV.foc&&TV.foc.parentNode&&TV.foc.parentNode.id==='gctl'?[].slice.call(document.querySelectorAll('#gctl .round')):null;   // v24: ▲ ▼ walk the golf button column
    if(gc){var gi=gc.indexOf(TV.foc)+(k==='up'?-1:1);if(gi>=0&&gi<gc.length){tvSet(gc[gi]);return true;}}TV.hud=false;tvFix();return true;}
  tvMove(L,k);return true;}
window.__tvKeyCode=function(type,code,rep,pad){if(pad&&PADK[code]&&code!==4)return window.__padKey(type,code,rep);var k=TVK[code];if(!k)return false;if(TV.kind!=='remote'){TV.kind='remote';}return tvKey(type==='keyup'||type==='up'?'up':'down',k,rep);};
window.__tvKey=tvKey;window.__TV=TV;
addEventListener('keydown',function(e){var k=TVB[e.key];if(!k)return;if(TV.kind!=='remote')TV.kind='remote';e.preventDefault();var r=tvKey('down',k,e.repeat?1:0);if(r===false&&window.__tvExit)window.__tvExit();},true);
addEventListener('keyup',function(e){var k=TVB[e.key];if(!k)return;e.preventDefault();tvKey('up',k,0);},true);
['touchstart','pointerdown'].forEach(function(ev){addEventListener(ev,function(e){if(!TV.on)return;if(ev==='pointerdown'&&e.pointerType!=='touch')return;tvRemote(false);},{capture:true,passive:true});});
(function(){var pw=document.createElement('div');pw.id='tvpow';pw.innerHTML='<div class="pt" id="tvpowt">POWER</div><div class="pb"><i></i></div><div class="ps" id="tvspin"></div>';document.body.appendChild(pw);var bar=pw.querySelector('i'),sp=pw.querySelector('.ps'),lastS='';
  var padLast=0;function tick(tt){requestAnimationFrame(tick);var pdt=padLast?Math.min(0.1,(tt-padLast)/1000):0;padLast=tt;padTick(pdt);if(!TV.on)return;var showP=tvPlaying()&&state==='aim';pw.classList.toggle('on',showP);
    if(TV.chg){var p=tvPow();bar.style.height=(p*100).toFixed(1)+'%';if(MODE==='golf')window.__tvPow=0.35+6.15*Math.pow(p,1.5);}else{bar.style.height='0%';window.__tvPow=null;}
    var pt=TV.kind==='pad'?'Hold Ⓐ':'Hold OK';if(TV.ptl!==pt){TV.ptl=pt;$('tvpowt').innerHTML='POWER<br><small>'+pt+'</small>';}var s=MODE==='golf'?'':'Spin '+(TV.spin===0?'—':(TV.spin<0?'↺':'↻')+Math.abs(TV.spin*4));if(s!==lastS){sp.textContent=s;lastS=s;}
    if(showP&&MODE!=='golf')tvBowlPrev();tvFix();tvHints();}
  requestAnimationFrame(tick);})();
if(TV.isTv){tvRemote(true);}
// ================= v21 gamepad (Bluetooth / USB controllers) =================
// Android forwards controller buttons as KEYCODEs to __padKey(type,code,repeat) and stick/hat/trigger axes to __padAxes(x,y,hatX,hatY,lt,rt);
// the web Gamepad API is polled as a fallback (only when the app is not already forwarding controller input).
// Mapping: stick/D-pad = aim or move the menu focus, A (or RT) hold = power, release = throw/putt, B = back, Start/Select = menu/home,
// X = voice on/off, Y = replay the last voice line, L1/R1 = fine aim nudge.
var PADK={96:'a',97:'b',99:'x',100:'y',108:'start',109:'select',102:'l1',103:'r1',104:'l2',105:'r2',19:'up',20:'down',21:'left',22:'right',23:'a',66:'a'};
var PAD={hatN:{},ax:{x:0,y:0},hat:{x:0,y:0},lt:0,rt:0,rtOn:false,last:0,native:0,dir:null,dirT:0,dirN:0,spinLatch:false,dkey:{},hatT:{},web:{},log:[],DZ:0.25};
function padActivate(){if(TV.kind!=='pad'){TV.kind='pad';tvHints(true);}if(!TV.on){tvRemote(true);return true;}return false;}
function padBtn(type,b,rep){rep=rep||0;PAD.last=performance.now();PAD.log.push(type+':'+b+(rep?'*'+rep:''));
  if(SL.on&&SL.st!=='over'&&!szOv()){var mk=b==='a'||b==='r2'?'ok':(b==='b'||b==='select')?'back':(b==='up'||b==='down'||b==='left'||b==='right')?b:b==='start'?'ok':null;if(mk)psKey(type==='down'||type==='keydown'?'down':'up',mk,rep);return true;}
  if(PD.on&&PD.st!=='over'&&!szOv()){if(type==='down'&&!rep){if(PD.pick){var pk2=b==='a'||b==='start'?'ok':(b==='b'||b==='select')?'back':(b==='up'||b==='down'||b==='left'||b==='right')?b:null;if(pk2)pdKey('down',pk2,0);}else if(b==='b'||b==='select')pdBack();else if(b==='y')pdMuteToggle();else if(b==='right'||b==='left'||b==='down')pdKey('down',b,0);else if(b==='a'&&(PD.tvMute||PD.tvBg))pdKey('down','ok',0);else if(b==='a'||b==='r2'||b==='x'||b==='up'||b==='start')pdHop();}return true;}
  if(padActivate()&&type==='down'&&b!=='b'){TV.swallow=b==='a'||b==='r2'?'ok':b;return true;}
  if(TV.swallow&&(b===TV.swallow||(TV.swallow==='ok'&&(b==='a'||b==='r2')))){if(type==='up')TV.swallow=null;return true;}
  if(b==='a'||b==='r2')return tvKey(type,'ok',rep);
  if(b==='up'||b==='down'||b==='left'||b==='right')return tvKey(type,b,rep);
  if(type!=='down'||rep)return true;
  if(b==='b'){tvKey('down','back',0);return true;} // B never closes the app (only the system BACK key does, from the title screen)
  if(b==='l2'){if(MODE==='golf'&&tvPlaying())golfViewCycle();return true;}
  if(b==='x'){setVoice(!voiceOn);voiceToast();return true;}
  if(b==='y'){if(voiceOn)voiceToast('🔁 Replay');replayVoice();return true;}
  if(b==='start'||b==='select'){var L=tvLayer();TV.chg=null;
    if(!L){TV.hud=true;tvFix();tvToast('Start again = Home 🏠');return true;}
    if(L.k==='title')return true;if(L.k==='picker'||L.k==='bpicker'||L.k==='ini'){L.back();return true;}
    TV.hud=false;$('home').click();show('title');setTimeout(tvFix,0);return true;}
  if(b==='l1'||b==='r1'){var s=b==='l1'?-1:1;if(tvPlaying()&&state==='aim'){if(MODE==='golf')tvAimAdd(s*0.25*Math.PI/180);else{var lim=LHW-BALL_R;ball.x=Math.max(-lim,Math.min(lim,ball.x+s*0.005));}}
    else{var L2=tvFix();if(L2)tvMove(L2,s<0?'left':'right');}return true;}
  return true;}
window.__padKey=function(type,code,rep){var b=PADK[code];if(!b)return false;PAD.native=performance.now();if(code>=19&&code<=22&&type!=='keyup'&&type!=='up')PAD.dkey[b]=PAD.native;return padBtn(type==='keyup'||type==='up'?'up':'down',b,rep);};
// hat (D-pad reported as an axis): turned into D-pad presses; ignored if the same direction also arrived as a D-pad key just now
function padHat(axis,v){var o=PAD.hat[axis],n=v>0.5?1:v<-0.5?-1:0;if(n===o)return;PAD.hat[axis]=n;var now=performance.now();
  function nm(a,s){return a==='x'?(s<0?'left':'right'):(s<0?'up':'down');}
  if(o){var d0=nm(axis,o);if(PAD.hatT[d0]){PAD.hatT[d0]=0;padBtn('up',d0,0);}}
  if(n){var d=nm(axis,n);if(PAD.dkey[d]&&now-PAD.dkey[d]<200)return;PAD.hatT[d]=now;PAD.hatN[d]=0;padBtn('down',d,0);}}
window.__padAxes=function(x,y,hx,hy,lt,rt){PAD.native=performance.now();padAxes(x,y,hx,hy,lt,rt);return true;};
function padAxes(x,y,hx,hy,lt,rt){var mv=Math.abs(x)>PAD.DZ||Math.abs(y)>PAD.DZ||Math.abs(hx)>0.5||Math.abs(hy)>0.5||rt>0.5||lt>0.5;
  if(mv){PAD.last=performance.now();if(padActivate()){PAD.ax={x:0,y:0};PAD.armed=false;return;}}
  PAD.ax={x:x,y:y};padHat('x',hx);padHat('y',hy);padStick(x,y);PAD.lt=lt;PAD.rt=rt;
  if(rt>0.5&&!PAD.rtOn){PAD.rtOn=true;padBtn('down','r2',0);}else if(rt<0.3&&PAD.rtOn){PAD.rtOn=false;padBtn('up','r2',0);}}
// called every frame: analog aim in play (rate grows with stick tilt past the dead zone), repeat-stepping in menus, Gamepad API fallback
// stick edges are handled as they arrive (a quick flick is never missed): spin steps in bowling, first menu step; held = repeat in padTick
function padStick(x,y){if(!TV.on||TV.kind!=='pad')return;if(tvPlaying()){PAD.dir=null;if(state==='aim'&&MODE!=='golf'){if(!PAD.spinLatch&&Math.abs(y)>0.6&&Math.abs(y)>Math.abs(x)){PAD.spinLatch=true;tvGame('down',y<0?'up':'down',0);}else if(Math.abs(y)<0.3)PAD.spinLatch=false;}return;}
  var d=Math.max(Math.abs(x),Math.abs(y))<0.5?null:(Math.abs(x)>Math.abs(y)?(x<0?'left':'right'):(y<0?'up':'down'));if(d!==PAD.dir){PAD.dir=d;PAD.dirN=0;PAD.dirT=performance.now();if(d){var L=tvFix();if(L)tvMove(L,d);}}}
function padDZ(v){var a=Math.abs(v);if(a<=PAD.DZ)return 0;var u=(a-PAD.DZ)/(1-PAD.DZ);return (v<0?-1:1)*u*u;}
function padTick(dt){padWeb();if(!TV.on||TV.kind!=='pad')return;var hnow=performance.now();for(var hd in PAD.hatT){var h0=PAD.hatT[hd];if(!h0)continue;var hn=PAD.hatN[hd]||0;if(hnow-h0>(hn?150:450)){PAD.hatT[hd]=hnow;PAD.hatN[hd]=hn+1;padBtn('down',hd,hn+1);}}var x=PAD.ax.x,y=PAD.ax.y,ax=padDZ(x),ay=padDZ(y);
  if(tvPlaying()){PAD.dir=null;if(state==='aim'){if(ax){if(MODE==='golf')tvAimAdd(ax*(50*Math.PI/180)*dt);else{var lim=LHW-BALL_R;ball.x=Math.max(-lim,Math.min(lim,ball.x+ax*0.55*dt));}}
}return;}
  var d=PAD.dir,now=performance.now();
  if(d&&now-PAD.dirT>(PAD.dirN?170:450)){PAD.dirT=now;PAD.dirN++;var L2=tvFix();if(L2)tvMove(L2,d);}}
var PADW={0:'a',1:'b',2:'x',3:'y',4:'l1',5:'r1',6:'l2',7:'r2',8:'select',9:'start',12:'up',13:'down',14:'left',15:'right'};
function padWeb(){if(!navigator.getGamepads)return;if(performance.now()-PAD.native<3000)return;var gp=null;try{var a=navigator.getGamepads();for(var i=0;a&&i<a.length;i++)if(a[i]&&a[i].connected){gp=a[i];break;}}catch(e){return;}if(!gp)return;
  for(var k in PADW){var bt=gp.buttons[k];if(!bt)continue;var p=k==='6'||k==='7'?bt.value>0.5:bt.pressed,was=!!PAD.web[k];if(p!==was){PAD.web[k]=p;padBtn(p?'down':'up',PADW[k],0);}}
  var x=gp.axes[0]||0,y=gp.axes[1]||0;if(Math.abs(x)>PAD.DZ||Math.abs(y)>PAD.DZ){PAD.last=performance.now();padActivate();}if(x!==PAD.ax.x||y!==PAD.ax.y){PAD.ax={x:x,y:y};padStick(x,y);}}
window.__PAD=PAD;
//---------------------------------------------------------------------
//
// QR Code Generator for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//  http://www.opensource.org/licenses/mit-license.php
//
// The word 'QR Code' is registered trademark of
// DENSO WAVE INCORPORATED
//  http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------
// v23: bundled QR Code Generator for JavaScript 1.4.4 (Kazuhiko Arase, MIT licence, see header above) - draws the party QR code offline
var QR=(function(){
var qrcode = function() {

  //---------------------------------------------------------------------
  // qrcode
  //---------------------------------------------------------------------

  /**
   * qrcode
   * @param typeNumber 1 to 40
   * @param errorCorrectionLevel 'L','M','Q','H'
   */
  var qrcode = function(typeNumber, errorCorrectionLevel) {

    var PAD0 = 0xEC;
    var PAD1 = 0x11;

    var _typeNumber = typeNumber;
    var _errorCorrectionLevel = QRErrorCorrectionLevel[errorCorrectionLevel];
    var _modules = null;
    var _moduleCount = 0;
    var _dataCache = null;
    var _dataList = [];

    var _this = {};

    var makeImpl = function(test, maskPattern) {

      _moduleCount = _typeNumber * 4 + 17;
      _modules = function(moduleCount) {
        var modules = new Array(moduleCount);
        for (var row = 0; row < moduleCount; row += 1) {
          modules[row] = new Array(moduleCount);
          for (var col = 0; col < moduleCount; col += 1) {
            modules[row][col] = null;
          }
        }
        return modules;
      }(_moduleCount);

      setupPositionProbePattern(0, 0);
      setupPositionProbePattern(_moduleCount - 7, 0);
      setupPositionProbePattern(0, _moduleCount - 7);
      setupPositionAdjustPattern();
      setupTimingPattern();
      setupTypeInfo(test, maskPattern);

      if (_typeNumber >= 7) {
        setupTypeNumber(test);
      }

      if (_dataCache == null) {
        _dataCache = createData(_typeNumber, _errorCorrectionLevel, _dataList);
      }

      mapData(_dataCache, maskPattern);
    };

    var setupPositionProbePattern = function(row, col) {

      for (var r = -1; r <= 7; r += 1) {

        if (row + r <= -1 || _moduleCount <= row + r) continue;

        for (var c = -1; c <= 7; c += 1) {

          if (col + c <= -1 || _moduleCount <= col + c) continue;

          if ( (0 <= r && r <= 6 && (c == 0 || c == 6) )
              || (0 <= c && c <= 6 && (r == 0 || r == 6) )
              || (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
            _modules[row + r][col + c] = true;
          } else {
            _modules[row + r][col + c] = false;
          }
        }
      }
    };

    var getBestMaskPattern = function() {

      var minLostPoint = 0;
      var pattern = 0;

      for (var i = 0; i < 8; i += 1) {

        makeImpl(true, i);

        var lostPoint = QRUtil.getLostPoint(_this);

        if (i == 0 || minLostPoint > lostPoint) {
          minLostPoint = lostPoint;
          pattern = i;
        }
      }

      return pattern;
    };

    var setupTimingPattern = function() {

      for (var r = 8; r < _moduleCount - 8; r += 1) {
        if (_modules[r][6] != null) {
          continue;
        }
        _modules[r][6] = (r % 2 == 0);
      }

      for (var c = 8; c < _moduleCount - 8; c += 1) {
        if (_modules[6][c] != null) {
          continue;
        }
        _modules[6][c] = (c % 2 == 0);
      }
    };

    var setupPositionAdjustPattern = function() {

      var pos = QRUtil.getPatternPosition(_typeNumber);

      for (var i = 0; i < pos.length; i += 1) {

        for (var j = 0; j < pos.length; j += 1) {

          var row = pos[i];
          var col = pos[j];

          if (_modules[row][col] != null) {
            continue;
          }

          for (var r = -2; r <= 2; r += 1) {

            for (var c = -2; c <= 2; c += 1) {

              if (r == -2 || r == 2 || c == -2 || c == 2
                  || (r == 0 && c == 0) ) {
                _modules[row + r][col + c] = true;
              } else {
                _modules[row + r][col + c] = false;
              }
            }
          }
        }
      }
    };

    var setupTypeNumber = function(test) {

      var bits = QRUtil.getBCHTypeNumber(_typeNumber);

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod;
      }

      for (var i = 0; i < 18; i += 1) {
        var mod = (!test && ( (bits >> i) & 1) == 1);
        _modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod;
      }
    };

    var setupTypeInfo = function(test, maskPattern) {

      var data = (_errorCorrectionLevel << 3) | maskPattern;
      var bits = QRUtil.getBCHTypeInfo(data);

      // vertical
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 6) {
          _modules[i][8] = mod;
        } else if (i < 8) {
          _modules[i + 1][8] = mod;
        } else {
          _modules[_moduleCount - 15 + i][8] = mod;
        }
      }

      // horizontal
      for (var i = 0; i < 15; i += 1) {

        var mod = (!test && ( (bits >> i) & 1) == 1);

        if (i < 8) {
          _modules[8][_moduleCount - i - 1] = mod;
        } else if (i < 9) {
          _modules[8][15 - i - 1 + 1] = mod;
        } else {
          _modules[8][15 - i - 1] = mod;
        }
      }

      // fixed module
      _modules[_moduleCount - 8][8] = (!test);
    };

    var mapData = function(data, maskPattern) {

      var inc = -1;
      var row = _moduleCount - 1;
      var bitIndex = 7;
      var byteIndex = 0;
      var maskFunc = QRUtil.getMaskFunction(maskPattern);

      for (var col = _moduleCount - 1; col > 0; col -= 2) {

        if (col == 6) col -= 1;

        while (true) {

          for (var c = 0; c < 2; c += 1) {

            if (_modules[row][col - c] == null) {

              var dark = false;

              if (byteIndex < data.length) {
                dark = ( ( (data[byteIndex] >>> bitIndex) & 1) == 1);
              }

              var mask = maskFunc(row, col - c);

              if (mask) {
                dark = !dark;
              }

              _modules[row][col - c] = dark;
              bitIndex -= 1;

              if (bitIndex == -1) {
                byteIndex += 1;
                bitIndex = 7;
              }
            }
          }

          row += inc;

          if (row < 0 || _moduleCount <= row) {
            row -= inc;
            inc = -inc;
            break;
          }
        }
      }
    };

    var createBytes = function(buffer, rsBlocks) {

      var offset = 0;

      var maxDcCount = 0;
      var maxEcCount = 0;

      var dcdata = new Array(rsBlocks.length);
      var ecdata = new Array(rsBlocks.length);

      for (var r = 0; r < rsBlocks.length; r += 1) {

        var dcCount = rsBlocks[r].dataCount;
        var ecCount = rsBlocks[r].totalCount - dcCount;

        maxDcCount = Math.max(maxDcCount, dcCount);
        maxEcCount = Math.max(maxEcCount, ecCount);

        dcdata[r] = new Array(dcCount);

        for (var i = 0; i < dcdata[r].length; i += 1) {
          dcdata[r][i] = 0xff & buffer.getBuffer()[i + offset];
        }
        offset += dcCount;

        var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
        var rawPoly = qrPolynomial(dcdata[r], rsPoly.getLength() - 1);

        var modPoly = rawPoly.mod(rsPoly);
        ecdata[r] = new Array(rsPoly.getLength() - 1);
        for (var i = 0; i < ecdata[r].length; i += 1) {
          var modIndex = i + modPoly.getLength() - ecdata[r].length;
          ecdata[r][i] = (modIndex >= 0)? modPoly.getAt(modIndex) : 0;
        }
      }

      var totalCodeCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalCodeCount += rsBlocks[i].totalCount;
      }

      var data = new Array(totalCodeCount);
      var index = 0;

      for (var i = 0; i < maxDcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < dcdata[r].length) {
            data[index] = dcdata[r][i];
            index += 1;
          }
        }
      }

      for (var i = 0; i < maxEcCount; i += 1) {
        for (var r = 0; r < rsBlocks.length; r += 1) {
          if (i < ecdata[r].length) {
            data[index] = ecdata[r][i];
            index += 1;
          }
        }
      }

      return data;
    };

    var createData = function(typeNumber, errorCorrectionLevel, dataList) {

      var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectionLevel);

      var buffer = qrBitBuffer();

      for (var i = 0; i < dataList.length; i += 1) {
        var data = dataList[i];
        buffer.put(data.getMode(), 4);
        buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
        data.write(buffer);
      }

      // calc num max data.
      var totalDataCount = 0;
      for (var i = 0; i < rsBlocks.length; i += 1) {
        totalDataCount += rsBlocks[i].dataCount;
      }

      if (buffer.getLengthInBits() > totalDataCount * 8) {
        throw 'code length overflow. ('
          + buffer.getLengthInBits()
          + '>'
          + totalDataCount * 8
          + ')';
      }

      // end code
      if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
        buffer.put(0, 4);
      }

      // padding
      while (buffer.getLengthInBits() % 8 != 0) {
        buffer.putBit(false);
      }

      // padding
      while (true) {

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD0, 8);

        if (buffer.getLengthInBits() >= totalDataCount * 8) {
          break;
        }
        buffer.put(PAD1, 8);
      }

      return createBytes(buffer, rsBlocks);
    };

    _this.addData = function(data, mode) {

      mode = mode || 'Byte';

      var newData = null;

      switch(mode) {
      case 'Numeric' :
        newData = qrNumber(data);
        break;
      case 'Alphanumeric' :
        newData = qrAlphaNum(data);
        break;
      case 'Byte' :
        newData = qr8BitByte(data);
        break;
      case 'Kanji' :
        newData = qrKanji(data);
        break;
      default :
        throw 'mode:' + mode;
      }

      _dataList.push(newData);
      _dataCache = null;
    };

    _this.isDark = function(row, col) {
      if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) {
        throw row + ',' + col;
      }
      return _modules[row][col];
    };

    _this.getModuleCount = function() {
      return _moduleCount;
    };

    _this.make = function() {
      if (_typeNumber < 1) {
        var typeNumber = 1;

        for (; typeNumber < 40; typeNumber++) {
          var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, _errorCorrectionLevel);
          var buffer = qrBitBuffer();

          for (var i = 0; i < _dataList.length; i++) {
            var data = _dataList[i];
            buffer.put(data.getMode(), 4);
            buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber) );
            data.write(buffer);
          }

          var totalDataCount = 0;
          for (var i = 0; i < rsBlocks.length; i++) {
            totalDataCount += rsBlocks[i].dataCount;
          }

          if (buffer.getLengthInBits() <= totalDataCount * 8) {
            break;
          }
        }

        _typeNumber = typeNumber;
      }

      makeImpl(false, getBestMaskPattern() );
    };

    _this.createTableTag = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var qrHtml = '';

      qrHtml += '<table style="';
      qrHtml += ' border-width: 0px; border-style: none;';
      qrHtml += ' border-collapse: collapse;';
      qrHtml += ' padding: 0px; margin: ' + margin + 'px;';
      qrHtml += '">';
      qrHtml += '<tbody>';

      for (var r = 0; r < _this.getModuleCount(); r += 1) {

        qrHtml += '<tr>';

        for (var c = 0; c < _this.getModuleCount(); c += 1) {
          qrHtml += '<td style="';
          qrHtml += ' border-width: 0px; border-style: none;';
          qrHtml += ' border-collapse: collapse;';
          qrHtml += ' padding: 0px; margin: 0px;';
          qrHtml += ' width: ' + cellSize + 'px;';
          qrHtml += ' height: ' + cellSize + 'px;';
          qrHtml += ' background-color: ';
          qrHtml += _this.isDark(r, c)? '#000000' : '#ffffff';
          qrHtml += ';';
          qrHtml += '"/>';
        }

        qrHtml += '</tr>';
      }

      qrHtml += '</tbody>';
      qrHtml += '</table>';

      return qrHtml;
    };

    _this.createSvgTag = function(cellSize, margin, alt, title) {

      var opts = {};
      if (typeof arguments[0] == 'object') {
        // Called by options.
        opts = arguments[0];
        // overwrite cellSize and margin.
        cellSize = opts.cellSize;
        margin = opts.margin;
        alt = opts.alt;
        title = opts.title;
      }

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      // Compose alt property surrogate
      alt = (typeof alt === 'string') ? {text: alt} : alt || {};
      alt.text = alt.text || null;
      alt.id = (alt.text) ? alt.id || 'qrcode-description' : null;

      // Compose title property surrogate
      title = (typeof title === 'string') ? {text: title} : title || {};
      title.text = title.text || null;
      title.id = (title.text) ? title.id || 'qrcode-title' : null;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var c, mc, r, mr, qrSvg='', rect;

      rect = 'l' + cellSize + ',0 0,' + cellSize +
        ' -' + cellSize + ',0 0,-' + cellSize + 'z ';

      qrSvg += '<svg version="1.1" xmlns="http://www.w3.org/2000/svg"';
      qrSvg += !opts.scalable ? ' width="' + size + 'px" height="' + size + 'px"' : '';
      qrSvg += ' viewBox="0 0 ' + size + ' ' + size + '" ';
      qrSvg += ' preserveAspectRatio="xMinYMin meet"';
      qrSvg += (title.text || alt.text) ? ' role="img" aria-labelledby="' +
          escapeXml([title.id, alt.id].join(' ').trim() ) + '"' : '';
      qrSvg += '>';
      qrSvg += (title.text) ? '<title id="' + escapeXml(title.id) + '">' +
          escapeXml(title.text) + '</title>' : '';
      qrSvg += (alt.text) ? '<description id="' + escapeXml(alt.id) + '">' +
          escapeXml(alt.text) + '</description>' : '';
      qrSvg += '<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>';
      qrSvg += '<path d="';

      for (r = 0; r < _this.getModuleCount(); r += 1) {
        mr = r * cellSize + margin;
        for (c = 0; c < _this.getModuleCount(); c += 1) {
          if (_this.isDark(r, c) ) {
            mc = c*cellSize+margin;
            qrSvg += 'M' + mc + ',' + mr + rect;
          }
        }
      }

      qrSvg += '" stroke="transparent" fill="black"/>';
      qrSvg += '</svg>';

      return qrSvg;
    };

    _this.createDataURL = function(cellSize, margin) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      return createDataURL(size, size, function(x, y) {
        if (min <= x && x < max && min <= y && y < max) {
          var c = Math.floor( (x - min) / cellSize);
          var r = Math.floor( (y - min) / cellSize);
          return _this.isDark(r, c)? 0 : 1;
        } else {
          return 1;
        }
      } );
    };

    _this.createImgTag = function(cellSize, margin, alt) {

      cellSize = cellSize || 2;
      margin = (typeof margin == 'undefined')? cellSize * 4 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;

      var img = '';
      img += '<img';
      img += '\u0020src="';
      img += _this.createDataURL(cellSize, margin);
      img += '"';
      img += '\u0020width="';
      img += size;
      img += '"';
      img += '\u0020height="';
      img += size;
      img += '"';
      if (alt) {
        img += '\u0020alt="';
        img += escapeXml(alt);
        img += '"';
      }
      img += '/>';

      return img;
    };

    var escapeXml = function(s) {
      var escaped = '';
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charAt(i);
        switch(c) {
        case '<': escaped += '&lt;'; break;
        case '>': escaped += '&gt;'; break;
        case '&': escaped += '&amp;'; break;
        case '"': escaped += '&quot;'; break;
        default : escaped += c; break;
        }
      }
      return escaped;
    };

    var _createHalfASCII = function(margin) {
      var cellSize = 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r1, r2, p;

      var blocks = {
        '██': '█',
        '█ ': '▀',
        ' █': '▄',
        '  ': ' '
      };

      var blocksLastLineNoMargin = {
        '██': '▀',
        '█ ': '▀',
        ' █': ' ',
        '  ': ' '
      };

      var ascii = '';
      for (y = 0; y < size; y += 2) {
        r1 = Math.floor((y - min) / cellSize);
        r2 = Math.floor((y + 1 - min) / cellSize);
        for (x = 0; x < size; x += 1) {
          p = '█';

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r1, Math.floor((x - min) / cellSize))) {
            p = ' ';
          }

          if (min <= x && x < max && min <= y+1 && y+1 < max && _this.isDark(r2, Math.floor((x - min) / cellSize))) {
            p += ' ';
          }
          else {
            p += '█';
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          ascii += (margin < 1 && y+1 >= max) ? blocksLastLineNoMargin[p] : blocks[p];
        }

        ascii += '\n';
      }

      if (size % 2 && margin > 0) {
        return ascii.substring(0, ascii.length - size - 1) + Array(size+1).join('▀');
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.createASCII = function(cellSize, margin) {
      cellSize = cellSize || 1;

      if (cellSize < 2) {
        return _createHalfASCII(margin);
      }

      cellSize -= 1;
      margin = (typeof margin == 'undefined')? cellSize * 2 : margin;

      var size = _this.getModuleCount() * cellSize + margin * 2;
      var min = margin;
      var max = size - margin;

      var y, x, r, p;

      var white = Array(cellSize+1).join('██');
      var black = Array(cellSize+1).join('  ');

      var ascii = '';
      var line = '';
      for (y = 0; y < size; y += 1) {
        r = Math.floor( (y - min) / cellSize);
        line = '';
        for (x = 0; x < size; x += 1) {
          p = 1;

          if (min <= x && x < max && min <= y && y < max && _this.isDark(r, Math.floor((x - min) / cellSize))) {
            p = 0;
          }

          // Output 2 characters per pixel, to create full square. 1 character per pixels gives only half width of square.
          line += p ? white : black;
        }

        for (r = 0; r < cellSize; r += 1) {
          ascii += line + '\n';
        }
      }

      return ascii.substring(0, ascii.length-1);
    };

    _this.renderTo2dContext = function(context, cellSize) {
      cellSize = cellSize || 2;
      var length = _this.getModuleCount();
      for (var row = 0; row < length; row++) {
        for (var col = 0; col < length; col++) {
          context.fillStyle = _this.isDark(row, col) ? 'black' : 'white';
          context.fillRect(row * cellSize, col * cellSize, cellSize, cellSize);
        }
      }
    }

    return _this;
  };

  //---------------------------------------------------------------------
  // qrcode.stringToBytes
  //---------------------------------------------------------------------

  qrcode.stringToBytesFuncs = {
    'default' : function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        bytes.push(c & 0xff);
      }
      return bytes;
    }
  };

  qrcode.stringToBytes = qrcode.stringToBytesFuncs['default'];

  //---------------------------------------------------------------------
  // qrcode.createStringToBytes
  //---------------------------------------------------------------------

  /**
   * @param unicodeData base64 string of byte array.
   * [16bit Unicode],[16bit Bytes], ...
   * @param numChars
   */
  qrcode.createStringToBytes = function(unicodeData, numChars) {

    // create conversion map.

    var unicodeMap = function() {

      var bin = base64DecodeInputStream(unicodeData);
      var read = function() {
        var b = bin.read();
        if (b == -1) throw 'eof';
        return b;
      };

      var count = 0;
      var unicodeMap = {};
      while (true) {
        var b0 = bin.read();
        if (b0 == -1) break;
        var b1 = read();
        var b2 = read();
        var b3 = read();
        var k = String.fromCharCode( (b0 << 8) | b1);
        var v = (b2 << 8) | b3;
        unicodeMap[k] = v;
        count += 1;
      }
      if (count != numChars) {
        throw count + ' != ' + numChars;
      }

      return unicodeMap;
    }();

    var unknownChar = '?'.charCodeAt(0);

    return function(s) {
      var bytes = [];
      for (var i = 0; i < s.length; i += 1) {
        var c = s.charCodeAt(i);
        if (c < 128) {
          bytes.push(c);
        } else {
          var b = unicodeMap[s.charAt(i)];
          if (typeof b == 'number') {
            if ( (b & 0xff) == b) {
              // 1byte
              bytes.push(b);
            } else {
              // 2bytes
              bytes.push(b >>> 8);
              bytes.push(b & 0xff);
            }
          } else {
            bytes.push(unknownChar);
          }
        }
      }
      return bytes;
    };
  };

  //---------------------------------------------------------------------
  // QRMode
  //---------------------------------------------------------------------

  var QRMode = {
    MODE_NUMBER :    1 << 0,
    MODE_ALPHA_NUM : 1 << 1,
    MODE_8BIT_BYTE : 1 << 2,
    MODE_KANJI :     1 << 3
  };

  //---------------------------------------------------------------------
  // QRErrorCorrectionLevel
  //---------------------------------------------------------------------

  var QRErrorCorrectionLevel = {
    L : 1,
    M : 0,
    Q : 3,
    H : 2
  };

  //---------------------------------------------------------------------
  // QRMaskPattern
  //---------------------------------------------------------------------

  var QRMaskPattern = {
    PATTERN000 : 0,
    PATTERN001 : 1,
    PATTERN010 : 2,
    PATTERN011 : 3,
    PATTERN100 : 4,
    PATTERN101 : 5,
    PATTERN110 : 6,
    PATTERN111 : 7
  };

  //---------------------------------------------------------------------
  // QRUtil
  //---------------------------------------------------------------------

  var QRUtil = function() {

    var PATTERN_POSITION_TABLE = [
      [],
      [6, 18],
      [6, 22],
      [6, 26],
      [6, 30],
      [6, 34],
      [6, 22, 38],
      [6, 24, 42],
      [6, 26, 46],
      [6, 28, 50],
      [6, 30, 54],
      [6, 32, 58],
      [6, 34, 62],
      [6, 26, 46, 66],
      [6, 26, 48, 70],
      [6, 26, 50, 74],
      [6, 30, 54, 78],
      [6, 30, 56, 82],
      [6, 30, 58, 86],
      [6, 34, 62, 90],
      [6, 28, 50, 72, 94],
      [6, 26, 50, 74, 98],
      [6, 30, 54, 78, 102],
      [6, 28, 54, 80, 106],
      [6, 32, 58, 84, 110],
      [6, 30, 58, 86, 114],
      [6, 34, 62, 90, 118],
      [6, 26, 50, 74, 98, 122],
      [6, 30, 54, 78, 102, 126],
      [6, 26, 52, 78, 104, 130],
      [6, 30, 56, 82, 108, 134],
      [6, 34, 60, 86, 112, 138],
      [6, 30, 58, 86, 114, 142],
      [6, 34, 62, 90, 118, 146],
      [6, 30, 54, 78, 102, 126, 150],
      [6, 24, 50, 76, 102, 128, 154],
      [6, 28, 54, 80, 106, 132, 158],
      [6, 32, 58, 84, 110, 136, 162],
      [6, 26, 54, 82, 110, 138, 166],
      [6, 30, 58, 86, 114, 142, 170]
    ];
    var G15 = (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0);
    var G18 = (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0);
    var G15_MASK = (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1);

    var _this = {};

    var getBCHDigit = function(data) {
      var digit = 0;
      while (data != 0) {
        digit += 1;
        data >>>= 1;
      }
      return digit;
    };

    _this.getBCHTypeInfo = function(data) {
      var d = data << 10;
      while (getBCHDigit(d) - getBCHDigit(G15) >= 0) {
        d ^= (G15 << (getBCHDigit(d) - getBCHDigit(G15) ) );
      }
      return ( (data << 10) | d) ^ G15_MASK;
    };

    _this.getBCHTypeNumber = function(data) {
      var d = data << 12;
      while (getBCHDigit(d) - getBCHDigit(G18) >= 0) {
        d ^= (G18 << (getBCHDigit(d) - getBCHDigit(G18) ) );
      }
      return (data << 12) | d;
    };

    _this.getPatternPosition = function(typeNumber) {
      return PATTERN_POSITION_TABLE[typeNumber - 1];
    };

    _this.getMaskFunction = function(maskPattern) {

      switch (maskPattern) {

      case QRMaskPattern.PATTERN000 :
        return function(i, j) { return (i + j) % 2 == 0; };
      case QRMaskPattern.PATTERN001 :
        return function(i, j) { return i % 2 == 0; };
      case QRMaskPattern.PATTERN010 :
        return function(i, j) { return j % 3 == 0; };
      case QRMaskPattern.PATTERN011 :
        return function(i, j) { return (i + j) % 3 == 0; };
      case QRMaskPattern.PATTERN100 :
        return function(i, j) { return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 == 0; };
      case QRMaskPattern.PATTERN101 :
        return function(i, j) { return (i * j) % 2 + (i * j) % 3 == 0; };
      case QRMaskPattern.PATTERN110 :
        return function(i, j) { return ( (i * j) % 2 + (i * j) % 3) % 2 == 0; };
      case QRMaskPattern.PATTERN111 :
        return function(i, j) { return ( (i * j) % 3 + (i + j) % 2) % 2 == 0; };

      default :
        throw 'bad maskPattern:' + maskPattern;
      }
    };

    _this.getErrorCorrectPolynomial = function(errorCorrectLength) {
      var a = qrPolynomial([1], 0);
      for (var i = 0; i < errorCorrectLength; i += 1) {
        a = a.multiply(qrPolynomial([1, QRMath.gexp(i)], 0) );
      }
      return a;
    };

    _this.getLengthInBits = function(mode, type) {

      if (1 <= type && type < 10) {

        // 1 - 9

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 10;
        case QRMode.MODE_ALPHA_NUM : return 9;
        case QRMode.MODE_8BIT_BYTE : return 8;
        case QRMode.MODE_KANJI     : return 8;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 27) {

        // 10 - 26

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 12;
        case QRMode.MODE_ALPHA_NUM : return 11;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 10;
        default :
          throw 'mode:' + mode;
        }

      } else if (type < 41) {

        // 27 - 40

        switch(mode) {
        case QRMode.MODE_NUMBER    : return 14;
        case QRMode.MODE_ALPHA_NUM : return 13;
        case QRMode.MODE_8BIT_BYTE : return 16;
        case QRMode.MODE_KANJI     : return 12;
        default :
          throw 'mode:' + mode;
        }

      } else {
        throw 'type:' + type;
      }
    };

    _this.getLostPoint = function(qrcode) {

      var moduleCount = qrcode.getModuleCount();

      var lostPoint = 0;

      // LEVEL1

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount; col += 1) {

          var sameCount = 0;
          var dark = qrcode.isDark(row, col);

          for (var r = -1; r <= 1; r += 1) {

            if (row + r < 0 || moduleCount <= row + r) {
              continue;
            }

            for (var c = -1; c <= 1; c += 1) {

              if (col + c < 0 || moduleCount <= col + c) {
                continue;
              }

              if (r == 0 && c == 0) {
                continue;
              }

              if (dark == qrcode.isDark(row + r, col + c) ) {
                sameCount += 1;
              }
            }
          }

          if (sameCount > 5) {
            lostPoint += (3 + sameCount - 5);
          }
        }
      };

      // LEVEL2

      for (var row = 0; row < moduleCount - 1; row += 1) {
        for (var col = 0; col < moduleCount - 1; col += 1) {
          var count = 0;
          if (qrcode.isDark(row, col) ) count += 1;
          if (qrcode.isDark(row + 1, col) ) count += 1;
          if (qrcode.isDark(row, col + 1) ) count += 1;
          if (qrcode.isDark(row + 1, col + 1) ) count += 1;
          if (count == 0 || count == 4) {
            lostPoint += 3;
          }
        }
      }

      // LEVEL3

      for (var row = 0; row < moduleCount; row += 1) {
        for (var col = 0; col < moduleCount - 6; col += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row, col + 1)
              &&  qrcode.isDark(row, col + 2)
              &&  qrcode.isDark(row, col + 3)
              &&  qrcode.isDark(row, col + 4)
              && !qrcode.isDark(row, col + 5)
              &&  qrcode.isDark(row, col + 6) ) {
            lostPoint += 40;
          }
        }
      }

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount - 6; row += 1) {
          if (qrcode.isDark(row, col)
              && !qrcode.isDark(row + 1, col)
              &&  qrcode.isDark(row + 2, col)
              &&  qrcode.isDark(row + 3, col)
              &&  qrcode.isDark(row + 4, col)
              && !qrcode.isDark(row + 5, col)
              &&  qrcode.isDark(row + 6, col) ) {
            lostPoint += 40;
          }
        }
      }

      // LEVEL4

      var darkCount = 0;

      for (var col = 0; col < moduleCount; col += 1) {
        for (var row = 0; row < moduleCount; row += 1) {
          if (qrcode.isDark(row, col) ) {
            darkCount += 1;
          }
        }
      }

      var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
      lostPoint += ratio * 10;

      return lostPoint;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // QRMath
  //---------------------------------------------------------------------

  var QRMath = function() {

    var EXP_TABLE = new Array(256);
    var LOG_TABLE = new Array(256);

    // initialize tables
    for (var i = 0; i < 8; i += 1) {
      EXP_TABLE[i] = 1 << i;
    }
    for (var i = 8; i < 256; i += 1) {
      EXP_TABLE[i] = EXP_TABLE[i - 4]
        ^ EXP_TABLE[i - 5]
        ^ EXP_TABLE[i - 6]
        ^ EXP_TABLE[i - 8];
    }
    for (var i = 0; i < 255; i += 1) {
      LOG_TABLE[EXP_TABLE[i] ] = i;
    }

    var _this = {};

    _this.glog = function(n) {

      if (n < 1) {
        throw 'glog(' + n + ')';
      }

      return LOG_TABLE[n];
    };

    _this.gexp = function(n) {

      while (n < 0) {
        n += 255;
      }

      while (n >= 256) {
        n -= 255;
      }

      return EXP_TABLE[n];
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrPolynomial
  //---------------------------------------------------------------------

  function qrPolynomial(num, shift) {

    if (typeof num.length == 'undefined') {
      throw num.length + '/' + shift;
    }

    var _num = function() {
      var offset = 0;
      while (offset < num.length && num[offset] == 0) {
        offset += 1;
      }
      var _num = new Array(num.length - offset + shift);
      for (var i = 0; i < num.length - offset; i += 1) {
        _num[i] = num[i + offset];
      }
      return _num;
    }();

    var _this = {};

    _this.getAt = function(index) {
      return _num[index];
    };

    _this.getLength = function() {
      return _num.length;
    };

    _this.multiply = function(e) {

      var num = new Array(_this.getLength() + e.getLength() - 1);

      for (var i = 0; i < _this.getLength(); i += 1) {
        for (var j = 0; j < e.getLength(); j += 1) {
          num[i + j] ^= QRMath.gexp(QRMath.glog(_this.getAt(i) ) + QRMath.glog(e.getAt(j) ) );
        }
      }

      return qrPolynomial(num, 0);
    };

    _this.mod = function(e) {

      if (_this.getLength() - e.getLength() < 0) {
        return _this;
      }

      var ratio = QRMath.glog(_this.getAt(0) ) - QRMath.glog(e.getAt(0) );

      var num = new Array(_this.getLength() );
      for (var i = 0; i < _this.getLength(); i += 1) {
        num[i] = _this.getAt(i);
      }

      for (var i = 0; i < e.getLength(); i += 1) {
        num[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i) ) + ratio);
      }

      // recursive call
      return qrPolynomial(num, 0).mod(e);
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // QRRSBlock
  //---------------------------------------------------------------------

  var QRRSBlock = function() {

    var RS_BLOCK_TABLE = [

      // L
      // M
      // Q
      // H

      // 1
      [1, 26, 19],
      [1, 26, 16],
      [1, 26, 13],
      [1, 26, 9],

      // 2
      [1, 44, 34],
      [1, 44, 28],
      [1, 44, 22],
      [1, 44, 16],

      // 3
      [1, 70, 55],
      [1, 70, 44],
      [2, 35, 17],
      [2, 35, 13],

      // 4
      [1, 100, 80],
      [2, 50, 32],
      [2, 50, 24],
      [4, 25, 9],

      // 5
      [1, 134, 108],
      [2, 67, 43],
      [2, 33, 15, 2, 34, 16],
      [2, 33, 11, 2, 34, 12],

      // 6
      [2, 86, 68],
      [4, 43, 27],
      [4, 43, 19],
      [4, 43, 15],

      // 7
      [2, 98, 78],
      [4, 49, 31],
      [2, 32, 14, 4, 33, 15],
      [4, 39, 13, 1, 40, 14],

      // 8
      [2, 121, 97],
      [2, 60, 38, 2, 61, 39],
      [4, 40, 18, 2, 41, 19],
      [4, 40, 14, 2, 41, 15],

      // 9
      [2, 146, 116],
      [3, 58, 36, 2, 59, 37],
      [4, 36, 16, 4, 37, 17],
      [4, 36, 12, 4, 37, 13],

      // 10
      [2, 86, 68, 2, 87, 69],
      [4, 69, 43, 1, 70, 44],
      [6, 43, 19, 2, 44, 20],
      [6, 43, 15, 2, 44, 16],

      // 11
      [4, 101, 81],
      [1, 80, 50, 4, 81, 51],
      [4, 50, 22, 4, 51, 23],
      [3, 36, 12, 8, 37, 13],

      // 12
      [2, 116, 92, 2, 117, 93],
      [6, 58, 36, 2, 59, 37],
      [4, 46, 20, 6, 47, 21],
      [7, 42, 14, 4, 43, 15],

      // 13
      [4, 133, 107],
      [8, 59, 37, 1, 60, 38],
      [8, 44, 20, 4, 45, 21],
      [12, 33, 11, 4, 34, 12],

      // 14
      [3, 145, 115, 1, 146, 116],
      [4, 64, 40, 5, 65, 41],
      [11, 36, 16, 5, 37, 17],
      [11, 36, 12, 5, 37, 13],

      // 15
      [5, 109, 87, 1, 110, 88],
      [5, 65, 41, 5, 66, 42],
      [5, 54, 24, 7, 55, 25],
      [11, 36, 12, 7, 37, 13],

      // 16
      [5, 122, 98, 1, 123, 99],
      [7, 73, 45, 3, 74, 46],
      [15, 43, 19, 2, 44, 20],
      [3, 45, 15, 13, 46, 16],

      // 17
      [1, 135, 107, 5, 136, 108],
      [10, 74, 46, 1, 75, 47],
      [1, 50, 22, 15, 51, 23],
      [2, 42, 14, 17, 43, 15],

      // 18
      [5, 150, 120, 1, 151, 121],
      [9, 69, 43, 4, 70, 44],
      [17, 50, 22, 1, 51, 23],
      [2, 42, 14, 19, 43, 15],

      // 19
      [3, 141, 113, 4, 142, 114],
      [3, 70, 44, 11, 71, 45],
      [17, 47, 21, 4, 48, 22],
      [9, 39, 13, 16, 40, 14],

      // 20
      [3, 135, 107, 5, 136, 108],
      [3, 67, 41, 13, 68, 42],
      [15, 54, 24, 5, 55, 25],
      [15, 43, 15, 10, 44, 16],

      // 21
      [4, 144, 116, 4, 145, 117],
      [17, 68, 42],
      [17, 50, 22, 6, 51, 23],
      [19, 46, 16, 6, 47, 17],

      // 22
      [2, 139, 111, 7, 140, 112],
      [17, 74, 46],
      [7, 54, 24, 16, 55, 25],
      [34, 37, 13],

      // 23
      [4, 151, 121, 5, 152, 122],
      [4, 75, 47, 14, 76, 48],
      [11, 54, 24, 14, 55, 25],
      [16, 45, 15, 14, 46, 16],

      // 24
      [6, 147, 117, 4, 148, 118],
      [6, 73, 45, 14, 74, 46],
      [11, 54, 24, 16, 55, 25],
      [30, 46, 16, 2, 47, 17],

      // 25
      [8, 132, 106, 4, 133, 107],
      [8, 75, 47, 13, 76, 48],
      [7, 54, 24, 22, 55, 25],
      [22, 45, 15, 13, 46, 16],

      // 26
      [10, 142, 114, 2, 143, 115],
      [19, 74, 46, 4, 75, 47],
      [28, 50, 22, 6, 51, 23],
      [33, 46, 16, 4, 47, 17],

      // 27
      [8, 152, 122, 4, 153, 123],
      [22, 73, 45, 3, 74, 46],
      [8, 53, 23, 26, 54, 24],
      [12, 45, 15, 28, 46, 16],

      // 28
      [3, 147, 117, 10, 148, 118],
      [3, 73, 45, 23, 74, 46],
      [4, 54, 24, 31, 55, 25],
      [11, 45, 15, 31, 46, 16],

      // 29
      [7, 146, 116, 7, 147, 117],
      [21, 73, 45, 7, 74, 46],
      [1, 53, 23, 37, 54, 24],
      [19, 45, 15, 26, 46, 16],

      // 30
      [5, 145, 115, 10, 146, 116],
      [19, 75, 47, 10, 76, 48],
      [15, 54, 24, 25, 55, 25],
      [23, 45, 15, 25, 46, 16],

      // 31
      [13, 145, 115, 3, 146, 116],
      [2, 74, 46, 29, 75, 47],
      [42, 54, 24, 1, 55, 25],
      [23, 45, 15, 28, 46, 16],

      // 32
      [17, 145, 115],
      [10, 74, 46, 23, 75, 47],
      [10, 54, 24, 35, 55, 25],
      [19, 45, 15, 35, 46, 16],

      // 33
      [17, 145, 115, 1, 146, 116],
      [14, 74, 46, 21, 75, 47],
      [29, 54, 24, 19, 55, 25],
      [11, 45, 15, 46, 46, 16],

      // 34
      [13, 145, 115, 6, 146, 116],
      [14, 74, 46, 23, 75, 47],
      [44, 54, 24, 7, 55, 25],
      [59, 46, 16, 1, 47, 17],

      // 35
      [12, 151, 121, 7, 152, 122],
      [12, 75, 47, 26, 76, 48],
      [39, 54, 24, 14, 55, 25],
      [22, 45, 15, 41, 46, 16],

      // 36
      [6, 151, 121, 14, 152, 122],
      [6, 75, 47, 34, 76, 48],
      [46, 54, 24, 10, 55, 25],
      [2, 45, 15, 64, 46, 16],

      // 37
      [17, 152, 122, 4, 153, 123],
      [29, 74, 46, 14, 75, 47],
      [49, 54, 24, 10, 55, 25],
      [24, 45, 15, 46, 46, 16],

      // 38
      [4, 152, 122, 18, 153, 123],
      [13, 74, 46, 32, 75, 47],
      [48, 54, 24, 14, 55, 25],
      [42, 45, 15, 32, 46, 16],

      // 39
      [20, 147, 117, 4, 148, 118],
      [40, 75, 47, 7, 76, 48],
      [43, 54, 24, 22, 55, 25],
      [10, 45, 15, 67, 46, 16],

      // 40
      [19, 148, 118, 6, 149, 119],
      [18, 75, 47, 31, 76, 48],
      [34, 54, 24, 34, 55, 25],
      [20, 45, 15, 61, 46, 16]
    ];

    var qrRSBlock = function(totalCount, dataCount) {
      var _this = {};
      _this.totalCount = totalCount;
      _this.dataCount = dataCount;
      return _this;
    };

    var _this = {};

    var getRsBlockTable = function(typeNumber, errorCorrectionLevel) {

      switch(errorCorrectionLevel) {
      case QRErrorCorrectionLevel.L :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
      case QRErrorCorrectionLevel.M :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
      case QRErrorCorrectionLevel.Q :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
      case QRErrorCorrectionLevel.H :
        return RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
      default :
        return undefined;
      }
    };

    _this.getRSBlocks = function(typeNumber, errorCorrectionLevel) {

      var rsBlock = getRsBlockTable(typeNumber, errorCorrectionLevel);

      if (typeof rsBlock == 'undefined') {
        throw 'bad rs block @ typeNumber:' + typeNumber +
            '/errorCorrectionLevel:' + errorCorrectionLevel;
      }

      var length = rsBlock.length / 3;

      var list = [];

      for (var i = 0; i < length; i += 1) {

        var count = rsBlock[i * 3 + 0];
        var totalCount = rsBlock[i * 3 + 1];
        var dataCount = rsBlock[i * 3 + 2];

        for (var j = 0; j < count; j += 1) {
          list.push(qrRSBlock(totalCount, dataCount) );
        }
      }

      return list;
    };

    return _this;
  }();

  //---------------------------------------------------------------------
  // qrBitBuffer
  //---------------------------------------------------------------------

  var qrBitBuffer = function() {

    var _buffer = [];
    var _length = 0;

    var _this = {};

    _this.getBuffer = function() {
      return _buffer;
    };

    _this.getAt = function(index) {
      var bufIndex = Math.floor(index / 8);
      return ( (_buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
    };

    _this.put = function(num, length) {
      for (var i = 0; i < length; i += 1) {
        _this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
      }
    };

    _this.getLengthInBits = function() {
      return _length;
    };

    _this.putBit = function(bit) {

      var bufIndex = Math.floor(_length / 8);
      if (_buffer.length <= bufIndex) {
        _buffer.push(0);
      }

      if (bit) {
        _buffer[bufIndex] |= (0x80 >>> (_length % 8) );
      }

      _length += 1;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrNumber
  //---------------------------------------------------------------------

  var qrNumber = function(data) {

    var _mode = QRMode.MODE_NUMBER;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var data = _data;

      var i = 0;

      while (i + 2 < data.length) {
        buffer.put(strToNum(data.substring(i, i + 3) ), 10);
        i += 3;
      }

      if (i < data.length) {
        if (data.length - i == 1) {
          buffer.put(strToNum(data.substring(i, i + 1) ), 4);
        } else if (data.length - i == 2) {
          buffer.put(strToNum(data.substring(i, i + 2) ), 7);
        }
      }
    };

    var strToNum = function(s) {
      var num = 0;
      for (var i = 0; i < s.length; i += 1) {
        num = num * 10 + chatToNum(s.charAt(i) );
      }
      return num;
    };

    var chatToNum = function(c) {
      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      }
      throw 'illegal char :' + c;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrAlphaNum
  //---------------------------------------------------------------------

  var qrAlphaNum = function(data) {

    var _mode = QRMode.MODE_ALPHA_NUM;
    var _data = data;

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _data.length;
    };

    _this.write = function(buffer) {

      var s = _data;

      var i = 0;

      while (i + 1 < s.length) {
        buffer.put(
          getCode(s.charAt(i) ) * 45 +
          getCode(s.charAt(i + 1) ), 11);
        i += 2;
      }

      if (i < s.length) {
        buffer.put(getCode(s.charAt(i) ), 6);
      }
    };

    var getCode = function(c) {

      if ('0' <= c && c <= '9') {
        return c.charCodeAt(0) - '0'.charCodeAt(0);
      } else if ('A' <= c && c <= 'Z') {
        return c.charCodeAt(0) - 'A'.charCodeAt(0) + 10;
      } else {
        switch (c) {
        case ' ' : return 36;
        case '$' : return 37;
        case '%' : return 38;
        case '*' : return 39;
        case '+' : return 40;
        case '-' : return 41;
        case '.' : return 42;
        case '/' : return 43;
        case ':' : return 44;
        default :
          throw 'illegal char :' + c;
        }
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qr8BitByte
  //---------------------------------------------------------------------

  var qr8BitByte = function(data) {

    var _mode = QRMode.MODE_8BIT_BYTE;
    var _data = data;
    var _bytes = qrcode.stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return _bytes.length;
    };

    _this.write = function(buffer) {
      for (var i = 0; i < _bytes.length; i += 1) {
        buffer.put(_bytes[i], 8);
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // qrKanji
  //---------------------------------------------------------------------

  var qrKanji = function(data) {

    var _mode = QRMode.MODE_KANJI;
    var _data = data;

    var stringToBytes = qrcode.stringToBytesFuncs['SJIS'];
    if (!stringToBytes) {
      throw 'sjis not supported.';
    }
    !function(c, code) {
      // self test for sjis support.
      var test = stringToBytes(c);
      if (test.length != 2 || ( (test[0] << 8) | test[1]) != code) {
        throw 'sjis not supported.';
      }
    }('\u53cb', 0x9746);

    var _bytes = stringToBytes(data);

    var _this = {};

    _this.getMode = function() {
      return _mode;
    };

    _this.getLength = function(buffer) {
      return ~~(_bytes.length / 2);
    };

    _this.write = function(buffer) {

      var data = _bytes;

      var i = 0;

      while (i + 1 < data.length) {

        var c = ( (0xff & data[i]) << 8) | (0xff & data[i + 1]);

        if (0x8140 <= c && c <= 0x9FFC) {
          c -= 0x8140;
        } else if (0xE040 <= c && c <= 0xEBBF) {
          c -= 0xC140;
        } else {
          throw 'illegal char at ' + (i + 1) + '/' + c;
        }

        c = ( (c >>> 8) & 0xff) * 0xC0 + (c & 0xff);

        buffer.put(c, 13);

        i += 2;
      }

      if (i < data.length) {
        throw 'illegal char at ' + (i + 1);
      }
    };

    return _this;
  };

  //=====================================================================
  // GIF Support etc.
  //

  //---------------------------------------------------------------------
  // byteArrayOutputStream
  //---------------------------------------------------------------------

  var byteArrayOutputStream = function() {

    var _bytes = [];

    var _this = {};

    _this.writeByte = function(b) {
      _bytes.push(b & 0xff);
    };

    _this.writeShort = function(i) {
      _this.writeByte(i);
      _this.writeByte(i >>> 8);
    };

    _this.writeBytes = function(b, off, len) {
      off = off || 0;
      len = len || b.length;
      for (var i = 0; i < len; i += 1) {
        _this.writeByte(b[i + off]);
      }
    };

    _this.writeString = function(s) {
      for (var i = 0; i < s.length; i += 1) {
        _this.writeByte(s.charCodeAt(i) );
      }
    };

    _this.toByteArray = function() {
      return _bytes;
    };

    _this.toString = function() {
      var s = '';
      s += '[';
      for (var i = 0; i < _bytes.length; i += 1) {
        if (i > 0) {
          s += ',';
        }
        s += _bytes[i];
      }
      s += ']';
      return s;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64EncodeOutputStream
  //---------------------------------------------------------------------

  var base64EncodeOutputStream = function() {

    var _buffer = 0;
    var _buflen = 0;
    var _length = 0;
    var _base64 = '';

    var _this = {};

    var writeEncoded = function(b) {
      _base64 += String.fromCharCode(encode(b & 0x3f) );
    };

    var encode = function(n) {
      if (n < 0) {
        // error.
      } else if (n < 26) {
        return 0x41 + n;
      } else if (n < 52) {
        return 0x61 + (n - 26);
      } else if (n < 62) {
        return 0x30 + (n - 52);
      } else if (n == 62) {
        return 0x2b;
      } else if (n == 63) {
        return 0x2f;
      }
      throw 'n:' + n;
    };

    _this.writeByte = function(n) {

      _buffer = (_buffer << 8) | (n & 0xff);
      _buflen += 8;
      _length += 1;

      while (_buflen >= 6) {
        writeEncoded(_buffer >>> (_buflen - 6) );
        _buflen -= 6;
      }
    };

    _this.flush = function() {

      if (_buflen > 0) {
        writeEncoded(_buffer << (6 - _buflen) );
        _buffer = 0;
        _buflen = 0;
      }

      if (_length % 3 != 0) {
        // padding
        var padlen = 3 - _length % 3;
        for (var i = 0; i < padlen; i += 1) {
          _base64 += '=';
        }
      }
    };

    _this.toString = function() {
      return _base64;
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // base64DecodeInputStream
  //---------------------------------------------------------------------

  var base64DecodeInputStream = function(str) {

    var _str = str;
    var _pos = 0;
    var _buffer = 0;
    var _buflen = 0;

    var _this = {};

    _this.read = function() {

      while (_buflen < 8) {

        if (_pos >= _str.length) {
          if (_buflen == 0) {
            return -1;
          }
          throw 'unexpected end of file./' + _buflen;
        }

        var c = _str.charAt(_pos);
        _pos += 1;

        if (c == '=') {
          _buflen = 0;
          return -1;
        } else if (c.match(/^\s$/) ) {
          // ignore if whitespace.
          continue;
        }

        _buffer = (_buffer << 6) | decode(c.charCodeAt(0) );
        _buflen += 6;
      }

      var n = (_buffer >>> (_buflen - 8) ) & 0xff;
      _buflen -= 8;
      return n;
    };

    var decode = function(c) {
      if (0x41 <= c && c <= 0x5a) {
        return c - 0x41;
      } else if (0x61 <= c && c <= 0x7a) {
        return c - 0x61 + 26;
      } else if (0x30 <= c && c <= 0x39) {
        return c - 0x30 + 52;
      } else if (c == 0x2b) {
        return 62;
      } else if (c == 0x2f) {
        return 63;
      } else {
        throw 'c:' + c;
      }
    };

    return _this;
  };

  //---------------------------------------------------------------------
  // gifImage (B/W)
  //---------------------------------------------------------------------

  var gifImage = function(width, height) {

    var _width = width;
    var _height = height;
    var _data = new Array(width * height);

    var _this = {};

    _this.setPixel = function(x, y, pixel) {
      _data[y * _width + x] = pixel;
    };

    _this.write = function(out) {

      //---------------------------------
      // GIF Signature

      out.writeString('GIF87a');

      //---------------------------------
      // Screen Descriptor

      out.writeShort(_width);
      out.writeShort(_height);

      out.writeByte(0x80); // 2bit
      out.writeByte(0);
      out.writeByte(0);

      //---------------------------------
      // Global Color Map

      // black
      out.writeByte(0x00);
      out.writeByte(0x00);
      out.writeByte(0x00);

      // white
      out.writeByte(0xff);
      out.writeByte(0xff);
      out.writeByte(0xff);

      //---------------------------------
      // Image Descriptor

      out.writeString(',');
      out.writeShort(0);
      out.writeShort(0);
      out.writeShort(_width);
      out.writeShort(_height);
      out.writeByte(0);

      //---------------------------------
      // Local Color Map

      //---------------------------------
      // Raster Data

      var lzwMinCodeSize = 2;
      var raster = getLZWRaster(lzwMinCodeSize);

      out.writeByte(lzwMinCodeSize);

      var offset = 0;

      while (raster.length - offset > 255) {
        out.writeByte(255);
        out.writeBytes(raster, offset, 255);
        offset += 255;
      }

      out.writeByte(raster.length - offset);
      out.writeBytes(raster, offset, raster.length - offset);
      out.writeByte(0x00);

      //---------------------------------
      // GIF Terminator
      out.writeString(';');
    };

    var bitOutputStream = function(out) {

      var _out = out;
      var _bitLength = 0;
      var _bitBuffer = 0;

      var _this = {};

      _this.write = function(data, length) {

        if ( (data >>> length) != 0) {
          throw 'length over';
        }

        while (_bitLength + length >= 8) {
          _out.writeByte(0xff & ( (data << _bitLength) | _bitBuffer) );
          length -= (8 - _bitLength);
          data >>>= (8 - _bitLength);
          _bitBuffer = 0;
          _bitLength = 0;
        }

        _bitBuffer = (data << _bitLength) | _bitBuffer;
        _bitLength = _bitLength + length;
      };

      _this.flush = function() {
        if (_bitLength > 0) {
          _out.writeByte(_bitBuffer);
        }
      };

      return _this;
    };

    var getLZWRaster = function(lzwMinCodeSize) {

      var clearCode = 1 << lzwMinCodeSize;
      var endCode = (1 << lzwMinCodeSize) + 1;
      var bitLength = lzwMinCodeSize + 1;

      // Setup LZWTable
      var table = lzwTable();

      for (var i = 0; i < clearCode; i += 1) {
        table.add(String.fromCharCode(i) );
      }
      table.add(String.fromCharCode(clearCode) );
      table.add(String.fromCharCode(endCode) );

      var byteOut = byteArrayOutputStream();
      var bitOut = bitOutputStream(byteOut);

      // clear code
      bitOut.write(clearCode, bitLength);

      var dataIndex = 0;

      var s = String.fromCharCode(_data[dataIndex]);
      dataIndex += 1;

      while (dataIndex < _data.length) {

        var c = String.fromCharCode(_data[dataIndex]);
        dataIndex += 1;

        if (table.contains(s + c) ) {

          s = s + c;

        } else {

          bitOut.write(table.indexOf(s), bitLength);

          if (table.size() < 0xfff) {

            if (table.size() == (1 << bitLength) ) {
              bitLength += 1;
            }

            table.add(s + c);
          }

          s = c;
        }
      }

      bitOut.write(table.indexOf(s), bitLength);

      // end code
      bitOut.write(endCode, bitLength);

      bitOut.flush();

      return byteOut.toByteArray();
    };

    var lzwTable = function() {

      var _map = {};
      var _size = 0;

      var _this = {};

      _this.add = function(key) {
        if (_this.contains(key) ) {
          throw 'dup key:' + key;
        }
        _map[key] = _size;
        _size += 1;
      };

      _this.size = function() {
        return _size;
      };

      _this.indexOf = function(key) {
        return _map[key];
      };

      _this.contains = function(key) {
        return typeof _map[key] != 'undefined';
      };

      return _this;
    };

    return _this;
  };

  var createDataURL = function(width, height, getPixel) {
    var gif = gifImage(width, height);
    for (var y = 0; y < height; y += 1) {
      for (var x = 0; x < width; x += 1) {
        gif.setPixel(x, y, getPixel(x, y) );
      }
    }

    var b = byteArrayOutputStream();
    gif.write(b);

    var base64 = base64EncodeOutputStream();
    var bytes = b.toByteArray();
    for (var i = 0; i < bytes.length; i += 1) {
      base64.writeByte(bytes[i]);
    }
    base64.flush();

    return 'data:image/gif;base64,' + base64;
  };

  //---------------------------------------------------------------------
  // returns qrcode function.

  return qrcode;
}();

// multibyte support
!function() {

  qrcode.stringToBytesFuncs['UTF-8'] = function(s) {
    // http://stackoverflow.com/questions/18729405/how-to-convert-utf8-string-to-byte-array
    function toUTF8Array(str) {
      var utf8 = [];
      for (var i=0; i < str.length; i++) {
        var charcode = str.charCodeAt(i);
        if (charcode < 0x80) utf8.push(charcode);
        else if (charcode < 0x800) {
          utf8.push(0xc0 | (charcode >> 6),
              0x80 | (charcode & 0x3f));
        }
        else if (charcode < 0xd800 || charcode >= 0xe000) {
          utf8.push(0xe0 | (charcode >> 12),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
        // surrogate pair
        else {
          i++;
          // UTF-16 encodes 0x10000-0x10FFFF by
          // subtracting 0x10000 and splitting the
          // 20 bits of 0x0-0xFFFFF into two halves
          charcode = 0x10000 + (((charcode & 0x3ff)<<10)
            | (str.charCodeAt(i) & 0x3ff));
          utf8.push(0xf0 | (charcode >>18),
              0x80 | ((charcode>>12) & 0x3f),
              0x80 | ((charcode>>6) & 0x3f),
              0x80 | (charcode & 0x3f));
        }
      }
      return utf8;
    }
    return toUTF8Array(s);
  };

}();
return qrcode;})();
// ================= v23 Party mode: 2-5 phones on the same Wi-Fi or phone hotspot =================
// One phone hosts (Player 1): its Android side (SzNet.java) runs a tiny local WebSocket relay + discovery responder; every phone,
// the host included, joins it as a client. All room logic (seats, rejoin tokens, turn order, the shared scorecard) runs in the HOST
// page (MPH); each phone (MP) plays its own turns on the unchanged single-player engine and sends its rolls/score after every ball.
// A turn = one frame (Original / Obstacles / 100 Pins), one ball (Gem Hunt) or one hole (Mini Golf). Phones that are not up show the
// live scorecard and take no game input (state 'mpwait'). Nothing here runs or draws a random number unless a party is in use
// (codes and tokens use crypto.getRandomValues, never Math.random), so single-player play and the seeded tests are untouched.
var MP_MAX=5,MP_REJOIN_MS=60000,MP_HB_MS=10000;
var MP={on:false,isHost:false,ws:null,addr:'',code:'',token:'',seat:0,joined:false,inGame:false,myTurn:false,mySeq:-1,doneSeq:-1,cont:null,room:null,out:[],lostAt:0,last:0,rt:0,game:null,peek:false,gDone:false,joinT:0};
var MPH=null;
var MP_GAMES={orig:'🎳 Bowling',gem:'💎 Gem Hunt',p100:'💯 100 Pins',obst:'⛄ Obstacles',golf:'⛳ Mini Golf'};
var MPQ=/[?&]mpnet=([\d.]+:\d+)/.exec(location.search); // browser tests only: the SzNet server runs on the box, not inside the page
var mpNet={
  host:function(code,secret){try{if(window.SZNet)return JSON.parse(window.SZNet.hostStart(code,secret));}catch(e){return {port:-1};}
    if(MPQ){var c=/[?&]mpcode=(\d{4})/.exec(location.search),k=/[?&]mpsecret=(\w+)/.exec(location.search);return {port:+MPQ[1].split(':')[1],ips:MPQ[1].split(':')[0]+'/24',code:c&&c[1],secret:k&&k[1]};}return {port:-1};},
  stop:function(){try{if(window.SZNet)window.SZNet.hostStop();}catch(e){}},
  discover:function(code){if(window.SZNet){try{window.SZNet.discover(code);return;}catch(e){}}setTimeout(function(){window.__szFound(code,MPQ?MPQ[1]:'');},MPQ?300:600);},
  awake:function(on){try{if(window.SZNet)window.SZNet.keepAwake(!!on);}catch(e){}},
  link:function(){try{return window.SZNet?window.SZNet.takeLink():'';}catch(e){return '';}},
  hostWs:function(port){return MPQ?MPQ[1].split(':')[0]+':'+port:'127.0.0.1:'+port;}
};
function mpRnd(n){var a=new Uint32Array(n);try{(window.crypto||window.msCrypto).getRandomValues(a);}catch(e){for(var i=0;i<n;i++)a[i]=(Date.now()*(i+7)+performance.now()*1e3)>>>0;}return a;}
function mpTok(){var a=mpRnd(3),s='';for(var i=0;i<3;i++)s+=('000000'+(a[i]%2176782336).toString(36)).slice(-6);return s;}
function mpLS(k,v){try{if(v===undefined)return JSON.parse(localStorage.getItem(k)||'null');if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v));}catch(e){return null;}}
function mpSave(){if(MP.seat&&MP.addr)mpLS('szParty_me',{addr:MP.addr,code:MP.code,token:MP.token,seat:MP.seat,host:MP.isHost,at:Date.now()});}
function pName(n){return 'Player '+n;}
function mpGameName(g){if(!g)return '';if(g.mode!=='golf')return MP_GAMES[g.mode]||'';var P=GOLF_PACKS[g.pack]||GOLF_PACKS.classic;return '⛳ '+(g.pack==='classic'?GOLF_NAME:P.name)+' · '+(GOLF_ROUNDS[g.round]?GOLF_ROUNDS[g.round].label:'');}

// ---------------- host side (runs only on the hosting phone) ----------------
function mphStart(){var code=String(1000+mpRnd(1)[0]%9000),secret=mpTok(),r=mpNet.host(code,secret);if(r&&r.code)code=r.code;if(r&&r.secret)secret=r.secret;
  if(!r||!(r.port>0)){mpToast('Could not start a party on this phone. Check Wi-Fi or hotspot is on.');return false;}
  MPH={code:code,secret:secret,port:r.port,ips:r.ips||'',self:mpTok(),game:{mode:lastMode&&lastMode!=='golf'?lastMode:'orig'},phase:'lobby',seats:[],turn:0,tseq:0,ws:null,alive:true,at:Date.now()};
  mphConnect();clearInterval(MPH.tick);MPH.tick=setInterval(mphTick,1000);return true;}
function mphResume(sv){var r=mpNet.host(sv.code,sv.secret);if(!r||!(r.port>0))return false;MPH=sv;MPH.port=r.port;MPH.ips=r.ips||sv.ips;MPH.ws=null;MPH.alive=true;
  var now=Date.now();MPH.seats.forEach(function(s){s.conn=null;if(s.on){s.on=false;s.away=now;}});mphConnect();clearInterval(MPH.tick);MPH.tick=setInterval(mphTick,1000);return true;}
function mphConnect(){if(!MPH||!MPH.alive)return;var ws;try{ws=new WebSocket('ws://'+mpNet.hostWs(MPH.port)+'/host?k='+MPH.secret);}catch(e){setTimeout(mphConnect,1000);return;}MPH.ws=ws;
  ws.onopen=function(){var seen=MPH.seen={};setTimeout(function(){if(!MPH||MPH.ws!==ws||MPH.seen!==seen)return;MPH.seats.forEach(function(s){if(s.on&&s.conn!=null&&!seen[s.conn])mphGone(s.conn);});},2500);mphSend('*',{t:'rehello'});if(!MP.ws&&MP.isHost){MP.addr=mpNet.hostWs(MPH.port);mpcConnect();}mphBroadcast();};
  ws.onmessage=function(e){var d=String(e.data),b=d.indexOf('|');if(b<0)return;var id=+d.slice(0,b),body=d.slice(b+1);
    if(body==='@open'){if(MPH.seen)MPH.seen[id]=1;return;}if(body==='@close'){mphGone(id);return;}var m;try{m=JSON.parse(body);}catch(x){return;}mphMsg(id,m);};
  ws.onclose=function(){if(MPH&&MPH.ws===ws){MPH.ws=null;if(MPH.alive)setTimeout(mphConnect,1000);}};}
function mphSend(to,o){if(MPH&&MPH.ws&&MPH.ws.readyState===1)MPH.ws.send(to+'|'+JSON.stringify(o));}
function mphAddr(){var ips=(MPH.ips||'').split(',').map(function(x){return x.split('/')[0]}).filter(Boolean);ips.sort(function(a,b){return mphRank(a)-mphRank(b)});return (ips[0]||'')+(ips[0]?':'+MPH.port:'');}
function mphRank(ip){return /^192\.168\./.test(ip)?0:/^10\./.test(ip)?1:/^172\./.test(ip)?2:3;}
function mphSeat(n){for(var i=0;i<MPH.seats.length;i++)if(MPH.seats[i].n===n)return MPH.seats[i];return null;}
function mphActive(){return MPH.seats.filter(function(s){return !s.left});}
function mphRoom(){var now=Date.now();return {t:'room',code:MPH.code,phase:MPH.phase,game:MPH.game,turn:MPH.turn,tseq:MPH.tseq,addr:mphAddr(),
  seats:MPH.seats.map(function(s){return {n:s.n,on:s.on,left:s.left,away:s.on||s.left?0:Math.max(0,Math.ceil((MP_REJOIN_MS-(now-s.away))/1000)),card:s.card,units:s.units,done:s.done};})};}
function mphBroadcast(){if(!MPH)return;mphSend('*',mphRoom());mphSave();}
function mphSave(){if(!MPH)return;var o={};for(var k in MPH)if(k!=='ws'&&k!=='tick'&&k!=='seen')o[k]=MPH[k];o.at=Date.now();mpLS('szParty_host',o);}
function mphGone(id){if(!MPH)return;MPH.seats.forEach(function(s){if(s.conn===id){s.conn=null;s.on=false;s.away=Date.now();}});mphBroadcast();}
function mphReset(s){s.rolls=[];s.base=[];s.gem=[];s.golf=[];s.card=null;s.units=0;s.done=false;}
function mphMsg(id,m){var s=null;MPH.seats.forEach(function(x){if(x.conn===id)s=x;});
  if(m.t==='hello'){
    if(s){mphSend(id,{t:'welcome',seat:s.n,token:s.token,phase:MPH.phase,game:MPH.game,restore:{rolls:s.base,gem:s.gem,golf:s.golf,units:s.units,done:s.done}});return;}
    if(String(m.code)!==MPH.code){mphSend(id,{t:'reject',why:'code'});return;}
    var old=null;MPH.seats.forEach(function(x){if(m.token&&x.token===m.token&&!x.left)old=x;});
    if(old){if(old.conn!=null&&old.conn!==id)mphSend(old.conn,'@kick');old.conn=id;old.on=true;old.away=0;
      mphSend(id,{t:'welcome',seat:old.n,token:old.token,phase:MPH.phase,game:MPH.game,restore:{rolls:old.base,gem:old.gem,golf:old.golf,units:old.units,done:old.done}});mphBroadcast();return;}
    if(m.token&&m.token!==MPH.self){mphSend(id,{t:'reject',why:MPH.phase==='lobby'?'expired':'started'});return;}
    if(MPH.phase!=='lobby'){mphSend(id,{t:'reject',why:'started'});return;}
    var isSelf=m.token===MPH.self;if(!isSelf&&mphActive().length>=MP_MAX){mphSend(id,{t:'reject',why:'full'});return;}
    var n=1;if(!isSelf){n=2;while(mphSeat(n))n++;}else if(mphSeat(1)){var o1=mphSeat(1);o1.conn=id;o1.on=true;o1.away=0;mphSend(id,{t:'welcome',seat:1,token:MPH.self,phase:MPH.phase,game:MPH.game});mphBroadcast();return;}
    var ns={n:n,conn:id,token:isSelf?MPH.self:mpTok(),on:true,away:0,left:false};mphReset(ns);MPH.seats.push(ns);MPH.seats.sort(function(a,b){return a.n-b.n});
    mphSend(id,{t:'welcome',seat:n,token:ns.token,phase:MPH.phase,game:MPH.game});mphBroadcast();return;}
  if(!s)return;
  if(m.t==='roll'&&MPH.phase==='play'){s.rolls=m.rolls||[];s.card=m.card||s.card;mphBroadcast();return;}
  if(m.t==='turnEnd'&&MPH.phase==='play'){if(s.n!==MPH.turn||m.tseq!==MPH.tseq)return;s.rolls=m.rolls||[];s.base=(m.rolls||[]).slice();s.gem=m.gem||[];s.golf=m.golf||[];s.card=m.card||s.card;s.units=m.units;s.done=!!m.done;mphAdvance();return;}
  if(m.t==='leave'){s.left=true;s.on=false;s.conn=null;mphSend(id,'@kick');if(MPH.phase==='lobby')MPH.seats=MPH.seats.filter(function(x){return x!==s});else if(MPH.turn===s.n)mphAdvance();mphBroadcast();return;}
  if(s.n!==1)return; // only the host's own seat can drive the room
  if(m.t==='game'&&MPH.phase==='lobby'){MPH.game=m.game;mphBroadcast();return;}
  if(m.t==='start'&&MPH.phase==='lobby'&&mphActive().filter(function(x){return x.on}).length>=2){MPH.seats=MPH.seats.filter(function(x){return x.on});MPH.seats.forEach(mphReset);MPH.phase='play';MPH.turn=0;
    mphSend('*',{t:'start',game:MPH.game});mphAdvance();return;}
  if(m.t==='again'&&MPH.phase!=='lobby'){MPH.phase='lobby';MPH.turn=0;MPH.seats=MPH.seats.filter(function(x){return !x.left});MPH.seats.forEach(mphReset);mphSend('*',{t:'lobby'});mphBroadcast();return;}
  if(m.t==='kick'&&MPH.phase==='lobby'){var k=mphSeat(m.n);if(k&&k.n!==1){if(k.conn!=null){mphSend(k.conn,{t:'ended',why:'kicked'});mphSend(k.conn,'@kick');}MPH.seats=MPH.seats.filter(function(x){return x!==k});mphBroadcast();}}}
// next turn: the active (not left, not finished) player with the fewest finished frames/holes, going round in seat order
function mphAdvance(){var act=MPH.seats.filter(function(s){return !s.left&&!s.done});MPH.tseq++;
  if(!act.length){MPH.phase='over';MPH.turn=0;mphBroadcast();return;}
  var minU=Math.min.apply(null,act.map(function(s){return s.units})),cur=MPH.turn,pick=null;
  var ord=act.slice().sort(function(a,b){return ((a.n-cur-1+10)%10)-((b.n-cur-1+10)%10)});
  for(var i=0;i<ord.length;i++)if(ord[i].units===minU){pick=ord[i];break;}MPH.turn=pick.n;mphBroadcast();}
function mphTick(){if(!MPH)return;var now=Date.now(),ch=false,away=false;
  MPH.seats.forEach(function(s){if(!s.on&&!s.left){away=true;if(now-s.away>MP_REJOIN_MS){s.left=true;ch=true;}}});
  if(ch){if(MPH.phase==='lobby')MPH.seats=MPH.seats.filter(function(s){return !s.left});else if(MPH.phase==='play'){var t=mphSeat(MPH.turn);if(!t||t.left)mphAdvance();else{var act=MPH.seats.filter(function(s){return !s.left&&!s.done});if(!act.length)mphAdvance();}}}
  if(ch||away)mphBroadcast();else if(now-(MPH.saved||0)>5000){MPH.saved=now;mphSave();}}
function mphStop(){if(!MPH)return;MPH.alive=false;clearInterval(MPH.tick);try{if(MPH.ws)MPH.ws.close();}catch(e){}mpNet.stop();MPH=null;mpLS('szParty_host',null);}

// ---------------- every phone (host included): the player side ----------------
function mpSend(o){var w=MP.ws;if(w&&w.readyState===1&&MP.joined){w.send(JSON.stringify(o));return true;}if(o.t==='turnEnd'||o.t==='leave')MP.out.push(o);return false;}
function mpcConnect(){clearTimeout(MP.rt);if(!MP.on||!MP.addr)return;var ws;try{ws=new WebSocket('ws://'+MP.addr+'/');}catch(e){mpcLost();return;}MP.ws=ws;MP.joined=false;
  ws.onopen=function(){MP.helloAt=Date.now();if(MP.ws===ws)ws.send(JSON.stringify({t:'hello',code:MP.code,token:MP.token||(MP.isHost&&MPH?MPH.self:''),v:23}));};
  ws.onmessage=function(e){if(MP.ws!==ws)return;var m;try{m=JSON.parse(e.data);}catch(x){return;}MP.last=Date.now();
    if(m.t==='hostaway'){if(!MP.lostAt){MP.lostAt=Date.now();mpUi();}return;}
    if(MP.lostAt&&MP.joined&&(m.t==='hb'||m.t==='room')){MP.lostAt=0;mpUi();}
    if(m.t==='rehello'){ws.send(JSON.stringify({t:'hello',code:MP.code,token:MP.token,v:23}));return;}
    if(m.t!=='hb')mpcMsg(m);else if(MP.seat&&Date.now()-(MP.svAt||0)>4000){MP.svAt=Date.now();mpSave();}};
  ws.onclose=function(){if(MP.ws!==ws)return;MP.ws=null;MP.joined=false;mpcLost();};ws.onerror=function(){};}
function mpcLost(){if(!MP.on)return;if(!MP.seat){mpJoinStat(MP.rejoining?'Could not get back into the party.':'Could not connect to party '+MP.code+'. Are both phones on the same Wi-Fi or hotspot?',true);MP.rejoining=false;mpReset(true);return;}
  if(!MP.lostAt)MP.lostAt=Date.now();mpUi();clearTimeout(MP.rt);if(Date.now()-MP.lostAt>MP_REJOIN_MS){mpcHostGone();return;}MP.rt=setTimeout(mpcConnect,2000);}
function mpcWatch(){if(!MP.on)return;var now=Date.now();
  if(MP.ws&&MP.ws.readyState===1&&!MP.joined&&now-(MP.helloAt||0)>2500){MP.helloAt=now;try{MP.ws.send(JSON.stringify({t:'hello',code:MP.code,token:MP.token||(MP.isHost&&MPH?MPH.self:''),v:23}));}catch(e){}}
  if(MP.ws&&MP.joined&&now-MP.last>MP_HB_MS){var w=MP.ws;MP.ws=null;MP.joined=false;try{w.close();}catch(e){}mpcLost();}
  if(MP.lostAt){if(now-MP.lostAt>MP_REJOIN_MS&&!MP.isHost){mpcHostGone();return;}mpUi();}}
setInterval(mpcWatch,1000);
function mpcMsg(m){
  if(m.t==='welcome'){MP.seat=m.seat;MP.token=m.token;MP.joined=true;MP.lostAt=0;MP.rejoining=false;mpSave();mpNet.awake(true);
    var q=MP.out;MP.out=[];q.forEach(function(o){if(o.t!=='turnEnd'||o.tseq===MP.doneSeq)mpSend(o);});
    if(m.phase==='play'&&!MP.inGame&&m.game)mpcStartGame(m.game,m.restore);else if(MP.inGame)mpSend({t:'roll',rolls:mpRolls(),card:mpCard()});
    if(m.phase==='lobby'){show('mplobby');}mpUi();return;}
  if(m.t==='reject'){var why={code:'No party with code '+MP.code+' here. Check the code on the host phone.',full:'That party is full (5 players).',started:'That party has already started.',expired:'Your spot in that party has gone.'}[m.why]||'Could not join.';
    mpLS('szParty_me',null);var w=MP.ws;MP.ws=null;try{if(w)w.close();}catch(e){}if(MP.inGame){mpEnded(why);return;}mpJoinStat(why,true);mpReset(true);return;}
  if(m.t==='start'){MP.doneSeq=-1;MP.mySeq=-1;MP.myTurn=false;MP.cont=null;mpcStartGame(m.game,null);return;}
  if(m.t==='lobby'){mpcExitGame();show('mplobby');mpUi();return;}
  if(m.t==='ended'){mpEnded(m.why==='kicked'?'The host took you out of the party.':'Player 1 (the host) ended the party.');return;}
  if(m.t==='room'){MP.room=m;mpcRoom();}}
function mpcRoom(){var R=MP.room;if(!R)return;MP.game=R.game;
  if(R.phase==='lobby'){if(MP.inGame)mpcExitGame();if(!$('mplobby').classList.contains('on')&&!MP.inGame)show('mplobby');}
  else if(R.phase==='play'&&MP.inGame){var mine=R.turn===MP.seat;
    if(mine&&!MP.myTurn&&R.tseq!==MP.doneSeq&&R.tseq!==MP.mySeq)mpcMyTurn(R.tseq);
    else if(!mine&&MP.myTurn){MP.myTurn=false;if(state==='aim')state='mpwait';}}
  else if(R.phase==='over'&&MP.inGame)mpcOver();
  mpUi();}
function mpcStartGame(g,restore){MP.inGame=true;if(MP.room){MP.room.phase='play';MP.room.game=g;}MP.game=g;MP.myTurn=false;MP.cont=null;MP.peek=false;MP.gDone=false;audio();mpNet.awake(true);
  if(g.mode==='golf'){golfSetPack(GOLF_PACKS[g.pack]?g.pack:'classic');setMode('golf');tvHide();if(themeId==='surprise')applyTheme(themeForGame());pins=[];newBall();introT=0;
    golfStartRound(GOLF_ROUNDS[g.round]?g.round:'front',1);if(restore&&restore.golf&&restore.golf.length){for(var i=0;i<restore.golf.length;i++)golf.sc[0][i]=restore.golf[i];var k=Math.min(restore.units||0,golf.list.length-1);if(k>0)golfStartHole(k);}}
  else{setMode(g.mode);newGame();if(restore&&restore.rolls&&restore.rolls.length){rolls=restore.rolls.slice();gemLog=(restore.gem||[]).slice();var ns=PS(rolls);setupPins(true);newBall();introT=1.9;
      if(MODE==='gem')pickGem();if(MODE==='obst')pickLayout(ns.frame);updateHud();}}
  state='mpwait';$('golfcard').classList.remove('on');
  if(restore)mpSend({t:'roll',rolls:mpRolls(),card:mpCard()});
  mpcRoom();mpUi();}
function mpcExitGame(){if(!MP.inGame)return;MP.inGame=false;MP.myTurn=false;MP.cont=null;clearTimeout(MP.gT);var wasGolf=MODE==='golf';state='title';document.body.classList.remove('playing');
  $('gnextbox').classList.remove('on');$('golfcard').classList.remove('on');if(wasGolf&&R3&&R3.golfOff)R3.golfOff();mpUi();}
function mpcMyTurn(seq){MP.myTurn=true;MP.mySeq=seq;MP.peek=false;MP.gDone=false;var c=MP.cont;MP.cont=null;if(c)c();else if(state==='mpwait')state='aim';
  mpBanner('Your turn!',pName(MP.seat)+' · '+mpUnitName());try{if(navigator.vibrate)navigator.vibrate(180);}catch(e){}mpUi();}
function mpUnitName(){if(MODE==='golf')return 'Hole '+(golf.list[golf.idx]+1);if(MODE==='gem')return 'Ball '+Math.min(10,rolls.length+1)+' of 10';return 'Frame '+(PS(rolls).frame+1);}
function mpRolls(){return MODE==='golf'?[]:rolls.slice();}
function mpCard(){if(MODE==='golf'){var t=0,a=[];for(var i=0;i<golf.list.length;i++){var v=golf.scores[i];a.push(v==null?null:v);t+=v||0;}return {g:a,s:t};}
  if(MODE==='gem')return {f:gemLog.map(function(g){return g.stars}),s:gemStars()};
  var fr=SG(rolls);return {f:fr.map(function(x){return x.marks.filter(function(v){return v!==''}).join(' ')}),t:fr.map(function(x){return x.total}),s:TS(rolls)};}
function mpLive(){if(MP.inGame)mpSend({t:'roll',rolls:mpRolls(),card:mpCard()});}
// called from endRoll's next-ball step: at the end of a frame (every ball in Gem Hunt) the turn passes on and the next frame waits
function mpEndTurn(ps,ns,cont){if(!MP.inGame)return false;var gem=MODE==='gem';if(!ns.done&&!gem&&ns.frame===ps.frame)return false;
  MP.myTurn=false;MP.doneSeq=MP.mySeq;state='mpwait';MP.cont=ns.done?null:cont;
  mpSend({t:'turnEnd',tseq:MP.mySeq,rolls:rolls.slice(),gem:gemLog.slice(),card:mpCard(),units:gem?rolls.length:(ns.done?10:ns.frame),done:!!ns.done});mpUi();return true;}
function mpGolfHoled(last){$('gnext').textContent=last?'✓ Done':'✓ Done ▶';clearTimeout(MP.gT);MP.gT=setTimeout(mpGolfDone,0);}
function mpGolfDone(){clearTimeout(MP.gT);if(MP.gDone||!MP.inGame||state!=='holed')return;MP.gDone=true;$('gnextbox').classList.remove('on');var last=golf.idx>=golf.list.length-1;
  MP.myTurn=false;MP.doneSeq=MP.mySeq;state='mpwait';MP.cont=last?null:function(){golfStartHole(golf.idx+1);};
  mpSend({t:'turnEnd',tseq:MP.mySeq,rolls:[],golf:golf.scores.slice(),card:mpCard(),units:golf.idx+1,done:last});mpUi();}
function mpcOver(){if(!MP.inGame)return;mpcExitGame();show('mpover');mpUi();try{sfx('cheer');}catch(e){}}
function mpcHostGone(){clearTimeout(MP.rt);var w=MP.ws;MP.ws=null;try{if(w)w.close();}catch(e){}mpEnded('Lost the host phone (Player 1) for over a minute, so the party is over.');}
function mpEnded(why){MP.endWhy=why;var R=MP.room;mpcExitGame();mpLS('szParty_me',null);var w=MP.ws;MP.ws=null;try{if(w)w.close();}catch(e){}MP.on=false;clearTimeout(MP.rt);mpNet.awake(false);
  if(MP.isHost)mphStop();if(R&&R.phase!=='lobby'){MP.room=R;show('mpover');}else{show('mpjoin');mpJoinStat(why,true);}mpUi();}
function mpLeave(){if(MP.isHost&&MPH){mphSend('*',{t:'ended',why:'host'});var h=MPH;setTimeout(function(){if(MPH===h)mphStop();},300);}else mpSend({t:'leave'});setTimeout(function(){mpReset(false);state='title';show('title');},MP.isHost?350:150);}
function mpReset(keepJoin){clearTimeout(MP.rt);mpcExitGame();var w=MP.ws;MP.ws=null;try{if(w)w.close();}catch(e){}if(MP.isHost&&MPH)mphStop();
  MP.on=false;MP.isHost=false;MP.joined=false;MP.seat=0;MP.token='';MP.room=null;MP.out=[];MP.lostAt=0;MP.peek=false;mpLS('szParty_me',null);mpNet.awake(false);if(!keepJoin)mpUi();else mpUi();}

// ---------------- screens ----------------
function mpToast(t){flash(t);}
function mpBanner(a,b){var e=$('gturn');if(!e||!e.classList)return;if(MODE==='golf'){clearTimeout(gTurnT);e.classList.remove('on');return;} /* v24: no hole pop-up in Party golf (turn bar + vibration remain) */var gq=false;e.className='p'+((MP.seat-1)%2+1)+(gq?' q':'');e.querySelector('b').textContent=a;e.querySelector('span').textContent=b;void e.offsetWidth;e.classList.add('on');clearTimeout(gTurnT);gTurnT=setTimeout(function(){e.classList.remove('on')},gq?GOLF_POP_MS+10:2200);}
function mpJoinStat(t,err){var e=$('mpjstat');e.textContent=t;e.classList.toggle('err',!!err);}
function mpOpenMenu(){golf.mpPick=false;$('modesp').classList.remove('on');show('mpmenu');}
function mpOpenJoin(){MP.typed='';mpCodeShow();mpJoinStat('Type the 4-digit code shown on the host phone');show('mpjoin');}
function mpCodeShow(){var t=MP.typed||'',c=$('mpcode').children;for(var i=0;i<4;i++){c[i].textContent=t[i]||'';c[i].classList.toggle('cur',i===t.length);}$('mpjgo').disabled=t.length!==4;}
function mpKey(k){if(MP.on&&!MP.seat)return;var t=MP.typed||'';if(k==='del')t=t.slice(0,-1);else if(k==='go'){if(t.length===4)mpJoin(t);return;}else if(t.length<4)t+=k;MP.typed=t;mpCodeShow();if(t.length===4&&k!=='del')mpJoinStat('Tap ✓ to join party '+t);}
function mpJoin(code,addr){audio();mpReset(true);MP.on=true;MP.isHost=false;MP.code=code;MP.token='';MP.seat=0;show('mpjoin');MP.typed=code;mpCodeShow();
  if(addr){MP.addr=addr;mpJoinStat('Joining party '+code+'…');mpcConnect();return;}
  mpJoinStat('Looking for party '+code+' on this Wi-Fi…');mpNet.discover(code);}
window.__szFound=function(code,addr){if(!MP.on||MP.seat||code!==MP.code)return;if(!addr){mpJoinStat('Could not find party '+code+'. Check the code, and that both phones are on the same Wi-Fi or hotspot.',true);MP.on=false;return;}
  MP.addr=addr;mpJoinStat('Found it! Joining…');mpcConnect();};
window.__szLink=function(){var l=mpNet.link();if(!l)return;var h=/[?&]h=([\d.]+)/.exec(l),p=/[?&]p=(\d+)/.exec(l),c=/[?&]c=(\d{4})/.exec(l);if(!h||!p||!c)return;
  if(MP.on&&MP.seat&&MP.code===c[1])return;if(MP.on&&MP.seat)return; // already in a party: ignore
  show(null);mpJoin(c[1],h[1]+':'+p[1]);};
function mpHost(){audio();mpReset(true);MP.on=true;MP.isHost=true;MP.seat=0;if(!mphStart()){MP.on=false;MP.isHost=false;return;}MP.code=MPH.code;MP.token=MPH.self;MP.room=mphRoom();show('mplobby');mpUi();}
function mpPickGame(m){if(!MP.isHost||!MPH||MPH.phase!=='lobby')return;if(m==='golf'){golf.mpPick=true;golfPacks();return;}mpSend({t:'game',game:{mode:m}});}
function mpQr(text){var cv=$('mpqr');if(!cv||!cv.getContext)return;var q;try{q=QR(0,'M');q.addData(text);q.make();}catch(e){return;}var n=q.getModuleCount(),qz=3,px=Math.floor(cv.width/(n+2*qz)),off=Math.floor((cv.width-px*n)/2),g=cv.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.fillStyle='#000';for(var r=0;r<n;r++)for(var c=0;c<n;c++)if(q.isDark(r,c))g.fillRect(off+c*px,off+r*px,px,px);cv.setAttribute('data-qr',text);}
function mpCols(n){return '<colgroup><col class="cn"><col span="'+(n===10?9:n)+'">'+(n===10?'<col class="c10">':'')+'<col class="ct"></colgroup>';}
function mpCardHtml(R,full){if(!R||!R.game)return '';var g=R.game,h='',seats=R.seats||[];
  function row(s){var cl=(s.n===R.turn&&R.phase==='play'?'cur ':'')+(s.n===MP.seat?'me ':'')+(s.left?'left ':'')+(!s.on&&!s.left?'away ':'');
    return '<th class="'+cl+'pn"><span class="pd p'+s.n+'"></span>P'+s.n+(s.n===MP.seat?'<em>you</em>':'')+(s.left?'<em>left</em>':!s.on?'<em>📶'+(s.away?s.away+'s':'')+'</em>':'')+'</th>';}
  if(g.mode==='golf'){var P=GOLF_PACKS[g.pack]||GOLF_PACKS.classic,L=(GOLF_ROUNDS[g.round]||GOLF_ROUNDS.front).holes,ch=L.length>9?[[0,9],[9,L.length]]:[[0,L.length]];
    ch.forEach(function(c,ci){var t='<table class="mpt">'+mpCols(c[1]-c[0])+'<tr><th class="hn">Hole</th>',pr='<tr class="par"><th>Par</th>',tp=0;for(var k=c[0];k<c[1];k++){t+='<td>'+(L[k]+1)+'</td>';pr+='<td>'+P.holes[L[k]].p+'</td>';tp+=P.holes[L[k]].p;}
      t+='<th>'+(ch.length>1?(ci?'In':'Out'):'Tot')+'</th></tr>'+pr+'<th>'+tp+'</th></tr>';
      seats.forEach(function(s){var a=(s.card&&s.card.g)||[],st=0;t+='<tr class="'+(s.n===R.turn&&R.phase==='play'?'cur':'')+'">'+row(s);for(var k=c[0];k<c[1];k++){var v=a[k];st+=v||0;var pp=P.holes[L[k]].p;t+='<td class="'+(v==null?'':v<pp?'u':v>pp?'o':'e')+'">'+(v==null?'':v)+'</td>';}t+='<th>'+st+'</th></tr>';});h+=t+'</table>';});}
  else{var gem=g.mode==='gem',t='<table class="mpt">'+mpCols(10)+'<tr><th class="hn">'+(gem?'Ball':'Frame')+'</th>';for(var i=0;i<10;i++)t+='<td>'+(i+1)+'</td>';t+='<th>'+(gem?'⭐':'Tot')+'</th></tr>';
    seats.forEach(function(s){var c=s.card||{};t+='<tr class="'+(s.n===R.turn&&R.phase==='play'?'cur':'')+'">'+row(s);for(var i=0;i<10;i++){var f=c.f&&c.f[i],tt=c.t&&c.t[i];
      if(gem)t+='<td class="gm">'+(f==null?'':f===0?'·':f===1?'⭐':'⭐⭐')+'</td>';else t+='<td'+(i===9?' class="f10"':'')+'><b>'+(f||'')+'</b><i>'+(tt==null?'':tt)+'</i></td>';}t+='<th>'+(c.s||0)+'</th></tr>';});h+=t+'</table>';}
  return h;}
function mpStandings(R){var golfM=R.game&&R.game.mode==='golf',s=(R.seats||[]).slice().filter(function(x){return x.card||!x.left});s.sort(function(a,b){if(a.left!==b.left)return a.left?1:-1;var x=(a.card&&a.card.s)||0,y=(b.card&&b.card.s)||0;return golfM?x-y:y-x;});return s;}
function mpUi(){var R=MP.room,lob=$('mplobby'),wait=$('mpwait'),bar=$('mpbar');document.body.classList.toggle('mpon',!!(MP.on&&MP.inGame));
  // lobby
  if(R&&lob.classList.contains('on')){var host=MP.isHost;lob.classList.toggle('host',host);$('mplcode').textContent=R.code||MP.code;$('mpladdr').textContent=R.addr?'Wi-Fi address '+R.addr:'';
    if(host&&R.addr){var u='http://'+R.addr+'/j?c='+R.code;if($('mpqr').getAttribute('data-qr')!==u)mpQr(u);}
    var ph='';for(var n=1;n<=MP_MAX;n++){var s=null;(R.seats||[]).forEach(function(x){if(x.n===n)s=x;});ph+='<div class="mpp'+(s?' in':'')+(s&&!s.on?' away':'')+'"><span class="pd p'+n+'"></span><b>'+pName(n)+'</b><i>'+(s?(n===MP.seat?'you':'')+(n===1?(n===MP.seat?' · ':'')+'host':'')+(!s.on?' 📶 '+(s.away||'')+'s':' ✓'):'waiting…')+'</i></div>';}
    $('mplplayers').innerHTML=ph;var on=(R.seats||[]).filter(function(x){return x.on}).length;
    $('mplyou').textContent=MP.seat?(host?'You are '+pName(1)+' (host). ':'You are '+pName(MP.seat)+'. ')+(host?(on<2?'Waiting for players to join…':on+' players ready'):'Waiting for Player 1 to start…'):'Connecting…';
    $('mplgame').textContent=mpGameName(R.game);Array.prototype.forEach.call(document.querySelectorAll('.mpg'),function(b){b.classList.toggle('sel',R.game&&b.getAttribute('data-g')===R.game.mode);});
    var st=$('mpstart');st.disabled=!(host&&on>=2);st.textContent=on>=2?'▶ Start ('+on+' players)':'▶ Start (need 2+ players)';}
  // in game: waiting panel / turn bar
  var inG=MP.on&&MP.inGame&&R&&R.phase==='play',showW=inG&&(!MP.myTurn||MP.peek),lost=MP.lostAt?Math.max(0,Math.ceil((MP_REJOIN_MS-(Date.now()-MP.lostAt))/1000)):0;
  wait.classList.toggle('on',!!showW);bar.classList.toggle('on',!!inG);
  if(inG){var tu=null,me=null;(R.seats||[]).forEach(function(x){if(x.n===R.turn)tu=x;if(x.n===MP.seat)me=x;});var verb=MODE==='golf'?'playing':'bowling',head,sub='';
    if(MP.lostAt){head='📶 Lost connection to the party';sub='Reconnecting… '+lost+' s';}
    else if(MP.myTurn){head='🎯 Your turn';sub='Close this to play';}
    else if(me&&me.done){head='✅ You are finished!';sub=tu?pName(tu.n)+' is '+verb+'…':'';}
    else if(tu&&!tu.on){head='📶 '+pName(tu.n)+' dropped out';sub='Waiting up to '+(tu.away||0)+' s for them to come back…';}
    else head=tu?(MODE==='golf'?'⛳ ':'🎳 ')+pName(tu.n)+' is '+verb+'…':'Waiting…';
    if(!MP.lostAt&&!MP.myTurn&&!(me&&me.done))sub=sub||'You are '+pName(MP.seat)+' · your '+mpUnitName().toLowerCase()+' is next after them';
    $('mpwhead').textContent=head;$('mpwsub').textContent=sub;$('mpwcard').innerHTML=mpCardHtml(R);$('mpwclose').style.display=MP.myTurn?'':'none';
    var chips='';(R.seats||[]).forEach(function(x){chips+='<span class="'+(x.n===R.turn?'cur ':'')+(x.n===MP.seat?'me ':'')+(x.left?'left':'')+'"><i class="pd p'+x.n+'"></i>P'+x.n+' '+((x.card&&x.card.s)||0)+'</span>';});
    bar.innerHTML=(MP.lostAt?'<b class="lost">📶 '+lost+'s</b>':MP.myTurn?'<b>Your turn</b>':'<b>'+(tu?'P'+tu.n+'\'s turn':'')+'</b>')+chips+'<em>📋</em>';}
  // final standings
  if($('mpover').classList.contains('on')&&R){var golfM=R.game&&R.game.mode==='golf',S=mpStandings(R),best=S.length?((S[0].card&&S[0].card.s)||0):0,win=S.filter(function(x){return !x.left&&((x.card&&x.card.s)||0)===best});
    $('mpotitle').textContent=R.phase==='over'?'🏆 Party results':'Party over';
    $('mpowin').innerHTML=(MP.endWhy&&R.phase!=='over'?'<div class="mpwhy">'+MP.endWhy+'</div>':'')+(R.phase==='over'?(win.length>1?'🤝 It\'s a tie! '+win.map(function(x){return pName(x.n)}).join(' & '):'🏆 '+pName(win[0]?win[0].n:1)+' wins!'):'')+
      '<ol>'+S.map(function(x){return '<li class="'+(x.n===MP.seat?'me':'')+(x.left?' left':'')+'"><span class="pd p'+x.n+'"></span>'+pName(x.n)+(x.n===MP.seat?' (you)':'')+(x.left?' (left)':'')+'<b>'+((x.card&&x.card.s)||0)+(R.game.mode==='gem'?' ⭐':'')+'</b></li>';}).join('')+'</ol>';
    $('mpocard').innerHTML=mpCardHtml(R);$('mpoagain').style.display=MP.on&&MP.isHost&&R.phase==='over'?'':'none';}
  if(typeof tvFix==='function'&&TV.on)tvFix();}
function mpPeek(){if(!(MP.on&&MP.inGame))return;MP.peek=!MP.peek;mpUi();}
// wire up
$('mparty').onclick=function(){audio();mpOpenMenu();};$('mpmclose').onclick=function(){show('title');markModes();$('modesp').classList.add('on');};
$('mphostbtn').onclick=function(){mpHost();};$('mpjoinbtn').onclick=function(){mpOpenJoin();};
$('mpjclose').onclick=function(){if(MP.on&&!MP.seat)mpReset(true);mpOpenMenu();};
Array.prototype.forEach.call(document.querySelectorAll('.mpk'),function(b){b.onclick=function(){mpKey(b.getAttribute('data-k'));};});
addEventListener('keydown',function(e){if(!$('mpjoin').classList.contains('on'))return;if(/^\d$/.test(e.key)){mpKey(e.key);e.preventDefault();}else if(e.key==='Backspace'&&(MP.typed||'').length){mpKey('del');e.preventDefault();e.stopPropagation();}},true);
$('mplclose').onclick=function(){mpLeave();};
Array.prototype.forEach.call(document.querySelectorAll('.mpg'),function(b){b.onclick=function(){mpPickGame(b.getAttribute('data-g'));};});
$('mpstart').onclick=function(){if(MP.isHost)mpSend({t:'start'});};
$('mpoagain').onclick=function(){if(MP.isHost)mpSend({t:'again'});};$('mpohome').onclick=function(){if(MP.on)mpLeave();else{MP.room=null;state='title';show('title');}};
$('mpwleave').onclick=function(){mpLeave();};$('mpwclose').onclick=function(){MP.peek=false;mpUi();};$('mpbar').onclick=function(){mpPeek();};
(function(){var homeRaw=$('home').onclick;$('home').onclick=function(){if(MP.on&&MP.inGame){mpPeek();return;}homeRaw.apply(this,arguments);};})();
// restore after a restart: a host page that comes back within a minute re-opens the same party; a player re-joins with their token
function mpOkSave(o,now){return !!(o&&typeof o==='object'&&typeof o.at==='number'&&o.at<=now+5000&&now-o.at<MP_REJOIN_MS&&/^\d{4}$/.test(String(o.code||'')));}
try{(function(){var now=Date.now(),hv0=mpLS('szParty_host'),me0=mpLS('szParty_me');
  if(!window.SZNet&&!MPQ){if(hv0)mpLS('szParty_host',null);if(me0)mpLS('szParty_me',null);} // no native relay: nothing to resume (MPQ = browser tests only, their relay runs on the box)
  if(hv0&&!(mpOkSave(hv0,now)&&hv0.phase!=='over'))mpLS('szParty_host',null);
  if(me0&&!(mpOkSave(me0,now)&&typeof me0.addr==='string'&&/^[\d.]+:\d+$/.test(me0.addr)))mpLS('szParty_me',null);})();
(function(){var link=mpNet.link();if(link){setTimeout(function(){window.__szLink.call(null);},0);MP.pendLink=link;}
  var hv=mpLS('szParty_host'),me=mpLS('szParty_me'),now=Date.now();
  if(hv&&now-hv.at<MP_REJOIN_MS&&hv.phase!=='over'&&me&&me.host&&mpOkSave(hv,now)){if(mphResume(hv)){MP.on=true;MP.isHost=true;MP.code=hv.code;MP.token=hv.self;MP.seat=0;MP.rejoining=true;MP.addr=mpNet.hostWs(MPH.port);setTimeout(function(){show(hv.phase==='lobby'?'mplobby':null);mpcConnect();},50);return;}}
  else if(hv)mpLS('szParty_host',null);
  if(me&&!me.host&&mpOkSave(me,now)){MP.on=true;MP.isHost=false;MP.code=me.code;MP.token=me.token;MP.addr=me.addr;MP.seat=0;MP.rejoining=true;setTimeout(function(){show('mpjoin');MP.typed=me.code;mpCodeShow();mpJoinStat('Getting you back into party '+me.code+'…');mpcConnect();},50);}
  else if(me)mpLS('szParty_me',null);})();
}catch(e){mpLS('szParty_host',null);mpLS('szParty_me',null);try{mpReset(true);}catch(e2){}MP.on=false;state='title';show('title');}
// a restored party that never comes back within 12 s is dropped and the player lands on the title screen
setTimeout(function(){if(MP.rejoining&&!MP.joined){mpLS('szParty_host',null);mpLS('szParty_me',null);try{if(MPH)mphStop();}catch(e){}try{mpReset(true);}catch(e){}MP.on=false;MP.rejoining=false;state='title';show('title');}},12000);
// never sit in 'mpwait' without a live party
setInterval(function(){if(state==='mpwait'&&!(MP.on&&MP.inGame)){state='title';show('title');document.body.classList.remove('playing');}},1000);
window.__MP={MP:MP,host:function(){return MPH;},ui:mpUi};
// ---------------- test / preview hooks ----------------
var Q=location.search;
var QM=/mode=(p100|gem|obst)/.exec(Q);if(QM)setMode(QM[1]);var GPQ=/golfpack=(\w+)/.exec(Q);if(GPQ)golfSetPack(GPQ[1]);var GCQ=/golfcourse=(\w+)/.exec(Q);if(GCQ)golfSetCourse(GCQ[1]);var GQ=/golfhole=(\d+)/.exec(Q);if(GQ){setMode('golf');var GR=/golfround=(\w+)/.exec(Q);golfStartRound(GR?GR[1]:'full');var gqi=golf.list.indexOf(+GQ[1]-1);if(gqi>0){for(var gk=0;gk<gqi;gk++)golf.scores[gk]=GOLF_HOLES[golf.list[gk]].p;golfStartHole(gqi);}if(Q.indexOf('golfcard')<0){clearTimeout(golf.cardT);$('golfcard').classList.remove('on');}
  if(Q.indexOf('golfshow')>=0&&R3.golfInfo){var gh=R3.golfInfo().hero,gw=golf.P.path,gm=gw[(gw.length-1)>>1],gm2=gw[Math.min(gw.length-1,((gw.length-1)>>1)+1)],mx=(gm[0]+gm2[0])/2,mz=(gm[1]+gm2[1])/2,vx=mx-gh.x,vz=mz-gh.z,vl=Math.hypot(vx,vz)||1;
    var sx2=/golfshow=(-?[\d.]+)/.exec(Q),ds=sx2?+sx2[1]:3.2;window.__cam=[mx+vx/vl*ds+vz/vl*1.2,1.25,mz+vz/vl*ds-vx/vl*1.2,(mx*0.55+gh.x*0.45),0.55,(mz*0.55+gh.z*0.45)];}
  if(Q.indexOf('golftop')>=0){var gx0=1e9,gx1=-1e9,gz0=1e9,gz1=-1e9;golf.P.poly.forEach(function(p){gx0=Math.min(gx0,p[0]);gx1=Math.max(gx1,p[0]);gz0=Math.min(gz0,p[1]);gz1=Math.max(gz1,p[1]);});
    var gcx=(gx0+gx1)/2,gcz=(gz0+gz1)/2,gh=Math.max((gz1-gz0)*1.05,(gx1-gx0)*1.9)+1.2;window.__cam=[gcx,gh,gcz+gh*0.42,gcx,0,gcz-0.1];}
  if(Q.indexOf('golfdebug')>=0&&R3.golfDbg){R3.golfDbg(true);var dx0=1e9,dx1=-1e9,dz0=1e9,dz1=-1e9;golf.P.poly.forEach(function(p){dx0=Math.min(dx0,p[0]);dx1=Math.max(dx1,p[0]);dz0=Math.min(dz0,p[1]);dz1=Math.max(dz1,p[1]);});
    var dcx=(dx0+dx1)/2,dcz=(dz0+dz1)/2,dtn=Math.tan(26*Math.PI/180),dasp=innerWidth/innerHeight,dh=Math.max((dz1-dz0)/2+0.5,((dx1-dx0)/2+0.5)/dasp)/dtn;window.__cam=[dcx,dh,dcz+0.001,dcx,0,dcz];setTimeout(function(){Array.prototype.forEach.call(document.body.children,function(e){if(e.tagName!=='CANVAS'&&e.tagName!=='SCRIPT')e.style.visibility='hidden';});},1200);}}
if(Q.indexOf('golfpick')>=0){setMode('golf');newGame();golfPick();}if(Q.indexOf('golfpacks')>=0){setMode('golf');newGame();}
if(Q.indexOf('modespanel')>=0)$('modesbtn').onclick();if(Q.indexOf('bgpick')>=0){renderPicker();$('picker').classList.add('on');}if(/[?&]ball=(\d+)/.test(location.search)&&R3&&R3.setBall)R3.setBall(+/[?&]ball=(\d+)/.exec(location.search)[1]);if(location.search.indexOf('ballpick')>=0)$('ballbtn').onclick();var QC=/cam=([-\d.,]+)/.exec(Q);if(QC)window.__cam=QC[1].split(',').map(Number);
window.__bowl={step:step,throwBall:throwBall,get state(){return state},rolls:function(){return rolls}};
if(Q.indexOf('selftest')>=0){var out=[];[[0,0,-8],[0.03,0,-9],[-0.05,0.08,-7],[-0.15,0,-8],[0.1,-0.05,-8.5],[-0.3,-0.35,-7],[0,0,-5.5],[0.06,0,-8],[-0.08,0,-8],[-0.2,0,-8],[0.2,0,-8],[0,0.1,-8],[-0.35,0,-8],[0.4,0,-8]].forEach(function(t){
  newGame();throwBall(t[0],t[1],t[2]);for(var i=0;i<1200&&state==='roll';i++)step(DT);out.push(t.join(',')+' => '+rolls.join('/')+' gutter:'+ball.inGutter);clearTimeout(popTimer);});
  var d=document.createElement('pre');d.id='result';d.textContent=out.join('\n');document.body.appendChild(d);}
if(Q.indexOf('fullgame')>=0){newGame();var n=0;var iv=setInterval(function(){for(var k=0;k<90&&state==='roll';k++)step(DT);
  if(state==='aim'){n++;throwBall((Math.random()-.5)*0.4,(Math.random()-.5)*0.2,-6-Math.random()*4,Math.round((Math.random()*2-1)*4)/4);}
  if(state==='over'||n>40){clearInterval(iv);var d=document.createElement('pre');d.id='result';d.textContent='throws:'+n+' state:'+state+' rolls:'+rolls.join(',')+' total:'+totalScore(rolls)+' shown:'+$('final').textContent;document.body.appendChild(d);}},50);}
var IH=/introhold=([\d.]+)/.exec(Q);if(IH){var ihv=+IH[1];setInterval(function(){introT=ihv},5);}
if(Q.indexOf('hookroll')>=0){newGame();rolls.push(10,7,3,9,0);updateHud();var hm=/hookroll=(\d+)/.exec(Q),hn=hm?+hm[1]:100;throwBall(0.36,-0.12,-7.5,-1);for(var hi=0;hi<hn&&state==='roll';hi++)step(DT);forcedDt=hn/60*0.37;if(R3)R3.snap();}
if(Q.indexOf('hooktest')>=0){var ho=[];[[0.3,-0.1,-8,-1],[0.3,-0.1,-8,0],[-0.3,0.1,-8,1],[0,0,-5.5,1],[0,0,-10.5,-1],[0.35,-0.12,-7.5,-1]].forEach(function(t){newGame();throwBall(t[0],t[1],t[2],t[3]);var xs=[];
  for(var i=0;i<1200&&state==='roll';i++){step(DT);if(i%20===0)xs.push(ball.x.toFixed(2)+'@'+ball.z.toFixed(1));}ho.push(t.join(',')+' => pins '+rolls.join('/')+' gutter:'+ball.inGutter+' path '+xs.slice(0,9).join(' '));clearTimeout(popTimer);});
  var hd=document.createElement('pre');hd.id='result';hd.textContent=ho.join('\n');document.body.appendChild(hd);}
if(Q.indexOf('aimhook')>=0){newGame();rolls.push(10,7,3,9,0);updateHud();ball.x=0.36;window.__previewSwipe={vx:-0.12,vz:-7.5,hook:-1};}
if(Q.indexOf('voiceready')>=0){audio();var vt0=performance.now(),vlog=[];var vi=setInterval(function(){var n=Object.keys(VBUF).length;vlog.push(n);if(n>=Object.keys(window.VOICE_CLIPS||{}).length||performance.now()-vt0>20000){clearInterval(vi);
  var d=document.createElement('pre');d.id='result';d.textContent='voice decoded '+n+'/'+Object.keys(window.VOICE_CLIPS||{}).length+' in '+Math.round(performance.now()-vt0)+' ms';document.body.appendChild(d);}},50);}
if(Q.indexOf('audiotest')>=0){audio();setTimeout(function(){var err='none';try{newGame();throwBall(0,0,-8.5,0);for(var i=0;i<400&&state==='roll';i++)step(DT);}catch(e){err=String(e)}
  var d=document.createElement('pre');d.id='result';d.textContent='ctx:'+(AC&&AC.state)+' samples:'+SAMPLES.filter(Boolean).map(function(b){return b.duration.toFixed(2)+'s'}).join(',')+' knocks:'+snd.count+' rumble:'+!!snd.rum+' rolls:'+rolls.join('/')+' err:'+err+' voice:'+Object.keys(VBUF).sort().map(function(k){return k+'='+VBUF[k].duration.toFixed(2)}).join(',')+' sayStrike:'+(voiceUntil=0,say('strike',0.01)).toFixed(2)+' fxDuckTarget:'+(FX?'ok':'none')+' theme:'+(pickTheme('icy'),localStorage.getItem('strikeZoneTheme'));document.body.appendChild(d);},1500);}
var PQ=/photopop=(\w+)/.exec(Q);if(PQ){newGame();introT=0;var pp={strike:['p_slide','STRIKE!'],spare:['p_spare','SPARE!'],gutter:['p_grumpy','Gutter ball!']}[PQ[1]];if(pp){tvShow(pp[0],pp[1]);clearTimeout(tvTimer);}}
if(Q.indexOf('overshot')>=0){newGame();rolls=[10,7,3,9,0,10,8,1,10,10,9,1,8,2,10,10,10,9];state='roll';gameOver();hsPending=null;}
if(Q.indexOf('sparepop')>=0){newGame();introT=0;rolls.push(10,7,3,9,0,6,4);updateHud();tvShow('p_spare','SPARE!');clearTimeout(tvTimer);}
if(Q.indexOf('lineup')>=0){newGame();introT=0;var LM=/lineup=(\d)/.exec(Q),half=LM?+LM[1]:0;pins.forEach(function(p,i){var k=half===1?i:half===2?i-5:i;if(half&&(k<0||k>4)){p.x=99;return;}p.x=half?(k-2)*0.12:(i-4.5)*0.11;p.z=HEADZ+0.9;});
  document.body.classList.remove('playing');window.__cam=half?[0,0.26,HEADZ+1.55,0,0.2,HEADZ+0.9]:[0,0.3,HEADZ+2.4,0,0.2,HEADZ+0.9];}
var TQ=/theme=(\w+)/.exec(Q);if(TQ&&THEMES[TQ[1]]){themeId=TQ[1];applyTheme(themeId);}
if(Q.indexOf('pickershow')>=0){renderPicker();$('picker').classList.add('on');}
if(Q.indexOf('onepinshot')>=0){newGame();introT=0;rolls.push(10,7,3,9,0,10,7,2);updateHud();pins.forEach(function(p,i){if(i!==6)p.removed=true;});updateHud();
  flash('2 pins! One left!');clearTimeout(msgTimer);$('msg').style.opacity=1;}
if(Q.indexOf('eventtest')>=0){var said=[],realSay=say;say=function(k){said.push(k);return 0};var eo=[];
  // [label, rolls before this ball, pins knocked by this ball]
  [['first ball leaves 1',[],9],['second ball leaves 1',[6],3],['spare',[6],4],['strike',[],10],['first ball leaves 2',[],8],['gutter',[],0,true]].forEach(function(c){
    newGame();clearTimeout(popTimer);rolls=c[1].slice();var st=playState(rolls).standing;setupPins(true);
    if(c[1].length){for(var i=0;i<10-st;i++)pins[i].removed=true;}var live=livePins();for(var j=0;j<c[2];j++)live[j].hit=true;
    ball.inGutter=!!c[3];said=[];state='roll';endRoll();clearTimeout(popTimer);eo.push(c[0]+'='+(said.join(',')||'none')+' text:"'+$('msg').textContent+'" tv:'+($('tv').classList.contains('on')?$('tvcap').textContent:'-'));tvHide();});
  say=realSay;var ed=document.createElement('pre');ed.id='result';ed.textContent=eo.join('\n');document.body.appendChild(ed);}
if(Q.indexOf('p100test')>=0){var po=[];setMode('p100');var throws=[[0,0,-8],[0.03,0,-9],[-0.05,0.08,-7],[-0.15,0,-8],[0.1,-0.05,-8.5],[-0.3,-0.35,-7],[0,0,-5.5],[0.2,0,-8],[0.3,-0.1,-8,-1],[0,0,-10.5]];
  [['grid',gridPairs],['brute',null]].forEach(function(cfg){var tot=0,steps=0,mx=0;throws.forEach(function(t){newGame();PAIRS=cfg[1];throwBall(t[0],t[1],t[2],t[3]||0);var n=0;
      while(state==='roll'&&n<1200){var a=performance.now();step(DT);p100Settle();var d=performance.now()-a;tot+=d;steps++;if(d>mx)mx=d;n++;}
      if(cfg[0]==='grid')po.push(t.join(',')+' => '+rolls.join('/')+' gutter:'+ball.inGutter+' rollTime:'+rollTime.toFixed(2)+'s');tvHide();});
    po.push(cfg[0]+' physics step: avg '+(tot/steps).toFixed(3)+' ms, max '+mx.toFixed(2)+' ms over '+steps+' steps');});
  PAIRS=gridPairs;var pd=document.createElement('pre');pd.id='result';pd.textContent=po.join('\n');document.body.appendChild(pd);}
if(Q.indexOf('hsdump')>=0){var hd2=document.createElement('pre');hd2.id='result';hd2.textContent=JSON.stringify({list:HS.load(),ini:HS.lastInitials()});document.body.appendChild(hd2);}
if(Q.indexOf('hswrite')>=0){HS.add(150,'ZOE','2026-10-19');HS.add(90,'MAX','2026-10-19');}
if(Q.indexOf('hsflow')>=0){var fo=[];try{localStorage.removeItem(HS.KEY)}catch(e){}[200,180,160,140,120].forEach(function(v){HS.add(v,'TST')});
  [[100,'below 5th'],[120,'ties 5th'],[121,'beats 5th']].forEach(function(t){newGame();rolls=[];for(var i=0;i<20;i++)rolls.push(0);state='roll';
    var ov=Math.floor(t[0]);TS=(function(o){return function(){return ov}})(TS);hsPending=null;gameOver();fo.push(t[1]+':'+(hsPending!==null?'initials':'skip')+':'+($('over').classList.contains('on')?'over':''));});
  var fd=document.createElement('pre');fd.id='result';fd.textContent=fo.join(' ');document.body.appendChild(fd);}
if(Q.indexOf('hsentry')>=0){try{localStorage.removeItem(HS.KEY);localStorage.setItem(HS.IKEY,'ROK')}catch(e){}[[187,'ACE'],[142,'PRO'],[118,'ROK'],[96,'NEW']].forEach(function(e,i){HS.add(e[0],e[1],'2026-10-1'+i)});try{localStorage.setItem(HS.IKEY,'ROK')}catch(e){}
  state='over';$('final').textContent=163;show('over');hsPending=163;openInitials(163);}
if(Q.indexOf('hsboard')>=0){try{localStorage.removeItem(HS.KEY)}catch(e){}[[187,'ACE'],[142,'PRO'],[118,'ROK'],[96,'NEW']].forEach(function(e,i){HS.add(e[0],e[1],'2026-10-1'+i)});var rr=HS.add(163,'ROK','2026-10-19');openBoard(rr.rank);}
if(Q.indexOf('tvshot')>=0){newGame();rolls.push(10,7,3,9,0);updateHud();introT=0;var tm=/tvshot=(\w+)/.exec(Q),tk=tm?tm[1]:'strike';$('tv').style.transition='none';
  tvShow({strike:'p_slide',spare:'p_spare',gutter:'p_grumpy'}[tk],{strike:'STRIKE!',spare:'SPARE!',gutter:'Gutter ball!'}[tk]);clearTimeout(tvTimer);}
if(Q.indexOf('demo')>=0){newGame();if(MODE==='gem'){[1,0,1,2,0].forEach(function(st,k){gemLog.push({gem:k,hit:st>0,all:st>1,stars:st});rolls.push(st>1?10:7);});}else if(MODE!=='p100')rolls.push(10,7,3,9,0,10,8,1);else rolls.push(87,13,100,100,64,30);
  var lm=/layout=(\d)/.exec(Q);if(lm){obstLayout=+lm[1];}var im=/intro=([\d.]+)/.exec(Q);if(im)introT=+im[1];updateHud();}
if(Q.indexOf('gemover')>=0){setMode('gem');newGame();[1,2,0,1,1,0,1,2,0,1].forEach(function(st,k){gemLog.push({gem:k,hit:st>0,all:st>1,stars:st});rolls.push(5);});gameOver();}
if(Q.indexOf('midroll')>=0){newGame();rolls.push(10,7,3,9,0);updateHud();var m=/midroll=(\d+)/.exec(Q);var lm2=/layout=(\d)/.exec(Q);if(lm2)obstLayout=+lm2[1];var tx=/tx=(-?[\d.]+)/.exec(Q),tv=/tvx=(-?[\d.]+)/.exec(Q);throwBall(tx?+tx[1]:0.02,tv?+tv[1]:0,-8.5);var ns=m?+m[1]:150;for(var i=0;i<ns&&state==='roll';i++){step(DT);modeStep(DT);}if(R3)R3.snap();updateHud();}
window.__szBooted=true;
})();
</script></body></html>
