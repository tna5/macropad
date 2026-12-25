import json,datetime
LOGIC=r'''
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = {
      tab: '%TAB%', sel: %SEL%, mode: 'touche', rainbow: false, bright: 100, speed: 45, mac: 0, no3d: false,
      colors: ['#ff4b33', '#ffae1a', '#2fd07a', '#25a8ff', '#7a5cff', '#ff5fa8'],
      binds: {
        0: { k: 'raccourci', v: 'Copier', s: '⌘C' }, 1: { k: 'action', v: 'Google Chrome', s: 'Chrome' },
        2: { k: 'macro', v: 'Tout copier', s: 'Tout copier' }, 3: { k: 'media', v: 'Lecture / pause', s: '▶ ❙❙' },
        4: { k: 'raccourci', v: 'Annuler', s: '⌘Z' }, 5: { k: 'raccourci', v: 'Capture d\'écran', s: '⇧⌘4' },
        16: { k: 'media', v: 'Muet', s: '' }, 17: { k: 'media', v: 'Volume +', s: '' }, 18: { k: 'media', v: 'Volume -', s: '' }
      }
    };
    this.tags = {};
    this.tagRefs = {};
    [0, 1, 2, 3, 4, 5, 16, 17, 18].forEach((k) => { this.tagRefs[k] = (el) => { this.tags[k] = el; }; });
    this.cvRef = (el) => { this.cv = el; };
  }
  componentDidMount() {
    const start = () => {
      if (this.gone) return;
      if (!window.THREE || !window.Pad3D || !this.cv) { this.wait = setTimeout(start, 60); return; }
      try {
        this.pad = window.Pad3D.create(this.cv, Object.assign(%VIEW%, {
          onSelect: (k) => this.pick(k),
          onFrame: (at) => {
            const narrow = this.cv.clientWidth < 660;
            for (const k in at) {
              const el = this.tags[k];
              if (!el) continue;
              el.style.visibility = narrow ? 'hidden' : 'visible';
              el.style.transform = 'translate(' + at[k][0].toFixed(1) + 'px,' + at[k][1].toFixed(1) + 'px) translate(-50%,' + (k > 2 && k != 16 ? '0' : '-100%') + ')';
            }
          }
        }));
        this.sync();
      } catch (e) { this.setState({ no3d: true }); }
    };
    start();
  }
  componentWillUnmount() { this.gone = true; clearTimeout(this.wait); if (this.pad) this.pad.dispose(); }
  componentDidUpdate() { this.sync(); }
  pick(k) { this.setState((s) => ({ sel: k, tab: s.tab === 'lumieres' && k < 6 ? 'lumieres' : 'touches' })); }
  sync() {
    if (!this.pad) return;
    const s = this.state;
    this.pad.update({
      selected: s.sel, mode: s.mode, colors: s.colors, color: s.colors[s.sel < 6 ? s.sel : 0], rainbow: s.rainbow,
      brightness: s.bright / 100, speed: s.speed / 100, labels: [0, 1, 2, 3, 4, 5].map((k) => s.binds[k].s)
    });
  }
  renderVals() {
    const s = this.state, set = (p) => () => this.setState(p);
    const names = { 0: 'Touche 1', 1: 'Touche 2', 2: 'Touche 3', 3: 'Touche 4', 4: 'Touche 5', 5: 'Touche 6', 16: 'Molette, appui', 17: 'Molette, à droite', 18: 'Molette, à gauche' };
    const kinds = { raccourci: 'Raccourci', media: 'Média', souris: 'Souris', macro: 'Macro', action: 'Action Mac', rien: 'Désactivée' };
    const macros = [
      { v: 'Tout copier', steps: ['⌘ appuyer', 'A', 'C', '⌘ relâcher'] },
      { v: 'Nouvel onglet', steps: ['⌘ appuyer', 'T', '⌘ relâcher', 'Attendre 200 ms'] },
      { v: 'Signer un mail', steps: ['Entrée', 'Entrée', '⌘ appuyer', 'V', '⌘ relâcher'] }
    ];
    const choices = {
      raccourci: [['Copier', '⌘C'], ['Coller', '⌘V'], ['Annuler', '⌘Z'], ['Enregistrer', '⌘S'], ['Capture d\'écran', '⇧⌘4'], ['Changer d\'app', '⌘Tab']],
      media: [['Lecture / pause', '▶ ❙❙'], ['Piste suivante', '▶▶'], ['Piste précédente', '◀◀'], ['Volume +', 'Vol +'], ['Volume -', 'Vol -'], ['Muet', 'Muet']],
      souris: [['Clic gauche', 'Clic'], ['Clic droit', 'Clic droit'], ['Clic milieu', 'Clic milieu'], ['Précédent', '←'], ['Suivant', '→']],
      macro: macros.map((m) => [m.v, m.v]),
      action: [['Google Chrome', 'Chrome'], ['Terminal', 'Terminal'], ['Musique', 'Musique'], ['Ouvrir un lien', 'Lien'], ['Lancer une commande', '>_']],
      rien: [['Ne fait rien', '']]
    };
    const b = s.binds[s.sel], led = s.colors[s.sel < 6 ? s.sel : 0], knob = s.sel > 5;
    const bind = (k, c) => this.setState((q) => ({ binds: Object.assign({}, q.binds, { [q.sel]: { k, v: c[0], s: c[1] } }) }));
    const paint = (c) => this.setState((q) => ({ mode: q.mode === 'eteint' ? 'touche' : q.mode, rainbow: false, colors: q.colors.map((x, i) => (i === (q.sel < 6 ? q.sel : 0) ? c : x)) }));
    const T = (on, item) => Object.assign(item, { on, bg: on ? %ON_BG% : %OFF_BG%, fg: on ? %ON_FG% : %OFF_FG% });
    const m = macros[s.mac], hue = this.hue(led);
    const rgb = [1, 3, 5].map((i) => parseInt(led.slice(i, i + 2), 16));
    return {
      cvRef: this.cvRef, no3d: s.no3d, led, ground: knob ? '#d5d5d1' : led,
      name: names[s.sel], kindName: kinds[b.k], bindName: b.v, colorName: knob ? names[0] : names[s.sel],
      isKeys: s.tab === 'touches', isLights: s.tab === 'lumieres', isMacros: s.tab === 'macros',
      tabs: [['touches', 'Touches'], ['lumieres', 'Lumières'], ['macros', 'Macros']].map(([id, label]) => T(s.tab === id, { label, go: set({ tab: id }), line: s.tab === id ? 'currentColor' : 'transparent' })),
      keys: [0, 1, 2, 3, 4, 5, 18, 16, 17].map((k) => T(s.sel === k, { name: names[k], bind: s.binds[k].v, ref: this.tagRefs[k], go: () => this.pick(k), dot: k < 6 ? s.colors[k] : 'transparent', weight: s.sel === k ? 700 : 500 })),
      kinds: Object.keys(kinds).map((k) => T(b.k === k, { label: kinds[k], go: () => bind(k, choices[k][0]) })),
      options: choices[b.k].map((c) => T(b.v === c[0], { label: c[0], hint: b.k === 'raccourci' ? c[1] : '', go: () => bind(b.k, c) })),
      modes: [['eteint', 'Éteint'], ['fixe', 'Fixe'], ['respiration', 'Respiration'], ['appui', 'À l\'appui'], ['maree', 'Marée'], ['touche', 'Par touche']].map(([id, label]) => T(s.mode === id, { label, go: set({ mode: id, rainbow: id !== 'touche' && s.rainbow }) })),
      swatches: ['#ff4b33', '#ffae1a', '#f4e04a', '#2fd07a', '#19d3c5', '#25a8ff', '#7a5cff', '#ff5fa8', '#ffffff'].map((c) => ({ c, go: () => paint(c), ring: !s.rainbow && c === led ? '%RING%' : 'transparent' })),
      rainbowOff: s.mode === 'touche', rain: T(s.rainbow, { go: set({ rainbow: !s.rainbow }) }),
      hue, setHue: (e) => paint(this.fromHue(+e.target.value)), bright: s.bright, setBright: (e) => this.setState({ bright: +e.target.value }),
      speed: s.speed, setSpeed: (e) => this.setState({ speed: +e.target.value }), hasSpeed: s.mode === 'respiration' || s.mode === 'maree',
      macros: macros.map((x, i) => T(s.mac === i, { label: x.v, count: x.steps.length + ' étapes', go: set({ mac: i }) })),
      steps: m.steps.map((label) => ({ label })), macroName: m.v, assign: () => { bind('macro', [m.v, m.v]); this.setState({ tab: 'touches' }); }
    };
  }
  hue(c) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), v = Math.max(r, g, b), d = v - Math.min(r, g, b);
    if (!d) return 0;
    return Math.round((((v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 6) % 6) * 60);
  }
  fromHue(h) {
    return '#' + [5, 3, 1].map((n) => { const k = (n + h / 60) % 6; return Math.round(255 * (1 - 0.82 * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
  }
}
'''
def loop(l,a,body,n): return f'<sc-for list="{{{{ {l} }}}}" as="{a}" hint-placeholder-count="{n}">{body}</sc-for>'
def when(c,body,d='false'): return f'<sc-if value="{{{{ {c} }}}}" hint-placeholder-val="{{{{ {d} }}}}">{body}</sc-if>'
def rng(id,label,val,fn,mx,grad=''):
    return f'<label for="{id}" style="display:grid; grid-template-columns:92px minmax(0,1fr); align-items:center; gap:12px; min-height:36px; font-size:14px">{label}<input id="{id}" class="{grad}" type="range" min="0" max="{mx}" value="{{{{ {val} }}}}" onChange="{{{{ {fn} }}}}"></label>'
