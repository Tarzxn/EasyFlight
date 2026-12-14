import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/flightsim/dist/flightsim.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width':1280,'height':720}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await pg.goto(URL)
        for i in range(120):
            await asyncio.sleep(1)
            if await pg.evaluate("document.getElementById('loading').style.display")=='none': break
        for t in ['Flight school','Landing challenges','Logbook','Load flight','Settings','Controls','About','Free flight']:
            await pg.click('text='+t); await asyncio.sleep(0.5)
        await pg.select_option('#o_pos','cold'); await asyncio.sleep(0.3)
        await pg.click('text=FLY ▸')
        for i in range(90):
            await asyncio.sleep(1)
            if await pg.evaluate("FS.S.running && document.getElementById('loading').style.display=='none'"): break
        await asyncio.sleep(2)
        await pg.screenshot(path='/home/claude/shots/cold_ck.png')
        for w in ['camera','map','atc','checklist','panels','fcu','instr','weather','time','failures','assists','save','help','pausemenu']:
            await pg.evaluate("FS.UI.toggle('%s')"%w); await asyncio.sleep(0.6)
            if w in ('panels','map','atc'): await pg.screenshot(path='/home/claude/shots/win_%s.png'%w)
            await pg.evaluate("FS.UI.toggle('%s')"%w)
        await pg.keyboard.press('Control+e'); await asyncio.sleep(25)
        st = await pg.evaluate("JSON.stringify(FS.S.fdm.engines.map(e=>[e.state,Math.round(e.n2)]))"); print('autostart', st)
        await pg.evaluate("FS.ATC.buildOptions(); FS.ATC.choose(0)"); await asyncio.sleep(2)
        print('atc', await pg.evaluate("JSON.stringify(FS.ATC.log.map(l=>l.text))"))
        await pg.evaluate("FS.Save.save(1)"); print('slots', await pg.evaluate("JSON.stringify(FS.Save.slots()[0].name)"))
        await pg.evaluate("FS.Camera.preset('overhead')"); await asyncio.sleep(2); await pg.screenshot(path='/home/claude/shots/ovh.png')
        await pg.evaluate("FS.Camera.preset('main')"); await asyncio.sleep(2); await pg.screenshot(path='/home/claude/shots/main_ck.png')
        for e in errs[:20]: print('ERR', e)
        await b.close()
asyncio.run(main())
