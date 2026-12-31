/** Chrome's SIDE_PANEL container, separate from the tab-based layout checks. No credentials. */
import { chromium } from 'playwright';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';

const dist = resolve('dist');
const fixture = resolve('tests/browser/fixtures/reading-loop.pdf');
const other = resolve('tests/browser/fixtures/other-paper.pdf');
const pdf = await readFile(fixture);
const sourceUrl = 'https://arxiv.org/pdf/2601.00001';
const profile = await mkdtemp(resolve(tmpdir(), 'paperpeek-native-'));
let browser, blocked = 0, expired = false;
async function until(check, label) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await pause(80);
  }
  throw Error(label);
}

try {
  browser = await chromium.launchPersistentContext(profile, {
    executablePath:process.env.CHROMIUM_PATH || chromium.executablePath(),
    headless:!process.env.HEADED, ignoreDefaultArgs:['--disable-extensions'],
    args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+dist,'--load-extension='+dist]
  });
  browser.setDefaultTimeout(15000);
  await browser.route(/^https?:/, r => {
    if (r.request().url() === sourceUrl) return expired ? r.fulfill({status:403}) : r.fulfill({body:pdf,contentType:'application/pdf'});
    blocked++;
    return r.abort('blockedbyclient');
  });
  const worker = browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker');
  const source = await browser.newPage();
  await source.goto(sourceUrl);
  assert.equal(await source.evaluate(()=>document.contentType),'application/pdf');
  // A same-extension helper lets Playwright inspect Chrome's actual Side Panel view.
  const helper = await browser.newPage();
  await helper.goto('chrome-extension://'+new URL(worker.url()).host+'/reader.html');
  await source.bringToFront();
  const windowId = await worker.evaluate(async()=> (await chrome.windows.getCurrent()).id);
  const panelOpen = () => worker.evaluate(async()=> (await chrome.runtime.getContexts({contextTypes:['SIDE_PANEL']})).length===1);
  const open = async () => {
    await helper.evaluate(id=>chrome.sidePanel.open({windowId:id}),windowId);
    await until(panelOpen,'No native Chrome Side Panel');
  };
  const close = async () => {
    await helper.evaluate(id=>chrome.sidePanel.close({windowId:id}),windowId);
    await until(async()=>!await panelOpen(),'Could not close Side Panel');
  };
  const panel = (id,action='read') => helper.evaluate(({id,action})=>{
    const view=chrome.extension.getViews().find(v=>v.location.pathname==='/sidepanel.html');
    const el=view?.document.getElementById(id);
    if(!el)return null;
    if(action==='click')el.click();
    return {text:el.textContent,value:el.value,hidden:el.hidden,disabled:el.disabled};
  },{id,action});
  const readerPage = () => until(()=>browser.pages().find(p=>p.url().includes('/reader.html?session=')),'Reader did not open');
  await open();
  await until(async()=> (await panel('paperTitle'))?.text.includes('2601.00001'),'Native PDF not identified');
  // Chrome's native panel is outside Playwright's page routing. Serve the identical
  // fixture at its fetch boundary and reject every other URL in this test profile.
  await helper.evaluate(({url,data})=>{
    const view=chrome.extension.getViews().find(v=>v.location.pathname==='/sidepanel.html');
    view.fetch=async input=>{
      if(input!==url)throw Error('Unexpected Side Panel request');
      return new view.Response(Uint8Array.from(data),{headers:{'Content-Type':'application/pdf'}});
    };
  },{url:sourceUrl,data:Array.from(pdf)});
  await panel('openReaderBtn','click');
  const reader=await readerPage();
  await reader.locator('.textLayer span').first().waitFor();
  assert.equal(source.url(),sourceUrl);
  const span=reader.locator('.textLayer span').filter({hasText:'Unique evidence'}).first();
  const box=await span.boundingBox();
  await reader.mouse.move(box.x+1,box.y+box.height/2);
  await reader.mouse.down();
  await reader.mouse.move(box.x+box.width-1,box.y+box.height/2,{steps:14});
  await reader.mouse.up();
  await reader.locator('#citeSelection').click();
  const quoted=async()=> (await panel('selectionDraft'))?.text.includes('Unique evidence');
  await until(quoted,'Mouse citation did not reach Side Panel');
  await close();await open();
  await until(quoted,'Draft missing after Side Panel reopening');
  console.log('Native PDF preserved, real Side Panel recognized PDF, mouse citation survived close and reopen');
  expired=true;
  await reader.reload();
  await reader.waitForFunction(()=>document.querySelector('#status').classList.contains('error'));
  assert.ok(await quoted(),'Expired link destroyed quote');
  await reader.locator('#fileInput').setInputFiles(other);
  await reader.waitForFunction(()=>document.querySelector('#status').textContent.includes('不一致'));
  assert.equal(await reader.locator('.pdf-page').count(),0);
  await reader.locator('#fileInput').setInputFiles(fixture);
  await reader.locator('.textLayer span').first().waitFor();
  assert.ok(await quoted(),'Local recovery lost citation');
  console.log('Expired PDF retained citation, wrong file refused, matching local file restored Reader');
  await reader.locator('.more summary').click();await reader.locator('#source').click();
  await until(async()=>worker.evaluate(async url=>(await chrome.tabs.query({active:true,currentWindow:true}))[0]?.url===url,sourceUrl),'Did not return to source PDF');
  assert.equal(blocked,0,'Unexpected external request');
  console.log('Returned to source, zero model requests');
} finally {
  await browser?.close();
  await rm(profile,{recursive:true,force:true});
}