def page(file,title,fonts,css,body,sub,h):
    logic=LOGIC
    for k,v in sub.items(): logic=logic.replace('%'+k+'%',v)
    html=f'''<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
<script src="./three.min.js"></script>
<script src="./pad3d.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?{fonts}&display=swap">
<style>
body{{margin:0}}
button{{font:inherit;color:inherit;border:0;cursor:pointer;text-align:left}}
button:focus-visible,input:focus-visible{{outline:3px solid currentColor;outline-offset:2px}}
input[type=range]{{-webkit-appearance:none;appearance:none;width:100%;height:6px;border-radius:3px;margin:0;background:color-mix(in srgb,currentColor 24%,transparent)}}
input[type=range]::-webkit-slider-thumb{{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:currentColor;border:0}}
input.hue{{height:12px;border-radius:6px;background:linear-gradient(to right,#ff3b2e,#ffe22e,#2eff5b,#2ee9ff,#3b2eff,#ff2ee0,#ff3b2e)}}
{css}
</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":1280,"height":{h}}}}}'>{logic}</script>
</body>
</html>
'''
    open('project/'+file,'w').write(html)
canvas3d=lambda label:f'<canvas ref="{{{{ cvRef }}}}" role="img" aria-label="{label}" style="position:absolute; inset:0; width:100%; height:100%; display:block"></canvas>'+when('no3d','<p style="position:absolute; inset:auto 0 50% 0; text-align:center">La 3D n\'est pas disponible ici.</p>')
ARIA="Ton pad en 3D : six touches et une molette. Clique une touche pour la régler, glisse pour tourner autour."
def chips(l,n,st,extra=''): return f'<div style="display:flex; flex-wrap:wrap; gap:6px">'+loop(l,'o',f'<button type="button" aria-pressed="{{{{ o.on }}}}" onClick="{{{{ o.go }}}}" style="background:{{{{ o.bg }}}}; color:{{{{ o.fg }}}}; {st}">{{{{ o.label }}}}{extra}</button>',n)+'</div>'
sw='<div style="display:flex; flex-wrap:wrap; gap:4px">'+loop('swatches','w','<button type="button" aria-label="Couleur {{ w.c }}" onClick="{{ w.go }}" style="width:44px; height:44px; padding:5px; border-radius:50%; background:transparent; box-shadow:inset 0 0 0 2px {{ w.ring }}"><span style="display:block; width:34px; height:34px; border-radius:50%; background:{{ w.c }}; box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)"></span></button>',9)+'</div>'
rain='<button type="button" aria-pressed="{{ rain.on }}" onClick="{{ rain.go }}" disabled="{{ rainbowOff }}" style="min-height:44px; padding:0 16px; border-radius:%R%; background:{{ rain.bg }}; color:{{ rain.fg }}">Arc-en-ciel</button>'
sliders=rng('hue','Teinte','hue','setHue',359,'hue')+rng('lum','Luminosité','bright','setBright',100)+when('hasSpeed',rng('vit','Vitesse','speed','setSpeed',100))

