// Render the downloadable controls card using the same glyphs as the toolbar.
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
const src = readFileSync("pages/shell.js","utf8");
const paths = Object.fromEntries([...src.matchAll(/^  (\w+):\s*"(M[^"]+)"/gm)].map(m=>[m[1],m[2]]));
const glyph = key => paths[key] ? `<svg viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>` : key;
const row = (key,name,note)=>`<div><i>${glyph(key)}</i><p><b>${name}</b>${note}</p></div>`;
const layers = [['cloud','Clouds'],['haze','Haze'],['stars','Stars'],['constellation','Sky labels'],['bulb','Lights'],['city','Buildings'],['tree','Trees'],['waves','Waves'],['tag','Labels']];
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:1380,height:1100},deviceScaleFactor:2});
 await page.setContent(`<style>
 *{box-sizing:border-box}body{margin:0;font:20px/1.32 system-ui;color:#d3e4ee}main{background:linear-gradient(135deg,#17384d,#071a2b);padding:38px 48px}
 header,nav,div{display:flex;align-items:center}header{justify-content:space-between;font-size:22px;color:#a7eaff}strong{font-size:40px;color:white;letter-spacing:-1px}
 nav{gap:10px;margin:22px 0 14px}nav span{display:flex;align-items:center;gap:10px;background:#23485c;border-radius:14px;padding:11px 9px;font-weight:650;color:white}
 nav span:nth-child(-n+2),nav span:nth-child(5){background:#9ee4ff;color:#072436}
 svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round}
 section{display:grid;grid-template-columns:1fr 1fr;gap:54px;margin-top:16px}h2{font-size:25px;margin:20px 0 8px;color:#a7eaff}
 div{gap:16px;padding:8px 0;border-top:1px solid #ffffff23}i{background:#244960;border-radius:50%;width:47px;height:47px;flex:none;color:white;display:grid;place-items:center;font:700 21px system-ui}
 p{margin:0}b{color:white;margin-right:8px}footer{border-top:1px solid #ffffff42;margin-top:17px;padding-top:16px;color:#c4e9ff}
 </style><main><header><strong>Local Weather View</strong>Quick reference · v0.8.21</header>
 <nav>${layers.map(([k,n])=>`<span>${glyph(k)}${n}</span>`).join('')}</nav>
 <p><b>Layers</b> Blue means on. Choose Sky labels with Stars to identify planets and constellations.</p>
 <section><article><h2>View controls</h2>
 ${row('map','Map','Choose Forecast or Time Machine. Pick a local date or try a saved day.')}
 ${row('layers','Layers','Animate waves while paused keeps water moving in real time at a fixed weather time.')}
 ${row('drone','Drone','Tap to fly. Tap again to stay at this viewpoint.')}
 ${row('A','Quality','Select Adaptive or a fixed width. Pause Adaptive playback for finer detail.')}
 ${row('camera','Camera','Save a photo. Video starts at the viewed time and ends at the next slot by default.')}
 ${row('☼','Sun and Moon','Aim at either body or compare rise and set times with the hills.')}
 ${row('◎','Atmospheric optics','Find rainbows, halos, fogbows, glories and Brocken spectres. Try 2 m for a shadow.')}
 ${row('gear','Settings','Adjust units, playback and imagery. With Stars on, choose Naked eye or Astrophotography.')}
 ${row('chart','Forecast chart','Check local weather. When Aurora appears, tap Best time to aim at the display.')}
 </article><article><h2>Explore the scene</h2>
 ${row('↔','Look around','Drag to turn. Pinch or scroll to zoom. Double-tap to level the view.')}
 ${row('▶','Playback','Press Play to see clouds and waves move. Set speed beside the timeline.')}
 ${row('±','Time','Step, drag the timeline or slide two fingers sideways. The blue line shows downloaded hours.')}
 <h2>Fly the drone</h2>
 ${row('L','Left stick','Climb or descend vertically. Move sideways to turn.')}
 ${row('R','Right stick','Fly forward, backward or sideways. Use Tilt to look up and down.')}
 ${row('↕','Height','Hold AGL follows terrain. Hold MSL keeps your altitude while clearing rising ground.')}
 ${row('→','Cruise','Set the speed and fly straight ahead. Tap Cruise again to hover.')}
 ${row('⌂','Drone Home','Return to your starting view. Tap the inset map to explore your route.')}
 ${row('↝','Flights','Orbit a point or add two or more waypoint views. Preview, then record at a fixed time.')}
 </article></section>
 <footer><b>?</b> Search the user guide or watch the tour. Tap the scenery to hide or restore the controls.</footer></main>`);
 await page.locator('main').screenshot({path:'pages/controls.jpg',quality:93});
 await page.setViewportSize({width:700,height:570});
 await page.evaluate(()=>document.querySelector('main').style.cssText='width:1380px;zoom:0.5');
 await page.locator('main').screenshot({path:'/tmp/lwv-controls-preview.png'});
}finally{await browser.close()}
