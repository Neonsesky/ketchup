
import { chromium } from 'playwright';
const br = await chromium.launch({headless:true, executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args:['--headless=new']});
const ctx = await br.newContext({viewport:{width:390,height:780}, deviceScaleFactor:2, hasTouch:true, isMobile:true});
const pg = await ctx.newPage();
pg.on('pageerror', e=>console.log('ERR',e.message));
await pg.goto('http://127.0.0.1:5182/ketchup/dev-cal.html?demo=1');
await pg.waitForSelector('.cal-cell'); await pg.waitForTimeout(300);
const cell = d => pg.locator(`.cal-pane:not([inert]) [data-date="${d}"]`);
const rows = () => pg.locator('.cal-prow__range').allInnerTexts();
console.log('before', (await rows()).slice(0,2));
await cell('2026-12-03').tap(); await pg.waitForTimeout(600);
await pg.screenshot({path:'shots/calendar/sheet-day.png'});
console.log('label', await cell('2026-12-03').getAttribute('aria-label'));
await pg.getByRole('button',{name:'Not a period day'}).tap(); await pg.waitForTimeout(700);
console.log('after split', (await rows()).slice(0,3));
await pg.screenshot({path:'shots/calendar/toast-split.png'});
await pg.getByRole('button',{name:'Undo'}).tap(); await pg.waitForTimeout(500);
console.log('after undo', (await rows()).slice(0,3));
// swipe via touch events -> CDP
const box = await pg.locator('.cal-viewport').boundingBox();
const cdp = await ctx.newCDPSession(pg);
async function swipe(x1,x2,y){ 
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x1,y}]});
  for(let i=1;i<=8;i++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x1+(x2-x1)*i/8,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
}
await swipe(300,60,box.y+120); await pg.waitForTimeout(500);
console.log('title after swipe left', await pg.locator('.cal-title').innerText());
await pg.screenshot({path:'shots/calendar/next-month.png'});
await swipe(60,300,box.y+120); await pg.waitForTimeout(500);
console.log('title after swipe right', await pg.locator('.cal-title').innerText());
await pg.goto('http://127.0.0.1:5182/ketchup/dev-cal.html?demo=1');await pg.waitForSelector('.cal-cell');
await cell('2026-12-13').focus(); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(300);
console.log('kbd focus', await pg.evaluate(()=>document.activeElement?.getAttribute('aria-label')), await pg.locator('.cal-title').innerText());
// pick mode
await pg.getByRole('button',{name:/Add a past period/}).tap(); await pg.waitForTimeout(200);
await cell('2026-12-08').tap(); await pg.waitForTimeout(300);
await pg.screenshot({path:'shots/calendar/pick-1.png'});
await cell('2026-12-10').tap(); await pg.waitForTimeout(600);
await pg.screenshot({path:'shots/calendar/pick-confirm.png'});
console.log('save btn', await pg.getByRole('button',{name:/Save period/}).innerText());
await pg.getByRole('button',{name:/Save period/}).tap(); await pg.waitForTimeout(700);
console.log('after add', (await rows()).slice(0,3));
await pg.screenshot({path:'shots/calendar/added.png'});
// edit
await pg.getByRole('button',{name:/^Edit period/}).first().tap(); await pg.waitForTimeout(600);
await pg.screenshot({path:'shots/calendar/sheet-edit.png'});
await br.close();