# ---------- A. Studio
c='min-height:44px; padding:0 15px; border-radius:4px; font-size:15px; font-weight:500'
panel='display:flex; flex-direction:column; gap:20px'
steps='<ol style="margin:0; padding:0; list-style:none; display:flex; flex-wrap:wrap; gap:6px">'+loop('steps','p','<li style="padding:9px 12px; border-radius:%R%; box-shadow:inset 0 0 0 1.5px currentColor; font-size:14px">{{ p.label }}</li>',4)+'</ol>'
A=f'''<div style="min-height:100vh; box-sizing:border-box; background:#fff; color:#111; font-family:'Hanken Grotesk',system-ui,sans-serif; font-size:16px; line-height:1.4; display:flex; flex-wrap:wrap">
<main style="position:relative; flex:999 1 560px; min-width:0; min-height:520px; overflow:hidden">
{canvas3d(ARIA)}
<h1 style="position:absolute; left:32px; top:24px; margin:0; font-size:22px; font-weight:600">Macropad</h1>
<p style="position:absolute; left:32px; bottom:22px; margin:0; font-size:14px; color:#5b5b58">Connecté. Glisse le pad pour tourner autour.</p>
{loop('keys','k','<button type="button" ref="{{ k.ref }}" aria-pressed="{{ k.on }}" onClick="{{ k.go }}" style="position:absolute; left:0; top:0; width:132px; min-height:48px; padding:5px 8px; text-align:center; background:{{ k.bg }}; color:{{ k.fg }}; border-radius:4px; line-height:1.2"><span style="display:block; font-size:13px">{{ k.name }}</span><span style="display:block; font-size:15px; font-weight:650">{{ k.bind }}</span></button>',9)}
</main>
<aside style="flex:1 1 380px; box-sizing:border-box; min-width:0; background:#ececea; padding:24px 32px 32px; display:flex; flex-direction:column; gap:32px">
<nav aria-label="Sections" style="display:flex; gap:22px">{loop('tabs','t','<button type="button" aria-pressed="{{ t.on }}" onClick="{{ t.go }}" style="background:transparent; padding:0; min-height:44px; font-weight:600; box-shadow:inset 0 -3px 0 {{ t.line }}">{{ t.label }}</button>',3)}</nav>
{when('isKeys',f"""<section style="{panel}">
<div><h2 style="margin:0; font-size:40px; line-height:1.05; font-weight:500">{{{{ bindName }}}}</h2><p style="margin:8px 0 0; color:#555552">{{{{ name }}}}, {{{{ kindName }}}}</p></div>
{chips('kinds',6,c)}
<div style="display:flex; flex-direction:column">{loop('options','o','<button type="button" aria-pressed="{{ o.on }}" onClick="{{ o.go }}" style="display:flex; justify-content:space-between; min-height:48px; align-items:center; padding:0 14px; border-radius:4px; background:{{ o.bg }}; color:{{ o.fg }}"><span>{{ o.label }}</span><span>{{ o.hint }}</span></button>',6)}</div>
</section>""",'true')}
{when('isLights',f"""<section style="{panel}">
<div><h2 style="margin:0; font-size:40px; line-height:1.05; font-weight:500">Lumières</h2><p style="margin:8px 0 0; color:#555552">Couleur de {{{{ colorName }}}}</p></div>
{chips('modes',6,c)}{sw}{sliders}<div>{rain.replace('%R%','4px')}</div></section>""")}
{when('isMacros',f"""<section style="{panel}">
<h2 style="margin:0; font-size:40px; line-height:1.05; font-weight:500">Macros</h2>
<div style="display:flex; flex-direction:column">{loop('macros','o','<button type="button" aria-pressed="{{ o.on }}" onClick="{{ o.go }}" style="display:flex; justify-content:space-between; align-items:center; min-height:48px; padding:0 14px; border-radius:4px; background:{{ o.bg }}; color:{{ o.fg }}"><span>{{ o.label }}</span><span>{{ o.count }}</span></button>',3)}</div>
{steps.replace('%R%','4px')}
<button type="button" onClick="{{{{ assign }}}}" style="min-height:48px; padding:0 18px; border-radius:4px; background:#111; color:#fff; font-weight:600">Mettre sur {{{{ name }}}}</button></section>""")}
</aside>
</div>'''
viewA="{ az: -6, el: 47, fill: 0.6, shift: [0, 0.02], ring: '#ff5a1f', lineColor: '#111', sun: 2.6, shadow: 0.3, anchors: { 0: [[-52, 23, -16], [-82, 62, -28]], 1: [[-33, 23, -16], [-39, 62, -28]], 2: [[-13, 23, -16], [4, 62, -28]], 16: [[31, 27, -6], [52, 62, -28]], 3: [[-52, 13, 20], [-80, 0, 52]], 4: [[-33, 13, 20], [-42, 0, 52]], 5: [[-13, 13, 20], [-4, 0, 52]], 18: [[14, 14, 10], [34, 0, 52]], 17: [[49, 14, 10], [72, 0, 52]] } }"
page('Main.dc.html','Studio','family=Hanken+Grotesk:wght@400;500;600;700','',A,dict(TAB='touches',SEL='1',VIEW=viewA,ON_BG="'#ff5a1f'",OFF_BG="'transparent'",ON_FG="'#111'",OFF_FG="'inherit'",RING='#111'),780)

