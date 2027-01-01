/* The 3D hall: board, stone armies, marching, fighting and rubble. Knows nothing about rules; app.js tells it what to show. */
(function () {
  const PAL = { 1: { S: '#efe3cb', D: '#bba88a', T: '#a9713c', glow: '#ffb454', bolt: '#ffc46b' }, '-1': { S: '#4b4756', D: '#2c2935', T: '#4fa38e', glow: '#62f5cf', bolt: '#62f5cf' } };
  const H = [0, 1.05, 1.3, 1.55, 1.2, 1.7, 1.85];

  window.makeStage = function (canvas, { onPick, onHover, reduced }) {
    const THREE = window.THREE, V = (x, y, z) => new THREE.Vector3(x, y, z), C = c => new THREE.Color(c);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, .5, 120);
    scene.fog = new THREE.Fog('#2c0e1d', 15, 42);

    /* ---- Sky and light ---- */
    const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 d;float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
      void main(){vec3 n=normalize(d);float y=n.y;vec3 c=mix(vec3(.23,.08,.15),vec3(.62,.2,.2),smoothstep(-.05,.07,y));c=mix(c,vec3(.3,.08,.19),smoothstep(.07,.32,y));c=mix(c,vec3(.07,.025,.07),smoothstep(.3,.9,y));
      vec3 m=normalize(vec3(-.45,.42,-.8));float k=dot(n,m);c+=vec3(1.,.86,.7)*(smoothstep(.9945,.9955,k)*.95+pow(max(k,0.),60.)*.28);vec3 g=floor(n*150.);c+=step(.9975,h(g))*smoothstep(.12,.4,y)*.7;gl_FragColor=vec4(c,1.);}` });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(70, 32, 20), skyMat); scene.add(sky);
    const envS = new THREE.Scene(); envS.add(sky.clone()); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(envS, .03).texture;
    scene.add(new THREE.HemisphereLight('#ffdcc8', '#4a1c33', .8));
    const moon = new THREE.DirectionalLight('#fff0dc', 2.7); moon.position.set(-7, 12, -5); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); moon.shadow.radius = 4; moon.shadow.bias = -.0006; moon.shadow.normalBias = .02;
    Object.assign(moon.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 2, far: 30 }); scene.add(moon);
    const fill = new THREE.DirectionalLight('#ff9d78', .9); fill.position.set(6, 6, 9); scene.add(fill);
    const flash = new THREE.PointLight('#fff', 0, 7, 1.6); scene.add(flash);

    /* ---- Carved stone: one material with noise cut into its colour ---- */
    const NOISE = `varying vec3 vO;float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
      float fb(vec3 p){return vn(p)*.5+vn(p*2.1)*.3+vn(p*4.7)*.2;}`;
    function stone(opts, kind) {
      const m = new THREE.MeshStandardMaterial({ roughness: .78, metalness: .04, envMapIntensity: .8, ...opts });
      const code = { piece: 'float n=fb(vO*9.);diffuseColor.rgb*=mix(.72,1.16,n)*mix(.62,1.,smoothstep(.0,.55,vO.y));diffuseColor.rgb*=1.-.3*smoothstep(.035,.0,abs(fb(vO*3.3+4.)-.5));',
        tile: 'float w=fb(vO*1.7);float v=abs(sin(vO.x*1.3+vO.z*2.1+w*9.));diffuseColor.rgb*=mix(.78,1.12,fb(vO*5.));diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.5+.05,smoothstep(.1,.0,v)*.55);',
        rock: 'diffuseColor.rgb*=mix(.6,1.2,fb(vO*1.6));',
        flags: 'vec2 q=vO.xy;float rd=length(q),rn=floor(rd/1.7),an=atan(q.y,q.x)/6.28318*(6.+rn*4.)+rn*.37,jr=abs(fract(rd/1.7)-.5),ja=abs(fract(an)-.5)*rd*6.28318/(6.+rn*4.)/1.7;float j=min(.5-jr,.5*rd*6.28318/(6.+rn*4.)/1.7-ja);diffuseColor.rgb*=mix(.55,1.25,h3(vec3(rn,floor(an),3.)))*mix(.7,1.15,fb(vec3(q*1.4,1.)))*mix(.3,1.,smoothstep(.01,.05,j))*mix(1.,.35,smoothstep(10.,24.,rd));' }[kind];
      m.onBeforeCompile = s => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;\n#ifdef USE_INSTANCING\nvO=(instanceMatrix*vec4(position,1.)).xyz;\n#endif');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE).replace('#include <color_fragment>', '#include <color_fragment>\n' + code);
      };
      m.customProgramCacheKey = () => kind; return m;
    }

    /* ---- Geometry kit ---- */
    const at = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => [g, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz))];
    const box = (w, h, d, ...p) => at(new THREE.BoxGeometry(w, h, d), ...p), cyl = (a, b, h, s, ...p) => at(new THREE.CylinderGeometry(a, b, h, s), ...p), cone = (r, h, s, ...p) => cyl(0.001, r, h, s, ...p);
    const ball = (r, ...p) => at(new THREE.SphereGeometry(r, 12, 9), ...p), ring = (r, t, ...p) => at(new THREE.TorusGeometry(r, t, 6, 18), ...p);
    const lathe = (pts, seg = 16, ...p) => at(new THREE.LatheGeometry(pts.map(a => new THREE.Vector2(...a)), seg), ...p);
    function bake(parts, side) { // merge [tone, [geometry, matrix]] into one faceted, vertex-coloured geometry
      const pos = [], nor = [], col = [];
      for (const [tone, [g0, m]] of parts) {
        const g = g0.index ? g0.toNonIndexed() : g0; g.applyMatrix4(m); g.computeVertexNormals(); const c = C(PAL[side][tone] || tone), n = g.attributes.position.count;
        for (const v of g.attributes.position.array) pos.push(v); for (const v of g.attributes.normal.array) nor.push(v); for (let i = 0; i < n; i++) col.push(c.r, c.g, c.b);
      }
      const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return o;
    }
    const plinth = r => [['D', lathe([[r, 0], [r, .06], [r * .94, .09], [r * .94, .13], [r * .84, .17], [0, .17]], 20)]];
    const ringOf = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * Math.PI * 2, i));

    /* Each design: body, arm (swings about pivot), glow, armGlow. Figures face +z. */
    const DESIGN = {
      1: () => ({ // hooded sentinel
        body: [...plinth(.31), ['S', lathe([[.25, .17], [.23, .22], [.165, .47], [.155, .58], [.205, .67], [.17, .74], [.07, .78], [0, .78]], 12)], ['T', ring(.168, .018, 0, .47, 0, Math.PI / 2)], ['S', ball(.125, 0, .86, 0, 0, 0, 0, 1, 1.08, 1)], ['S', cone(.15, .24, 10, 0, .98, -.02, -.16)], ['D', ring(.118, .022, 0, .87, .035, .15)],
          ['T', cyl(.15, .15, .035, 12, .15, .46, .2, Math.PI / 2, 0, -.25)], ['S', cyl(.1, .1, .05, 12, .15, .46, .2, Math.PI / 2, 0, -.25)], ['T', ball(.035, .157, .46, .235)]],
        glow: [['#fff', box(.055, .022, .03, -.042, .875, .118)], ['#fff', box(.055, .022, .03, .042, .875, .118)]],
        pivot: [-.21, .62, .02], arm: [['S', ball(.07, 0, .02, 0)], ['S', box(.07, .2, .08, 0, -.08, .05, -.5)], ['D', cyl(.016, .016, .98, 7, 0, -.05, .12)], ['T', cone(.045, .17, 4, 0, .5, .12)], ['S', ball(.045, 0, -.15, .12)]] }),
      4: () => ({ // walking keep
        body: [...plinth(.37), ['S', lathe([[.31, .17], [.285, .24], [.25, .74], [.31, .82], [.31, .97], [.22, .97], [.22, .9], [0, .9]], 8, 0, 0, 0, 0, Math.PI / 8)], ['D', lathe([[.285, .3], [.3, .33], [.285, .36]], 8, 0, 0, 0, 0, Math.PI / 8)], ...ringOf(8, a => ['S', box(.12, .15, .08, Math.sin(a) * .265, 1.03, Math.cos(a) * .265, 0, a)]),
          ['D', box(.34, .07, .09, 0, .72, .235, .18)], ...[-1, 0, 1].map(i => ['T', box(.025, .17, .03, i * .055, .42, .262, -.05)]), ['T', box(.19, .025, .035, 0, .51, .255)], ['T', box(.19, .025, .035, 0, .34, .268)]],
        glow: [['#fff', box(.075, .045, .03, -.08, .625, .245, 0, 0, -.25)], ['#fff', box(.075, .045, .03, .08, .625, .245, 0, 0, .25)]],
        pivot: [0, .74, 0], arm: [-1, 1].flatMap(s => [['S', ball(.09, s * .31, 0, 0)], ['D', box(.09, .24, .1, s * .37, -.14, .02)], ['S', box(.17, .19, .2, s * .38, -.33, .04)], ['T', box(.18, .035, .21, s * .38, -.25, .04)]]) }),
      2: () => { // war horse
        const s = new THREE.Shape(); [[-.24, .15], [-.3, .42], [-.27, .72], [-.17, .98], [-.05, 1.12], [-.03, 1.28], [.05, 1.13], [.14, 1.04], [.3, .84], [.4, .7], [.39, .6], [.31, .56], [.2, .62], [.11, .66], [.16, .5], [.25, .32], [.24, .15]].forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p));
        const g = new THREE.ExtrudeGeometry(s, { depth: .16, bevelEnabled: true, bevelThickness: .045, bevelSize: .035, bevelSegments: 2, steps: 1 }); g.translate(0, 0, -.08);
        const mane = [[-.3, .44, .1], [-.31, .58, .0], [-.28, .72, -.15], [-.23, .86, -.3], [-.15, .99, -.5], [-.07, 1.1, -.7]];
        return { body: [...plinth(.35), ['S', at(g, 0, .02, 0, 0, -Math.PI / 2)], ...mane.map(([z, y, r]) => ['D', box(.07, .17, .1, 0, y, z - .02, -r)]), ['T', box(.13, .3, .03, 0, .95, .245, -.68)], ['T', cone(.03, .2, 5, 0, 1.13, .24, .75)], ['T', box(.275, .035, .26, 0, .7, .2, .45)], ['D', ball(.035, .1, .68, .38)], ['D', ball(.035, -.1, .68, .38)], ['T', box(.3, .1, .06, 0, .36, .22, -.25)]],
          glow: [['#fff', ball(.032, .125, .92, .13, 0, 0, 0, .5, 1, 1)], ['#fff', ball(.032, -.125, .92, .13, 0, 0, 0, .5, 1, 1)]],
          pivot: [0, .36, .12], arm: [-1, 1].flatMap(k => [['S', box(.085, .09, .26, k * .13, .03, .14, -.3)], ['S', box(.07, .2, .075, k * .13, -.02, .26, .25)], ['T', box(.09, .07, .1, k * .13, -.12, .235)]]) };
      },
      3: () => ({ // tall chanter with a split mitre
        body: [...plinth(.33), ['S', lathe([[.27, .17], [.25, .23], [.15, .74], [.17, .92], [.2, 1.0], [.1, 1.08], [.06, 1.1], [0, 1.1]], 12)], ['T', box(.055, .66, .025, -.06, .62, .195, -.17)], ['T', box(.055, .66, .025, .06, .62, .195, -.17)], ['T', ring(.19, .022, 0, 1.0, 0, Math.PI / 2)], ['S', ball(.1, 0, 1.17, .01)], ['D', cone(.065, .24, 7, 0, 1.03, .095, Math.PI - .15)],
          ['S', lathe([[.11, 1.22], [.155, 1.33], [.12, 1.45], [0.001, 1.6]], 12, 0, 0, 0, 0, 0, 0, 1, 1, .8)], ['T', ring(.112, .02, 0, 1.235, 0, Math.PI / 2, 0, 0, 1, .85, 1)]],
        glow: [['#fff', box(.035, .02, .02, -.035, 1.185, .1)], ['#fff', box(.035, .02, .02, .035, 1.185, .1)], ['#fff', box(.022, .2, .03, .04, 1.41, .095, -.32, 0, -.5)]],
        pivot: [-.21, .98, .04], arm: [['S', ball(.075, 0, 0, 0)], ['S', box(.085, .25, .1, -.01, -.1, .08, -.7)], ['D', cyl(.017, .017, 1.32, 7, -.02, -.14, .17)], ['S', ball(.045, -.02, -.18, .17)], ['T', ring(.085, .018, -.02, .58, .17)]], armGlow: [['#fff', ball(.045, -.02, .58, .17)]] }),
      5: () => ({ // crowned sorceress
        body: [...plinth(.37), ['S', lathe([[.32, .17], [.3, .23], [.22, .48], [.12, .82], [.165, .98], [.185, 1.07], [.08, 1.14], [.05, 1.2], [0, 1.2]], 14)], ...ringOf(7, a => ['D', box(.02, .6, .035, Math.sin(a) * .222, .48, Math.cos(a) * .222, -.27 * Math.cos(a), 0, .27 * Math.sin(a))]), ['T', ring(.128, .022, 0, .82, 0, Math.PI / 2)], ['S', ball(.1, 0, 1.28, 0, 0, 0, 0, 1, 1.12, 1)],
          ...[-3, -2, -1, 0, 1, 2, 3].map(i => ['T', box(.065, .36, .02, Math.sin(i * .42) * .17, 1.23 - Math.abs(i) * .03, -.06 - Math.cos(i * .42) * .08, -.28, 0, -i * .36)]), ['T', cyl(.13, .1, .08, 12, 0, 1.41, 0)], ...ringOf(8, a => ['T', cone(.03, .15, 4, Math.sin(a) * .115, 1.51, Math.cos(a) * .115, Math.cos(a) * .2, 0, -Math.sin(a) * .2)]), ['S', box(.07, .3, .08, .2, .93, .03, -.15, 0, .3)]],
        glow: [['#fff', box(.034, .018, .02, -.035, 1.295, .096)], ['#fff', box(.034, .018, .02, .035, 1.295, .096)], ['#fff', ball(.05, 0, 1.53, 0)]],
        pivot: [-.19, 1.03, .03], arm: [['S', ball(.07, 0, 0, 0)], ['S', box(.07, .08, .27, -.02, -.07, .12, .25)], ['S', box(.11, .025, .12, -.02, -.07, .27)]], armGlow: [['#fff', at(new THREE.IcosahedronGeometry(.085, 1), -.02, .06, .28)]] }),
      6: () => ({ // old king with a greatsword
        body: [...plinth(.38), ['S', lathe([[.33, .17], [.31, .24], [.235, .6], [.21, .9], [.26, 1.06], [.22, 1.17], [.1, 1.22], [0, 1.22]], 12)], ['D', lathe([[.35, .19], [.3, .55], [.27, 1.0], [.2, 1.17]], 7, 0, 0, -.045)], ['T', ring(.222, .028, 0, .72, 0, Math.PI / 2)], ['T', box(.1, .1, .04, 0, .72, .235)], ['T', ball(.12, .25, 1.1, 0, 0, 0, 0, 1, .72, 1)], ['T', ball(.12, -.25, 1.1, 0, 0, 0, 0, 1, .72, 1)], ['S', ball(.115, 0, 1.32, .01, 0, 0, 0, 1, 1.1, 1)], ['D', cone(.1, .3, 8, 0, 1.14, .1, Math.PI - .2)], ['D', box(.15, .03, .04, 0, 1.285, .11)],
          ['T', cyl(.15, .12, .11, 12, 0, 1.46, 0)], ...ringOf(6, a => ['T', box(.05, .09, .025, Math.sin(a) * .14, 1.545, Math.cos(a) * .14, 0, a)]), ['S', ball(.1, 0, 1.53, 0)], ['T', box(.045, .24, .045, 0, 1.73, 0)], ['T', box(.16, .05, .045, 0, 1.75, 0)], ['S', box(.085, .32, .1, .26, .9, .05, -.25)]],
        glow: [['#fff', box(.04, .02, .02, -.042, 1.345, .115)], ['#fff', box(.04, .02, .02, .042, 1.345, .115)]],
        pivot: [-.25, 1.06, .04], arm: [['S', box(.095, .32, .11, -.03, -.13, .1, -.75)], ['T', cyl(.022, .022, .22, 7, -.03, -.18, .24)], ['T', box(.24, .045, .05, -.03, -.3, .24)], ['T', ball(.035, -.03, -.06, .24)], ['S', ball(.055, -.03, -.2, .24)], ['D', box(.075, .52, .022, -.03, -.58, .24)], ['D', cone(.0375, .09, 4, -.03, -.88, .24, Math.PI, Math.PI / 4)]] })
    };
    const kit = {}, mats = {}, glowMats = {};
    for (const s of [1, -1]) {
      mats[s] = stone({ vertexColors: true, side: THREE.DoubleSide, roughness: s > 0 ? .74 : .46, metalness: s > 0 ? .02 : .12, envMapIntensity: s > 0 ? .6 : 1.5 }, 'piece'); glowMats[s] = new THREE.MeshBasicMaterial({ color: PAL[s].glow, toneMapped: false });
      kit[s] = {}; for (let t = 1; t < 7; t++) { const d = DESIGN[t](); kit[s][t] = { body: bake(d.body, s), arm: bake(d.arm, s), glow: bake(d.glow, s), armGlow: d.armGlow && bake(d.armGlow, s), pivot: d.pivot }; }
    }

    /* ---- Board and hall ---- */
    const X = q => (q & 7) - 3.5, Zz = q => 3.5 - (q >> 4), P = q => V(X(q), 0, Zz(q));
    {
      const add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.receiveShadow = true; scene.add(o); return o; };
      const tg = new THREE.BoxGeometry(.975, .12, .975), M = new THREE.Matrix4();
      [['#d8c3a0', 1], ['#6b2338', 0]].forEach(([c, k]) => { const im = new THREE.InstancedMesh(tg, stone({ color: c, roughness: .34, envMapIntensity: .9 }, 'tile'), 32); let i = 0; for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) if ((r + f) % 2 === k) im.setMatrixAt(i++, M.makeTranslation(f - 3.5, -.06, 3.5 - r)); im.receiveShadow = true; scene.add(im); });
      const rim = stone({ color: '#3d1a28', roughness: .5 }, 'rock'); add(new THREE.BoxGeometry(9.3, .5, 9.3), rim, 0, -.285, 0);
      const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const x = cv.getContext('2d'), u = 1024 / 9.3; x.strokeStyle = '#c58a4e'; x.lineWidth = 5; x.strokeRect(.55 * u, .55 * u, 8.2 * u, 8.2 * u); x.lineWidth = 3; x.strokeRect(.09 * u, .09 * u, 9.12 * u, 9.12 * u);
      x.fillStyle = '#f0d9b4'; x.font = '700 42px "Grenze Gotisch", Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const put = (t, a, b, r) => { x.save(); x.translate(a * u, b * u); x.rotate(r); x.fillText(t, 0, 2); x.restore(); };
      for (let i = 0; i < 8; i++) { put('abcdefgh'[i], 1.15 + i, 8.98, 0); put('abcdefgh'[i], 1.15 + i, .32, Math.PI); put(8 - i, .32, 1.15 + i, 0); put(8 - i, 8.98, 1.15 + i, Math.PI); }
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
      const pl = add(new THREE.PlaneGeometry(9.3, 9.3), new THREE.MeshStandardMaterial({ map: tx, transparent: true, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2 }), 0, -.03, 0); pl.rotation.x = -Math.PI / 2;
      const step = stone({ color: '#54253a' }, 'rock'), floor = stone({ color: '#4a2033', roughness: .8 }, 'flags');
      add(new THREE.CylinderGeometry(8.1, 8.3, .4, 48), step, 0, -.72, 0); add(new THREE.CylinderGeometry(9.9, 10.1, .4, 48), step, 0, -1.1, 0);
      const f = add(new THREE.RingGeometry(0, 60, 64, 1), floor, 0, -1.3, 0); f.rotation.x = -Math.PI / 2;
      // a broken colonnade
      const colMat = stone({ color: '#8d5868', roughness: .85 }, 'rock'), parts = [], rr = (i => () => { i = (i * 16807) % 2147483647; return i / 2147483647; })(77);
      const B = (...a) => parts.push(['#fff', a[0]]);
      for (let i = 0; i < 16; i++) { const a = (i + .5) / 16 * Math.PI * 2, R = 15.5, px = Math.sin(a) * R, pz = Math.cos(a) * R, whole = [5, 6, 7, 8, 9, 10].includes(i), h = whole ? 8 : 1.2 + rr() * 3.4;
        B(box(2, .5, 2, px, -1.05, pz, 0, a)); B(cyl(.62, .74, h, 14, px, -.8 + h / 2, pz)); if (whole) { B(box(1.9, .5, 1.9, px, h - .55, pz, 0, a)); } else B(cyl(.62, .66, 1.4, 12, px * .86 + rr() * 2 - 1, -.7, pz * .86 + rr() * 2 - 1, Math.PI / 2, rr() * 6, 0)); }
      for (let i = 5; i < 10; i++) { const a = (i + 1) / 16 * Math.PI * 2, R = 15.2; B(box(6.4, .9, 1.5, Math.sin(a) * R, 8.1, Math.cos(a) * R, 0, a)); }
      for (let i = 0; i < 60; i++) { const a = rr() * 6.28, R = 10.8 + rr() * 9, s = .12 + rr() * .4; B(at(new THREE.DodecahedronGeometry(s, 0), Math.sin(a) * R, -1.25, Math.cos(a) * R, rr() * 6, rr() * 6)); }
      add(bake(parts, 1), colMat);
      // braziers
      const bz = []; for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { bz.push(['#6b4634', lathe([[.42, 0], [.34, .12], [.12, .3], [.1, .9], [.2, 1.1], [.5, 1.35], [.54, 1.5], [.44, 1.5], [.4, 1.38], [0, 1.3]], 12, sx * 6.05, -.52, sz * 6.05)]); const l = new THREE.PointLight('#4df0c4', 13, 9, 1.8); l.position.set(sx * 5.9, 1.9, sz * 5.9); scene.add(l); }
      const bm = add(bake(bz, 1), stone({ vertexColors: true, roughness: .5, metalness: .3 }, 'piece')); bm.castShadow = true;
    }

    /* ---- Particles ---- */
    function pool(n, blending) {
      const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3).fill(-99), col = new Float32Array(n * 3), siz = new Float32Array(n * 2), L = Array.from({ length: n }, () => ({ life: 0 })); let k = 0;
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('c', new THREE.BufferAttribute(col, 3)); g.setAttribute('s', new THREE.BufferAttribute(siz, 2));
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending, uniforms: { h: { value: 500 } }, vertexShader: 'attribute vec3 c;attribute vec2 s;uniform float h;varying vec4 k;void main(){k=vec4(c,s.y);vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=s.x*h/-p.z;gl_Position=projectionMatrix*p;}', fragmentShader: 'varying vec4 k;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(k.rgb,k.a*pow(max(0.,1.-d),1.6));}' });
      const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 5; scene.add(o);
      return { m, emit(p, v, color, size, life, alpha = 1, grow = 0, drag = 1) { const i = k++ % n; L[i] = { p: p.clone(), v, size, life, max: life, alpha, grow, drag }; col.set([color.r, color.g, color.b], i * 3); },
        step(dt) { for (let i = 0; i < n; i++) { const a = L[i]; if (a.life <= 0) { siz[i * 2 + 1] = 0; continue; } a.life -= dt; a.p.addScaledVector(a.v, dt); a.v.multiplyScalar(Math.pow(a.drag, dt * 10)); const t = Math.max(0, a.life / a.max); pos.set([a.p.x, a.p.y, a.p.z], i * 3); siz[i * 2] = a.size * (1 + a.grow * (1 - t)); siz[i * 2 + 1] = a.alpha * Math.min(1, t * 2, (1 - t) * 8 + .1); } for (const q of ['position', 'c', 's']) g.attributes[q].needsUpdate = true; } };
    }
    const dust = pool(260, THREE.NormalBlending), fire = pool(300, THREE.AdditiveBlending), R = (a = 1) => (Math.random() - .5) * 2 * a;
    const puff = (p, n, color, s = .35) => { for (let i = 0; i < n; i++) dust.emit(V(p.x + R(.3), .06 + Math.random() * .25, p.z + R(.3)), V(R(.9), .25 + Math.random() * .7, R(.9)), color, s + Math.random() * s, .7 + Math.random() * .8, .34, 1.6, .82); };
    const DUST = { 1: C('#cdb697'), '-1': C('#948699') };

    /* ---- Square markers ---- */
    const mtex = draw => { const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const MT = { dot: mtex(x => { x.fillStyle = '#fff'; x.beginPath(); x.arc(64, 64, 19, 0, 7); x.fill(); x.globalAlpha = .35; x.beginPath(); x.arc(64, 64, 29, 0, 7); x.fill(); }), ring: mtex(x => { x.strokeStyle = '#fff'; x.lineWidth = 11; x.beginPath(); x.arc(64, 64, 53, 0, 7); x.stroke(); x.globalAlpha = .25; x.fillStyle = '#fff'; x.fill(); }), box: mtex(x => { x.fillStyle = '#fff'; x.globalAlpha = .55; x.fillRect(3, 3, 122, 122); x.globalAlpha = 1; x.strokeStyle = '#fff'; x.lineWidth = 8; x.strokeRect(7, 7, 114, 114); }) };
    const KIND = { dot: ['dot', '#62f5cf', .95], take: ['ring', '#ff5a3c', .95], sel: ['box', '#ffc067', .7], last: ['box', '#ffc067', .3], check: ['box', '#ff3b2a', .85], hint: ['ring', '#62f5cf', 1], hover: ['box', '#ffffff', .22] };
    const markG = new THREE.PlaneGeometry(.95, .95); markG.rotateX(-Math.PI / 2); let marks = [];
    const mark = (sq, kind) => { const [t, c, o] = KIND[kind], m = new THREE.Mesh(markG, new THREE.MeshBasicMaterial({ map: MT[t], color: c, opacity: o, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 })); m.position.copy(P(sq)).setY(.006 + marks.length * .0002); m.userData.kind = kind; m.userData.sq = sq; m.renderOrder = 2; scene.add(m); marks.push(m); };
    function setMarks(list) { for (const m of marks) { scene.remove(m); m.material.dispose(); } marks = []; for (const [sq, k] of list) mark(sq, k); hoverSq = -1; }

    /* ---- Pieces ---- */
    const army = new THREE.Group(), yard = new THREE.Group(); scene.add(army, yard); let units = {}, lost = { 1: [], '-1': [] };
    const proxyG = new THREE.CylinderGeometry(.3, .38, 1, 8), proxyM = new THREE.MeshBasicMaterial({ visible: false });
    function build(p) {
      const s = p > 0 ? 1 : -1, t = Math.abs(p), k = kit[s][t], root = new THREE.Group(), body = new THREE.Group(), arm = new THREE.Group(), mk = (g, m, sh) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = sh; return o; };
      body.add(mk(k.body, mats[s], true), mk(k.glow, glowMats[s], false)); arm.add(mk(k.arm, mats[s], true)); if (k.armGlow) arm.add(mk(k.armGlow, glowMats[s], false)); arm.position.set(...k.pivot); body.add(arm); root.add(body);
      const px = new THREE.Mesh(proxyG, proxyM); px.scale.y = H[t]; px.position.y = H[t] / 2; root.add(px); root.rotation.y = (s > 0 ? Math.PI : 0) + (t === 2 ? 1.0 * s : 0); // knights stand side-on so their profile shows
      return { s, t, root, body, arm, px, k, home: root.rotation.y };
    }
    function place(sq, p) { const u = build(p); u.sq = sq; u.root.position.copy(P(sq)); u.px.userData.sq = sq; army.add(u.root); return units[sq] = u; }
    function bury(p, grow) { // captured pieces lie broken beside the board
      const s = p > 0 ? 1 : -1, i = lost[s].push(p) - 1, u = build(p), col = i >> 3, side = s > 0 ? 1 : -1; u.root.remove(u.px); const h = new THREE.Group(); h.add(u.root); u.root.rotation.set(0, i * 1.7, Math.PI / 2); u.root.position.set(H[u.t] * .3, .2, 0); u.arm.visible = u.t !== 6;
      h.position.set(side * (5.15 + col * .85), -.5, (3.5 - (i & 7)) * (s > 0 ? -1 : 1) * .98); h.rotation.y = (i * 2.4) % 1.2 - .6 + (side > 0 ? 0 : Math.PI); h.scale.setScalar(.58); yard.add(h); if (grow) tween(500, k => h.scale.setScalar(.58 * k + .001));
    }
    function setPosition(b, captured) { army.clear(); yard.clear(); units = {}; lost = { 1: [], '-1': [] }; for (const o of shards) scene.remove(o.m); shards = []; for (let s = 0; s < 120; s++) if (!(s & 136) && b[s]) place(s, b[s]); captured.forEach(p => bury(p)); }

    /* ---- Shattering: split the real surface into chunks, add gravel ---- */
    let shards = []; const broken = {}, pebG = new THREE.DodecahedronGeometry(1, 0), pebM = { 1: stone({ color: PAL[1].S }, 'rock'), '-1': stone({ color: PAL[-1].S }, 'rock') };
    function chunks(s, t) {
      const key = s * t; if (broken[key]) return broken[key]; const g = kit[s][t].body, p = g.attributes.position.array, c = g.attributes.color.array, n = 11 + t, seeds = Array.from({ length: n }, (_, i) => V(R(.25), (i + .5) / n * H[t], R(.25))), bin = seeds.map(() => ({ p: [], c: [] }));
      for (let i = 0; i < p.length; i += 9) { const m = V((p[i] + p[i + 3] + p[i + 6]) / 3, (p[i + 1] + p[i + 4] + p[i + 7]) / 3, (p[i + 2] + p[i + 5] + p[i + 8]) / 3); let b = 0, bd = 9; seeds.forEach((q, j) => { const d = q.distanceToSquared(m); if (d < bd) { bd = d; b = j; } }); for (let j = 0; j < 9; j++) { bin[b].p.push(p[i + j]); bin[b].c.push(c[i + j]); } }
      return broken[key] = bin.filter(b => b.p.length).map(b => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.computeVertexNormals(); g.computeBoundingBox(); const o = g.boundingBox.getCenter(V()); g.translate(-o.x, -o.y, -o.z); return { g, o }; });
    }
    function shatter(u, dir, power = 1) {
      army.remove(u.root); u.root.updateMatrixWorld(true); const few = reduced(), w = u.root.matrixWorld, q = u.root.quaternion, up = u.root.position.y;
      const fling = (m, at, k) => { m.position.copy(at); m.castShadow = true; scene.add(m); const out = V(at.x - u.root.position.x, 0, at.z - u.root.position.z); shards.push({ m, v: dir.clone().multiplyScalar((1.2 + Math.random() * 2.4) * power).add(out.multiplyScalar(5)).add(V(R(.9), 1 + Math.random() * 2.6 * power, R(.9))), a: V(R(8), R(8), R(8)), t: 0, r: k, s: m.scale.x }); };
      for (const { g, o } of chunks(u.s, u.t)) { const m = new THREE.Mesh(g, mats[u.s]); m.quaternion.copy(q); fling(m, o.clone().applyMatrix4(w), .08); }
      const arm = new THREE.Mesh(u.k.arm, mats[u.s]); arm.quaternion.copy(q); fling(arm, V(...u.k.pivot).applyMatrix4(w), .1);
      for (let i = 0; i < (few ? 8 : 34); i++) { const m = new THREE.Mesh(pebG, pebM[u.s]); m.scale.setScalar(.018 + Math.random() * .055); fling(m, V(u.root.position.x + R(.2), up + Math.random() * H[u.t], u.root.position.z + R(.2)), .03); }
      puff(u.root.position, few ? 8 : 34, DUST[u.s], .4);
    }
    function stepShards(dt) {
      for (const o of shards) { o.t += dt; const m = o.m; o.v.y -= 9.8 * dt; m.position.addScaledVector(o.v, dt); m.rotation.x += o.a.x * dt; m.rotation.y += o.a.y * dt; m.rotation.z += o.a.z * dt; const e = 4.65, fl = Math.abs(m.position.x) < e && Math.abs(m.position.z) < e ? 0 : -.5; if (m.position.y < fl + o.r) { m.position.y = fl + o.r; if (o.v.y < 0) o.v.y *= -.3; o.v.x *= .72; o.v.z *= .72; o.a.multiplyScalar(.6); } if (o.t > 1.5) m.scale.setScalar(Math.max(.001, o.s * (1 - (o.t - 1.5) / .7))); }
      shards = shards.filter(o => o.t < 2.2 || (scene.remove(o.m), false));
    }

    /* ---- Time ---- */
    let tweens = [], speed = 1, hurry = false; const io = k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, out = k => 1 - (1 - k) ** 3, inn = k => k * k * k, lin = k => k;
    const tween = (ms, fn, ease = io) => new Promise(done => tweens.push({ ms, fn, ease, e: 0, done })), wait = ms => tween(ms, () => { });
    let shake = 0, focus = null, focusK = 0;

    /* ---- Motion ---- */
    const sfx = window.Sfx, aim = (u, dx, dz) => { const a = Math.atan2(dx, dz); let d = a - u.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); return d; };
    const turn = (u, d) => { if (Math.abs(d) < .02) return; const a = u.root.rotation.y; return tween(120 + Math.abs(d) * 90, k => u.root.rotation.y = a + d * k); };
    async function march(u, b, side = 0) {
      const a = u.root.position.clone(), L = a.distanceTo(b); if (L < .01) return; const ms = 230 + L * 185; sfx.grind(ms * .001 / speed, u.t); let last = 0;
      await tween(ms, k => { u.root.position.lerpVectors(a, b, k); if (side) u.root.position.z += Math.sin(k * Math.PI) * side; u.body.rotation.z = Math.sin(k * L * 5) * .035 * Math.sin(k * Math.PI); u.body.rotation.x = .07 * Math.sin(k * Math.PI); u.body.position.y = Math.abs(Math.sin(k * L * 5)) * .02; if (k * L - last > .22) { last = k * L; puff(u.root.position, 2, DUST[u.s], .16); } });
      u.body.rotation.set(0, 0, 0); u.body.position.y = 0;
    }
    async function leap(u, b, hit) {
      const a = u.root.position.clone(); await tween(190, k => { u.body.position.y = -.07 * k; u.arm.rotation.x = -.9 * k; u.body.rotation.x = -.16 * k; }, out); sfx.neigh(); puff(a, 6, DUST[u.s], .25);
      await tween(470, k => { u.root.position.lerpVectors(a, b, k); u.root.position.y = Math.sin(k * Math.PI) * 1.9 + (hit ? .5 * k : 0); u.body.rotation.x = -.35 + k * .55; u.body.position.y = 0; u.arm.rotation.x = -.9 + k * .7; }, lin);
      if (hit) { hit(); const y = u.root.position.y; await tween(110, k => u.root.position.y = y * (1 - k), inn); } else sfx.thud(); shake = Math.max(shake, hit ? .16 : .06); u.root.position.copy(b); puff(b, 10, DUST[u.s], .28);
      await tween(170, k => { u.body.rotation.x = .2 * (1 - k); u.arm.rotation.x = -.2 * (1 - k); }, out); u.body.rotation.set(0, 0, 0); u.arm.rotation.set(0, 0, 0);
    }
    const beamM = {}, seg = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); seg.rotateX(Math.PI / 2); seg.translate(0, 0, .5);
    async function bolt(a, b, color, ms, jag, w) {
      const mat = beamM[color] || (beamM[color] = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false })), n = jag > .05 ? 7 : 1, S = Array.from({ length: n }, () => { const m = new THREE.Mesh(seg, mat); scene.add(m); return m; }), c = C(color); let at_ = 0;
      flash.color.set(color); flash.position.copy(b); await tween(ms, k => { const now = performance.now(); if (now - at_ > 45) { at_ = now; const pts = Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n).add(i && i < n ? V(R(jag), R(jag), R(jag)) : V(0, 0, 0))); S.forEach((m, i) => { m.position.copy(pts[i]); m.lookAt(pts[i + 1]); m.scale.set(w, w, pts[i].distanceTo(pts[i + 1])); }); fire.emit(b.clone(), V(R(1.5), R(1.5), R(1.5)), c, .5, .3, .8); } flash.intensity = 14 * (1 - k * .5); }, lin); S.forEach(m => scene.remove(m)); flash.intensity = 0;
    }
    async function strike(u, v, dir) {
      const A = u.arm, hit = (pow = 1) => { sfx.crash(v.t); shatter(v, dir, pow); shake = Math.max(shake, .1 + v.t * .025); }, w = (o, x, y, z) => o.localToWorld(V(x, y, z)), mid = v.root.position.clone().setY(H[v.t] * .6);
      const vr = v.body.rotation; tween(300, k => { vr.x = -.1 * k; }, out);
      if (u.t === 1) { await tween(240, k => { A.rotation.x = 1.45 * k; A.position.z = u.k.pivot[2] - .28 * k; u.body.rotation.y = .3 * k; }); await wait(70); await tween(90, k => { A.position.z = u.k.pivot[2] - .28 + .75 * k; u.body.rotation.y = .3 - .5 * k; u.body.rotation.x = .12 * k; }, inn); hit(.9); }
      else if (u.t === 4) { await tween(330, k => { A.rotation.x = -2.75 * k; u.body.rotation.x = -.14 * k; }); await wait(90); await tween(110, k => { A.rotation.x = -2.75 + 1.75 * k; u.body.rotation.x = -.14 + .44 * k; }, inn); hit(1.2); }
      else if (u.t === 6) { await tween(420, k => { A.rotation.x = -2.9 * k; u.body.rotation.x = -.1 * k; }); await wait(140); sfx.swish(); await tween(120, k => { A.rotation.x = -2.9 + 1.75 * k; u.body.rotation.x = -.1 + .3 * k; }, inn); hit(1.3); }
      else if (u.t === 3) { await tween(300, k => { A.rotation.x = .55 * k; A.position.y = u.k.pivot[1] + .12 * k; }); sfx.beam(); A.updateWorldMatrix(true, false); await bolt(w(A, -.02, .58, .17), mid, PAL[u.s].bolt, 360, .02, .045); hit(.9); }
      else { await tween(340, k => { A.rotation.x = -.75 * k; u.body.position.y = .16 * k; u.body.rotation.x = -.06 * k; }); sfx.zap(); A.updateWorldMatrix(true, false); await bolt(w(A, -.02, .06, .28), mid, PAL[u.s].bolt, 420, .17, .022); hit(1.35); }
      const r = [A.rotation.x, A.position.y, A.position.z, u.body.rotation.x, u.body.rotation.y, u.body.position.y]; await wait(160);
      tween(260, k => { const j = 1 - k; A.rotation.x = r[0] * j; A.position.y = u.k.pivot[1] + (r[1] - u.k.pivot[1]) * j; A.position.z = u.k.pivot[2] + (r[2] - u.k.pivot[2]) * j; u.body.rotation.x = r[3] * j; u.body.rotation.y = r[4] * j; u.body.position.y = r[5] * j; });
    }
    /* mv: {from,to,victim?,rook?:[from,to],promo?,cap?} */
    async function move(mv) {
      const u = units[mv.from], v = mv.victim != null ? units[mv.victim] : null; if (!u) return; delete units[mv.from]; if (v) delete units[mv.victim];
      const a = P(mv.from), b = P(mv.to), t = v ? P(mv.victim) : b, d = V(t.x - a.x, 0, t.z - a.z), L = d.length(); d.normalize();
      if (v && !reduced() && speed < 2) { focus = t.clone().setY(.5); tween(380, k => focusK = k); }
      if (v) turn(v, aim(v, -d.x, -d.z)); await turn(u, aim(u, d.x, d.z));
      if (u.t === 2) await leap(u, b, v && (() => { sfx.crash(v.t); shatter(v, d, 1.1); }));
      else if (v) { const gap = u.t === 5 || u.t === 3 ? 1.35 : .92; if (L > gap + .1) await march(u, a.clone().addScaledVector(d, L - gap)); await strike(u, v, d); await wait(130); if (mv.victim !== mv.to) await turn(u, aim(u, b.x - a.x, b.z - a.z)); await march(u, b); }
      else if (mv.rook) { const r = units[mv.rook[0]]; delete units[mv.rook[0]]; await Promise.all([march(u, b), wait(160).then(() => march(r, P(mv.rook[1]), u.s * .95))]); units[mv.rook[1]] = r; r.sq = r.px.userData.sq = mv.rook[1]; }
      else await march(u, b);
      if (focus) { tween(520, k => focusK = 1 - k).then(() => focus = null); }
      let d2 = u.home - u.root.rotation.y; d2 = Math.atan2(Math.sin(d2), Math.cos(d2)); await turn(u, d2); u.root.rotation.y = u.home;
      if (mv.promo) { sfx.rise(); flash.color.set(PAL[u.s].glow); flash.position.copy(b).setY(1.2); const c = C(PAL[u.s].glow); await tween(420, k => { u.root.scale.set(1 - k * .7, 1 + k * .4, 1 - k * .7); flash.intensity = 22 * k; fire.emit(V(b.x + R(.3), .1, b.z + R(.3)), V(0, 2 + Math.random() * 2, 0), c, .3, .6, .9); }); army.remove(u.root); const n = place(mv.to, mv.promo * u.s); await tween(450, k => { n.root.scale.set(.3 + .7 * k, 1.5 - .5 * k, .3 + .7 * k); flash.intensity = 22 * (1 - k); }, out); n.root.scale.setScalar(1); }
      else { units[mv.to] = u; u.sq = u.px.userData.sq = mv.to; u.root.position.copy(b); }
      if (mv.cap) bury(mv.cap, true);
    }
    async function fall(sq) { // checkmate: the king lets go of his sword and comes apart
      const u = units[sq]; if (!u) return; sfx.toll(); await tween(500, k => { u.arm.rotation.z = -1.3 * k; u.arm.position.y = u.k.pivot[1] - .5 * k; u.arm.position.x = u.k.pivot[0] - .3 * k; }, inn); sfx.thud();
      await tween(700, k => { u.body.rotation.x = -.22 * k; u.body.rotation.z = Math.sin(k * 40) * .02; }); delete units[sq]; sfx.crash(6); shatter(u, V(0, 0, u.s), .7); shake = .22; await wait(900);
    }

    /* ---- Camera ---- */
    let az = 0, el = .76, zoom = 1, goal = { az: 0, el: .76, zoom: 1 }, W = 0, Hh = 0; const look = V(0, 0, 0);
    function fit() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || w === W && h === Hh) return; W = w; Hh = h; renderer.setSize(w, h, false); const bar = h > 260 ? 56 : 0; cam.aspect = w / (h - bar); cam.setViewOffset(w, h - bar, 0, 0, w, h); /* keep the board above the tool row */ fire.m.uniforms.h.value = dust.m.uniforms.h.value = h * renderer.getPixelRatio() / (2 * Math.tan(cam.fov * Math.PI / 360)); }
    let dpr = Math.min(2, devicePixelRatio || 1); renderer.setPixelRatio(dpr);
    function aimCam() {
      // stand exactly as far back as it takes to keep the whole board and the tallest pieces in frame
      const t = Math.tan(cam.fov * Math.PI / 360), se = Math.sin(el), ce = Math.cos(el), sa = Math.sin(az), ca = Math.cos(az), ly = .3; let need = 0;
      for (const [r, y] of [[4.75, -.5], [3.8, 1.7]]) for (const a of [-r, r]) for (const b of [-r, r]) { const x = a * ca - b * sa, q = a * sa + b * ca, h = y - ly, u = h * ce - q * se, z = -(q * ce + h * se); need = Math.max(need, Math.abs(x) / (t * cam.aspect * .97) - z, Math.abs(u) / (t * .97) - z); }
      need *= zoom;
      const k = focus ? focusK : 0, d = need * (1 - .36 * k), e2 = el - (el > .5 && el < 1.2 ? .2 * k : 0), c = look.set(0, ly, 0); if (focus) c.lerp(focus, k * .62);
      cam.position.set(c.x + Math.sin(az) * Math.cos(e2) * d, c.y + Math.sin(e2) * d, c.z + Math.cos(az) * Math.cos(e2) * d);
      if (shake > .002 && !reduced()) { cam.position.x += R(shake) * .5; cam.position.y += R(shake) * .5; } cam.lookAt(c);
    }
    function setView(side, top) { const t = side > 0 ? 0 : Math.PI; let d = t - goal.az; d = Math.atan2(Math.sin(d), Math.cos(d)); goal = { az: goal.az + d, el: top ? 1.5 : .76, zoom: 1 }; }

    /* ---- Pointer ---- */
    const ray = new THREE.Raycaster(), floorP = new THREE.Plane(V(0, 1, 0), 0), ptr = new Map(); let moved = 0, hoverSq = -1, pinch = 0;
    function pick(e) { const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); const hits = ray.intersectObjects(Object.values(units).map(u => u.px), false).map(h => h.object.userData.sq), p = ray.ray.intersectPlane(floorP, V()); let fl = -1; if (p && Math.abs(p.x) < 4 && Math.abs(p.z) < 4) fl = Math.floor(4 - p.z) * 16 + Math.floor(p.x + 4); return { piece: hits[0] ?? -1, hits, floor: fl }; }
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, e); moved = ptr.size > 1 ? 99 : 0; pinch = 0; });
    canvas.addEventListener('pointermove', e => {
      const p = ptr.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') canvas.style.cursor = onHover(pick(e)) ? 'pointer' : 'grab'; return; }
      if (ptr.size === 1) { const dx = e.clientX - p.clientX, dy = e.clientY - p.clientY; moved += Math.abs(dx) + Math.abs(dy); if (moved > 7) { goal.az -= dx * .007; goal.el = Math.min(1.5, Math.max(.22, goal.el + dy * .006)); az = goal.az; el = goal.el; canvas.style.cursor = 'grabbing'; } }
      ptr.set(e.pointerId, e); if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) goal.zoom = Math.min(1.5, Math.max(.45, goal.zoom * pinch / d)); pinch = d; }
    });
    const up = e => { if (ptr.delete(e.pointerId) && e.type === 'pointerup' && moved <= 7) onPick(pick(e)); pinch = 0; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', e => { e.preventDefault(); goal.zoom = Math.min(1.5, Math.max(.45, goal.zoom * Math.exp(e.deltaY * .0012))); }, { passive: false });

    /* ---- Loop ---- */
    let last = 0, clock = 0, slow = 0, frames = 0, turnSide = 1, paused = false; const FC = [C('#1f9f82'), C('#3fe6bb'), C('#c8ffe9')], post = [];
    function frame(now) {
      requestAnimationFrame(frame); if (paused || !canvas.clientWidth) { last = now; if (!tweens.length) return; }
      const raw = (now - last) / 1000; last = now; const dt = Math.min(.1, Math.max(0, raw)); clock += dt; fit();
      if (frames++ > 40 && !document.hidden) { slow = raw > .034 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45 && dpr > .8) { dpr = dpr > 1.3 ? 1.25 : dpr > 1 ? 1 : .75; renderer.setPixelRatio(dpr); W = 0; slow = 0; if (dpr <= 1) { moon.shadow.mapSize.set(1024, 1024); moon.shadow.map && moon.shadow.map.dispose(); moon.shadow.map = null; } } }
      const T = tweens; tweens = []; for (const t of T) { t.e += dt * 1000 * speed; const k = hurry || t.ms <= 0 ? 1 : Math.min(1, t.e / t.ms); t.fn(t.ease(k)); if (k < 1) tweens.push(t); else t.done(); }
      stepShards(dt); dust.step(dt); if (!reduced() || clock < 1) fire.step(dt);
      if (!reduced() || clock < 1) for (const [x, z] of [[6.05, 6.05], [6.05, -6.05], [-6.05, 6.05], [-6.05, -6.05]]) if (Math.random() < dt * 38) { const q = Math.random(); fire.emit(V(x + R(.24), .9 + Math.random() * .15, z + R(.24)), V(R(.18), 1.1 + Math.random() * 1.3, R(.18)), FC[q < .5 ? 0 : q < .88 ? 1 : 2], .85 + Math.random() * .8, .6 + Math.random() * .7, .6, -.75); }
      const pu = .5 + .5 * Math.sin(clock * 4); for (const m of marks) if (m.userData.kind === 'check') m.material.opacity = .45 + .5 * pu; else if (m.userData.kind === 'hint') m.scale.setScalar(.88 + .12 * pu);
      for (const s of [1, -1]) glowMats[s].color.set(PAL[s].glow).multiplyScalar(s === turnSide ? 1.05 + .25 * pu : .55);
      const e = 1 - Math.pow(.0015, dt); az += (goal.az - az) * e; el += (goal.el - el) * e; zoom += (goal.zoom - zoom) * e; shake *= Math.pow(.004, dt); aimCam(); renderer.render(scene, cam); for (const f of post) f();
    }
    requestAnimationFrame(t => { last = t; frame(t); });
    return {
      setPosition, move, fall, setMarks, setView,
      hover(sq) { if (sq === hoverSq) return; marks = marks.filter(m => m.userData.kind !== 'hover' || (scene.remove(m), m.material.dispose(), false)); const keep = marks.length; if (sq >= 0) mark(sq, 'hover'); hoverSq = sq; return keep; },
      set speed(v) { speed = v; }, set hurry(v) { hurry = v; }, set turn(s) { turnSide = s; }, set paused(v) { paused = v; }, get busy() { return tweens.length > 0; },
      each(f) { post.push(f); }, where(sq, h) { const u = units[sq], p = (u ? u.root.position.clone() : P(sq)); p.y += h ?? (u ? H[u.t] + .12 : 1); p.project(cam); return [(p.x + 1) / 2 * canvas.clientWidth, (1 - p.y) / 2 * canvas.clientHeight]; },
      _dbg: { goal, get units() { return units; } }
    };
  };
})();
