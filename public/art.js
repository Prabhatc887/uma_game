// The player sprites and scenery are drawn on a low-res pixel grid.
(() => {
  const palettes = [
    ['#222662','#343dc0','#317bff','#5acaff','#b4f6ff','#57f9ff','#ff595c','#ffc644'],
    ['#461b60','#8c247c','#e93d96','#ff78b8','#ffd4dc','#ff86ca','#ff952b','#ffec6b'],
    ['#133864','#086976','#0eb690','#46ebba','#b7ffcc','#8effc7','#ee5b45','#ffba50'],
    ['#512055','#a33339','#f06626','#ffaf33','#fff7ba','#ffba31','#37b4ec','#aafaff'],
    ['#301c71','#5c26bc','#855bff','#ba8bff','#eadfff','#ce9cff','#31cbec','#abffef'],
    ['#312055','#a74826','#ed961e','#ffdc32','#fffdb0','#fff560','#6f42da','#bb84ff'],
    ['#25284e','#555781','#979eca','#dcdfff','#fff','#64fff3','#fa396f','#ff878c'],
    ['#481939','#901f44','#ee3343','#ff7758','#ffd7b6','#ff805e','#844eff','#c78eff']
  ];
  function grid(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const rect = (x,y,w,h,c) => {
      ctx.fillStyle = c;
      ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));
    };
    function box(x,y,w,h,c,r=1) {
      for(let i=0; i<r; i++) {
        rect(x+r-i,y+i,w-2*(r-i),1,c);
        rect(x+r-i,y+h-i-1,w-2*(r-i),1,c);
      }
      rect(x,y+r,w,h-2*r,c);
    }
    return {canvas,ctx,rect,box};
  }

  const sprites = new Map();
  function robot(index, head=false, blink=false) {
    const key = [index,head,blink].join();
    if(sprites.has(key)) return sprites.get(key);
    const {canvas,rect:r,box:b,ctx} = grid(head?31:44,head?26:42);
    if(head) ctx.translate(-7,-1);
    const [dark,shade,main,lit,shine,eye,cloth,thread] = palettes[index];
    const ink = '#0d0b29', joint = '#3a3463', white='#fff';
    // Boots, legs, and the power pack.
    b(11,24,14,10,ink,2); b(12,25,11,7,shade,1); r(13,26,2,4,lit);
    b(15,31,19,8,ink,2); r(22,36,4,4,ink);
    r(16,34,5,3,joint); r(27,34,5,3,joint);
    for(const [x,y] of [[11,36],[26,36]]) {
      b(x,y-1,12,7,ink,2); b(x+1,y,10,5,dark,1);
      b(x+1,y,10,3,main,1); r(x+3,y,6,1,lit); r(x+8,y+1,2,1,shine);
      r(x+2,y+4,8,1,shade); r(x+8,y+4,2,1,lit);
    }
    b(16,23,18,13,ink,3); b(17,24,16,10,dark,2);
    b(19,25,14,7,main,2); r(20,27,12,3,lit); r(21,28,9,1,shine);
    b(23,27,7,5,ink); r(24,28,5,2,eye); r(25,28,3,1,white);
    r(21,33,9,1,shade); r(24,33,4,1,lit);
    // Windblown scarf.
    for(let x=0; x<23;x++) {
      const y=21+Math.round(1.6*Math.sin(.34*x-2));
      const h=x<5 ? 6-Math.min(3,x) : 5;
      r(x,y,1,h+2,ink);
      if(x>0) {r(x,y+1,1,h,'#a02250'); r(x,y+1,1,h-1,cloth); r(x,y+1,1,1,thread);}
    }
    b(15,22,19,6,ink,1); r(16,23,17,3,cloth); r(18,24,14,1,thread);
    r(18,26,12,1,'#a02250');
    // Back arm and raised fist.
    b(10,25,11,11,ink,3); b(11,26,9,8,shade,2);
    b(12,26,7,4,main,1); r(13,26,5,1,lit); r(12,27,2,2,shine);
    b(12,30,10,8,ink,2); b(13,31,8,6,dark);
    b(14,31,7,4,main); r(15,31,4,1,lit); r(19,32,1,2,shine);
    r(14,35,5,1,shade); r(17,34,1,2,dark);
    b(31,27,8,7,ink,1); r(33,29,4,3,joint);
    b(34,22,10,11,ink,2); b(35,23,8,9,dark,1);
    b(35,23,8,7,shade,1); b(35,23,7,5,main);
    r(36,23,5,1,lit); r(40,24,2,1,shine);
    r(38,26,4,1,dark); r(39,28,3,1,dark);
    b(33,25,5,6,ink); r(34,26,3,4,main); r(34,26,3,1,lit);
    // Helmet, antenna and headset.
    r(17,3,3,6,ink); r(18,3,1,5,lit);
    b(15,0,7,6,ink,2); b(16,1,5,4,cloth); r(17,1,3,2,thread); r(17,2,1,1,white);
    b(10,6,27,19,ink,4); b(11,7,25,17,dark,4);
    b(11,7,25,15,shade,4); b(12,7,24,13,main,3);
    b(14,7,20,7,lit,2); r(17,7,13,1,shine); r(16,8,6,1,white);
    r(14,9,3,1,shine); r(13,10,2,1,shine); r(15,11,20,7,main);
    b(15,11,23,13,ink,3); b(16,12,21,11,dark,3);
    b(17,12,20,10,'#100f31',2); r(19,12,16,1,shade);
    r(17,14,2,3,joint); r(19,13,3,1,joint);
    r(20,22,14,1,lit); r(23,23,9,1,main);
    for(const x of [23,31]) {
      if(blink) r(x,18,3,1,eye);
      else {
        b(x-1,14,5,7,eye+'27');
        r(x,15,3,5,eye); r(x+1,15,1,4,white); r(x,15,3,1,shine);
      }
    }
    b(8,13,8,9,ink,2); b(9,14,6,7,shade);
    r(10,14,4,1,lit); r(9,15,4,4,main); r(9,15,1,3,lit); r(11,16,2,3,dark);
    r(11,16,1,2,eye); r(19,21,2,1,shade);
    const url=canvas.toDataURL();
    sprites.set(key,url);
    return url;
  }
  window.robot = robot;

  function randomSequence(seed) {
    return () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  }

  function platform(index) {
    const {canvas,rect:r} = grid(72,21);
    const rand = randomSequence(81462+index);
    const [,shade,main,lit,shine,eye]=palettes[index];
    const ink='#100d29', d='#231a45', m='#40316e', l='#7054a4';
    for(let i=0;i<11;i++) {
      const x=i*6+3, h=Math.round(4+rand()*6+4*Math.sin(i*Math.PI/10));
      r(x,5,6,h,ink); r(x+1,7,5,h-3,d); r(x+2,8,4,h-5,m);
      if(i%2===1) r(x+2,9,3,h-5,d);
      if(rand()>.5) r(x+4,8,2,3,l);
    }
    r(1,4,70,5,ink); r(3,3,66,6,m); r(3,6,66,1,d);
    r(0,3,72,4,ink); r(2,1,68,4,ink); r(5,0,62,2,ink);
    r(1,4,70,2,d); r(3,2,66,2,lit); r(5,1,62,2,l);
    r(4,2,64,1,main); r(2,3,68,1,eye); r(3,4,66,1,shade);
    for(let x=5;x<66;x+=9) {
      r(x,1,1,2,m); r(x+1,1,4,1,lit); r(x,5,2,2,ink);
      if(x%2) r(x+4,6,4,1,l);
    }
    r(6,3,8,1,shine); r(58,3,8,1,shine);
    r(19,2,34,1,ink); r(22,1,26,1,d);
    for(const x of [10,30,50]) {
      r(x,5,12,4,ink); r(x+1,5,10,3,m); r(x+2,6,8,1,lit);
      r(x+3,6,6,1,eye); r(x+9,5,1,1,shine);
    }
    return canvas.toDataURL();
  }
  document.querySelectorAll('.fighter').forEach((el,i) => {
    el.querySelector('.bot').src=robot(i);
    el.querySelector('.platform').src=platform(i);
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setInterval(() => {
        if(document.hidden || !document.body.classList.contains('home')) return;
        el.querySelector('.bot').src=robot(i,false,true);
        setTimeout(()=>el.querySelector('.bot').src=robot(i),135);
      }, 4500+i*1350);
    }
  });

  function landscape() {
    const layer = document.querySelector('#landscape');
    const width=layer.clientWidth, height=layer.clientHeight;
    if(width<8 || height<8) return;
    const scale=Math.min(5,Math.max(2.3,width/430));
    const w=Math.round(width/scale), h=Math.round(height/scale);
    const {canvas,rect:r,ctx}=grid(w,h);
    const rand=randomSequence(14208);
    const range=(low,high) => Math.floor(low+(high-low)*rand());
    function glow(x,y,size,color) {
      const g=ctx.createRadialGradient(x,y,0,x,y,size);
      g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+'00');
      r(x-size,y-size,size*2,size*2,g);
    }
    const sky = ctx.createLinearGradient(0,0,0,h);
    [[0,'#0b0b25'],[.34,'#191546'],[.54,'#332070'],[.69,'#683aa9'],[.79,'#bb64c3'],[.9,'#fca197'],[1,'#ffb587']]
      .forEach(([offset,c])=>sky.addColorStop(offset,c));
    r(0,0,w,h,sky);
    glow(w*.4,h*.4,w*.5,'#4824a433');
    for(let i=0;i<w*h/345;i++) {
      const x=range(0,w),y=range(0,h*.78);
      const c = ['#afa6fb','#8166de','#6553ad','#c9ebff','#e8dafd'][i%5];
      ctx.globalAlpha=rand()*.76+.17;
      if(Math.abs(x/w-.5)<(width<=800?.4:.18) && y/h>.18 && y/h<.41) continue;
      r(x,y,1,1,c);
      if(i%13===0) {
        glow(x,y,4,c+'55');
        r(x-1,y,3,1,c); r(x,y-1,1,3,c); r(x,y,1,1,'#fff');
      }
    }
    ctx.globalAlpha=1;
    for(const [fx,fy] of [[.06,.33],[.245,.14],[.775,.465],[.93,.225],[.38,.09],[.678,.36],[.108,.65],[.908,.69]]) {
      if(width<=800 && fy>.18 && fy<.41) continue;
      const x=fx*w,y=fy*h;
      r(x-1,y,3,1,'#bf9bff'); r(x,y-2,1,5,'#bf9bff'); r(x,y,1,1,'#fff');
      glow(x,y,6,'#a371fc55');
    }
    function meteor(x,y,n) {
      for(let i=0;i<n;i++) {
        ctx.globalAlpha=(1-i/n)**2;
        r(x+2*i,y-i,2,1,'#9e90ff');
      }
      ctx.globalAlpha=1;
      r(x-1,y,2,1,'#fff'); r(x,y-1,1,2,'#fff');
      glow(x,y,6,'#8f68ff70');
    }
    meteor(w*.805,h*.15,14); meteor(w*.075,h*.46,9); meteor(w*.83,h*.39,6);
    // A tilted ring of dust. The front arc passes over the lit hemisphere.
    function planet(x,y,radius) {
      const line=(px,py,col)=>r(x+px,y+py,1,1,col);
      const ring = (front) => {
        for(let a=-radius*2; a<=radius*2; a++)
          for(let b=-radius; b<=radius; b++) {
            const u=a*.94-b*.342, v=b*.94+a*.342;
            const d=(u*u/3.96+v*v/.16)/radius**2;
            if((v>0)===front && d>=.49 && d<=1) line(a,b, d<.57?'#6b4abb':d<.8?'#ab82eb':'#755bce');
          }
      };
      glow(x,y,radius*2.4,'#7035dc40');
      ring(false);
      for(let a=-radius;a<=radius;a++)
        for(let b=-radius;b<=radius;b++) {
          const d=a*a+b*b;
          if(d>radius*radius) continue;
          const t=(b+.35*a)/radius;
          const lit=(a+radius*.37)**2+(b+radius*.18)**2<radius**2;
          let c=lit?'#6941c3':'#38248a';
          if(t<-.55) c=lit?'#9265de':'#5033a1';
          if(t<-.86) c='#c094ff';
          if(t>-.4 && t<-.17) c=lit?'#7e58d7':'#4d30a6';
          if(t>.32 && t<.56) c=lit?'#5835ad':'#311e82';
          if(t>.6) c='#392177';
          line(a,b,c);
        }
      ring(true);
    }
    if(width>800) planet(Math.floor(w*(width<1160 ? .103 : .133)),Math.floor(h*.216),Math.max(8,Math.round(Math.min(w*.03,h*.057))));
    // Stacks of illuminated, flat-bottomed clouds.
    function clouds(yBase,c1,c2,c3) {
      for(let i=0;i<12;i++) {
        const x=range(-40,w-15), y=Math.round(yBase*h)+range(-7,12);
        const width=range(24,57);
        r(x-4,y+1,width+8,1,c3);
        r(x+5,y+4,range(10,width),1,c2);
        for(let j=0;j<width;j+=2) {
          const up=Math.round(Math.sin(Math.PI*j/width)*(4+3*Math.sin(j/5)+range(0,2)));
          r(x+j,y-up,3,up+1,c1); r(x+j,y-up,3,1,c2);
        }
      }
    }
    clouds(.63,'#57329e','#7541b7','#7447b9');
    clouds(.724,'#8540b5','#a959cd','#c87add');
    clouds(.79,'#ca64be','#ef88cd','#ff9dc5');
    // Distant ridges, with sunset lighting on the edges facing the valley.
    function ridge(base,amp,frequency,fill,sun,phase) {
      let y=0;
      for(let x=0;x<w;x++) {
        const t=x/(h*frequency)+phase;
        const wave=Math.sin(t)+.63*Math.sin(2.6*t)+.29*Math.sin(5.5*t)+.17*Math.cos(9.1*t)+.12*Math.cos(17*t);
        const prev=y;
        y=Math.round(h*(base+amp*wave-.07*Math.abs(x/w-.5)*2)) + range(0,2);
        r(x,y,1,h-y,fill);
        if((x<w/2?prev<=y:prev>=y) && rand()>.19) r(x,y,1,range(1,5),sun);
      }
    }
    ridge(.865,.025,.061,'#713caa','#9751bb',1.8);
    ridge(.904,.03,.071,'#482980','#63339a',5);
    ridge(.952,.029,.09,'#291960','#3d277d',4.4);
    function pine(x,y,height,c) {
      r(x,y-height,1,height,c);
      for(let i=3;i<height-1;i++) {
        const wide=Math.floor((i/height)*height*.23*(1-.16*(i%4)));
        r(x-wide,y-height+i,wide*2+1,1,c);
      }
    }
    for(let i=0;i<3;i++) {
      const color=['#281a57','#19133f','#0c0c27'][i];
      for(let x=0;x<w;x++) {
        const edge=(Math.abs(x/w-.5)*2)**2;
        const y=Math.round(h*(.975+i*.037-.12*edge)+Math.sin(x/12)*2+Math.cos(x/4)*.75);
        r(x,y,1,h,color);
        if(rand()<.23) pine(x,y+2,range(6,10+edge*h*.1+i*6),color);
      }
    }
    layer.width=w; layer.height=h;
    layer.getContext('2d').drawImage(canvas,0,0);
  }
  new ResizeObserver(landscape).observe(document.querySelector('#landscape'));
})();
