import asyncio, sys, json
from playwright.async_api import async_playwright
URL = 'file:///home/claude/flightsim/dist/flightsim.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        errs=[]
        pg.on('console', lambda m: errs.append(m.type+': '+m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR: '+str(e)))
        await pg.goto(URL)
        for i in range(120):
            await asyncio.sleep(1)
            vis = await pg.evaluate("document.getElementById('loading').style.display")
            if vis=='none': break
        print('loaded after', i, 's')
        await asyncio.sleep(3)
        await pg.screenshot(path='/home/claude/shots/menu.png')
        steps = sys.argv[1:] or ['runway']
        for s in steps:
            await pg.evaluate(s if s.startswith('js:')==False else s[3:]) if s.startswith('js:') else await pg.evaluate("FS.Main.startFlight(Object.assign({}, FS.UI.opt, {pos:'%s'}))" % s)
            for i in range(90):
                await asyncio.sleep(1)
                if await pg.evaluate("FS.S.running && document.getElementById('loading').style.display=='none'"): break
            await asyncio.sleep(4)
            await pg.screenshot(path='/home/claude/shots/%s_ck.png' % s.replace(':','_')[:20])
            await pg.evaluate("FS.Camera.setMode('orbit')")
            await asyncio.sleep(3)
            await pg.screenshot(path='/home/claude/shots/%s_ext.png' % s.replace(':','_')[:20])
            info = await pg.evaluate("JSON.stringify({ias:FS.S.fdm.o.ias, alt:FS.S.fdm.pos.y, crash:FS.S.fdm.crash, wow:FS.S.fdm.o.wow, tiles:FS.Terrain.stats, ap:[FS.AP.lat,FS.AP.vert,FS.AP.athrMode]})")
            print(s, info)
        for e in errs[:40]: print(e)
        await b.close()
asyncio.run(main())
