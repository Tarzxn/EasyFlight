import asyncio, sys
from playwright.async_api import async_playwright
URL = 'file:///home/claude/flightsim/dist/flightsim.html'
SC = [
 ('final_a350', "FS.Main.startFlight({type:'a350', dep:'EGHF', arr:'EGHF', pos:'final', dist:4, weather:'fewclouds', hour:17.2, assists:'medium'})", "FS.Camera.setMode('orbit'); FS.Camera.orbitYaw=150; FS.Camera.orbitDist=110;"),
 ('cruise', "FS.Main.startFlight({type:'a320', dep:'EGHF', arr:'EGNG', pos:'cruise', weather:'scattered', hour:12, assists:'medium'})", "FS.Camera.setMode('chase')"),
 ('night', "FS.Main.startFlight({type:'a320', dep:'EGHF', arr:'EGHF', pos:'final', dist:5, weather:'clear', hour:21.5, assists:'medium'})", "FS.Camera.setMode('cockpit'); FS.Camera.yaw=0; FS.Camera.pitch=-6"),
 ('storm', "FS.Main.startFlight({type:'a320', dep:'EGHF', arr:'EGHF', pos:'final', dist:6, weather:'storm', hour:14, assists:'medium'})", "FS.Camera.setMode('chase')"),
]
async def main():
    only = sys.argv[1:]
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        errs=[]
        pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR: '+str(e)))
        await pg.goto(URL)
        for i in range(120):
            await asyncio.sleep(1)
            if await pg.evaluate("document.getElementById('loading').style.display")=='none': break
        for name, start, cam in SC:
            if only and name not in only: continue
            try:
                await pg.evaluate(start)
            except Exception as ex:
                print("START ERR", str(ex)[:600]); continue
            for i in range(90):
                await asyncio.sleep(1)
                if await pg.evaluate("FS.S.running && document.getElementById('loading').style.display=='none'"): break
            await pg.evaluate(cam)
            await asyncio.sleep(6)
            await pg.screenshot(path='/home/claude/shots/%s.png' % name)
            print(name, await pg.evaluate("JSON.stringify({ias:Math.round(FS.S.fdm.o.ias), alt:Math.round(FS.S.fdm.pos.y/0.3048), crash:FS.S.fdm.crash, ap:[FS.AP.lat,FS.AP.vert,FS.AP.athrMode], fps:document.getElementById('fps').textContent})"))
        for e in errs[:20]: print('ERR', e)
        await b.close()
asyncio.run(main())
