
import { chromium } from 'playwright';
import fs from 'node:fs';
const [,, ...args] = process.argv;
fs.mkdirSync('shots/calendar', {recursive:true});
const br = await chromium.launch({headless:true, executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args:['--headless=new']});
for (const w of [320,390,1280]) for (const theme of ['light','dark']) for (const demo of [1,0]) {
  const ctx = await br.newContext({viewport:{width:w,height: w>500?900:780}, deviceScaleFactor:2, hasTouch:w<500, isMobile:w<500});
  const pg = await ctx.newPage();
  pg.on('pageerror', e=>console.log('ERR',e.message));
  await pg.goto(`http://127.0.0.1:5182/ketchup/dev-cal.html?theme=${theme}${demo?'&demo=1':''}`);
  await pg.waitForSelector('.cal-cell');
  await pg.evaluate(()=>document.fonts.ready);
  await pg.waitForTimeout(300);
  await pg.screenshot({path:`shots/calendar/${w}-${theme}-${demo?'demo':'empty'}.png`, fullPage:true});
  await ctx.close();
}
await br.close();