# ---------- B. Nuit
c='min-height:44px; padding:0 16px; border-radius:22px; font-size:15px; font-weight:500'
opt=chips('options',6,c)
B=f'''<div style="min-height:100vh; box-sizing:border-box; background:#1b1024; color:#f6eefb; font-family:'Figtree',system-ui,sans-serif; font-size:16px; line-height:1.4; display:flex; flex-direction:column">
<header style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px 24px; padding:18px 32px 0; position:relative; z-index:1">
<h1 style="margin:0; font-size:22px; font-weight:600">Macropad</h1>
<nav aria-label="Sections">{chips('tabs',3,c)}</nav>
<p style="margin:0; font-size:14px; color:#c3b1cf">Connecté</p>
</header>
<main style="position:relative; flex:1 1 440px; min-height:380px; margin-top:-62px">{canvas3d(ARIA)}</main>
<section aria-label="Réglages" style="position:relative; box-sizing:border-box; background:#2a1a37; padding:22px 32px 28px; display:flex; flex-wrap:wrap; gap:24px 48px; align-items:flex-start; min-height:270px">
{when('isLights',f"""<div style="flex:1 1 250px; min-width:0"><h2 style="margin:0; font-size:34px; line-height:1.05; font-weight:600">Lumières</h2><p style="margin:8px 0 0; color:#c9b8d4">Couleur de {{{{ colorName }}}}. Clique une autre touche pour la changer.</p></div>
<div style="flex:2 1 380px; min-width:0; display:flex; flex-direction:column; gap:14px">{chips('modes',6,c)}{sw}</div>
<div style="flex:1.4 1 300px; min-width:0; display:flex; flex-direction:column; gap:8px">{sliders}<div>{rain.replace('%R%','22px')}</div></div>""",'true')}
{when('isKeys',f"""<div style="flex:1 1 250px; min-width:0"><p style="margin:0 0 6px; color:#c9b8d4">{{{{ name }}}}, {{{{ kindName }}}}</p><h2 style="margin:0; font-size:34px; line-height:1.05; font-weight:600">{{{{ bindName }}}}</h2></div>
<div style="flex:2 1 380px; min-width:0; display:flex; flex-direction:column; gap:18px">{chips('kinds',6,c)}{opt}</div>
<div style="flex:1.2 1 280px; min-width:0; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px">{loop('keys','k','<button type="button" aria-pressed="{{ k.on }}" onClick="{{ k.go }}" style="min-height:50px; padding:6px 10px; border-radius:10px; background:{{ k.bg }}; color:{{ k.fg }}; font-size:13px; line-height:1.2">{{ k.name }}</button>',9)}</div>""")}
{when('isMacros',f"""<div style="flex:1 1 250px; min-width:0"><h2 style="margin:0; font-size:34px; line-height:1.05; font-weight:600">{{{{ macroName }}}}</h2><p style="margin:8px 0 0; color:#c9b8d4">Enregistrée dans le pad</p></div>
<div style="flex:2 1 380px; min-width:0; display:flex; flex-direction:column; gap:18px">{chips('macros',3,c)}{steps.replace('%R%','22px')}</div>
<div style="flex:1 1 220px"><button type="button" onClick="{{{{ assign }}}}" style="min-height:48px; padding:0 22px; border-radius:24px; background:#f6eefb; color:#1b1024; font-weight:600">Mettre sur {{{{ name }}}}</button></div>""")}
</section>
</div>'''
viewB="{ az: 20, el: 31, fill: (w, h) => Math.min(0.72, 1.25 * h / w), shift: [0, 0.035], room: '#1d1328', keyColor: '#cbb6ff', key: 0.4, fillLight: 1.1, env: 1.05, sun: 0.35, shadow: 0.5, floor: 0.6, glow: 1.7, legend: 0.35, legendLed: 0.9 }"
page('Nuit.dc.html','Nuit','family=Figtree:wght@400;500;600;700','',B,dict(TAB='lumieres',SEL='3',VIEW=viewB,ON_BG="'#f6eefb'",OFF_BG="'#3d2a4d'",ON_FG="'#1b1024'",OFF_FG="'#f6eefb'",RING='#f6eefb'),800)

