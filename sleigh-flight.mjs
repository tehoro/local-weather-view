// The team is backlit against the sky. Coordinates in metres, y down, z away.
// Project the gallop and harness in world space so both rows follow the climb.
const {sin,cos}=Math;
function ease(a,b,t){
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u)
}
function camera(t,w,h){
  const away=.34+.36*ease(2,7,t);
  const depth=16+.72*t*t;
  const focal=Math.min(w,h*1.7)*.86;
  const slope=.16+.18*ease(2,6,t);
  const cx=w*(-.60+.58*(1-Math.exp(-.52*t))+.108*t+.28*ease(6.3,9.2,t));
  const rise=Math.min(1,w/h/1.37);
  const cy=h*(.613-.052*t-.017*sin(t*.93)+.064*rise-.025*ease(4,6.9,t));
  return (x,y,z)=>{
    const u=x*cos(away)-z*sin(away),v=x*sin(away)+z*cos(away);
    const k=focal/(depth+v);
    return [cx+k*u,cy+k*(y-x*slope-v*.11),k]
  }
}
export function departure(c,t,w,h,glow,spark){
  const project=camera(t,w,h);
  const ink='#060b15', gilt='#94623c';
  c.lineCap='round';c.lineJoin='round';
  function line(points,r,col=ink){
    c.beginPath();
    for(const [x,y] of points)c.lineTo(x,y);
    c.strokeStyle=col;c.lineWidth=r;c.stroke()
  }
  function ellipse(x,y,rx,ry,col,angle=0){
    c.fillStyle=col;c.beginPath();c.ellipse(x,y,rx,ry,angle,0,Math.PI*2);c.fill()
  }
  function taper(a,b,r,s,col){
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1;
    const nx=dy/len,ny=-dx/len;
    c.beginPath();c.moveTo(a[0]+r*nx,a[1]+r*ny);c.lineTo(b[0]+s*nx,b[1]+s*ny);
    c.lineTo(b[0]-s*nx,b[1]-s*ny);c.lineTo(a[0]-r*nx,a[1]-r*ny);
    c.fillStyle=col;c.fill();
    ellipse(a[0],a[1],r,r,col);ellipse(b[0],b[1],s,s,col)
  }
  // The wake persists briefly behind the runners, sinking and dispersing.
  c.save();c.globalCompositeOperation='lighter';
  for(let i=1;i<235;i++){
    const age=2.2*i/235;
    if(t<age)break;
    const [x,y,k]=camera(t-age,w,h)(-1,.56,.36*sin(36*i));
    const d=k*(.027+.022*cos(1.4*i))*(1-age/2.3);
    const px=x-k*age*(1.1+.32*cos(i*7)),py=y+k*age*(.18*age+.26*sin(11*i));
    if(d>.05){
      ellipse(px,py,d,d,'#ffcb82');
      if(i%6===0)glow(c,px,py,d*7,.38)
    }
  }
  c.restore();
  const bob=.052*sin(t*4);
  const team=[];
  for(const side of [1,-1]){
    let last=project(.95,bob-.24,side*.49);
    for(let j=0;j<5;j++){
      const lead=j===4;
      const x=3.45+j*2.79+(lead?0:side*.27);
      const z=lead?0:.81*side;
      const phase=8.6*t-j*1.23+(lead?0:side*.56);
      const y=.094*cos(phase)+.033*sin(t*3+j);
      const neck=project(x+.49,y-.16,z);
      c.beginPath();c.moveTo(last[0],last[1]);
      c.quadraticCurveTo((last[0]+neck[0])/2,(last[1]+neck[1])/2+.18*neck[2],neck[0],neck[1]);
      c.strokeStyle='#331f1a';c.lineWidth=Math.max(.48,neck[2]*.023);c.stroke();
      last=neck;
      if(!lead||side===1)team.push({x,y,z,lead,phase,k:neck[2]})
    }
  }
  for(const {x,y,z,phase,lead,k} of team.sort((a,b)=>a.k-b.k)){
    const at=(dx,dy,dz=0)=>project(x+dx,y+dy,z+dz);
    const fur=c.createLinearGradient(0,at(0,-.46)[1],0,at(0,.23)[1]);
    fur.addColorStop(0,lead?'#98a1ac':z>0?'#353946':'#292f3d');
    fur.addColorStop(.42,lead?'#43495c':z>0?'#141825':'#0c0e19');
    fur.addColorStop(1,lead?'#232c40':ink);
    const shade=lead?'#232839':ink;
    const hip=at(-.42,-.05),shoulder=at(.4,-.08);
    for(const side of [1,-1]){
      const a=phase+.52*side,reach=cos(a),flex=sin(a);
      for(const fore of [false,true]){
        // Shoulder, carpus, fetlock and hoof. The hock bends the other way.
        const q=fore?1:-1,dz=.15*side;
        const top=at(q*.40,-.02,dz);
        const knee=at(q*(.39+.27*reach)+.10,.30-.07*reach,dz);
        const joint=at(q*(.4+.55*reach-.16*flex)-.065,.54-.15*reach*reach,dz);
        const toe=at(q*(.40+.78*reach-.12*flex)-.065,.76-.33*reach*reach+.055*flex,dz);
        const leg=side===1?shade:fur;
        taper(top,knee,k*(fore?.115:.154),k*.068,leg);
        taper(knee,joint,k*.064,k*.036,leg);
        taper(joint,toe,k*.039,k*.027,shade);
        ellipse(toe[0],toe[1],k*.067,k*.038,ink,-.34*reach)
      }
    }
    taper(hip,at(-.79,-.11+.05*sin(phase)),k*.112,k*.04,shade);
    taper(hip,shoulder,k*.247,k*.286,fur);
    line([at(-.52,-.29),at(.42,-.34)],k*.012,'#8f95a6');
    const nod=.052*sin(phase);
    const poll=at(.71,-.62+nod);
    taper(shoulder,poll,k*.241,k*.138,fur);
    taper(poll,at(1.08,-.5+nod),k*.148,k*.083,shade);
    line([at(.61,-.75+nod),at(.76,-.785+nod),at(1.04,-.61+nod)],.016*k,'#aca495');
    const muzzle=at(1.1,-.50+nod);
    ellipse(muzzle[0],muzzle[1],k*.062,k*.054,ink);
    for(const s of [1,-1]){
      const pt=(u,v)=>at(.72+u,-.68+nod+v,s*(.05-.45*v));
      taper(pt(-.06,.016),pt(-.32,-.085),k*.074,k*.01,fur);
      const beam=[pt(0,0),pt(-.21,-.21),pt(-.34,-.46),pt(-.29,-.63),pt(-.13,-.74)];
      line(beam,k*.036,shade);
      for(const [j,u,v] of [[1,-.08,-.43],[2,-.51,-.68],[3,-.29,-.84],[0,.18,-.2]]){
        taper(beam[j],pt(u,v),k*.024,k*.007,shade)
      }
    }
    line([at(.38,-.42,-.12),at(.6,-.16,-.15),at(.73,-.12,-.08)],k*.074,'#4e2620');
    const bell=at(.62,-.10,-.17);
    if(lead)spark(c,bell[0],bell[1],k*(.27+.05*sin(t*7)));
    else glow(c,bell[0],bell[1],k*.092)
  }
  // Santa, waving from the near side. Project the runners separately.
  const origin=project(0,bob,0), k=origin[2];
  for(const z of [.52,-.52]){
    const at=(u,v)=>project(u,bob+v,z);
    line([at(-1.66,.45),at(-1.21,.57),at(1.23,.57),at(1.55,.47),at(1.64,.25),at(1.54,.14),at(1.43,.18)],.061*k,'#482c24');
    line([at(-1.25,.55),at(1.21,.55),at(1.54,.46)],.017*k,gilt);
    for(const u of [-1,0,1])line([at(u,.21),at(u-.12,.56)],.074*k,ink)
  }
  c.save();
  c.translate(origin[0],origin[1]);c.rotate(-.15-.13*ease(1,6,t)+.026*sin(4*t));
  c.scale(k,k);
  const velvet='#260e1a',wool='#444451';
  ellipse(-.83,-.46,.6,.72,'#17111d',-.48);
  ellipse(-1.12,-1.1,.21,.13,'#271520',.25);
  ellipse(.05,-.53,.47,.59,velvet);
  ellipse(.13,-1.12,.28,.32,wool);
  ellipse(.28,-1.12,.18,.145,'#523331');
  ellipse(.43,-1.11,.076,.066,'#8b5140');
  taper([.27,-1.01],[.28,-.59],.209,.046,wool);
  taper([.08,-1.4],[-.45,-1.25],.229,.04,velvet);
  ellipse(-.46,-1.23,.10,.10,wool);
  line([[-.35,-1.33],[-.05,-1.56],[.11,-1.62],[.25,-1.56],[.35,-1.36]],.018,'#8b7e78');
  line([[-.16,-1.27],[.33,-1.35]],.115,wool);
  line([[.14,-.82],[.41,-.55],[.75,-.69]],.21,velvet);
  ellipse(.8,-.68,.13,.11,'#3c2530');
  line([[.81,-.68],[1.04,-.22]],.025,ink);
  const wave=.55*sin(t*7);
  const glove=[-.53+.33*sin(wave),-.98-.4*cos(wave)];
  line([[0,-.7],[-.53,-.98],glove],.219,velvet);
  ellipse(...glove,.125,.16,'#241e28',wave);
  ellipse(glove[0]+.085,glove[1]+.034,.08,.059,'#241e28');
  c.beginPath();c.moveTo(-1.54,-.96);
  c.bezierCurveTo(-.8,-1,.34,.39,1.12,-.59);
  c.bezierCurveTo(1.49,-.8,1.5,-.29,1.26,-.38);
  c.quadraticCurveTo(1.37,.22,.75,.29);
  c.lineTo(-.93,.29);c.quadraticCurveTo(-1.38,.21,-1.54,-.96);
  const lacquer=c.createLinearGradient(0,-.86,0,.26);
  lacquer.addColorStop(0,'#581e23');lacquer.addColorStop(.74,'#1f0f1b');lacquer.addColorStop(1,'#170d17');
  c.fillStyle=lacquer;c.fill();c.strokeStyle='#825233';c.lineWidth=.023;c.stroke();
  line([[-1.09,.14],[.74,.14],[1.05,.029]],.03,gilt);
  glow(c,1.29,-.18,.56);spark(c,1.29,-.18,.21);
  c.restore()
}
