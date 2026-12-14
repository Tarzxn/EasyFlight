#!/usr/bin/env python3
"""Bundle the simulator into one self-contained HTML file (standard library only)."""
import os, sys
ROOT = os.path.dirname(os.path.abspath(__file__))
ORDER = [
    'vendor/three.min.js',
    'src/core/util.js', 'src/physics/atmosphere.js', 'src/aircraft/types.js', 'src/physics/engine.js', 'src/physics/flightmodel.js',
    'src/world/terrain.js', 'src/world/airports.js', 'src/world/world.js', 'src/aircraft/model.js',
    'src/sky/sky.js', 'src/sky/clouds.js', 'src/sky/weather.js',
    'src/nav/nav.js', 'src/nav/autopilot.js', 'src/sim/systems.js', 'src/sim/audio.js',
    'src/cockpit/displays.js', 'src/cockpit/panels.js', 'src/cockpit/cockpit3d.js',
    'src/core/input.js', 'src/core/camera.js', 'src/sim/atc.js', 'src/sim/traffic.js', 'src/sim/sim.js',
    'src/ui/map.js', 'src/ui/ui.js', 'src/core/main.js',
]
def read(p):
    with open(os.path.join(ROOT, p), encoding='utf-8') as f: return f.read()
def main():
    js = []
    for p in ORDER:
        src = read(p)
        if p.startswith('src/'):
            src = src.replace("if (typeof module !== 'undefined') module.exports = FS;", '')
        js.append('/* ---- %s ---- */\n%s' % (p, src))
    bundle = '\n;\n'.join(js).replace('</script', '<\\/script')
    html = read('src/ui/template.html').replace('/*__CSS__*/', read('src/ui/style.css')).replace('/*__JS__*/', bundle)
    os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
    out = os.path.join(ROOT, sys.argv[1] if len(sys.argv) > 1 else 'index.html')
    with open(out, 'w', encoding='utf-8') as f: f.write(html)
    print('wrote', out, round(len(html) / 1024), 'KB')
if __name__ == '__main__': main()