# ---------- C. Aplat
c="min-height:46px; padding:0 18px; border-radius:0; font-size:16px; font-weight:600"
big="margin:0; font-family:'Archivo',system-ui,sans-serif; font-stretch:112%; font-weight:800; font-size:clamp(38px,5.4vw,76px); line-height:.96; letter-spacing:-.02em; overflow-wrap:anywhere"
C=f'''<div style="min-height:100vh; box-sizing:border-box; background:{{{{ ground }}}}; color:#0d0d0d; font-family:'Archivo',system-ui,sans-serif; font-size:16px; line-height:1.4; display:flex; flex-wrap:wrap">
<section style="flex:1 1 440px; min-width:0; box-sizing:border-box; padding:24px 24px 32px 36px; display:flex; flex-direction:column; gap:26px">
<nav aria-label="Sections" style="display:flex; flex-wrap:wrap; gap:26px; font-weight:700">{loop('tabs','t','<button type="button" aria-pressed="{{ t.on }}" onClick="{{ t.go }}" style="background:transparent; padding:0; min-height:44px; box-shadow:inset 0 -4px 0 {{ t.line }}">{{ t.label }}</button>',3)}</nav>
{when('isKeys',f"""<div style="min-height:178px; display:flex; flex-direction:column; justify-content:flex-end"><p style="margin:0 0 10px; font-size:18px; font-weight:600">{{{{ name }}}}</p><h1 style="{big}">{{{{ bindName }}}}</h1></div>
{chips('kinds',6,c)}
<div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); column-gap:20px; border-top:3px solid #0d0d0d">{loop('options','o','<button type="button" aria-pressed="{{ o.on }}" onClick="{{ o.go }}" style="display:flex; justify-content:space-between; align-items:center; min-height:48px; padding:0 10px; background:{{ o.bg }}; color:{{ o.fg }}; font-weight:600; border-bottom:1.5px solid #0d0d0d"><span>{{ o.label }}</span><span>{{ o.hint }}</span></button>',6)}</div>""",'true')}
{when('isLights',f"""<div style="min-height:178px; display:flex; flex-direction:column; justify-content:flex-end"><p style="margin:0 0 10px; font-size:18px; font-weight:600">{{{{ colorName }}}}</p><h1 style="{big}">Lumières</h1></div>
{chips('modes',6,c)}{sw}<div style="max-width:460px">{sliders}</div><div>{rain.replace('%R%','0')}</div>""")}
{when('isMacros',f"""<div style="min-height:178px; display:flex; flex-direction:column; justify-content:flex-end"><h1 style="{big}">{{{{ macroName }}}}</h1></div>
{chips('macros',3,c)}{steps.replace('%R%','0')}<div><button type="button" onClick="{{{{ assign }}}}" style="min-height:50px; padding:0 22px; background:#0d0d0d; color:#fff; font-weight:700">Mettre sur {{{{ name }}}}</button></div>""")}
</section>
<main style="position:relative; flex:1.35 1 520px; min-width:0; min-height:460px">{canvas3d(ARIA)}
<div style="position:absolute; left:16px; right:28px; bottom:26px; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:0 20px">{loop('keys','k','<button type="button" aria-pressed="{{ k.on }}" onClick="{{ k.go }}" style="min-height:44px; padding:4px 8px; background:{{ k.bg }}; color:{{ k.fg }}; font-size:14px; line-height:1.2; border-top:1.5px solid #0d0d0d; font-weight:600">{{ k.bind }}</button>',9)}</div>
</main>
</div>'''
viewC="{ az: -28, el: 58, fill: (w, h) => Math.min(0.8, 1.1 * h / w), shift: [0, -0.1], ring: '#ffffff', sun: 2.8, shadow: 0.34, tilt: 5 }"
page('Aplat.dc.html','Aplat','family=Archivo:wdth,wght@100..112,400..800','',C,dict(TAB='touches',SEL='1',VIEW=viewC,ON_BG="'#0d0d0d'",OFF_BG="'transparent'",ON_FG="'#fff'",OFF_FG="'#0d0d0d'",RING='#0d0d0d'),780)

at=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
B_=lambda x,h,t:{"x":x,"y":0,"w":1280,"h":h,"title":t,"expand":"fill","is_interactive":True}
json.dump({"v":3,"createdOnFiles":{"v":1,"at":at},"title":"Macropad, trois designs","launch":{"view":"canvas"},"pages":[],
 "boards":{"Main.dc.html":B_(0,780,"A. Studio"),"Nuit.dc.html":B_(1360,800,"B. Nuit"),"Aplat.dc.html":B_(2720,780,"C. Aplat")},
 "order":["Main.dc.html","Nuit.dc.html","Aplat.dc.html"],"notes":{},"designSystems":[]},open('project/canvas.json','w'),ensure_ascii=False)
